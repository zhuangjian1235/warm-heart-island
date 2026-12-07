// 假 fetch：注入给真实的 functions/upstream.mjs，于是「上游地址与模型被常量钉死」这件事是被真跑验证的，
// 不是靠读代码相信它。calls 记录每一次出网尝试的 URL 与解析后的请求体，断言⑨ 用它证明
// 浏览器传来的 baseUrl 从未被外呼。不要打进 Function 包。
const CHAT_REPLY = '（本地假回信）信我读完了，你先好好睡一觉。';
const ACCEPT = { verdict: 'accept' };

export function createRecordingFetch(options = {}) {
  const control = {
    mode: 'ok',            // ok | timeout | http-500 | not-json | verdict-garbage
    verdict: ACCEPT,       // 审核请求返回的判定对象
    reply: CHAT_REPLY,
    ...options,
  };
  const calls = [];

  // 审核请求是唯一「以 user 消息结尾」的调用：/api/chat 的 messages 末尾恒为服务端 system。
  const isModeration = (body) => Array.isArray(body?.messages) && body.messages.at(-1)?.role === 'user';

  const fetchImpl = async (url, init = {}) => {
    let parsed = null;
    try { parsed = JSON.parse(init.body); } catch { parsed = null; }
    calls.push({ url, method: init.method, headers: { ...(init.headers ?? {}) }, body: parsed });

    if (control.mode === 'timeout') {
      const error = new Error('This operation was aborted');
      error.name = 'AbortError';
      throw error;
    }
    if (control.mode === 'http-500') {
      // 故意把本次请求带出去的 Authorization 原样写进异常正文：一旦服务端把上游异常透给浏览器，
      // 断言 ⑧d 就会在响应里抓到本机那个假 Secret 的真值，这比放一个静态假凭据更有牙。
      const auth = String(init?.headers?.authorization ?? 'no-authorization-header');
      return new Response(`{"error":{"message":"upstream leaked: ${auth} quota exceeded"}}`, {
        status: 500, headers: { 'content-type': 'application/json' },
      });
    }
    if (control.mode === 'not-json') {
      return new Response('<html>gateway blew up</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    }

    const content = isModeration(parsed)
      ? (control.mode === 'verdict-garbage' ? '我觉得这句话还行' : JSON.stringify(control.verdict))
      : control.reply;
    return Response.json({ choices: [{ message: { role: 'assistant', content } }], usage: { total_tokens: 42 } });
  };

  return { fetchImpl, calls, control };
}
