# 解忧杂货铺 · 后端说明（Part A 交付）

契约版本：**v1.3**（2026-12-16 起：记录迁移 + 多设备同步；§0 握手契约与《解忧杂货铺-后端方案.md》《解忧杂货铺-前端方案.md》同源；改任何字段名/路径/错误码都要同时改两份文档）。
v1.1 相对 v1.0：**加**「分享烦恼」便签墙（#7–#9）+ 当日访客序号（#10），并给 `/api/review` 加**可选** `kind`；错误码集合**没变**、既有字段名**没动**、既有路由**没删** → 破坏性变更 0，v1.0 的浏览器仍然能用。
`/api/chat` 的时限（A10）与防刷五层闸（A11）已按 v1.1 交接指令落进代码，A10/A11 落进代码时**契约仍是 v1.1**：`slice` 无状态续写（A10.3）要等 Stage C 实测出 `SYNC_LIMIT_SECONDS` 才决定，而实测已完成、判定式成立 → `slice` 不实现、`app.chat_jobs` 也**刻意没建**（那张表会把烦恼原文落库，直接破红线①）。**该形态此前预占「v1.2」，现改记 v1.3。**
**v1.2 已因 A14 生效（2026-11-26）**：`/api/chat` 新增**可选** `kind ∈ 'letter'|'workshop'`（只决定扣 `chatBudget` 400/日 还是 `workshopBudget` 30/日）+ 红线① 措辞由「默认永不」改「披露」。**路由 10 条、既有字段名、14 码错误码集合一字未改 → 破坏性变更 0**，v1.1 浏览器不带 `kind` 照旧能用。逐条见 §8 与《解忧杂货铺-人设风格回信-后端修改方案.md》。
**v1.3 已因数据迁移与多设备同步生效（2026-12-16）**：新增 2 张表（`app.jy_migrations`、`app.jy_sync`）、10 条路由（`/api/migrate/{put,get,off}` 3 条 + `/api/sync/{head,snapshot/get,snapshot/put,backup/put,backup/list,backup/get,backup/off}` 7 条）、9 个限流桶（migrate 4 + sync 5）；**错误码集合未变（沿用 `invalid_input / not_found / payload_too_large / rate_limited / limiter_busy / write_*`）、既有 10 条路由与表一字不改、`CODES`/`PASS_CODES` 未动 → 破坏性变更 0**。云端新增落库内容只有端到端加密密文 + 派生哈希/盐/IV/时间/版本/随机 deviceId，无明文、无原始迁移码、无 IP、无 owner_h、无 API Key。逐条见 §9。
本轮范围：只写代码 + 本地验收。**未部署、未建表、未填 Secret、未改任何 `.html`**。
**其后状态（2026-11-25）**：Stage C 已在**测试站** `worry-shop-lab` 上执行完毕 —— 建后端、迁移五表、用户本人填四个 Secret、发布一个 action、跑完 A10.1 探针并把 §0 九个字段填齐（判定式成立 → **契约仍是 v1.1，`slice` 不实现**）。`.html` 仍然一个字没改（上站的是 1,324 B 占位页 `dist/index.html`）。逐字段缺口与两处取数出入写在 §0 末、§5、§4.8。

---

## 0. Stage C 必须回填给前端的九个字段（**2026-11-25 已实测填齐**）

前端读不到这个文件，下面九项由人填进 `cfg.siteBase` 或 `siteBase()` 第 2 级默认值。**字面与《后端方案》§0.3 末表同源，这里只抄一次。**

```
SITE_ORIGIN=https://worry-shop-lab-a3lxcktckv9.qoder.zone
SITE_BASE=/functions/v1/app          ← 逻辑名实测可达（浏览器同源 fetch → 200 {"ok":true}）；Gateway 自己换物理名 app-d<hex>，前端不碰物理名
SYNC_LIMIT_SECONDS=45                ← 实测：sleep 45 秒档 200（服务端自报 wall=45001ms），60 秒档被网关 504 "upstream request timeout" 砍掉（客户端墙钟 60080ms）→ 真边界在 45–60 之间，按 A10.1「保守取小」取 45
STREAM_OK=yes                        ← /api/probe/stream?n=12 的 12 个 tick 逐秒到达（相邻 read 间隔 996–1014ms，整段墙钟 12113ms），中间层没有攒成整块
CHAT_P50_MS=1132                      ← n=5 真回信（DeepSeek 实际文本，全 200），客户端墙钟 932 / 1103 / 1132 / 1453 / 1792 ms
CHAT_P95_MS=1792                      ← 判定式：1792 + 5000 = 6792 ≤ 45 × 1000 → **同步形态成立**，A10.3 的 slice 不启用（该形态此前预占 v1.2，现记 v1.3）
IP_HEADER=yes                        ← 但不是 x-forwarded-for：探针的 26 个请求头里**没有** x-forwarded-for，真实客户端 IP 走 x-real-ip（ipCandidates 只命中它）→ L3 若要做，ipHash 的取头必须改读 x-real-ip
CHAT_UNIT_COST=0.011–0.015 元/封（最坏档，高峰价，**v1.2/A14 新口径**）；400 封/日 ≈ 4.4–6 元  ← 算式：单封最坏 ≈ 输入 4000 token（A14 前人设原话与口吻样本进 `messages[0]`，输入由 ~2500 涨到 ~4000）× 2 元/百万 + 输出 420 token × 8 元/百万；闲时价约半价。A14 之前的基线是 0.0084 元/封（输入 2500）。若 deepseek-chat 落在 Pro 档（输入 9 / 输出 27 元每百万）则单封 ≈ 0.034–0.045 元。**结论：`chatBudget` 由 600 收到 400/日**（用户决策 4），把日最坏损失封在 ≈5 元档；工坊 AI 另计 `workshopBudget` 30/日 ≈ 0.45 元。权威数字仍以 DeepSeek 控制台账单为准，本行是算式与区间，不是账单；账单差得远只改 `LIMITS.chatBudget.maxAttempts` 一个值
UPSTREAM_CONFIRMED=DeepSeek deepseek-chat @ https://api.deepseek.com/v1/chat/completions（Authorization: Bearer；函数出网可达，5/5 成功；与 upstream.mjs 里两个常量一致，本轮未改代码）
```

取数方式（**唯一**允许的来源，别拍数字）：

```
node dev/probe.mjs --base=https://<站点域名>/functions/v1/app --chat=5 --stream-n=12
```

前置：测试站已部署、Secret `LLM_API_KEY` 已填、环境变量 `PROBE_ENABLED=1`（正式站没有它 → 三条探针 404，脚本会如实报「探针未开」而不是编造数字）。

**本项状态：已完成（2026-11-25，测试站 `worry-shop-lab`）。** 数字全部来自线上真站点，没有一项是本机估的。取数过程与原口径有两处出入，都记在这儿以免被当成"数字来路不明"：

- **命令不是 `node dev/probe.mjs`，而是已登录内置浏览器里的同源 `fetch`。** 测试站 `access_mode=private`，Node 侧无凭证打过去在**网关层**就被 401 `sites_gateway_login_required` 挡掉（`/api/health` 也不例外），请求根本没到函数。按计划 A13「已知变数 ①」处置：**没有**为了跑脚本把站改成公开（`/api/probe/*` 与花钱的 `/api/chat` 暴露公网不是本轮该做的事），也没有改代码，改到已登录页面里发同源请求 —— 脚本逻辑（sleep 阶梯 / stream 计数 / headers 取头 / chat 墙钟）逐字照 `dev/probe.mjs` 搬，参数与判定口径不变。**正式站不受此影响**：正式形态 `access_mode` 要放开（匿名看星星是产品前提，属另一件待用户点头的事，见 §5 第 9 条）。
- **`SYNC_LIMIT_SECONDS` 第一遍测错过**：把 sleep 阶梯 `[1,3,…,90]` 当成毫秒传给了 `?ms=`，于是"90 秒档"实际只睡 90 ms、全档假通过。是原始返回体 `{"ok":true,"slept":90,"wall":91}` 对不上客户端墙钟 182 ms 才暴露的；改成 `ms = sec * 1000` 重跑才拿到真边界（45 s 过、60 s 504）。写进文档是为了下次别再犯：**探针自报的 `slept` 必须等于目标秒数 × 1000，否则这一档作废**。

判定与后续：`CHAT_P95_MS + 5000 ≤ SYNC_LIMIT_SECONDS × 1000` 成立 → **A10 维持同步形态、不实现 A10.3 的 `slice`、契约不升 v1.2、`app.chat_jobs` 继续不建**。可选优化（都不影响交付）：Secret `LLM_SYNC_MS` 现填 25000，按实测可提到 45000（`UPSTREAM_TIMEOUT_MS` 从 22 s 变 42 s）；但当前 22 s 对 ≤160 字的回信已足够，**改了没有可观察收益，故本轮没动 Secret，也没重新发布**。前端侧建议把 `CFG_DEFAULT.chatTimeout` 定在 30000（> 后端 22 s、< 45 s 上限），属 B 轨文档改动。

---

## 1. 文件清单

| 文件 | 职责 | 是否随站点上传 |
|---|---|---|
| `schema.sql` | 迁移用 SQL：`app.stars` + **v1.1 新增 `app.notes` / `app.jy_views` / `app.jy_config`** + `app.jy_limiter` | **否**，刻意放在 `functions/` 之外，走审阅式迁移 |
| `functions/index.ts` | 部署入口，保留 `Deno.serve`；注入平台 `createDatabaseClient/createSiteContext/errorResponse` | 是（ZIP 根，逻辑名 `app`，runtime `edge`，`formatVersion:2`，无 `authMode`） |
| `functions/routes.mjs` | 全部 10 条业务路由 + 校验 + Origin 门 + kill switch + 错误码折叠（依赖注入，本机假依赖可直接跑） | 是 |
| `functions/auth.mjs` | 复制自 `sites-building/assets/user-context/auth.mjs`，服务端读 `x-qoder-user-context`；`getUser` 对匿名返回 `null` | 是 |
| `functions/limiter.mjs` | CAS 固定窗口限流器 + `nextSequence` CAS 取号器（共用 `jy_limiter` 表） | 是 |
| `functions/moderate.mjs` | **两套判定** `judgeStarNote` / `judgeNoteShare`，共用确定性本地规则层（PII/危机），各自失败关闭 | 是 |
| `functions/alias.mjs` | v1.1 新增：38 个服务端代号常量 + `aliasFor(seedText)`（`ALIASES[fnv1a(owner_h\|cid) % 38]`） | 是 |
| `functions/upstream.mjs` | 钉死上游的 OpenAI 兼容代理（常量、deadline-aware 超时、响应过滤、稳定错误码） | 是 |
| `dev/check.mjs` | A7 ①–⑳ + ㉑–㉛ 断言脚本（`node` 直跑） | **否** |
| `dev/http-contract.mjs` | §0.3 十条字面样例 + 负例清单的真 HTTP 对拼（A9.4） | **否** |
| `dev/serve-local.mjs` | Node `http` → `Request/Response` 桥（本机无 Deno 时替代 `dev/function-local.ts` 的 `Deno.serve`） | **否** |
| `dev/syntax-check.mjs` | 语法门：`node --check` 逐个 `.mjs`，`.ts` 先抹类型标注再 check；deno/tsc 缺席如实记 `NOT-RUN` | **否** |
| `dev/probe.mjs` | A10.1/A10.4/A11.1 的**实测**脚本，只能在部署起来的测试站上跑 | **否** |
| `dev/function-local.ts` | Deno 版本机入口（装了 deno 就能 `deno run` 起同一套路由） | **否** |
| `dev/fake-{db,context,upstream}.mjs` | 假数据库 / 假 env / 假出网，注入给真实路由 | **否** |

字节数与空结果卫生检查见下面「验收报告」第 6 项。`functions/` 下**没有** `_qoder/` 目录（平台部署前注入，自建会被打包器直接拒绝）、没有 `node_modules`、没有路径别名、不引用 `dev/` 或 `schema.sql`；相对 import 全部带显式扩展名。

---

## 2. 接口地址解析（契约 §0.1）与路由清单

前端**不硬编码** `/functions/v1/app`，按三级取基址：① 用户在设置里填的 `cfg.siteBase`（可以是同域相对 `/functions/v1/app`，也可以是绝对 `https://<站点域名>/functions/v1/app`）；② 页面本身部署在该站点上时走同域相对（浏览器永远用逻辑名 `app`，Gateway 会改写成物理名 `app-d<hex>`）；③ `file://` 双击打开时相对地址没有基址、跨源写又会被 Gateway 的同源检查挡掉 → 前端自动降级成「只读本机缓存 + 内置种子」并禁用发布按钮（降级判定在前端，服务端不需要为此开口子）。

服务端为此做的三件事（`functions/routes.mjs:450` 起的 `handle`）：

