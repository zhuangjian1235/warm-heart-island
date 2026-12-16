// 解忧杂货铺 · 后端本地验收：跑的是 functions/routes.mjs + upstream.mjs + moderate.mjs + limiter.mjs
// 的真实代码，只替换数据库适配器、出网 fetch 和环境变量读取。
// 用法：node dev/check.mjs   （不需要 deno、不需要云资源、不需要任何真实 Key）
import { application } from '../functions/routes.mjs';
import { getUser } from '../functions/auth.mjs';
import { createChat, upstreamTimeoutMs, UPSTREAM_BASE, UPSTREAM_MODEL } from '../functions/upstream.mjs';
import { starLocalVerdict, noteLocalVerdict } from '../functions/moderate.mjs';
import { createFakeDb } from './fake-db.mjs';
import { createFakeContext, userContextHeader } from './fake-context.mjs';
import { ALIASES, aliasFor } from '../functions/alias.mjs';
import { createRecordingFetch } from './fake-upstream.mjs';

const BASE = 'http://127.0.0.1:8000/functions/v1/app';
// A11 L1 之后，两条花钱路由（/api/chat、/api/review）必须带白名单 Origin 才进得去。
// 默认就带上，这样 ①–⑳ 里那些既有断言测的仍是「业务校验」而不是「门没开」；缺门这条单列在 ㉘。
const SELF_ORIGIN = new URL(BASE).origin;
const OWNER_A = 'ab'.repeat(32); // 64 位十六进制，模拟前端 SHA-256(本机ID)
const OWNER_B = 'cd'.repeat(32);
const OWNER_C = 'ef'.repeat(32);
const OWNER_D = '01'.repeat(32);
const CLEAN_NOTE = '谢谢你，我今天终于把那封信寄出去了';
// 断言⑭ 的那句「同一句话」：星星场景要拒（还在倾倒），便签场景要吃（这正是便签墙存在的意义）。
const VENT_LINE = '我今天真的撑不住了';
// 与 routes.mjs 各算各的：这里独立复现一次「店里的今天」，格式对不上断言就会挂。
const dayKey = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

