-- 解忧杂货铺 · 星星树 + 便签墙 + 当日访客 + 内置模型代理（契约 v1.3，见 BACKEND_NOTES.md）
-- 列的缺席也是设计：没有回信内容、没有人设/情绪、没有会话时间戳。
-- 落库的用户文字只有两类：星星那句「被治愈之后想留下的话」（app.stars.body）与
-- 用户在逐字确认屏之后主动点「分享」的那条烦恼（app.notes.body）—— 两者都可由作者摘回（status='off'，不物理删）。
-- 无 IP 列：A11 若启用 IP 限流，只把「当日盐化后的 SHA-256」写进 jy_limiter.key，任何表都不出现 IP 原值。
-- 迁移方式：Stage C 走 sites-management 的审阅式迁移（function_backend 的 accessPolicies 省略或传 []）。
-- v1.1 只加表：app.stars 一列都没动，已挂出去的星不受影响。

CREATE TABLE app.stars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body text NOT NULL, sign text NOT NULL,
  owner_h text NOT NULL,
  idempotency_key uuid NOT NULL,
  pos integer NOT NULL, status text NOT NULL DEFAULT 'live',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_h, idempotency_key)
);
CREATE INDEX stars_status_created_idx ON app.stars (status, created_at);
CREATE INDEX stars_owner_idx ON app.stars (owner_h, status);

-- v1.1 便签墙：只有用户显式分享的那条烦恼，署名位存服务端发的 alias，不存任何用户输入的标识
CREATE TABLE app.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body text NOT NULL,
  alias text NOT NULL,
  owner_h text NOT NULL,
  idempotency_key uuid NOT NULL,
  status text NOT NULL DEFAULT 'live',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_h, idempotency_key)
);
CREATE INDEX notes_status_created_idx ON app.notes (status, created_at);
CREATE INDEX notes_owner_idx ON app.notes (owner_h, status);

-- v1.1 当日访客：主键 (day, owner_h) 天然实现「同一浏览器同一天只占一个序号」，不存 IP、不存时间戳
CREATE TABLE app.jy_views (
  day text NOT NULL, owner_h text NOT NULL, seq integer NOT NULL,
  PRIMARY KEY (day, owner_h)
);
CREATE INDEX jy_views_day_idx ON app.jy_views (day);

-- A11.2 kill switch：只有配置键值，不含任何用户内容；Stage C 之后改这一行就能关掉内置通道，无需重新部署
CREATE TABLE app.jy_config ( key text PRIMARY KEY, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now() );

CREATE TABLE app.jy_limiter (
  key text PRIMARY KEY, window_started_at text NOT NULL, attempt_count integer NOT NULL
);

-- v1.3 记录迁移（云端迁移码）：服务端只存派生哈希、盐、IV 与端到端密文，无明文、无原始迁移码、无 IP
-- 作废/过期 = payload 置空、status='void'（留空壳行仅含哈希与时间），不物理删
CREATE TABLE app.jy_migrations (
  code_hash text PRIMARY KEY,
  salt text NOT NULL,
  iv text NOT NULL,
  payload text NOT NULL,
  status text NOT NULL DEFAULT 'ready',   -- ready | void
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX migrations_live_idx ON app.jy_migrations (status, expires_at);

-- v1.3 多设备同步：单表单文本主键，服务端只见 group_hash / device_id(随机，非本机ID) / 盐 / IV / 密文 / 版本号；
-- 设备名与记录计数只在 meta 密文内，无明文、无 IP、无原始迁移码。
-- 槽位两种：'snap:<groupHash>' 全组唯一当前快照；'bak:<groupHash>:<deviceId>' 每台设备 1 份备份。
-- 删除/作废 = 清空密文字段、status='void'（留空壳行），不物理删。
CREATE TABLE app.jy_sync (
  slot_key text PRIMARY KEY,
  group_hash text NOT NULL,
  kind text NOT NULL,                 -- snapshot | backup
  device_id text NOT NULL,
  gen integer NOT NULL DEFAULT 0,
  meta text NOT NULL,                 -- 小元数据密文（设备名/时间/记录计数，独立 AAD 加密）
  meta_salt text NOT NULL,
  meta_iv text NOT NULL,
  salt text NOT NULL,
  iv text NOT NULL,
  payload text NOT NULL,              -- 大包密文；删除/作废时置空
  status text NOT NULL DEFAULT 'live',-- live | void
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sync_group_idx ON app.jy_sync (group_hash, kind);