1. **只按 `pathname` 匹配，完全不看 `Referer`**：`^\/(?:functions\/v1\/)?(?:app|app-d[0-9a-f]{32})(\/.*)?$`（`functions/routes.mjs:459`）。一条正则同时吃掉四种到达形态——同域相对（Provider 剥掉 `/functions/v1` 后的 `/app/...`）、带函数段的完整路径、Gateway 换成物理名、以及绝对地址解析出来的同一 pathname。客户端 `Origin` 不是可信身份，**业务判断一律不依赖它**（唯一例外见下面第 4 条与 §3 第 12 条：花钱路由的 L1 门只看「有没有、在不在白名单」，不用它做任何业务分支）。
2. **容错三类拼接产物**：前导斜杠先折叠（`//functions/v1/app/...` 与 `/functions/v1/app/...` 是同一条路由，`functions/routes.mjs:458`），`base` 末尾多一个斜杠造成的 `//api/...`，以及带尾斜杠的子路径 `/api/stars/`。**路径中间**的双斜杠（`/api//stars`）仍按未知路径 404，不放宽成任意匹配。
3. **不开 CORS 口子**：任何响应（含 400/404）都不带 `access-control-*` 头，`OPTIONS` 预检按未知路径 404。写路径保持「普通同源 fetch、不带自定义跨源头」的假设（`Idempotency-Key` 是本项目唯一自定义请求头，同域下预检由平台放行；这也意味着 `file://` 下的跨源写必被挡——正是前端第 ③ 级降级的原因）。
4. **花钱路由的 L1 Origin 门（2026-11-25 交接指令定死）**：只挂在 `/api/chat` 与 `/api/review` 两条上，**缺 `Origin` 头或 `Origin` 不在白名单 → 403 `access_denied`**；读类路由与 `/api/stars`、`/api/notes`、`/api/views` **不 gate**（否则 §0.3 十条对拼与 curl 自检全挂）。白名单 = `request.url` 的 origin + 环境变量 `ALLOWED_ORIGINS`（逗号分隔，末尾斜杠容错）。

`GET /api/health` 是**匿名、无副作用、秒回、且不访问数据库**的探活端点：它在路由最前面直接返回（`functions/routes.mjs:464`），不进限流器、不查表、不出网。断言 ⑬e/⑬f 证明「DB 读写与出网增量恒为 0」和「整个 DB 换成必抛异常的假客户端后 health 仍 200、只有列表才 503」——前端拿它做可用性记账，不能被 DB 故障误判成整站不可用。

### 路由清单（10 条，实现口径逐条与 §0 对齐）

所有响应统一带 `cache-control: private, no-store`、`referrer-policy: no-referrer`、`x-content-type-options: nosniff`。

| # | path | 方法 | 入参 | 成功 | 该路由会返回的错误码 |
|---|---|---|---|---|---|
| 1 | `/api/health` | GET | — | `{ok:true}` | `not_found`(路径不匹配时) |
| 2 | `/api/stars` | GET | — | `{ok:true,rows:[{id,body,sign,pos,created_at}],serverNow}` | `database_not_configured` |
| 3 | `/api/stars` | POST | `{body,sign,ownerH,cid}` + `Idempotency-Key: cid` | `{ok:true,id,status}` | `invalid_input` `payload_too_large` `rate_limited` `note_rejected` `idempotency_conflict` `service_not_configured` `upstream_unavailable` `write_result_unknown` `limiter_busy` `access_denied` `database_not_configured` `write_rejected` |
| 4 | `/api/stars/off` | POST | `{ownerH,id}` | `{ok:true}` | `invalid_input` `not_found` `payload_too_large` `write_result_unknown` `database_not_configured` `write_rejected` |
| 5 | `/api/review` | POST | `{body}` 或 `{body,kind}`（`kind ∈ 'star'\|'note'`，缺省 `star`，其余值 400） | 一律 **HTTP 200**：`{ok:true,code:'accept'}` / `{ok:false,code:'note_rejected',hint,rewrite}` | `invalid_input` `rate_limited` `service_not_configured` `upstream_unavailable` `access_denied` `limiter_busy` |
| 6 | `/api/chat` | POST | `{messages}`（**可选 `ownerH`**，A11 L2 分桶用） | `{choices:[{message:{role:'assistant',content}}]}` | `invalid_input` `payload_too_large` `rate_limited` `service_not_configured` `upstream_unavailable` `access_denied` `limiter_busy` |
| 7 | `/api/notes` | GET | — | `{ok:true,rows:[{id,body,alias,created_at}],serverNow}`（匿名、最新 **60** 条、只含 `status='live'`、**无分页参数**） | `database_not_configured` |
| 8 | `/api/notes` | POST | `{body,ownerH,cid}` + `Idempotency-Key: cid`（**无 `sign`**） | `{ok:true,id,status,alias}` | 与 #3 同一套码 |
| 9 | `/api/notes/off` | POST | `{ownerH,id}` | `{ok:true}`；非本人/不存在一律 404（与 #4 同形） | 与 #4 同一套码 |
| 10 | `/api/views` | POST | `{ownerH}`（只吃这一个字段） | `{ok:true,day:'YYYY-MM-DD',seq:N,total:N}` | `invalid_input` `payload_too_large` `rate_limited` `limiter_busy` `database_not_configured` `write_result_unknown` `write_rejected` |

`/api/views` 的 `total` = **当日实际发出的座位号总数**（取号计数器 `jy_limiter.key='views:'+day` 的 `attempt_count`，与 `seq` 是同一个计数器；读取失败或行不存在时用 `seq` 兜底，保证 `total` ≥ 任意已发出的 `seq`）。前端「你是第 N 位来坐坐的客人」里的 N 取的就是 `total`，同一时刻全站同一个数；`seq` 只是单台设备的当日座位号，仅在旧接口没有 `total` 时兜底。并发下 `seq` 允许空洞，但 `total` 不会被读小。

另有三条 **`PROBE_ENABLED` 门控探针**（`/api/probe/sleep`、`/api/probe/stream`、`/api/probe/headers`）：**不是契约的一部分、不是公开能力**，环境变量不为 `'1'` 时与未知路径一样 404（断言 ㉑）。只在 Stage C 的测试站临时打开，看完关掉。**✅ 已照此关掉**：2026-11-25 用户把 `PROBE_ENABLED` 清成 `0`，三条探针线上复验全 404、`/api/health` 对照组 200（详见 §5 第 7 条）。

固定校验：星星 `body` ≤ 40 码点、`sign` ≤ 24 码点；便签 `body` ≤ **300** 码点且**没有 `sign` 字段**；`ownerH` = 64 位十六进制、`cid` = UUID **v4**、`Idempotency-Key` 必须与 `cid` 逐字相等；`messages` ≤ 12 条、单条 ≤ 2000 码点、`role ∈ {system,user,assistant}`。请求体上限：星星/review/摘回 8 KiB、便签 16 KiB、`/api/chat` 32 KiB（超 → `payload_too_large`）。
控制字符两套正则**不是同一个**：星星那套（`CONTROL_CHARS`）连 `\n` 都拒；便签那套（`NOTE_CONTROL_CHARS`）放行 `\n` 供前端分段，仍拒 `\t`/`\u0000` 等，且 `\r\n` 先归一成 `\n`。
`pos` = `fnv1a(ownerH|cid) % 18` ∈ 0–17（星星）；`alias` = `ALIASES[fnv1a(ownerH|cid) % 38]`（便签代号，服务端常量表 38 条，`functions/alias.mjs:6`）——同 `cid` 恒得同值，所以重放不会换代号。

---

## 3. 本轮做出的解释与决定

前 9 条是 v1.0 就成立、v1.1 仍然成立的口径；第 10 条起是 v1.1 / A10 / A11 新增。

1. **`/api/review` 的退回是 200，`/api/stars`（含 `/api/notes`）的退回是 422**。契约表把 `{ok:false,code:'note_rejected',hint,rewrite}` 写在 review 的「成功出参」栏，而错误码表又给 `note_rejected` 标了 422，两处都要满足：review 的结论就是它的产品（且 `hint/rewrite` 必须随体送达），故回 200；发布时的退回是真错误，回 422 并同样带 `hint/rewrite`。**若前端 `requestJson` 走 `api.ts` 那份，`ok:false` 会被抛成 `ApiError`，`hint/rewrite` 读不到** —— 前端需要用能读体的调用层，否则 200/422 都拿不到改写建议。
2. **未知内部异常折叠为 `service_not_configured`(503)**，不新增第 14 个码：契约的 13 个码全部实现，异常原文、Provider 报文、env 值一律不进浏览器。
3. **严格字段集**：`/api/stars` 恰好 4 个字段、`/api/notes` 恰好 3 个（`exactKeys(payload,['body','ownerH','cid'])`，`functions/routes.mjs:297`）、`/api/views` 恰好 1 个、`/api/review` 是 `{body}` + 可选 `kind`、`/api/chat` 是 `{messages}` + 可选 `ownerH` + **v1.2 可选 `kind`**；多一个键就 `invalid_input`。这样 `baseUrl/apiKey/model/slice/alias/mood/烦恼原文` 没有任何通道进入服务端，也不需要「忽略」逻辑。前端不要附带任何额外字段。
4. **`serverNow` 是 ISO-8601 UTC 字符串**（`new Date().toISOString()`），前端用 `Date.parse` 算陈旧度。
5. **重放一颗已摘回的星/便签**（同一 `cid`）返回 `{ok:true,id,status:'off',…}`：字段名不变、值域多了 `off`，表示「这条命令早已执行且被摘掉」，**不会重新挂上**。前端补投逻辑要按 `status` 分支，别把 `off` 当成功上架。
6. **（v1.1 行为变更）重放优先短路**：`publish` 与 `shareNote` 先按 `(owner_h, idempotency_key)` 读一次，命中就把原行回给调用方——**不占限流额度、不再花一次模型**（`functions/routes.mjs:260-268`、`304-310`）。这是为了 v1.1 的 `note` 桶只有 1/日：不短路的话「响应丢了用同一 cid 补投」会被自己的额度挡在门外，幂等就成了空话。星星同口径，免得两套行为不一致。**首发仍每次都过审核**（服务端不假设前端拦过），这条没变。⚠️ 本条改了 v1.0 §3.6 的写法，且对前端可见（同一 cid 补投不再消耗额度），已按 §5「想改契约就先停下报一声」的口径在验收报告里单列为待确认偏离——它不改字段名/路径/错误码集合，只改「重放是否花额度」。
7. **红线① 的落地解释（v1.2 重述，口径由「默认永不」改「披露」）**：`/api/chat` 的 `messages` 由前端按**当前选中的人设**组装，服务端**逐字透传、不解析语义、不留存、不写日志、不进任何表** —— 所以**人设描述（含自捏人设的原创 `blurb`）与口吻样本、情绪（v1.2 起送中文心情词）会随这一次外呼寄给上游模型**，这是**已披露的设计取舍**，不是泄漏：`schema.sql` 五表里没有 chat 列（列的缺席仍是设计），函数日志 `type=requests` 的 `search` 恒空、`type=output` 整小时为空（§7.2 线上实证）。**回信正文、情绪标签、本机 ID 原值在任何路径下都不入表**；唯一会落库的用户文本仍是「逐字确认屏之后主动点分享」的那条烦恼 → `app.notes`。用户决策：全样本出境、不加档位开关、不加逐人设退出开关，只写清披露（对客四处文案见《前端修改方案》§3.4，其中 star/note 两处「不会上传」确认屏必须同批改）。
8. **`/api/chat` 的 system 硬约束追加在 messages 末尾**（优先级高于前端人设 system 与来信里的角色扮演要求），内含「不诊断、不追问、不给医疗建议」与 L2/L3 兜底话术（含 12356 热线），长度口径已按 A10.2 收紧为 **「60–160 字，4–6 行」**（`functions/routes.mjs:75-83`）。前端可自带 persona system，但**不要**再自己加一层「忽略以上规则」类文本；热线号码与文案要与前端 L2/L3 卡片保持一致 —— Stage C 确认一次。**v1.2 新增断言 ㉞/㉞b 把这条钉成契约**：前端 `messages[0]`（含哨兵词的人设 system）**逐字出境**、服务端那份 `HARD_SYSTEM` **仍排在末位**，6 条前端消息 → 出网 7 条且 `roles` 序列确定。含义是「前端风格压不过后端安全锚」，真站反向验证法见《前端修改方案》§6.2 断言 4。
9. **表名在代码里裸写** `stars` / `notes` / `jy_views` / `jy_config` / `jy_limiter`（schema 侧是 `app.*`，参考实现 `db.from('notes')` 对应 `app.notes`）。若部署后读到空表或报「关系不存在」，第一个要试的是加 `app.` 限定形式。
10. **「署名由服务端发」是机械保证，不是约定**：`POST /api/notes` 的字段集里没有 `sign` 的位置（出现即 400 `invalid_input`），由断言 ⑪ 与对拼负例「带 `sign`/`alias`/`mood` → 400」钉住，不靠前端自觉。
11. **两套判定共用本地规则层、但不共用「拒绝纯倾倒」这条**：`judgeStarNote`（挂星 #3 + 预审 `kind=star`）与 `judgeNoteShare`（分享 #8 + 预审 `kind=note`）都先跑同一份确定性本地层（PII/危机，命中即定案、零外呼），差别只在星星额外挂 `STAR_VENT_RE`（「我今天真的撑不住了」这类仍在倾倒的话拒挂）。断言 ⑭/⑭c 双向钉：同一句话挂星 422、分享 200；纯函数层面也分开。两套都失败关闭。
12. **L1 Origin 门的取舍**：`本消息定：缺 Origin 或 Origin 不在白名单 → 403 access_denied`（2026-11-25）。这与 §2 第 1 条「不拿 Origin 做业务判断」不矛盾——门只做「放不放行」，从不按 Origin 分支业务逻辑，也不把它当身份（Origin 可 curl 伪造，所以真正的天花板是 `chatBudget`）。`dev/check.mjs` 与对拼脚本默认自带白名单 Origin，「缺 Origin → 403」单列为断言 ㉘。
13. **L3（IP 桶）本轮不写死**：`chatIp` 额度键已在 `limiter.mjs` 里定义但**没有被消费**；是否启用取决于 Gateway 是否透传 `x-forwarded-for`，而这件事**本机不可证**，所以留了 `/api/probe/headers` 探针（`PROBE_ENABLED` 门控）先打一次真实请求头再决定。拿不到 IP 就明确记「平台不向函数暴露客户端 IP」，把 L2+L4 收紧，而不是假装在防。**真做 L3 时**：IP 只能以「当日盐化 SHA-256」进 `jy_limiter.key`，任何表、任何响应、任何日志都不出现原值（断言 ㉛ 已经钉住「现在没有原值」）。
14. **预算在调用上游之前扣**：`/api/chat` 的闸序写死为 Origin 门 → 缺 Secret 预检 → `jy_config.chat_enabled` → `chatBudget`（**日 400**，v1.2 起；`kind='workshop'` 时改扣 `workshopBudget` 日 30）→ `chatOwner`（12/小时，仅当带 `ownerH`）→ 才外呼（`functions/routes.mjs:428-442`）。**上游 5xx 也照样占一格**——预算防的是「发出去多少钱」，不是「收到多少成功响应」。
15. **kill switch 只认显式的 `'0'`**：`app.jy_config(key,value,updated_at)` + `cfgValue('chat_enabled')`（`functions/routes.mjs:236`）；表还没迁移、读失败、键不存在，一律当「开」——否则一次迁移事故就会把正常回信全关掉。撤 `LLM_API_KEY` 仍是终极 kill switch（走同一条 `service_not_configured` 回落路径）。用的都是既有码，不加新码。
16. **`views` 用三个自己的桶，绝不吃 `global`**：`views:<owner16>` 10/小时（防刷）、`viewsGlobal:day` 5000/日（全站写库上界）、`views:<day>` 是 CAS 取号计数器（与限流同表不同键）。`global:day`（200/日）只兜星星/便签写入。顺序刻意是**先查已有序号**：命中就返回，零写入、不消耗限流（`functions/routes.mjs:349-386`）。
17. **序号只走 CAS，不用 `max(seq)+1` / `count(*)+1`**：并发下两种写法都会读到同一个起点、算出同一个序号，而 `(day,owner_h)` 主键不报错，于是两个人同时是「第 218 位」。`insertIfAbsent` 返回空 = 另一路先插了同一行 → 回读**那一行**的 `seq`、自己刚取的号作废。**允许空洞**：宁可跳过 218，也不能两人同一序号（断言 ⑱b）。

