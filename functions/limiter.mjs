// 复制自 sites-building/assets/application-auth/password/functions/limiter.mjs 的 CAS 版本，
// 只改表名（app.jy_limiter，代码里按 function_backend 的裸表名 'jy_limiter' 访问）与额度。
//
// 计数保存在数据库里（跨实例、跨重启），并且用「带谓词的更新」做真正的 CAS：
// 读取到的 window_started_at / attempt_count 会作为同一次写入的谓词，谓词不匹配即代表
// 本次写入没有生效（返回空结果），此时才允许有界重试。写入结果未知时绝不重试、绝不重放，
// 直接按失败关闭处理。
//
// 局限（务必读）：ownerH 是客户端自证的 SHA-256(本机ID)，**不是可信身份**，换本机 ID 即可换桶。
// 所以这里的 per-owner 桶（star/note/views/chatOwner）只能当「一台浏览器的正常用量上限」，
// 不能当防滥用机制；A11 的口径是把「最坏损失」封在 scope='chatBudget' 这一格日预算里，
// 而不是假装 ownerH 能挡住铁了心的攻击者（攻击面重述见 BACKEND_NOTES.md「A11 五层闸」）。

export const LIMITS = {
  star: { maxAttempts: 3, windowMs: 86400000 },      // 一台浏览器一天 3 颗星（改数字要同步前端 API_MSG.rate_limited 文案）
  note: { maxAttempts: 1, windowMs: 86400000 },      // v1.1：一台浏览器一天 1 条分享
  views: { maxAttempts: 10, windowMs: 3600000 },     // v1.1：每台浏览器 10 次/小时（正常一天只需 1 次）
  viewsGlobal: { maxAttempts: 5000, windowMs: 86400000 }, // v1.1：全站每日访客写库上界。**绝不复用 global 桶**
  global: { maxAttempts: 200, windowMs: 86400000 },  // 星星写入的全日兜底（只兜星星/便签写入，不吃访客计数）
  review: { maxAttempts: 30, windowMs: 3600000 },    // 审核请求每小时 30 次（无 ownerH 字段，只能全局）
  chat: { maxAttempts: 120, windowMs: 3600000 },     // 保留键名（历史行），A11 后由下面三键取代、不再被消费
  chatOwner: { maxAttempts: 12, windowMs: 3600000 }, // A11 L2：每浏览器每小时 12 封（带 ownerH 才生效）
  chatIp: { maxAttempts: 30, windowMs: 3600000 },    // A11 L3：仅当 Gateway 透传 x-forwarded-for 才启用（键只放盐化摘要）
  chatBudget: { maxAttempts: 400, windowMs: 86400000 }, // A11 L4：钱的天花板，必须在调用上游之前扣。A14 起 600→400（人设风格样本进请求后单封最坏 0.011–0.015 元，日最坏封在 ≈5 元）
  workshopBudget: { maxAttempts: 30, windowMs: 86400000 }, // A14：人设工坊 AI 改句的独立日额度，不与回信互挤
  migratePut: { maxAttempts: 30, windowMs: 3600000 },        // v1.3：云端迁移包上传（全站每小时 30 次）
  migrateGetGlobal: { maxAttempts: 300, windowMs: 3600000 }, // v1.3：云端迁移包取回（全站每小时 300 次）
  migrateGetCode: { maxAttempts: 20, windowMs: 3600000 },    // v1.3：单个迁移码每小时取回 20 次（id = 完整 codeHash）
  migrateOff: { maxAttempts: 60, windowMs: 3600000 },        // v1.3：迁移包作废（全站每小时 60 次）
  syncHead: { maxAttempts: 300, windowMs: 3600000 },         // v1.3：同步版本检查 / 备份列表（全局）
  syncGet: { maxAttempts: 120, windowMs: 3600000 },          // v1.3：同步快照 / 设备备份读取（全局）
  syncPut: { maxAttempts: 60, windowMs: 3600000 },           // v1.3：同步快照上传（全局）
  syncBackupPut: { maxAttempts: 60, windowMs: 3600000 },     // v1.3：设备备份上传（全局）
  syncBackupOff: { maxAttempts: 60, windowMs: 3600000 },     // v1.3：设备备份删除（全局）
};

const TABLE = 'jy_limiter';

// 只在「确认未生效」时重试（谓词不匹配 = 本次写入没有生效）。
// 上限按「单次突发可达 2×窗口上限」估算：预算内会得到明确的 429；
// 极端争用下超出预算则按失败关闭返回 limiter_busy，绝不放行。
const MAX_CAS_ATTEMPTS = 24;

export class LimiterError extends Error {
  constructor(code, status) {
    super(code);
    this.name = 'LimiterError';
    this.code = code;
    this.status = status;
  }
}

const bucketKey = (scope, id) => `${scope}:${id}`;
const iso = (ms) => new Date(ms).toISOString();