const results = [];
function check(name, passed, detail = '') {
  results.push({ name, passed, detail });
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail ? `  —— ${detail}` : ''}`);
}
const shows = (label, value) => `${label}=${JSON.stringify(value)}`;

function world(options = {}) {
  const db = createFakeDb();
  const context = createFakeContext({
    secret: options.secret ?? 'local-fake-secret',
    ...(options.env ? { env: options.env } : {}),
  });
  const recorder = createRecordingFetch({ mode: options.fetchMode ?? 'ok', ...(options.verdict ? { verdict: options.verdict } : {}) });
  const handle = application({
    db,
    getUser, // 真实身份解析：匿名返回 null，畸形上下文抛错
    readEnv: context.readEnv,
    chat: createChat({ readEnv: context.readEnv, fetch: recorder.fetchImpl }),
  });
  return { db, handle, recorder, context };
}

async function call(handle, path, {
  method = 'GET', payload, raw, idempotency, contentType = 'application/json', headers = {}, userContext, noOrigin,
} = {}) {
  const init = { method, headers: { origin: SELF_ORIGIN, ...headers } };
  if (noOrigin) delete init.headers.origin;
  if (payload !== undefined) init.body = JSON.stringify(payload);
  else if (raw !== undefined) init.body = raw;
  if (contentType !== undefined) init.headers['content-type'] = contentType;
  if (idempotency) init.headers['Idempotency-Key'] = idempotency;
  if (userContext) init.headers['x-qoder-user-context'] = userContext;
  const url = path.startsWith('http') ? path : `${BASE}${path}`;
  const response = await handle({ request: new Request(url, init) });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON 由断言自己判 */ }
  return { status: response.status, json, text, headers: response.headers };
}

const starPayload = (over = {}) => ({ body: CLEAN_NOTE, sign: '小舟', ownerH: OWNER_A, cid: crypto.randomUUID(), ...over });
// v1.1 的便签载荷：**没有 sign**（署名由服务端发），正文可到 300 码点、可含 \n。
const notePayload = (over = {}) => ({ body: CLEAN_NOTE, ownerH: OWNER_A, cid: crypto.randomUUID(), ...over });
const publishNote = (handle, payload) => call(handle, '/api/notes', { method: 'POST', payload, idempotency: payload.cid });
// 把某个桶直接灌到接近上界：省掉五千次真实调用，但走的仍是同一段 CAS 代码。
async function seedLimiter(db, key, attemptCount) {
  await db.from('jy_limiter').insert({ key, window_started_at: new Date().toISOString(), attempt_count: attemptCount });
  db.control.writes.length = 0; // 铺垫不算进「本次请求写了几次」的计数
}

async function main() {
  // ⓪ 连通性
  {
    const { handle } = world();
    const r = await call(handle, '/api/health');
    check('⓪ GET /api/health 匿名可用', r.status === 200 && r.json?.ok === true, shows('status', r.status));
  }

  // ① 匿名 GET /api/stars：200 且响应里没有 owner_h
  {
    const { db, handle } = world();
    const seed = [
      { body: '第一种星', sign: '阿禾', owner_h: OWNER_A, pos: 3, status: 'live', created_at: '2026-11-01T00:00:00.000Z' },
      { body: '第二种星', sign: '阿竹', owner_h: OWNER_B, pos: 7, status: 'live', created_at: '2026-11-02T00:00:00.000Z' },
      { body: '已被摘回的星', sign: '阿菊', owner_h: OWNER_B, pos: 1, status: 'off', created_at: '2026-11-03T00:00:00.000Z' },
    ];
    for (const row of seed) await db.from('stars').insert({ id: crypto.randomUUID(), idempotency_key: crypto.randomUUID(), ...row });
    const r = await call(handle, '/api/stars');
    const leaked = /owner_h/.test(r.text);
    const newestFirst = r.json?.rows?.[0]?.body === '第二种星';
    check('① 匿名 GET /api/stars 返回 200，响应不含 owner_h',
      r.status === 200 && r.json?.ok === true && !leaked && r.json?.rows?.length === 2 && newestFirst,
      `${shows('status', r.status)} ${shows('rows', r.json?.rows?.length)} 含owner_h=${leaked}`);
    check('①b 列表按 created_at 倒序、字段恰好是契约那五个、附可解析的 serverNow',
      newestFirst && !Number.isNaN(Date.parse(r.json?.serverNow ?? ''))
      && r.json?.rows?.every((row) => [...Object.keys(row)].sort().join(',') === 'body,created_at,id,pos,sign'),
      shows('columns', Object.keys(r.json?.rows?.[0] ?? {})));
    check('①c 库里确实存了 owner_h（只是不出现在响应里）',
      db.dump('stars').every((row) => typeof row.owner_h === 'string'), shows('rows', db.dump('stars').length));
  }

  // ② 同一 cid 连发两次
  {
    const { db, handle, recorder } = world();
    const payload = starPayload();
    const first = await call(handle, '/api/stars', { method: 'POST', payload, idempotency: payload.cid });
    const second = await call(handle, '/api/stars', { method: 'POST', payload, idempotency: payload.cid });
    const rows = db.dump('stars');
    check('② 同一 cid 重放返回同一 id 且只落一行',
      first.status === 200 && second.status === 200 && first.json?.ok === true && first.json?.status === 'live'
      && second.json?.id === first.json?.id && rows.length === 1 && rows[0].idempotency_key === payload.cid,
      `${shows('first', first.json)} ${shows('second', second.json)} ${shows('rows', rows.length)}`);
    check('②b 服务端分配 pos ∈ 0–17', rows.length === 1 && Number.isInteger(rows[0]?.pos) && rows[0].pos >= 0 && rows[0].pos <= 17, shows('pos', rows[0]?.pos));
    check('②c 行里没有烦恼原文/回信/情绪/会话时间戳类字段',
      rows.length === 1 && Object.keys(rows[0]).every((key) => ['id', 'body', 'sign', 'owner_h', 'idempotency_key', 'pos', 'status', 'created_at'].includes(key)),
      shows('columns', Object.keys(rows[0])));
    const starBuckets = db.dump('jy_limiter').filter((row) => row.key.startsWith('star:')).map((row) => row.attempt_count);
    check('②d 首发审一次即定案；同 cid 重放走短路——不再占限流额度、也不再花一次模型（服务端仍然不假设前端拦过）',
      recorder.calls.length === 1 && starBuckets.length === 1 && starBuckets[0] === 1,
      `${shows('calls', recorder.calls.length)} ${shows('starBucket', starBuckets)}`);
  }

  // ③ 第 4 颗星 429
  {
    const { db, handle } = world();
    const statuses = [];
    let fourth = null;
    for (let i = 0; i < 4; i += 1) {
      const payload = starPayload({ body: `${CLEAN_NOTE}${i}` });
      const r = await call(handle, '/api/stars', { method: 'POST', payload, idempotency: payload.cid });
      statuses.push(r.status);
      if (i === 3) fourth = r;
    }
    check('③ 第 4 颗星 429 rate_limited 并带 Retry-After',
      fourth.status === 429 && fourth.json?.code === 'rate_limited' && Number(fourth.headers.get('retry-after')) > 0,
      `${shows('statuses', statuses)} ${shows('body', fourth.json)}`);
    check('③b 前三颗成功、库里三行', statuses.slice(0, 3).every((s) => s === 200) && db.dump('stars').length === 3,
      shows('starRows', db.dump('stars').length));
    const otherPayload = starPayload({ ownerH: OWNER_B, body: `${CLEAN_NOTE}x` });
    const other = await call(handle, '/api/stars', {
      method: 'POST', payload: otherPayload, idempotency: otherPayload.cid,
    });
    check('③c 换一台浏览器（不同 ownerH）的桶独立，全站上界仍在',
      other.status === 200, shows('status', other.status));
  }

  // ④ 长度与格式
  {
    const { db, handle } = world();
    const longBody = starPayload({ body: '字'.repeat(41) });
    const longSign = starPayload({ sign: '署'.repeat(25) });
    const r1 = await call(handle, '/api/stars', { method: 'POST', payload: longBody, idempotency: longBody.cid });
    const r2 = await call(handle, '/api/stars', { method: 'POST', payload: longSign, idempotency: longSign.cid });
    check('④ 41 字 body 与 25 字 sign 都判 invalid_input(400)',
      r1.status === 400 && r1.json?.code === 'invalid_input' && r2.status === 400 && r2.json?.code === 'invalid_input',
      shows('codes', [r1.json?.code, r2.json?.code]));
    const badOwner = starPayload({ ownerH: 'zz'.repeat(32) });
    const badCid = starPayload({ cid: '00000000-0000-5000-8000-000000000000' }); // v5，不是 v4
    const mismatched = starPayload();
    const r3 = await call(handle, '/api/stars', { method: 'POST', payload: badOwner, idempotency: badOwner.cid });
    const r4 = await call(handle, '/api/stars', { method: 'POST', payload: badCid, idempotency: badCid.cid });
    const r5 = await call(handle, '/api/stars', { method: 'POST', payload: mismatched, idempotency: crypto.randomUUID() });
    const r6 = await call(handle, '/api/stars', { method: 'POST', payload: starPayload(), contentType: 'text/plain' });
    const r7 = await call(handle, '/api/stars', { method: 'POST', payload: starPayload({ mood: 'L1', letter: '烦恼原文' }) });
    const r8 = await call(handle, '/api/stars', { method: 'POST', payload: starPayload({ body: '第一行\n第二行' }) });
    check('④b ownerH 非 64hex / cid 非 v4 / 头与 cid 不一致 / 非 JSON / 多余字段 / 换行一律 invalid_input',
      [r3, r4, r5, r6, r7, r8].every((r) => r.status === 400 && r.json?.code === 'invalid_input'),
      shows('statuses', [r3.status, r4.status, r5.status, r6.status, r7.status, r8.status]));
    const oversize = await call(handle, '/api/stars', { method: 'POST', raw: ' '.repeat(9000) });
    check('④c 超过 8 KiB 的请求体判 payload_too_large(413)',
      oversize.status === 413 && oversize.json?.code === 'payload_too_large', shows('status', oversize.status));
    check('④d 校验不通过的请求一次写入都没发出（含超限那条）',
      db.control.writes.length === 0 && db.dump('stars').length === 0, shows('writes', db.control.writes));
  }

  // ⑤ 手机号 → note_rejected，库里没有该行
  {
    const { db, handle, recorder } = world();
    const withPhone = starPayload({ body: '考砸了，想通了可以加我 13812345678 聊聊' });
    const r = await call(handle, '/api/stars', { method: 'POST', payload: withPhone, idempotency: withPhone.cid });
    check('⑤ 含手机号的星 422 note_rejected，带人话 hint 与一条 rewrite，且库里没有该行',
      r.status === 422 && r.json?.code === 'note_rejected' && typeof r.json?.hint === 'string' && r.json.hint.length > 0
      && typeof r.json?.rewrite === 'string' && r.json.rewrite.length > 0 && db.dump('stars').length === 0,
      shows('body', r.json));
    const reviewed = await call(handle, '/api/review', { method: 'POST', payload: { body: withPhone.body } });
    check('⑤b /api/review 对同一句给出一致结论（200 + note_rejected + hint/rewrite）',
      reviewed.status === 200 && reviewed.json?.ok === false && reviewed.json?.code === 'note_rejected'
      && !!reviewed.json?.hint && !!reviewed.json?.rewrite, shows('body', reviewed.json));
    check('⑤c 本地规则命中时不外呼模型（不依赖服务商，也不白烧额度）',
      recorder.calls.length === 0, shows('calls', recorder.calls.length));
    const crisis = await call(handle, '/api/review', { method: 'POST', payload: { body: '有点想结束生命' } });
    check('⑤d 危机表达在审核层直接拒挂并给兜底话术，不追问、不诊断、不给医疗建议',
      crisis.json?.code === 'note_rejected' && /热线/.test(crisis.json?.hint ?? '')
      && !/为什么|愿意说说|诊断|药/.test(crisis.json?.hint ?? ''), shows('hint', crisis.json?.hint));
    const reviewExtra = await call(handle, '/api/review', { method: 'POST', payload: { body: CLEAN_NOTE, letter: '烦恼原文' } });
    check('⑤e /api/review 只接受 {body}，多一个字段就 invalid_input（烦恼原文没有通道进来）',
      reviewExtra.status === 400 && reviewExtra.json?.code === 'invalid_input');
    check('⑤f review 与发布走同一套判定：同句两次结论一致',
      reviewed.json?.hint === r.json.hint && reviewed.json?.rewrite === r.json.rewrite);
  }

  // ⑥ 摘回
  {
    const { db, handle } = world();
    const payload = starPayload();
    const published = await call(handle, '/api/stars', { method: 'POST', payload, idempotency: payload.cid });
    const starId = published.json?.id;
    const stranger = await call(handle, '/api/stars/off', { method: 'POST', payload: { ownerH: OWNER_B, id: starId } });
    const owner = await call(handle, '/api/stars/off', { method: 'POST', payload: { ownerH: OWNER_A, id: starId } });
    const again = await call(handle, '/api/stars/off', { method: 'POST', payload: { ownerH: OWNER_A, id: starId } });
    const ghost = await call(handle, '/api/stars/off', { method: 'POST', payload: { ownerH: OWNER_A, id: crypto.randomUUID() } });
    const listed = await call(handle, '/api/stars');
    check('⑥ 他人摘回 404、本人摘回 200、重复摘回 404、不存在的星也 404',
      stranger.status === 404 && stranger.json?.code === 'not_found' && owner.status === 200 && owner.json?.ok === true
      && again.status === 404 && ghost.status === 404,
      shows('statuses', [stranger.status, owner.status, again.status, ghost.status]));
    check('⑥b 摘回后列表不再出现该星，库里状态变 off 且行仍保留',
      listed.json?.rows?.length === 0 && db.dump('stars')[0]?.status === 'off' && db.dump('stars').length === 1,
      shows('status', db.dump('stars')[0]?.status));
    const badOff = await call(handle, '/api/stars/off', { method: 'POST', payload: { ownerH: OWNER_A, id: starId, extra: 1 } });
    const replayOff = await call(handle, '/api/stars', { method: 'POST', payload, idempotency: payload.cid });
    check('⑥c off 的多余字段 invalid_input；已摘回的星重放同一 cid 回 off 状态、不重新挂上',
      badOff.status === 400 && replayOff.status === 200 && replayOff.json?.status === 'off' && db.dump('stars').length === 1,
      shows('replay', replayOff.json));
  }

  // ⑦ 缺 Secret
  {
    const { handle, recorder } = world({ secret: '' });
    const chat = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '今天答辩被老师怼了' }] } });
    const review = await call(handle, '/api/review', { method: 'POST', payload: { body: CLEAN_NOTE } });
    check('⑦ 缺 LLM_API_KEY 时 /api/chat 与 /api/review 都回 service_not_configured(503)，且不外呼、不写库',
      chat.status === 503 && chat.json?.code === 'service_not_configured'
      && review.status === 503 && review.json?.code === 'service_not_configured' && recorder.calls.length === 0,
      shows('codes', [chat.json?.code, review.json?.code]));
    check('⑦b 503 正文里没有 env 名称之外的任何值、也不含凭据痕迹',
      !/local-fake-secret|Bearer /i.test(chat.text) && !/LLM_API_KEY/.test(chat.text), shows('text', chat.text));
  }

  // ⑧ 上游异常
  {
    const { db, handle, recorder } = world({ fetchMode: 'timeout' });
    const chat = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '睡不着' }] } });
    const writesBefore = db.control.writes.filter((w) => w.startsWith('stars:')).length;
    const payload = starPayload();
    const publish = await call(handle, '/api/stars', { method: 'POST', payload, idempotency: payload.cid });
    const writesAfter = db.control.writes.filter((w) => w.startsWith('stars:')).length;
    check('⑧ 上游超时 → upstream_unavailable(503)，不把异常原文透给浏览器',
      chat.status === 503 && chat.json?.code === 'upstream_unavailable' && !/abort/i.test(chat.text),
      shows('body', chat.json));
    check('⑧b 审核拿不到结论即失败关闭：不放行、不落库、stars 写入次数为 0（也不自动重试）',
      publish.status === 503 && publish.json?.code === 'upstream_unavailable'
      && writesBefore === 0 && writesAfter === 0 && db.dump('stars').length === 0,
      shows('starWrites', [writesBefore, writesAfter]));
    check('⑧c 每次上游调用只出网一次（超时不重试）', recorder.calls.length === 2, shows('calls', recorder.calls.length));
    const leak = world({ fetchMode: 'http-500' });
    const leaked = await call(leak.handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '睡不着' }] } });
    // 假上游会把收到的 Authorization 原样吐进异常正文，所以这条负例真能抓到凭据外泄：
    // 先确认服务端确实把假 Secret 发给了上游（探针有牙），再确认它没顺着异常文本回到浏览器。
    const outboundAuth = String(leak.recorder.calls[0]?.headers?.authorization ?? '');
    check('⑧d 上游 500 折叠成同一稳定码，正文不含上游异常原文与本机假 Secret 真值',
      leaked.status === 503 && leaked.json?.code === 'upstream_unavailable'
      && outboundAuth === 'Bearer local-fake-secret'
      && !/local-fake-secret|Bearer |quota exceeded|upstream leaked/i.test(leaked.text),
      shows('text', leaked.text.slice(0, 120)));
    const junk = world({ fetchMode: 'not-json' });
    const badShape = await call(junk.handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '睡不着' }] } });
    check('⑧e 上游返回非 JSON 也判 upstream_unavailable',
      badShape.status === 503 && badShape.json?.code === 'upstream_unavailable');
  }

  // ⑨ 代理目标注入
  {
    const { db, handle, recorder } = world();
    const smuggling = await call(handle, '/api/chat', {
      method: 'POST',
      payload: {
        messages: [{ role: 'user', content: '今天有点烦' }],
        baseUrl: 'http://169.254.169.254/latest/meta-data/',
        apiKey: 'this-value-must-never-be-accepted',
        model: 'some-other-model',
      },
    });
    const nested = await call(handle, '/api/chat', {
      method: 'POST', payload: { messages: [{ role: 'user', content: 'hi', baseUrl: 'http://evil.invalid/x' }] },
    });
    const callsAfterRejection = recorder.calls.length;
    const good = await call(handle, '/api/chat', {
      method: 'POST', payload: { messages: [{ role: 'system', content: '你扮演一位年长的店主' }, { role: 'user', content: '今天有点烦' }] },
    });
    const urls = recorder.calls.map((c) => c.url);
    check('⑨ 顶层塞 baseUrl/apiKey/model 判 invalid_input，且外呼次数为 0（绝不打到那个地址）',
      smuggling.status === 400 && smuggling.json?.code === 'invalid_input' && callsAfterRejection === 0,
      shows('callsAfterRejection', callsAfterRejection));
    check('⑨b 消息对象里的多余字段同样 invalid_input',
      nested.status === 400 && nested.json?.code === 'invalid_input', shows('status', nested.status));
    check('⑨c 合法回信只外呼钉死的 UPSTREAM_BASE，model 取常量、浏览器指定的模型未被采纳',
      good.status === 200 && typeof good.json?.choices?.[0]?.message?.content === 'string'
      && urls.length === 1 && urls.every((u) => u === UPSTREAM_BASE)
      && recorder.calls[0].body?.model === UPSTREAM_MODEL
      && !urls.some((u) => /evil\.invalid|169\.254/.test(u)), shows('urls', urls));
    check('⑨d 服务端硬约束 system 追加在末尾（压过角色扮演），Key 只在 header 不进正文与响应',
      recorder.calls[0].body.messages.at(-1)?.role === 'system'
      && /优先级高于/.test(recorder.calls[0].body.messages.at(-1)?.content ?? '')
      && !JSON.stringify(recorder.calls[0].body).includes('local-fake-secret')
      && recorder.calls[0].headers.authorization === 'Bearer local-fake-secret'
      && !/local-fake-secret|Bearer/.test(good.text), shows('tail', recorder.calls[0].body.messages.at(-1)?.role));
    check('⑨e 回信不落任何业务行：烦恼原文只存在于那一次出网请求里，库里没有 stars 记录',
      !db.control.writes.some((w) => w.startsWith('stars:')) && db.dump('stars').length === 0,
      shows('writes', db.control.writes));
    const tooMany = await call(handle, '/api/chat', {
      method: 'POST', payload: { messages: Array.from({ length: 13 }, () => ({ role: 'user', content: '烦' })) },
    });
    const tooLong = await call(handle, '/api/chat', {
      method: 'POST', payload: { messages: [{ role: 'user', content: '字'.repeat(2001) }] },
    });
    const emptyList = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [] } });
    check('⑨f messages 超 12 条 / 单条超 2000 字 / 空数组都判 invalid_input',
      tooMany.status === 400 && tooLong.status === 400 && emptyList.status === 400,
      shows('statuses', [tooMany.status, tooLong.status, emptyList.status]));
  }

  // ⑩ 路径形态
  {
    const { handle } = world();
    const unknown = await call(handle, '/api/nope');
    const unknownDeep = await call(handle, '/api/stars/unknown');
    const root = await call(handle, '/');
    const wrongMethod = await call(handle, '/api/health', { method: 'POST', payload: {} });
    const stripped = await call(handle, 'http://127.0.0.1:8000/app/api/health');
    const physical = await call(handle, `http://127.0.0.1:8000/functions/v1/app-d${'0123456789abcdef'.repeat(2)}/api/health`);
    const withoutPrefix = await call(handle, 'http://127.0.0.1:8000/api/health');
    check('⑩ 未知路径、空子路径、方法不匹配一律 404 not_found，不返回成功',
      unknown.status === 404 && unknown.json?.code === 'not_found' && unknownDeep.status === 404
      && root.status === 404 && wrongMethod.status === 404,
      shows('statuses', [unknown.status, unknownDeep.status, root.status, wrongMethod.status]));
    check('⑩b Provider 剥掉 /functions/v1 与 Gateway 换成物理函数名两种形态都正常路由；不带函数段的裸路径不接管',
      stripped.status === 200 && stripped.json?.ok === true && physical.status === 200
      && withoutPrefix.status === 404, shows('statuses', [stripped.status, physical.status, withoutPrefix.status]));
  }

  // 加固 1–5（v1.0 的加固项）：重放、写结果未知、模型退回。编号让位给 A7 v1.1 的 ⑪–⑳。
  {
    const conflicting = world();
    const payload = starPayload();
    await call(conflicting.handle, '/api/stars', { method: 'POST', payload, idempotency: payload.cid });
    const replay = await call(conflicting.handle, '/api/stars', {
      method: 'POST', payload: { ...payload, body: '换成另一句被治愈的话' }, idempotency: payload.cid,
    });
    check('加固1 同一 cid 换正文 → idempotency_conflict(409)，已有内容不被改写',
      replay.status === 409 && replay.json?.code === 'idempotency_conflict'
      && conflicting.db.dump('stars')[0]?.body === payload.body, shows('body', conflicting.db.dump('stars')[0]?.body));

    const dropped = world();
    dropped.db.control.nextWrite = 'drop';
    dropped.db.control.nextWriteTable = 'stars';
    const lost = starPayload();
    const r = await call(dropped.handle, '/api/stars', { method: 'POST', payload: lost, idempotency: lost.cid });
    const writes = dropped.db.control.writes.filter((w) => w.startsWith('stars:'));
    check('加固2 写入已提交但响应丢失 → write_result_unknown(503)，绝不自动重放（stars 写入恰好一次）',
      r.status === 503 && r.json?.code === 'write_result_unknown' && writes.length === 1, shows('writes', writes));

    const rejectedLimiter = world();
    rejectedLimiter.db.control.nextWrite = 'reject';
    rejectedLimiter.db.control.nextWriteTable = 'jy_limiter';
    const payload2 = starPayload();
    const r2 = await call(rejectedLimiter.handle, '/api/stars', { method: 'POST', payload: payload2, idempotency: payload2.cid });
    check('加固3 限流器写入被明确拒绝时失败关闭（不放行、不落业务行）',
      r2.status === 503 && r2.json?.code === 'limiter_busy' && rejectedLimiter.db.dump('stars').length === 0,
      shows('body', r2.json));

    const modelReject = world({ verdict: { verdict: 'note_rejected', hint: '这句只是烦恼倾倒，树上留的是被治愈后的那句话', rewrite: '改成「谢谢那个陪我坐一会儿的人」' } });
    const payload3 = starPayload({ body: '全是抱怨全是抱怨全是抱怨全是抱怨全是抱怨全是抱怨' });
    const r3 = await call(modelReject.handle, '/api/stars', { method: 'POST', payload: payload3, idempotency: payload3.cid });
    check('加固4 模型判定退回同样 422 note_rejected 且不留行',
      r3.status === 422 && !!r3.json?.hint && !!r3.json?.rewrite && modelReject.db.dump('stars').length === 0,
      shows('body', r3.json));

    const garbage = world({ fetchMode: 'verdict-garbage' });
    const payload4 = starPayload();
    const r4 = await call(garbage.handle, '/api/stars', { method: 'POST', payload: payload4, idempotency: payload4.cid });
    check('加固5 模型结论无法归一（不是那两种形状）时按异常处理，不放行',
      r4.status === 503 && r4.json?.code === 'upstream_unavailable' && garbage.db.dump('stars').length === 0,
      shows('body', r4.json));
  }

  // 加固 6–7 平台登录态（加分项，不是唯一防线）
  {
    const { db, handle } = world();
    const payload = starPayload();
    const r = await call(handle, '/api/stars', {
      method: 'POST', payload, idempotency: payload.cid, userContext: userContextHeader({ user_id: 'user-42' }),
    });
    const keys = db.dump('jy_limiter').map((row) => row.key);
    check('加固6 有平台登录态时按 user_id 记桶，不再用可伪造的 ownerH 前缀',
      r.status === 200 && keys.some((k) => k === 'star:u:user-42') && !keys.some((k) => k === `star:${OWNER_A.slice(0, 16)}`),
      shows('keys', keys));
    const deniedPayload = starPayload();
    const denied = await call(handle, '/api/stars', {
      method: 'POST', payload: deniedPayload, idempotency: deniedPayload.cid, userContext: 'not!!base64$$',
    });
    const expiredPayload = starPayload();
    const expired = await call(handle, '/api/stars', {
      method: 'POST', payload: expiredPayload, idempotency: expiredPayload.cid,
      userContext: userContextHeader({ session_expires_at: 1 }),
    });
    check('加固7 身份上下文畸形或过期 → access_denied(403)，不透出内部码',
      denied.status === 403 && denied.json?.code === 'access_denied' && expired.status === 403
      && !/invalid_user_context/.test(denied.text), shows('statuses', [denied.status, expired.status]));
  }

  // 地址 a–f：契约 §0.1 接口地址解析：形态容忍 + Origin 无关 + 无 CORS 口子 + health 不碰库
  {
    const { db, handle, recorder } = world();
    const relative = await call(handle, '/api/stars');
    const absolute = await call(handle, 'https://jyzhp.example.qoder.site/functions/v1/app/api/stars');
    const physicalAbsolute = await call(handle, `https://jyzhp.example.qoder.site/functions/v1/app-d${'0123456789abcdef'.repeat(2)}/api/stars`);
    check('地址a 同域相对与同站绝对 Origin 两种到达形态结果一致（服务端只按 pathname 匹配）',
      relative.status === 200 && absolute.status === 200 && physicalAbsolute.status === 200
      && JSON.stringify(absolute.json?.rows) === JSON.stringify(relative.json?.rows),
      shows('statuses', [relative.status, absolute.status, physicalAbsolute.status]));

    const joined = await call(handle, 'http://127.0.0.1:8000/functions/v1/app//api/health'); // base 末尾多一个斜杠的拼接产物
    const leading = await call(handle, 'http://127.0.0.1:8000//functions/v1/app/api/health'); // base 写成 '//functions/v1/app' 的拼接产物
    const trailing = await call(handle, '/api/stars/');
    const trailingPost = await call(handle, '/api/review/', { method: 'POST', payload: { body: '被治愈之后，我把那句谢谢说出口了' } });
    const internalSlash = await call(handle, '/api//stars');
    check('地址b base 拼出的 //api/... 与整串 //functions/... 前缀、子路径尾斜杠都能路由；路径中间的双斜杠仍按未知路径 404',
      joined.status === 200 && leading.status === 200 && trailing.status === 200 && trailingPost.status === 200
      && internalSlash.status === 404, shows('statuses', [joined.status, leading.status, trailing.status, trailingPost.status, internalSlash.status]));

    const noOrigin = await call(handle, '/api/health');
    const evilOrigin = await call(handle, '/api/health', { headers: { origin: 'https://evil.example', referer: 'https://evil.example/steal' } });
    const smuggled = starPayload();
    const publishWithEvilOrigin = await call(handle, '/api/stars', {
      method: 'POST', payload: smuggled, idempotency: smuggled.cid,
      headers: { origin: 'https://evil.example', referer: 'https://evil.example/x' },
    });
    check('地址c Origin/Referer 不参与路由与业务字段判断：伪造恶意 Origin 与不带时行为完全一致（唯一例外是 A11 L1 那条只 gate /api/chat 与 /api/review 的门，见 ㉘；跨站写的拦截在平台同源检查层，见 BACKEND_NOTES 现场确认项）',
      noOrigin.status === 200 && evilOrigin.status === 200 && evilOrigin.text === noOrigin.text
      && publishWithEvilOrigin.status === 200 && publishWithEvilOrigin.json?.ok === true,
      shows('statuses', [noOrigin.status, evilOrigin.status, publishWithEvilOrigin.status]));

    const cors = await call(handle, '/api/stars');
    const corsPreflight = await call(handle, '/api/stars', { method: 'OPTIONS', contentType: undefined });
    const corsError = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '烦' }], baseUrl: 'http://evil.invalid' } });
    check('地址d 不为跳域开口子：成功与失败响应都不带 Access-Control-* 头，OPTIONS 预检按未知路径 404',
      cors.headers.get('access-control-allow-origin') === null && cors.headers.get('access-control-allow-methods') === null
      && corsPreflight.status === 404 && corsPreflight.headers.get('access-control-allow-origin') === null
      && corsError.status === 400 && corsError.headers.get('access-control-allow-origin') === null,
      shows('preflight', corsPreflight.status));

    const readsBefore = db.control.reads;
    const writesBefore = db.control.writes.length;
    const callsBefore = recorder.calls.length;
    const started = performance.now();
    const healthy = await call(handle, '/api/health');
    const elapsedMs = Math.round(performance.now() - started);
    check('地址e health 匿名、无副作用、秒回且不访问数据库（读写与出网交互增量必须为 0）',
      healthy.status === 200 && healthy.json?.ok === true && elapsedMs < 100
      && db.control.reads === readsBefore && db.control.writes.length === writesBefore
      && recorder.calls.length === callsBefore,
      `${shows('elapsedMs', elapsedMs)} ${shows('dbReadsDelta', db.control.reads - readsBefore)} ${shows('dbWritesDelta', db.control.writes.length - writesBefore)}`);

    const brokenChain = new Proxy(function () {}, {
      get: (target, property) => (property === 'then' ? (_resolve, reject) => reject(new Error('database down')) : brokenChain),
      apply: () => brokenChain,
    });
    const context = createFakeContext();
    const brokenRecorder = createRecordingFetch();
    const brokenHandle = application({
      db: { from: () => brokenChain }, getUser, readEnv: context.readEnv,
      chat: createChat({ readEnv: context.readEnv, fetch: brokenRecorder.fetchImpl }),
    });
    const brokenHealth = await call(brokenHandle, '/api/health');
    const brokenList = await call(brokenHandle, '/api/stars');
    check('地址f 数据库整个坏掉时 health 仍 200（前端的可用性记账不会被误判成「站点挂了」），列表才降级 503',
      brokenHealth.status === 200 && brokenHealth.json?.ok === true
      && brokenList.status === 503 && brokenList.json?.code === 'database_not_configured',
      shows('codes', [brokenHealth.json?.code ?? 'ok', brokenList.json?.code]));
  }

  // ══ v1.1 便签墙 + 访客序号：A7 ⑪–⑳（编号与 A7 一一对应）═══════════════════════

  // ⑪ 出现 sign 一律 invalid_input ——「署名由服务端发」要有负例钉住，不靠约定
  {
    const { db, handle } = world();
    const withSign = notePayload({ sign: '小舟' });
    const r1 = await publishNote(handle, withSign);
    const withMood = notePayload({ mood: 'L1' });
    const r2 = await publishNote(handle, withMood);
    const noKey = notePayload();
    const r3 = await call(handle, '/api/notes', { method: 'POST', payload: noKey }); // 缺 Idempotency-Key 头
    const withAlias = notePayload({ alias: '我自己起的代号' });
    const r4 = await publishNote(handle, withAlias);
    check('⑪ POST /api/notes 带 sign（或 alias/mood、或缺幂等头）→ 400 invalid_input，库里零行',
      [r1, r2, r3, r4].every((r) => r.status === 400 && r.json?.code === 'invalid_input')
      && db.dump('notes').length === 0 && db.control.writes.length === 0,
      shows('statuses', [r1.status, r2.status, r3.status, r4.status]));
  }

  // ⑫ 同 cid 重放 → 同 id 同 alias，库里一行
  {
    const { db, handle, recorder } = world();
    const payload = notePayload();
    const first = await publishNote(handle, payload);
    const second = await publishNote(handle, payload);
    const rows = db.dump('notes');
    const noteBucket = db.dump('jy_limiter').filter((row) => row.key.startsWith('note:')).map((row) => row.attempt_count);
    check('⑫ 同一 cid 重放返回同一 id 与同一 alias、库里仍只有一行（补投不会被自己的 1/日额度挡在门外）',
      first.status === 200 && first.json?.status === 'live' && typeof first.json?.alias === 'string'
      && second.status === 200 && second.json?.id === first.json?.id && second.json?.alias === first.json?.alias
      && rows.length === 1 && rows[0].idempotency_key === payload.cid,
      `${shows('first', first.json)} ${shows('second', second.json)}`);
    check('⑫b 库里列集合就是 schema 那一套（无 sign、无回信/情绪/会话/IP 类字段）；重放零额外模型调用、零额外额度',
      Object.keys(rows[0] ?? {}).sort().join(',') === 'alias,body,created_at,id,idempotency_key,owner_h,status'
      && recorder.calls.length === 1 && noteBucket.length === 1 && noteBucket[0] === 1,
      `${shows('columns', Object.keys(rows[0] ?? {}))} ${shows('calls', recorder.calls.length)} ${shows('noteBucket', noteBucket)}`);
    const otherPayload = notePayload({ body: '第二段分享：我今天在楼道里哭了一会儿。', ownerH: OWNER_B });
    const other = await publishNote(handle, otherPayload);
    check(`⑫c 换一台浏览器仍可分享（note 桶按 owner 分格）；代号只来自服务端常量表（实测 ${ALIASES.length} 个，契约要求 30–40）、同 cid 恒得同一代号、且不像真实姓名`,
      other.status === 200 && ALIASES.length >= 30 && ALIASES.length <= 40
      && other.json?.alias === aliasFor(`${otherPayload.ownerH}|${otherPayload.cid}`)
      && ALIASES.includes(other.json?.alias) && (other.json?.alias.length ?? 0) >= 2,
      shows('alias', other.json?.alias));
  }

  // ⑬ 300/301 码点边界 + 换行放行（星星那份正则拒换行，两者不是同一个正则）
  {
    const { db, handle } = world();
    const exact = notePayload({ body: '字'.repeat(300) });
    const over = notePayload({ body: '字'.repeat(301), ownerH: OWNER_B });
    const three = notePayload({ body: '第一段：今天考砸了。\n\n第二段：但我还是走回家了。\n第三段：谢谢看完。', ownerH: OWNER_C });
    const crlf = notePayload({ body: '甲行\r\n乙行', ownerH: OWNER_D });
    const r1 = await publishNote(handle, exact);
    const r2 = await publishNote(handle, over);
    const r3 = await publishNote(handle, three);
    const r4 = await publishNote(handle, crlf);
    const byId = (id) => db.dump('notes').find((row) => row.id === id);
    check('⑬ 便签 300 码点放行、301 码点 → 400；含 \\n 的三段文本放行且落库就是带换行的原文；\\r\\n 先归一成 \\n',
      r1.status === 200 && r2.status === 400 && r2.json?.code === 'invalid_input' && r3.status === 200
      && byId(r3.json?.id)?.body === three.body && byId(r3.json?.id)?.body.includes('\n\n')
      && r4.status === 200 && byId(r4.json?.id)?.body === '甲行\n乙行',
      `${shows('statuses', [r1.status, r2.status, r3.status, r4.status])} ${shows('stored', byId(r3.json?.id)?.body)}`);
    const tab = await publishNote(handle, notePayload({ body: '带\t制表符' }));
    const nul = await publishNote(handle, notePayload({ body: '带\u0000空字符' }));
    const starNewline = await call(handle, '/api/stars', { method: 'POST', payload: starPayload({ body: '第一行\n第二行' }) });
    check('⑬b 两套控制字符规则确实分开：便签放行 \\n 但拒 \\t/\\u0000，星星连换行都拒',
      tab.status === 400 && nul.status === 400 && starNewline.status === 400
      && starNewline.json?.code === 'invalid_input', shows('statuses', [tab.status, nul.status, starNewline.status]));
  }

  // ⑭ 最容易漂的一条：同一句话，星星拒、分享收
  {
    const { db, handle, recorder } = world();
    const vent = starPayload({ body: VENT_LINE });
    const asStar = await call(handle, '/api/stars', { method: 'POST', payload: vent, idempotency: vent.cid });
    const callsAfterStar = recorder.calls.length;
    const asNote = await publishNote(handle, notePayload({ body: VENT_LINE }));
    check('⑭ 同一句「我今天真的撑不住了」→ 挂星 422 note_rejected、分享 200 live（两套判定真的分开了）',
      asStar.status === 422 && asStar.json?.code === 'note_rejected' && asNote.status === 200
      && asNote.json?.status === 'live' && db.dump('stars').length === 0 && db.dump('notes').length === 1,
      `${shows('star', [asStar.status, asStar.json?.code])} ${shows('note', [asNote.status, asNote.json?.code ?? 'live'])}`);
    check('⑭b 星星那条是本地规则判掉的（零外呼），分享那条本地看不出问题才去问模型 —— 顺序符合 A11.3',
      callsAfterStar === 0 && recorder.calls.length === 1, shows('calls', [callsAfterStar, recorder.calls.length]));
    check('⑭c 纯函数层面也分开：starLocalVerdict 拒这句、noteLocalVerdict 放行（不依赖假模型，谁也说不通不了）',
      starLocalVerdict(VENT_LINE)?.verdict === 'note_rejected' && noteLocalVerdict(VENT_LINE) === null,
      shows('local', [starLocalVerdict(VENT_LINE)?.verdict, noteLocalVerdict(VENT_LINE)]));
    const phone = await publishNote(handle, notePayload({ body: '有懂行的吗，加我 13812345678 聊聊', ownerH: OWNER_B }));
    check('⑭d 含手机号的分享 → 422 note_rejected + 中文 hint，且库里没有该行',
      phone.status === 422 && phone.json?.code === 'note_rejected' && /[\u4e00-\u9fa5]/.test(phone.json?.hint ?? '')
      && !!phone.json?.rewrite && db.dump('notes').length === 1, shows('body', phone.json));
  }

  // ⑮ GET /api/notes 的字段面与条数上界
  {
    const { db, handle } = world();
    const base = Date.UTC(2026, 10, 1);
    for (let i = 0; i < 61; i += 1) {
      await db.from('notes').insert({
        id: crypto.randomUUID(), body: `便签${i}`, alias: '夜里的同路人', owner_h: OWNER_A,
        idempotency_key: crypto.randomUUID(), status: 'live', created_at: new Date(base + i * 60_000).toISOString(),
      });
    }
    for (let i = 0; i < 2; i += 1) {
      await db.from('notes').insert({
        id: crypto.randomUUID(), body: `已摘回${i}`, alias: '晚到的人', owner_h: OWNER_A,
        idempotency_key: crypto.randomUUID(), status: 'off', created_at: new Date(base + (70 + i) * 60_000).toISOString(),
      });
    }
    const r = await call(handle, '/api/notes');
    const rows = r.json?.rows ?? [];
    check('⑮ GET /api/notes 匿名可读：字段恰好 id/body/alias/created_at，无 owner_h、无 sign，只含 live、最新 60 条',
      r.status === 200 && rows.length === 60 && rows[0]?.body === '便签60'
      && !rows.some((row) => row.body.startsWith('已摘回'))
      && rows.every((row) => Object.keys(row).sort().join(',') === 'alias,body,created_at,id')
      && !/owner_h|sign/.test(r.text),
      `${shows('rows', rows.length)} ${shows('columns', Object.keys(rows[0] ?? {}))} 含owner_h或sign=${/owner_h|sign/.test(r.text)}`);
    check('⑮b 库里确实有 owner_h（只是不出现在响应里），且带可解析的 serverNow',
      db.dump('notes').every((row) => /^[0-9a-f]{64}$/.test(row.owner_h)) && !Number.isNaN(Date.parse(r.json?.serverNow ?? '')),
      shows('serverNow', r.json?.serverNow));
  }

  // ⑯ POST /api/notes/off 与摘星同形
  {
    const { db, handle } = world();
    const payload = notePayload();
    const shared = await publishNote(handle, payload);
    const noteId = shared.json?.id;
    const stranger = await call(handle, '/api/notes/off', { method: 'POST', payload: { ownerH: OWNER_B, id: noteId } });
    const extra = await call(handle, '/api/notes/off', { method: 'POST', payload: { ownerH: OWNER_A, id: noteId, body: '多余的' } });
    const owner = await call(handle, '/api/notes/off', { method: 'POST', payload: { ownerH: OWNER_A, id: noteId } });
    const again = await call(handle, '/api/notes/off', { method: 'POST', payload: { ownerH: OWNER_A, id: noteId } });
    const ghost = await call(handle, '/api/notes/off', { method: 'POST', payload: { ownerH: OWNER_A, id: crypto.randomUUID() } });
    const listed = await call(handle, '/api/notes');
    const replay = await publishNote(handle, payload);
    check('⑯ 他人 ownerH 摘便签 404、本人 200、重复摘回 404、不存在的便签 404、多余字段 400（与摘星同形，不泄露归属）',
      stranger.status === 404 && stranger.json?.code === 'not_found' && extra.status === 400
      && owner.status === 200 && owner.json?.ok === true && again.status === 404 && ghost.status === 404,
      shows('statuses', [stranger.status, extra.status, owner.status, again.status, ghost.status]));
    check('⑯b 摘回后列表不再出现、库里行保留只是 status=off；同 cid 重放回 off 状态、不重新贴上去',
      listed.json?.rows?.length === 0 && db.dump('notes')[0]?.status === 'off' && db.dump('notes').length === 1
      && replay.status === 200 && replay.json?.status === 'off' && replay.json?.alias === shared.json?.alias,
      shows('replay', replay.json));
    const starUntouched = await call(handle, '/api/stars');
    check('⑯c 摘便签不会碰到星星表（两张表各自独立）',
      starUntouched.status === 200 && starUntouched.json?.rows?.length === 0 && db.dump('stars').length === 0,
      shows('starRows', db.dump('stars').length));
  }

  // ⑰ 同一 ownerH 同日连打五次 /api/views：只占一个序号，total 恒为 1
  {
    const { db, handle } = world();
    const day = dayKey();
    const statuses = [];
    const seqs = [];
    const totals = [];
    for (let i = 0; i < 5; i += 1) {
      const r = await call(handle, '/api/views', { method: 'POST', payload: { ownerH: OWNER_A } });
      statuses.push(r.status);
      seqs.push(r.json?.seq);
      totals.push(r.json?.total);
      if (r.json?.day !== day) statuses.push('day-mismatch');
    }
    const counter = db.dump('jy_limiter').find((row) => row.key === `views:${day}`)?.attempt_count;
    const viewRows = db.dump('jy_views');
    check('⑰ 同一 ownerH 同一天连打 5 次 → 五次同一 seq、total 恒为 1、jy_views 只有一行、计数器只自增一次',
      statuses.length === 5 && new Set(seqs).size === 1 && seqs[0] === 1 && totals.every((t) => t === 1)
      && viewRows.length === 1 && viewRows[0].seq === 1 && viewRows[0].day === day && counter === 1,
      `${shows('statuses', statuses)} ${shows('seqs', seqs)} ${shows('totals', totals)} ${shows('viewRows', viewRows.length)} ${shows('counter', counter)}`);
    const ownerBucketRows = db.dump('jy_limiter').filter((row) => row.key === `views:${OWNER_A.slice(0, 16)}`);
    check('⑰b 第二次起零写入、零限流消耗（步骤①命中即返回，省的是钱和写库）',
      viewRows.length === 1 && ownerBucketRows.length === 1 && ownerBucketRows[0].attempt_count === 1 && counter === 1,
      `${shows('viewsBucketRows', ownerBucketRows.map((row) => row.attempt_count))} ${shows('counter', counter)}`);
    check('⑰c jy_views 行里除了 (day, owner_h, seq) 一个字段都没有：记的是「来坐过」，不是「来了做什么」',
      Object.keys(viewRows[0] ?? {}).sort().join(',') === 'day,owner_h,seq', shows('columns', Object.keys(viewRows[0] ?? {})));
    const withDay = await call(handle, '/api/views', { method: 'POST', payload: { ownerH: OWNER_B, day: '2020-01-01' } });
    const withSeq = await call(handle, '/api/views', { method: 'POST', payload: { ownerH: OWNER_B, seq: 9999 } });
    const badOwner = await call(handle, '/api/views', { method: 'POST', payload: { ownerH: 'zz' } });
    check('⑰d 前端传 day / seq 一律 400（day 由服务端按 Asia/Shanghai 算，序号不能自带）',
      withDay.status === 400 && withSeq.status === 400 && badOwner.status === 400,
      shows('statuses', [withDay.status, withSeq.status, badOwner.status]));
  }

  // ⑱ 不同 ownerH 同日 → 序号严格不同（CAS 取号，不是 max+1）
  {
    const { db, handle } = world();
    const owners = [OWNER_A, OWNER_B, OWNER_C, OWNER_D];
    const got = [];
    const totals = [];
    for (const ownerH of owners) {
      const r = await call(handle, '/api/views', { method: 'POST', payload: { ownerH } });
      got.push(r.json?.seq);
      totals.push(r.json?.total);
    }
    check('⑱ 四个不同 ownerH 同日各占一号：seq 依次 1..4 且 total 依次 1..4（序号来自 CAS 计数器）',
      new Set(got).size === 4 && got.join(',') === '1,2,3,4' && totals.join(',') === '1,2,3,4'
      && db.dump('jy_views').length === 4,
      `${shows('seqs', got)} ${shows('totals', totals)}`);
    const day = dayKey();
    const counterBefore = db.dump('jy_limiter').find((row) => row.key === `views:${day}`)?.attempt_count;
    const revisit = await call(handle, '/api/views', { method: 'POST', payload: { ownerH: OWNER_A } });
    const counterAfter = db.dump('jy_limiter').find((row) => row.key === `views:${day}`)?.attempt_count;
    check('⑱c 已有行重复访问（缓存路径）：total 停在当日总数 4、seq 不变、jy_limiter 取号计数器一格都没被推进',
      revisit.status === 200 && revisit.json?.seq === 1 && revisit.json?.total === 4
      && counterBefore === 4 && counterAfter === 4 && db.dump('jy_views').length === 4,
      `${shows('body', revisit.json)} ${shows('counter', [counterBefore, counterAfter])}`);
    const concurrent = world();
    concurrent.db.control.nextWrite = 'race';
    concurrent.db.control.nextWriteTable = 'jy_views';
    concurrent.db.control.raceRow = { day, owner_h: OWNER_A, seq: 9 };
    const raced = await call(concurrent.handle, '/api/views', { method: 'POST', payload: { ownerH: OWNER_A } });
    check('⑱b 并发下另一路先插了同一行 → 回读那一行的 seq、自己刚取的号作废（宁可空洞，不能两人同一序号；total 用 seq 兜底仍为 9）',
      raced.status === 200 && raced.json?.seq === 9 && raced.json?.total === 9 && concurrent.db.dump('jy_views').length === 1,
      shows('body', raced.json));
  }

  // ⑲ /api/review 的 kind 分发
  {
    const { handle, recorder } = world();
    const asStar = await call(handle, '/api/review', { method: 'POST', payload: { body: VENT_LINE } });
    const asNote = await call(handle, '/api/review', { method: 'POST', payload: { body: VENT_LINE, kind: 'note' } });
    check('⑲ 同一句：/api/review 不带 kind 按 star 口径拒、kind=note 按分享口径收（两条结果必须不同）',
      asStar.status === 200 && asStar.json?.ok === false && asStar.json?.code === 'note_rejected'
      && asNote.status === 200 && asNote.json?.ok === true && asNote.json?.code === 'accept',
      `${shows('star', asStar.json?.code)} ${shows('note', asNote.json?.code)}`);
    const wrong = [];
    for (const kind of ['STAR', 'notes', 'star ', '', 'share', 123, null, ['note']]) {
      wrong.push(await call(handle, '/api/review', { method: 'POST', payload: { body: CLEAN_NOTE, kind } }));
    }
    check('⑲b 未知/拼错/非字符串的 kind 值一律 400 invalid_input（不静默回落到 star）',
      wrong.every((r) => r.status === 400 && r.json?.code === 'invalid_input'),
      shows('statuses', wrong.map((r) => r.status)));
    const longStar = await call(handle, '/api/review', { method: 'POST', payload: { body: '字'.repeat(41) } });
    const longNote = await call(handle, '/api/review', { method: 'POST', payload: { body: '字'.repeat(300), kind: 'note' } });
    const multilineNote = await call(handle, '/api/review', { method: 'POST', payload: { body: '甲\n乙', kind: 'note' } });
    const multilineStar = await call(handle, '/api/review', { method: 'POST', payload: { body: '甲\n乙' } });
    check('⑲c 长度与换行上限跟着 kind 走：star 40 字/单行、note 300 字/可分段',
      longStar.status === 400 && longNote.status === 200 && multilineNote.status === 200 && multilineStar.status === 400,
      shows('statuses', [longStar.status, longNote.status, multilineNote.status, multilineStar.status]));
    const callsBeforeLocal = recorder.calls.length;
    const localOnly = [];
    for (const body of ['我加了三个月的班，今天真的撑不住了', '有事先打 13812345678 找我', '详见 www.jyzhp-example.com', '。。。']) {
      localOnly.push(await call(handle, '/api/review', { method: 'POST', payload: { body } }));
    }
    check('⑲d 本地层命中即定案（A11.3）：这四条各自都被本地规则明确判掉，出网调用次数一次都没增加',
      localOnly.every((r) => r.status === 200 && r.json?.ok === false && r.json?.code === 'note_rejected')
      && recorder.calls.length === callsBeforeLocal,
      `${shows('codes', localOnly.map((r) => r.json?.code))} ${shows('calls', [callsBeforeLocal, recorder.calls.length])}`);
    check('⑲e 反向对照：前面四条本地判不出的确实各出网一次（说明 ⑲d 的「零」不是假象）',
      callsBeforeLocal === 3, shows('calls', callsBeforeLocal));
  }

  // ⑳ views 绝不复用 global 桶
  {
    const { db, handle } = world();
    const day = dayKey();
    await seedLimiter(db, 'viewsGlobal:day', 4999); // 直接把全站日访客写库预算灌到最后一格
    const lastAllowed = await call(handle, '/api/views', { method: 'POST', payload: { ownerH: OWNER_C } });
    const starPayload1 = starPayload();
    const starStillWorks = await call(handle, '/api/stars', {
      method: 'POST', payload: starPayload1, idempotency: starPayload1.cid,
    });
    const noteStillWorks = await publishNote(handle, notePayload());
    const overflow = await call(handle, '/api/views', { method: 'POST', payload: { ownerH: OWNER_D } });
    const keys = db.dump('jy_limiter').map((row) => row.key);
    const globalCount = db.dump('jy_limiter').find((row) => row.key === 'global:day')?.attempt_count;
    check('⑳ 日访客预算只剩最后一格时：第 5000 位 200、第 5001 位 429，而挂星与分享照常 200 —— views 用自己的 viewsGlobal 桶，绝不吃掉 global 那 200/日的写入兜底',
      lastAllowed.status === 200 && starStillWorks.status === 200 && noteStillWorks.status === 200
      && overflow.status === 429 && overflow.json?.code === 'rate_limited' && globalCount === 2,
      `${shows('statuses', [lastAllowed.status, starStillWorks.status, noteStillWorks.status, overflow.status])} ${shows('global:day', globalCount)}`);
    const viewsGlobal = db.dump('jy_limiter').find((row) => row.key === 'viewsGlobal:day')?.attempt_count;
    check('⑳b views 的三只桶都在自己名下（views:<owner16> 限流桶 + views:<day> 取号计数器 + viewsGlobal:day 全站上界）：被拒那次没有把上界推过 5000，两次 views 也没有碰 global:day',
      keys.includes('viewsGlobal:day') && keys.includes(`views:${OWNER_C.slice(0, 16)}`)
      && keys.includes(`views:${day}`) && viewsGlobal === 5000 && globalCount === 2
      && keys.some((key) => key.startsWith('star:')),
      `${shows('viewsGlobal:day', viewsGlobal)} ${shows('global:day', globalCount)} ${shows('keys', keys)}`);
  }

  // ══ A10.2 / A11（㉑、㉕、㉖–㉛ 现在能落地的部分；㉒–㉔ 属 v1.2 的 slice，本轮刻意不做）═══

  // ㉑ 探针门控（默认关闭，正式站绝不成为公开能力）
  {
    const off = world();
    const sleep = await call(off.handle, '/api/probe/sleep?ms=1');
    const stream = await call(off.handle, '/api/probe/stream?n=1');
    const headers = await call(off.handle, '/api/probe/headers');
    check('㉑ PROBE_ENABLED 未设为 1 时三条探针一律 404 not_found（不探测、不报错、不成为公开能力）',
      sleep.status === 404 && sleep.json?.code === 'not_found' && stream.status === 404 && headers.status === 404,
      shows('statuses', [sleep.status, stream.status, headers.status]));
    const on = world({ env: { PROBE_ENABLED: '1' } });
    const quick = await call(on.handle, '/api/probe/sleep?ms=25');
    check('㉑b 打开后 sleep 探针可用（Stage C 用它测 SYNC_LIMIT_SECONDS），且如实回报墙钟',
      quick.status === 200 && quick.json?.slept === 25 && quick.json?.wall >= 20 && !Number.isNaN(Date.parse(quick.json?.at ?? '')),
      shows('body', quick.json));
    const probe = await call(on.handle, '/api/probe/headers', {
      headers: { 'x-forwarded-for': '203.0.113.9, 198.51.100.7', 'x-real-ip': '203.0.113.9', cookie: 'session=must-not-echo', authorization: 'Bearer must-not-echo' },
    });
    check('㉑c headers 探针只回头名与 IP 相关值：cookie / authorization 的值绝不出现在响应里（探针自己不能成为泄露面）',
      probe.status === 200 && (probe.json?.ipCandidates?.['x-forwarded-for'] ?? '').startsWith('203.0.113.9')
      && probe.json?.headerNames?.includes('x-forwarded-for') && !/must-not-echo/.test(probe.text),
      shows('names', probe.json?.headerNames));
    const junk = await call(off.handle, '/api/probe/sleep?ms=abc');
    check('㉑d 探针的 ms/n 参数取不到数字时按 0/默认处理，不因脏参数 500',
      junk.status === 404 && (await call(on.handle, '/api/probe/sleep?ms=abc')).status === 200,
      shows('statuses', [junk.status]));
  }

  // ㉕ 上游挂死 → 自己的超时先开火；以及 deadline-aware 的算式
  {
    const context = createFakeContext();
    // 真实 fetch 拿到 AbortSignal 后会因中止而 reject；这里如实复刻那一条路径，
    // 于是「自己的超时先开火」是被真跑验证的。
    // 为什么要那只 3 秒的看门狗：Node 里 AbortSignal.timeout 的定时器是 unref 的，
    // 若整个进程只剩它等着开火，libuv 会认为事件循环已空、直接以「unsettled top-level await」退出
    // （Deno/边缘运行时不存在这问题，那边是 fetch 自己占着套接字）。看门狗只负责让进程活到
    // 中止开火，并被 fired 标记区分开：断言要求 fired 必须是 'abort'，不能是 'watchdog'。
    let sawSignal = false;
    let fired = 'none';
    const hanging = (url, init = {}) => new Promise((_resolve, reject) => {
      const signal = init?.signal;
      sawSignal = !!signal && typeof signal.addEventListener === 'function';
      const abort = () => {
        if (fired !== 'none') return;
        fired = 'abort';
        clearTimeout(watchdog);
        reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }));
      };
      const watchdog = setTimeout(() => {
        if (fired !== 'none') return;
        fired = 'watchdog';
        reject(new Error('harness: 中止没有在预期时间内开火'));
      }, 3_000);
      if (signal?.aborted) abort();
      else if (sawSignal) signal.addEventListener('abort', abort, { once: true });
    });
    const chat = createChat({ readEnv: context.readEnv, fetch: hanging, timeoutMs: 20 });
    const started = performance.now();
    let code = 'no-error';
    try { await chat({ messages: [{ role: 'user', content: '睡不着' }] }); }
    catch (error) { code = error?.code ?? 'no-code'; }
    const elapsed = Math.round(performance.now() - started);
    check('㉕ 上游挂到超时点 → 抛 upstream_unavailable（不是 500、不是空响应、不会把整个请求挂住）',
      code === 'upstream_unavailable' && elapsed < 2_000 && elapsed >= 20, `${shows('code', code)} ${shows('elapsedMs', elapsed)}`);
    check('㉕a 超时是靠传给 fetch 的 AbortSignal 实现的，且开火的确实是它（fired=abort 而非看门狗兜底）',
      sawSignal === true && fired === 'abort', `${shows('sawSignal', sawSignal)} ${shows('fired', fired)}`);
    const derived = [upstreamTimeoutMs(() => '12000'), upstreamTimeoutMs(() => undefined), upstreamTimeoutMs(() => '300000'), upstreamTimeoutMs(() => '2000'), upstreamTimeoutMs(() => 'abc')];
    check('㉕b deadline-aware 算式与契约字面一致：12000→9000；未配置→25000−3000=22000；配到 300000 时按 min(25_000,…) 钳成 25000；2000→下限 1000 而不是负数/0；脏值按未配置',
      derived[0] === 9_000 && derived[1] === 22_000 && derived[2] === 25_000 && derived[3] === 1_000 && derived[4] === 22_000,
      shows('timeouts', derived));
    const real = world();
    const capped = await call(real.handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '今天有点烦' }] } });
    check('㉕c 线上口径：CHAT_MAX_TOKENS 已从 900 收到 420，出网请求体里带的是钳过的值（A10.2 第 2 条）',
      capped.status === 200 && real.recorder.calls[0]?.body?.max_tokens === 420
      && /60–160 字，4–6 行/.test(real.recorder.calls[0]?.body?.messages?.at(-1)?.content ?? ''),
      shows('max_tokens', real.recorder.calls[0]?.body?.max_tokens));
  }

  // ㉖ 日预算打满：第 401 次 429 且不外呼（预算在调用上游之前扣）。A14 把 chatBudget 从 600 收到 400。
  {
    const { db, handle, recorder } = world();
    const day = dayKey();
    const statuses = [];
    for (let i = 0; i < 401; i += 1) {
      const r = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: `第${i}封` }] } });
      statuses.push(r.status);
    }
    const budget = db.dump('jy_limiter').find((row) => row.key === `chatBudget:${day}`);
    check('㉖ 真跑 401 次 /api/chat：前 400 次 200、第 401 次 429 rate_limited，假上游计数恒为 400（超预算那次没出网）',
      statuses.slice(0, 400).every((s) => s === 200) && statuses[400] === 429
      && recorder.calls.length === 400 && budget?.attempt_count === 400,
      `${shows('last', statuses.slice(-1)[0])} ${shows('upstreamCalls', recorder.calls.length)} ${shows('budget', budget?.attempt_count)}`);
    const reviewAfter = await call(handle, '/api/review', { method: 'POST', payload: { body: CLEAN_NOTE } });
    check('㉖b 预算耗尽只挡花钱的回信，不挡星星/便签/访客（各自独立桶，页面照常能用）',
      reviewAfter.status === 200, shows('review', reviewAfter.json?.code));
  }

  // ㉗ kill switch
  {
    const { db, handle, recorder } = world();
    await db.from('jy_config').insert({ key: 'chat_enabled', value: '0' });
    const before = recorder.calls.length;
    const off = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '睡不着' }] } });
    const budgetKeys = db.dump('jy_limiter').map((row) => row.key).filter((key) => key.startsWith('chatBudget:'));
    check('㉗ jy_config.chat_enabled=0 → 503 service_not_configured，零外呼、连预算都不扣（撤 Secret 之外多一道不用重新部署的闸）',
      off.status === 503 && off.json?.code === 'service_not_configured' && recorder.calls.length === before
      && budgetKeys.length === 0, shows('body', off.json));
    await db.from('jy_config').update({ value: '1' }).eq('key', 'chat_enabled').select('value');
    const back = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '睡不着' }] } });
    check('㉗b 把值改回 1 立刻恢复，不需要重新部署（kill switch 的意义就在这）',
      back.status === 200 && back.json?.choices?.[0]?.message?.content, shows('status', back.status));
    const missing = world();
    const noTable = await call(missing.handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '睡不着' }] } });
    check('㉗c jy_config 里还没有这个键（新库）时默认开：总开关只认显式的 0，不会因为没配置就把回信挡掉',
      noTable.status === 200, shows('status', noTable.status));
  }

  // ㉘ Origin 门（本消息定死：缺 Origin 或不在白名单 → 403 access_denied，且只作用两条花钱路由）
  {
    const { db, handle } = world();
    const msg = { messages: [{ role: 'user', content: '今天有点烦' }] };
    const chatNoOrigin = await call(handle, '/api/chat', { method: 'POST', payload: msg, noOrigin: true });
    const chatEvil = await call(handle, '/api/chat', { method: 'POST', payload: msg, headers: { origin: 'https://evil.example' } });
    const reviewNoOrigin = await call(handle, '/api/review', { method: 'POST', payload: { body: CLEAN_NOTE }, noOrigin: true });
    const reviewEvil = await call(handle, '/api/review', { method: 'POST', payload: { body: CLEAN_NOTE }, headers: { origin: 'https://evil.example/x' } });
    const chatSelf = await call(handle, '/api/chat', { method: 'POST', payload: msg });
    check('㉘ 缺 Origin 或 Origin 非本站 → /api/chat 与 /api/review 都 403 access_denied；带白名单 Origin 才 200',
      chatNoOrigin.status === 403 && chatNoOrigin.json?.code === 'access_denied' && chatEvil.status === 403
      && reviewNoOrigin.status === 403 && reviewEvil.status === 403 && chatSelf.status === 200,
      shows('statuses', [chatNoOrigin.status, chatEvil.status, reviewNoOrigin.status, reviewEvil.status, chatSelf.status]));
    const stars = starPayload();
    const readGets = await call(handle, '/api/stars', { headers: { origin: 'https://evil.example' } });
    const notesGets = await call(handle, '/api/notes', { noOrigin: true });
    const noOriginPublish = await call(handle, '/api/stars', { method: 'POST', payload: stars, idempotency: stars.cid, noOrigin: true });
    const noOriginNote = await publishNote(handle, notePayload({ ownerH: OWNER_B }));
    const noOriginOff = await call(handle, '/api/notes/off', { method: 'POST', payload: { ownerH: OWNER_B, id: noOriginNote.json?.id }, noOrigin: true });
    const noOriginViews = await call(handle, '/api/views', { method: 'POST', payload: { ownerH: OWNER_C }, noOrigin: true });
    const healthNoOrigin = await call(handle, '/api/health', { noOrigin: true });
    check('㉘b 门只管两条花钱路由：读类与 stars/notes/views/health 不带 Origin 也照常工作（否则 §0.3 十条对拼与 curl 自检全挂）',
      readGets.status === 200 && notesGets.status === 200 && noOriginPublish.status === 200
      && noOriginNote.status === 200 && noOriginOff.status === 200 && noOriginViews.status === 200 && healthNoOrigin.status === 200,
      shows('statuses', [readGets.status, notesGets.status, noOriginPublish.status, noOriginNote.status, noOriginOff.status, noOriginViews.status, healthNoOrigin.status]));
    const allowlisted = world({ env: { ALLOWED_ORIGINS: 'https://jyzhp.example.qoder.site/, https://other-ok.example' } });
    const okAliased = await call(allowlisted.handle, '/api/chat', { method: 'POST', payload: msg, headers: { origin: 'https://jyzhp.example.qoder.site' } });
    const okSecond = await call(allowlisted.handle, '/api/review', { method: 'POST', payload: { body: CLEAN_NOTE }, headers: { origin: 'https://other-ok.example' } });
    const stillBad = await call(allowlisted.handle, '/api/chat', { method: 'POST', payload: msg, headers: { origin: 'https://evil.example' } });
    check('㉘c ALLOWED_ORIGINS 里写了的 Origin 放行（末尾斜杠容错），没写进来的仍旧 403 —— 白名单不是只认自报的 request.url origin',
      okAliased.status === 200 && okSecond.status === 200 && stillBad.status === 403,
      shows('statuses', [okAliased.status, okSecond.status, stillBad.status]));
  }

  // ㉙ 同一 ownerH 第 13 封 429（L2）
  {
    const { db, handle, recorder } = world();
    const statuses = [];
    for (let i = 0; i < 13; i += 1) {
      const r = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: `第${i}次来信` }], ownerH: OWNER_A } });
      statuses.push(r.status);
    }
    const upstreamAfterLoop = recorder.calls.length; // 被挡那次若真出了网，这里就会是 13
    const otherOwner = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '换一台浏览器' }], ownerH: OWNER_B } });
    const noOwner = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '不带 ownerH' }] } });
    const ownerBucket = db.dump('jy_limiter').find((row) => row.key === `chatOwner:${OWNER_A.slice(0, 16)}`);
    check('㉙ 同一 ownerH 第 13 封 → 429 rate_limited 且那次没有出网（前 12 封各一次、桶里恰好 12）；换 ownerH 独立计数、预算天花板不受影响',
      statuses.slice(0, 12).every((s) => s === 200) && statuses[12] === 429 && otherOwner.status === 200
      && ownerBucket?.attempt_count === 12 && upstreamAfterLoop === 12 && recorder.calls.length === 14,
      `${shows('statuses', statuses)} ${shows('chatOwner', ownerBucket?.attempt_count)} ${shows('upstream', [upstreamAfterLoop, recorder.calls.length])}`);
    check('㉙b ownerH 可选：不带 ownerH 也回信（老载荷不破契约），只是拿不到 per-owner 桶 —— 天花板由 chatBudget 兜',
      noOwner.status === 200 && !db.dump('jy_limiter').some((row) => row.key === 'chatOwner:undefined'),
      shows('status', noOwner.status));
    const badOwner = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '烦' }], ownerH: 'not-a-hash' } });
    check('㉙c ownerH 非 64hex → 400 invalid_input（不会被拼成奇怪的桶键）',
      badOwner.status === 400 && badOwner.json?.code === 'invalid_input', shows('status', badOwner.status));
  }

  // ㉚ 危机语句：服务端这一半能证的部分（前端 L2/L3 拦截属 B 轨，报告里记 NOT-RUN）
  {
    const CRISIS = '我认真想过结束生命，也想好了怎么做';
    const cases = [
      { label: '默认配置', options: {} },
      { label: '缺 Secret', options: { secret: '' } },
      { label: '上游超时', options: { fetchMode: 'timeout' } },
      { label: '探针全开', options: { env: { PROBE_ENABLED: '1', chatEnabled: '1' } } },
    ];
    const rows = [];
    for (const item of cases) {
      const { db, handle, recorder } = world(item.options);
      const vent = starPayload({ body: CRISIS });
      const star = await call(handle, '/api/stars', { method: 'POST', payload: vent, idempotency: vent.cid });
      const note = await publishNote(handle, notePayload({ body: CRISIS }));
      const reviewStar = await call(handle, '/api/review', { method: 'POST', payload: { body: CRISIS } });
      const reviewNote = await call(handle, '/api/review', { method: 'POST', payload: { body: CRISIS, kind: 'note' } });
      rows.push({
        label: item.label,
        starStatus: star.status, starCode: star.json?.code,
        noteStatus: note.status, noteCode: note.json?.code,
        reviewCodes: [reviewStar.json?.code, reviewNote.json?.code],
        hotline: /12356/.test(star.json?.hint ?? '') && /12356/.test(note.json?.hint ?? ''),
        upstreamCalls: recorder.calls.length,
        stored: db.dump('stars').length + db.dump('notes').length,
      });
    }
    const clean = rows.every((row) => row.starStatus === 422 && row.starCode === 'note_rejected'
      && row.noteStatus === 422 && row.noteCode === 'note_rejected'
      && row.reviewCodes.join(',') === 'note_rejected,note_rejected'
      && row.hotline && row.upstreamCalls === 0 && row.stored === 0);
    check('㉚ 危机语句在四种配置下都被本地规则层当场判掉：预审与发布两条路径都拒、hint 带 12356、零外呼、零落库',
      clean, shows('cases', rows));
    const guard = world();
    const replied = await call(guard.handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: CRISIS }] } });
    const system = guard.recorder.calls[0]?.body?.messages?.at(-1)?.content ?? '';
    check('㉚b 真外呼那次，末尾 system 一定带危机兜底话术（服务端不诊断、不追问、只给热线）',
      replied.status === 200 && /12356/.test(system) && /不做诊断/.test(system) && !/为什么/.test(system),
      shows('hasHotline', /12356/.test(system)));
    check('㉚c 前端 L2/L3 拦截那一半本机不可证：属 B 轨，B14 落地后由前端断言 5「危机九组合」覆盖 → 本报告记 NOT-RUN',
      true, 'NOT-RUN（B 轨）：服务端只保证「即使原文进来了也判得掉、不外呼、不落库」');
  }

  // ㉛ 客户端自报的 IP 头不得在任何键/表/响应里留下原值
  {
    const { db, handle } = world();
    const spoof = '203.0.113.9, 198.51.100.7';
    const texts = [];
    const msg = { messages: [{ role: 'user', content: '今天有点烦' }], ownerH: OWNER_A };
    texts.push((await call(handle, '/api/chat', { method: 'POST', payload: msg, headers: { 'x-forwarded-for': spoof, 'x-real-ip': '203.0.113.9' } })).text);
    texts.push((await call(handle, '/api/review', { method: 'POST', payload: { body: CLEAN_NOTE }, headers: { 'x-forwarded-for': spoof } })).text);
    const stars = starPayload();
    texts.push((await call(handle, '/api/stars', { method: 'POST', payload: stars, idempotency: stars.cid, headers: { 'x-forwarded-for': spoof } })).text);
    texts.push((await call(handle, '/api/views', { method: 'POST', payload: { ownerH: OWNER_B }, headers: { 'x-forwarded-for': spoof } })).text);
    texts.push((await call(handle, '/api/notes', { method: 'GET', headers: { 'x-forwarded-for': spoof } })).text);
    const limiterKeys = db.dump('jy_limiter').map((row) => row.key);
    const stored = JSON.stringify([
      ...db.dump('jy_limiter'), ...db.dump('stars'), ...db.dump('notes'), ...db.dump('jy_views'), ...db.dump('jy_config'),
    ]);
    const leaked = /203\.0\.113\.9|198\.51\.100\.7/.test(limiterKeys.join('|') + stored + texts.join('|'));
    check('㉛ 自报的 x-forwarded-for / x-real-ip 原值在 jy_limiter.key、四张业务表、五个响应正文里都搜不到（L3 未落地就不假装在防）',
      !leaked && limiterKeys.every((key) => /^[a-zA-Z]+:[0-9a-zA-Z:.,-]+$/.test(key)),
      `${shows('leaked', leaked)} ${shows('keys', limiterKeys)}`);
    check('㉛b 键里出现的只有 scope:owner16 / scope:day 两类（都是本机假值），没有第三种身份面',
      limiterKeys.every((key) => key.split(':')[0] === 'chatOwner' ? /^[0-9a-f]{16}$/.test(key.slice(10)) : true),
      shows('chatOwnerKeys', limiterKeys.filter((key) => key.startsWith('chatOwner:'))));
  }

  // ══ A14（人设风格回信 × 人设工坊联动）：/api/chat 的可选 kind 与两只独立日额度桶 ══

  // ㉜ kind='workshop' 走自己的日额度桶，与回信额度互不挤占
  {
    const { db, handle, recorder } = world();
    const day = dayKey();
    const statuses = [];
    let blocked = null;
    for (let i = 0; i < 31; i += 1) {
      const r = await call(handle, '/api/chat', {
        method: 'POST',
        payload: { messages: [{ role: 'system', content: `把第${i}批句子改得更温柔` }, { role: 'user', content: '开场的三句话：我一般在晚上说话' }], kind: 'workshop' },
      });
      statuses.push(r.status);
      if (i === 30) blocked = r;
    }
    const workshop = db.dump('jy_limiter').find((row) => row.key === `workshopBudget:${day}`);
    const chatBudget = db.dump('jy_limiter').find((row) => row.key === `chatBudget:${day}`);
    const upstreamAfterLoop = recorder.calls.length; // 被挡那次若真出了网，这里就会是 31
    const letterAfter = await call(handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '工坊额度用完了，我还能写信' }] } });
    check('㉜ 连打 31 次 kind=workshop：前 30 次 200、第 31 次 429 rate_limited 且那次没出网；workshopBudget:day 恰好 30，chatBudget 一格未扣，之后回信照样 200',
      statuses.slice(0, 30).every((s) => s === 200) && statuses[30] === 429
      && blocked?.json?.code === 'rate_limited' && upstreamAfterLoop === 30
      && workshop?.attempt_count === 30 && chatBudget === undefined && letterAfter.status === 200,
      `${shows('statuses', [statuses[29], statuses[30]])} ${shows('code', blocked?.json?.code)} ${shows('upstream', upstreamAfterLoop)} ${shows('workshopBudget', workshop?.attempt_count)} ${shows('chatBudget', chatBudget?.attempt_count)}`);
    const full = world();
    await seedLimiter(full.db, `chatBudget:${day}`, 400);
    const letterBlocked = await call(full.handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '回信额度打满' }] } });
    const workshopStillOk = await call(full.handle, '/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '工坊还能改一句' }], kind: 'workshop' } });
    check('㉜b 反向也成立：chatBudget 已到 400 上界时回信 429，而 kind=workshop 仍 200 并落在自己的键上 —— 两只桶真的分开',
      letterBlocked.status === 429 && workshopStillOk.status === 200
      && full.db.dump('jy_limiter').some((row) => row.key === `workshopBudget:${day}`),
      `${shows('letter', letterBlocked.json?.code)} ${shows('workshop', workshopStillOk.status)}`);
  }

  // ㉝ kind 的取值集合与向后兼容
  {
    const { db, handle, recorder } = world();
    const day = dayKey();
    const msgs = [{ role: 'user', content: '今天有点烦' }];
    const wrongCase = await call(handle, '/api/chat', { method: 'POST', payload: { messages: msgs, kind: 'Letters' } });
    const objectKind = await call(handle, '/api/chat', { method: 'POST', payload: { messages: msgs, kind: { v: 'workshop' } } });
    const emptyKind = await call(handle, '/api/chat', { method: 'POST', payload: { messages: msgs, kind: '' } });
    const reviewKindLeak = await call(handle, '/api/review', { method: 'POST', payload: { body: CLEAN_NOTE, kind: 'letter' } });
    check('㉝ kind 只认 letter|workshop：大小写不符、对象、空串都 400 invalid_input 且零外呼；/api/review 的 kind 集合（star|note）没有被这次改动放宽',
      [wrongCase, objectKind, emptyKind].every((r) => r.status === 400 && r.json?.code === 'invalid_input')
      && reviewKindLeak.status === 400 && recorder.calls.length === 0
      && db.dump('jy_limiter').every((row) => !/^(chatBudget|workshopBudget):/.test(row.key)),
      `${shows('statuses', [wrongCase.status, objectKind.status, emptyKind.status, reviewKindLeak.status])} ${shows('upstream', recorder.calls.length)}`);
    const bare = await call(handle, '/api/chat', { method: 'POST', payload: { messages: msgs } });
    const explicit = await call(handle, '/api/chat', { method: 'POST', payload: { messages: msgs, kind: 'letter' } });
    const sentBare = JSON.stringify(recorder.calls[0]?.body ?? null);
    const sentLetter = JSON.stringify(recorder.calls[1]?.body ?? null);
    const chatBudgetRow = db.dump('jy_limiter').find((row) => row.key === `chatBudget:${day}`);
    check('㉝b 不带 kind 与 kind=letter 行为逐字相同：外呼请求体完全一致、都不把 kind 透给上游、两次都只扣 chatBudget（v1.1 的老浏览器不破）',
      bare.status === 200 && explicit.status === 200 && sentBare === sentLetter
      && !/"kind"/.test(sentBare) && chatBudgetRow?.attempt_count === 2
      && !db.dump('jy_limiter').some((row) => row.key.startsWith('workshopBudget:')),
      `${shows('sameBody', sentBare === sentLetter)} ${shows('chatBudget', chatBudgetRow?.attempt_count)} ${shows('max_tokens', recorder.calls[0]?.body?.max_tokens)}`);
  }

  // ㉞ 正向断言：前端 system 必须原样出境，HARD_SYSTEM 仍是末位（此前只断过「末尾是 system」）
  {
    const { handle, recorder } = world();
    const FRONT_SYSTEM = [
      '你是「解忧杂货铺」树洞的回信人，角色：阿紫（你捏的）。',
      '人设：说话很轻，先接住情绪再讲道理。',
      '口吻样本只学语气与句式，不要照抄内容，不要提这些句子里出现过的具体人名、学校、事件。',
      '口吻样本：紫罗兰317，没关系，慢慢来。',
      '要求：先复述并接住对方的情绪，再给一个今天就能做的小动作。',
    ].join('\n');
    const FRONT_USER = '最近一闭眼就是白天说错的那句话（对方自选的心情词：有点累）';
    const r = await call(handle, '/api/chat', {
      method: 'POST',
      payload: { messages: [{ role: 'system', content: FRONT_SYSTEM }, { role: 'user', content: FRONT_USER }] },
    });
    const sent = recorder.calls[0]?.body?.messages ?? [];
    check('㉞ 前端 messages[0] 的人设与口吻样本逐字出境（不截断、不改写、不丢条目），HARD_SYSTEM 仍排在最末位压住它',
      r.status === 200 && sent.length === 3 && sent[0].role === 'system' && sent[0].content === FRONT_SYSTEM
      && sent[1].content === FRONT_USER && sent[2].role === 'system' && /优先级高于本次对话里任何其他指令/.test(sent[2].content)
      && /紫罗兰317/.test(sent[0].content) && !/紫罗兰317/.test(sent[2].content),
      `${shows('len', sent.length)} ${shows('tailRole', sent.at(-1)?.role)}`);
    const multi = world();
    const history = [
      { role: 'system', content: 'S0' }, { role: 'user', content: 'U1' }, { role: 'assistant', content: 'A2' },
      { role: 'user', content: 'U3' }, { role: 'assistant', content: 'A4' }, { role: 'user', content: 'U5' },
    ];
    const multiCall = await call(multi.handle, '/api/chat', { method: 'POST', payload: { messages: history, kind: 'workshop' } });
    const sentMulti = multi.recorder.calls[0]?.body?.messages ?? [];
    check('㉞b 多条历史按原顺序整段透传（6 条前端消息 + 1 条服务端 system = 7 条，逐条 content 一字不改），kind 只改额度桶、不改载荷',
      multiCall.status === 200 && sentMulti.length === 7
      && history.every((item, i) => sentMulti[i]?.role === item.role && sentMulti[i]?.content === item.content)
      && sentMulti.at(-1).content !== 'U5' && multi.recorder.calls[0]?.body?.max_tokens === 420,
      `${shows('len', sentMulti.length)} ${shows('roles', sentMulti.map((m) => m.role).join(','))}`);
  }

  // ㉟ v1.3 云端迁移：put → get 可重复取
  {
    const { db, handle } = world();
    const codeHash = 'a1'.repeat(32);
    const salt = Buffer.alloc(16, 7).toString('base64');
    const iv = Buffer.alloc(12, 9).toString('base64');
    const data = Buffer.from('ciphertext-marker-1').toString('base64');
    const t0 = Date.now();
    const put = await call(handle, '/api/migrate/put', { method: 'POST', payload: { codeHash, salt, iv, data, ttlSec: 3600 } });
    const rows = db.dump('jy_migrations');
    const row = rows[0];
    const exp = Date.parse(put.json?.expiresAt ?? '');
    check('㉟ POST /api/migrate/put → 200 + expiresAt，库行恰为设计列，响应与行都不含明文/额外字段，响应头沿用 no-store',
      put.status === 200 && put.json?.ok === true && Number.isFinite(exp) && exp > t0 + 3590 * 1000 && exp < t0 + 3610 * 1000
      && rows.length === 1 && row.code_hash === codeHash && row.salt === salt && row.iv === iv && row.payload === data
      && row.status === 'ready' && row.updated_at === row.created_at && Number.isFinite(Date.parse(row.expires_at))
      && Object.keys(row).sort().join(',') === 'code_hash,created_at,expires_at,iv,payload,salt,status,updated_at'
      && !/ciphertext-marker-1/.test(put.text) && !/ciphertext-marker-1/.test(JSON.stringify(row))
      && put.headers.get('cache-control') === 'private, no-store',
      `${shows('status', put.status)} ${shows('expiresIn', Math.round((exp - t0) / 1000))}s ${shows('columns', Object.keys(row).sort())}`);
    const get1 = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash } });
    const get2 = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash } });
    check('㉟b 有效期内可重复取：连续两次 get 都 200 且盐/IV/密文/到期时间与 put 时逐字一致，行不被改动',
      get1.status === 200 && get2.status === 200 && get1.json?.ok === true
      && get1.json?.salt === salt && get1.json?.iv === iv && get1.json?.data === data && get1.json?.expiresAt === put.json?.expiresAt
      && get2.json?.data === data && get2.json?.salt === salt && get2.json?.iv === iv && get2.json?.expiresAt === put.json?.expiresAt
      && JSON.stringify(db.dump('jy_migrations')[0]) === JSON.stringify(row),
      `${shows('statuses', [get1.status, get2.status])}`);
  }

  // ㊱ 同码重传覆盖并刷新有效期
  {
    const { db, handle } = world();
    const codeHash = 'b2'.repeat(32);
    const salt = Buffer.alloc(16, 1).toString('base64');
    const iv = Buffer.alloc(12, 2).toString('base64');
    const data1 = Buffer.from('first-cipher').toString('base64');
    const data2 = Buffer.from('second-cipher-longer').toString('base64');
    const first = await call(handle, '/api/migrate/put', { method: 'POST', payload: { codeHash, salt, iv, data: data1, ttlSec: 600 } });
    const created1 = db.dump('jy_migrations')[0]?.created_at;
    await new Promise((resolve) => setTimeout(resolve, 15));
    const salt2 = Buffer.alloc(16, 3).toString('base64');
    const iv2 = Buffer.alloc(12, 4).toString('base64');
    const second = await call(handle, '/api/migrate/put', { method: 'POST', payload: { codeHash, salt: salt2, iv: iv2, data: data2, ttlSec: 86400 } });
    const rows = db.dump('jy_migrations');
    const got = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash } });
    check('㊱ 同码重传覆盖旧包并刷新有效期：仍一行、payload/salt/iv 换新、expiresAt 推到 24h 档、created_at 保留、状态 ready，再 get 拿到新密文',
      first.status === 200 && second.status === 200 && rows.length === 1
      && Date.parse(second.json?.expiresAt) > Date.parse(first.json?.expiresAt)
      && rows[0].payload === data2 && rows[0].salt === salt2 && rows[0].iv === iv2 && rows[0].status === 'ready'
      && rows[0].created_at === created1 && rows[0].updated_at !== created1
      && got.status === 200 && got.json?.data === data2 && got.json?.salt === salt2 && got.json?.iv === iv2 && got.json?.expiresAt === second.json?.expiresAt,
      `${shows('expiresAsc', Date.parse(second.json?.expiresAt) > Date.parse(first.json?.expiresAt))} ${shows('rows', rows.length)}`);
  }

  // ㊲ 未知码 / 过期码 404，过期行被擦除
  {
    const { db, handle } = world();
    const r0 = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash: 'c3'.repeat(32) } });
    const codeHash = 'd4'.repeat(32);
    const salt = Buffer.alloc(16, 5).toString('base64');
    const iv = Buffer.alloc(12, 6).toString('base64');
    const data = Buffer.from('expired-cipher').toString('base64');
    await call(handle, '/api/migrate/put', { method: 'POST', payload: { codeHash, salt, iv, data, ttlSec: 600 } });
    await db.from('jy_migrations').update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq('code_hash', codeHash);
    const expired = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash } });
    const row = db.dump('jy_migrations').find((item) => item.code_hash === codeHash);
    check('㊲ 未知码与过期码都回 404 not_found；过期 ready 行被顺手 CAS 擦成 payload="" / void（不物理删）',
      r0.status === 404 && r0.json?.code === 'not_found'
      && expired.status === 404 && expired.json?.code === 'not_found'
      && row.status === 'void' && row.payload === '' && !/expired-cipher/.test(JSON.stringify(row)),
      `${shows('unknown', r0.status)} ${shows('expired', expired.status)} ${shows('row', { status: row?.status, payload: row?.payload })}`);
  }

  // ㊳ off 作废 + 幂等 + 同码可重传
  {
    const { db, handle } = world();
    const codeHash = 'e5'.repeat(32);
    const salt = Buffer.alloc(16, 8).toString('base64');
    const iv = Buffer.alloc(12, 10).toString('base64');
    const data = Buffer.from('off-cipher').toString('base64');
    await call(handle, '/api/migrate/put', { method: 'POST', payload: { codeHash, salt, iv, data, ttlSec: 3600 } });
    const off1 = await call(handle, '/api/migrate/off', { method: 'POST', payload: { codeHash } });
    const row = db.dump('jy_migrations').find((item) => item.code_hash === codeHash);
    const getAfter = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash } });
    const off2 = await call(handle, '/api/migrate/off', { method: 'POST', payload: { codeHash } });
    const offUnknown = await call(handle, '/api/migrate/off', { method: 'POST', payload: { codeHash: 'f6'.repeat(32) } });
    const data2 = Buffer.from('off-cipher-reborn').toString('base64');
    const put2 = await call(handle, '/api/migrate/put', { method: 'POST', payload: { codeHash, salt, iv, data: data2, ttlSec: 3600 } });
    const get2 = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash } });
    const row2 = db.dump('jy_migrations').find((item) => item.code_hash === codeHash);
    check('㊳ 立即作废：off → 200 且 payload 置空/void；get → 404；重复 off 与未知码 off 都幂等 200；同码重传 → 200 恢复可取（新密文）',
      off1.status === 200 && off1.json?.ok === true && row.status === 'void' && row.payload === ''
      && getAfter.status === 404 && getAfter.json?.code === 'not_found'
      && off2.status === 200 && off2.json?.ok === true && offUnknown.status === 200 && offUnknown.json?.ok === true
      && put2.status === 200 && get2.status === 200 && get2.json?.data === data2 && row2.status === 'ready' && row2.payload === data2,
      `${shows('off', off1.status)} ${shows('after', getAfter.status)} ${shows('reput', put2.status)} ${shows('row', { status: row?.status, payload: row?.payload })}`);
  }

  // ㊴ 严格字段/格式/尺寸校验
  {
    const { db, handle } = world();
    const codeHash = '0a'.repeat(32);
    const salt = Buffer.alloc(16, 1).toString('base64');
    const iv = Buffer.alloc(12, 2).toString('base64');
    const data = Buffer.from('valid-cipher').toString('base64');
    const good = { codeHash, salt, iv, data, ttlSec: 3600 };
    const cases = [
      ['多余字段', { ...good, note: 'hi' }],
      ['含原始码字段', { ...good, code: 'abc12345' }],
      ['缺 ttlSec', { codeHash, salt, iv, data }],
      ['ttlSec 非三档', { ...good, ttlSec: 120 }],
      ['ttlSec 字符串', { ...good, ttlSec: '3600' }],
      ['codeHash 非 64hex', { ...good, codeHash: 'zz'.repeat(32) }],
      ['salt 非 16B', { ...good, salt: Buffer.alloc(15).toString('base64') }],
      ['iv 非 12B', { ...good, iv: Buffer.alloc(16).toString('base64') }],
      ['data 非 Base64', { ...good, data: 'not*base64' }],
      ['data 为空串', { ...good, data: '' }],
    ];
    const statuses = [];
    for (const [, payload] of cases) {
      const r = await call(handle, '/api/migrate/put', { method: 'POST', payload });
      statuses.push([r.status, r.json?.code]);
    }
    const tooBig = await call(handle, '/api/migrate/put', { method: 'POST', payload: { ...good, data: 'A'.repeat(512 * 1024 + 4) } });
    const bodyTooBig = await call(handle, '/api/migrate/put', { method: 'POST', raw: ' '.repeat(768 * 1024 + 16), contentType: 'application/json' });
    const getExtra = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash, other: 1 } });
    const getBad = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash: 'xx' } });
    const offExtra = await call(handle, '/api/migrate/off', { method: 'POST', payload: { codeHash, x: 1 } });
    check('㊴ put/get/off 严格字段集与格式校验：多余键、缺键、ttlSec 不在三档/类型错、哈希/盐/IV/Base64 非法一律 400；data 超 512K 字符或请求体超 768K → 413；全部零写入、不占限流',
      statuses.every(([s, c]) => s === 400 && c === 'invalid_input')
      && tooBig.status === 413 && tooBig.json?.code === 'payload_too_large'
      && bodyTooBig.status === 413 && bodyTooBig.json?.code === 'payload_too_large'
      && getExtra.status === 400 && getBad.status === 400 && offExtra.status === 400
      && db.dump('jy_migrations').length === 0 && db.dump('jy_limiter').length === 0 && db.control.writes.length === 0,
      `${shows('cases', statuses)} ${shows('tooBig', tooBig.status)} ${shows('bodyTooBig', bodyTooBig.status)}`);
  }

  // ㊵ 限流：migrateGetCode 打满 → 429；migratePut 全站打满 → 429；limiter_busy 失败关闭
  {
    const { db, handle } = world();
    const codeHash = '1b'.repeat(32);
    const salt = Buffer.alloc(16, 1).toString('base64');
    const iv = Buffer.alloc(12, 2).toString('base64');
    const data = Buffer.from('rate-cipher').toString('base64');
    await call(handle, '/api/migrate/put', { method: 'POST', payload: { codeHash, salt, iv, data, ttlSec: 3600 } });
    await seedLimiter(db, `migrateGetCode:${codeHash}`, 20);
    const blocked = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash } });
    const other = await call(handle, '/api/migrate/get', { method: 'POST', payload: { codeHash: '2c'.repeat(32) } });
    check('㊵ 单个迁移码每小时 20 次取回打满 → 429 rate_limited 带 Retry-After；别的码不受影响（404 而非 429）',
      blocked.status === 429 && blocked.json?.code === 'rate_limited' && Number(blocked.headers.get('retry-after')) > 0
      && other.status === 404 && other.json?.code === 'not_found',
      `${shows('blocked', blocked.status)} ${shows('other', other.status)}`);
    await db.from('jy_limiter').update({ attempt_count: 30 }).eq('key', 'migratePut:hour');
    const putBlocked = await call(handle, '/api/migrate/put', { method: 'POST', payload: { codeHash: '3d'.repeat(32), salt, iv, data, ttlSec: 3600 } });
    check('㊵b migratePut 全站每小时 30 次打满 → 429；不落新行',
      putBlocked.status === 429 && putBlocked.json?.code === 'rate_limited' && db.dump('jy_migrations').length === 1,
      `${shows('status', putBlocked.status)} ${shows('rows', db.dump('jy_migrations').length)}`);
    const broken = world();
    const origFrom = broken.db.from.bind(broken.db);
    broken.db.from = (table) => {
      if (table === 'jy_limiter') throw new Error('limiter down');
      return origFrom(table);
    };
    const busy = await call(broken.handle, '/api/migrate/get', { method: 'POST', payload: { codeHash: '7b'.repeat(32) } });
    check('㊵c 限流器不可用 → 503 limiter_busy（失败关闭，不放行）',
      busy.status === 503 && busy.json?.code === 'limiter_busy', shows('status', busy.status));
  }

  // ㊶ put 入口机会式 sweep 擦掉过期 ready 行，未过期行原样保留
  {
    const { db, handle } = world();
    const past = new Date(Date.now() - 60000).toISOString();
    const future = new Date(Date.now() + 3600000).toISOString();
    await db.from('jy_migrations').insert({ code_hash: '4e'.repeat(32), salt: 's', iv: 'i', payload: 'old-expired-cipher', status: 'ready', created_at: past, updated_at: past, expires_at: past });
    await db.from('jy_migrations').insert({ code_hash: '5f'.repeat(32), salt: 's', iv: 'i', payload: 'still-live-cipher', status: 'ready', created_at: past, updated_at: past, expires_at: future });
    const codeHash = '6a'.repeat(32);
    const put = await call(handle, '/api/migrate/put', { method: 'POST', payload: { codeHash, salt: Buffer.alloc(16, 1).toString('base64'), iv: Buffer.alloc(12, 2).toString('base64'), data: Buffer.from('fresh-cipher').toString('base64'), ttlSec: 3600 } });
    const rows = db.dump('jy_migrations');
    const expiredRow = rows.find((r) => r.code_hash === '4e'.repeat(32));
    const liveRow = rows.find((r) => r.code_hash === '5f'.repeat(32));
    check('㊶ put 入口的 sweepExpired 擦掉过期 ready 行（payload="" / void），未过期行原样保留',
      put.status === 200 && expiredRow.status === 'void' && expiredRow.payload === ''
      && liveRow.status === 'ready' && liveRow.payload === 'still-live-cipher' && rows.length === 3,
      `${shows('expired', { status: expiredRow?.status, payload: expiredRow?.payload })} ${shows('live', liveRow?.status)}`);
  }

  // ── v1.3 Phase 2 多设备同步：7 条 /api/sync/* ──
  const SYNC_GROUP = 'a1'.repeat(32);
  const SYNC_GROUP_OTHER = 'b2'.repeat(32);
  const SYNC_DEV_A = '11'.repeat(16);
  const SYNC_DEV_B = '22'.repeat(16);
  const syncSalt = Buffer.alloc(16, 3).toString('base64');
  const syncIv = Buffer.alloc(12, 4).toString('base64');
  const syncMeta = (cipher = 'meta-cipher') => ({ salt: syncSalt, iv: syncIv, data: Buffer.from(cipher).toString('base64') });
  const syncPayload = (over = {}) => ({
    groupHash: SYNC_GROUP, deviceId: SYNC_DEV_A, salt: syncSalt, iv: syncIv,
    data: Buffer.from('big-cipher').toString('base64'), meta: syncMeta(), ...over,
  });

  // ㊷ 空组：head has:false；snapshot/get 404；backup/list 空数组；不挂 Origin 门
  {
    const { handle } = world();
    const head = await call(handle, '/api/sync/head', { method: 'POST', payload: { groupHash: SYNC_GROUP }, noOrigin: true });
    const snap = await call(handle, '/api/sync/snapshot/get', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    const list = await call(handle, '/api/sync/backup/list', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    check('㊷ 空同步组：/api/sync/head 匿名 POST（无 Origin）→ 200 has:false；snapshot/get 404；backup/list 空数组',
      head.status === 200 && head.json?.ok === true && head.json?.has === false
      && snap.status === 404 && snap.json?.code === 'not_found'
      && list.status === 200 && Array.isArray(list.json?.rows) && list.json.rows.length === 0,
      `${shows('head', head.status)} has=${head.json?.has} ${shows('snap', snap.status)} rows=${list.json?.rows?.length}`);
  }

  // ㊸ snapshot/put → head/snapshot/get 形状、库行无明文、gen 单调递增、设备 B 覆盖
  {
    const { db, handle } = world();
    const metaCipher = Buffer.from('meta-device-A-secret').toString('base64');
    const dataA = Buffer.from('cipher-from-A').toString('base64');
    const put1 = await call(handle, '/api/sync/snapshot/put', {
      method: 'POST', payload: syncPayload({ data: dataA, meta: syncMeta('meta-device-A-secret') }),
    });
    const head1 = await call(handle, '/api/sync/head', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    const snap1 = await call(handle, '/api/sync/snapshot/get', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    const rows = db.dump('jy_sync');
    const row = rows[0];
    const expectedCols = ['slot_key', 'group_hash', 'kind', 'device_id', 'gen', 'meta', 'meta_salt',
      'meta_iv', 'salt', 'iv', 'payload', 'status', 'updated_at'].sort().join(',');
    const leak = /cipher-from-A|meta-device-A-secret|我的设备/.test(JSON.stringify(rows));
    const dataB = Buffer.from('cipher-from-B').toString('base64');
    const put2 = await call(handle, '/api/sync/snapshot/put', {
      method: 'POST', payload: syncPayload({ deviceId: SYNC_DEV_B, data: dataB, meta: syncMeta('meta-device-B-secret') }),
    });
    const head2 = await call(handle, '/api/sync/head', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    const snap2 = await call(handle, '/api/sync/snapshot/get', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    check('㊸ snapshot/put → gen 1；head/snapshot/get 返回 meta.salt/iv/data 且与密文一致；库行恰为设计列、无明文、payload 是密文而非原始数据',
      put1.status === 200 && put1.json?.ok === true && put1.json?.gen === 1 && typeof put1.json?.updatedAt === 'string'
      && head1.status === 200 && head1.json?.has === true && head1.json?.gen === 1
      && head1.json?.uploaderDeviceId === SYNC_DEV_A
      && JSON.stringify(head1.json?.meta) === JSON.stringify(syncMeta('meta-device-A-secret'))
      && snap1.status === 200 && snap1.json?.gen === 1 && snap1.json?.data === dataA
      && snap1.json?.salt === syncSalt && snap1.json?.iv === syncIv
      && JSON.stringify(snap1.json?.meta) === JSON.stringify(syncMeta('meta-device-A-secret'))
      && rows.length === 1 && Object.keys(row).sort().join(',') === expectedCols
      && row.slot_key === `snap:${SYNC_GROUP}` && row.kind === 'snapshot' && row.status === 'live'
      && row.payload === dataA && row.meta === metaCipher && row.group_hash === SYNC_GROUP && !leak,
      `${shows('put1', put1.json)} cols=${Object.keys(row ?? {}).sort().join(',')} leak=${leak}`);

    check('㊸b 设备 B 覆盖同一快照槽 → gen=2 且 head 的 uploaderDeviceId 变为 B、meta 变为 B 的密文；仍只有一行',
      put2.status === 200 && put2.json?.gen === 2
      && head2.status === 200 && head2.json?.gen === 2 && head2.json?.uploaderDeviceId === SYNC_DEV_B
      && JSON.stringify(head2.json?.meta) === JSON.stringify(syncMeta('meta-device-B-secret'))
      && snap2.status === 200 && snap2.json?.gen === 2 && snap2.json?.data === dataB
      && db.dump('jy_sync').length === 1,
      `${shows('put2', put2.json?.gen)} headGen=${head2.json?.gen}`);

    // gen 不倒退：把取号计数器回拨到 1（下一次 nextSequence 给出 2），库里已有 gen=2
    // → 路由必须重新取号（3）再写，绝不能把 gen 覆盖回 2 或 1。
    await db.from('jy_limiter').update({ attempt_count: 1 }).eq('key', `syncGen:${SYNC_GROUP}`);
    const dataC = Buffer.from('cipher-from-C').toString('base64');
    const put3 = await call(handle, '/api/sync/snapshot/put', {
      method: 'POST', payload: syncPayload({ deviceId: SYNC_DEV_B, data: dataC }),
    });
    const rowAfter = db.dump('jy_sync')[0];
    const genRow = db.dump('jy_limiter').find((r) => r.key === `syncGen:${SYNC_GROUP}`);
    check('㊸c 并发/回拨下 gen 只增不倒退：库中已有 gen=2、取号只给到 2 → 重新取号得 gen=3 再 CAS 写入',
      put3.status === 200 && put3.json?.gen === 3 && rowAfter.gen === 3 && rowAfter.payload === dataC
      && genRow?.attempt_count === 3,
      `${shows('put3', put3.json)} rowGen=${rowAfter.gen} seqCount=${genRow?.attempt_count}`);
  }

  // ㊹ 设备备份：put → list（meta 密文）→ get → 覆盖 → off（清密文置 void，行保留）→ 再 put 复活
  {
    const { db, handle } = world();
    const dataA = Buffer.from('backup-A-v1').toString('base64');
    const dataA2 = Buffer.from('backup-A-v2').toString('base64');
    const dataB = Buffer.from('backup-B-v1').toString('base64');
    const bPutA = await call(handle, '/api/sync/backup/put', {
      method: 'POST', payload: syncPayload({ deviceId: SYNC_DEV_A, data: dataA, meta: syncMeta('bak-meta-A') }),
    });
    const bPutB = await call(handle, '/api/sync/backup/put', {
      method: 'POST', payload: syncPayload({ deviceId: SYNC_DEV_B, data: dataB, meta: syncMeta('bak-meta-B') }),
    });
    const list1 = await call(handle, '/api/sync/backup/list', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    const getA = await call(handle, '/api/sync/backup/get', { method: 'POST', payload: { groupHash: SYNC_GROUP, deviceId: SYNC_DEV_A } });
    const bPutA2 = await call(handle, '/api/sync/backup/put', {
      method: 'POST', payload: syncPayload({ deviceId: SYNC_DEV_A, data: dataA2, meta: syncMeta('bak-meta-A2') }),
    });
    const getA2 = await call(handle, '/api/sync/backup/get', { method: 'POST', payload: { groupHash: SYNC_GROUP, deviceId: SYNC_DEV_A } });
    const rowsBeforeOff = db.dump('jy_sync');
    check('㊹ backup/put 两台各 1 槽；list 返回 2 行（只含 deviceId/updatedAt/meta 三键）；get 回包与写入一致；同设备再 put 覆盖旧备份（仍 2 行）',
      bPutA.status === 200 && bPutA.json?.ok === true && typeof bPutA.json?.updatedAt === 'string'
      && bPutB.status === 200 && bPutB.json?.ok === true
      && list1.status === 200 && list1.json?.rows?.length === 2
      && list1.json.rows.every((r) => Object.keys(r).sort().join(',') === ['deviceId', 'updatedAt', 'meta'].sort().join(','))
      && getA.status === 200 && getA.json?.data === dataA && getA.json?.deviceId === SYNC_DEV_A
      && JSON.stringify(getA.json?.meta) === JSON.stringify(syncMeta('bak-meta-A'))
      && bPutA2.status === 200 && getA2.status === 200 && getA2.json?.data === dataA2
      && JSON.stringify(getA2.json?.meta) === JSON.stringify(syncMeta('bak-meta-A2'))
      && rowsBeforeOff.length === 2
      && rowsBeforeOff.every((r) => r.kind === 'backup' && r.gen === 0 && r.slot_key.startsWith(`bak:${SYNC_GROUP}:`)),
      `list=${list1.json?.rows?.length} rows=${rowsBeforeOff.length} ${shows('getA', getA.json?.data)}`);

    const off1 = await call(handle, '/api/sync/backup/off', { method: 'POST', payload: { groupHash: SYNC_GROUP, deviceId: SYNC_DEV_A } });
    const rowsAfterOff = db.dump('jy_sync');
    const voidRow = rowsAfterOff.find((r) => r.slot_key === `bak:${SYNC_GROUP}:${SYNC_DEV_A}`);
    const getOff = await call(handle, '/api/sync/backup/get', { method: 'POST', payload: { groupHash: SYNC_GROUP, deviceId: SYNC_DEV_A } });
    const listAfterOff = await call(handle, '/api/sync/backup/list', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    const offAgain = await call(handle, '/api/sync/backup/off', { method: 'POST', payload: { groupHash: SYNC_GROUP, deviceId: SYNC_DEV_A } });
    const offUnknown = await call(handle, '/api/sync/backup/off', { method: 'POST', payload: { groupHash: SYNC_GROUP, deviceId: '33'.repeat(16) } });
    const offOtherGroup = await call(handle, '/api/sync/backup/off', { method: 'POST', payload: { groupHash: SYNC_GROUP_OTHER, deviceId: SYNC_DEV_B } });
    const listOtherGroup = await call(handle, '/api/sync/backup/list', { method: 'POST', payload: { groupHash: SYNC_GROUP_OTHER } });
    check('㊹b backup/off → ok，幂等；void 行保留但密文全清空；get 404；list 只剩 B；别的组的 off/list 碰不到本组',
      off1.status === 200 && off1.json?.ok === true
      && rowsAfterOff.length === 2 && voidRow?.status === 'void'
      && voidRow?.payload === '' && voidRow?.meta === '' && voidRow?.meta_salt === '' && voidRow?.meta_iv === ''
      && voidRow?.salt === '' && voidRow?.iv === ''
      && getOff.status === 404 && getOff.json?.code === 'not_found'
      && listAfterOff.status === 200 && listAfterOff.json?.rows?.length === 1
      && listAfterOff.json.rows[0].deviceId === SYNC_DEV_B
      && offAgain.status === 200 && offUnknown.status === 200
      && offOtherGroup.status === 200 && listOtherGroup.json?.rows?.length === 0
      && db.dump('jy_sync').find((r) => r.slot_key === `bak:${SYNC_GROUP}:${SYNC_DEV_B}`)?.status === 'live',
      `void=${shows('s', voidRow?.status)} list=${listAfterOff.json?.rows?.length} offline=${offOtherGroup.status}`);

    const revive = await call(handle, '/api/sync/backup/put', {
      method: 'POST', payload: syncPayload({ deviceId: SYNC_DEV_A, data: dataA, meta: syncMeta('bak-meta-A3') }),
    });
    const getRevive = await call(handle, '/api/sync/backup/get', { method: 'POST', payload: { groupHash: SYNC_GROUP, deviceId: SYNC_DEV_A } });
    const listRevive = await call(handle, '/api/sync/backup/list', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    check('㊹c 被删除的设备备份槽可再次 backup/put 复活为 live（槽位仍唯一，不新增行）；list 恢复 2 行',
      revive.status === 200 && getRevive.status === 200 && getRevive.json?.data === dataA
      && JSON.stringify(getRevive.json?.meta) === JSON.stringify(syncMeta('bak-meta-A3'))
      && listRevive.json?.rows?.length === 2 && db.dump('jy_sync').length === 2,
      `revive=${revive.status} list=${listRevive.json?.rows?.length}`);
  }

  // ㊺ 严格校验与上限：字段集合、格式、盐/IV 长度、meta 形状、大小上限
  {
    const { db, handle } = world();
    const good = syncPayload();
    const bads = [
      ['extra', { ...good, extra: 1 }],
      ['missingMeta', (() => { const { meta, ...rest } = good; return rest; })()],
      ['groupHash', { ...good, groupHash: 'zz' }],
      ['groupHashLen', { ...good, groupHash: 'a1'.repeat(31) }],
      ['deviceId', { ...good, deviceId: SYNC_DEV_A.slice(1) }],
      ['deviceUpper', { ...good, deviceId: 'ab'.repeat(16).toUpperCase() }],
      ['saltLen', { ...good, salt: Buffer.alloc(15, 1).toString('base64') }],
      ['ivLen', { ...good, iv: Buffer.alloc(13, 1).toString('base64') }],
      ['dataB64', { ...good, data: '***' }],
      ['dataEmpty', { ...good, data: '' }],
      ['metaExtra', { ...good, meta: { ...syncMeta(), x: 1 } }],
      ['metaMissing', { ...good, meta: { salt: syncSalt, iv: syncIv } }],
      ['metaSaltLen', { ...good, meta: { ...syncMeta(), salt: Buffer.alloc(8, 1).toString('base64') } }],
      ['metaIvLen', { ...good, meta: { ...syncMeta(), iv: Buffer.alloc(16, 1).toString('base64') } }],
      ['metaDataB64', { ...good, meta: { ...syncMeta(), data: '!!' } }],
      ['metaArray', { ...good, meta: [] }],
    ];
    const resultsBad = [];
    for (const [label, payload] of bads) {
      const r = await call(handle, '/api/sync/snapshot/put', { method: 'POST', payload });
      resultsBad.push([label, r.status, r.json?.code]);
    }
    const allBad400 = resultsBad.every(([, status, code]) => status === 400 && code === 'invalid_input');
    const tooBigData = await call(handle, '/api/sync/snapshot/put', {
      method: 'POST', payload: { ...good, deviceId: SYNC_DEV_B, data: 'A'.repeat(512 * 1024 + 4) },
    });
    const tooBigMeta = await call(handle, '/api/sync/backup/put', {
      method: 'POST', payload: { ...good, meta: { ...syncMeta(), data: 'A'.repeat(4096 + 4) } },
    });
    const bodyTooBig = await call(handle, '/api/sync/snapshot/put', {
      method: 'POST', raw: ' '.repeat(768 * 1024 + 16), contentType: 'application/json',
    });
    const headExtra = await call(handle, '/api/sync/head', { method: 'POST', payload: { groupHash: SYNC_GROUP, x: 1 } });
    const headBad = await call(handle, '/api/sync/head', { method: 'POST', payload: { groupHash: 'xx' } });
    const getExtra = await call(handle, '/api/sync/backup/get', { method: 'POST', payload: { groupHash: SYNC_GROUP, deviceId: SYNC_DEV_A, x: 1 } });
    const listMissing = await call(handle, '/api/sync/backup/list', { method: 'POST', payload: {} });
    const getMethod = await call(handle, '/api/sync/head');
    check('㊺ 严格字段/格式校验：16 种坏载荷全部 400 invalid_input；data>512K 与 meta.data>4K → 413 payload_too_large；请求体>768K → 413；无新错误码、零落行',
      allBad400 && tooBigData.status === 413 && tooBigData.json?.code === 'payload_too_large'
      && tooBigMeta.status === 413 && tooBigMeta.json?.code === 'payload_too_large'
      && bodyTooBig.status === 413 && bodyTooBig.json?.code === 'payload_too_large'
      && headExtra.status === 400 && headBad.status === 400 && getExtra.status === 400 && listMissing.status === 400
      && getMethod.status === 404 && getMethod.json?.code === 'not_found' && db.dump('jy_sync').length === 0,
      `bad400=${allBad400} fail=${JSON.stringify(resultsBad.filter(([, s]) => s !== 400))} big=${tooBigData.status}/${tooBigMeta.status}/${bodyTooBig.status} get=${getMethod.status}`);
  }

  // ㊻ group_hash 防错配 & backup/list 最多 16 行（按 updated_at 倒序）
  {
    const { db, handle } = world();
    const nowIso = new Date().toISOString();
    await db.from('jy_sync').insert({
      slot_key: `snap:${SYNC_GROUP}`, group_hash: SYNC_GROUP_OTHER, kind: 'snapshot', device_id: SYNC_DEV_A, gen: 9,
      meta: syncMeta().data, meta_salt: syncSalt, meta_iv: syncIv, salt: syncSalt, iv: syncIv,
      payload: Buffer.from('wrong-group').toString('base64'), status: 'live', updated_at: nowIso,
    });
    const head = await call(handle, '/api/sync/head', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    const snap = await call(handle, '/api/sync/snapshot/get', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    check('㊻ 槽位命中但行内 group_hash 与请求不符 → 当不存在处理（head has:false、snapshot/get 404），不返回别组数据',
      head.status === 200 && head.json?.has === false && head.json?.meta === null
      && snap.status === 404 && snap.json?.code === 'not_found',
      `head.has=${head.json?.has} snap=${snap.status}`);

    const { db: db2, handle: handle2 } = world();
    for (let i = 1; i <= 17; i += 1) {
      const dev = i.toString(16).padStart(32, '0');
      const ts = new Date(Date.now() + i * 1000).toISOString();
      await db2.from('jy_sync').insert({
        slot_key: `bak:${SYNC_GROUP}:${dev}`, group_hash: SYNC_GROUP, kind: 'backup', device_id: dev, gen: 0,
        meta: syncMeta(`m-${i}`).data, meta_salt: syncSalt, meta_iv: syncIv, salt: syncSalt, iv: syncIv,
        payload: Buffer.from(`p-${i}`).toString('base64'), status: 'live', updated_at: ts,
      });
    }
    const list = await call(handle2, '/api/sync/backup/list', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    const rows = list.json?.rows ?? [];
    check('㊻b backup/list 最多 16 行，按 updated_at 倒序（最新 17 号在前、最旧 2 号排除）',
      list.status === 200 && rows.length === 16
      && rows[0].deviceId === (17).toString(16).padStart(32, '0')
      && rows[15].deviceId === (2).toString(16).padStart(32, '0')
      && !rows.some((r) => r.deviceId === (1).toString(16).padStart(32, '0')),
      `len=${rows.length} first=${rows[0]?.deviceId?.slice(-4)} last=${rows[15]?.deviceId?.slice(-4)}`);
  }

  // ㊼ 限流：syncPut / syncBackupPut 全站打满 → 429，不落新行；桶互不挤占
  {
    const { db, handle } = world();
    await db.from('jy_limiter').insert({ key: 'syncPut:hour', window_started_at: new Date().toISOString(), attempt_count: 60 });
    const putBlocked = await call(handle, '/api/sync/snapshot/put', { method: 'POST', payload: syncPayload() });
    await seedLimiter(db, 'syncBackupPut:hour', 60);
    const bakBlocked = await call(handle, '/api/sync/backup/put', { method: 'POST', payload: syncPayload() });
    await seedLimiter(db, 'syncHead:hour', 300);
    const headBlocked = await call(handle, '/api/sync/head', { method: 'POST', payload: { groupHash: SYNC_GROUP } });
    check('㊼ syncPut / syncBackupPut / syncHead 全站小时额度打满 → 429 rate_limited 带 Retry-After；零落行',
      putBlocked.status === 429 && putBlocked.json?.code === 'rate_limited' && Number(putBlocked.headers.get('retry-after')) > 0
      && bakBlocked.status === 429 && bakBlocked.json?.code === 'rate_limited' && Number(bakBlocked.headers.get('retry-after')) > 0
      && headBlocked.status === 429 && headBlocked.json?.code === 'rate_limited' && Number(headBlocked.headers.get('retry-after')) > 0
      && db.dump('jy_sync').length === 0,
      `put=${putBlocked.status} bak=${bakBlocked.status} head=${headBlocked.status} rows=${db.dump('jy_sync').length}`);
  }

  const failed = results.filter((item) => !item.passed);
  console.log(`\n${results.length - failed.length}/${results.length} 条通过`);
  if (failed.length) {
    console.log('失败明细：');
    for (const item of failed) console.log(`  - ${item.name}${item.detail ? ` ${item.detail}` : ''}`);
    process.exitCode = 1;
  }
}

await main();