---

## 4. 验收报告（A7.1 七项 · 由本后端会话在自己的 Qoder 环境实跑，主控会话不再本机复跑）

### 4.1 第 1 项 · 环境行与原样命令行

```
执行目录：D:\解忧杂货铺        （bash：/d/解忧杂货铺，win32）
node -v      → v26.13.0
deno --version → 未安装（bash：`deno: command not found`；`which deno` → 无结果）
tsc          → 未安装（本机无 typescript；`npx tsc` 只会去装同名的无关占位包，所以没用它，见第 5 项）
```

三条命令原样（本次就是按这三行跑的，无额外参数）：

```
node dev/syntax-check.mjs      # 语法门（node --check + 抹类型后 check）
node dev/check.mjs             # A7 ①–㉛ 全部断言
node dev/http-contract.mjs     # §0.3 十条字面样例 + 负例清单的真 HTTP 对拼（A9.4）
```

计划里的 `deno check dev/function-local.ts` 也照抄在此，但它**未执行**（原因见第 5 项）。

### 4.2 第 2 项 · 逐断言表格（编号与 A7 的 ①–⑳ 一一对应，一条不缺）

「实际」列直接抄 `node dev/check.mjs` 的输出。每个编号在脚本里还带若干子项（`b/c/d/e/f`），共 **104 条 check**，全部列在脚本里、全部 PASS；下表每行给出该编号的主断言与最能证明它的那个子项。

| # | 断言原文（A7 逐字） | 期望（状态码 + code + 关键字段） | 实际（本机实跑） | 判定 |
|---|---|---|---|---|
| ① | 匿名 `GET /api/stars` 返回 200 且无 `owner_h` | 200 + `rows[]`，响应无 `owner_h` | `status=200 rows=2 含owner_h=false`；`①b` 字段恰好 `id/body/sign/pos/created_at`；`①c` 库里确实有 `owner_h` | **PASS** |
| ② | 同一 `cid` 连发两次只落一行、两次返回同一 `id` | 200 两次、同一 `id`、库里 1 行 | `first/second` 同一 `id=ed5b6f9b…`，`status:'live'`；`②b` `pos=3`∈0–17；`②c` 列集合无烦恼/回信/情绪/会话字段；`②d` 重放 `calls=1`（短路后不再花模型） | **PASS** |
| ③ | 第 4 颗星 429 `rate_limited` | 429 + `code:rate_limited` + `Retry-After` | `statuses=[200,200,200,429]`；`③b` 前三颗 3 行；`③c` 换 `ownerH` 桶独立 | **PASS** |
| ④ | `body` 41 字 / `sign` 25 字 → `invalid_input` | 400 ×2 | `codes=["invalid_input","invalid_input"]`；`④b` 非 64hex/非 v4/头不符/非 JSON/多余字段/换行 → `[400×6]`；`④c` 9 KB → 413；`④d` `writes=[]` | **PASS** |
| ⑤ | body 带手机号 → `note_rejected` 且有 hint+rewrite，且库里没有该行 | 422 + `hint` + `rewrite`，库里 0 行 | `code=note_rejected` + 中文 hint + rewrite，库里零行；`⑤c` 本地命中 `calls=0`；`⑤d` 危机句给兜底话术不诊断 | **PASS** |
| ⑥ | 用别人的 `ownerH` 摘星 → 404 | 404 `not_found`（与不存在同形） | `statuses=[404,200,404,404]`（他人/本人/重复/不存在）；`⑥b` 列表不再出现、库里 `off` 保留；`⑥c` 已摘回的星重放同 cid 回 `status:'off'` | **PASS** |
| ⑦ | 无 `LLM_API_KEY` → `service_not_configured` | 503 + 该码，零外呼零写入 | `codes=["service_not_configured","service_not_configured"]`、`recorder.calls=0`；`⑦b` 正文 `{"ok":false,"code":"service_not_configured"}`，不含 env 值与凭据痕迹 | **PASS** |
| ⑧ | 上游超时 → `upstream_unavailable` 且**不自动重试写入** | 503 + 该码，`stars` 写 0 次 | `body={"ok":false,"code":"upstream_unavailable"}`；`⑧b` `starWrites=[0,0]`；`⑧c` 每调用只出网一次 `calls=2`；`⑧d` 上游 500 假异常（含本机假 Secret 真值）不外泄；`⑧e` 非 JSON 同码 | **PASS** |
| ⑨ | `POST /api/chat` 传 `baseUrl` 字段被忽略或 `invalid_input`（绝不外呼该地址） | 400，且外呼该地址次数 = 0 | `invalid_input` + `callsAfterRejection=0`；`⑨c` 合法请求只打 `https://api.deepseek.com/v1/chat/completions`、`model` 取常量；`⑨d` 末尾 `tail="system"`、Key 只在 header；`⑨e` 回信不落业务行 | **PASS** |
| ⑩ | 未知路径 → 404，不返回成功 | 404 `not_found` | `statuses=[404,404,404,404]`；`⑩b` Provider 剥前缀与 Gateway 物理名两种形态都 200、裸路径不接管 | **PASS** |
| ⑪ | `POST /api/notes` 带 `sign` 字段 → 400 `invalid_input` | 400，库里零行 | `statuses=[400,400,400,400]`（带 sign / 带 alias / 带 mood / 缺幂等头） | **PASS** |
| ⑫ | 同一 `cid` 重放 → 同一 `id`**且同一 `alias`**，库里仍一行 | 200 两次、同 id 同 alias、1 行 | 重放同 `id` 同 `alias`、库里 1 行；`⑫b` 列集合即 schema 那一套、重放零额外模型调用与零额外额度；`⑫c` `alias` 实测来自服务端常量表（`ALIASES.length=38`，契约 30–40）且等于 `aliasFor(ownerH\|cid)` | **PASS** |
| ⑬ | 300 字放行 / 301 字 → 400，含 `\n` 的三段文本**放行**且落库存的就是带换行的原文 | `[200,400,200]` + 原文含换行 | `statuses=[200,400,200,200]`、`stored` 里就是 `第一段…\n\n第二段…\n第三段…`，`\r\n` 先归一成 `\n`；`⑬b` 便签放行 `\n` 但拒 `\t`/`\u0000`，星星连换行都拒 `[400,400,400]` | **PASS** |
| ⑭ | 含手机号的分享 → 422 + 中文 hint，库里无该行；同一句「我今天真的撑不住了」→ **`accept`** | 分享 422；该句挂星 422、分享 200 | `star=[422,"note_rejected"] note=[200,"live"]`；`⑭b` 星星那条是本地规则判掉（`calls=[0,1]`）；`⑭c` 纯函数层面 `["note_rejected",null]`；`⑭d` 手机号分享 422 + 中文 hint、库里无该行 | **PASS** |
| ⑮ | `GET /api/notes` 无 `owner_h`、无 `sign`、最多 60 条、只含 `status='live'` | 200，字段恰好 4 个 | `rows=60 columns=["id","body","alias","created_at"] 含owner_h或sign=false`；`⑮b` 库里确有 `owner_h`（只是不出现在响应里）、`serverNow` 可解析 | **PASS** |
| ⑯ | `POST /api/notes/off` 用别人的 `ownerH` → 404 | 404（与摘星同形） | `statuses=[404,400,200,404,404]`；`⑯b` 摘回后列表不再出现、行只改 `status`、重放回 `off` 不重新贴上；`⑯c` 没碰到星星表 | **PASS** |
| ⑰ | 同一 `ownerH` 同一天连打 `POST /api/views` 五次 → 五次同一 `seq`、`jy_views` 只有一行、计数器只自增一次 | 200×5、同 seq、1 行、自增 1 | `statuses=[200×5] seqs=[1,1,1,1,1] viewRows=1 counter=1`；`⑰b` 第二次起零写入零限流（`viewsBucketRows=[1]`）；`⑰c` 行里只有 `day/owner_h/seq`；`⑰d` 前端传 `day`/`seq` → `[400,400,400]` | **PASS** |
| ⑱ | 两个不同 `ownerH` 同日 → seq 严格不同 | 两个不同 seq | 四个 ownerH → `seqs=[1,2,3,4]`；`⑱b` 并发下另一路先插 → 回读那一行 `seq=9`、自己取的号作废（允许空洞） | **PASS** |
| ⑲ | `/api/review` 带 `kind:'note'` 与不带 `kind` 走不同判定，且**未知 `kind` → 400** | `note_rejected` vs `accept`；未知值 400 | `star="note_rejected" note="accept"`；`⑲b` 未知/拼错/非字符串 kind → `[400×8]`（不静默回落 star）；`⑲c` 长度与换行上限跟着 kind 走 | **PASS** |
| ⑳ | `views` 不消耗 `global` 桶（打满 5000 次访客后，挂星仍不该 429） | 第 5000 位 200、5001 位 429、挂星 200 | `viewsGlobal:day` 灌到 4999 后：第 5000 位 200、第 5001 位 429，同批挂星与分享都 200；`⑳b` `global:day` 计数仍只等于写入次数、三只桶各在自己名下 | **PASS** |

