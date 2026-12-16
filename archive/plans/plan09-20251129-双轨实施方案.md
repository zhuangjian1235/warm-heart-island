# 双轨实施方案：星星树 + 内置后端大模型（A 轨本机实施 / B 轨只出文档）

> 本文件是计划文件 `C:\Users\lizih\.qoder-cn\plans\solemn-reef-lamprey.md` 的**工作区镜像**（同步于 **2026-11-29**，契约 **v1.2**：含 A10/A11/A12 + A9.7 验收结论 + A11.7 运维预案 + A13/A13.1/A13.2/A13.3 Stage C 实况（真前端已上站、十条路由线上取实字、四项 NOT-RUN 结清、六条前端待修回写）+ **A14 人设风格回信落地结论**（`/api/chat` 可选 `kind`、`chatBudget` 400 + `workshopBudget` 30、㉜–㉞ 六条新断言、110/110 + 32/32 + 16/16 全绿；**额度默认值与限流键表已按 v1.2 同步**）。**A10.3 的 `slice` 形态号位由 v1.2 改记 v1.3。** 两份有出入时以计划文件为准；改契约请改计划文件后再回写本镜像。索引级总览见 [星星树方案.md](file:///D:/解忧杂货铺/星星树方案.md)。

## Context

`解忧杂货铺-回2.html`（6,023 行 / 2,751,697 字节）现有 5 个 tab，前提是**零网络依赖**：本地引擎为主、BYOK 默认关（`CFG_DEFAULT` 里 `llmOn: false`）、数据只在 `localStorage` 的 `jy.*`，并对用户承诺「所有烦恼只留在你自己的浏览器里」（`<meta name="description">`）、「回信由店内引擎生成，只在你这台设备上」（`<p class="tip">回信由店内引擎生成…`）。

要加两件互相牵制的事：**星星树**（第 6 个内容功能：被治愈后自愿留一句话，卷成纸条装进星星瓶挂上树，其他用户可见）和**后端默认内置大模型**（人设工坊 + 角色树洞开箱可用，同时保留用户自填 API）。

**本轮口径（用户已定，取代上一版）：**

- **B 轨（前端）不在本机实施。** 本机唯一产出是一份**自包含的《解忧杂货铺-前端方案.md》**，交给对方机器上的 Qoder，在**它自己的多文件源码工程**上按方案开发：新增 `star.css` / `site.js` / `star.js`，修改 `index.html` / `data.js` / `engine.js` / `app.js`，`shop.js` 不动；单文件 HTML 只是装配产物，不是开发入口（见 B0/B1/B10）。
- **定位一律用文本特征，不用行号。** 行号是本机这版装配产物的坐标，对方的源码里没有；文档里每条改动都给「在哪个函数 / 哪个元素 / 哪句原文处改」。
- **A 轨（后端）在本机实施。** 由已建的本机 agent app 会话（项目「解忧杂货铺」，workspace `f535e8b4-a502-461b-934d-238ad2b4e124`，根目录 `D:\解忧杂货铺`）写码；**本会话负责把 §0.2/§0.3 推给它，并复跑验收**。现状：`schema.sql` 已落盘（972 B，与 §A4 逐字一致），`functions/`、`dev/`、`BACKEND_NOTES.md` 在写。
- **Stage C（合并上站）** 仍只留清单，待用户确认后由本机执行。

两轨共用同一份 §0 / §0.1 / §0.2 / §0.3，两份文档各完整重复一份（对方会话读不到本对话历史）。

## §0 前后端唯一握手契约

同域函数基址：`/functions/v1/app`。前端只认这 10 条路由与下列错误码；任何一侧改动都要同步另一侧文档。**契约版本 v1.2**（v1.0 = 星星树 + 内置模型；v1.1 = 加「分享烦恼」便签墙 + 当日访客计数，并给 `/api/review` 加可选 `kind`；**v1.2 = 2026-11-26 的 A14：给 `/api/chat` 加可选 `kind ∈ 'letter'|'workshop'`（只决定扣哪只日额度桶）+ 红线① 措辞改「披露」**。**未改任何既有字段名、未删路由、未动错误码集合 → 破坏性变更为 0**，v1.0 / v1.1 的浏览器仍然能用）。

> **v1.3 待升（见 A10/A11，原记「v1.2」，2026-11-26 让位给 A14）**：① `/api/chat` 请求体加**可选** `slice`（1–4）与 `ownerH`、响应加 `has_more`；② 新增错误语义只用**已有码**（预算耗尽走 `rate_limited`、总开关关闭走 `service_not_configured`），**不加新错误码**；③ 三条都是**可选字段 + 新增返回键**，旧浏览器原样能用 → 破坏性变更仍为 0。是否真的启用 `slice` 由 A10 的实测结论决定 —— **2026-11-25 已测、判定式成立 → 不启用**，本节留作「哪天要出长信」的设计存档。
> **v1.2 已生效（A14，2026-11-26）**：`/api/chat` 加可选 `kind` + 红线① 改披露口径，见文末 A14 节。

| path | 方法 | 入参 | 成功出参 |
|---|---|---|---|
| `/api/health` | GET | — | `{ok:true}` |
| `/api/stars` | GET | — | `{ok:true,rows:[{id,body,sign,pos,created_at}],serverNow}` |
| `/api/stars` | POST | `{body,sign,ownerH,cid}` + 头 `Idempotency-Key: cid` | `{ok:true,id,status:'live'}`（同 `cid` 重放返回同一 `id`，不新建；已摘回的星重放回 `status:'off'`，实测） |
| `/api/stars/off` | POST | `{ownerH,id}` | `{ok:true}`；非本人或不存在一律 `{ok:false,code:'not_found'}`（404） |
| `/api/review` | POST | `{body}` 或 `{body,kind}`（`kind` ∈ `star`\|`note`，缺省 `star`；其余字段仍 400） | `{ok:true,code:'accept'}` 或 `{ok:false,code:'note_rejected',hint:'…',rewrite:'…'}` —— **两种都是 HTTP 200**（实测，见 §0.2 的 `business` 通道） |
| `/api/chat` | POST | `{messages:[{role,content}]}` + **v1.2 可选 `kind`**（`'letter'`\|`'workshop'`，缺省 `letter`，未知值 400） | OpenAI 兼容 `{choices:[{message:{content}}]}`（返回形状与 `kind` 无关） |
| **`/api/notes`** | GET | — | `{ok:true,rows:[{id,body,alias,created_at}],serverNow}`（匿名，最新 60 条，**无分页参数**） |
| **`/api/notes`** | POST | `{body,ownerH,cid}` + 头 `Idempotency-Key: cid`（**无 `sign`** —— 署名由服务端发） | `{ok:true,id,status:'live',alias:'…'}`（同 `cid` 重放同 `id` 同 `alias`；已摘回的回 `status:'off'`） |
| **`/api/notes/off`** | POST | `{ownerH,id}` | `{ok:true}`；非本人或不存在一律 404 `not_found`（与摘星同形，防探测归属） |
| **`/api/views`** | POST | `{ownerH}` | `{ok:true,day:'2026-11-24',seq:217}`（同一 `ownerH` 同一自然日**只占一个序号**，重复调用回原 `seq`、不递增） |

错误码（前端 `messages` 映射表逐码给人话中文，见 §0.2；**绝不渲染服务端原文**）：
`invalid_input`(400) `payload_too_large`(413) `not_found`(404) `login_required`(401) `access_denied`(403) `rate_limited`(429) `note_rejected`(422) `idempotency_conflict`(409) `write_result_unknown` `service_not_configured`(503) `upstream_unavailable`(503) `database_not_configured`(503) `limiter_busy`(503) `network_error`。

字段约束（双向）：星星 `body` ≤ 40 字符、`sign` ≤ 24；便签 `body` ≤ **300** 字符、**无 `sign`**、允许 `\n` 分段（星星 `body` 仍禁换行）；`cid` = UUID v4；`ownerH` = 64 位十六进制（前端 `crypto.subtle` SHA-256(本机ID)；拿不到就整块降级为本机不发布）；`alias` **只由服务端生成**（前端不发送、不本地生成）；`pos` ∈ 0–17（树枝槽位，服务端取模分配；前端只当视觉相位用）；`day` = 服务端按 `Asia/Shanghai` 算出的 `YYYY-MM-DD`，前端只读不回传。字符数一律按 Unicode 码点计（与后端 `chars()` 同口径，别让前端用 `length` 数出 2 倍）。

**三条硬红线（① 按 v1.2/A14 改口径，两轨都必须遵守）**：① **v1.2 起**：人设描述与口吻样本、中文心情词**会**随这一次 `/api/chat` 外呼出境（服务端逐字透传、不解析、现用现丢、不落库、不写日志、不进任何表）；**回信正文、情绪标签原值、本机 ID 原值仍任何路径都不入表**；烦恼原文只在用户主动点分享时进 `app.notes`。v1.1 那句「默认永不出现在任何请求」现在只对 `#3/#5/#8/#9/#10` 那几条成立，**不再描述回信通道**。旧口径：烦恼原文、回信、人设、情绪、会话时间戳**默认永不出现在任何请求或表中**；唯一的例外是用户在**逐字确认屏之后主动点「分享」**的那条烦恼 —— 它作为公开便签进 `app.notes`，可被作者摘回、经服务端审核、不带任何署名输入。不点分享，就仍然一个字都不出本机；回信正文、人设、情绪与本机 ID 原值在任何路径下都不入表。② `/api/chat` 的上游地址与模型**由服务端常量钉死**，绝不接受浏览器传 `baseUrl`/`apiKey`。③ 用户 BYOK 始终由浏览器直连服务商，Key 只留在本地，不经过站点、不进导出。

## §0.1 接口地址解析（写实：两轨各一段代码，不必再猜）

`/functions/v1/app` 只在「页面就部署在站点自己的域上」时成立，所以基址不能写死。三级解析、命中即止，前端全部收在 `siteBase()` 一个函数里 —— 猜错前缀只改这一处。

1. **用户覆盖 `cfg.siteBase`**（设置面板新增「站点接口」输入框，存 `jy.cfg`，**不进导出**）：留空 = 走第 2/3 级。给联调和"页面搬家"留一条不改代码的路。
2. **同域默认**：页面在 http/https 下打开（含部署后、含同域托管 mock）→ `/functions/v1/app`。浏览器**始终用逻辑名**，Gateway 自己换成物理名 `app-d<hex>`。
3. **`file://` 双击打开**：返回空串 → 星星板自动进「只读：本机缓存 + 店里的存星」，发布按钮禁用并写明原因，**不假装能同步**。

**前端实现（照抄可用；`cfg` 必须经 `JY.app.cfg()` 取 —— `JY.app = {` 导出里的 `cfg` 是函数不是对象）**

```js
/* §0.1 三级解析：cfg.siteBase 覆盖 → 同域默认 → '' 表示此刻没有接口地址 */
function siteBase() {
  var F = /\/functions\/v1\/[a-z0-9-]+$/i;
  var raw = String((JY.app.cfg() || {}).siteBase || '').trim().replace(/\/+$/, '');
  if (raw) {
    if (/^https?:\/\//i.test(raw)) return F.test(raw) ? raw : raw + '/functions/v1/app'; /* 绝对地址；只填到域名则补前缀 */
    if (raw.charAt(0) === '/') return F.test(raw) ? raw : '/functions/v1/app';           /* 同域相对 */
    return 'https://' + raw + '/functions/v1/app';                                       /* 只填了域名 */
  }
  var p = location.protocol;
  return (p === 'http:' || p === 'https:') ? '/functions/v1/app' : '';
}
/* 能不能用站点通道：地址 + 没开离线 + crypto.subtle 在（拿不到摘要就整块不发布） */
function canSite() {
  var c = JY.app.cfg() || {};
  return !!siteBase() && c.offline !== true && typeof window.fetch === 'function'
    && !!(window.crypto && window.crypto.subtle);
}
```

**四种打开方式的确定结果（两轨都按这张表验收）**

| 打开方式 | `siteBase()` | 回信通道 | 星星板 |
|---|---|---|---|
| 部署后的站点域名 | `/functions/v1/app` | 内置模型（站点函数） | 可读可发布 |
| 同域托管 + mock | `/functions/v1/app` → mock | mock | 可发布（假数据，页面标「本地模拟」） |
| `file://` 双击 | `''` | 有 BYOK 走 BYOK，否则本地 | **只读**：`board` 缓存 + 店里的存星；发布按钮 disabled + 原因 |
| 手填 `cfg.siteBase` | 按填的 | 按填的 | 由实际 CORS/探活结果决定，失败如实报，不静默 |

探活：进星星 tab 或点「测一下」时打一次 `GET <base>/api/health`（超时 4s），结果只记账，不做开机 ping、不轮询。`cfg.offline` 打开时**连 health 都不发**。

**后端配合项**：路由匹配必须同时容忍同域相对（Gateway 换成物理函数名）与绝对 Origin 两种到达形态（A3 的正则已覆盖）；`BACKEND_NOTES.md` 按 §0.3 末表回填四个字段，供 Stage C 填进前端默认值。

## §0.2 前端调用层（写实：移植参考实现，逐段可粘）

调用层照参考实现 `sites-building/assets/database-react/api.ts` 移植成保守写法（无箭头函数、无可选链），全部住在新增的 `star.js` 块里（`JY.askSite` 也放这儿对外挂），**不往 app.js / engine.js 塞新函数体**。

```js
function ApiError(message, code, status) { this.name = 'ApiError'; this.message = message; this.code = code; this.status = status || 0; }

/* api.ts:11-45 的保守版；messages 逐码给人话，服务端原文一律不渲染 */
function requestJson(url, init) {
  init = init || {};
  var msgs = init.messages || API_MSG, headers = new Headers(init.headers || {});
  headers.set('Accept', 'application/json');
  if (init.body != null && !headers.get('Content-Type')) headers.set('Content-Type', 'application/json');
  var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, init.timeout || 12000) : 0;
  return fetch(url, { method: init.method || 'GET', headers: headers, body: init.body,
    credentials: 'same-origin', signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
    clearTimeout(timer);
    if (r.status === 401 || r.status === 403) {
      var k = r.status === 401 ? 'login_required' : 'access_denied';
      throw new ApiError(msgs[k], k, r.status);
    }
    var ct = r.headers.get('content-type') || '';
    if (r.redirected || ct.indexOf('application/json') < 0) throw new ApiError(msgs.invalid_response, 'invalid_response', r.status);
    return r.json().then(function (d) {
      var body = d && typeof d === 'object' ? d : null;
      var code = null;
      if (body && typeof body.error === 'string') code = body.error;                    /* Gateway 错误带 error */
      else if (!r.ok || (body && body.ok === false)) {                                  /* 成功体里的 code 是业务字段，不当错误 */
        code = (body && typeof body.code === 'string') ? body.code : 'request_failed';
      }
      var settle = init.business || [];            /* 「结论即产品」的码：原样交出、不抛 */
      if (body && code && settle.indexOf(code) >= 0) return d;   /* 故意不看 r.ok：#5 退回实测 200，而 #3/#8 的退回是 422 也带 hint/rewrite —— 抛出即丢字段 */
      if (!r.ok || (body && body.ok === false) || code) {
        var key = code || 'request_failed';
        throw new ApiError(msgs[key] || API_MSG.request_failed, key, r.status);
      }
      return d;
    });
  }, function () {
    clearTimeout(timer);                                   /* 断网、超时、被 abort：结果未知 */
    throw new ApiError(msgs.network_error, 'network_error');
  });
}

/* api.ts:48-54：写入结果未知时绝不自动重放，只允许同一个 cid 手动补投 */
function isWriteOutcomeUnknown(e) {
  if (!(e instanceof ApiError) || e.status === 401 || e.status === 403) return false;
  if (e.code === 'write_rejected') return false;
  return ['network_error', 'invalid_response', 'write_result_unknown'].indexOf(e.code) >= 0
    || (e.status >= 500 && e.status < 600);
}
```

**`API_MSG` 全表（前端唯一可见文案来源，逐码人话；`messages` 可按路由覆盖，如挂星/摘星各自的 `not_found`）**

| code | 人话中文 |
|---|---|
| `invalid_input`(400) | 这句话超了字数，或者带了不该带的东西，我先没收。 |
| `payload_too_large`(413) | 这条消息太大，发不出去。 |
| `not_found`(404) | 树上找不到这颗星了 —— 可能已经被你自己摘走了。 |
| `login_required`(401) | 这一步需要登录站点账号（看星星、挂星星都不需要）。 |
| `access_denied`(403) | 这个操作这里不让做。 |
| `rate_limited`(429) | 今天你已经给树上挂了 3 颗星，明天的树枝还留着位置。 |
| `note_rejected`(422) | 这句话先不收进树上。 |
| `idempotency_conflict`(409) | 这个编号之前挂过别的话，我不重复动它。 |
| `write_result_unknown` | 挂星的结果我没收到确认 —— 先别重复挂，下次我用同一个编号去核对。 |
| `service_not_configured`(503) | 店里的模型还没配好，我先用本地引擎回你。 |
| `upstream_unavailable`(503) | 店里的模型这会儿接不通，我先用本地引擎回你。 |
| `database_not_configured`(503) | 星星板暂时没开，先只看店里的存星。 |
| `limiter_busy`(503) | 树下来的人太多，我没能挤进去，稍后再试。 |
| `network_error` | 连不上店里。这句话我先记在本机，恢复后用同一个编号补投，不会重复挂。 |
| `request_failed` / `invalid_response`（兜底） | 这件事没成，我先不动你的东西。 |

**`ownerH` 与 `cid`**

```js
function cid4() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : uuidV4Fallback(); }
function sha256Hex(s) {
  if (!(window.crypto && crypto.subtle && window.TextEncoder)) return Promise.resolve(''); /* '' → 不发布 */
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (b) {
    return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  });
}
```

**`JY.askSite`（内置模型通道，OpenAI 兼容形状，`llmEndpoint()` / `remoteJSON()` 一律不动）**：system 文本必须复用引擎块同一份 `systemPrompt(persona)`，靠 §B8 ① 把它导出，**绝不复制粘贴提示词**（两处会漂）。

```js
JY.askSite = function (text, persona, moodId) {
  var base = siteBase();
  if (!base || JY.app.cfg().offline === true) return Promise.reject(new ApiError('', 'no-site'));
  var user = '来访者的烦恼：\n' + text + (moodId ? '\n（当下情绪标签：' + moodId + '）' : '');
  return requestJson(base + '/api/chat', { method: 'POST', timeout: (JY.app.cfg().chatTimeout || 20000), messages: SITE_CHAT_MSG,
    body: JSON.stringify({ messages: [ { role: 'system', content: JY.engine.systemPrompt(persona) }, { role: 'user', content: user } ] })
  }).then(function (j) {
    var c = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    if (!c) throw new ApiError(SITE_CHAT_MSG.upstream_unavailable, 'upstream_unavailable');
    return { lines: String(c).split('\n').map(function (s) { return s.trim(); }).filter(Boolean),
             crisis: false, personaId: persona.id, remote: true, engine: 'site' };
  });
};
```

**`SITE_CHAT_MSG`（`/api/chat` 专用覆盖）** —— 回信不是写入，失败**不产生 pending**，直接降级：

```js
var SITE_CHAT_MSG = {
  upstream_unavailable: '店里的模型这会儿接不通，我先用本地引擎回你。',
  rate_limited: '今天店里的信有点多，我先用本地引擎回你，待会儿再试内置模型。',
  service_not_configured: '店里的模型还没配好，我先用本地引擎回你。',
  invalid_response: '店里的回信形状不对，我先用本地引擎回你。',
  network_error: '连不上店里，我先用本地引擎回你。'
};
```
`JY.askSite` 任何失败都 reject，由 §B8 ② 的 `.catch` 依次落 BYOK → 本地；`res.fallback` 只在「本地接住」时置真，徽章按 §B8 ③ 出字。`timeout` 取自 `cfg.chatTimeout`（默认 20s）—— **A10.2 要求它小于 `SYNC_LIMIT_SECONDS − 2s`**，Stage C 实测后只改这个值。若 A10.1 的判定式不过，`askSite` 内部换成 A10.3 的 `step(n)` 续写循环：**对外形状不变**，`engine.js` 与 `app.js` 一行都不用动。

**v1.1 通道层增量（全部住 `site.js`，仍然不碰 DOM）** —— 五个新方法与 `business` 选项，`star.js` / `note.js` 只是调用方：

```js
/* #5 预审：退回也是 200，hint/rewrite 必须当返回值取到手，不能 catch 抛出的 ApiError */
function askReview(text, kind) {
  var base = siteBase(); if (!base) return Promise.reject(new ApiError('', 'no-site'));
  var payload = kind ? { body: text, kind: kind } : { body: text };   /* star 审核可不带 kind（后端缺省 star） */
  return requestJson(base + '/api/review', { method: 'POST', timeout: 12000,
    business: ['note_rejected'], body: JSON.stringify(payload) })
    .then(function (d) { return d && d.code === 'note_rejected'
        ? { accept: false, hint: d.hint || '', rewrite: d.rewrite || '' } : { accept: true }; })
    .catch(function (e) { if (e instanceof ApiError && isWriteOutcomeUnknown(e)) return { accept: true, unavailable: true }; throw e; });
}
/* 便签墙三兄弟：形状与星星完全对称，唯一区别是没有 sign（署名由服务端发 alias，响应里回） */
function askNoteList() { return requestJson(siteBase() + '/api/notes'); }
function askNotePublish(item) { /* item = {body,ownerH,cid}；Idempotency-Key 与 cid 同值 */
  return requestJson(siteBase() + '/api/notes', { method: 'POST', timeout: 12000,
    business: ['note_rejected'],            /* 发布时的退回是 422，仍带 hint/rewrite（后端 §3 第 1 条），不列进来就拿不到改写建议 */
    headers: { 'Idempotency-Key': item.cid }, body: JSON.stringify(item) }); }
function askNoteOff(ownerH, id) { return requestJson(siteBase() + '/api/notes/off', { method: 'POST', timeout: 12000,
  body: JSON.stringify({ ownerH: ownerH, id: id }) }); }
/* 当日访客序号：只有 ownerH 一个字段；超时给 4s（它出现在首屏，不能拖住渲染） */
function askViews(ownerH) { return requestJson(siteBase() + '/api/views', { method: 'POST', timeout: 4000,
  body: JSON.stringify({ ownerH: ownerH }) }); }
```

四条实现口径，写在这里免得两轨各猜：① `requestJson` 的 `init.business` 是**码白名单** —— `code` 命中时原样返回响应体、不抛，**与状态码无关**（#5 退回实测 200，#3/#8 退回是 422 也带 `hint`/`rewrite`；抛出即丢这两个字段，所以挂星与分享也要 `business:['note_rejected']`。`headers` 参数已在 `requestJson` 的 `new Headers(init.headers)` 里支持，`Idempotency-Key` 就走它）；② 便签与访客都**不产生新的错误码**，`API_MSG` 只需加便签语境的 `rate_limited`（「今天你已经分享过一次烦恼了，明天再来坐坐。」）与 `views` 失败静默；③ `askViews` 失败**不降级、不重试、不报错**，直接把首屏那一行藏掉；④ **同一 `cid` 的重放不再消耗限流额度、也不再二次调用模型**（后端 §3 第 6 条偏离，本会话已接受，见 A9.7）：`#3`/`#8` 先按 `(owner_h, cid)` 回读，命中就直接回原行 —— 所以**补投绝不会出现「额度已满、拿不回自己那条」的 429**，前端不要给重放路径写 429 特殊分支；首发每次都过审核（服务端不假设前端拦过），这条没变。

## §0.3 逐请求字面样例（前端按此发送，后端 `dev/check.mjs` 按此断言）

`<base>` = `/functions/v1/app`（同域）或 `https://<站点域名>/functions/v1/app`。所有请求 `Content-Type: application/json`，`credentials: 'same-origin'`，**不带任何 Authorization**（BYOK 的头只出现在浏览器直连服务商那一跳）。

| # | 前端发出的字面 | 200 字面 | 前端处理 |
|---|---|---|---|
| 1 | `GET <base>/api/health` | `{"ok":true}` | 记账 `siteOk=1`，解锁发布按钮 |
| 2 | `GET <base>/api/stars` | `{"ok":true,"rows":[{"id":"<uuid>","body":"…","sign":"…","pos":7,"created_at":"2026-11-24T14:03:11Z"}],"serverNow":"…"}` | 覆盖 `board`，写 `boardAt=serverNow`；出现 `owner_h` 即视为契约违例、丢弃整批 |
| 3 | `POST <base>/api/stars` 头 `Idempotency-Key: <cid>`<br>`{"body":"…","sign":"…","ownerH":"<64hex>","cid":"<uuid>"}`（只这四字段，多一个键实测 400） | `{"ok":true,"id":"<uuid>","status":"live"}`；已摘回的星重放实测回 `{"ok":true,"id":"<同一uuid>","status":"off"}` | `status==='live'` → 用 `id` 落 `mine[]`、`pending` 改 `live`；`status==='off'` → 标 `off` 且**不重新挂上**；`isWriteOutcomeUnknown` → 保持 `pending` 等补投（同一 `cid` 补投**不再耗额度**，见 §0.2 ④）；`422 note_rejected` → 用 `business` 通道取 `hint`/`rewrite` 显示，别当普通错误只弹一句 |
| 4 | `POST <base>/api/stars/off`<br>`{"ownerH":"<64hex>","id":"<uuid>"}` | `{"ok":true}` | `mine[].state='off'` 并从 `board` 移除；404 → 同样标 `off`（树上已无此星）+ toast 用 `not_found` |
| 5 | `POST <base>/api/review`<br>`{"body":"…"}` 或 `{"body":"…","kind":"note"}` | **一律 HTTP 200**：`{"ok":true,"code":"accept"}` 或 `{"ok":false,"code":"note_rejected","hint":"…","rewrite":"…"}` | 取值走 `askReview` 的 `business` 通道（抛出即丢 hint/rewrite）；通过才发写入；退回显示 hint+rewrite，原文留框内；503/网络错 → 不拦，直接进写入（服务端那一遍还会审） |
| 6 | `POST <base>/api/chat`<br>`{"messages":[{"role":"system","content":"…"},{"role":"user","content":"…"}]}` | `{"choices":[{"message":{"content":"…"}}]}` | 形状与 `askRemote` 一致，`engine:'site'`；任何失败 → BYOK → 本地 |
| 7 | `GET <base>/api/notes` | `{"ok":true,"rows":[{"id":"<uuid>","body":"…≤300字，可含换行","alias":"夜里的同路人","created_at":"…"}],"serverNow":"…"}` | 覆盖 `jy.note.wall`（60 条）；出现 `owner_h` 或 `sign` 即契约违例、整批丢弃 |
| 8 | `POST <base>/api/notes` 头 `Idempotency-Key: <cid>`<br>`{"body":"…","ownerH":"<64hex>","cid":"<uuid>"}`（**无 `sign`**） | `{"ok":true,"id":"<uuid>","status":"live","alias":"…"}` | 同 #3 的四分支（live / off / 结果未知保持 pending / 422 取 `hint`+`rewrite`）；把服务端回的 `alias` 存进 `mine[]`，前端不自造署名。**便签桶只有 1/日，靠的就是 #3 同款的「重放先短路」** —— 补投不会被自己的额度挡死 |
| 9 | `POST <base>/api/notes/off`<br>`{"ownerH":"<64hex>","id":"<uuid>"}` | `{"ok":true}` | `mine[].state='off'` 并从墙上移除；404 同样标 `off`；**这条路由的存在本身就是隐私底线**：分享出去的痛苦必须能撤回 |
| 10 | `POST <base>/api/views`<br>`{"ownerH":"<64hex>"}` | `{"ok":true,"day":"2026-11-24","seq":217}` | 每浏览器每日只打一次（当日 `jy.visit.day === serverDay` 就用缓存、不发请求）；`seq` 喂首页「你是第 N 位来坐坐的客人」；失败/离线/`file://` → **整行隐藏，不编数** |

**绝不出现**：回信正文（除 `/api/chat` 响应）、人设、情绪标签、会话时间戳、`cfg.apiKey`、`cfg.siteBase`、本机 ID 原值（只出现其 SHA-256）、便签署名输入（`alias` 只进不出）。**烦恼原文**只出现在两处：`/api/chat` 的 user 那一跳（回信必需），以及 `/api/notes` 那一条用户显式分享的便签。

**`BACKEND_NOTES.md` 必须回填给前端的字段**（Stage C 用；前端读不到这个文件，由人填进 `cfg.siteBase` 或写进 `siteBase()` 第 2 级默认值）：

```
SITE_ORIGIN=            ← 发布后的实际站点域名
SITE_BASE=              ← 实测可达的函数基址（逻辑名 /functions/v1/app，或物理名 /functions/v1/app-d<hex>）
SYNC_LIMIT_SECONDS=     ← A10.1 探针实测的函数单次调用上限（保守取小）→ 反推 LLM_SYNC_MS 与前端 cfg.chatTimeout
STREAM_OK=              ← yes | buffered | no：流式是否可用、是否被中间层攒成整块（A10.4）
CHAT_P50_MS= / CHAT_P95_MS= ← 真模型回信墙钟；判定式 CHAT_P95 + 5000 ≤ SYNC_LIMIT×1000 才维持同步形态（A10.1 末）
IP_HEADER=              ← yes | no：Gateway 是否透传 x-forwarded-for（决定 A11.1 的 L3 做不做）
CHAT_UNIT_COST=         ← Stage C 按当日牌价算出的单封最坏成本 + 由此定的 chatBudget（A11.4）
UPSTREAM_CONFIRMED=     ← 实际生效的上游服务商与模型名（对客不展示）
```

---

# Part A 后端代码设计（本机实施：agent app 会话写码，本会话验收）

## A1 分工与自治边界

**实施方 + 自验方**：本机 agent app 会话「解忧杂货铺 · 后端」（workspace `f535e8b4-a502-461b-934d-238ad2b4e124`，根目录 `D:\解忧杂货铺`，`callbackMode: 'supervise'`）。交接 prompt 自包含（§0 契约全文 + A2–A8），不引用本对话。**语法检查与 `dev/check.mjs` 全部断言、以及 §0.3 十条契约对拼都由该会话在它的 Qoder 环境执行**，并交回 A7.1 那份可核对的完整报告。

**验收方 = 本会话**：**不再本机复跑那两条命令**（口径已改）。改为**验报告 + 读码抽查**：把报告的 ①–⑳ 与 `check.mjs` 源码逐条比对、确认退出码与 `NOT-RUN` 未被算成通过、跑 A9 第 3 条的禁止项 grep。**报告不齐或断言有 FAIL/被跳过 = 不收尾，退回补跑**；不接受"应该能跑"式的自述结论。

该会话只做后端，明确不做：

- 不修改 `D:\解忧杂货铺\*.html`（前端归 B 轨，且 B 轨不在本机做）。
- 不做站点部署：不调 `ensure_backend` / `prepare_site` / `publish_site`，不建表、不填 Secret —— 合并上站留给 Stage C。允许只读查询工具文档与 `list_sites` 级别的现状确认。
- 不把 Secret 值写进源码、`schema.sql`、对话或命令行；只使用名字 `LLM_API_KEY`。
- 不引入 `_qoder/` 目录、不把 `dev/` 或 `schema.sql` 放进 `functions/`。

## A2 交付物目录树

```
D:\解忧杂货铺\
├─ schema.sql              ← 已落盘（972 B = **v1.0 版**：只有 stars + jy_limiter；v1.1 要追加 notes / jy_views 两张表）
├─ functions\              ← 唯一随站点上传的后端目录
│   ├─ index.ts            ← 照参考实现骨架，保留 Deno.serve
│   ├─ routes.mjs          ← 业务路由（依赖注入，本地假依赖可直接跑）
│   ├─ auth.mjs            ← 复制 user-context 服务端身份读取（getUser 可空）
│   ├─ limiter.mjs         ← 复制参考实现的 CAS 限流器，改表名/额度
│   ├─ moderate.mjs        ← 审核提示词 + 判定归一化（v1.1：judgeStarNote / judgeNoteShare 两套）
│   ├─ alias.mjs           ← 【v1.1 新增】匿名代号表 + aliasFor(seed)，服务端唯一署名来源
│   └─ upstream.mjs        ← 钉死上游的 OpenAI 兼容代理（超时/过滤/稳定错误码）
├─ dev\                    ← 不上传
│   ├─ fake-db.mjs  fake-context.mjs  fake-upstream.mjs
│   ├─ function-local.ts   ← import ../functions/routes.mjs 起本机 Deno 服务
│   ├─ probe.mjs           ← 【A10.1 新增】打线上测试站测 SYNC_LIMIT / 流式 / chat 墙钟（Node，≈40 行）
│   └─ check.mjs           ← §A7 断言脚本（Node 直跑，断言取 §0.3 字面）
└─ BACKEND_NOTES.md        ← 契约版本号（现为 v1.1）、路由清单、§0.3 回填四字段、部署待办（给 Stage C 用）
```

**v1.1 是"已交付代码的增补"，不是重做**：`functions/routes.mjs`（309 行）与 `dev/` 已按 v1.0 落盘并通过 52/52 断言 + §0.3 十条对拼。改动集中在四处 —— ① `schema.sql` 追加两张表（**只加表，既有 `app.stars` 一列不动**，已挂出去的星不受影响）；② `routes.mjs` 加 `#7–#10` 四个分支 + `noteFields()`（放行 `\n` 的校验）；③ `moderate.mjs` 拆两套判定 + 新增 `alias.mjs`；④ `limiter.mjs` 的 `LIMITS` 加三桶。`dev/check.mjs` 加 ⑪–⑳。错误码集合**不变**，所以前端 `API_MSG` 不用加词条。

## A3 Sites 运行时硬约束（已核到安装版技能文档与参考实现，非推测）

- 函数目录打成 `runtime/app.zip`：入口 `index.ts` 在 ZIP 根、逻辑名 `app`、runtime `edge`、`formatVersion:2`、无 `authMode`；用 `Deno.serve(handler)`，不用 Express/常驻进程。
- `_qoder/backend.mjs`（`createDatabaseClient/createSiteContext/requireUser/errorResponse/BackendError`）与 `_qoder/storage.mjs` 由平台部署前注入：**绝不打包、绝不自建 `functions/_qoder/`（打包器直接拒绝）**。
- 相对 import 要带显式扩展名；打包器不解析 TS 路径别名、不装依赖、不转译 Node 专属模块。
- 路由匹配：`pathname.match(/^\/(?:functions\/v1\/)?(?:app|app-d[0-9a-f]{32})(\/.*)?$/)`（Gateway 会把 `app` 换成物理名、Provider 可能剥掉 `/functions/v1`）；未知路径**不得**一律返回成功。
- 身份：`getUser(request)` 读 `x-qoder-user-context`，匿名返回 `null`（星星板要允许匿名）；`requireUser` 会 401，本方案不用它。客户端传来的 id/Origin **不是**可信身份 —— `ownerH` 只作摘回能力校验，不作身份。
- 写入：`db.from(t).select(...).eq(...).order(...).limit(n)` / `.insert()` / `.insertIfAbsent(row,{onConflict})` / `.update(...).eq(谓词)`，返回 `{data,error}`；所有权与幂等靠**同一次写入的谓词**保证；网络失败或凭据被拒后**绝不重放写入**（重放只允许同一个 `cid`）。
- Secret：`Deno.env.get('LLM_API_KEY')`；名字在 `prepare_site.secretNames` 声明（`QODER_`/`SUPABASE_`/`POSTGRES_`/`DATABASE_URL` 保留）；缺失 → 稳定 `service_not_configured`，不回显上游异常。
- 第三方调用：固定可信服务端目标 + 超时 + 过滤响应，禁止把用户 URL 变成带凭据的代理目标。
- 迁移（Stage C 执行，本轮只写 SQL）：`get_site(include:['backend'])` → `get_database_schema` 取 `schemaRef` → `create_database_migration` → 审 plan → `apply_database_migration(planRef)`；`function_backend` 的 `accessPolicies` **省略或传 `[]`**（AppHub 生成固定私有策略，别抄 legacy public/owner 示例）。

## A4 `schema.sql`（v1.1：两表一计数器）

```sql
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
-- v1.1 当日访客：主键 (day, owner_h) 天然实现"同一浏览器同一天只占一个序号"，不存 IP、不存时间戳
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
```

列的**缺席**也是设计：无回信、无情绪/人设、无会话时间戳；**无 IP 列** —— A11 的 IP 限流键只把「当日盐化后的 SHA-256」写进 `jy_limiter.key`（A11.1），**任何表都不出现 IP 原值**。`jy_views` 里除了 `(day, owner_h, seq)` 一个字段都没有 —— 它记的是"来坐过"，不是"来了做什么"。`notes.body` 是唯一一条用户自愿公开的烦恼，随时可由作者 `#9` 摘回（`status='off'` 保留行，不物理删，与星星同口径）。

## A5 路由逐条逻辑（`routes.mjs`）

1. `GET /api/health` → `{ok:true}`（匿名，本地与线上连通性）。
2. `GET /api/stars` → 匿名；`select('id,body,sign,pos,created_at').eq('status','live').order('created_at',{ascending:false}).limit(240)`；响应**不含** `owner_h`；附 `serverNow` 供前端算陈旧度。
3. `POST /api/stars` → 先 `input(request)`（content-type 必须 application/json、8 KiB 上限，照参考实现）；校验 `body≤40 / sign≤24 / ownerH 64hex / cid 是 uuid`；`consume(db,'star',ownerH.slice(0,16),{maxAttempts:3,windowMs:86400000})`，同时 `scope='global'` 全日上界；再跑 `moderate.mjs`，拒绝 → `note_rejected` 带 hint/rewrite；通过 → `insertIfAbsent({...,status:'live',pos:hash%18},{onConflict:'owner_h,idempotency_key'})`，插入空结果时按 `(owner_h,cid)` 回读并核对原文一致后返回同一行（幂等重放）。
4. `POST /api/stars/off` → `update({status:'off'}).eq('id',uuid).eq('owner_h',ownerH).eq('status','live')`；谓词不匹配（空结果）统一 404 `not_found`，不区分"不存在"与"不属于你"。
5. `POST /api/review` → v1.1 请求体接受 **`{body}` 或 `{body,kind}`**（`kind ∈ 'star'|'note'`，缺省 `star`；出现别的键仍 `invalid_input`）。`kind` 只决定用哪套判定（A6），不改返回形状。返回 `{ok,code,hint,rewrite}`，**退回也是 HTTP 200**。
6. `POST /api/chat` → `messages` 长度与条数上限（如 ≤12 条、单条 ≤2,000 字符）；服务端拼入硬约束 system（不诊断、不追问、L2/L3 兜底话术）、钉 `model`、钳 `max_tokens/temperature`；调 `upstream.mjs`（超时见 A10.2，**取 `min` 后主动先返回**）；只回 `choices[0].message.content` 形状，异常映射 `upstream_unavailable`；**绝不接受** `baseUrl`/`apiKey`/`model` 等字段。**执行顺序按 A11.2 写死**：Origin 门 → `jy_config.chat_enabled` → `chatBudget`（**在调用上游之前扣**）→ `chatOwner` → `chatIp`（若可用）→ 才外呼。`CHAT_MAX_TOKENS` 由 900 收到 **420**（A10.2 第 2 条）。
7. **`GET /api/notes`** → 匿名；`select('id,body,alias,created_at').eq('status','live').order('created_at',{ascending:false}).limit(60)`；响应**不含** `owner_h`、不含 `sign`（表里就没有这一列）；附 `serverNow`。**无分页参数**（与星星同口径，前端不会传 `limit`/`cursor`）。
8. **`POST /api/notes`** → `readJson(request, 16384)`（300 码点中文约 900 B，16 KiB 富余）；`exactKeys(payload,['body','ownerH','cid'])` —— **出现 `sign` 一律 `invalid_input`**，这是"署名由服务端发"的机械保证；校验 `body` 去首尾空白后非空且 ≤300 码点、`ownerH` 64hex、`cid` UUID v4、`Idempotency-Key === cid`。**换行放行**：便签允许 `\n` 分段，所以不能用星星那份 `CONTROL_CHARS`，改用 `/[\u0000-\u0009\u000b-\u001f\u007f]/`（放行 `\n`、拒 `\r` 与其它控制符），并把 `\r\n` 先归一成 `\n`。然后 `consume('note', ownerH.slice(0,16))`（1/日）+ `consume('global','day')` → `judgeNoteShare(body)`（A6 那套**独立判定**）拒绝 → 422 `note_rejected` 带 hint/rewrite 且**不落库** → 通过则 `alias = ALIASES[fnv1a(owner_h + '|' + cid) % ALIASES.length]`，`insertIfAbsent({body,alias,owner_h,idempotency_key,status:'live'},{onConflict:'owner_h,idempotency_key'})` → 空结果按 `(owner_h,cid)` 回读 `{id,status,body,alias}`，原文一致才返回**同一** `id`/`alias`，不一致 409 `idempotency_conflict`。响应 `{ok:true,id,status,alias}` —— 重放时 `status` 可能是 `'off'`（同 §2 第 17 条口径）。
9. **`POST /api/notes/off`** → 与 #4 同形：`exactKeys(['ownerH','id'])` + `update({status:'off'}).eq('id',…).eq('owner_h',…).eq('status','live')` 三谓词同一次写入，空结果一律 404 `not_found`（不区分"不存在"与"不属于你"）。
10. **`POST /api/views`** → `exactKeys(['ownerH'])`；`day` 由服务端按 `Asia/Shanghai` 算（`new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',dateStyle:'full'})` 取 `YYYY-MM-DD` 同源写法），**不接受前端传 day**。执行顺序刻意省额度：
    1. 先 `select('seq').eq('day',day).eq('owner_h',ownerH).limit(1)` —— **命中即返回 `{ok,day,seq}`，零写入、不消耗限流**（同一天第二次打开就走这条）。
    2. 未命中才 `consume('views', ownerH.slice(0,16))` + `consume('viewsGlobal','day')`。
    3. 取号**必须走 CAS 计数器**（复用 `limiter.mjs` 的原子自增，键 `'views:' + day`），**不要用 `max(seq)+1` 或 `count(*)+1`**：两个并发请求会拿到同一个序号，而 `PRIMARY KEY (day, owner_h)` 不报错、只让其中一行的 seq 重复。
    4. `insertIfAbsent({day,owner_h,seq},{onConflict:'day,owner_h'})` → 空结果（并发下另一路已插入）回读那一行的 `seq` 返回，**自己刚取的号作废**（计数器允许空洞：宁可出现"第 219 位"跳过 218，也不能两个人都是 218）。

## A6 `moderate.mjs` / `alias.mjs` / `upstream.mjs` / `limiter.mjs`

- `moderate` —— **v1.1：两套判定，共用本地规则层，绝不共用"拒纯烦恼倾倒"这一条**。星星要的是"被治愈之后的话"，所以会拒还在倾倒情绪的句子；便签墙要吃的恰恰是那句倾倒 —— 用同一份判定会把便签全拒光，而前端表现为"分享不出去"。
  - `judgeStarNote(body, chat)`：判定自伤或伤他指向、PII（手机号/QQ/微信/学号/学校/社交账号形态）、**纯烦恼倾倒**；提示词里写明「这是在审核一句要贴上公开公告板的话，不是心理咨询；不要追问、不要复述、不要给出建议」。
  - `judgeNoteShare(body, chat)`（新增）：只拒 **PII 形态**、**具体自伤/伤他的操作性表述**、**指向真实可识别第三方的指控**；对"我今天真的撑不住了"这类倾倒**放行**（这正是便签墙的存在意义）。`rewrite` 在便签语境里是"去掉可识别信息后的建议改写"，允许给到 ≤300 字的整段。
  - 两者共用：本地规则层（PII 正则、危机词表，上游挂了也能兜底判）、`accept | note_rejected` 归一形状、**失败关闭**（上游异常判 `upstream_unavailable`，不默认放行）。`/api/review` 的 `kind` 只是这两个函数的分发键。
- `alias.mjs`（新增，≈15 行）：`ALIASES` 常量表（30–40 个匿名代号，如「夜里的同路人」「晚到的人」「第三年」「夜班选手」「不常说话的人」…；暖色、无身份暗示、不含真实姓名形态），加 `aliasFor(seedText)` = `ALIASES[fnv1a(seedText) % ALIASES.length]`。`fnv1a` 与 `routes.mjs` 里 `pos` 用的是同一个函数（提到共享处或各自持有一份常量实现，**别引入第三方哈希依赖**）。`seedText = owner_h + '|' + cid` 保证同一颗便签重放拿到同一代号，不同便签代号独立。
- `upstream`：`UPSTREAM_BASE` 与 `UPSTREAM_MODEL` 为文件内常量（Stage C 现场确认服务商，默认按 DeepSeek 兼容端点写、留一行注释待改）；Key 只从 `Deno.env` 读；不打印 env、不返回上游原始异常。
- `limiter`：直接复用参考实现的 CAS 版本（有界重试 24 次、极端争用返回 `limiter_busy` **不放行**、不做"成功即清零"），仅改表名 `jy_limiter` 与：

```js
const LIMITS = {
  star:   { maxAttempts: 3,   windowMs: 86400000 },   // 每人每日 3 颗星
  note:   { maxAttempts: 1,   windowMs: 86400000 },   // 每人每日 1 条分享（v1.1）
  views:  { maxAttempts: 10,  windowMs: 3600000  },   // 每浏览器 10 次/小时（v1.1；正常一天只 1 次）
  viewsGlobal: { maxAttempts: 5000, windowMs: 86400000 }, // 全站每日访客写库上界（v1.1）
  global: { maxAttempts: 200, windowMs: 86400000 },   // 星星写入的全日兜底
  review: { maxAttempts: 30,  windowMs: 3600000  },
  chat:   { maxAttempts: 120, windowMs: 3600000  },   // A11.1 后由下面三键取代（保留键名不删，避免历史行了不明）
  chatOwner:  { maxAttempts: 12,  windowMs: 3600000  },  // A11：每浏览器每小时 12 封
  chatIp:     { maxAttempts: 30,  windowMs: 3600000  },  // A11：仅当 Gateway 透传 x-forwarded-for 才启用
  chatBudget: { maxAttempts: 400, windowMs: 86400000 },  // A11：钱的天花板，必须在调用上游之前扣（v1.2/A14：600 → 400）
  workshopBudget: { maxAttempts: 30,  windowMs: 86400000 }, // A14：工坊 AI 独立日额，与 chatBudget 互不挤占
};
```

**`views` 绝不能用 `global` 桶**：那个桶是 200/日的星星写入兜底，全站访客都往里灌会一天之内把挂星额度吹爆、正常用户全 429。取号用的计数器键（`'views:'+day`）与限流行共存于 `jy_limiter`，靠 `key` 前缀区分，**不新建表**。

## A7 后端验收（**口径已改，2026-11-24**）：由 Agent App 会话在 Qoder 环境执行并交完整报告

**主控会话不再在本机复跑这两条命令。** 验收改成：把**全部 `functions/` 源码 + `dev/`（含 `check.mjs` 与三个假依赖）**交给 Agent App 会话「解忧杂货铺 · 后端」，由它**在自己的 Qoder 环境里**跑语法检查与全部断言，并交回一份**完整测试报告**。**报告里列出的断言必须全部返回通过（当前 v1.1 = ①–⑳ 共 20 条），后端才算交付完成**；A10/A11 落地后再把 ㉑–㉛ 并入同一份 `check.mjs`，同样一条不许失败。

```
deno check dev/function-local.ts           # 语法/类型（跑通要装 deno；index.ts 依赖平台注入的 _qoder/，见下）
node dev/check.mjs                         # 假依赖下跑真实 routes.mjs —— 全部断言通过、退出码 0
```

`dev/check.mjs` 必须逐条断言（用假 db/context/upstream，跑的是同一段路由代码；请求与响应字面取 §0.3）：

① 匿名 `GET /api/stars` 返回 200 且无 `owner_h`；② 同一 `cid` 连发两次只落一行、两次返回同一 `id`；③ 第 4 颗星 429 `rate_limited`；④ `body` 41 字 / `sign` 25 字 → `invalid_input`；⑤ body 带手机号 → `note_rejected` 且有 hint+rewrite，且库里没有该行；⑥ 用别人的 `ownerH` 摘星 → 404；⑦ 无 `LLM_API_KEY` → `service_not_configured`；⑧ 上游超时 → `upstream_unavailable` 且**不自动重试写入**；⑨ `POST /api/chat` 传 `baseUrl` 字段被忽略或 `invalid_input`（绝不外呼该地址）；⑩ 未知路径 → 404，不返回成功。

**v1.1 新增（便签墙 + 访客）**：

⑪ `POST /api/notes` 带 `sign` 字段 → 400 `invalid_input`（署名由服务端发这条不能靠约定，要有断言钉住）；⑫ 同一 `cid` 重放 → 同一 `id` **且同一 `alias`**，库里仍一行；⑬ 300 字放行 / 301 字 → 400，含 `\n` 的三段文本**放行**且落库存的就是带换行的原文（前端靠它分段渲染）；⑭ 含手机号的分享 → 422 `note_rejected` + 中文 hint，库里无该行；同一句"我今天真的撑不住了"→ **`accept`**（证明两套判定真的分开了 —— 这条若挂星场景被拒、分享场景也被拒，就是误用同一份判定）；⑮ `GET /api/notes` 无 `owner_h`、无 `sign`、最多 60 条、只含 `status='live'`；⑯ `POST /api/notes/off` 用别人的 `ownerH` → 404；⑰ 同一 `ownerH` 同一天连打 `POST /api/views` 五次 → 五次同一 `seq`、`jy_views` 只有一行、计数器只自增一次；⑱ 两个不同 `ownerH` 同日 → seq 严格不同（CAS 取号，不是 `max+1`）；⑲ `/api/review` 带 `kind:'note'` 与不带 `kind` 走的是不同判定，且**未知 `kind` 值 → 400**（不接受拼错的类别）；⑳ `views` 不消耗 `global` 桶（打满 5000 次访客后，挂星仍不该 429）。

### A7.1 测试报告的硬要求（后端会话照此交，主控会话照此收）

报告必须是**可核对的**，不是"我跑过了、全绿"。逐条要求：

1. **环境行**：`node -v`、`deno --version`（或"未安装"）、执行目录、两条命令的**原样命令行**。
2. **逐断言表格**：编号（①–⑳）| 断言原文（人话）| 期望（状态码 + code + 关键字段）| 实际 | **PASS/FAIL**。编号要与本节 ①–⑳ **一一对得上**，缺一条就要在报告里显式承认缺一条，不许默默少写。
3. **退出码**：`node dev/check.mjs` 的真实退出码（0 才算过），以及 `deno check` 的退出码或"未执行"。
4. **失败项给完整 stderr**（原样贴，不改写、不摘要）；**任何因缺工具/缺权限没跑成的项一律标 `NOT-RUN` + 原因，绝不计入通过**。
5. **语法检查不许糊**：这台机器已知**没有 deno**（`BACKEND_NOTES.md` §4 记着）。所以会话要么装 deno（安装动作先说一声再动），要么明确退到 `node --check` + `tsc --noEmit` 并写出等价性的局限（`tsc` 查不出 Deno 专属 API）。**不接受把 `deno check` 写成通过，也不接受"环境没有 → 这条算过"**。
6. **另附**：`functions/` 与 `dev/` 的文件清单 + 各自字节数（证明报告描述的就是交给它的那份代码），以及 `grep -RIn "sk-" functions/ dev/` 的空结果。
7. 报告**写进 `BACKEND_NOTES.md` 的「验收报告」小节**（不要只留在对话里），并在回话时把 ①–⑳ 的 PASS/FAIL 一行摘要带出来。

主控会话这边**不再复跑**，改为三件核对（见 A9）：读源码抽查禁止项、把报告表格的编号与 `dev/check.mjs` 里的断言**逐条比对**（防"报告写了但代码里根本没这条"）、把报告里 `NOT-RUN` 的项追到底（要么补跑、要么明确降级为"已知未验"并写进风险）。

### A9.7 验收结论（2026-11-25，本会话核完，后端 v1.1 = 交付完成）

**判定：A9.6 四条同时成立 → 后端 v1.1 收尾，不再开补跑轮。** 证据全部是本机对着盘上文件核出来的，不是复述后端那句"全绿"：

- **A9.1 目录树** ✔：`functions/` 七个文件齐（含 v1.1 的 `alias.mjs` 1,690 B），里面没有 `_qoder/`、`dev/`、`schema.sql`；`dev/` 比 A2 清单多出 `http-contract.mjs`(24,386) / `serve-local.mjs`(6,023) / `syntax-check.mjs`(3,615) 三个**不上传的本地门工具** —— 属"多加了验收手段"，不是越界，认可。
- **A9.2 报告 ↔ 源码逐条比对** ✔：`dev/check.mjs` 里 ①–⑳ **二十条主断言一条不缺**（`check('① …'`…`check('⑳ …'`，各带 `b/c/d/e/f` 子项），且条件是真实布尔表达式；`check(` 调用数 **104 = 报告声称的 104/104**，`http-contract.mjs` **31 = 报告的 31/31**。
- **NOT-RUN 未被算成通过** ✔：§4.7 明列 ㉒㉓㉔「未实现」、㉚c「前端那一半本机不可证」，加 §4 末 8 条 NOT-RUN 清单；`SYNC_LIMIT_SECONDS` / `STREAM_OK` / `CHAT_P50_MS` / `CHAT_P95_MS` **一个数字都没编**，并自写"留空即视为本项未完成，Stage C 不算结束"。本机没有 deno → 没擅装、没把 `deno check` 写成通过，退到 `node dev/syntax-check.mjs` 16/16 并写清"不等于类型检查"——这正是 A7.1 第 5 条要的形状。
- **A9.3 禁止项抽查** ✔（我本机 grep，不依赖后端自报）：`sk-` 在 `functions/`+`dev/` 零命中；`LLM_API_KEY` 只出现名字读取（`upstream.mjs:18,73`、`routes.mjs:432`、`index.ts:9`）无值；`UPSTREAM_BASE`/`UPSTREAM_MODEL` 是 `upstream.mjs:4-5` 的文件内常量且不读请求体字段（红线② 成立）；`sign` 只在星星分支出现（`routes.mjs:195-203,255,266,279,290`），#8 的字段集恰是 `exactKeys(payload,['body','ownerH','cid'])`（`routes.mjs:297`）；`jy_views` 的 `day` 只由 `dayKey()`（`Intl`/`Asia/Shanghai`）算出、`seq` 只走 `nextSequence` CAS（`routes.mjs:355,365,370`），IP 头只在 `PROBE_ENABLED` 门控的 `/api/probe/headers` 出现（`routes.mjs:493-501`）；错误走闭集 code、无 `error.message` 透传。

**这一轮核出来的三件事**：

1. **接受后端自报偏离**（`BACKEND_NOTES.md` §3 第 6 条：同一 `cid` 重放先短路，不占限流额度、不再花一次模型）。不改字段名/路径/错误码，只改"重放是否耗额度"，而且是 B 轨 `pending` 补投状态机**能收敛的前提**（便签桶 1/日，不短路则补投永远被自己额度挡在门外）→ 已写进 §0.2 第 ④ 条口径与 §0.3 #3/#8 的「前端处理」列。
2. **契约里一个真 bug，已在本文件修掉**：§0.2 `requestJson` 的 `business` 白名单原先 gate 在 `r.ok` 上，而 #5 退回是 200、**#3/#8 退回是 422 也带 `hint`/`rewrite`** —— 按原写法发布期的改写建议会被抛成 `ApiError` 丢掉，屏上只剩一句「这句话先不收进树上」。改法：去掉 `r.ok` 条件（401/403 仍在其之前抛，不受影响）+ `askNotePublish` 也列 `business:['note_rejected']`。**这条要随 B 轨文档下发**。
3. **卫生项，不阻塞交付**：`dev/check.mjs:973` 的 ㉚c 写成 `check('㉚c …', true, 'NOT-RUN（B 轨）…')`，会打印成 `PASS` 并计进"104/104"（报告正文已正确把它列为 NOT-RUN，所以不构成虚报）。下一轮顺手给 `check` 加第三态：打印 `NOT-RUN`、不计入通过。

**仍未完成（不属 v1.1 门禁，等用户点头才排期）**：A10.1 探针的四个实测数字需要一次真实部署到测试站（`dev/probe.mjs` 已就绪 10,002 B）；㉒–㉔ 未实现是**正确处置**（判定式没跑出来就不做 `slice`、不建 `app.chat_jobs`；该形态号位现记 v1.3）。

## A8 交给 Stage C 的待办（写进 `BACKEND_NOTES.md`，本轮不做）

`ensure_backend(['database','functions'], 'function_backend')` → 迁移五步（A3 末条）→ Portal Settings 填 `LLM_API_KEY` 并等同步成功 → `prepare_site(webDirectory, functionDirectory:'functions', databaseAccess:'read_write', schemaRef, secretNames:['LLM_API_KEY'], actionId)` → `publish_site` → `get_function_logs` + 线上跑一次挂星/摘星/回信。现场确认项：路由前缀实际形态、**函数同步调用时限（必须先跑 A10.1 探针实测，不许再拍：不足则按 A10.2 收紧 deadline、A10.3 上 `slice`，绝不用"改流式"糊过去）**、上游可达性、**Gateway 是否透传 `x-forwarded-for`（A11.1 的 L3 前置）**、上游单价（A11.4）、`webDirectory` 装 2.75 MB 单文件是否触顶、站点挂起会吊销 DB 凭据（恢复发布不会重新启用）。

## A9 本会话的验收动作（后端会话报完之后）

1. `ls` 确认目录树与 A2 一致，且 `functions/` 内**没有** `_qoder/`、`dev/`、`schema.sql`。
2. **不再本机复跑 `deno check` / `node dev/check.mjs`**（口径已改，见 A7）。改为**验报告**：把报告里的 ①–⑳ 与 `dev/check.mjs` 源码里的断言**逐条比对**（防"报告写了这条、代码里根本没有"），核对退出码 = 0、`NOT-RUN` 项一个没被算成通过、失败项贴了完整 stderr。报告不齐 = **不收尾**，退回后端会话补跑。
3. 抽查：`grep -n "LLM_API_KEY" functions/*` 只出现 `Deno.env.get`；全仓 `grep -RIn "sk-"` 无命中；`upstream.mjs` 的 base/model 是常量且不读请求体字段；`routes.mjs` 每条错误都用稳定 code、无 `error.message` 透传；**v1.1 加两条**：`grep -In "sign" functions/routes.mjs` 里 `notes` 分支不出现 `sign` 读取；`jy_views` 相关代码里无 `Date.now()` 落库、无 IP 读取。
4. 契约对拼（§0.3 **十条**真 HTTP，含 `Idempotency-Key` 重放、41 字拒收、手机号退回、他人 ownerH 404、未知路径 404，以及 v1.1 的带 `sign` 拒收、含换行放行、同日 views 序号幂等）**同样交后端会话在它的 Qoder 环境跑**（`dev/function-local.ts` 起服务），结果一并写进同一份报告；主控会话只做第 2 条的比对与抽查，不重复跑。
5. `BACKEND_NOTES.md` 里 §0.3 **九个**回填字段留空占位 + Stage C 清单齐备 + 「验收报告」小节齐（A7.1 七项），且契约版本号写成 **v1.1**。
6. **交付判定**：报告里 ①–⑳ 全 PASS、`node dev/check.mjs` 退出码 0、语法检查真跑过（或明确记为 `NOT-RUN` 并给出等价检查证据）、A9 第 3 条抽查无违例 —— 四条同时成立才算后端交付完成；任一条不成立就继续开一轮，**不接受"应该能跑"式的自述结论**。

## A10 `/api/chat` 的函数时限：先实测，再决定形态（最高优先级，Stage C 前置）

**为什么这是第一优先**：`/api/chat` 是唯一"一次请求里等一个大模型写完"的路由。平台的单次调用时限**在已安装的技能文档里没有写死数字**，但两处文档间接承认它存在、并要求实测：`sites-build-agent-app/references/streaming.md` 写着 "Cancellation, **Function time budget** and downstream backpressure must stop upstream reading … select a lifetime **below the deployed Function limit**"，`references/chat-example.md` 的示例默认 `streamLifetimeMs` 取 **45 秒**并带 keepalive。**所以"45 秒量级可用"有先例，"我们的站到底几秒"没有** —— `BACKEND_NOTES.md` 里那个 `SYNC_LIMIT_SECONDS` 至今是空的，而现网 `upstream.mjs` 的 `UPSTREAM_TIMEOUT_MS = 25_000` 是**拍出来的**。这条不能继续靠猜。

**一个必须先讲清的事实**：**轮询不能延长一次请求的寿命**。OpenAI 兼容的 `chat/completions` 补全**不可续传**：连接一断，那次生成就没了。所以"POST 建任务 + GET 轮询"只有在**服务端真能在响应之后继续跑**（后台执行 / 队列 / cron）时才成立；而 `app.chat_jobs` 这类任务表会把**烦恼原文落库**，直接破红线①。因此下面的顺序是：先测、先把自己改成"在被砍之前体面失败"，只有实测证明同步装不下，才上 A10.3 那种**无状态续写**，而不是任务表。

### A10.1 探针：把 `SYNC_LIMIT_SECONDS` 测出来（只在测试站，`PROBE_ENABLED` 门控）

`routes.mjs` 里加两条**默认关闭**的探针分支（正式站不带 `PROBE_ENABLED=1` 就是 404，绝不成为公开能力）：

```js
      // 探针只在测试站开：正式站 readEnv('PROBE_ENABLED') !== '1' → 直接落到未知路径 404
      if (path === '/api/probe/sleep' && readEnv('PROBE_ENABLED') === '1') {
        const ms = Math.min(Number(new URL(request.url).searchParams.get('ms') || 0) || 0, 180_000);
        const t0 = Date.now();
        await new Promise((r) => setTimeout(r, ms));
        return send({ ok: true, slept: ms, wall: Date.now() - t0, at: new Date().toISOString() });
      }
      if (path === '/api/probe/stream' && readEnv('PROBE_ENABLED') === '1') {   // 测流式能活多久 / 是否被代理缓冲
        const ticks = Math.min(Number(new URL(request.url).searchParams.get('n') || 60) || 60, 600);
        const enc = new TextEncoder();
        const body = new ReadableStream({ async start(ctrl) {
          for (let i = 0; i < ticks; i++) {
            ctrl.enqueue(enc.encode(`event: tick\ndata: ${i}\n\n`));            // keepalive 帧，防中间层判空闲
            await new Promise((r) => setTimeout(r, 1000));
          }
          ctrl.close();
        } });
        return new Response(body, { headers: { 'content-type': 'text/event-stream',
          'cache-control': 'no-store, no-transform', 'x-content-type-options': 'nosniff' } });
      }
```

`dev/probe.mjs`（Node，约 40 行，本机跑打线上测试站）：sleep 侧对 `ms ∈ [1,3,5,10,15,20,25,30,45,60,90]` 逐档发请求，记录**首个非 200 / 首个 `network_error` / 首个 body 截断**的那一档；stream 侧用 `fetch` + `response.body.getReader()` 数它收到多少 tick、多久被断，并确认 tick 是**逐秒到达**（真流式）还是**最后一次吐完**（被代理缓冲，流式即无意义）。同时打 5 次真 `/api/chat` 记 p50/p95 墙钟。**结论写进 `BACKEND_NOTES.md` 顶部**：

```
SYNC_LIMIT_SECONDS=        ← 探针实测：sleep 首个失败档与前一档之间取值，保守取小
STREAM_OK=                 ← yes|buffered|no ：流式是否可用、是否被中间层缓冲
CHAT_P50_MS= / CHAT_P95_MS= ← 真模型回信墙钟（本机测不出，必须线上）
```

**判定式（写死在文档里，免得到时候临场争）**：`CHAT_P95_MS + 5000 ≤ SYNC_LIMIT_SECONDS × 1000` → 同步形态成立，继续跑 A10.2 就够；否则启用 A10.3。

### A10.2 无论实测结果如何都要做的三件事（小改、零契约变化）

1. **deadline-aware：让它在被平台砍掉之前，我们自己先返回稳定码**。`upstream.mjs` 把常量换成"取两者较小"，并由 `SYNC_LIMIT_SECONDS` 反推：

```js
const SYNC_DEADLINE_MS = 25_000;                        // 兜底默认（未实测时）
export const UPSTREAM_TIMEOUT_MS = Math.min(SYNC_DEADLINE_MS, (Number(Deno.env.get('LLM_SYNC_MS')) || 25_000) - 3_000);
```

   提前 3 秒返回的意义：平台砍请求 = 浏览器看到 `network_error`/空响应 → 前端落"这件事没成"且**没有可解释的降级**；我们自己超时 → `upstream_unavailable` → 前端照 §B8 ② 回落 BYOK → 本地，用户**照样拿到回信**。`LLM_SYNC_MS` 由 Stage C 在 Portal 里按实测值填，**不改代码就能调**。
2. **把输出长度从 900 收到 420**：`CHAT_MAX_TOKENS = 420` + `HARD_SYSTEM` 的「60–220 字」改成「60–160 字，4–6 行」。生成时长≈输出 token 数，这是**唯一能线性压低 p95 的旋钮**，且对一封短信毫无损失。
3. **前端超时链同步收紧**：§0.2 的 `askSite` 已改成 `timeout: (cfg.chatTimeout || 20000)`，Stage C 按实测把 `CFG_DEFAULT.chatTimeout = 20000` 调到 **`SYNC_LIMIT_SECONDS − 2s`** 量级（否则浏览器一直等到 20s 而后端 12s 就返回了稳定码，白白多等）。做法：该值住在 `CFG_DEFAULT`（**同进 `CFG_DEFAULT` 与 `collectSettings()`**，见对接 §2 第 15 条），Stage C 改默认值即可，不动调用代码。

### A10.3 实测不够时的唯一可行形态：`slice` 无状态续写（契约 v1.3 · 此前预占 v1.2 · 2026-11-25 判定式成立 → 不实现）

**思路**：一次请求只写**一小段**（≤220 token，稳进时限），**全文由浏览器持有**，下一次请求把它作为 `assistant` 轮带回来，服务端只写"下一段"。没有任务表、没有后台执行、**烦恼原文不进任何表**（每次仍在同一个请求里现用现丢）；`max_tokens` 打满即 `has_more:true`（用上游的 `finish_reason === 'length'` 判定，**不许让模型自己说"我还要继续"** —— 它会撒谎也会跑题）。

后端（`routes.mjs`）—— 把 `chatMessages` 的严格键集改成"必填 messages + 两个可选键"，其余校验一字不动：

```js
const CHAT_SLICE_TOKENS = 220, CHAT_MAX_SLICES = 4;
function chatParams(payload) {                                  // 替代原 exactKeys(payload,['messages'])
  const keys = Object.keys(payload);
  if (!keys.every((k) => k === 'messages' || k === 'slice' || k === 'ownerH')) fail('invalid_input');
  if (!('messages' in payload)) fail('invalid_input');          // baseUrl / apiKey / model 仍然一律 400（红线②不变）
  const slice = payload.slice === undefined ? 1 : payload.slice;
  if (!Number.isSafeInteger(slice) || slice < 1 || slice > CHAT_MAX_SLICES) fail('invalid_input');
  if (payload.ownerH !== undefined && (typeof payload.ownerH !== 'string' || !OWNER_H.test(payload.ownerH))) fail('invalid_input');
  return { messages: chatMessages(payload.messages), slice, ownerH: payload.ownerH };
}
```

`upstream.mjs` 需要**多回一个字段**（现在只回 content，判不出截断）：`return { content, truncated: choice?.finish_reason === 'length' }`；`reply()` 按 slice 钳制并按续写口径拼 system 尾条：

```js
    const p = chatParams(payload);
    if (p.slice > 1) p.messages.push({ role: 'system', content: '只写上封回信没写完的部分：直接从断句处接着写，不复述已写出的句子，不写称呼、不写署名、不写「（续）」等标记。' });
    const r = await chat({ messages: p.messages, maxTokens: CHAT_SLICE_TOKENS, temperature: CHAT_TEMPERATURE });
    return send({ choices: [{ message: { role: 'assistant', content: r.content } }],
                  has_more: !!r.truncated, slice: p.slice });
```

前端（`site.js` 的 `askSite` 内部，**对外形状完全不变**，`engine.js`/`app.js` 一字不改）：

```js
    var acc = '', msgs = [ /* system, user */ ];
    function step(n) {
      return requestJson(base + '/api/chat', { method: 'POST', timeout: (c.chatTimeout || 20000), messages: SITE_CHAT_MSG,
        body: JSON.stringify({ messages: msgs, slice: n, ownerH: ownerCache }) }).then(function (j) {
        var c2 = pick(j); if (!c2) throw new ApiError(SITE_CHAT_MSG.upstream_unavailable, 'upstream_unavailable');
        acc += (acc ? '\n' : '') + c2;
        if (j && j.has_more && n < (c.chatSlices || 4)) { msgs = msgs.concat([{ role: 'assistant', content: acc }, CONTINUE_SYS]); return step(n + 1); }
        return toResult(acc, persona);          // 与今天同一个返回体：{lines, crisis:false, personaId, remote:true, engine:'site'}
      });
    }
    return step(1);
```

**四条代价，写下来免得当成免费午餐**：① 每片都把已写内容当输入重发 → **输入 token 成本随片数线性涨**（4 片 ≈ 3 倍输入量）；② 断句可能落在词中间，拼接处要做「无分隔直接续」的软处理；③ 首片要等更久才见字（**不做逐片上屏**，v1.3 不碰打字机，避免为降级路径引入第二套渲染）；④ 最多 4 片后强行收尾（尾条 system 明说"这是最后一段，请收束"）。

**② 的展开：拼接边界是这套形态唯一会"看得见坏"的地方**（2026-11-25 补）。`finish_reason==='length'` 的断点是上游按 token 切的，**不认识词**：中文会劈开词（`我帮你` + `问过了`），更常见的是把标点孤立到片首（`，后来…`）或在断句处自己补一个换行 —— 直接 `acc += '\n' + c2` 就会产出一封"中间凭空断行"的信。处置口径（**只修边界、不润色内容**，实现见《前端方案》B7 ⑦ 的 `stitch()` 备注）：片首剥孤立标点；中文末字接中文首字**无分隔直连**，其余补一个分隔；拼接后**先合并片间换行再按 `\n` 切行**（否则 `lines` 会平白多出一行）；某片返回空正文却仍 `has_more` → **立即停止循环**，不当"还有一片"；到 `chatSlices` 上限仍 `has_more` → 原样收束，**不加省略号、不删半句**（删了就是在改模型写的信）。**真正的断词无解**，只能靠 `CHAT_SLICE_TOKENS` 与片数上限把发生率压低；相应地 A11.4 的单日最坏成本按 **4 片**算。回归加一条（并入 ㉔）：假上游固定返回"中间断词 + 片首带逗号"的两片 → 拼出来的**行数、字数与单片同形**，且首片末尾不会多出一个空格或换行。

### A10.4 明确否决的三条路（附理由，供后面对方质疑时直接引用）

- **`POST /api/chat` + `GET /api/chat/result?id=` 任务表**：需要平台保证响应返回后还能继续执行 —— 已安装文档里**没有任何一处承诺**这一点（`initialization.md` 反而写明"跨实例串行要靠数据库协调器，进程内 Map 只是缓存"）。且 `app.chat_jobs` 要存 messages → **烦恼原文入库，破红线①**。除非 A10.1 的 sleep 探针证明平台真有后台执行，否则不做。
- **只把同步改流式（SSE 直通）**：`streaming.md` 自己承认流式仍受 "Function time budget" 约束 —— **它解决的是首字延迟，不是总时长**；而且 A10.1 的 stream 探针若回 `buffered`（被中间层攒成整块），改流式连观感收益都没有。列为 A11 之后的**可选增强**，不列为超时解法。
- **拉长 `UPSTREAM_TIMEOUT_MS` / 让前端多等**：请求是被平台砍的，不是被我们砍的；调大本端常量只会把"体面的 `upstream_unavailable` + 回落本地"换成"浏览器收到一个无法解释的断连"。

### A10.5 验收新增（`dev/check.mjs`）

㉑ `PROBE_ENABLED` 不为 `'1'` 时两条探针一律 404；㉒ `slice` 取 0 / 5 / `'2'`（字符串）→ 400；㉓ 假上游回 `finish_reason:'length'` → 响应 `has_more:true`，回 `'stop'` → `has_more` 不为真；㉔ 前端连续两片：第二片的 `messages` 里带上了第一片的 `assistant` 文本，且**服务端不存任何跨请求状态**（两次调用之间新建假 db，结果仍正确）；㉕ 上游挂到 `UPSTREAM_TIMEOUT_MS` → 返回 `upstream_unavailable` 而非 500/空响应。

## A11 `/api/chat` 公开无鉴权：把损失封顶、把被刷做成"降级"而不是"瘫痪"

**攻击面重述（诚实版）**：这是**匿名可调、花我们 Key** 的端点。客户端自证的一切（`ownerH`、Origin、请求体形状）都能用 curl 伪造，所以**没有任何一层能挡住铁了心的攻击者**。可行的目标只有三个，按优先级：① **最坏损失有上界**（日预算硬闸）；② **被刷时产品仍然好用**（回落本地引擎，用户看不见"坏了"）；③ **不费吹灰之力的顺手薅走不掉**（Origin 门 + 分层限流）。把 ①② 做完，这个风险就从"演示直接瘫痪"降成"那天的内置模型改成本地引擎回信"。

### A11.1 五层闸（每层都标"挡得住谁 / 挡不住谁"，不吹）

| 层 | 落点 | 挡得住 | 挡不住 |
|---|---|---|---|
| L1 Origin 门（**只作用 `/api/chat` + `/api/review`**） | `reply()` / `review()` 开头 | 别的站点热链、浏览器里顺手 fetch 的脚本 | 任何自己拼 header 的脚本 |
| L2 ownerH 桶 | `bucket('chatOwner', ownerH.slice(0,16))` | 一台浏览器的正常用量超支（12 封/小时） | 换本机 ID 即换桶（`ownerH` 从来不是身份，见 §2 第 10 条） |
| L3 IP 桶 | `bucket('chatIp', ipH)`，`ipH = SHA-256(day + salt + ip)` | 单 IP 的脚本洪水 | 换 IP / 肉鸡 |
| L4 日预算硬闸 | `bucket('chatBudget','day')` 默认 **400 次/日**（v1.2/A14 前是 600；工坊 AI 走 `workshopBudget` 30/日，独立桶） | **一切** —— 这是钱的天花板，超了就整日关闭内置通道 | 无需挡住：它本来就是兜底 |
| L5 kill switch | `app.jy_config` 一行 + 撤 `LLM_API_KEY` | 事后失控（不重新部署即止损） | 事前无关 |

L3 有个**必须先实测的前置**：Gateway 到底透不透 `x-forwarded-for`。`auth.mjs` 只读 `x-qoder-user-context`，本机假 context 里也没有 IP —— **所以 L3 写代码前先在测试站打一次探针把请求头全打出来**（临时 `PROBE_ENABLED` 分支 `return send({ ok:true, headers:[...request.headers] })`，看完即删）。拿不到 IP 就**不做 L3**，把 L2+L4 调紧，并在 `BACKEND_NOTES.md` 记一句「平台不向函数暴露客户端 IP」。

**隐私口径必须同步改**：A4 里那句"无 IP"从此要写成"**不落明文 IP，只落当日盐化的 SHA-256**"。取法与红线：

```js
const dayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
function ipHash(request, readEnv) {
  const raw = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();   // 只取第一跳，不存原值
  if (!raw) return '';
  const salt = readEnv('IP_SALT') || 'dev-only';                                      // 每日换盐靠 day 拼进摘要
  return sha256Hex(dayKey() + '|' + salt + '|' + raw);                                 // 与 ownerH 同 64hex
}
// reply() 里：const ih = await ipHash(...); if (ih) await bucket('chatIp', ih.slice(0, 16));   // 拿不到 IP 就跳过这层，不假装在防
```

`jy_limiter.key` 里存的是这个哈希（键随日期滚动，`windowMs` 到期自然作废），**任何响应与任何表都不出现 IP 原值**；`ipHash` 不进 `GET /api/stars` 的响应，不进导出。

### A11.2 预算闸的实现要点（复用现成的 `consume`，不加新表、不加新码）

```js
// limiter.mjs
chatOwner:  { maxAttempts: 12,   windowMs: 3600000 },
chatIp:     { maxAttempts: 30,   windowMs: 3600000 },
chatBudget: { maxAttempts: 400,  windowMs: 86400000 },   // ← 钱的天花板；400 封 ≈ 正常用量的一整天（v1.2/A14 由 600 下调）
  workshopBudget: { maxAttempts: 30, windowMs: 86400000 }, // ← A14：工坊 AI 独立日额
// routes.mjs reply() 里，先查总开关 → 再预算 → 再 owner/IP → 才外呼
    if (await cfgValue(db, 'chat_enabled') === '0') fail('service_not_configured');
    await bucket('chatBudget', dayKey());
```

三条口径：① **预算在调用上游之前扣**（宁可上游 5xx 也占一格 —— 保守方向，失败请求不该成为绕过预算的通道）；② 预算耗尽 → `rate_limited`，`SITE_CHAT_MSG.rate_limited` 现成的那句「今天店里的信有点多，我先用本地引擎回你。」**一字不改就是对的**，前端自动落本地、页面不报错、用户不需要知道发生过攻击；③ `chat_enabled` 走新表 `app.jy_config(key text PRIMARY KEY, value text, updated_at timestamptz)`（A4 追加，只有配置键值、**不含用户内容**），Stage C 之后**不重新部署就能关通道**；撤 Secret 仍是终极开关（走 `service_not_configured`，同一回落路径）。

### A11.3 降本与降攻击面同一招：本地规则先过，模型只做"需要判断的那部分"

`/api/review`（30 次/小时全局）**也在花我们的 Key**，而它和 `/api/chat` 共用 `moderate.mjs`。改成两层：`moderate.mjs` 的**本地规则层**（PII 正则、危机词表、空白/超长/纯符号）先判 —— 命中即定案、**不调模型**；只有需要生成 `hint`/`rewrite` 时才调一次上游。收益有三：审核额度消耗降一个量级、`/api/review` 被刷时最多让人空转正则（零成本）、`/api/chat` 的 `HARD_SYSTEM` 与本地危机词表同源，两处不会漂。**注意**：本地层只能**收紧**（把明显该拒的拦掉），不能放行本该拒的 —— 判不准仍然调模型。

### A11.4 最坏成本：给出算式，别给假数字

单次最坏成本 ≈ `(输入 token ≈ 系统提示 + 来信 ≤ 2,500) × 输入单价 + 420 × 输出单价`；日最坏 = `chatBudget × 单次最坏 × slice 片数`。**Stage C 现场确认服务商后把两个单价填进 `BACKEND_NOTES.md`**，顺手把 `chatBudget` 调到"可接受的最坏日损失"。DeepSeek 这类按量计价的国产端点，400 封/日（v1.2/A14 前是 600）基本落在"一杯奶茶都不到"的量级 —— 但**这个数字必须由 Stage C 按当日牌价算出来，不写进契约**。真正会痛的不是钱，是"演示当场拿不到内置模型的回信"，所以 ② (被刷即降级) 比 ① 更重要。

### A11.5 明确不做

不做验证码/人机校验（引入第三方，违反"不使用中转服务"与断网可用的底子）；不给 `/api/chat` 加站点登录（`requireUser` 会 401，直接把"匿名看星星"这条产品前提改掉，要改也得先和用户商量）；不维护 IP 封禁名单（`jy_limiter` 是窗口计数，不是黑名单，做名单等于再开一张要运维的表）；不把 BYOK 当防刷手段（BYOK 是给用户自带模型的选项，默认关）。

### A11.6 验收新增

㉖ 预算打满（假 db 连打 400 次）→ 第 401 次 `rate_limited`（v1.1 时是 600/601，A14 起 400/401），且**没有外呼上游**（假 upstream 计数不涨）；㉗ `chat_enabled='0'` → `service_not_configured`，前端徽章回落本地；㉘ **Origin 门已定死（2026-11-25 随交接指令发出）**：只作用于 `/api/chat` 与 `/api/review` 两条花钱路由，**缺 `Origin` 头或不在白名单 → 403 `access_denied`**（浏览器同源 POST 必带 Origin，curl 不带即被挡）；读类路由与 `stars`/`notes`/`views` **不 gate**（否则 §0.3 十条对拼与 curl 自检全挂）；`dev/check.mjs` 与对拼脚本自带白名单 Origin，并单列「缺 Origin → 403」这条断言；㉙ 同一 `ownerH` 第 13 封 → 429；㉚ L2/L3 危机信在**任何配置下**都不产生 `/api/chat` 请求（前端守卫优先于这一切）；㉛ `jy_limiter` 全表 `key` 里搜不到 `x-forwarded-for` 原值。

### A11.7 运维预案：关停内置模型 ≠ 关停站点（2026-11-25 定稿，写给"半夜被叫起来"的那个人）

**一句话结论**：下面三种动作产生的都是**"模型不可用"**，故障表现完全相同、且**只影响回信通道** —— 所有内置模型回信降级本地引擎（§B8 ② 的回落链），**星星树读写、今日便签墙、访客计数、BYOK、导出、离线模式完全不受影响**，因为这四条走的是 `#2/#3/#4`、`#7/#8/#9`、`#10`，与 `#6` 没有任何共享闸位。**"站点不可用"是另一回事**：那要 `#1 /api/health` 都不通（函数挂了 / 站点挂起 / DB 凭据被吊销），此时表现是板标「上次连线的星」、发布落 `pending`、访客行整行不渲染 —— **两者在运维沟通和对客话术里绝不能混用**。

| 触发 | 怎么发生 / 怎么做 | 服务端返回 | 用户看到的（= 唯一正确的故障描述） |
|---|---|---|---|
| **自动·预算耗尽** | `chatBudget` 打满（默认 **400/日**，v1.2 前是 600；被刷或自然用满） | `#6` 429 `rate_limited`（**外呼 0 次**，㉖ 已验） | 树洞照常出信，只是本地引擎写的；徽章「接口没通，先用店内引擎接住你」；那句「今天店里的信有点多，我先用本地引擎回你。」；**控制台无红字、无报错弹窗** |
| **自动·单浏览器用满** | 同一 `ownerH` 每小时第 13 封 | `#6` 429 `rate_limited` | 同上；别人不受影响 |
| **主动·软关（不重新部署）** | `update app.jy_config set value='0' where key='chat_enabled'` | `#6` 503 `service_not_configured`（连预算都不扣） | 同上，只是话术换成「店里的模型还没配好，我先用本地引擎回你。」 |
| **主动·硬关（撤 Secret）** | Portal Settings 删 `LLM_API_KEY` | `#6`/`#5` 都 503 `service_not_configured` | 回信同上；`#5` 预审拿不到结论 → **失败关闭**，挂星/分享会更容易被拒（本地规则层仍在，PII/危机照拦），这是硬关唯一的额外代价 |

**排查顺序（先分诊，再动手）**：① `GET <base>/api/health` —— 不通就不是预算问题，是函数/站点级，按"站点不可用"处置；② 通 → 带白名单 `Origin` 打一次 `#6`，看 code：`rate_limited`=预算或 owner 桶、`service_not_configured`=总开关或 Secret、`upstream_unavailable`=服务商侧、`access_denied`=Origin 门/白名单没配（**别把它当成被刷**）；③ 查 `select * from app.jy_config where key='chat_enabled'` 与 `select key,attempt_count,window_started_at from app.jy_limiter where key like 'chatBudget:%' or key like 'chatOwner:%'`。

**恢复动作**：预算**默认等窗口自然滚动**（`windowMs=86400000`，`Asia/Shanghai` 次日起新键）；确需当天放开就 `delete from app.jy_limiter where key='chatBudget:'||<当日>`（会重开 400 格（v1.2/A14 起的默认值） —— **只在确认攻击已停时做**，否则等于把闸门重新打开）；软关恢复 = 把值改回 `'1'`，**立即生效、不需重新部署**（㉗b 实测）；键不存在/读失败一律当"开"（㉗c，避免一次迁移事故把正常回信全关掉）。

**三条不许越过的线**：① 任何一条都不引入新错误码（只复用 `rate_limited` / `service_not_configured`）→ **前端零改动**，`API_MSG` 与 `SITE_CHAT_MSG` 现成的两句就是最终话术；② 关停期间**绝不**为了"让模型回来"去改 `chatSlices`/`chatTimeout` 之类超时旋钮（那是 A10 的时限问题，与预算无关，混改会掩盖真实原因）；③ 关停不会让任何烦恼写进表 —— 预算闸在调用上游之前扣，所以被刷当天的最坏损失封顶 = `chatBudget × 单封最坏成本`（A11.4 的算式），**上限是钱和"演示当天拿不到模型回信"，不是数据**。

---

## A12 收尾（2026-11-25，本轮批准的剩余动作）

**落盘现状**（已 `ls`/`wc -c` 核过）：《后端方案》62,956 B、《前端方案》79,655 B、《前后端对接》**68,087 B**（原 25,320，由子代理同步到 v1.1：§1 十条路由 + 「前端处理」列 + 14 码闭集、§2 二十六条、§3.5 `kind`、§3.6 A10/A11 重写、§3.7 矩阵 +8 行、新增 §3.8–§3.11、§5 九字段、§6 第 24–38 行 v1.1 用例、§7 #7–#10 字面；两段历史（验收口径已改 / 2026-11-24 本机对拼结果）未删）。旧稿里"建任务表 + 轮询"当方案的四处已改成 A10.3 无状态续写并标 v1.3 待升。

**唯一缺口 = Origin 门的定稿规则没进对接清单**（现在只在 §3.6 顺带出现"执行顺序写死：Origin 门 → …"）。补两处，文案定稿如下，照抄即可：

§2 末尾加第 27 条：

> 27. **Origin 门只挡两条花钱路由，缺 `Origin` 就是 403**（2026-11-25 随交接指令定死）。*规则*：`#6 /api/chat` 与 `#5 /api/review` 在函数开头查 `Origin`，**缺失或不在白名单 → 403 `access_denied`**；`/api/health`、`/api/stars`（GET/POST）、`/api/stars/off`、`/api/notes` 三条、`/api/views` **一律不 gate**。*为什么这么窄*：浏览器同源 POST 必带 `Origin`，所以挡得住别的站点热链和页面上顺手 fetch 的脚本，而 curl 不带即被挡；反过来给读类路由也上门，会把 §0.3 十条对拼、`dev/check.mjs` 与 Stage C 的 curl 自检全打断，而读类本来不花钱、挡了没有收益。白名单 = `SITE_ORIGIN` 的 origin，另放 `http://localhost:<port>` 给同域托管与 mock。*前端后果*：**零改动** —— `access_denied` 词条 §0.2 已有（「这个操作这里不让做。」），`requestJson` 对 403 与 401 同样直接抛；BYOK 直连服务商不经本站函数，不受影响。*验*：§6 第 39 行。

§6 表末加第 39 行：

> | 39 | 打 `#6` / `#5` 时**不带 `Origin`**（curl 默认形态） | 403 `access_denied` 且**没有外呼上游**；带白名单 `Origin` 后同一条请求正常放行（A11.6 ㉘）。同批验 `#1/#2/#3/#7/#8/#10` **不带 `Origin` 也照常 200** —— 门只在那两条花钱路由上 |

写完按既有流程 `cmp` + `wc -c` 证明真的落在 `D:\解忧杂货铺\`（沙箱会把 `Edit D:\*.md` 改道到 `plans\` 同名副本：先改道、再 `cp plans→D:`、最后 `cmp` 复核）。

**后端侧不做任何本机动作**，只等会话 `57d07d32-…` 交回 A7.1 那份报告；到手后按 A9 第 2/3/6 条核验（报告 ①–⑳ ↔ `dev/check.mjs` 源码逐条比对、禁止项 grep、`NOT-RUN` 未被算成通过）。已知进度：`functions/alias.mjs`(1,690 B)、`limiter.mjs`(8,136 B)、`moderate.mjs`(10,460 B)、`upstream.mjs`(5,358 B)、`schema.sql`(2,568 B) 于 00:20–00:23 更新；`routes.mjs`(16,679 B) 与 `dev/check.mjs`(31,346 B) 仍是 v1.0 那份 → **#7–#10 分支与 ⑪–⑳ 断言尚未落**，`dev/probe.mjs`（A10.1）也还没建，`BACKEND_NOTES.md` 仍写 v1.0 —— 都属 A-5…A-7 施工范围内，不另开任务。

**待用户定（不动手）**：~~① 工作区那份陈旧计划副本~~ —— **已按用户指示处理（2026-11-25）**：`双轨实施方案….md` 用计划文件整体覆盖（115,336 B，H1 下加一行「本文件是计划文件的工作区镜像，出入以计划文件为准」）；`星星树方案.md` 由 26,574 B 的早期总览重写为 **16,028 B 的 v1.1 索引级总览**（十条路由 / 五张表 / 两套审核 / A7 新验收口径 / A10 否决轮询 / A11 五层闸 / B 轨多文件 + note.js/note.css + `#visitLine`），并删掉全文行号式定位、文末附「口径变更」七行对照表说明旧版哪四条已作废。② Stage C 前置的 A10.1 探针需要一次真实部署到测试站，仍要用户点头才排期。

## A13 Stage C 实况（2026-11-25 本机执行中；用户已授权「开 Stage C 部署探针」，并选定「上游 = DeepSeek」「前端先只挂占位页」）

**已经落地的四步**（命令与 ID 都在这里，中断后可直接续）：

1. **新项目**：`projectId 01a20e94-df0b-71f7-ad3c-6e3973304cb6` / `siteId 01a20e94-df0e-78b2-8272-64e9a320006d`，slug `worry-shop-lab`，实际地址 `worry-shop-lab-a3lxcktckv9.qoder.zone`，`access_mode=private`（新站默认私有，本轮没有改成公开）。bootstrap 草稿 action `459bd758-5eb8-4d10-82c5-c9562145c494` **不发布**，它只为拿这两个 ID（deployment.md「First publication with a database」第 1 步）。
2. **后端分配**：`ensure_backend(capabilities=[database,functions], databaseAccessModel=function_backend, requestId e7fb285f-…)` → Operation `01a20e95-61e6-79f3-bf22-4c4e2d611cbd` **succeeded**（`provision_backend` + `initialize_database` 两步都 task_succeeded）。
3. **迁移建表**：`create_database_migration` 计划 `01a20e95-d1c6-7753-9011-ea5c88b38867`（`clientMigrationId 333d35bc-6d95-4d68-ace1-23708128cb80`）state **validated**，normalize 后的 SQL 与 `schema.sql` 逐表一致 → `apply_database_migration`（Operation `01a20e96-0b70-7350-89d7-916b332c0bb4` **succeeded**）→ `refresh=true` 刷目录（Operation `01a20e96-702c-…` succeeded）→ 复读 `get_database_schema`：**五张表齐**（`stars` 8 列 / 4 索引、`notes` 7 列 / 4 索引、`jy_views` 3 列 / 2 索引、`jy_config` 3 列 / 1 索引、`jy_limiter` 3 列 / 1 索引）。平台自动生成的 `access_policies` 五表全是 `template: function_backend` + `principal: authenticated` —— **没有任何 anonymous 授权**，浏览器只能经函数读，与红线①②同向；这就是 A3 末条「`accessPolicies` 省略或传 `[]`」的实际结果，不是遗留待办。
4. **完整草稿**：action `4534c43c-f722-475a-96d6-2e66bcf45d2d`，输入 = `projectRoot D:\解忧杂货铺` + `webDirectory dist`（新增占位页 `dist/index.html`，1,324 B，只讲"这是探针站"、不含任何业务页面）+ `functionDirectory functions` + `databaseAccess read_write` + 复读出来的 `schemaRef` + `secretNames [LLM_API_KEY, PROBE_ENABLED, LLM_SYNC_MS, ALLOWED_ORIGINS]`。打包前自查过：`functions/` 里**没有** `_qoder/`、七个文件齐、`grep -RIn "sk-" functions/ dist/` 空结果。状态：**`artifactReady=true`、`preparation=ready`，但 `canPublish=false`，`publishBlockedReason=sites_secret_not_ready`** —— 四个 Secret 全 `missing`（`get_site(include:[secrets])` 回 `[]`）。

**所以现在卡在"用户本人在站点设置里填四个值"这一步**（本宿主 `secretValueInput=true`，平台没有写 Secret 值的工具，对话里也不该出现值）：

| Secret 名 | 填什么 | 为什么 |
|---|---|---|
| `LLM_API_KEY` | 用户自己的 DeepSeek Key | 不填则 `#6`/`#5` 一律 503 `service_not_configured`，`CHAT_P50/P95` 测不出 |
| `PROBE_ENABLED` | `1` | 三条探针分支的门；**测完必须清掉**，正式形态要 404（断言 ㉑ 的线上对应物） |
| `LLM_SYNC_MS` | `25000` | 先按现网兜底值起探针；实测边界出来后改成「边界秒数 − 3」并回填 `BACKEND_NOTES.md` |
| `ALLOWED_ORIGINS` | `https://island-of-warm-hearts-a3lxcktckv9.qoder.zone` | Origin 门的白名单显式一份（代码里已允许自身 origin，这格是给物理函数名/内部 URL 形态兜底）。2026-11-29 站点改名后由用户本人更新；旧值 `worry-shop-lab…` 曾致 `#5`/`#6` 全站 403，见文末复测记录 |

填完之后的顺序：复读 `get_publish_status(4534c43c…)` 到 `canPublish=true` → 对**同一个 action** 调 `publish_site` 一次 → 轮询到 `published=true` → 本机跑 `node dev/probe.mjs --base=https://worry-shop-lab-a3lxcktckv9.qoder.zone/functions/v1/app` → 结果回填 `BACKEND_NOTES.md` §0.3 九字段与 §5，并按判定式 `CHAT_P95 + 5000 ≤ SYNC_LIMIT × 1000` 定 A10 形态。

**上游口径**：用户确认 DeepSeek，与 `functions/upstream.mjs` 里 `UPSTREAM_BASE='https://api.deepseek.com/v1/chat/completions'` + `UPSTREAM_MODEL='deepseek-chat'` 一致 → **本轮不改一行代码**，`UPSTREAM_CONFIRMED` 直接按这两个值填。

**探针这一轮的两个已知变数（写在这儿，免得到时候当成"函数挂了"）**：① 站点是 **private**，`dev/probe.mjs` 用 Node 无凭证打过去可能被网关挡住 —— `health` 不通**不等于**函数没跑，此时改用内置浏览器打开占位页、在同源页面里跑等价探测；② `PROBE_ENABLED=1` 只为这一轮存在，测完清掉并**复验三条探针 404**，否则 A11 的公开面凭空多三个端点。

### A13.1 断点与续做清单（2026-11-25 本轮到此暂停；用户已确认「Secret 由我手动在站点设置界面填写」）

**此刻两边的真实状态**：云端 = Project/Site 两个 ID、`function_backend` 分配、五张表迁移与平台私有策略**全部完成**；完整草稿 action `4534c43c-f722-475a-96d6-2e66bcf45d2d` 已上传、`preparation=ready`、`artifactReady=true`，唯一 blocker 是四个 Secret 全 `missing`。本机 = `dist/index.html`（1,324 B 占位页）与 `functions/` 七文件**就是那份冻结 ZIP 的内容，本轮之后一个字都没再改**。

**因此**：`functions/` 或 `dist/` 一旦改动，这个 action 就作废、必须用新 actionId 重新 `prepare_site`（同一 `projectId`）；反之，只填 Secret 值不改代码，就**继续沿用 `4534c43c…`**，不得新建 action。

续做按这五步走，一步不跳（ID 全现成，无需重新发现）：

1. `get_publish_status(actionId 4534c43c-…)`：逐条看 `blockers`，四个 Secret 变 `ok` 且 `canPublish=true` 才进第 2 步。仍是 `sites_secret_not_ready` → 只报缺哪几格，**不猜值、不代填、不新建 action、不改 `secretNames` 迁就**。
2. `publish_site`（**同一个 action**）只调一次；之后按返回间隔轮询**同一 action** 到 `published=true`。发布超时或丢响应 = 先读同一 action 的状态再决定，绝不拿新 actionId 绕。
3. 交付：本宿主 `filePreview=true` → 发布验证通过后对同一 action 调 `show_publish_confirmation`，用其 `deliveryMarkdown` 收尾（技能硬要求，不能只给网址）。
4. 探针：`node dev/probe.mjs --base=https://worry-shop-lab-a3lxcktckv9.qoder.zone/functions/v1/app --chat=5`（sleep 阶梯 1,3,5,10,15,20,25,30,45,60,90 / stream n=12）。`health` 不通先按「变数 ①」分清是网关还是函数，**别据此改代码**。
5. 回填与收尾（= 任务 #30/#31）：`BACKEND_NOTES.md` §0.3 九字段 + §5 现场确认项（含 A11.7 分诊三步）→ 判定式 `CHAT_P95 + 5000 ≤ SYNC_LIMIT × 1000` 定 A10 形态 → 关探针：**把 `PROBE_ENABLED` 填成 `0` 或清空**（分支条件是 `readEnv('PROBE_ENABLED') === '1'`，两者等价）后复验三条探针 404；若复验仍返回 200，说明平台没热更新环境变量，那才需要**新 action** 重发一版（代码不动，只是让 env 变更落到运行时）。最后同步计划 + 工作区镜像 + 四份文档（后端/前端/对接/星星树进度快照）。

**台账对应**：#28 已完成；#29 停在第 1 步之前（等 Secret）；#30、#31 依赖第 2 步的发布结果。

### A13.2 Stage C 实况收尾（2026-11-25：发布 ✅ + 探针 ✅ + 九字段已回填 + 关探针复验 404 ✅，只剩交付确认）

**发布链按 A13.1 的五步走完，一步没跳**：Secret 四格由用户本人填 → `get_publish_status(4534c43c…)` 复读到 `canPublish=true` → 对**同一个 action** 调 `publish_site` 一次 → 轮询到 `published=true`。**全程没有新建 action、没有重复发布、没有把测试站改成公开。**

**A10.1 九个字段全部是线上真值**（`BACKEND_NOTES.md` §0 已填，本节只留结论）：`SYNC_LIMIT_SECONDS=45`（45 s 档 200 / 60 s 档网关 504）、`STREAM_OK=yes`（12 tick 逐秒到、间隔 996–1014 ms）、`CHAT_P50_MS=1132` / `CHAT_P95_MS=1792`（n=5 真回信）、`IP_HEADER=yes` 但**头名是 `x-real-ip`、`x-forwarded-for` 不存在**、`UPSTREAM_CONFIRMED=DeepSeek deepseek-chat`、`CHAT_UNIT_COST` 当晚 ≈ 0.0084 元/封（最坏档，600 封/日 ≈ 5 元；Pro 档则 ≈ 0.034 元/封、20 元/日）→ 当时 **`chatBudget=600` 维持不变**；**2026-11-26 A14 改口径：单封 ≈ 0.011–0.015 元、`chatBudget` 400/日、新增 `workshopBudget` 30/日**。

**判定式成立 → 三个"不做"就此定死**：`1792 + 5000 = 6792 ≤ 45 × 1000` ⇒ ① A10.3 那套形态不启用（号位由 v1.2 改记 **v1.3**，当晚契约保持 v1.1）；② `slice` 无状态续写**不实现**；③ `app.chat_jobs` 继续不建。（次日 2026-11-26 因 A14 升 **v1.2**，与本条无关。）A10.4 否决"轮询"的理由至此有了实测背书。**`LLM_SYNC_MS` 保持 25000**（提到 45000 只会让卡住的上游多占 20 秒连接，对 ≤160 字的回信零收益），前端 `CFG_DEFAULT.chatTimeout` 建议 30000（> 后端 22 s、< 45 s 网关上限）。

**两条本轮踩到的坑，写下来别再踩**：

1. **探针单位**：第一遍把 A10.1 的秒级阶梯 `[1,3,…,90]` 当毫秒传进 `?ms=`，"90 秒档"实际只睡 90 ms、全档假通过。靠原始返回体 `{"ok":true,"slept":90,"wall":91}` 与客户端墙钟 182 ms 对不上才发现 → **每档必须核对 `slept == sec × 1000`，否则该档作废**。
2. **私有站网关拦截**：Node 无凭证连 `/api/health` 都是 401 `sites_gateway_login_required`（请求没到函数）。按计划「变数 ①」处置：**没改公开、没改代码**，改到已登录内置浏览器里跑同源等价探测（阶梯与判定口径逐字照 `dev/probe.mjs`）。顺带把 §5 现场确认项第 8 条一起验完了（下表）。

**§5 现场确认项第 8 条（同站绝对地址）已闭合**，零写入载荷实测：`https://worry-shop-lab-a3lxcktckv9.qoder.zone/functions/v1/app/api/health` → **200**；同形态 `POST /api/stars`、`POST /api/notes` 体 `{}` → **400 `invalid_input`**（写路径穿透到我们，不是网关 403）；同域相对 `GET /api/stars` → **200 `{"ok":true,"rows":[],"serverNow":"…"}`** → **线上 DB 读路径通了，且表真的是空的**（探针没往业务表写东西）。结论：`siteBase()` 第 2 级默认值不用改，前端零改动。

**已回填/已改的文档**：`BACKEND_NOTES.md` §0 九字段 + §0 末「两处出入」+ §4.7 第 6/7/8 条销账 + §4.8 整节重写（`x-real-ip`）+ §5 第 1–8 步逐项打勾与缺口标注 + §5 现场确认项 1–8 + §6 L3 那条；本文件 A13.2 + 工作区镜像（138,174 B，正文与计划 `diff` 为空）；**四份对外文档同步完毕并逐份 grep 复核**：《后端方案》74,691 B（§0.3 末表换实测值、A10 段追加实测结论、A8 末新增「Stage C 实测结论（2026-11-25）」、现场确认项逐条标 ✅/❌）、《前端方案》86,578 B（`SYNC_LIMIT_SECONDS=45`、`chatTimeout` 建议 30000、B-12 标「本条件项当前不触发」）、《前后端对接》80,190 B（§5 九字段、§2 第 9/24 条、§3.6 后标「v1.2 形态本轮不启用」、§6 末 NOT-RUN 格单列）、《星星树方案》20,520 B（四个数字 45/yes/1132/1792 + 「探针不再待部署」+ 新仍未完成五条）。**四份文档契约版本号均仍是 v1.1**，`functions/` 与 `dist/` 与那份已发布 ZIP 逐字一致（**没改代码 = 没作废 action**）。

**已关掉、不必再盯的一件事**：

0. **关探针 ✅（2026-11-25 复验通过）**：用户把 `PROBE_ENABLED` 清成 `0` 后，在同一张已登录页面同源复测 → `/api/probe/sleep?ms=1000`、`/api/probe/stream?n=2`、`/api/probe/headers` **三条全 404 `{"ok":false,"code":"not_found"}`**，对照组 `/api/health` 仍 **200**。→ **平台的 Secret/环境变量热更新生效，不需要新 action 重发**；`4534c43c…` 仍是线上当前版本，`functions/` 与 `dist/` 与那份已发布 ZIP 依旧逐字一致。

**仍开着、不许当成已完成的三件事**（**2026-11-25 晚更新：第 1、2 件已由 A13.3 的线上门到门实测结清，只剩第 3 件**）：

1. ~~**§5 第 6 条后半的门到门业务清单 = NOT-RUN**~~ → **已跑完，见 A13.3**：挂星→列表→摘回→404 复摘、便签三段、`#10` 同日序号幂等、`#5` 带手机号退回（两种 `kind`）、`note` 桶 429、三级回落链，全部在真前端页面上取到真实字面。
2. ~~**`get_function_logs` 两条都没查**~~ → **已查，见 A13.3 第 4 段**：`type=requests` 与 `type=output` 各取一次，日志不含请求体/查询串/IP，`output` 整小时为空。
3. Desktop 交付硬要求：对**线上当前 action**（`4534c43c…` 已被 A13.3 的新发布作废，现行是 `c82ff7fc…`）调 `show_publish_confirmation` + 用 `deliveryMarkdown` 收尾。

**待用户决策（不在本轮擅自动手）**：正式站 `access_mode` 必须放开到公开才能匿名看星星（需明确授权 + `confirmPublic:true`）；L3 是否实现（要把 `ipHash` 从 `x-forwarded-for` 改读 `x-real-ip` + 补断言）；A13.3 暴露的六条前端待修里 **②危机词表召回** 与 **③离线模式仍发 BYOK** 是否定为上线前必修（建议：是）。

**台账对应**：#28 ✅、#29 ✅、**#30 已完成（采集 + 关探针复验 404 双双落地）**、#31 已完成 `BACKEND_NOTES.md` 回填 + 本文件 A13.2，四份项目文档同步与镜像回写也已做完；**#32（部署后线上全功能实测）与 #33（函数日志补查）见 A13.3**。

### A13.3 门到门线上实测（2026-11-25 晚 · 真前端页面上站 · 六 tab + 十条路由逐条取字面）

**做了什么**：把 B 轨交付的单文件前端（`解忧杂货铺-单文件版 (2).html`，2,823,792 B / 7,520 行）装进 `dist/index.html`（1,324 B 占位页备份到 `dev/placeholder-index.html`），沿同一 project/site 重新 prepare → publish → **新 action `c82ff7fc-b8a8-49fe-bd95-3f36790f855b`**（改了 `dist/` 就作废旧 action，规则如此；`functions/` 与 `schema.sql` 一字未动）。可见范围按用户选择**保持 `access_mode=private`**，全部功能在已登录内置浏览器里跑，取数靠 `window.fetch` 挂钩记账（method / url / status / 请求体前 160 字 / 响应前 200 字）—— 每个结论都有线上字面，不是推演。

**后端侧：十条路由全对上契约，本轮后端零改动**（详表在 `BACKEND_NOTES.md` §7.1）。要点：`#3` 带署名 200 / 留空署名 400（`starFields()` 与契约一致）；`#4`/`#9` 的重放与他人 `ownerH` 一律 404；`#5` 两种 `kind` 都回 **HTTP 200** 的 `note_rejected + hint/rewrite` 且当轮没有任何写入请求；`#7` 列恰好 `[id,body,alias,created_at]`、三段 `\n\n` 原样；`#8` 当天第二次分享 **429 `rate_limited`**（`note` 1/日 线上首次打到）；`#10` 同日同 `ownerH` 两次都 `seq:1`、换本机 ID 后 `seq:2`；`#6` 一次真实回信 `execution_time_ms=1171`，与探针 `P50 1132 / P95 1792` 同量级 → A10 判定式余量成立。

**前端侧：六条待修，全部不动后端、不动契约**（逐条改法见《前端方案》B13，逐请求字面见《对接》§8 第 31–38 条）。按优先级：**③ 离线模式仍会把烦恼原文直发第三方服务商**（`engine.js` `ask()` 的两处 BYOK 分支没判 `cfg.offline`；站内通道确实全停）→ **② 危机词表覆盖缺口**（"要是睡着不再醒来就好了" / "把东西都分给别人了，想好了" 判 **L0** → 照发模型、照落 `jy.hole`、照进导出；命中后的闸门处置完全正确，缺的是召回）→ **④ `#6` 的 `messages` 带人设 `blurb` 与情绪标签**（与红线① 字面冲突；`systemPrompt()` 与 `askSite()` 各改一处即可）→ ① 挂星留空署名必 400（前端那句"不想署名就留空"在教用户做错）→ ⑤ 「联网字体：关」关不掉请求（`link.media='print'` 只挡应用不挡下载 + 两条 `preconnect` 静态写死）→ ⑥ 「上次连线」显示 UTC（前端切片，服务端给 ISO UTC 是对的）。

**正面结论（同样重要，都是实测）**：三级回落链在线上兜得住（坏 `siteBase` → `#6` 404 → BYOK 401 → 本地引擎照常出信、徽章换文案、控制台零红字）；BYOK 确实浏览器直连服务商、没有一跳经过我们的站；Key 只在 `localStorage.jy.cfg`，导出 TXT 全文搜不到 `sk-`/`apiKey`/`Bearer`/64 位 hex/`note.wall`/`visit`；留痕三档行为正确（`digest` 只剩 `{ts,roleId,topic,emotion,source}`、`off` 连记录都不加）；L3 危机那句零网络 + 热线卡 + 不落留痕 + 不进导出；粉碎机/盲盒/环境声/外观工坊/人设工坊全部零网络或纯本机；长按粉碎一切后页面照常可用；**2.75 MB 单文件装进 `webDirectory: dist` 不触顶**。

**函数日志补查（原第 2 件，现结清）**：`get_function_logs type=requests` 每条只有 `timestamp / request_id / status_code / execution_time_ms / pathname / method`；`includeSearch=true` 复看每条 `search` 都是**空串**；`type=output` 整小时**为空**。→ 红线① 在平台日志侧同样成立；**运维口径**：排障只用 `request_id` + 状态码 + 耗时，**不要为了排障往函数里加 `console.log`**（那等于自己拆掉这条防线）。

**踩到并纠正的两处方法错误（记下来别再犯）**：① 一开始手拼载荷测契约 —— 用了 32 位 `ownerH`、给 `#4`/`#9` 多塞 `cid`，六个用例清一色 400，全是我的载荷错；改成调页面里真实的 `JY.site.ask*` 代码路径才拿到预期状态码。**测契约要用前端自己的通道层，不要手拼。** ② 只凭 `[class*=toast]` 取到空数组就断言"挂星留空是静默失败"，dump 弹窗 `innerText` 后发现有内联提示 —— **误判已当众撤回**，真实缺陷是"契约要求 `sign` 非空 vs 前端提示语教用户留空"。另外：弹窗挂在 document 层（`.modal-box.star-box` / `.modal-box.note-box`），不在 `#panel-*` 里；`#panel-hollow` 自身的 `offsetParent` 恒 null，判可见要看子元素。

---

# Part B 前端修改方案（只出文档，交对方 Qoder 在其多文件源码上实施）

## B0 交付形态：按源文件开发，单文件只是装配产物

- 本机**不改** `解忧杂货铺-回2.html`；本节整体作为《解忧杂货铺-前端方案.md》交付，由对方 Qoder 在**它自己的多文件源码工程**上实施。
- **改动单位是源文件**：新增 `star.css` / `site.js` / `star.js` 三个独立文件，修改 `index.html` / `data.js` / `engine.js` / `app.js` 四个既有文件，`shop.js` 不动。装配成单文件 HTML 是**发布产物**，不是开发入口。
- 定位一律文本特征（函数名 / 元素 id / 原文句子），**不给行号**：对方源码结构与本机装配产物不同构。
- 若对方也要在装配后的单文件上回归：里面有两行超长 base64（内嵌音频），批量 `sed`/`awk` 必须避开。
- 后端契约以 §0 / §0.1 / §0.2 / §0.3 为准；B 轨不等 A 轨，先用 §B9 自带的 mock 联调。

## B1 源文件清单与边界（本轮新增/改动全在这张表里）

| 源文件 | 状态 | 职责 | 对外导出 |
|---|---|---|---|
| `star.css` | **新增** | 星星树视觉：树/罐/卷轴/表单/徽章 ≈110 行（类清单见 B7） | —（独立 `<style>` 块） |
| `site.js` | **新增** | 通道层：§0.1 `siteBase()`/`canSite()`、§0.2 `requestJson`/`isWriteOutcomeUnknown`/`API_MSG`/`sha256Hex`/`cid4`、`JY.askSite` | `JY.site = { … }`、`JY.askSite` |
| `star.js` | **新增** | 星星树业务：`jy.star` 数据层与状态机、面板渲染、点瓶/接星、留星两步与审核退回、摘回、`cid` 补投 | `JY.starInit`、`JY.starRefresh` |
| `note.js` | **新增（v1.1）** | 便签墙业务（注入 `#panel-hollow` 树洞 tab 尾部，**不建 tab**）：`jy.note` 数据层、墙渲染与折叠、分享两步确认屏、摘回、`cid` 补投；以及首屏访客行的取数与显示 | `JY.noteInit`、`JY.noteRefresh`、`JY.visitInit` |
| `note.css` | **新增（v1.1）** | 便签纸视觉 + 首屏访客行小字 ≈70 行（类清单见 B11 / B12） | —（独立 `<style>` 块） |
| `data.js` | 修改 | 追加 `JY.starSeeds` 24 条（B7，定位在 `JY.moods = [` 之后、块尾 `})(window.JY);` 之前）；**v1.1 不加种子便签**（墙空就是空，见 B11） | `JY.starSeeds` |
| `engine.js` | 修改 | ① `JY.engine` 导出 `systemPrompt` ② `ask()` 插站点分支（B8） | 既有导出 + 1 个新键 |
| `app.js` | 修改 | `KEY`、`CFG_DEFAULT`、`collectSettings`、`syncSettingUI`、`initSettings`、徽章、tab 接线、boot、`exportTxt`（B5⑦、B8）；**v1.1**：`KEY.note`/`KEY.visit`、boot 里调 `JY.noteInit()` + `JY.visitInit()`、导出加便签段 | 既有 `JY.app`，**不必扩**（star/note 需要的都已导出） |
| `index.html` | 修改 | 第 6 个 tab、`#panel-star`、`#starModal`、~~`#starBtn`~~（v1.1 删）、`#healStarBtn`、`#cfgSiteBase`+`#cfgSiteTest`、`#cfgOffline`、`#engineTip` + 8 处文案（B5）；**v1.1**：`#visitLine`（首屏小字，B12）—— 便签墙 markup 由 `note.js` 注入，不进 `index.html` | — |
| `shop.js` | **不动** | `llmEndpoint()` / `remoteJSON()` 原样，BYOK 仍由浏览器直连服务商 | — |

**边界硬约束（多文件开发的真正契约）**

1. 每个新文件仍是 `(function (JY) { … })(window.JY);` 的 IIFE 块，首行 banner：`/* ==== S. SITE ==== */`、`/* ==== S. STAR ==== */`、CSS 块首行 `/* ==== S. STAR.CSS ==== */` —— 装配后靠 banner grep 定位，不靠行号。
2. `site.js` **不碰 DOM**（只用 `location`/`fetch`/`crypto`/`Headers`/`AbortController`），因此可以脱离页面在 Node 里直接跑 §0.3 的字面用例。
3. `engine.js` **不引用 `site.js` 内部**：只用 `typeof JY.askSite === 'function'` 探测 → 加载顺序无关，`site.js` 缺失或报错时静默回落本地引擎（离线优先可用）。
4. `star.js` 只依赖 `JY.site.*` / `JY.app.*` / `JY.engine.*` / `JY.starSeeds`，不得伸手进其他块的私有变量；`app.js` 侧也只通过 `JY.starInit` / `JY.starRefresh` 两个入口触达星星树。
5. `star.css` **自带** `html.no-motion` 覆盖段，不去改既有 style 块里那份清单：`html.no-motion .jar, html.no-motion .star-pop, html.no-motion .star-sky { animation: none !important; transition: none !important; }`。
6. 装配顺序：`<style>` 追加在既有 style 之后；`<script>` 为 `data.js → engine.js → app.js → shop.js → site.js → star.js`（`star.js` 必须在 `app.js` 之后，因为要用 `JY.app.cfg()`；`site.js` 在 `star.js` 之前）。
7. 新增 markup 全部落在既有语义骨架里：`role="tab"` 与 `role="tabpanel"` 成对、`#starSr` 用 `class="sr-only" role="status" aria-live="polite"`、新弹窗复用既有 `.modal/.modal-box` 的焦点与 Escape 行为。

## B2 `site.js`（新增）— 通道阶梯与调用层

**整文件内容就是 §0.1 的 `siteBase()`/`canSite()` + §0.2 的 `ApiError`/`requestJson`/`isWriteOutcomeUnknown`/`API_MSG`/`SITE_CHAT_MSG`/`sha256Hex`/`cid4`/`JY.askSite`**，一个函数不多写；文件末尾统一导出：

**整文件内容就是 §0.1 的 `siteBase()`/`canSite()` + §0.2 的 `ApiError`/`requestJson`/`isWriteOutcomeUnknown`/`API_MSG`/`SITE_CHAT_MSG`/`sha256Hex`/`cid4`/`JY.askSite`，v1.1 再加 §0.2 末段的 `askReview`/`askNoteList`/`askNotePublish`/`askNoteOff`/`askViews` 五个方法**，一个函数不多写；文件末尾统一导出：

```js
  JY.site = { siteBase: siteBase, canSite: canSite, ApiError: ApiError, requestJson: requestJson,
    isWriteOutcomeUnknown: isWriteOutcomeUnknown, API_MSG: API_MSG, sha256Hex: sha256Hex,
    cid4: cid4, askSite: askSite,
    askReview: askReview, askNoteList: askNoteList, askNotePublish: askNotePublish,
    askNoteOff: askNoteOff, askViews: askViews };        /* v1.1 追加这五行 */
  JY.askSite = askSite;      /* engine.js 只探测这一个名字 */
})(window.JY);
```

通道阶梯（`site.js` 只提供能力，何时调用由 `star.js` / `engine.js` 决定）：

```
cfg.offline → 本地引擎（L2/L3 本来就永不外发，engine.js 那道守卫一字不动）
否则 canSite() → site.js 的 askSite → 失败记账 → 有 BYOK(apiKey && llmOn!==false) → 浏览器直连服务商 → 失败 → 本地
```

`site.js` 里**没有任何 UI、没有任何 `jy.*` 读写** —— 存储与渲染都在 `star.js`（B3 / B7）。这样拆的价值：§0.3 的六条字面用例可以直接在 Node 里对 `site.js` 跑，不用起页面。

## B3 `star.js`（新增）— 数据层 `jy.star` 与留星流程

**`jy.star`**：`{id:<32hex>, pending:[{cid,body,sign,at,state}], mine:[{id,body,sign,day,state}], board:[{id,body,sign,pos,created_at}], boardAt, lastSign, seen:[], drew:[]}`；上限 board 240 / pending 20 / mine 100 / drew 80。`ownerH = SHA-256(id)` 只在请求里出现，不进导出。`KEY` 加 `star:'jy.star'`（`armNuke` 里按 `jy.` 前缀筛键那段自动覆盖，无需另改）；`CFG_DEFAULT` 加 `offline:false`、`siteBase:''`（连同 B8 ④ 的 `chatTimeout`/`chatSlices` 共四键，**四键同进 `collectSettings()` 的 return**，见对接 §2 第 15 条；在 app.js，见 B8 ④）；`function exportTxt()` 逐键枚举那段里插「—— 你挂的星（这些是公开的）——」，只导 `mine`+`pending`，**不导** `board`/`boardAt`/`seen`/`drew`/`id`。星星写入一律**存完读回验证**（`function save(k, v)` 是静默 catch，全站无 quota 兜底）。

留星流程（**v1.1 修订：入口只剩一处，见 B11**）：

入口原设计两处，v1.1 起**只保留粉碎机一处** —— 树洞回信终点改为挂「分享这条烦恼」便签入口（`#starBtn` 删除）：

1. ~~**树洞回信**~~ → **v1.1 删除**：`typer.render(holder, lines, function () {` 回调里那句 `$('#starBtn').hidden = …` 连同 `#starBtn` 这个按钮一起撤掉，该位置换成 `#noteShareBtn`（逻辑在 B11，仍沿用同一道危机守卫 `res.crisis || res.crisisLevel === 'L2' || res.crisisLevel === 'L3'` → 隐藏）。
2. **烦恼粉碎机**：`<button class="mini" id="healSaveBtn"` 旁加 `#healStarBtn`；监听加在 `$('#healSaveBtn').addEventListener('click',` 那一行旁边。粉碎机没有现成句子（`var lastShredMsg` 存的是罐头寄语）→ CTA 打开**自由输入**「有句话想留给下一个来的人吗？」，罐头语只作参考。`<p class="privacy">🔒 被粉碎的那句话不会被保存，也不会上传。` 这句**不动**（粉碎链路零 fetch）。

两步意图 + 审核：① 正文 ≤40、署名 ≤24（沿用工坊 `sign` 字段的 maxlength 惯例）；② 确认屏逐字显示**将被上传的全部内容**（正文、署名）并列明**不会上传**：你的烦恼、这封回信、本机 ID 原值；③ `POST /api/review`（只发那一句）→ 通过才 `POST /api/stars`；④ 退回：「这句话先不收进树上——<hint>。试试改成：「<rewrite>」。」原文留框内，另给「只留给自己看」→ `pending` 标 `local-only`；⑤ 限流人话用 §0.2 的 `rate_limited` 原句；⑥ 摘回旁直说：「这颗星是挂在**这个浏览器**里的。换手机、清掉浏览记录，就摘不回来了。」；⑦ PII 提醒一行。

## B4 `index.html` + `star.js` + `star.css` — 星星树面板：lobby panel，不做 scene

既有 `.panel.scene` 那组样式是 `position:fixed;inset:0` + 滚动锁 —— 一叠要滚的罐子塞进固定视口体验更差，还要动 `function buildScenes()`。工坊证明 lobby 只要 7 行 markup + 一段注入即可。

复用：`.kraft-wrap` / `.kraft` + `@keyframes unroll`（**卷轴本体已有**）、`hstring` / `hstar5` / `@keyframes hstarSway` / `hstarGlow`、`.jar-lamp` + `@keyframes jarGlow`、`.bg-tree` / `.trunk-grain` / `.branch`、`.stars` + `@keyframes twinkle`。克隆不重构。

三个坑：① `.hangstars` 在 day 主题下 `display:none`、`.hangstar.inner` 在窄屏隐藏 → 罐子**不依赖** `.hangstar` 本体；② scene 靠 `.panel.scene` 翻 `--sky-ink/--sky-mute`，lobby 改在 `.star-canvas` 自设这两个 token；③ **只用 `var(--*)`**（`applyTheme()` 会覆盖全部 token 并强制 night）；静止模式不改既有 style 块那份 `html.no-motion` 清单，由 `star.css` 自带覆盖段（B1 约束 5）。

交互：罐子 grid `repeat(auto-fill,minmax(84px,1fr))` → 点罐读星（照既有 `.modal` / `.modal-box` 骨架 + backdrop 点击关 + Escape）→「接住一颗星」避开 `drew` →「再换一张」→「我的星」筛选/摘回 →「挂一颗星」手动 → 空板只见种子并标注 → 离线/失败时标「上次连线的星」。

## B5 `index.html` — 文案诚实性（常驻小字，用户已选定；一律给原文 → 改后）

| 定位（搜索串） | 处理 |
|---|---|
| `<meta name="description" content="解忧杂货铺：多角色树洞、烦恼粉碎机、情绪盲盒。所有烦恼只留在你自己的浏览器里。">` | 结尾改「…；离线模式下，烦恼只留在你自己的浏览器里」 |
| `<p class="tip">回信由店内引擎生成，只在你这台设备上。想接自己的模型，点右上角 ⚙️。</p>` | 换成 `<p class="tip" id="engineTip"></p>`，由 `renderEngineTip()` 随 `cfg.offline` 出字：默认「回信会经过店内模型（我们的站点）生成，不保存你的烦恼；想只在本地跑，去 ⚙️ 开离线模式。」离线态「回信只在你这台设备上生成。」 |
| `<p class="modal-note">默认使用内置离线回信引擎。` | 改三态说明（内置默认 / 自己的 Key / 离线模式），**保留**「危机等级 L2 / L3 的信一律走本地，不发外部」那句 |
| `<div class="modal-status" id="cfgStatus"></div>` 之后 | 新增一节：`<div class="field-label">站点接口（内置模型用）</div>` + `#cfgSiteBase`（占位 `/functions/v1/app`）+ `#cfgSiteTest`「测一下」+ `#siteNote`「留空即用同域默认；本机双击打开时无法同步，请在站点域名下访问」。**与上面 BYOK 那个「接口地址」分开命名**，避免混淆 |
| `.switches` 内 `联网字体<small>` 那行之后 | 加 `<div class="switch-row"><span>离线模式<small>连我们的站点也不发，回信只在这台设备上生成</small></span><button class="tgl" id="cfgMotion"…>` 同款行（`id="cfgOffline" role="switch"`） |
| `解忧杂货铺 · 纯前端演示` | 改「前端 + 自家站点，无第三方中转」 |
| `树洞留痕 + 信箱 + 盲盒日历 + 你捏的身份 + 设置（不含 API Key）` | 补「你挂的星」 |
| `长按 0.8 秒，粉碎这台设备上的全部本地记录（所有 jy.* 键，包括 API Key）。不可撤销。` | 补「包括摘回身份，清空后树上那颗星就摘不回来了」 |
| `<p class="privacy">🔒 被粉碎的那句话不会被保存，也不会上传。` | **不动**，仍为真；限定句只在星星 tab 内另加 |

**v1.1 追加（便签墙与访客，全部由 `note.js` 注入，不改这三句原文）**

| 定位 | 处理 |
|---|---|
| 便签墙标题下 | 加一行常驻小字：「分享出去的是**这条烦恼本身**，会公开给其他来坐的人看，署名是店里发的代号，不是你。随时可以自己摘回来。换手机或清掉浏览记录后，就摘不回来了。」 |
| 分享确认屏（逐字屏） | 列明**将公开**：这条烦恼全文、店里发的代号、发布时间；列明**不会上传**：这封回信、你的人设、情绪标签、本机 ID 原值 |
| 首页 `#visitLine` 缺席时 | **整行不渲染**，不留空 `<p>`、不显示占位符 —— 宁可少一行小字，也不给一个假数字 |
| 「所有 jy.* 键」那句长按说明 | 已按 `jy.` 前缀自动覆盖新键，**文字不动**；只在星星那段补「包括摘回身份」的同理话术到便签墙文案里（上一行已含） |

## B7 `index.html` markup / `star.css` 类清单 / `data.js` 种子（星星树功能规格）

**面板 markup** —— 新增在 `id="panel-shop"` 那个 `<section class="panel">` 之后、`</main>` 之前（形状照抄工坊面板）：

```html
    <!-- ═══════════════ 6. 星星树 ═══════════════ -->
    <section class="panel" id="panel-star" role="tabpanel" aria-label="星星树">
      <div class="panel-head">
        <h2>星星树</h2>
        <p class="lead">有人被接住过，留了一句话在这儿。路过时接住一句，也可以挂一颗上去。</p>
      </div>
      <div class="star-bar">
        <button class="cta small" id="starDrawBtn" type="button">🌠 接住一颗星</button>
        <button class="mini" id="starMineBtn" type="button">🫙 我的星</button>
        <button class="mini" id="starHandBtn" type="button">✍️ 挂一颗星</button>
        <button class="mini" id="starSyncBtn" type="button">🔄 刷一下</button>
      </div>
      <p class="star-note" id="starNote"></p>
      <div class="star-canvas">
        <div class="star-sky" aria-hidden="true"></div>
        <div class="star-tree" aria-hidden="true"><span class="star-trunk"></span></div>
        <div class="star-grid" id="starGrid"></div>
      </div>
      <p class="sr-only" id="starSr" role="status" aria-live="polite"></p>
    </section>
```

**一个已定的实现取舍（免得执行时反复）**：`pos`（0–17）**不做绝对定位挂枝**。罐子实际排在 `#starGrid` 的响应式网格里（可读、可滚、窄屏不溢出），`pos` 只喂视觉错落与动画相位：`--tilt: (pos%6-2.5)*1.6deg`、`animation-delay: -pos*0.37s`；`--hue` 由 `body` 哈希取 38–52°。背景 `.star-tree` 是纯布景剪影。理由：18 个树枝槽位放不下 240 颗星，挂枝在窄屏必崩。

**star.css 类清单**（≈110 行，一律 `var(--*)`，自定义色只走 `--sky-ink/--sky-mute/--hue`）：
`.star-bar` `.star-note`（通道态）`.star-canvas`（自设 `--sky-ink/--sky-mute`）`.star-sky` `.star-tree/.star-trunk` `.star-grid` `.jar`（`.is-seed` 店里的存星 / `.is-mine` 你挂的 / `.is-off`）`.jar-lid/.jar-body/.jar-glow`（复用 `.jar-lamp` 的配方）`.jar-scroll`（复用 `.kraft/.kraft-wrap` + `@keyframes unroll`）`.star-pop/.star-pop-sign/.star-pop-meta` `.star-form/.star-count/.star-rewrite` `.badge-star` `.star-empty` + `@keyframes jarSway/starRise` → **新动画选择器补进 `html.no-motion` 清单**。

**`jy.star` 状态机**（写入一律「存完读回验证」）：

```
mine[i].state / pending[i].state：
  local-only  用户选了「只留给自己看」，或 crypto.subtle 缺失 → 永不外发
  pending     已点确认、结果未知（network_error / 5xx / 超时）→ 保留同一 cid，等补投，不自动生成新命令
  live        /api/stars 返回 id 且 status==='live' → 用 id 落到 mine，从 pending 移除
  off         摘回成功，或 /api/stars/off 返回 404（树上本就没有），或补投时 #3 回 status==='off'（这颗曾挂过、已被本机摘走 → 保持 off，绝不重新点亮）
补投时机：进星星 tab、window 'online'、点「刷一下」→ 串行逐个重放同一个 cid，成功一个再下一个
上限：board 240 / pending 20 / mine 100 / drew 80（超限丢最旧，不静默截断用户自己的话）
```

**点瓶读星**：`#starModal` 复用既有 `.modal` / `.modal-box` 骨架（含 backdrop 点击关 + Escape），内容 = 卷轴展开 + `body` + `—— sign` + `N 天前`；每条标明「店里的存星 / 陌生人挂的星」。

**种子 `JY.starSeeds`（24 条，`data.js` 增段）**，结构 `{body,sign,day,hue,sway}`：`day` 用于「N 天前」，`hue/sway` 只喂 CSS 变量。题材分配（考试的 / 社恐的 / 家庭的 / 睡眠的 / 前路的，各 4–5 条）。语气硬约束：已愈合口吻、≤40 字、不出现「你应该」、无手机号/QQ/学校名、24 条句式不重复、无客服腔（复用 `JY.LLM_HARD` 那份禁词）。示例 4 条：

```js
{ body: '我把那件丢脸的事讲出来了，天没塌。', sign: '晚到的人', day: 3 },
{ body: '复试被刷那天，我在图书馆哭了十分钟，然后去吃饭了。', sign: '第三年', day: 9 },
{ body: '原来"我不去了"这四个字，是可以直接说的。', sign: '不爱接电话的人', day: 17 },
{ body: '凌晨四点没睡着，我原谅了自己一次。', sign: '夜班选手', day: 26 }
```
空板/离线时只渲染这 24 条并标注「店里的存星」；真实 `board` 到达后混排，种子排末尾且用 `.is-seed` 与真星可区分。

## B8 `engine.js` / `app.js` — 内置模型通道接线（6 处外科改动，逐处给原文 → 改后）

**① `engine.js` — `JY.engine = {` 导出对象内加一行**

```js
    systemPrompt: systemPrompt,          /* 供 JY.askSite 复用，别复制提示词 */
```

**② `engine.js` — `function ask(text, personaId, moodId, cfg)`：L2/L3 守卫（`if (sig.level === 'L2' || sig.level === 'L3' || isCrisis(` 那段）一字不动，在它之后、`if (cfg && cfg.apiKey && cfg.llmOn !== false) {` 之前插入**

```js
    /* 内置模型：地址与 Key 都在服务端，浏览器只发 messages */
    if (typeof JY.askSite === 'function') {
      return JY.askSite(text, persona, moodId).catch(function () {
        if (cfg && cfg.apiKey && cfg.llmOn !== false) {
          return askRemote(text, persona, moodId, cfg).catch(function () {
            var r = buildLocal(text, persona, moodId); r.fallback = true; return r;
          });
        }
        var r2 = buildLocal(text, persona, moodId); r2.fallback = true; return r2;
      });
    }
```
`JY.askSite` 内部自检（`siteBase()` 为空 / `cfg.offline` / 无 crypto）→ 立即 reject，所以离线态与 `file://` 下这条分支自动落到原逻辑，行为与今天完全一致。

**③ `app.js` — 信件徽章 `var badge = res.remote ?`**：站点回信 `remote` 也为真，不改就会被标成「已接入你的模型」，必须加优先分支

```js
    var badge = res.engine === 'site' ? '<span class="badge-remote">店内模型回的信</span>'
      : res.remote ? '<span class="badge-remote">已接入你的模型</span>'
      : res.fallback ? '<span class="badge-remote">接口没通，先用店内引擎接住你</span>' : '';
```
`function record(text, res)` 不动：站点回信记 `source:'remote'` 仍为真。

**④ `app.js` — `var CFG_DEFAULT = { provider: 'deepseek'` 加四键**：`offline: false, siteBase: '', chatTimeout: 20000, chatSlices: 4` —— `loadCfg()` 按 `CFG_DEFAULT` 的键拷默认值，加了就自动兼容旧配置。`chatTimeout`/`chatSlices` 是给 A10 留的**免改码旋钮**（Stage C 实测后只动这两个值），不在设置面板里露出输入框。

**⑤ `app.js` — `function collectSettings()` 的 return 对象必须同步加两键**（保存时 `setCfg` 整体重建，漏了就静默丢失）：

```js
      offline: cfg.offline === true,
      siteBase: ($('#cfgSiteBase') ? $('#cfgSiteBase').value.trim() : '')
```
并在 `function syncSettingUI()` 末尾回填：`$('#cfgSiteBase').value = cfg.siteBase || '';` + `$('#cfgOffline').setAttribute('aria-checked', String(cfg.offline === true));` + 刷新 `#siteNote` / `#engineTip`；`initSettings()` 里给 `#cfgSiteTest` 挂监听（打一次 `GET <base>/api/health`，超时 4s，只写 `#siteNote`）。

**⑥ `app.js` — 其余四处小改**

| 定位 | 加什么 |
|---|---|
| `var KEY = {` | `star: 'jy.star',` |
| `<button class="tab" role="tab" aria-selected="false" data-tab="shop">` | 之前插 `<button class="tab" role="tab" aria-selected="false" data-tab="star"><span>🌟</span>星星树</button>`（无 `data-scene`） |
| `if (id === 'shred') renderShredStats();`（`activateTab` 内） | 之后加 `if (id === 'star') { if (JY.starRefresh) JY.starRefresh(); }` |
| `if (JY.shopInit) JY.shopInit();`（boot 尾） | 之后加 `if (JY.starInit) JY.starInit();` |

## B9 `dev/` — 前端自带的 mock（不阻塞等后端）

`dev/mock-api.mjs`（~60 行，Node）按 §0.3 字面实现**十条**路由 + 假数据（v1.1 加 #7–#10 四条；`askViews` 的 mock 要**真的按 `ownerH` 存当天序号**，否则前端那行小字测不出幂等），`dev/serve.mjs` 同域托管 HTML 与 `/functions/v1/app`；前端代码从第一天就走真实 URL，后端就绪后**只换托管进程、不改前端一行**。mock 面板顶部标「本地模拟」，避免把假数据当真星或真访客数。

## B10 装配与回归（多文件 → 单文件）

开发期间**不要**手工往单文件里改：单文件是装配产物，只由装配脚本生成，改动一律回到源文件。

1. **装配顺序**（B1 约束 6）：`<style>` 段 = 既有 style → `star.css` → `note.css`；`<script>` 段 = `data.js` → `engine.js` → `app.js` → `shop.js` → `site.js` → `star.js` → `note.js`。每块首行 banner 保留，装配后能 grep。
2. **装配后自检**（每条都要过）：
   - banner 齐全：`grep -c '==== S. STAR' index.html` / `'==== S. SITE'` / `'==== S. STAR.CSS'` / `'==== S. NOTE'` / `'==== S. NOTE.CSS'` 各 ≥1；
   - 无裸 Key：`grep -RIn "sk-" .` 零命中；`grep -In 'localStorage' dev/ | grep -i key` 零命中；
   - `exportTxt` 产物里无 32hex、无 `sk-`、无 `siteBase`；**v1.1 加一条**：导出不含 `jy.note.wall`（别人的便签）与 `jy.visit`（只是个序号，无意义且会被误读成统计）；
   - tab 数 = 6，`#panel-star` 与第 6 个 `role="tab"` 一一对应（便签墙**不加第 7 个 tab**）。
3. **回归矩阵**（每阶段跑一遍，`file://` 与 `dev/serve.mjs` 两种打开方式各一次）：离线开关、`file://` 只读降级、L2/L3 零 fetch、挂星→摘回→`cid` 补投、三主题 + 夜/日可读、`html.no-motion` 下 `getAnimations().length === 0`、纯键盘走完 6 tab。
4. **交付给 Stage C 的形态**：单文件 HTML + `dev/` 留在仓库不上传；`webDirectory` 放装配产物（或 `index.html` + 静态资源，取决于对方的装配脚本产出）。

## B11 `note.js`（新增，v1.1）— 树洞 tab 内的「今日便签墙」

**位置与边界**：便签墙**不是第 7 个 tab**，它注入在**树洞 tab（`#panel-hollow`）尾部** —— 用户刚写完烦恼、刚被接住，那一刻才有分享冲动；放在星星 tab 里就变成"先去装饰一棵树，再决定要不要说话"。锚点：`<div class="hollow-grid">` 那个 grid 闭合之后、`</section>` 之前，插入 `<section class="note-wall" id="noteWall">` 作为 `#panel-hollow` 的**直接子元素**（`.panel.scene > * { position:relative; z-index:2 }` 会自动生效，不用另写层叠）。`#panel-hollow` 是 `.panel.scene`（`position:fixed;inset:0;overflow-y:auto`）—— **面板自身可滚**，所以 60 张纸片纵向排下去没问题，这与 B4 里"罐子别塞进固定视口"不矛盾：墙走文档流，不做绝对定位。文件仍是 `(function (JY) { … })(window.JY);` + banner `/* ==== S. NOTE ==== */`，装配在 `star.js` 之后；样式在 `note.css`（banner `/* ==== S. NOTE.CSS ==== */`）。

**v1.1 前置小改（`app.js`，一处收口）**：本机 ID 从 `jy.star.id` 上移到 `jy.uid`，由 app.js 导出 —— 访客计数也要用它，而 app.js 不能依赖 star.js：

```js
  var KEY = { …, star: 'jy.star', note: 'jy.note', visit: 'jy.visit', uid: 'jy.uid' };
  /* JY.app 导出里加：uid() 取/建 32hex（存完读回验证），ownerH() = sha256Hex(uid())，'' 表示不发布 */
  uid: function () { var id = load(KEY.uid, ''); if (!id) { id = rnd32(); save(KEY.uid, id); if (load(KEY.uid, '') !== id) return ''; } return id; },
  ownerH: function () { return (window.crypto && crypto.subtle) ? sha256Hex(uid()) : Promise.resolve(''); }
```

`rnd32()` 复用 app.js 既有的随机串工具（没有就 `crypto.getRandomValues` 拼 32hex，别引依赖）。`sha256Hex` 住在 `site.js`，app.js 里保留一份等价私有实现即可 —— **只有这一处允许重复**（它是 6 行的纯工具，跨文件引 `JY.site` 会让 app.js 反向依赖通道层）。

**数据层 `jy.note`**：`{ pending:[{cid,body,at,state}], mine:[{id,body,alias,day,state}], wall:[{id,body,alias,created_at}], wallAt }`；上限 wall 60 / pending 20 / mine 100。状态机与 `jy.star` 完全同构（`local-only` / `pending` / `live` / `off`，同 `cid` 串行补投，写入一律存完读回）；`#3` 的 `status==='off'` 教训同样适用（重放回 `status:'off'` → 保持 off，不点亮）。`exportTxt` 只导 `mine` + `pending`，**不导** `wall`/`wallAt`。

**入口（替换原树洞挂星位）**：`typer.render(holder, lines, function () {` 回调里那一行改为控制分享按钮，`#starBtn` 整件删除；`#noteShareBtn` 是 `<div class="letter-actions" id="letterActions">` 里 `id="copyBtn"` 之后的 `class="mini"` 兄弟：`📃 把这条烦恼留给下一个人`。危机守卫与挂星同源：`!!(res.crisis || res.crisisLevel === 'L2' || res.crisisLevel === 'L3')` → 隐藏。

**两步确认（内容关比星星更重，因为这次上传的是烦恼本身）**：

1. 编辑框：原文预填**这条烦恼的原话**（可改可删），计数器 `…/300` 按码点计（`Array.from(text).length`，与后端 `chars()` 同口径），允许换行分段；`maxlength` 300。
2. 确认屏**逐字显示将被上传的全部内容** = 这条便签正文；并逐条列明**不会上传**：这封回信、你的人设、情绪标签、本机 ID 原值（只上传它的 SHA-256）、你的昵称/署名（**没有这个字段**，公开时显示店里发的匿名代号）。加一句常驻：「发出去之后，任何打开这个页面的人都能看到这段文字。」
3. `askReview(text, 'note')` → 通过才 `askNotePublish({body, ownerH, cid})`；退回话术：「这句话先不贴到墙上——<hint>」+「试试改成：「<rewrite>」」+「只留给自己」；`hint`/`rewrite` **必须走 `business` 通道取返回值**（抛出即丢字段）。
4. 成功响应里的 `alias` 存进 `mine[]` 并立即渲染这张（标 `.is-mine` +「摘回来」）——**前端绝不自己编代号**。
5. 限流人话：「今天你已经分享过一次烦恼了，明天再来坐坐。」（`API_MSG.rate_limited` 的 note 语境覆盖，走 `messages` 参数，不加新码）。

**墙渲染**：`wall` 按 `created_at` 新→旧排；每条显示 `body`（超 4 行折叠，尾部「展开读完」按钮，展开后不再折回本次会话）+ `alias` + `N 小时前/天前`（用 `wallAt` 做时钟，离线时标「上次连线时的墙」）；`mine[]` 里 `state==='live'` 的那几条置顶并标 `.is-mine`。空墙文案：「今天还没有人留下话。」——**不留假数据**（星星那侧有种子，是因为种子被明确标成「店里的存星」；便签的种子会被读成"别人真的分享过"，所以不给）。

**API_MSG 增补（note 语境，走 `messages` 覆盖，不动码集）**：`not_found` →「这条便签已经不在墙上了 —— 可能已经被你自己摘走了。」；`rate_limited` → 上面那句；`invalid_input` →「这段先不收 —— 超过 300 字，或者带了控制字符。」

## B12 `index.html` + `app.js`（v1.1）— 首屏访客行

**markup**：首页 `<p class="tip" id="engineTip"></p>` 之后（或 `#panel-hole` 那句 lead 之后，二者取其一，**只出现一处**）插一行：

```html
      <p class="visit" id="visitLine" hidden></p>
```

**取数（`visitInit()`，住在 `note.js` 里导出为 `JY.visitInit`，由 boot 调）**：

```js
function visitInit() {
  if (!JY.site || !JY.site.canSite()) return;              /* 离线开关 / file:// → 不发请求，整行留 hidden */
  var v = JY.app.load(JY.app.KEY.visit, null);
  var today = dayKey();                                     /* Asia/Shanghai 的 YYYY-MM-DD，与服务端同口径 */
  if (v && v.day === today && v.seq > 0) return paint(v.seq);   /* 当日命中缓存：零请求 */
  JY.app.ownerH().then(function (h) {
    if (!h) return;
    return JY.site.askViews(h).then(function (d) {
      if (d && d.ok && d.seq > 0) { JY.app.save(JY.app.KEY.visit, { day: d.day, seq: d.seq }); paint(d.seq); }
    });
  }).catch(function () { /* 失败静默：那一行本来就该不出现，不报错、不编数 */ });
}
function paint(seq) { var el = document.querySelector('#visitLine'); if (el) { el.textContent = line(seq); el.hidden = false; } }
function line(seq) { var h = new Date().getHours();
  return (h < 5 ? '凌晨' : h < 11 ? '上午' : h < 13 ? '中午' : h < 18 ? '下午' : '晚上') + '，你是第 ' + seq + ' 位来坐坐的客人。'; }
```

**三条硬约束**：① **失败即隐藏** —— 任何非 `ok`、超时、离线、`file://` 都不渲染这一行，**绝不显示 1、不显示「—」、不缓存一个猜的数**（这是全站唯一一处会显示服务端统计的地方，编一个数字就等于说谎）；② 每浏览器每日一次（缓存 `jy.visit={day,seq}`，跨天才重打；`day` 由**服务端**给出，前端不用自己的时钟决定归属哪一天，只用它做缓存键）；③ `dayKey()` 与时段词都用本地时间，但序号来自服务端 —— 时段词只是措辞，不参与任何计数语义。

**`note.css` 里加**：`.visit { font-size: 12px; opacity: .72; letter-spacing: .02em; }` + `.note-*` 一组（`.note-wall/.note-card/.is-mine/.note-fold/.note-form/.note-count/.note-alias/.note-empty/.badge-note`），全部 `var(--*)`，静止态覆盖段自带。

**验证四条**：① Network 里 `POST /api/views` 一天最多出现一次（刷新第二次应零请求）；② 断网打开首页 → 那一行不存在且控制台无错误；③ 手动把 `jy.visit` 的 `day` 改成昨天 → 刷新后重新请求并覆盖；④ 导出文本里搜不到 `visit` 与 `note.wall`。

---

## 阶段

**A 轨（本机实施；后端会话执行、本会话验收）**

| # | 内容 | 验证 |
|---|---|---|
| A-1 | `schema.sql`（**已落盘**）+ `functions/index.ts`/`routes.mjs`/`auth.mjs`：health/list/publish/off 四条 | `deno check` 通过；假依赖下 curl 四条路由 |
| A-2 | `limiter` + `moderate` + `upstream` + `/api/chat` 钉死上游 + `dev/check.mjs` 十条 | 后端会话跑并交报告（A7.1），本会话比对报告 + 抽查（A9） |
| A-3 | `BACKEND_NOTES.md`：契约 v1.0、路由清单、§0.3 四字段占位、Stage C 清单（**已交付；v1.1 由 A-7 升版**） | A9 五项抽查全过 |
| **A-4（v1.1）** | `schema.sql` 追加 `app.notes` + `app.jy_views`（既有 `app.stars` 一字不动） | 新表建得起、老表结构 diff 为零 |
| **A-5（v1.1）** | `routes.mjs` 的 #7–#10 + `noteFields()`（放行 `\n`）+ `exactKeys` 拒 `sign` | §0.3 第 7–10 条字面逐条对拼（含带 `sign` → 400、含换行 → 200） |
| **A-6（v1.1）** | `moderate.mjs` 拆 `judgeStarNote`/`judgeNoteShare` + 新文件 `alias.mjs` + `/api/review` 的 `kind` | 断言 ⑭⑲ 过：同一句"我今天真的撑不住了"挂星被拒、分享放行 |
| **A-7（v1.1）** | `limiter.mjs` 的 `note`/`views`/`viewsGlobal` 三桶 + `dev/check.mjs` ⑪–⑳ + `BACKEND_NOTES.md` 升 v1.1 + **A7.1 那份验收报告写进 `BACKEND_NOTES.md`** | 后端会话自跑：**①–⑳ 全 PASS、退出码 0**；本会话只做报告比对 + 禁止项抽查（A9） |
| **A-8（v1.2）** | **A11 全套防刷**：`jy_config` 建表 + `cfgValue()` 总开关 + `chatOwner`/`chatBudget` 两桶 + Origin 门 + 本地规则层先过（A11.3） | 断言 ㉖–㉛ 过；预算耗尽时假 upstream 计数不涨 |
| **A-9（v1.2，Stage C 前置）** | **A10 时限**：先落 A10.2 三件（deadline-aware / `CHAT_MAX_TOKENS` 420 / 前端 `chatTimeout`）→ 部署测试站跑 `dev/probe.mjs` 出 `SYNC_LIMIT_SECONDS` → 判定式不过才实现 A10.3 的 `slice` | 断言 ㉑–㉕ 过；`BACKEND_NOTES.md` 顶部 `SYNC_LIMIT_SECONDS` / `STREAM_OK` / `CHAT_P95_MS` **有实测数字**（留空 = 本项未完成） |

**B 轨（写进前端方案文档，由对方 Qoder 在其源码上执行）**

| # | 内容 | 验证 |
|---|---|---|
| B-1 | 新增 `star.css` / `site.js` / `star.js` 空壳 + `index.html` 第 6 tab + `#panel-star` + `app.js` 的 `KEY.star`/`CFG_DEFAULT` 两键 | 6 tab 可切无报错；离线态与今天行为一致 |
| B-2 | `data.js` 的 `JY.starSeeds` 24 条 + `star.css`/`star.js` 树/罐/卷轴 + 点瓶 + 接星 | 夜/日 + 3 自定义主题可读；`html.no-motion` 下 `getAnimations().length===0` |
| B-3 | `site.js` 整件（§0.1 + §0.2）+ §B8 全 6 条 + `index.html` 的 `#cfgOffline`/`#cfgSiteBase`/`#cfgSiteTest`/`#engineTip` + B9 mock | 投一封信 = 恰好 1 个 `<base>/api/chat`；BYOK 请求不经本站；离线模式 fetch 计数 0；`file://` 打开时板只读且无请求；徽章三态各出对字 |
| B-4 | `star.js` 留星两步 + 审核退回；`index.html` 两处入口 | 接受/退回各一次（含带手机号的注），退回时原文仍在框内 |
| B-5 | `star.js` 共享板同步 + 降级 + `cid` 幂等补投 + `app.js` 引擎徽章 | 断网挂一颗 → 恢复 → 同 `cid` 补投且不重复 |
| B-6 | `star.js` 摘回/我的星 + `index.html` 文案逐条 + 主题/移动/无障碍 + `exportTxt` 星段 | 纯键盘走完 6 tab + 读星；导出无 32hex、无 `sk-` |
| B-7 | **与后端契约对拼**：前端把 mock 换成后端本机 `dev/function-local.ts` 起的真服务 | §0.3 **十条**逐条打通，无契约漂移 |
| **B-8（v1.1）** | 删树洞挂星入口（`#starBtn` 及其 `hidden` 那行）+ `app.js` 的 `jy.uid`/`JY.app.uid()`/`ownerH()` 收口 + `KEY.note`/`KEY.visit` | 树洞回信终点已无「挂一颗星」，星星 tab 仍可挂星 |
| **B-9（v1.1）** | `note.js` 分享两步 + `askReview('note')` 的 `business` 通道 + 审核退回渲染 | 带手机号 → 屏上出现 hint/rewrite 且原文未丢；L2/L3 → 入口不出现 |
| **B-10（v1.1）** | 便签墙渲染（折叠/展开、`.is-mine`、摘回、pending 补投）+ `note.css` | 断网分享 → 一条 pending；恢复后同 `cid` 补投且墙上只有一张 |
| **B-11（v1.1）** | `#visitLine` + `visitInit()`（缓存、时段词、失败隐藏） | 二次打开零请求；断网时该行不存在；导出无 visit 键 |
| **B-12（v1.2，条件项）** | `site.js` 的 `askSite` 改成 A10.3 的 `step(n)` 续写循环 + `CFG_DEFAULT.chatTimeout`/`chatSlices`（**仅当 A-9 判定式不过才做**；`engine.js`/`app.js` 一字不动） | 两片拼接结果与单片同形；改 `chatTimeout` 立即生效（同进 `CFG_DEFAULT` 与 `collectSettings()`） |

**C 轨（待用户确认后由本机执行）**：合并上站，清单见 A8。

## 验证（合并后门到门）

| | 站点可达 | 站点不可达 |
|---|---|---|
| 默认 | 内置模型回信；真共享板；可发布 | 有 BYOK 走 BYOK，否则本地；板标「上次连线的星」；发布落 `pending` |
| 离线模式 | **零 fetch** | 零 fetch |

前端可证伪断言：① 默认+联网投 L2/L3 时 `fetch` 计数为 0（回信与分享入口都关掉）；② 挂星请求体只有 `{body,sign,ownerH,cid}`（看 payload）；③ review 请求体搜不到烦恼原文 —— **v1.1 限定**：`kind` 缺省或 `'star'` 时必须搜不到；`kind:'note'` 那一次**允许**是这条烦恼原文（用户刚在确认屏上逐字看过它），但请求体里仍然只能有 `body`+`kind` 两个键，且**绝不**带这封回信、人设、情绪、本机 ID 原值；④ 全文 grep 无 `sk-`/Key 常量，导出无 Key；⑤ 空板只见种子；⑥ 离线模式星星树仍可读缓存/种子；**v1.1 新增**：⑦ 未点「分享」的整个会话里，`/api/notes` 请求数为 0；⑧ `POST /api/notes` 请求体里没有 `sign` 键、没有回信文本；⑨ 墙上任意一张的 `alias` 与用户任何输入框的内容都不相同（代号来自服务端）；⑩ `POST /api/views` 同一天最多出现一次，且断网时首页那一行**不存在**（不是显示 0 或占位符）；⑪ 导出文本搜不到 `wall` 里别人的便签、搜不到 `visit`。后端断言见 A7 二十条 + A10.5 五条 + A11.6 六条（共 31 条）+ A9 五项抽查。**A10/A11 的门到门口径**：把 `chatBudget` 临时调成 3 跑满 → 页面必须**照常出信**（走本地引擎、徽章仍是本地态、控制台无红字），这是"被刷 = 降级而非瘫痪"的唯一验收证据；`dev/probe.mjs` 的三个数字没填进 `BACKEND_NOTES.md` 之前，Stage C 不算完成。

**本节两条挂账已于 2026-11-25 线上结清（见 A13.3）**：① 探针四字段已回填 `BACKEND_NOTES.md` §0（`SYNC_LIMIT_SECONDS=45` / `STREAM_OK=yes` / `CHAT_P50_MS=1132` / `CHAT_P95_MS=1792`）→ Stage C 的前置动作完成；② 真前端页面（2,823,792 B）已上测试站并对十条路由逐条取真实字面。**门到门跑完后对以上断言的实测校正**：
- ②③⑧⑨⑩ 五条**线上直接证真**（挂星/摘回体只有四键、他人摘回 404、两种 `kind` 各按预期、`alias` 与用户输入不同源、`/api/views` 同日第二次刷新零请求且幂等回原 `seq`）。
- ①④⑦⑪ 四条**由代码路径 + 导出全文拦截取证**（拦截 `URL.createObjectURL` 读导出文本：无 `sk-`、无 Key、无 `owner_h` 原值、无 L3 原话）。
- ⑥「离线模式零 fetch」**判定为不成立**：站内通道确实全停（`siteBase()` 拒绝），但 BYOK 分支没有 `cfg.offline` 守卫 → 本机存过 Key 时离线仍会把原文直发第三方服务商（前端待修 ③，见《前端方案》B13）。**本节表格第 2 行的「零 fetch」在修好这条之前不能对客承诺。**
- 「`chatBudget` 调成 3 跑满」这条**未在线上重跑**（不改生产配置做破坏性实验），等价证据是三级回落链实测：坏 `siteBase` → `#6` 404 → BYOK 401 → 本地引擎照常出信、控制台零红字。

## 风险与代价

1. **默认走内置模型** = 陌生访客的 L0/L1 烦恼都过我们的后端再出境。用户选了常驻小字而非确认屏，告知强度可接受，但上站前必须再认一次这一步的合规重量。
2. `/api/chat` 是花我们 Key 的公开端点：**已在 A11 拆成"损失封顶 + 被刷即降级"**（owner/IP/全局/日预算四层 + `jy_config` kill switch + 撤 Secret 兜底）。**承认挡不住铁了心的攻击者**（`ownerH`、Origin 全可伪造），做的是"最坏损失有上界、演示当天仍然能用"。
3. `ownerH` 不是可信身份：换本机 ID 即可绕日限；摘回是能力校验，别把它写成防滥用机制 —— 正因为如此 A11 才把**日预算**而不是 ownerH 当作最后一道闸。
4. 审核在客户端与服务端各跑一次 → 成本翻倍；已限定客户端只在发布前跑那一次；A11.3 的本地规则层再降一个量级。
5. 函数同步时限~~**至今是未知数**~~ → **2026-11-25 线上实测已收口：45 秒**（sleep 45 秒档 200、60 秒档网关 504），`CHAT_P95_MS=1792` → 判定式 `1792+5000 ≤ 45×1000` 成立 → A10.3 的 `slice` 续写不实现是正确处置、契约保持 v1.1。A10.2 的 deadline-aware 与 `CHAT_MAX_TOKENS` 收紧已落；「任务表 + 轮询」仍按原决定否决（会把烦恼原文写进库、破红线①）。
6. 静默 `save()` + 无 quota 兜底：星星写入一律读回验证，失败先砍 `board` 缓存再试一次。
7. ~~2.75 MB 单文件（含两行 base64 音频）打进 `webDirectory` 是否触顶，Stage C 现场看~~ → **已结清**：2026-11-25 真前端 `dist/index.html` 2,823,792 B 发布成功、页面正常渲染并跑完十条路由，**不触顶、音频不必外链**。
8. 超范围：`activateTab` 无 hash 状态、tab 无 roving tabindex，「分享某一颗星」这轮做不到。
9. **两轨分离的新风险**：B 轨在对方机器落地，A 轨在本机落地，契约只能靠 §0/§0.3 字面样例对齐。因此 §0 变更必须**同时改两份文档 + 计划文件**并升契约版本号；任何一方单方面改字段名视为违约。
10. B 轨不再经本机验证：文档里给的锚点串若与对方源码不完全一致，对方按「同一个函数 / 同一个元素」为准，别硬找字符串。

**v1.1 新增风险**

11. **烦恼原文第一次真的离开本机**：红线① 从「永不」改成「默认永不 + 显式分享例外」，靠三道闸兜住（逐字确认屏 → 服务端审核 → 作者可摘回），但页面早先那句「所有烦恼只留在你自己的浏览器里」已经改口径，**上站前必须再读一遍 B5 那张表**，确认没有第二处残留旧承诺。
12. **两套审核判定会漂**：`judgeStarNote` 与 `judgeNoteShare` 一旦有人图省事共用回同一份，症状是"分享出去的全被拒"或"该拒的 PII 上了墙"。⑭⑲ 两条断言就是钉这个的，改判定必须同时跑这两条。
13. **公开痛苦的可撤回性**：`app.notes` 不物理删（与星星同口径），意味着摘回后那句话仍在库里、只是不可见。真做删除要单独走一次迁移，且会破坏 `#8` 的幂等重放语义 —— 本轮不动，但对外文案要说"摘回"而不是"删除"。
14. **访客序号是公开可写的放大面**：`/api/views` 是匿名 POST，`ownerH` 自造即可占一个新序号（把数字推高）。这不是漏洞而是设计取舍（`ownerH` 从来不是身份），但**对外文案不能写成"今天来了 N 个人"** —— 它是"第 N 位客人"的店内气氛，不是统计。日预算 5,000 与 `viewsGlobal` 桶兜住成本。
15. **`pos` 与 `alias` 都是稳定哈希**：同一 owner 的连发便签可能拿到相邻代号（观感上"同一个人"）—— 可接受；若嫌重复，把 `cid` 换成随机 UUID 作种子（`aliasFor(owner_h + '|' + cid)` 已是这个写法，`cid` 每次新生成即天然散开）。
16. **`file://` 下便签墙与访客行双双消失**：这是 §0.1 第 3 级的既定行为，回归测试时别把它当成 bug 修掉。

**2026-11-25 线上门到门实测新增风险（三条都是"承诺与实际行为不符"，均在前端、零契约变化）**

17. **危机词表召回不足，比闸门失效更危险**：含蓄表达（"要是睡着不再醒来就好了""我把东西都分给别人了，想好了"）当前判 **L0** → 照发模型、照落本机留痕、照进导出。用户看到的是一封正常的信，我们记录的是一条本该走热线的话。**上线前必修**，且只能在前端词表层修 —— 后端不参与危机判定，也不该参与（那会把原话再送一遍）。命中之后的闸门处置本身完全正确，缺的是召回率。
18. **「离线模式」当前只关站内、不关 BYOK**：`askSite()` 按契约 reject 正好把控制流交给了 BYOK 分支，而那条分支没判 `cfg.offline` → 本机存过 Key 时打开离线开关仍会把烦恼原文直发第三方服务商。**这是三条里最重的一条**：用户正是为了"不出本机"才打开它。修法一行守卫。
19. **红线①「人设、情绪默认永不入请求」在回信通道上是破的**：`#6` 的 `system` 带角色名与人设描述、`user` 带情绪标签。内置人设无妨（本就是公开文案），**自捏人设的 `blurb` 是用户写的原创文本**。要么收敛前端组装（推荐），要么改红线口径并升契约版本 —— **不能维持现状又留着那句承诺**。
20. **L3（按 IP 限流）在线上恒不生效**：Gateway 不透传 `x-forwarded-for`，只给 `x-real-ip` → 现网 `ipHash()` 拿不到值。这不影响功能，但意味着 A11 五层闸**线上实际只跑四层**。改取头 = 改限流行为，需单开一轮并补断言，待用户点头。

## Critical Files

- 本机（A 轨实施 + 验收）：`D:\解忧杂货铺\schema.sql`（已落盘）、`functions\*`、`dev\*`、`BACKEND_NOTES.md`
- 本机（交付物，只写文档）：[解忧杂货铺-前端方案.md](file:///D:/解忧杂货铺/解忧杂货铺-前端方案.md)、[解忧杂货铺-后端方案.md](file:///D:/解忧杂货铺/解忧杂货铺-后端方案.md)
- 本机（不再改动，仅作 B 轨参考基线）：[解忧杂货铺-回2.html](file:///D:/解忧杂货铺/解忧杂货铺-回2.html) —— 备份在 `C:\Users\lizih\AppData\Local\Temp\jy-backup\回2.pre-star.html`
- 参考实现（只读）：`C:\Users\lizih\AppData\Local\Programs\Qoder CN\resources\extensions\qoder.sites\dist\plugin\skills\sites-building\` —— `references/functions.md`、`references/function-backend.md`、`assets/function-backend/`、`assets/user-context/auth.mjs`、`assets/database-react/api.ts`、`assets/application-auth/password/functions/limiter.mjs`
- 对照：[修改方案.md](file:///D:/解忧杂货铺/修改方案.md)、[星星树方案.md](file:///D:/解忧杂货铺/星星树方案.md)、[解忧杂货铺-回1.html](file:///D:/解忧杂货铺/解忧杂货铺-回1.html)

## A14 人设风格回信 × 人设工坊联动（2026-11-26 · 本机已实施 · 契约升 **v1.2**）

**需求**：多角色树洞的回信要按用户可选人设的风格回，并与人设工坊联动，让用户真能收到「自己捏的人」回的信；同时把 2026-11-25 门到门实测出的六条前端待修（B13 ①–⑥）并入同一轮交付。

**用户已定决策（本节目的边界，不再重开）**：① 风格注入 = **全样本出境**（不加档位开关、不加逐人设退出开关，只写清披露）；② 工坊 AI 接店内模型但**单独限次**；③ B13 六条与新功能**同一轮一次交付**；④ `chatBudget` **600 → 400/日**；⑤ `ownerH` 本轮不碰补发，登记为 v1.2 待办 T1；⑥ 不加隐私退出开关。

**根因（已核源码）**：本地引擎 `buildCore()` 用人设驱动四件事（模板分派、`pick(p.open/adviceLead/close/sign)`、`personaFlavor`/`p.flavor`、`p.empathy[mood]`），而模型通道的 `systemPrompt(persona)` **只吃 `name/title/blurb/sign`** —— 工坊 `genPersona()` 产出的 `open/empathy/adviceLead/close/flavor/desc` 在模型通道整段被丢弃，自捏的人在店内模型与 BYOK 下都退化成「只有名字和署名不一样」。**修法在前端**（把样本装进 `system`），**后端零内文改动**：`chatPayload()` 本就逐字透传 `messages`、只在**末尾**追加 `HARD_SYSTEM` —— 这条现由新断言 ㉞/㉞b 钉住。

### A14 后端实施（本机，已完成）

| # | 文件 | 改动 |
|---|---|---|
| 1 | `functions/routes.mjs` | `chatPayload()` 顶层字段集从 `fieldKeys(payload,['messages'],['ownerH'])` 扩到 `[…,['ownerH','kind']]`；`kind` 只收 `'letter'\|'workshop'`（缺省 `letter`，未知值 400 `invalid_input`，与 `#5` 同一风格）；`kind==='workshop'` 扣 `workshopBudget`、否则扣 `chatBudget`，**都在出网之前扣**（A11.2 闸序不变）；`messages` 上方注释由「不出现人设/情绪」改为「内容由前端按人设与风格样本组装，后端不解析、不留存、不审计其语义」 |
| 2 | `functions/limiter.mjs` | `LIMITS`：`chatBudget` **600 → 400/日**；新增 **`workshopBudget: 30/日`**；`chat 120/时`（无消费点）、`chatOwner 12/时`、`chatIp 30/时` 三键不动 |
| 3 | `schema.sql` | **不动**（五表无 chat 列，列的缺席仍是设计） |
| 4 | `dev/check.mjs` | ㉖ 改「第 401 次 429、外呼 400」；新增 ㉜/㉜b（工坊桶与回信桶互不挤占）、㉝/㉝b（未知 `kind` → 400 且零外呼；不带 `kind` 与 `kind:'letter'` 两次出网请求体**逐字节相同且不含 `kind`**）、㉞/㉞b（前端 `system` 原样出境 + `HARD_SYSTEM` 恒末位） |
| 5 | `dev/http-contract.mjs` | `#6` 样例补 `kind` 两支（缺省 `letter` / `workshop`） |

**刻意未动**：`HARD_SYSTEM`、`CHAT_MAX_TOKENS=420`、`CHAT_TEMPERATURE=0.7`、`UPSTREAM_*` 与出网超时 22 s、十条路由形状、14 码错误码闭集、五张表。动了前四项任一就要重跑 A10.1 实测并破 ㉕c/㉚b。

**验收（七项报告见 `BACKEND_NOTES.md` §8）**：`node dev/syntax-check.mjs` **16/16**、`node dev/check.mjs` **110/110**、`node dev/http-contract.mjs` **32/32**，退出码全 **0**；㉚c 单列 **NOT-RUN**（需真部署，不计入通过）；`grep -RIn "sk-" functions dev schema.sql` 空结果；`dist/index.html` SHA-256 `873f2810…` **未变**；文件哈希：`routes fe9e16b2088775c4`、`limiter 578d21e8ec202a3e`、`moderate a34325a3c4964fb2`、`check 6b78b353eb72476a`、`http-contract 620b5ce5cf900a14`。

**成本重算（A11.4 已回填）**：样本进 `system` 后单封 ≈ **0.011–0.015 元**（输入 ~2500 → ~4000 token），400 封/日 ≈ 4.4–6 元，工坊 30 次 ≈ 0.45 元 → 日最坏仍压在 ≈5 元档。

### B14 前端（交对方机器落码，本机不落）

独立文档《解忧杂货铺-人设风格回信-前端修改方案.md》七条：**B14-1** `styleSamples()`（优先级 `flavor[intent] → empathy[mood] → open[0] → open[1] → adviceLead[0] → close[0]`，≤5 句 / ≤640 码点、超预算整句从尾丢）+ `systemPrompt(persona,ctx)`（原六行字面不动，只插护栏句 + 样本行，`system` ≤1150 码点 < 后端 2000）+ `finalizeLetter()` + `askPersona()`；**B14-2** 情绪改送中文 label + `askWorkshop()` + `aiSpec` 拆两次 ≤420 token；**B14-3** 工坊 `#pcTry`/`#pcUse` + 四处披露文案；**B14-4** `KEY.pPersona='jy.persona'` 独立键（不进 `jy.cfg`）+ `selectPersona()` 单一写盘点；**B14-5** B13 六条 ①②③④′⑤⑥；**B14-6** mock `#6` 按 `kind` 分桶 + 断言 1–9；**B14-7** 装配回归。

**三个最容易踩的坑（已写成断言）**：`#pcTry` **绝不调 `record()`**（试写不进信箱、不进导出）；离线短路必须**排在危机短路之后**（否则 L3 拿不到热线卡）；工坊拆包必须**两次都成功且合起来过 `cleanSpec` 才整批提交**，任一次失败整批回滚。

### 上站顺序（硬约束）

**A14 后端先重发** → 再让对方落 B14 → 最后重发一版真前端跑门到门 ①–⑤。理由：`kind` 没落之前，对方按新形状发 `kind:'workshop'` 会 **400**；反过来旧前端不带 `kind` 照样跑。**本轮唯一能把线上打挂的后端改动**就是 `fieldKeys` 那处 —— 漏改会让旧前端整站回信 400，必须先在测试站验。

### v1.2 待办（同一版本号下的后续批次，本轮不做，两份独立文档各写一节并互相指认）

- **T1 预算模型改按 `ownerH` 分维的每人日额**：后端 `LIMITS` 加 `chatOwnerDay`、`bucket()` 键扩成 `chatOwnerDay:<ownerH前缀>:<day>`（全局 `chatBudget` 留作总闸）；前端 `askSite()` 同轮补发 `ownerH`（沿用 `JY.app.ownerH()` 的 sha256 摘要，非本机 ID 原值）。**必须同轮**：现网 `/api/chat` 连 `ownerH` 都不发，只有后端动手 = 分维键为空、前端先动 = 429 事故。新断言 ㉟。
- **T2 L3 取头改读 `x-real-ip`**：`ipHash()` 现只读 `x-forwarded-for`（Gateway 实际不给），现网 `chatIp` 桶恒不生效。改的是限流行为，要单独一轮补断言；IP 原值仍只以当日盐化摘要进 `jy_limiter.key`。
- **T3 工坊放开 `maxTokens`**：要让店内一次写完 900 token 的整份 spec，得把 `max_tokens` 进请求 → 破 `fieldKeys` 与 ⑨、A10.2 的 p95 论证要重跑。现方案用「拆两次 ≤420」绕过。
- **T4 `HARD_SYSTEM` 与人设格式互压**（4–6 行 / 60–160 字 vs 6–10 行 / 120–220 字）：放开要动安全常量、破 ㉕c/㉚b，本轮靠 `finalizeLetter` 补署名兜住落款。

### 仍待用户点头

① 正式站 `access_mode` 是否从「仅自己」放开；② T2 是否单开一轮；③ B13 的 **②（危机词表召回）与 ③（离线仍发 BYOK）**上线前是否算必修 —— 建议算：两条都是「隐私/安全承诺与实际行为不符」，且都不动契约。

---

**二次审计（2026-11-26 同日 · 逐条对计划核对，非新增功能）**：两份独立文档的自足性已核 —— 后端文档 §1–§9 齐（含 §5 断言表、§6 七项报告、§8 §v1.2-待办 T1–T4 带 `LIMITS`/`bucket()`/`ipHash()`/`chatPayload()` 函数级锚点），前端文档 §0–§9 齐（含 §6.1 mock `#6` 按 `kind` 分桶 + 码点回显、§6.2 断言 1–9、§6.3 装配序、§8 与后端同号互认）；`routes.mjs` 侧实读确认第 3 项注释已改成「后端只做形状与长度校验，逐字透传、不解析语义、不留存、不审计」，`chatPayload()` 的 `fieldKeys(payload, ['messages'], ['ownerH', 'kind'])` 与 `bucket(kind === 'workshop' ? 'workshopBudget' : 'chatBudget', dayKey())` 在位；《前后端对接》v1.2 变更清单 / #6 行 `kind` 字面 / §3.6 两支 curl / §8 第 38 条作废、`BACKEND_NOTES.md` §3 第 7/8 条重述、《星星树方案》风险 9 降级，逐条命中。审计中修掉四处文档缺陷：① 前端文档的披露文案表原挂在 §3.4 里且写「四处」（实际五处，漏了 `#pcNote` / `renderEngineTip()` 工坊说明）→ 升为独立 **§4 披露文案五处**，文内两处指向旧 §3.4 的引用同步改号；② 前端文档 §3.1 的长度预算误引「§6.3」→ 改「§6.2 第 3 条」；③《前端方案》B14 节的「靠四处对客文案明写」→ 改五处并列全五个站点；④《后端方案》A12 的待办指针原只写「开着的后端项现按 T1–T4 记」，未点名用户决策 ⑤ 要求的「预算模型重构：按 `ownerH` 分维的每人日额」→ 现按指针口径写明 **T1 = 该项**、并声明本轮不碰 `ownerH` 补发且必须前后端同轮；同段「仍然开着的后端项只有一条」改为「**当晚**只记了一条」（T1 是次日登记的第二条）。三套件复跑：`node dev/syntax-check.mjs` 16/16、`node dev/check.mjs` **110/110**、`node dev/http-contract.mjs` **32/32**，退出码全 0。**仍未做**：A14 后端重发到测试站 `worry-shop-lab`（上站顺序第 1 步，等用户点头，本机不擅自动线上）。

**锚点存在性核对（2026-11-26 · 计划风险 8 的落地动作，交对方前替他把坑核对掉）**：本机对只读基线 `解忧杂货铺1.html` = `dist/index.html`（2,823,792 B）把前端文档引用的锚点逐串计数：**49 个既有锚点全部命中**（`function systemPrompt`/`buildCore`/`personaFlavor`/`slotSet`/`slice(0, 96)`/`function detect`/`askRemote`/`askSite`/`buildLocal`/`crisisLetter`/`calmPersona`/`（当下情绪标签：`/`LLM_HARD`/`var CRISIS = {`/`signal: [`/`aiGate`/`aiSpec`/`aiLine`/`remoteJSON`/`cleanSpec`/`genPersona`/`INTENT_IDS`/`pcAiAll`/`pcNote`/`renderEngineTip`/`requestJson`/`siteBase`/`/api/chat`/`boardAt.replace('T', ' ')`/`wallAt.replace('T', ' ')`/`preconnect`/`fonts.googleapis`/`panel-hollow`/`otherBtn`/`.pcard`/`sendBtn`/`refreshPersonas`/`findPersona`/`testConnection`/`persona: 'mentor'`/`hole: 'jy.hole'`/`API_MSG` 等），本轮 9 个新增标识（`styleSamples`/`finalizeLetter`/`askPersona`/`askWorkshop`/`selectPersona`/`fmtTime`/`pcTry`/`pcLetter`/`jy.persona`）计数为 0，符合「尚未落地」的预期。**三处纠偏已直接改进前端文档并新增 §2.1 记录本节**：① §3.4 的 `showTab('hollow')` 是假锚点（`showTab`/`switchTab`/`setTab`/`goTab` 全 0），真名 **`activateTab(id)`**（按 `#panel-' + id` 找面板并同步 `.tab` 的 `is-active`/`aria-selected`）；② §5 ① 的 `starFields` 不存在，真实链路是 `openForm` → `#starSign` 输入框（placeholder **本就写着**「不想署名就留空，会写成「匿名的星」」）→ `#starNext` 的 `var s = $('#starSign').value.trim()` → `confirmStep(b, s)` → `#starPublish` 的 `var item = { body, sign, ownerH, cid }` → `JY.site.askStarPublish(item)` —— 「UI 先承诺、代码没兑现」才是 B13 ① 的完整成因，兜底改在取完 `s` 之后、24 码点校验之前；③ 新增键与基线既有 `personas: 'jy.personas'`（人设库）只差一个 `s`，故 JS 侧统一叫 `pPersona`（文档 §2 表格与 §3.4 片段原本一处写 `persona:`，已改齐），并在 §2.1 附现键表全序供对照。

**真 HTTP 字面基准（2026-11-26 · 交对方前的最后一道实证，不改代码只补证据）**：本机 `dev/serve-local.mjs` 直挂真 `functions/routes.mjs`（假库 + 假上游，路由与函数体与线上同一份源码，无 mock 漂移）抓下 `/api/chat` 八支字面：带 `kind:'workshop'` 与不带 `kind` 都 **200** 且响应体逐字同形 `{"choices":[{"message":{"role":"assistant","content":"…"}}]}`；`kind:'Workshop'` / `kind:null` / `kind:'letterx'` / 多带 `max_tokens` 全 **400 `invalid_input`**（`null` ≠ 缺省，缺省是「键不存在」）；带 `kind` 但无 Origin **403 `access_denied`**（Origin 门在 `readJson` 之前）；连打 31 次 workshop → 前 30 次 200、第 31 次 **429 `rate_limited`** 且那次零外呼，同轮 `jy_limiter` 终态 `workshopBudget:<day>=30` / `chatBudget:<day>=1`，429 之后不带 `kind` 的回信照样 200。上游侧只收到 `model/messages/max_tokens/temperature/stream` 五键、role 序列 `["system","user","system"]`（`HARD_SYSTEM` 恒末位、`kind` 不外泄）。这批字面已写入《前端修改方案》**§6.1.1** 作对方 `dev/mock-api.mjs` 的对齐基准，并据此修掉该文档 mock 样例的两处缺陷：① 原样例 `if (kind && kind !== 'letter' && …)` 用真值判断，会放过真后端判 400 的 `kind:null` → 改 `'kind' in body`；② 429 响应体凭空多写 `retryAfterMs: 3600000` —— 真 body 只有 `ok`/`code` 两键，剩余时间在**响应头** `retry-after` 里（单位是**秒**，实测 429 带 `retry-after: 86400`，400/403 不带这个头），据此在 body 里读 `json.retryAfterMs` 恒 `undefined` → 已从样例删掉。另抓得四支响应共有的头：`cache-control: private, no-store`、`content-type: application/json`、`referrer-policy: no-referrer`、`x-content-type-options: nosniff`，且**全程没有 CORS 头** → 真前端必须同源（或走同源代理）打函数，`file://` 页面直连会先撞 CORS，这与后端逻辑无关。另纠正一处基线笔误：只读基线实为 **2,823,792 B**（SHA-256 `873f2810…c1f09a` 不变，`解忧杂货铺1.html` 与 `dist/index.html` 同字节同哈希；锚点计数本就是对这份文件做的，49/2/9 的结论不受影响），四处文档一并改齐。本轮未动任何代码，三套件沿用同日 16/16、110/110、32/32 与退出码 0 的结果；临时抓取脚本已删，本机 8123 上那台演练服务待回收。**仍未做**：A14 后端重发到测试站 `worry-shop-lab`（等用户点头）。

**上站执行状态（2026-11-26 10:32 · 已执行完成：A14 后端已上测试站并复验通过）**：用户批准后工具面已恢复，按预定序列执行并全部完成：①`prepare_site` 用新 action `62d80066-1703-42fc-a9da-ada508231f2e`（同一 projectId/siteId、`webDirectory:'dist'`、`functionDirectory:'functions'`、`databaseAccess:'read_write'`、`secretNames` 四名；**既有项目也必须随附 `schemaRef`**，缺它会被 `sites_invalid_database_dependency` 拒，本窗口复现一次后补齐即过）→ `descriptorStatus: pending` → `get_publish_status` 读数 `artifactReady/dependenciesReady/canPublish=true`、`blockers=[]`、站 `access_mode=private`；②`publish_site` 同一 action（`publishOperationId 01a215af-30cd-7d96-a83a-da6edb7577d5`），约 20s 后 `published:true`、`readiness=publication_completed`、`committed:true`；③线上复验（私有站网关把 Node 无凭证请求挡在 401，按 A13 既定办法改在已登录内置浏览器里发同源请求）：`/api/health` 200 `{"ok":true}`；`/api/chat` 带 `kind:'workshop'` 与不带 `kind` 各一次均 200，响应体都是干净的 `{"choices":[{"message":{"role":"assistant","content":"…"}}]}`（无 `ok`/`usage`/`id`），内容为真实模型回信——旧版对 `kind:'workshop'` 必 400，判别式成立 → **A14 确已上站**；④限流分桶实证：`jy_limiter` 当日两行 `chatBudget:2026-11-26` 与 `workshopBudget:2026-11-26` 各 `attempt_count=1`，`window_started_at` 正好是两次调用时刻（02:30:55Z / 02:30:54Z），证明 `kind` 路由与独立日桶在线上生效；⑤函数日志复核：近 1h `type=output` 为空，`type=requests` 只有方法/路径/状态（`/app/api/views` 200），无请求正文；⑥本地描述符 `publication` 已刷新为新 action（`deploymentId 01a215ae-d831-7577-9110-20fd839bfb48`，`indexSha256` 仍为 `873f28…c1f09a` 即前端字节未动，`artifactSha256 6920c9e8…`）；⑦`show_publish_confirmation` 已回贴 `deliveryMarkdown`。注：`%TEMP%\jy-verify-live.mjs` 的 Node 直连版本在私有站下只能得 401，判定以浏览器同源结果为准（脚本留档备查）。站保持「仅自己」，未改公开。

**域名变更与 Origin 修复复测（2026-11-29 · 站点改名 → `ALLOWED_ORIGINS` 旧值致全站 403 → 用户更新后复测通过）**：站点已改名，实际地址变为 `https://island-of-warm-hearts-a3lxcktckv9.qoder.zone`（slug 由 `worry-shop-lab` 改为 `island-of-warm-hearts`；projectId/siteId 不变，本版 action `5a233b26-24cc-4c61-aada-f9a2789f3edc`；可见范围现为 **public**，非本轮改动，助手未动，「仍待用户点头」① 就此闭合）。改名后 Secret `ALLOWED_ORIGINS` 与真实 Origin 不一致，`#5`/`#6` 两条花钱路由一律 403 `access_denied`——先跑的一轮全功能测试（落地岛 + 六模块 + 设置/声音 + 隐私红线）除这两处外全部通过，卡点即此。用户本人在 Site Settings 补入新域名后复测（同源、已登录内置浏览器）：① 门探针 `#5` 体 `{}` → **400 `invalid_input`**（门已开，不再 403）；② `#6` **200 ×4**（10:13–10:14Z，0.5–1.4 s；回信 1 + 工坊 AI 改句/写整封 3），响应体均为干净 `{"choices":[{"message":{…}}]}`，徽章「店内模型回的信」；Secret 生效前 10:06/10:08 仍有两次 403、10:13 起全 200——**传播延迟约数分钟，排障按这个口径，别把刚更新后的 403 当配置没填对**；③ 便签全链路：`#5`(kind=note) **200 accept** → `#8` **200 live**（服务端代号「慢慢来的人」）→ `GET /api/notes` 见行 → `POST /api/notes/off` **200** → 墙复空（`rows:[]`）；④ 读路由 health/views/notes/stars 全 200；⑤ 函数日志 `type=requests` 仅时间/方法/路径/状态（无正文、无 IP），`type=output` 空；控制台无新增 JS 异常（仅字体超时与修复前历史 403）。**星星发布（先受限、后补验通过）**：首轮「挂上去」（`#starPublish` → `#8`）被 Auto 模式安全分类器判为「对外发布」拦下（同链路预检也被拦），按规则未绕过；用户**点名授权**后同日 10:24Z 补验：`#5` accept → `#8` **200 live**（id `962c7d51-e0b2-4b86-9ec2-5e5729afb324`，署名「复测员」）→ `GET /api/stars` 墙面见行 → 我的星「摘回来」→ `/api/stars/off` **200** → 墙复空（`rows:[]`）——受限项清零。全功能测试的两个既有观察照记：偶发 2 次 `/api/views` 400（`ownerH` 未就绪即发的前端小竞态，不影响主流程）；信箱「清空」无二次确认。线上前端仍是 `解忧杂货铺-回3.html`（＝`dist/index.html`，11,999,155 B，SHA-256 `499487e7…55d4`）；工作区另有 `温暖心灵岛.html`（12,311,557 B）**未在 dist、未上站**。
