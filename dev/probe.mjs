// A10.1 / A10.4 / A11.1 的实测脚本 —— **只能在部署起来的测试站上跑**（本机跑不出平台的墙钟）。
//   node dev/probe.mjs --base=https://<站点域名>/functions/v1/app [--chat=5] [--stream-n=12] [--ladder=1,3,5,10,15,20,25,30,45,60,90]
// 前置（Stage C 才满足）：测试站已部署、Secret `LLM_API_KEY` 已填、环境变量 `PROBE_ENABLED=1`。
// 正式站必须没有 PROBE_ENABLED：三条探针会 404，这个脚本会如实报「探针未开」而不是编造数字。
// 用法约定：跑完把末尾那段可粘贴的字段块抄进 BACKEND_NOTES.md §0.3；测不到的字段留空，不填本机值。
const args = Object.fromEntries(process.argv.slice(2).map((item) => {
  const match = item.match(/^--([^=]+)(?:=(.*))?$/);
  return match ? [match[1], match[2] ?? true] : [item, true];
}));
const BASE = String(args.base ?? '').replace(/\/+$/, '');
const SITE_ORIGIN = BASE ? new URL(BASE).origin : '';
const CHAT_N = Math.min(Number(args.chat ?? 5) || 0, 20);
const STREAM_N = Math.min(Number(args['stream-n'] ?? 12) || 12, 60);
const LADDER = String(args.ladder ?? '1,3,5,10,15,20,25,30,45,60,90')
  .split(',').map((v) => Number(v)).filter((v) => Number.isFinite(v) && v > 0);
if (!BASE) {
  console.error('必须给 --base=https://<站点域名>/functions/v1/app（逻辑名或物理名都行）');
  process.exit(2);
}
const line = (...parts) => console.log(parts.join(' '));

async function get(path, { stream = false, origin = true } = {}) {
  const t0 = Date.now();
  const headers = origin ? { origin: SITE_ORIGIN } : {};
  try {
    const response = await fetch(`${BASE}${path}`, { headers });
    if (stream) return { status: response.status, response, elapsedMs: () => Date.now() - t0 };
    const text = await response.text();
    return { status: response.status, text, elapsedMs: Date.now() - t0 };
  } catch (error) {
    return { status: 0, text: '', networkError: String(error?.message ?? error), elapsedMs: Date.now() - t0 };
  }
}

// 1) health：先确认打的是哪台机器，后面所有墙钟才有意义
const health = await get('/api/health');
let healthBody = null;
try { healthBody = JSON.parse(health.text); } catch { /* 非 JSON 直接看原文 */ }
line(`[health] status=${health.status} body=${health.text.slice(0, 120)} 本机往返=${health.elapsedMs}ms`);
if (health.status !== 200 || healthBody?.ok !== true) {
  line('health 都不通，后面的探测没有意义：先确认 --base 与站点是否已发布。');
  process.exit(1);
}

// 2) sleep 阶梯 → SYNC_LIMIT_SECONDS。判定口径：整串响应能 JSON.parse 且 slept 对得上才算活到；
//    中途 5xx、网络断、正文被截断都算「这个时长没过去」。取最后一个过得去的值（保守）。
line('\n[sleep 阶梯] 每格一次独立调用，找平台单次调用的墙钟上界');
let lastOk = 0;
let firstFail = null;
for (const seconds of LADDER) {
  const probe = await get(`/api/probe/sleep?ms=${seconds * 1000}`);
  let parsed = null;
  try { parsed = JSON.parse(probe.text); } catch { /* 截断/非 JSON */ }
  const ok = probe.status === 200 && parsed?.ok === true && parsed?.slept === seconds * 1000;
  line(`  ${String(seconds).padStart(3)}s -> status=${probe.status} wall=${probe.elapsedMs}ms`
    + ` slept=${parsed?.slept ?? '-'} platformWall=${parsed?.wall ?? '-'}`
    + (probe.networkError ? ` net=${probe.networkError.slice(0, 60)}` : '')
    + (ok ? '  OK' : '  ×'));
  if (ok) lastOk = seconds;
  else { firstFail = seconds; break; }
}
if (firstFail === null) {
  line(`  阶梯走完都没断：${LADDER.at(-1)}s 只是**下界**，不是上界 —— 加大 --ladder 继续往上试，别把这个数当 SYNC_LIMIT_SECONDS 抄进契约`);
}

// 3) 流式是否可用 / 是否被中间层攒成整块 → STREAM_OK
line('\n[stream] 逐帧到达时间差判定 yes / buffered / no');
let streamVerdict = '';
let streamProbed = false;
{
  const opened = await get(`/api/probe/stream?n=${STREAM_N}`, { stream: true });
  if (opened.status === 404) {
    line('  404：测试站没开 PROBE_ENABLED=1（正式站就该这样），STREAM_OK 留空 = 未实测');
  } else if (opened.status !== 200 || !String(opened.response.headers.get('content-type') ?? '').includes('text/event-stream')) {
    streamVerdict = 'no';
    streamProbed = true;
    line(`  status=${opened.status} content-type=${opened.response.headers.get('content-type')} → no`);
  } else {
    const reader = opened.response.body.getReader();
    const stamps = [];
    const started = Date.now();
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value?.length ?? 0;
      stamps.push(Date.now() - started); // 一次 read 拿到一块就是一帧到达
    }
    const gaps = stamps.slice(1).map((v, i) => v - stamps[i]).sort((a, b) => a - b);
    const spread = stamps.length > 1 ? stamps.at(-1) - stamps[0] : 0;
    // 服务端每帧间隔 1000ms：帧真按帧到达时「首帧到末帧」必然铺满大半程；被中间层攒住时全挤在最后一起到。
    const expected = (STREAM_N - 1) * 1000;
    line(`  read 块数=${stamps.length} 字节=${bytes} 首末到达差=${spread}ms 间隔中位=${gaps[Math.floor(gaps.length / 2)] ?? 0}ms 理论全程≈${expected}ms`);
    streamVerdict = stamps.length >= 3 && spread >= expected * 0.5 ? 'yes' : 'buffered';
    streamProbed = true;
    line(`  → ${streamVerdict}（yes=按帧到达；buffered=被中间层攒成整块）`);
  }
}