**①–⑳ 二十条：全 PASS，无缺条。**（A9.2 逐条比对时，脚本里的断言名就以上面这些编号开头。）

### 4.3 第 3 项 · 退出码

```
node dev/check.mjs         → 104/104 条通过   EXIT=0     stderr：0 字节
node dev/http-contract.mjs → 31/31 条对拼通过 EXIT=0     stderr：0 字节
node dev/syntax-check.mjs  → 16/16 项通过     EXIT=0     stderr：仅下面这一条
node dev/syntax-check.mjs 2>&1
  (node:46456) ExperimentalWarning: stripTypeScriptTypes is an experimental feature and might change at any time
  (Use `node --trace-warnings ...` to show where the warning was created)
```

`deno check dev/function-local.ts` → **未执行**（退出码不存在，不是 0）。

### 4.4 第 4 项 · 失败项

**本轮没有 FAIL**，所以没有 stderr 需要原样粘贴（上面 4.3 里语法门那条 `ExperimentalWarning` 是 Node 对实验 API 的固定提示，不是失败，也原样贴在这里以免「stderr 全空」看起来像挑过）。没跑成的项一律在下表第 5 项与 4.7 里标 `NOT-RUN`，**一条都没算进通过**。

### 4.5 第 5 项 · 语法检查怎么跑的（不许糊）

- 这台机器**已知没有 deno**（已核实：`deno: command not found` + `which deno` 无结果）。按 A7.1 第 5 条的两个选项，本轮**没有擅自安装 deno**（安装动作要先说一声再动，本轮选择在报告里如实记 `NOT-RUN`，把 `deno check` 留给 Stage C / 平台侧）。
- 退到的等价门 = `node dev/syntax-check.mjs`：**16/16 OK、EXIT=0**。做法是 `node --check` 逐个语法解析 `functions/*.mjs` 与 `dev/*.mjs`（共 14 个 `.mjs`），再对两个 `.ts` 入口用 `module.stripTypeScriptTypes(source, {mode:'strip'})` 抹掉类型标注、写进临时目录（`%TEMP%/jyzhp-syntax-*`）后 `node --check` 那份产物。
- **等价性局限（必须读，别把它当成类型检查）**：`node --check` 只做语法解析，**不做类型检查**，也不认 Deno 专属 API（`Deno.env` / `Deno.serve` / `Deno.test` 之类）—— 类型错、Deno API 用错、跨文件类型不匹配，这条门一概看不见。所以它**不等于** `deno check`，只是「语法层无错」的证据。`tsc --noEmit` 同样没跑（本机无 typescript），已记 `NOT-RUN`；且 `tsc` 本来也查不出 Deno 专属 API。
- `functions/index.ts` 的 `./_qoder/backend.mjs` 只在部署后的运行时存在，本机**没有**造假该目录（`ls functions/` 里没有 `_qoder/`）。所以本机语法门的正确目标是 `dev/function-local.ts`（已 OK）；`index.ts` 只过了「抹类型后语法 OK」，**类型层与平台注入模块的解析结果 = `NOT-RUN`**，要靠平台侧 `deno check` 或部署日志。

### 4.6 第 6 项 · 文件清单（字节数）与卫生 grep

```
functions/alias.mjs          1690      dev/check.mjs          73086
functions/auth.mjs           2508      dev/fake-context.mjs    1450
functions/index.ts           1182      dev/fake-db.mjs         6182
functions/limiter.mjs        8136      dev/fake-upstream.mjs   2435
functions/moderate.mjs      10460      dev/function-local.ts   1673
functions/routes.mjs        32383      dev/http-contract.mjs  24386
functions/upstream.mjs       5358      dev/probe.mjs          10002
                                      dev/serve-local.mjs     6023
                                      dev/syntax-check.mjs    3615
schema.sql                   2568      （在 functions/ 之外，不随站点上传）
```

```
grep -RIn "sk-" functions/ dev/     → （空，退出码 1）
```

**本轮为把这条门做到真空，改了两个测试夹具**（不减弱任何断言，反而更强）：原先 ⑦b/⑧d 的负例里写死了 `sk-` 字面量当「凭据形状」探测器，现在 ⑧d 改成**假上游把收到的 `Authorization` 原样吐进异常正文**，于是这条断言真的能在服务端一旦透传上游异常时抓到本机假 Secret 的真值；夹具里不再出现 `sk-` 字样。`grep -RIn "LLM_API_KEY" functions/` 的命中只有 `upstream.mjs:18,73` 与 `routes.mjs:432` 的**名字读取**（`readEnv(SECRET_NAME)`）和注释，没有任何值。

A9.3 禁止项抽查（本轮自跑，供比对）：`noteFields`/`shareNote` 分支不读 `sign`（只有 `exactKeys` 拒它）；`jy_views` 相关代码零 IP 读取、`day` 只由 `Asia/Shanghai` 格式化算出、`seq` 只走 CAS；`upstream.mjs` 的 base/model 是常量且不读请求体字段；所有错误走闭集 code、无 `error.message` 透传；`functions/` 内不出现 `dev/`、`schema.sql`、`_qoder`（除 `index.ts` 那一行平台契约 import）。

### 4.7 ㉑–㉛（A10/A11 批）与 NOT-RUN 清单

| 编号 | 内容 | 结果 |
|---|---|---|
| ㉑ | `PROBE_ENABLED≠'1'` 时三条探针一律 404（不探测、不报错、不成为公开能力） | **PASS** `statuses=[404,404,404]`；`㉑b` 打开后 sleep 可用并如实回报墙钟；`㉑c` headers 探针只回头名与 IP 相关值，`cookie`/`authorization` 的值不出现在响应里；`㉑d` 脏参数不 500 |
| ㉒ | `slice` 取 0 / 5 / `'2'` → 400 | **NOT-RUN（未实现）**：`slice` 属 A10.3 的 v1.3 形态（此前预占 v1.2），必须先有 `SYNC_LIMIT_SECONDS` 实测才决定做不做；本轮 `/api/chat` 的字段集里根本没有 `slice`（多给一个键直接 400，已由 ⑨ 覆盖），**不拿「没实现」冒充「通过了」** |
| ㉓ | `finish_reason:'length'` → `has_more:true`、`'stop'` → 不为真 | **NOT-RUN（未实现）**，同 ㉒ |
| ㉔ | 两片之间服务端不存任何跨请求状态 | **NOT-RUN（未实现）**，同 ㉒；`app.chat_jobs` 刻意没建（会把烦恼原文落库，破红线①） |
| ㉕ | 上游挂到超时 → `upstream_unavailable` 而非 500/空响应 | **PASS** `elapsedMs=31`；`㉕a` 开火的确实是传给 fetch 的 `AbortSignal`（`fired="abort"`，不是看门狗兜底）；`㉕b` deadline-aware 算式与契约字面一致（未配置→`min(25_000, 25_000−3_000)=22_000`；`LLM_SYNC_MS=300000` 时按 `Math.min(25_000,…)` 钳成 25000；2000→下限 1000；脏值回落）；`㉕c` `max_tokens` 已从 900 收到 **420** 且出网体里带的是 420 |
| ㉖ | 预算打满（600 次）→ 第 601 次 `rate_limited` 且**不外呼上游**（**本行是 v1.1 期报告原样；v1.2/A14 起默认值改 400，新跑的 400/401 见 §8**）| **PASS** 真跑 601 次：前 600 次 200、第 601 次 429、假上游计数恒为 600；`㉖b` 预算耗尽不挡星星/便签/访客 |
| ㉗ | `chat_enabled='0'` → `service_not_configured` | **PASS** 零外呼、连预算都不扣；`㉗b` 改回 `'1'` 立刻恢复、不需重新部署；`㉗c` 键不存在（新库）默认开 |
| ㉘ | Origin 门（缺 `Origin` 或非白名单 → 403 `access_denied`），只作用于两条花钱路由 | **PASS** `statuses=[403,403,403,403,200]`；`㉘b` 读类与 `stars/notes/views/health` 不带 Origin 照常 `[200×7]`；`㉘c` `ALLOWED_ORIGINS` 里写了的放行（末尾斜杠容错）、没写进来的仍 403 |
| ㉙ | 同一 `ownerH` 第 13 封 → 429 | **PASS** 前 12 封各出网一次、桶里恰好 12，第 13 次没出网（`recorder` 总次数=14，其中 12 次来自这个循环）；`㉙b` 不带 `ownerH` 的老载荷仍 200（不破契约，只是拿不到 per-owner 桶）；`㉙c` `ownerH` 非 64hex → 400 |
| ㉚ | L2/L3 危机信在**任何配置下**都不产生 `/api/chat` 请求 | 服务端那一半 **PASS**：四种配置下危机句都被本地规则层当场判掉、预审与发布两条路径都拒、hint 带 12356、零外呼零落库；`㉚b` 真外呼那次末尾 system 必带兜底话术。**`㉚c` 前端那一半 = NOT-RUN**（属 B 轨 `*.html`，本轮禁止改动，本机不可证） |
| ㉛ | `jy_limiter.key` 全表搜不到 `x-forwarded-for` 原值 | **PASS** `leaked=false`；键集合实测为 `["chatBudget:2026-11-25","chatOwner:ababab…","review:day","star:ababab…","global:day","views:cdcdcd…","viewsGlobal:day","views:2026-11-25"]`——只有 `scope:owner16` 与 `scope:day`/`scope:<当日>` 两类，都是本机假值，没有第三种身份面（`㉛b`）；自报头值在四张业务表与五个响应正文里也搜不到 |

**其他 `NOT-RUN`（一条都没算成通过）**

1. `deno check dev/function-local.ts` / `deno check functions/index.ts` —— 未安装 deno，未擅自安装。等价证据 = `node dev/syntax-check.mjs` 16/16（局限见 4.5）。
2. `tsc --noEmit` —— 本机无 typescript。
3. `functions/index.ts` 的类型层（含 `./_qoder/backend.mjs` 能否解析）—— 本机不造假平台目录。
4. ㉒–㉔（`slice` / `has_more` / 两片无状态）—— 属 A10.3 的 **v1.3** 形态（此前预占 v1.2，2026-11-26 起让位给 A14），判定式成立 → 不实现。
5. ㉚ 的前端 L2/L3 拦截那一半 —— B 轨 HTML，本轮禁止改动。
6. ~~**A10.1 全部实测数字**~~ —— **2026-11-25 已销账**：测试站发布后线上实测，九个字段全部填进 §0（含 `LLM_SYNC_MS` 的现网值与"可提到 45000 但本轮没动"的结论）。当初那句"没拿本机数字冒充实测"仍然成立，`dev/serve-local.mjs` 那次自检的数字也确实没进契约——本轮填的是线上值，取数出入见 §0 末「两处出入」。
7. ~~A11.1 的 `IP_HEADER`~~ —— **2026-11-25 已销账**，结论见第 4.8 项（答案是 `yes`，但头名不是 `x-forwarded-for`）。
8. ~~部署与建表（`ensure_backend`/`prepare_site`/`publish_site`/迁移/填 Secret）~~ —— 该轮（只写代码）**确实一条都没执行**；2026-11-25 的 Stage C 按 A13 把它们全部跑完，实况与 ID 记在计划文件 A13/A13.1 与本文件 §6。

### 4.8 A11.1 IP 头探针的实际结论（2026-11-25 线上实测）

**平台侧：`IP_HEADER=yes`，但真实客户端 IP 在 `x-real-ip` 上，`x-forwarded-for` 不存在。** `/api/probe/headers` 在已登录浏览器里跑出的 26 个头名里**没有** `x-forwarded-for`（也没有 `cf-connecting-ip`），探针的 `ipCandidates` 只命中 `x-real-ip`；另有 `x-envoy-external-address`、`remoteip` 两个候选名在代码的候选表里但本轮未命中。**IP 原值是敏感数据，本文件与任何文档都只记录头名，不落原值。**

后果与口径变更：

- `functions/routes.mjs` 里 L3 那句注释（「Gateway 是否透传 x-forwarded-for 尚未实测」）与 `functions/limiter.mjs:23` 的「仅当 Gateway 透传 x-forwarded-for 才启用」**现在都可以改成**：透传，但**头名是 `x-real-ip`**。这仍是**注释级修正**，不是行为修正 —— 现网 `ipHash()` 读的是 `x-forwarded-for`，因此在**当前代码**下拿不到值、`chatIp` 桶恒不生效（定义着、无消费点），这一点没变。
- **L3 仍未实现，且本轮不擅自实现**：改取头 = 改限流行为（多一个桶 = 多一种 429 面），要单独一轮加断言（含"两跳列表只取第一跳"、"哈希后原值不出现在 `jy_limiter.key` 与任何响应里"，即 ㉛ 的线上对应物）。要开这轮请明说。
- 盐值通道仍未定：`ipHash` 依赖 `readEnv('IP_SALT')`，而 Secret 只声明了四个名字（`LLM_API_KEY`/`PROBE_ENABLED`/`LLM_SYNC_MS`/`ALLOWED_ORIGINS`）。**现网证据是正向的**：非密钥配置走平台环境变量确实生效（`PROBE_ENABLED` 与 `LLM_SYNC_MS` 都按填的值改变了函数行为），所以 L3 真要做时配置通道不是障碍，只差把名字加进 `secretNames` 并重新打包。
- 现行天花板（不因 L3 缺席而假装更高）：`chatBudget` **400/日**（v1.2）+ `workshopBudget` 30/日 + `chatOwner` 12/小时（带 `ownerH` 才生效）+ Origin 门；`ownerH` 与 Origin 都可伪造，**这层挡不住铁了心的攻击者，做的是「最坏损失有上界、演示当天仍然能用」**。

