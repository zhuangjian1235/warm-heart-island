// 钉死上游的 OpenAI 兼容代理。红线②：上游地址与模型只能来自本文件的常量，
// 绝不接受浏览器传来的 baseUrl / apiKey / model —— 不要把用户 URL 变成带凭据的代理目标。
// 部署现场确认服务商后可改：如果 Stage C 选定别家，只改这两行常量的字面值（端点形态须为 OpenAI 兼容 /chat/completions）。
export const UPSTREAM_BASE = 'https://api.deepseek.com/v1/chat/completions';
export const UPSTREAM_MODEL = 'deepseek-chat';

// 时限（A10.2 第 1 条，deadline-aware）：**主动在被平台砍掉之前先返回稳定码**。
// 平台砍请求 = 浏览器收到 network_error/空响应 → 前端只剩「这件事没成」且没有可解释的降级；
// 我们自己超时 = upstream_unavailable → 前端照回落链走 BYOK → 本地，用户照样拿到回信。
// SYNC_DEADLINE_MS 是**未实测时的兜底默认**（拍出来的数字，A10.1 的 dev/probe.mjs 出实测前别再拍新的）；
// Stage C 用实测上限反推出的 LLM_SYNC_MS 由运行环境注入，改配置不改代码。
// 提前量 UPSTREAM_TIMEOUT_LEAD_MS 留给建连/序列化/响应读取，否则实测上限会变成「刚好卡在边界」。
export const SYNC_DEADLINE_MS = 25_000;
export const UPSTREAM_TIMEOUT_LEAD_MS = 3_000;
// 兼容旧引用：没接 env 时的静态默认值。
export const UPSTREAM_TIMEOUT_MS = SYNC_DEADLINE_MS;
export const UPSTREAM_MAX_RESPONSE_BYTES = 256 * 1024;
const SECRET_NAME = 'LLM_API_KEY'; // 名字在 prepare_site.secretNames 声明，值只在 Portal Settings 填。

export function upstreamTimeoutMs(readEnv) {
  const configured = Number(typeof readEnv === 'function' ? readEnv('LLM_SYNC_MS') : undefined);
  const deadline = Number.isSafeInteger(configured) && configured > 0 ? configured : SYNC_DEADLINE_MS;
  return Math.max(1_000, Math.min(SYNC_DEADLINE_MS, deadline - UPSTREAM_TIMEOUT_LEAD_MS));
}


export class UpstreamError extends Error {
  constructor(code, status) {
    super(code);
    this.name = 'UpstreamError';
    this.code = code;
    this.status = status;
  }
}

const unavailable = () => new UpstreamError('upstream_unavailable', 503);

async function boundedText(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) throw unavailable();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw unavailable(); }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    throw unavailable(); // 含 AbortSignal.timeout 触发的 AbortError：结果未知，不重试、不改写。
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw unavailable(); }
}

/**
 * @param {{readEnv:(name:string)=>string|undefined, fetch?:typeof globalThis.fetch, timeoutMs?:number}} io
 *        timeoutMs 只给本地断言用（㉕ 要把真 AbortSignal 跑到）；线上一律由 upstreamTimeoutMs(readEnv) 现算，
 *        这样 Stage C 改 LLM_SYNC_MS 不用重新部署。
 * @returns {(options:{messages:Array, maxTokens?:number, temperature?:number}) => Promise<string>}
 */
export function createChat({ readEnv, fetch = globalThis.fetch, timeoutMs } = {}) {
  return async function chat({ messages, maxTokens = 420, temperature = 0.7 }) {
    // Key 只从运行环境读取，缺失就是稳定的 service_not_configured，不打印 env、不回显上游异常。
    const apiKey = typeof readEnv === 'function' ? readEnv(SECRET_NAME) : undefined;
    if (typeof apiKey !== 'string' || !apiKey.trim()) throw new UpstreamError('service_not_configured', 503);

    let response;
    try {
      response = await fetch(UPSTREAM_BASE, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model: UPSTREAM_MODEL, messages, max_tokens: maxTokens, temperature, stream: false }),
        signal: AbortSignal.timeout(timeoutMs ?? upstreamTimeoutMs(readEnv)),
      });

    } catch {
      throw unavailable(); // 网络失败/超时：一次即止，绝不自动重放（会重复消耗配额并可能重复计费）。
    }
    // 上游状态码与非 JSON 正文一律折叠成稳定错误码，原文不进浏览器。
    if (!response.ok) { await response.body?.cancel().catch(() => {}); throw unavailable(); }
    if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      await response.body?.cancel().catch(() => {});
      throw unavailable();
    }

    const raw = await boundedText(response, UPSTREAM_MAX_RESPONSE_BYTES);
    let payload;
    try { payload = JSON.parse(raw); } catch { throw unavailable(); }
    const first = Array.isArray(payload?.choices) ? payload.choices[0] : undefined;
    const content = typeof first?.message?.content === 'string' ? first.message.content.trim() : '';
    if (!content) throw unavailable();
    return content;
  };
}