// 4) 客户端 IP 是否可达 → IP_HEADER（决定 A11.1 的 L3 做不做）
line('\n[headers] Gateway 是否把客户端 IP 交给函数');
let ipHeader = '';
let ipProbed = false;
{
  const probe = await get('/api/probe/headers');
  let parsed = null;
  try { parsed = JSON.parse(probe.text); } catch { /* ignore */ }
  if (probe.status === 404 || !parsed?.ok) {
    line(`  status=${probe.status}：探针未开，IP_HEADER 留空 = 未实测`);
  } else {
    const candidates = parsed.ipCandidates ?? {};
    const entries = Object.entries(candidates)
      .filter(([name]) => name !== 'x-forwarded-proto' && name !== 'x-forwarded-host' && name !== 'via');
    ipHeader = entries.length ? 'yes' : 'no';
    ipProbed = true;
    line(`  头名=${parsed.headerNames.join(',')}`);
    line(`  IP 相关候选值=${JSON.stringify(candidates)}`);
    line(`  → IP_HEADER=${ipHeader}` + (ipHeader === 'no' ? '（平台不向函数暴露客户端 IP：L3 不做，收紧 L2+L4）' : '（做 L3 时 IP 只能以当日盐化 SHA-256 进 jy_limiter.key）'));
  }
}

// 5) 真模型回信墙钟 → CHAT_P50_MS / CHAT_P95_MS
line(`\n[chat] ${CHAT_N} 次真实回信的墙钟（每次一封、正文固定，测的是时限不是质量）`);
const chatTimes = [];
let chatNote = '';
for (let i = 0; i < CHAT_N; i += 1) {
  const t0 = Date.now();
  let status = 0;
  let text = '';
  try {
    const response = await fetch(`${BASE}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: SITE_ORIGIN },
      body: JSON.stringify({ messages: [{ role: 'user', content: '今天什么都没做成，有点难受。' }] }),
    });
    status = response.status;
    text = await response.text();
  } catch (error) { chatNote = String(error?.message ?? error); break; }
  const ms = Date.now() - t0;
  chatTimes.push(ms);
  line(`  #${i + 1} status=${status} ${ms}ms${status === 200 ? '' : ` body=${text.slice(0, 160)}`}`);
  if (status === 403) { chatNote = '403：Origin 门挡住了（本脚本已带站点自身 Origin，若仍 403 说明 ALLOWED_ORIGINS 没配）'; break; }
  if (status === 503 && /service_not_configured/.test(text)) {
    chatNote = '503 service_not_configured：测试站没填 LLM_API_KEY 或 jy_config.chat_enabled=0，CHAT_P50/P95 未实测';
    break;
  }
}
const sorted = [...chatTimes].sort((a, b) => a - b);
const p50 = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : '';
const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] : '';
if (chatNote) line(`  ${chatNote}`);
if (sorted.length >= 2) {
  line(`  成功 ${sorted.length}/${CHAT_N} 次：p50=${p50}ms p95=${p95}ms（样本这么少，p95 基本等于最大值，只够做数量级判断）`);
  const limit = lastOk || Number(args['sync-limit'] ?? 0);
  if (limit) {
    line(`  判定式 CHAT_P95 + 5000 ≤ SYNC_LIMIT×1000 → ${p95 + 5000} ${p95 + 5000 <= limit * 1000 ? '≤' : '>'} ${limit * 1000}`
      + `：${p95 + 5000 <= limit * 1000 ? '维持同步形态' : '必须转流式或分片（v1.2 的 slice）'}`
      + (firstFail === null ? '（注意：这里的 SYNC_LIMIT 取的是阶梯下界，实际边界可能更高，结论要重测后再定）' : ''));
  }
}

// 6) 可粘贴回填 §0.3 的字段块（测不到的留空，不拿本机数字冒充）
line('\n──── 抄进 BACKEND_NOTES.md §0.3 ────');
line(`SITE_ORIGIN=${SITE_ORIGIN}`);
line(`SITE_BASE=${BASE}`);
line(`SYNC_LIMIT_SECONDS=${firstFail ? lastOk : ''}   ← ${firstFail ? `实测：${lastOk}s 通过、${firstFail}s 起失败，保守取 ${lastOk}` : '阶梯没撞上边界，留空=未实测（下界 ' + lastOk + 's，加大 --ladder 再跑）'}`);
line(`LLM_SYNC_MS=${firstFail && lastOk ? Math.max(1000, (lastOk - 3) * 1000) : ''}   ← 由实测边界回退 3 秒得到，没测出边界就不填`);
line(`STREAM_OK=${streamProbed ? streamVerdict : ''}`);
line(`CHAT_P50_MS=${sorted.length >= 2 ? p50 : ''}`);
line(`CHAT_P95_MS=${sorted.length >= 2 ? p95 : ''}`);
line(`IP_HEADER=${ipProbed ? ipHeader : ''}`);
line('CHAT_UNIT_COST=            ← 按当日牌价人工算，脚本不猜');
line('UPSTREAM_CONFIRMED=        ← 上游服务商与模型名，脚本不打印（对客不展示）');
line(`\n注意：以上时间戳全部来自本机到测试站的往返，不是函数内部计时；${chatNote ? '本次有未实测项，见上。' : ''}`);