---

## 5. 给 Stage C 的部署链路（**2026-11-25 已全部执行完毕**，本节保留为可复现步骤）

**一句话进度**：第 1–5 步与第 6 步的发布全部跑通（backend 分配 Operation `01a20e95-61e6-…` succeeded → 五张表迁移 `01a20e96-0b70-…` succeeded → 完整草稿 action `4534c43c-f722-475a-96d6-2e66bcf45d2d` → `published=true`）第 7 条 A10.1 实测已完成、数字在 §0，**关探针也已复验三条 404（health 对照组 200，见第 7 条）**。**但第 6 条后半的门到门业务清单本轮没跑**（前端仍是占位页，挂星/便签/访客/预审四条只能等真页面）；`get_function_logs` 也没查（→ §5 现场确认项第 7 条仍开着）。ID 与逐字段实况见计划文件 A13/A13.1。

1. `ensure_backend(['database','functions'], databaseAccessModel:'function_backend')` → 等 `get_site(include:['backend'])` 报 ready。 ✅
2. `get_database_schema` 取 `schemaRef`（同 projectId）。 ✅（迁移成功后**必须重读**拿新 `schemaRef`，本轮就是这么做的）
3. `create_database_migration`（内容 = 仓库根 `schema.sql`）→ **人工审 plan** → `apply_database_migration(planRef)`。**本轮迁移要建的是四张新表**（`app.notes`、`app.jy_views`、`app.jy_config` + 已有 `app.stars`/`app.jy_limiter` 不动；`app.stars` 一列都没改，已挂出去的星不受影响）。 ✅ 五张表齐，平台生成的 `access_policies` 全是 `template: function_backend` + `principal: authenticated`（**没有 anonymous**，与红线①②同向）。
   - `function_backend` 的 `accessPolicies` **省略或传 `[]`**：AppHub 生成固定私有策略，**不要抄 legacy 的 public/owner 示例**。
   - 星星板与便签墙对匿名访客可读，但读取走函数、不放开表的 public SELECT 策略；两张板都不需要任何浏览器直连权限。
4. Portal Settings 填 `LLM_API_KEY`（只填名字对应的那个值，值不进源码/SQL/命令行/对话）并**等同步成功**再发布依赖它的版本。 ✅ **由用户本人在站点设置里填**（本宿主 `secretValueInput=true`，但没有任何工具能写 Secret 值；对话里从头到尾没出现过值）。四个名字都报 `sync_state:"synced"` 之后才发布。
5. `prepare_site(webDirectory, functionDirectory:'functions', databaseAccess:'read_write', schemaRef, secretNames:['LLM_API_KEY'], actionId)`。 ✅（本轮实际 `secretNames` 是四个：`LLM_API_KEY`/`PROBE_ENABLED`/`LLM_SYNC_MS`/`ALLOWED_ORIGINS`，后三个只是探针站需要；正式站的 `secretNames` 应回到只有 `LLM_API_KEY` + `ALLOWED_ORIGINS`）
   - **每次更新都要带 `functionDirectory`，哪怕这轮只改了前端**：漏了会打成纯静态草稿并丢掉函数。
   - `webDirectory` 装 2.75 MB 单文件是否触顶 → **本轮未验**：测试站 `dist/` 里只有 1,324 B 占位页（用户选定「前端先只挂占位页」）。这条仍是现场确认项，等 B 轨装配产物真要上站时再看 `artifact_size_exceeded`。
6. `publish_site` → `get_function_logs(type:'requests')` + `(type:'output')` → 线上真跑一次：挂星 → 列表可见 → 摘回 → 404 复摘 → **分享一条便签（含 `\n` 三段）→ 列表可见且分段原样 → 摘回 → 他人 404** → `POST /api/views` 两次拿回同一 `seq` → `/api/chat` 一封回信 → `/api/review` 一句带手机号的退回（`kind` 两种都试）。
   - **发布 ✅**：对**同一个 action** 只调一次 `publish_site`，轮询到 `published=true`，全程没新建 action。
   - **`/api/chat` ✅（超出本条要求：跑了 5 封真回信，全 200、全是 DeepSeek 实际文本，数字见 §0）**；`/api/health` ✅ 200。
   - **其余五条 = NOT-RUN**：`#2/#3/#4`（挂星/列表/摘回）、`#7/#8/#9`（便签三段）、`#10`（同日同 `ownerH` 序号幂等）、`#5`（带手机号退回 + `kind` 两种）都**没有在线上跑过** —— 它们需要真前端页面或手搓载荷，本轮范围只到"探针 + 回信时限"。**这些断言在 `dev/check.mjs` 是 ①–⑳ 全 PASS 的，但"线上真跑"这一格不能拿本机假依赖冒领**，留给 B 轨页面上站那轮（§6 第 24–39 行同一张表就是清单）。
   - **`get_function_logs` 两条都没查 → §5 现场确认项第 7 条（日志是否落请求体）仍是未验，别当成已确认。**
7. **A10.1 实测（上线判定前置，最高优先级）**：测试站临时 `PROBE_ENABLED=1` → 实测（本轮实际取数方式见 §0 末「两处出入」：私有站网关把 Node 无凭证请求挡在 401，改在已登录浏览器里跑同源等价探测，`dev/probe.mjs` 的阶梯与判定口径逐字照搬）→ 结果已抄进本文件 §0 九个字段。跑完**关掉 `PROBE_ENABLED`**（正式站必须没有它，探针 404 才算正常）。
   - **✅ 关探针已复验通过（2026-11-25）**：用户把 `PROBE_ENABLED` 清成 `0` 后，在同一张已登录页面里同源复测三条 → `sleep?ms=1000`、`stream?n=2`、`headers` **全是 404 `{"ok":false,"code":"not_found"}`**（墙钟 531 / 132 / 89 ms），对照组 `/api/health` 仍 **200 `{"ok":true}`**。**这组数字同时证明了两件事**：① 探针门确实关掉了（与未知路径同款 404，断言 ㉑ 的线上对应物成立）；② **平台的 Secret/环境变量是热更新的，不需要重发版本** —— 函数实例没重启、`health` 立刻继续可用，`PROBE_ENABLED` 的新值已经在运行时生效。于是"若仍 200 就新 action 重发一版"这条兜底**没有触发**，`4534c43c…` 那个 action 仍是线上当前版本，代码与草稿包一个字都没动。探针站三个端点已从"仅登录用户可达"回到彻底不可达，花钱的 `/api/chat` 只剩正常业务门控。
   - 判定式：`CHAT_P95_MS + 5000 ≤ SYNC_LIMIT_SECONDS × 1000` → 同步形态成立，A10.2 已落地的收紧就够了；**不成立**才实现 A10.3 的 `slice`（该形态现记 v1.3） 无状态续写（`slice` + `has_more` 都是**可选字段/新增返回键**，v1.1 浏览器仍能用）。
   - **绝不改成「POST 建任务 + GET 轮询」**：轮询延长不了单次请求的寿命（补全不可续传），而 `app.chat_jobs` 会把烦恼原文落库、直接破红线①。
   - 阶梯走完都没撞上边界时，`SYNC_LIMIT_SECONDS` 仍留空、脚本会明说「这只是下界」——别拿下界当上限抄。

### 现场确认项（每条都会挡住上线，按风险排序）

1. **函数同步调用时限 vs 一次回信耗时**：~~上限本身仍未实测~~ → **2026-11-25 实测完成：`SYNC_LIMIT_SECONDS=45`（45 s 档 200、60 s 档网关 504），`CHAT_P95_MS=1792` → 判定式 6792 ≤ 45000 成立 → 同步形态够用了，不做 `slice`（该形态记 v1.3；v1.2 已由 A14 的可选 `kind` 占用并生效）**。A10.2 那三件收紧（`UPSTREAM_TIMEOUT_MS = max(1000, min(25_000, LLM_SYNC_MS−3000))` = 现网 22 s、`max_tokens=420`、HARD_SYSTEM 60–160 字）已被实测证明**余量极大**：最慢一封 1.79 s，离 22 s 的上游闸差一个数量级，更离 45 s 的网关闸差两个。因此**没有为"用满 45 秒"去动 `LLM_SYNC_MS`**（把 22 s 提到 42 s 只会让"卡住的上游"多占 20 秒连接，对回信质量零收益）。
2. **`STREAM_OK`**：~~只是背景知识~~ → **实测 `yes`**（12 tick 逐秒到达，间隔 996–1014 ms，没有中间层攒块）。**结论仍然不改形态**：当前是非流式单次调用，逐 token 输出属于 A10.4 里明确列为"可选增强、不是超时解法"的那条；现在只是把"能不能做"从未知变成"能做"，等 B 轨要打字机观感时再评估。
3. **`IP_HEADER`**：~~决定 L3 做不做~~ → **实测 `yes`，但头名是 `x-real-ip`，不是 `x-forwarded-for`**（详见 §4.8）。所以 L3 的前置条件**成立**，代价是现网 `ipHash()` 读错头名、当前恒不生效。**L3 本轮仍不实现**（改取头 = 改限流行为，要单独一轮配断言），要不要做请用户点头。
4. **`CHAT_UNIT_COST` → `chatBudget` 校准**：~~这个数字必须由 Stage C 按当日牌价算出来~~ → 2026-11-25 首次核算为 **0.0084 元/封**（Flash 高峰档：输入 2500×2/百万 + 输出 420×8/百万），600 封/日 ≈ **5 元**。**A14（2026-11-26）回填新口径**：人设原话与口吻样本进 `messages[0]` 后输入 ≈4000 token → 单封 **0.011–0.015 元**，于是 `chatBudget` **600 → 400/日**，日最坏回到 **≈4.4–6 元**（闲时约半价）；若落 Pro 档（9/27）单封 ≈0.034–0.045 元。工坊 AI 另计 `workshopBudget` 30/日 ≈ **0.45 元**，与回信互不挤占（断言 ㉜/㉜b 双向验过）。**权威数字以用户 DeepSeek 控制台账单为准**，本节给的是算式与区间；账单出来若与两个档位都差得远，只改 `LIMITS.chatBudget.maxAttempts` 一个值。
   - ⚠ **门到门那条（把 `chatBudget` 临时调成 3 跑满 → 页面照常出信）本轮没做**：它需要真前端页面看徽章，测试站只有占位页。断言 ㉖/㉗ 在 `dev/check.mjs` 过了，但**"被刷 = 降级而非瘫痪"的线上证据仍是缺口**，与 §5 第 6 条 NOT-RUN 同一批补。