async function rows(result) {
  let settled;
  try { settled = await result; }
  catch { throw new LimiterError('limiter_busy', 503); }
  if (settled?.error || !Array.isArray(settled?.data)) {
    // 数据库明确拒绝与结果未知都按失败关闭：限流器不可用时宁可挡住发布，不放行。
    throw new LimiterError('limiter_busy', 503);
  }
  return settled.data;
}

// 尝试消费一次配额。allowed=false 时附带 retryAfterMs。
export async function consume(db, scope, id, now = Date.now()) {
  const limit = LIMITS[scope];
  if (!limit) throw new LimiterError('limiter_busy', 503);
  const key = bucketKey(scope, String(id ?? ''));

  for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
    const found = await rows(db.from(TABLE)
      .select('key,window_started_at,attempt_count').eq('key', key).limit(1));

    if (found.length === 0) {
      // 首次出现该键：唯一主键上的「插入或忽略」是原子判定，并发时只有一个写入者成功。
      const inserted = await rows(db.from(TABLE).insertIfAbsent({
        key, window_started_at: iso(now), attempt_count: 1,
      }, { onConflict: 'key' }).select('key'));
      if (inserted.length === 1) return { allowed: true, remaining: limit.maxAttempts - 1 };
      continue;
    }

    const row = found[0];
    const startedAt = Date.parse(row.window_started_at);
    const count = row.attempt_count;
    if (typeof row.window_started_at !== 'string' || !Number.isSafeInteger(count) || count < 0) {
      throw new LimiterError('limiter_busy', 503);
    }

    if (!Number.isFinite(startedAt) || now - startedAt >= limit.windowMs) {
      // 窗口过期：以观察到的窗口起点为谓词重置，避免与并发写入互相覆盖。
      const reset = await rows(db.from(TABLE)
        .update({ window_started_at: iso(now), attempt_count: 1 })
        .eq('key', key).eq('window_started_at', row.window_started_at).select('key'));
      if (reset.length === 1) return { allowed: true, remaining: limit.maxAttempts - 1 };
      continue;
    }

    if (count >= limit.maxAttempts) {
      return { allowed: false, retryAfterMs: Math.max(0, startedAt + limit.windowMs - now) };
    }

    // 递增同样以观察到的 (窗口起点, 计数) 为谓词：谓词不匹配说明计数已被别人推进，
    // 本次没有写入，重新读取后再判断。
    const incremented = await rows(db.from(TABLE)
      .update({ attempt_count: count + 1 })
      .eq('key', key).eq('window_started_at', row.window_started_at).eq('attempt_count', count)
      .select('key'));
    if (incremented.length === 1) return { allowed: true, remaining: limit.maxAttempts - (count + 1) };
  }

  // 有界重试仍未取得一致结果：按失败关闭处理，不放行。
  throw new LimiterError('limiter_busy', 503);
}

// 说明：刻意不提供「成功后清零计数」。
// 那种做法只能以 (键, 窗口起点) 为谓词，无法识别同窗口内的并发递增，会把别人刚消费的
// 配额覆盖掉；而且它允许用成功换取无限次尝试。固定窗口累计计数更简单，也更严格。

// v1.1 当日访客序号：与限流行共存于 jy_limiter，靠 key 前缀区分（'views:2026-11-25' 这类日期键
// 是计数器，'views:<16hex>' 这类是限流桶），**不新建表**。
//
// 为什么必须走这里而不是 `max(seq)+1` / `count(*)+1`：那两个写法在两个并发请求里会读到同一个
// 起点、算出同一个序号，而 app.jy_views 的主键是 (day, owner_h) —— 不同 owner_h 的两行都插得进去，
// 数据库不会报错，于是「第 218 位客人」同时出现两个人。这里用同一张表上的 CAS 把取号串行化，
// 拿到的是「本次真的把计数从 n 推到 n+1」的那个 n+1，序号严格不重复（允许空洞：宁可跳过 218，
// 也不能两个人都是 218 —— 空洞由 routes.mjs 的并发回读兜住）。
// 键里带 day，跨日自然换键，不需要清理任务。
export async function nextSequence(db, scope, id, now = Date.now()) {
  const key = bucketKey(scope, String(id));

  for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
    const found = await rows(db.from(TABLE)
      .select('key,attempt_count').eq('key', key).limit(1));

    if (found.length === 0) {
      const inserted = await rows(db.from(TABLE).insertIfAbsent({
        key, window_started_at: iso(now), attempt_count: 1,
      }, { onConflict: 'key' }).select('key'));
      if (inserted.length === 1) return { seq: 1 };
      continue; // 并发下别人先插了：重读再 CAS
    }

    const row = found[0];
    const count = row.attempt_count;
    if (!Number.isSafeInteger(count) || count < 0) throw new LimiterError('limiter_busy', 503);

    const incremented = await rows(db.from(TABLE)
      .update({ attempt_count: count + 1 })
      .eq('key', key).eq('attempt_count', count)
      .select('key'));
    if (incremented.length === 1) return { seq: count + 1 };
  }

  throw new LimiterError('limiter_busy', 503); // 失败关闭：取不到唯一序号就不发布序号
}

