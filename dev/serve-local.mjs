// 本机演练入口的 Node 版（dev/function-local.ts 是 Deno 版，本机没装 deno 时用这个）：
// 起一个真 http 服务，把 Node 的 req/res 桥接成标准 Request/Response，业务代码一行不改地跑
// functions/routes.mjs 的 application()。假库、假上游、假环境变量都在本机内存里，不需要任何真实凭据。
//   node dev/serve-local.mjs [端口] [--probe=1] [--secret=0] [--fetch-mode=ok|timeout|http-500|not-json|verdict-garbage]
//   curl http://127.0.0.1:8123/functions/v1/app/api/health
//   node dev/probe.mjs --base=http://127.0.0.1:8123/functions/v1/app   # 拿它自检探测脚本本身
// 也可以只 import：startLocal() 返回 { origin, hit, postStar, postNote, db, recorder, close }。
// 注意：这是本地演练，不代表平台行为 —— 时限、Origin 头是否透传、流式是否被攒块，只能由 Stage C 实测。
import { createServer } from 'node:http';
import { application } from '../functions/routes.mjs';
import { getUser } from '../functions/auth.mjs';
import { createChat } from '../functions/upstream.mjs';
import { createFakeDb } from './fake-db.mjs';
import { createFakeContext } from './fake-context.mjs';
import { createRecordingFetch } from './fake-upstream.mjs';

const LOGICAL = '/functions/v1/app';

export async function startLocal(options = {}) {
  const db = createFakeDb();
  const context = createFakeContext({
    secret: options.secret === undefined ? 'local-fake-secret' : options.secret,
    ...(options.env ? { env: options.env } : {}),
  });
  const recorder = createRecordingFetch({ mode: options.fetchMode ?? 'ok' });
  const handle = application({
    db, getUser, readEnv: context.readEnv,
    chat: createChat({ readEnv: context.readEnv, fetch: recorder.fetchImpl }),
  });
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', async () => {
      const headers = {};
      for (const [name, value] of Object.entries(req.headers)) {
        if (name === 'host' || Array.isArray(value)) continue; // host 是 forbidden header，由 URL 自己带
        headers[name] = String(value);
      }
      const body = chunks.length && req.method !== 'GET' && req.method !== 'HEAD'
        ? new Uint8Array(Buffer.concat(chunks)) : undefined;
      const port = server.address().port;
      const request = new Request(`http://127.0.0.1:${port}${req.url}`, {
        method: req.method, headers, body, duplex: 'half',
      });
      try {
        const response = await handle({ request });
        res.writeHead(response.status, Object.fromEntries(response.headers));
        if (String(response.headers.get('content-type') ?? '').includes('text/event-stream')) {
          // 流式探针要逐帧落地才谈得上「本机看到 yes」，这里直接 pipe，不缓冲整块。
          const reader = response.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(Buffer.from(value));
          }
          res.end();
          return;
        }
        res.end(Buffer.from(await response.arrayBuffer()));
      } catch (error) {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: false, code: 'bridge_internal_error', message: String(error?.message ?? error) }));
      }
    });
  });
  await new Promise((resolve) => server.listen(options.port ?? 0, '127.0.0.1', resolve));
  const world = {
    db, recorder, handle, server,
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
  world.hit = async (path, {
    method = 'GET', payload, headers = {}, idempotency, noOrigin, base = LOGICAL,
  } = {}) => {
    const init = { method, headers: { ...headers } };
    if (payload !== undefined) {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(payload);
    }
    if (!noOrigin && init.headers.origin === undefined) init.headers.origin = world.origin;
    if (idempotency) init.headers['idempotency-key'] = idempotency;
    const response = await fetch(`${world.origin}${base}${path}`, init);
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* 非 JSON 交给断言自己判 */ }
    return { status: response.status, json, text };
  };
  // 载荷与幂等头同源：cid 只生成一次，才不会把「校验没过」演成「业务结论」。
  world.postStar = (body, over = {}) => {
    const cid = crypto.randomUUID();
    return world.hit('/api/stars', {
      method: 'POST', idempotency: cid, payload: { body, sign: '小舟', ownerH: 'ab'.repeat(32), cid, ...over },
    });
  };
  world.postNote = (body, ownerH = 'ab'.repeat(32)) => {
    const cid = crypto.randomUUID();
    return world.hit('/api/notes', { method: 'POST', idempotency: cid, payload: { body, ownerH, cid } });
  };
  return world;
}

// 直接运行时才做的事：按命令行参数起一台，挂住不退出，并给前端联调用的地址。
if (String(process.argv[1] ?? '').replace(/\\/g, '/').endsWith('dev/serve-local.mjs')) {
  const args = process.argv.slice(2);
  const flag = (name) => {
    const found = args.find((item) => item.startsWith(`--${name}=`));
    return found ? found.split('=').slice(1).join('=') : undefined;
  };
  const world = await startLocal({
    port: Number(args.find((item) => /^\d+$/.test(item)) ?? 8123),
    env: flag('probe') === '1' ? { PROBE_ENABLED: '1' } : {},
    secret: flag('secret') === '0' ? '' : 'local-fake-secret',
    fetchMode: flag('fetch-mode') ?? 'ok',
  });
  console.log(`本机函数（假库 + 假上游）: ${world.origin}${LOGICAL}/api/health`);
  console.log('前端联调：把 /functions/v1/app 代理到这个端口即可（保留路径）。Ctrl+C 退出。');
  process.on('SIGINT', () => { world.close().then(() => process.exit(0)); });
}