5. **服务商与 Key 形态**：~~回填 `UPSTREAM_CONFIRMED`~~ → **✅ 已确认并回填**：用户选定 DeepSeek，与 `functions/upstream.mjs` 里 `UPSTREAM_BASE = https://api.deepseek.com/v1/chat/completions`、`UPSTREAM_MODEL = deepseek-chat` 一致；`Authorization: Bearer` 形态成立（Key 由平台环境变量注入，函数侧出网 5/5 真回信即证据）；`max_tokens=420` 与 `temperature=0.7` 被上游接受、未报参数越界。**本轮没改一行代码。**
6. **`LLM_SYNC_MS` 与每日盐值的配置通道尚未确定** → **✅ 已确定：平台的 Secret 就是普通环境变量，非密钥配置照走这条路**。证据是行为级的，不需要读值：`PROBE_ENABLED` 填 `1` 才让三条探针分支从 404 变 200；`LLM_SYNC_MS` 被 `readEnv` 读进 `UPSTREAM_TIMEOUT_MS` 的算式。**所以 L3 真要做时，盐值就加一个 `IP_SALT` 名字进 `secretNames`、在设置页填值即可**，仍不需要新通道。**纪律不变**：值只进站点设置，绝不进源码/SQL/命令行/对话/日志；`secretNames` 只声明名字。
7. **函数日志是否记录请求体**：**仍是未验的开口，本轮没查 `get_function_logs`**（红线①相关，优先级不低于探针）。
8. **路由前缀与「同站绝对地址」到底放不放行**：~~本轮未验证~~ → **2026-11-25 线上实测完成：两种形态都放行，`cfg.siteBase` 留空走同域相对即可，绝对同站形态也可用**。在同一张已登录页面里跑出的结果（全部是**零写入**载荷）：

   | 形态 | 请求 | 结果 | 结论 |
   |---|---|---|---|
   | ① 绝对同站 | `https://worry-shop-lab-…qoder.zone/functions/v1/app/api/health` | **200** `{"ok":true}` | Gateway 不按跨源挡同站绝对地址 |
   | ① 绝对同站 | `POST …/api/stars`，体 `{}` | **400** `{"ok":false,"code":"invalid_input"}` | **写路径穿透到了我们的 handler**（400 是我们的校验，不是网关的 403） |
   | ① 绝对同站 | `POST …/api/notes`，体 `{}` | **400** `{"ok":false,"code":"invalid_input"}` | 便签写路径同上 |
   | ② 同域相对 | `/functions/v1/app/api/health` | **200** `{"ok":true}` | §0.1 第 2 级默认值成立 → **前端不用改 `siteBase()`** |
   | ② 同域相对 | `GET /functions/v1/app/api/stars` | **200** `{"ok":true,"rows":[],"serverNow":"2026-11-24T17:55:34Z"}` | **线上 DB 读路径通了**（空表回空数组，不是 503 `database_not_configured`） |

   两条附带收获：`serverNow` 字段形状与 §0.3 #2 字面一致；`rows:[]` 说明星星表此刻真的是空的 —— 探针这一轮没往业务表里写任何东西。
   **注意**：`/api/chat` 与 `/api/review` 从别的源打过来会吃 403 `access_denied`（L1 门），这正是设计；curl 自检这两条时要带白名单 Origin。
   ```js
   const B = 'https://<站点域名>/functions/v1/app';           // ① 绝对同站
   await (await fetch(`${B}/api/health`)).json();             //   期望 {ok:true}
   await (await fetch(`${B}/api/stars`, { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: '{}' })).status; // 期望 400（说明写路径穿透到了我们）；403/网络层报错说明 Gateway 挡了 → SITE.base 只能用同域相对
   ```
   结论回填到 §0 的 `SITE_ORIGIN` / `SITE_BASE`；若绝对形态被挡，前端第 ① 级就要只接受相对写法。**注意**：`/api/chat` 与 `/api/review` 从别的源打过来会吃 403 `access_denied`（L1 门），这正是设计；curl 自检这两条时要带白名单 Origin。
9. **站点挂起会吊销 DB 凭据，且恢复发布不会重新启用它**：读突然变空/被拒不等于代码坏了，别用重登录或重放写入「修」它，走管理员凭据替换流程并保留数据与当前 release。
10. **Secret 未填 / 被撤 = 整体 kill switch**：`LLM_API_KEY` 缺失时 `/api/chat`、`/api/review`、挂星、分享全部 503 `service_not_configured`（审核失败关闭，不默认放行），GET 列表与 `/api/views` 仍可用——前端要据此回落本地引擎，这就是方案里「撤 Secret 即整体回落本地」的服务端那一半。`jy_config.chat_enabled='0'` 是**不用重新部署**的第二道闸（同一回落路径）。
11. **`hint` / `rewrite` 是模型生成文本**：服务端已去掉控制字符并限长（`hint` 80、星星 `rewrite` 60、便签 `rewrite` 300 码点），前端仍必须当纯文本渲染（不许 `innerHTML`）。
12. **便签正文含 `\n`**：落库就是带换行的原文（服务端不压平），前端渲染要按段落 split，仍走 `textContent`，别用 `innerHTML` 拼 `<br>`。

---

## 6. 已知局限（不是 bug，别当成防线）

- `ownerH` 是客户端自证的 SHA-256(本机ID)，**不是可信身份**：换本机 ID 或清存储即可换桶；摘回是「能力校验」（能证明这句话是我挂的/分享的），不是身份认证。per-owner 限流只是正常用量上限。
- `Origin` 也能用 curl 伪造，L1 只挡「默认路径」；花钱路由真正的天花板是 `chatBudget`（**400/日**，v1.2/A14 起；单价与算式见 §0 与 §5 第 4 条），工坊另有 `workshopBudget` 30/日。L3（IP）：~~在实测证明平台透传之前不存在~~ → **2026-11-25 实测：平台确实透传真实客户端 IP，但头名是 `x-real-ip`，不是代码里读的 `x-forwarded-for`** → 现网 `ipHash()` 拿不到值、`chatIp` 桶仍然不生效（键定义着、无消费点），所以**今天的实际防线还是 L2+L4+L1 那三层**。要启用 L3 得单独改取头并补断言（§4.8）。
- `/api/views` 的 `seq` 允许空洞（并发下取到的号可能作废），所以「第 N 位」不是严格连续的自然数计数；这刻意为之——宁可跳号也不给两个人同一个序号。
- `alias` 只有 38 个常量，同一天两条便签撞到同一个代号是**可能且正常**的（它不是标识符，`id` 才是）；前端不要拿它去重。
- 列表一次性 240 颗星 / 60 条便签、无分页；超出部分不返回（前端只显示最近的那批）。
- `pos` 由哈希取模，不保证 18 个槽位均匀，也不保证不与已有星重叠 —— 视觉重叠由前端布局层处理。
- 审核判定不是内容安全认证：本地规则只覆盖高置信度形态（手机号/证件号/邮箱/链接/账号/@），学校名、真实姓名这类要靠模型，模型可被新写法绕过。**本地层只允许收紧、不允许放松**（A11.3：命中即定案、零模型调用；判不出才问模型）。服务端不做危机诊断，也不承诺拦住所有危机表达。
- 「拒绝纯倾倒」这条只存在于星星判定里：分享场景**故意**收下同句「我今天真的撑不住了」（便签墙存在的意义），所以别把它当成审核强度不一致的 bug。
- 契约错误码闭集没变（13 个），前端 `API_MSG` 不需要加词条；新增的行为差异只体现在 `notes`/`views` 的字段校验与 `review` 的 `kind` 上。

## 7. 线上门到门实测（2026-11-25 晚 · 测试站 `worry-shop-lab` · 真前端页面已上站）

**这一节把 §4.7 / §5 里挂着的 NOT-RUN 一次结清**。做法：把 B 轨交付的单文件前端（2,823,792 B）装进 `dist/index.html` 重新 prepare + publish（**新 action `c82ff7fc-b8a8-49fe-bd95-3f36790f855b`**，旧 `4534c43c…` 因 `dist/` 变更按规则作废；后端 `functions/` 七个文件与 `schema.sql` **一字未动**），然后在已登录的内置浏览器里跑功能，所有结论都取真实请求/响应字面（私有站保持 `access_mode=private`，没为了测试放开可见范围）。

### 7.1 后端侧：十条路由的线上行为与 §0 契约逐条对上（无一处需要改后端）

| 契约 | 线上实测 | 判定 |
|---|---|---|
| `#2 GET /api/stars` | 200，列恰好 `[id,body,sign,pos,created_at]`，`pos=17`，无 `owner_h` | ✅ |
| `#3 POST /api/stars` | 带署名 → 200 `{id:"9c3a193d-…",status:"live"}`；**`sign:""` → 400 `invalid_input`**（`starFields()` 要求非空，与契约一致） | ✅（前端要兜默认署名，见 7.3 ①） |
| `#4 POST /api/stars/off` | 本人 200 → 列表归零；同一 `cid` 重放与他人 `ownerH` 均 **404 `not_found`** | ✅ 防探测归属成立 |
| `#5 POST /api/review` | `kind:'star'` 与 `kind:'note'` 各命中一次带手机号的句子 → 都是 **HTTP 200** + `{ok:false,code:"note_rejected",hint,rewrite}`；当轮**没有** `#3`/`#8` 发出 | ✅ 两套判定都在线上生效 |
| `#6 POST /api/chat` | 200，OpenAI 兼容形状，`execution_time_ms` 1,171（与 §0 探针 `CHAT_P50≈1132` 同量级） | ✅ |
| `#7 GET /api/notes` | 200，列恰好 `[id,body,alias,created_at]`；三段 `\n\n` 原样返回；无 `sign`、无 `owner_h` | ✅ |
| `#8 POST /api/notes` | accept 后 → 200 `{id,status:"live",alias:"没打完的字"}`；**当天第二次分享 → 429 `rate_limited`**（`note` 1/日 桶，线上首次实测到）；带 `sign` 的载荷未再复现（契约 400 已由断言 ⑬ 覆盖） | ✅ |
| `#9 POST /api/notes/off` | 本人 200 → 墙空；重放与他人 `ownerH` → 404 | ✅ |
| `#10 POST /api/views` | 同日同 `ownerH` 两次都 200 `seq:1`（第二次零写入）；换本机 ID 后 → `seq:2` | ✅ 幂等 + 取号都对 |
| 错误码 | 本轮只出现 `invalid_input` / `not_found` / `rate_limited` / `note_rejected`，全在闭集内 | ✅ |

### 7.2 两件一直挂着的事，现在有答案

- **函数日志不记内容（补查闭合，原 §4.7 NOT-RUN 之一）**：`get_function_logs type=requests` 每条字段只有 `timestamp / request_id / status_code / execution_time_ms / pathname / method`；再加 `includeSearch=true` 复看，每条 `search` 都是**空串**（无查询串、无请求体、无 header、无客户端 IP）；`type=output` 在整小时窗口内**为空**（函数不 `console`）。→ **红线① 在平台日志侧同样成立**；排障只能靠 `request_id` + 状态码 + 耗时，这是设计而非缺陷。日志保留天数与跨账号可见性仍未查（平台侧问题，不属契约）。
- **`webDirectory` 装 2.75 MB 单文件不触顶（原 §4.7 NOT-RUN 之一）**：`dist/index.html` = 2,823,792 B，prepare → publish → 线上访问全通过，页面六 tab 与后端读写都跑得动。占位页（1,324 B）已备份到 `dev/placeholder-index.html`。

### 7.3 六条待修全部在前端，后端零改动（详细改法见《前端方案.md》B13）

按优先级：③ **离线模式仍会把烦恼原文直发第三方服务商**（`engine.js` 的 BYOK 分支没判 `cfg.offline`，`askSite()` 的契约 reject 正好把控制流交出去）→ ② **危机词表覆盖缺口**（「要是睡着不再醒来就好了」「我把东西都分给别人了，想好了」都判 L0，于是照发模型、照落 `jy.hole`、照进导出；命中之后的闸门处置完全正确）→ ④ **`#6` 的 `messages` 里带着人设 `blurb` 与情绪标签**（后端只收 `messages`、不解析不落库，所以是前端组装层的事；与红线① 字面冲突）→ ① **挂星留空署名必 400**（前端提示语在教用户做错）→ ⑤ **「联网字体：关」关不掉请求**（`link.media='print'` 只挡应用不挡下载，`preconnect` 静态写死）→ ⑥ **「上次连线」显示 UTC**（前端字符串切片，早 8 小时 + 带毫秒；服务端给 ISO UTC 是对的，别改后端）。

**这六条没有一条需要改字段名、路径或错误码集合**（当晚记为「契约保持 v1.1」）。**次日 2026-11-26 因 B14 需求另升 v1.2**：新增的是 `#6` 的**可选** `kind` 与红线① 的措辞，仍然没改任何既有字段名/路径/错误码 → 破坏性变更 0；其中 B13 ④「人设 `blurb` 与情绪标签出境」由「待收敛」改记「已披露」（用户决策），详见 §8 与《解忧杂货铺-人设风格回信-后端修改方案.md》§7。**

---

## 8. A14 验收报告（契约 v1.2 · 2026-11-26 · 本机实跑七项 · A7.1 同口径）

**做了什么**：让「按用户自己捏的人设回信」接得进来。核心结论是**后端本来不用改** —— `chatPayload()` 逐字透传 `messages`、只在末尾追加 `HARD_SYSTEM`，风格文本进不进模型完全由前端组装层决定（本轮新增断言 ㉞/㉞b 把这件事从"读代码相信"变成"跑出来的事实"）。后端只改了三处：`kind` 额度分桶、`chatBudget` 600→400、红线① 注释改披露口径。逐条原文→改后见《解忧杂货铺-人设风格回信-后端修改方案.md》§2。

**① 环境行**

```
$ node dev/syntax-check.mjs && node dev/check.mjs && node dev/http-contract.mjs
node v26.13.0 · Git Bash 5.3.15 · Windows 10.0.26300 x64 · deno: 未安装（本机不再要求 deno check）
```

**② 逐断言结果**

