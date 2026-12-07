// 本地假上下文：只提供 routes.mjs 注入需要的 readEnv，不含任何真实凭据。
// 身份这一路不在这里造假 —— check.mjs 直接用 functions/auth.mjs 的真实 getUser 解析
// 下面这个 userContextHeader() 造出来的 x-qoder-user-context，于是线上那份校验也被跑到。
export function createFakeContext({ secret = 'local-fake-secret-not-a-real-key', env = {} } = {}) {
  return {
    // 缺失时返回 undefined，与 Deno.env.get 一致；routes 据此判 service_not_configured。
    // env 用来演练非凭据配置（PROBE_ENABLED / LLM_SYNC_MS / ALLOWED_ORIGINS）——
    // 真凭据仍然只有 LLM_API_KEY 这一个名字，且这里的值是本机假值。
    readEnv: (name) => {
      if (name === 'LLM_API_KEY') return secret || undefined;
      const value = env[name];
      return typeof value === 'string' && value ? value : undefined;
    },
  };
}

const base64Url = (text) => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export function userContextHeader(user = {}) {
  const value = {
    user_id: 'user-42', name: '阿禾', picture: '', site_id: 'site-1', host_id: 'host-1',
    session_expires_at: Math.floor(Date.now() / 1000) + 3600, ...user,
  };
  return base64Url(JSON.stringify(value));
}