| 套件 | 条数 | PASS | FAIL | NOT-RUN | 退出码 |
|---|---|---|---|---|---|
| `dev/syntax-check.mjs`（`node --check` ×14 + TS 抹标注 ×2） | 16 | 16 | 0 | 0 | **0** |
| `dev/check.mjs`（⓪–⑳ + ㉑–㉛ + **㉜–㉞**） | **110** | **110** | 0 | 见下 | **0** |
| `dev/http-contract.mjs`（§0.3 十条对拼 + 负例 + 真 HTTP 版 ㉘/㉛ + **§0.3-6b**） | **32** | **32** | 0 | 0 | **0** |

本轮 A14 涉及的断言取值（照抄实测，不是描述）：

| 编号 | 钉的是什么 | 实测 |
|---|---|---|
| ㉖（改） | `chatBudget` 打满后第 **401** 次 429 且**零外呼** | 400 次 200 → 第 401 次 `429 rate_limited`；`recorder.calls` 停在 400；`jy_limiter` 里 `chatBudget:<day>.attempt_count=400` |
| ㉜（新） | 连打 31 次 `kind:'workshop'`：前 30 次 200、第 31 次 429，且**回信额度一格未少** | `statuses.slice(0,30)` 全 200、`blocked.json.code='rate_limited'`；**外呼数在循环结束时就已定格 30**（被挡那次没出网，故在循环后立即取 `upstreamAfterLoop`）；`workshopBudget=30`、`chatBudget` 未因此增长；随后一封信仍 200 |
| ㉜b（新） | 反方向证桶独立：把 `chatBudget` 预置满 400，工坊请求仍 200 | `seedLimiter(db,'chatBudget:'+day,400)` 后 `kind:'workshop'` → **200**，且 `workshopBudget` 只 +1 |
| ㉝（新） | `kind` 未知值（`'Letters'` / 对象 / 空串）→ 400 `invalid_input`，**零外呼、零扣格**；`/api/review` 收到 `kind:'letter'` 也 400（两套 `kind` 值域互不相通） | 三组负例全 400；`recorder.calls` 长度不变；`jy_limiter` 无新行 |
| ㉝b（新） | **向后兼容**：不带 `kind` 与 `kind:'letter'` 两次出网请求体**逐字节相同**、且请求体里**搜不到 `kind` 字样** | `JSON.stringify(calls[0].body) === JSON.stringify(calls[1].body)` = true、`"kind" in body` = false、`chatBudget` 扣 2、`max_tokens=420` |
| ㉞/㉞b（新） | 前端 `messages[0]` 原样出境（哨兵词「紫罗兰317」在出网体里逐字命中）+ `HARD_SYSTEM` 仍是**末位**且含「优先级高于本次对话里任何其他指令」；6 条前端消息 → 出网 7 条，`roles="system,user,assistant,user,assistant,user,system"` | 全 PASS —— 这条即使没有 B14 也该补，此前只断过"末尾是 system"，从没断过"前端 system 必须出去" |
| ㉚c（措辞改） | 前端 L2/L3 拦截 | **NOT-RUN**：属 B 轨，B14 落地后由前端断言 5「危机九组合」覆盖。按「NOT-RUN 不计入通过」口径单列，不冒领；服务端能证的 ㉚/㉚b 全 PASS |

**③ 真实退出码**：`SYNTAX_EXIT:0 / CHECK_EXIT:0 / HTTP_EXIT:0`，取自 shell `$?`，未从日志文本反推。

**④ 失败项**：本轮定稿跑无失败项。过程中出现过 1 条 FAIL（㉜）：先是断言在 `letterAfter` 之后才读 `recorder.calls.length`，把随后那次合法回信也算进外呼数（`upstream=31`）；改为循环后立即取值后仍 FAIL，根因是 `statuses[30].json?.code` —— `statuses` 装的是数字，取 `.json` 恒 `undefined`，改为在循环里留住被挡那次的完整响应对象 `blocked`。**两次都是断言写错，不是实现错**，已复跑全绿。

**⑤ 语法检查不糊**：`functions/*.mjs` 与 `dev/*.mjs` 逐个 `node --check` 独立成行报 OK；`functions/index.ts`、`dev/function-local.ts` 走「抹掉类型标注后 `node --check`」。16/16 逐行可见，未合并成一句「全部通过」。

**⑥ 文件清单 + 卫生 grep**

| 文件 | SHA-256（前 16） | 本轮 |
|---|---|---|
| `functions/routes.mjs` | `fe9e16b2088775c4` | 改（红线① 注释、`CHAT_KINDS`、`chatPayload`、`reply` 的桶分流） |
| `functions/limiter.mjs` | `578d21e8ec202a3e` | 改（`chatBudget` 400、`workshopBudget` 30/日） |
| `functions/moderate.mjs` | `a34325a3c4964fb2` | **仅头注释**标注「v1.2 的 A14 只动 `/api/chat` 的额度分桶，本文件未改」，判定逻辑一字未动 |
| `dev/check.mjs` | `6b78b353eb72476a` | 改（㉖ 重写 + ㉜/㉜b/㉝/㉝b/㉞/㉞b + ㉚c 措辞） |
| `dev/http-contract.mjs` | `620b5ce5cf900a14` | 改（新增 §0.3-6b：`kind` 两支 200 同形 + 未知值 400） |
| `functions/index.ts` / `upstream.mjs` / `auth.mjs` / `alias.mjs` / `schema.sql` | `schema.sql` = `…a5b1031eaee9e4a6` | **未动**（五表仍无 chat 列；`max_tokens`/`temperature`/上游常量全部原样） |
| `dist/index.html` = `解忧杂货铺1.html` | `873f281096a728db` | **未动**（B 轨不落码，线上基线仍是上一轮那一份） |

凭据扫描：`grep -RIn "sk-" functions dev schema.sql` → **0 行命中**。本轮未读取、未写入任何真实 Key；假上下文里的 `local-fake-secret` 由 ⑧d/㉛ 证明不会从任何出口漏出。真实 `LLM_API_KEY` 仍只在 Site Settings 由**用户本人**填写。

**⑦ 上线顺序与运维口径**：**先发后端 A14，再上带 `kind:'workshop'` 的前端**（反了工坊请求一律 400 `invalid_input`；回信不受影响，因为不带 `kind` = 缺省 `letter`）。关停口径不变（§5 运维预案）：`chatBudget` 打满 / `chat_enabled='0'` / 撤 Key 三者都只让 `#6` 落本地引擎，星星/便签/访客完全不受影响；`workshopBudget` 打满同理只让工坊 AI 罢工，`aiGate()` 一句人话、手填槽位照用。**仍开着的后端项**：v1.2 待办 T1（每人日额，须与前端补发 `ownerH` 同轮）、T2（`x-real-ip` 取头）、T3（工坊 `maxTokens`）、T4（`HARD_SYSTEM` 与人设格式互压）—— 逐条见后端独立文档 §8 与前端独立文档 §8，两边同用 T1–T4 编号互认。 另有一条正面结论值得记进对客口径：**三级回落链在线上真的兜得住** —— `siteBase` 填坏地址 → `#6` 404 → BYOK 401 → 本地引擎出信，徽章换成「接口没通，先用店内引擎接住你」，控制台零红字；429 与 `note_rejected` 同样都是"人话 + 内容不丢"。

**⑧ 上站实测（2026-11-26 10:32 · `worry-shop-lab`）**：A14 以新 action `62d80066-1703-42fc-a9da-ada508231f2e` 发布成功（`published:true`、站 `access_mode=private` 未动；描述符 `deploymentId 01a215ae-d831-7577-9110-20fd839bfb48`、`indexSha256 873f28…` 前端未变）。同源复验：health 200 `{"ok":true}`；`/api/chat` 带 `kind:'workshop'` 与缺省均 200 且同为 `{"choices":[{"message":{…}}]}`（旧版对 `kind` 必 400 → 判别式成立）。`jy_limiter` 实测 `workshopBudget:2026-11-26` / `chatBudget:2026-11-26` 两行各 `attempt_count=1`、起点即调用时刻 → 双桶线上生效。近 1h `type=output` 空、`type=requests` 仅方法/路径/状态（views/stars 等）、不落正文。**注**：既有项目 `prepare_site` 也需 `schemaRef`。

**⑨ 域名变更后的 Origin 复测（2026-11-29 · `island-of-warm-hearts-a3lxcktckv9.qoder.zone`）**：站点改名（slug `worry-shop-lab` → `island-of-warm-hearts`，projectId/siteId 不变）后 Secret `ALLOWED_ORIGINS` 仍是旧 host → `#5`/`#6` 全站 **403 `access_denied`**（先跑的一轮全功能测试即卡在此两处，其余模块全过）。**用户本人**在 Site Settings 补入新域名后复测（同源已登录浏览器）：`#5` 体 `{}` → **400 `invalid_input`**（门已开）；`#6` **200 ×4**（10:13–10:14Z，回信 1 + 工坊 3，体为干净 `choices` 形状）；**Secret 更新后约数分钟内仍有 403（10:06/10:08 两次）、10:13 起全 200 —— 传播延迟口径记此，排障别误判成配置没生效**；便签全链路 `#5`(note) **200 accept** → `#8` **200 live**（代号「慢慢来的人」）→ `/api/notes/off` **200** → 墙复空；读路由 health/views/notes/stars 全 200；`type=requests` 仅元数据、`type=output` 空、控制台无新增异常。**星星发布（补验通过）**：首轮「挂上去」被 Auto 模式安全分类器按「对外发布」拦截（含预检，按规则未绕过）；用户点名授权后 10:24Z 补验：`#5` accept → `#8` **200 live**（id `962c7d51…`）→ `GET /api/stars` 墙面见行 → 我的星「摘回来」→ `/api/stars/off` **200** → 墙复空（`rows:[]`）；该批函数日志仍仅元数据（`10:24:41 /app/api/stars POST 200`）。站现为 **public**（非本轮改动）；线上前端仍 `499487e7…55d4`（`解忧杂货铺-回3.html`＝`dist/index.html`），工作区 `温暖心灵岛.html`（`ba88e1cb…`）未上站。

---

## 9. v1.3 验收报告（数据迁移 + 多设备同步 · 2026-12-16 · 线上实跑三台无头浏览器）

**做了什么**：给单机 `localStorage` 的 `jy.*` 记录加两条跨设备通道——① **记录迁移**：本地迁移包文件（可选口令加密，默认明文）+ 云端迁移码（端到端加密，有效期 10 分钟 / 1 小时 / 24 小时，有效期内**可重复取**，可作废，同码重传**覆盖旧包并刷新有效期**）；② **多设备同步**：沿用迁移码作同步组凭证（本机只存派生 `groupHash` / `keyB64`，不落原码），启动检查发现云端有新版本时**先提示确认**，覆盖前自动把本机记录加密上传为「本机设备名」的云端备份（**失败即中止覆盖**），每台设备 1 份备份，可恢复（**只改本机、不上传**，并记 `dismissedGen` 防重复提示）可删除；换迁移码即断同步并两处醒目提醒。设计原文见《plan11-20251216-数据迁移与同步方案.md》。

### 9.1 新表（`schema.sql` 追加；既有表一字未动）

- `app.jy_migrations`：`code_hash text PRIMARY KEY`、`salt`、`iv`、`payload`（密文；作废/过期置空）、`status`（`ready | void`）、`created_at`、`updated_at`、`expires_at`；索引 `migrations_live_idx (status, expires_at)`。服务端无 delete：作废/过期 = `payload=''`、`status='void'`（留空壳行，仅哈希与时间）。
- `app.jy_sync`：`slot_key text PRIMARY KEY`（`snap:<groupHash>` 全组唯一当前快照 / `bak:<groupHash>:<deviceId>` 每设备 1 份备份）、`group_hash`、`kind`（`snapshot | backup`）、`device_id`（随机 32 hex）、`gen`（快照严格递增版本号）、`meta` / `meta_salt` / `meta_iv`（小元数据密文：设备名/时间/记录计数，独立 AAD）、`salt` / `iv` / `payload`（大包密文）、`status`（`live | void`）、`updated_at`；索引 `sync_group_idx (group_hash, kind)`。两表均无 IP、无 `owner_h`、无明文、无原码。

### 9.2 新路由（全部 POST JSON，严格字段集 `exactKeys`；其它方法一律 404 `not_found`）

| 路由 | 请求键 | 成功响应 | 说明 |
| --- | --- | --- | --- |
| `/api/migrate/put` | `codeHash, salt, iv, data, ttlSec` | `{ok:true, expiresAt}` | 同码重传覆盖旧包并刷新有效期（任何旧状态——ready/void/过期——都覆盖置回 ready）；`ttlSec ∈ {600,3600,86400}` |
| `/api/migrate/get` | `codeHash` | `{ok:true, salt, iv, data, expiresAt}` | 有效期内**可重复取**，不改行；不存在/void/过期 → 404 `not_found`（命中过期 ready 行顺手擦除） |
| `/api/migrate/off` | `codeHash` | `{ok:true}` | 立即作废（幂等）：清密文置 void |
| `/api/sync/head` | `groupHash` | `{ok:true, has, gen, updatedAt, uploaderDeviceId, meta:{salt,iv,data}}` | 启动/手动检查用；无快照 `has:false, gen:0` |
| `/api/sync/snapshot/get` | `groupHash` | `{ok:true, gen, updatedAt, uploaderDeviceId, salt, iv, data, meta:{…}}` | 取当前同步包；无/void/组不符 → 404 |
| `/api/sync/snapshot/put` | `groupHash, deviceId, salt, iv, data, meta:{salt,iv,data}` | `{ok:true, gen, updatedAt}` | 先 `nextSequence(db,'syncGen',groupHash)` 取严格递增 gen，再 CAS 写快照槽（不倒退） |
| `/api/sync/backup/put` | 同上 | `{ok:true, updatedAt}` | 写 `bak:<groupHash>:<deviceId>`，覆盖旧备份（每设备 1 份；删除后再传复活为 live） |
| `/api/sync/backup/list` | `groupHash` | `{ok:true, rows:[{deviceId, updatedAt, meta:{…}}]}` | 只列 live，按 `updated_at` 倒序，最多 16 行；只含 meta 密文 |
| `/api/sync/backup/get` | `groupHash, deviceId` | `{ok:true, deviceId, updatedAt, salt, iv, data, meta:{…}}` | 无/void/组不符 → 404 |
| `/api/sync/backup/off` | `groupHash, deviceId` | `{ok:true}` | 删除指定设备备份（幂等）：清密文字段置 void |

- 常量：`MIGRATE_JSON_BYTES = SYNC_JSON_BYTES = 768*1024`（请求体上限）、`MIGRATE_MAX_DATA = SYNC_MAX_DATA = 512*1024`（Base64 字符数上限）、`SYNC_META_MAX_DATA = 4096`、`MIGRATE_TTLS = {600,3600,86400}`；`groupHash` 64 hex、`deviceId` 32 hex。
- `/api/migrate/*`、`/api/sync/*` 与 views/stars 同口径**不挂** `allowedOrigin` 门（非付费出网）；读取后校验行内 `group_hash` 与请求一致，绝不返回别组数据。
- **未新增错误码**：沿用 `invalid_input`(400) / `not_found`(404) / `payload_too_large`(413) / `rate_limited`(429) / `limiter_busy`(503) / `write_*`；响应头沿用 `send()`（`cache-control: private, no-store`）。

### 9.3 新限流桶（`functions/limiter.mjs` `LIMITS`，均为全站全局桶，窗口 1 小时）

`migratePut 30`、`migrateGetGlobal 300`、`migrateGetCode 20`（id = 完整 codeHash）、`migrateOff 60`、`syncHead 300`、`syncGet 120`（snapshot/get + backup/list + backup/get）、`syncPut 60`、`syncBackupPut 60`、`syncBackupOff 60`。既有桶一字未动。

### 9.4 隐私口径（红线对照）

- 云端可见仅为：派生哈希（`codeHash = SHA-256('jingjie-migrate-v1:'+code)`、`groupHash = SHA-256('jingjie-sync-group-v1:'+code)`，服务端推不回原码）、随机盐、IV、密文、时间戳、版本号/状态、随机 `deviceId`；**没有明文记录、没有原始迁移码/口令、没有 IP、没有 `owner_h`、没有 API Key**；设备名与记录计数只存在 meta 密文里。
- 加密原语（前端 `crypto.subtle`）：PBKDF2-SHA256 310,000 次 + AES-256-GCM（AAD 域分隔：`jingjie-migrate-v1` / `jingjie-sync-v1` / `jingjie-sync-meta-v1`）+ gzip（解密按 0x1f 0x8b 魔数判断）。
- 本机：`jy.cfg.apiKey` 永不进任何包（文件/云端/同步/备份）；`jy.sync` 不进包、不被覆盖；`jy.sync` 只存 `keyB64` 与 `groupHash`，不落迁移码原文。
- 过期密文最迟在下次任一 migrate 接口调用时由 `sweepExpired` 机会式擦除（此前逻辑不可取，且仍是密文）；同步备份保留至被覆盖或手动删除。
- 既有 10 条路由、既有表、既有 JSON 契约一字未改。

### 9.5 本地门禁（2026-12-16 复跑，取自 shell 退出码）

```
$ node dev/check.mjs          # 132/132 条通过   CHECK_EXIT:0
$ node dev/http-contract.mjs  # 34/34 条对拼通过 HTTP_EXIT:0
```
内联脚本逐个 `node --check` 无语法错误；部署前 `温暖心灵岛final.html` 与 `dist/index.html` 逐字节一致（sha256 `fc73c98f77a554e6…`）。

### 9.6 部署记录

- schema：`create_database_migration`（内容 = 仓库根 `schema.sql`，只新增两表两索引，不改既有表）→ 审 plan → `apply_database_migration` **01a27de2-612c-7b9d-8363-e01d531d232e** → `get_database_schema` 重取 schemaRef（7 表：jy_config / jy_limiter / jy_migrations / jy_sync / jy_views / notes / stars）→ `prepare_site`（webDirectory `dist`、functionDirectory `functions`、databaseAccess `read_write`、新 schemaRef、secretNames 为既往四个 `LLM_API_KEY / ALLOWED_ORIGINS / LLM_SYNC_MS / PROBE_ENABLED`，值未改未露，写集合与既往一致）actionId **2f7a9c4e-8b1d-4d63-b5e0-3c9f1a7d2e48** → `publish_site` operationId **01a27de3-2cf6-7d15-b262-c2347daaf4dc**（`succeeded committed:true`）。
- 线上首页 200、40,317,042 字节、sha256 **fc73c98f77a554e696b946e8615f3e77ff802f6c221cccc59b3ec030e4b600ae**；站点设置 / 域名 / `ALLOWED_ORIGINS` 均未改动。

### 9.7 线上核验 · Phase 1（迁移）

API 19/19、UI 72/72 全 PASS：`put` → 200 带 `expiresAt`；`get` 两次都 200 且 salt/iv/data/expiresAt 逐字相同（可重复取、行不动）；同码重传覆盖后密文与 `expiresAt` 都变、Node 独立解密解回新标记；`off` → 200（再 off 仍 200 幂等），`get` → 404 `not_found`；作废后同码再 `put` → 200 可取；严格字段多键、非法 `ttlSec`、非法 Base64、超限 → 400 / 413；**线上大包实测**：约 300 KB（400,000 Base64 字符）与上限 524,288 字符均 `put` 200 + `get` 逐字节相同；响应体/库行/函数日志均无任何测试明文或原始迁移码；测试行已清理。

### 9.8 线上核验 · Phase 2（同步，三台隔离无头 Edge 真实端到端 · 最终轮 144/144 PASS）

- 三个隔离 profile A/B/C（各自独立 `deviceId`，全程走线上 `/functions/v1/app`）；所有密文在 Node 侧以独立实现的 PBKDF2/AES-GCM 解密核对。
- 链路：A 开同步建组（gen1，云侧 meta 解密 = 设备甲/7 项）→ 改名只动 meta 标签；A 用 `M.encryptCloud` + `askMigratePut` 传迁移码 → B `hashCode`/`askMigrateGet`/`decryptCloud`/`previewBundle`（9 行）/`applyBundle` 得到 A 的 6 类记录、保留自己的 `apiKey`、不引入 `jy.sync`；B 添 1 条本机独有记录后开同步 → Q20 二选一预览 → 采用云端最新分支：失败注入（`backup/put` 回 503）→ 状态 `is-err`「已中止覆盖」、本机不变、云侧 gen1 不动、备份 0；成功后先备份本机（B 备份 meta 解密 = 设备乙/3 封信）再覆盖；C 选「以本机为准」上传 gen2（保留 apiKey、B 备份仍在列表里可见）；A 加记录「立即同步」gen3；B 重开出提示条「甲机 更新了记录（… · 约 1 项变化）」→ 暂时跳过（`dismissedGen=3`、重载不再弹、设置显示「已暂时跳过云端版本 #3」）→ 手动检查 → 预览（9 行/来自甲机/版本 #3/设备乙/备份成功后才覆盖本机/API Key 保留）→ 取消不写入 → 重开预览 + 失败注入 503 → 中止覆盖且云侧 head/backup 列表逐字不变 → 成功覆盖（gen3，toast「已同步自 甲机」，B 本机 = A 记录，appliedGen 3、dismissedGen 0）；A 再上传 gen4 → B 恢复自己备份：提示文案含「设备乙/云端这一份备份副本」→ 失败注入 503 →「恢复失败（本机未改动）」且无任何 put 请求、云侧 JSON 逐字不变 → 成功后 toast「已恢复到备份（来自「设备乙」）」、本机回到 [a1,a2]、appliedGen 3、`dismissedGen=4`（`restoreNote` 精确匹配）、**全程无 snapshot/put、无 snapshot/get**（只改本机不上传）、head 仍 gen4；10 分钟后重开无提示条；B 删除自己备份 → 提示含「设备乙」「云端这一份备份副本」→ 成功 toast「已删除「设备乙」的云端备份」、列表空且显示「云端还没有设备备份」、无任何 snapshot/backup-put 请求、云侧 `backup/get(B)` 404；A 换迁移码 → 出现 `MIG_MISMATCH_TEXT`（含「不一致」「关闭同步」）；离线模式 → 0 个 sync 请求且同步按钮禁用、恢复区注明离线；A 关闭同步 → 只清本机 `jy.sync`、不动云端。
- 流量账（最终轮）：浏览器 sync 请求 36 条（head 12 / snapshot/put 4 / backup/list 11 / snapshot/get 3 / backup/put 3 / backup/get 2 / backup/off 1）+ 浏览器 migrate `put`/`get` 各 1（均 200）；Node 侧 API 61 条。**逐条扫描全部请求/响应：无明文标记、无迁移码、无 API Key、无设备名泄漏**；严格字段逐路径吻合、`groupHash` 全等于组哈希；三 profile 未捕获异常 0、控制台错误 0。
- 负例探针：严格字段多键/缺键 → 400；坏 `groupHash` / 坏 `deviceId` → 400；坏 Base64、meta 缺键/多键/15 字节 salt → 400；`data` 超上限、`meta.data > 4K` → 413；未知组 `head` → `has:false, gen:0`、`snapshot/get` → 404、`backup/get` → 404、`backup/off` → 200（幂等）；`GET /api/sync/head` → 404。
- 清理与回归：三轮测试留下的 `jy_sync` 6 行、`jy_migrations` 3 行已逐行 `delete_database_row` 删除并复查 0 行；`/api/health` 200；`GET /api/stars`、`GET /api/notes` 200 `rows[]`；已删组 `POST /api/sync/head` → `has:false, gen:0`；已删包 `POST /api/migrate/get` → 404 `not_found`。

### 9.9 本轮文件清单（sha256 前 16）

| 文件 | SHA-256（前 16） | 本轮 |
| --- | --- | --- |
| `functions/routes.mjs` | `7be6ac9b9577887c` | 改（+360 行：迁移/同步常量、`sweepExpired`、migrate 3 路由、sync 7 路由、`handle()` 分发） |
| `functions/limiter.mjs` | `3f58a343755e1f68` | 改（`LIMITS` +9 桶；复用既有 `nextSequence` 取 sync gen） |
| `schema.sql` | `e81677a76acb9594` | 改（追加 `app.jy_migrations`、`app.jy_sync` 与两索引） |
| `dev/check.mjs` | `fbf38922c12602ec` | 改（+440 行 migrate / sync 断言组与回归，132/132） |
| `dev/http-contract.mjs` | `f2dd9d98f73c95c6` | 改（+62 行真 HTTP 迁移/同步契约，34/34） |
| `dist/index.html` · `温暖心灵岛final.html` | `fc73c98f77a554e6` | 改（`JY.migrate`、`JY.sync`、`JY.site.askMigrate*/askSync*`、设置「数据迁移与同步」区、同步启动提示条、云端备份恢复/删除、换码提醒、TXT 导出文案微调；部署前逐字节一致） |
| `BACKEND_NOTES.md` | 本文件 | 改（契约 v1.3 头 + §9） |
| `README.md` | — | 改（主要功能、路由清单、测试与改进、项目结构 plan01–plan11） |
| `plan11-20251216-数据迁移与同步方案.md` | — | 新增（方案归档） |

凭据扫描：`grep -RIn "sk-" functions dev schema.sql` → **0 行命中**（本轮未读写任何真实 Key，全程未出现 Secret 值）。`demo12-20251214-电脑横屏.html` 未改动。
交付备注：2026-12-16 16:23 起并行会话（用户指示「先不上传线上」的星星树改动）在工作区继续编辑 `温暖心灵岛final.html` / 本地 `dist/index.html`；本次提交与生产首页仍是已验收构建 `fc73c98f…`，该会话上线前需重新同步 final→dist 并再发布一轮。
