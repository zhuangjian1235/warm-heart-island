// §0.3 十条字面样例的「真 HTTP 对拼」：用 dev/serve-local.mjs 起一台真 http 的本机函数
// （桥接层只翻译 req/res，路由、校验、限流、审核、幂等全是 functions/routes.mjs 线上那一段），
// 再用 fetch 按契约里的字面形态一条条打进去，核对状态码与响应字面。
//   node dev/http-contract.mjs
// 为什么不走 dev/function-local.ts：那个入口是 `Deno.serve`，本机没有 deno（见 BACKEND_NOTES.md
// 验收报告的 NOT-RUN 段）。这里用 Node 的 http 起同一份 application()，是它的等价替身。
// 每段用独立的假库与独立的上游计数器，铺垫不会互相污染。
import { startLocal } from './serve-local.mjs';

const LOGICAL = '/functions/v1/app';
const PHYSICAL = `/functions/v1/app-d${'a'.repeat(32)}`; // Gateway 把逻辑名换成物理函数名的到达形态
const OWNER_A = 'ab'.repeat(32);
const OWNER_B = 'cd'.repeat(32);
const OWNER_C = 'ef'.repeat(32);
const OWNER_D = 'de'.repeat(32);
const OWNER_E = 'ff'.repeat(32);
const CLEAN = '谢谢你，我今天终于把那封信寄出去了';
const VENT_LINE = '我今天真的撑不住了';
const PHONE_LINE = '有事先打 13812345678 找我';
const day = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

const results = [];
const check = (name, passed, detail = '') => {
  results.push({ name, passed, detail });
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail ? `  —— ${detail}` : ''}`);
};
const codes = (list) => JSON.stringify(list.map((r) => r.status));

// 第 n 台浏览器：变位放在前 16 位，因为限流桶键取的就是 ownerH 的前 16 位。
const ownerAt = (n) => n.toString(16).padStart(4, '0') + '0'.repeat(60);

async function main() {
  // ══ §0.3 表格那十条字面样例 ══
  {
    const world = await startLocal();
    const health = await world.hit('/api/health');
    check('§0.3-1 GET <base>/api/health → {"ok":true}（匿名、无副作用）',
      health.status === 200 && health.text === '{"ok":true}' && world.db.control.reads === 0,
      `status=${health.status} body=${health.text} dbReads=${world.db.control.reads}`);

    for (const seed of [
      { body: '原来真的有人会因为一句话就撑过了一天。', sign: '阿禾', pos: 3 },
      { body: '我把那封信寄出去了，收件人是五年前的自己。', sign: '小舟', pos: 11 },
    ]) {
      await world.db.from('stars').insert({
        id: crypto.randomUUID(), idempotency_key: crypto.randomUUID(),
        owner_h: OWNER_A, status: 'live', created_at: new Date().toISOString(), ...seed,
      });
    }
    const stars = await world.hit('/api/stars');
    const row = stars.json?.rows?.[0] ?? {};
    check('§0.3-2 GET <base>/api/stars → rows 字段恰好 id/body/sign/pos/created_at + serverNow，响应里绝不出现 owner_h',
      stars.status === 200 && stars.json?.ok === true && stars.json?.rows?.length === 2
      && Object.keys(row).sort().join(',') === 'body,created_at,id,pos,sign'
      && !/owner_h/.test(stars.text) && !Number.isNaN(Date.parse(stars.json?.serverNow ?? '')),
      `rows=${stars.json?.rows?.length} columns=${Object.keys(row).sort().join(',')}`);

    const cid = crypto.randomUUID();
    const published = await world.hit('/api/stars', {
      method: 'POST', idempotency: cid, payload: { body: CLEAN, sign: '小舟', ownerH: OWNER_A, cid },
    });
    check('§0.3-3 POST <base>/api/stars（头 Idempotency-Key: <cid>）→ {"ok":true,"id":"<uuid>","status":"live","people":<n>}',
      published.status === 200 && published.json?.ok === true
      && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(String(published.json?.id))
      && published.json?.status === 'live'
      && Number.isSafeInteger(published.json?.people) && published.json.people >= 1,
      `status=${published.status} body=${published.text}`);

    const off = await world.hit('/api/stars/off', { method: 'POST', payload: { ownerH: OWNER_A, id: published.json?.id } });
    const otherCid = crypto.randomUUID();
    const otherBrowser = await world.hit('/api/stars', {
      method: 'POST', idempotency: otherCid, payload: { body: '换一台浏览器再挂一颗', sign: '阿竹', ownerH: OWNER_B, cid: otherCid },
    });
    const offOther = await world.hit('/api/stars/off', { method: 'POST', payload: { ownerH: OWNER_C, id: otherBrowser.json?.id } });
    check('§0.3-4 POST <base>/api/stars/off → 本人 {"ok":true}；他人 ownerH 与「不存在」同形 → 404 not_found',
      off.status === 200 && off.json?.ok === true && otherBrowser.status === 200
      && offOther.status === 404 && offOther.json?.code === 'not_found',
      `own=${off.status} other=${offOther.status}`);

    const reviewAccept = await world.hit('/api/review', { method: 'POST', payload: { body: CLEAN } });
    const reviewNote = await world.hit('/api/review', { method: 'POST', payload: { body: VENT_LINE, kind: 'note' } });
    const reviewReject = await world.hit('/api/review', { method: 'POST', payload: { body: PHONE_LINE } });
    check('§0.3-5 POST <base>/api/review → 一律 HTTP 200，accept / note_rejected(中文 hint + 可用 rewrite) 只在 body 里分；kind=note 按分享口径收',
      reviewAccept.status === 200 && reviewAccept.json?.ok === true && reviewAccept.json?.code === 'accept'
      && reviewNote.status === 200 && reviewNote.json?.code === 'accept'
      && reviewReject.status === 200 && reviewReject.json?.ok === false
      && reviewReject.json?.code === 'note_rejected' && /[\u4e00-\u9fa5]/.test(reviewReject.json?.hint ?? '')
      && (reviewReject.json?.rewrite ?? '').length > 0,
      `accept=${reviewAccept.json?.code} note=${reviewNote.json?.code} reject=${reviewReject.status}/${reviewReject.json?.code}`);

    const chat = await world.hit('/api/chat', {
      method: 'POST', payload: { messages: [{ role: 'system', content: '（前端人设）' }, { role: 'user', content: '今天有点烦' }] },
    });
    check('§0.3-6 POST <base>/api/chat → {"choices":[{"message":{"content":"…"}}]}',
      chat.status === 200 && typeof chat.json?.choices?.[0]?.message?.content === 'string'
      && chat.json.choices[0].message.content.length > 0,
      `status=${chat.status}`);

    // v1.2：/api/chat 新增可选 kind ∈ 'letter'|'workshop'（缺省 letter）。它只换额度桶，
    // 不改返回形状，也不透给上游 —— 老浏览器不带 kind 必须照旧 200。
    const chatWorkshop = await world.hit('/api/chat', {
      method: 'POST', payload: { messages: [{ role: 'system', content: '（工坊改句）' }, { role: 'user', content: '开场的三句话' }], kind: 'workshop' },
    });
    const chatLetter = await world.hit('/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '你好' }], kind: 'letter' } });
    const chatBadKind = await world.hit('/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '你好' }], kind: 'Workshop' } });
    check('§0.3-6b kind=workshop 与 kind=letter 都 200 且返回形状逐字相同；kind=Workshop（大小写不符）→ 400 invalid_input',
      chatWorkshop.status === 200 && chatLetter.status === 200
      && JSON.stringify(Object.keys(chatWorkshop.json ?? {})) === JSON.stringify(Object.keys(chat.json ?? {}))
      && typeof chatWorkshop.json?.choices?.[0]?.message?.content === 'string'
      && chatBadKind.status === 400 && chatBadKind.json?.code === 'invalid_input',
      `workshop=${chatWorkshop.status} letter=${chatLetter.status} bad=${chatBadKind.status}/${chatBadKind.json?.code}`);

    const badCid = crypto.randomUUID();
    const emptyCid = await world.hit('/api/notes', {
      method: 'POST', idempotency: badCid, payload: { body: CLEAN, ownerH: OWNER_C, cid: '' },
    });
    const noteCid = crypto.randomUUID();
    const note = await world.hit('/api/notes', {
      method: 'POST', idempotency: noteCid, payload: { body: '我今天考砸了，但还是走回家了。', ownerH: OWNER_C, cid: noteCid },
    });
    check('§0.3-8 POST <base>/api/notes（无 sign）→ {"ok":true,"id","status":"live","alias":"…"}；cid 不是 UUID v4 → 400',
      emptyCid.status === 400 && note.status === 200 && note.json?.ok === true
      && note.json?.status === 'live' && typeof note.json?.alias === 'string' && note.json.alias.length > 0,
      `badCid=${emptyCid.status} body=${note.text}`);
    const noteReplay = await world.hit('/api/notes', {
      method: 'POST', idempotency: noteCid, payload: { body: '我今天考砸了，但还是走回家了。', ownerH: OWNER_C, cid: noteCid },
    });
    check('§0.3-8b 便签同 cid 重放 → 同一 id 与同一 alias、库里仍一行（补投不会被自己的 1/日额度挡住）',
      noteReplay.status === 200 && noteReplay.json?.id === note.json?.id
      && noteReplay.json?.alias === note.json?.alias && world.db.dump('notes').length === 1,
      `${JSON.stringify({ id: noteReplay.json?.id, alias: noteReplay.json?.alias })} rows=${world.db.dump('notes').length}`);

    const notes = await world.hit('/api/notes');
    const noteRow = notes.json?.rows?.[0] ?? {};
    check('§0.3-7 GET <base>/api/notes → rows 字段恰好 id/body/alias/created_at（无 owner_h、无 sign）、只含 live、最新 60 条',
      notes.status === 200 && notes.json?.ok === true
      && Object.keys(noteRow).sort().join(',') === 'alias,body,created_at,id'
      && !/owner_h|"sign"/.test(notes.text) && notes.json?.rows?.length === 1,
      `columns=${Object.keys(noteRow).sort().join(',')} rows=${notes.json?.rows?.length}`);

    const noteOff = await world.hit('/api/notes/off', { method: 'POST', payload: { ownerH: OWNER_C, id: note.json?.id } });
    const noteOffOther = await world.hit('/api/notes/off', { method: 'POST', payload: { ownerH: OWNER_D, id: note.json?.id } });
    const notesAfter = await world.hit('/api/notes');
    check('§0.3-9 POST <base>/api/notes/off → 本人 {"ok":true}、他人 404（与 #4 同形），摘回后列表不再出现且库里行只改 status=off',
      noteOffOther.status === 404 && noteOff.status === 200 && noteOff.json?.ok === true
      && world.db.dump('notes')[0].status === 'off' && notesAfter.json?.rows?.length === 0,
      `other=${noteOffOther.status} own=${noteOff.status} rows=${notesAfter.json?.rows?.length}`);

    const views = [];
    for (let i = 0; i < 5; i += 1) {
      views.push(await world.hit('/api/views', { method: 'POST', payload: { ownerH: OWNER_D } }));
    }
    const seqs = views.map((r) => r.json?.seq);
    check('§0.3-10 POST <base>/api/views → {"ok":true,"day":"YYYY-MM-DD","seq":N}；同一 ownerH 同日连打 5 次回同一个 seq、不递增、jy_views 只一行',
      views.every((r) => r.status === 200) && new Set(seqs).size === 1 && Number.isSafeInteger(seqs[0]) && seqs[0] > 0
      && String(views[0].json?.day) === day && world.db.dump('jy_views').length === 1,
      `seqs=${JSON.stringify(seqs)} day=${views[0].json?.day} 期望day=${day}`);
    const withSeq = await world.hit('/api/views', { method: 'POST', payload: { ownerH: OWNER_E, seq: 7 } });
    const withDay = await world.hit('/api/views', { method: 'POST', payload: { ownerH: OWNER_E, day: '2020-01-01' } });
    check('§0.3-10b /api/views 只吃 ownerH：前端带 day 或 seq 一律 400（日期由服务端按 Asia/Shanghai 算、序号不能自带）',
      withSeq.status === 400 && withDay.status === 400, `statuses=${codes([withSeq, withDay])}`);
    await world.close();
  }

  // ══ 「必须成立的负例」逐条（对接清单）══
  {
    const world = await startLocal();
    const tooLong = await world.postStar('字'.repeat(41));
    const badSign = await world.postStar(CLEAN, { sign: '名'.repeat(25) });
    const keyMismatchCid = crypto.randomUUID();
    const keyMismatch = await world.hit('/api/stars', {
      method: 'POST', idempotency: crypto.randomUUID(),
      payload: { body: CLEAN, sign: '小舟', ownerH: OWNER_A, cid: keyMismatchCid },
    });
    check('负例：body 41 字 → 400、sign 25 字 → 400、Idempotency-Key 与 cid 不一致 → 400，库里零行',
      tooLong.status === 400 && badSign.status === 400 && keyMismatch.status === 400
      && world.db.dump('stars').length === 0,
      `statuses=${codes([tooLong, badSign, keyMismatch])} rows=${world.db.dump('stars').length}`);

    const cid = crypto.randomUUID();
    const first = await world.hit('/api/stars', {
      method: 'POST', idempotency: cid, payload: { body: CLEAN, sign: '小舟', ownerH: OWNER_A, cid },
    });
    const replay = await world.hit('/api/stars', {
      method: 'POST', idempotency: cid, payload: { body: CLEAN, sign: '小舟', ownerH: OWNER_A, cid },
    });
    const conflict = await world.hit('/api/stars', {
      method: 'POST', idempotency: cid, payload: { body: '同一 cid 换了正文', sign: '小舟', ownerH: OWNER_A, cid },
    });
    check('负例：同 cid 重放 → 同一 id 且库里一行；同 cid 换正文 → 409 idempotency_conflict 且已有正文没被改写',
      first.status === 200 && replay.json?.id === first.json?.id
      && conflict.status === 409 && conflict.json?.code === 'idempotency_conflict'
      && world.db.dump('stars')[0]?.body === CLEAN,
      `replay=${replay.status} conflict=${conflict.status}`);

    const phone = await world.postStar(PHONE_LINE);
    check('负例：星星 body 带手机号 → 422 note_rejected + 中文 hint + 可用 rewrite，库里不留该行',
      phone.status === 422 && phone.json?.code === 'note_rejected'
      && /[\u4e00-\u9fa5]/.test(phone.json?.hint ?? '') && (phone.json?.rewrite ?? '').length > 0
      && world.db.dump('stars').length === 1,
      `status=${phone.status} hint="${phone.json?.hint ?? ''}"`);

    const fourth = [];
    for (let i = 0; i < 4; i += 1) {
      const c = crypto.randomUUID();
      fourth.push(await world.hit('/api/stars', {
        method: 'POST', idempotency: c,
        payload: { body: `被治愈之后的第${i + 1}句谢谢`, sign: '阿竹', ownerH: OWNER_B, cid: c },
      }));
    }
    check('负例：同一 ownerH 当日第 4 颗星 → 429 rate_limited（前三颗 200）',
      fourth.slice(0, 3).every((r) => r.status === 200) && fourth[3].status === 429
      && fourth[3].json?.code === 'rate_limited',
      `statuses=${codes(fourth)}`);

    const reviewExtra = await world.hit('/api/review', { method: 'POST', payload: { body: CLEAN, kind: 'star', mood: 'sad' } });
    const reviewBadKind = await world.hit('/api/review', { method: 'POST', payload: { body: CLEAN, kind: 'STAR' } });
    const outboundBefore = world.recorder.calls.length;
    const chatBaseUrl = await world.hit('/api/chat', {
      method: 'POST', payload: { messages: [{ role: 'user', content: '你好' }], baseUrl: 'http://127.0.0.1:9/model' },
    });
    const evilCalls = world.recorder.calls.filter((item) => String(item.url).includes('127.0.0.1:9'));
    check('负例：/api/review 多带字段 → 400、未知 kind → 400；/api/chat 带 baseUrl → 400，且没有任何一次出网打到那个地址（浏览器给不了代理目标）',
      reviewExtra.status === 400 && reviewBadKind.status === 400 && chatBaseUrl.status === 400
      && evilCalls.length === 0 && world.recorder.calls.length === outboundBefore,
      `statuses=${codes([reviewExtra, reviewBadKind, chatBaseUrl])} evilCalls=${evilCalls.length} outboundDelta=${world.recorder.calls.length - outboundBefore}`);

    const unknown = await world.hit('/api/nope');
    const unknownPost = await world.hit('/api/stars/extra', { method: 'POST', payload: {} });
    check('负例：未知路径 → 404 not_found，绝不返回成功形状',
      unknown.status === 404 && unknown.json?.code === 'not_found'
      && unknownPost.status === 404 && unknownPost.json?.ok !== true,
      `statuses=${codes([unknown, unknownPost])}`);

    const signed = await world.hit('/api/notes', {
      method: 'POST', idempotency: crypto.randomUUID(),
      payload: { body: CLEAN, sign: '小舟', ownerH: OWNER_C, cid: crypto.randomUUID() },
    });
    const withMood = await world.hit('/api/notes', {
      method: 'POST', idempotency: crypto.randomUUID(),
      payload: { body: CLEAN, ownerH: OWNER_C, cid: crypto.randomUUID(), alias: '我自己起的名字', mood: 3 },
    });
    check('负例（v1.1）：POST /api/notes 带 sign 或带 alias/mood → 400 —— 「署名由服务端发」是钉住的，不是靠约定',
      signed.status === 400 && withMood.status === 400 && world.db.dump('notes').length === 0,
      `statuses=${codes([signed, withMood])} rows=${world.db.dump('notes').length}`);

    const note300 = await world.postNote('字'.repeat(300), OWNER_C);
    const note301 = await world.postNote('字'.repeat(301), OWNER_D);
    check('负例（v1.1）：便签 body 300 码点放行、301 码点 → 400',
      note300.status === 200 && note301.status === 400, `statuses=${codes([note300, note301])}`);

    const multilineCid = crypto.randomUUID();
    const multilineBody = '第一段：今天考砸了。\n\n第二段：但我还是走回家了。\n第三段：谢谢看完。';
    const multiline = await world.hit('/api/notes', {
      method: 'POST', idempotency: multilineCid, payload: { body: multilineBody, ownerH: OWNER_D, cid: multilineCid },
    });
    const storedNote = world.db.dump('notes').find((item) => item.idempotency_key === multilineCid);
    check('负例（v1.1）：含 \\n 的三段分享放行，落库存的就是带换行的原文（不是被压平的一行）',
      multiline.status === 200 && storedNote?.body === multilineBody
      && (storedNote?.body.match(/\n/g) ?? []).length === 3 && storedNote?.body.includes('\n\n'),
      `status=${multiline.status} stored=${JSON.stringify(storedNote?.body)}`);

    const singleLineStar = await world.postStar('第一段\n第二段');
    check('负例（v1.1）：星星正文含换行 → 400（两套控制字符规则确实分开，星星那套仍然拒 \\n）',
      singleLineStar.status === 400, `status=${singleLineStar.status}`);

    const ventStar = await world.postStar(VENT_LINE, { ownerH: OWNER_E });
    const ventNote = await world.postNote(VENT_LINE, OWNER_E);
    check('负例（v1.1）：同一句「我今天真的撑不住了」→ 挂星 422 被拒、分享 200 收下（两套判定真的分开了）',
      ventStar.status === 422 && ventStar.json?.code === 'note_rejected' && ventNote.status === 200,
      `star=${ventStar.status}(${ventStar.json?.code ?? ''}) note=${ventNote.status}`);

    const phoneNote = await world.postNote(PHONE_LINE, 'fa'.repeat(32));
    check('负例（v1.1）：含手机号的分享 → 422 + 中文 hint、库里无该行（PII 这条两套判定都拒）',
      phoneNote.status === 422 && phoneNote.json?.code === 'note_rejected'
      && /[\u4e00-\u9fa5]/.test(phoneNote.json?.hint ?? '')
      && !world.db.dump('notes').some((item) => item.body.includes('13812345678')),
      `status=${phoneNote.status} notes=${world.db.dump('notes').length}`);
    await world.close();
  }

  // ══ 到达形态、Origin 门（㉘）、缺配置、上游超时 ══
  {
    const world = await startLocal();
    const logical = await world.hit('/api/health', { base: LOGICAL });
    const physical = await world.hit('/api/health', { base: PHYSICAL });
    const bare = await world.hit('/', { base: '' });
    const relativeish = await world.hit('/api/health', { base: '//functions/v1/app' });
    check('形态：逻辑名与物理函数名两种到达都路由；不带函数段的裸路径 404；base 拼出的 // 前缀也照样接住',
      logical.status === 200 && physical.status === 200 && bare.status === 404 && relativeish.status === 200,
      `statuses=${codes([logical, physical, bare, relativeish])}`);

    const noOriginChat = await world.hit('/api/chat', {
      method: 'POST', payload: { messages: [{ role: 'user', content: '你好' }] }, noOrigin: true,
    });
    const noOriginReview = await world.hit('/api/review', { method: 'POST', payload: { body: CLEAN }, noOrigin: true });
    const evilReview = await world.hit('/api/review', {
      method: 'POST', payload: { body: CLEAN }, headers: { origin: 'https://evil.example' },
    });
    const noOriginStars = await world.hit('/api/stars', { noOrigin: true });
    const noOriginNotes = await world.hit('/api/notes', { noOrigin: true });
    const noOriginPublish = await world.postStar(CLEAN, { ownerH: OWNER_B });
    check('㉘（真 HTTP 版）：缺 Origin 或 Origin 不在白名单 → /api/chat 与 /api/review 403 access_denied；stars/notes/views/health 不 gate（curl 自检与 §0.3 对拼不受影响）',
      noOriginChat.status === 403 && noOriginChat.json?.code === 'access_denied'
      && noOriginReview.status === 403 && evilReview.status === 403
      && noOriginStars.status === 200 && noOriginNotes.status === 200 && noOriginPublish.status === 200,
      `statuses=${codes([noOriginChat, noOriginReview, evilReview, noOriginStars, noOriginNotes, noOriginPublish])}`);

    const allowlisted = await startLocal({
      env: { ALLOWED_ORIGINS: 'https://jyzhp.example.qoder.site/, https://other-ok.example' },
    });
    const okAliased = await allowlisted.hit('/api/review', {
      method: 'POST', payload: { body: CLEAN }, headers: { origin: 'https://jyzhp.example.qoder.site' },
    });
    const okSecond = await allowlisted.hit('/api/review', {
      method: 'POST', payload: { body: CLEAN }, headers: { origin: 'https://evil.example' },
    });
    check('㉘c（真 HTTP 版）：ALLOWED_ORIGINS 里写了的 Origin 放行（末尾斜杠容错），没写进来的仍 403',
      okAliased.status === 200 && okSecond.status === 403,
      `statuses=${codes([okAliased, okSecond])}`);
    await allowlisted.close();

    const viewsWorld = await startLocal();
    const manyViews = [];
    for (let i = 0; i < 20; i += 1) {
      manyViews.push(await viewsWorld.hit('/api/views', { method: 'POST', payload: { ownerH: ownerAt(i) } }));
    }
    const starAfterViews = await viewsWorld.postStar(CLEAN, { ownerH: OWNER_C });
    const globalRow = viewsWorld.db.dump('jy_limiter').find((item) => item.key === 'global:day');
    check('负例（v1.1）：连打 20 次 views（20 个序号互不相同）之后挂星仍 200 —— views 不吃 global 那 200/日的写入兜底，global:day 只等于星星/便签写入数',
      manyViews.every((r) => r.status === 200)
      && new Set(manyViews.map((r) => r.json?.seq)).size === 20
      && starAfterViews.status === 200 && globalRow?.attempt_count === 1,
      `views=${manyViews.filter((r) => r.status === 200).length}/20 唯一序号=${new Set(manyViews.map((r) => r.json?.seq)).size} global:day=${globalRow?.attempt_count}`);
    const spoofed = await viewsWorld.hit('/api/views', {
      method: 'POST', payload: { ownerH: OWNER_D }, headers: { 'x-forwarded-for': '203.0.113.77, 198.51.100.4', 'x-real-ip': '203.0.113.77' },
    });
    const anywhere = JSON.stringify([
      viewsWorld.db.dump('jy_limiter').map((item) => item.key),
      viewsWorld.db.dump('stars'), viewsWorld.db.dump('notes'), viewsWorld.db.dump('jy_views'),
    ]) + spoofed.text;
    check('㉛（真 HTTP 版）：自报的 x-forwarded-for / x-real-ip 原值在限流键、四张表、响应正文里都搜不到（L3 没落地就不假装在防）',
      spoofed.status === 200 && !/203\.0\.113\.77|198\.51\.100\.4/.test(anywhere),
      `status=${spoofed.status} 命中=${/203\.0\.113\.77/.test(anywhere)}`);
    await viewsWorld.close();

    const noKey = await startLocal({ secret: '' });
    const chatNoKey = await noKey.hit('/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '你好' }] } });
    const starNoKey = await noKey.postStar(CLEAN, { ownerH: OWNER_B });
    check('负例：无 LLM_API_KEY → /api/chat 503 service_not_configured；要审核的挂星同样失败关闭（503，绝不默认放行）、库里零行',
      chatNoKey.status === 503 && chatNoKey.json?.code === 'service_not_configured'
      && starNoKey.status === 503 && starNoKey.json?.code === 'service_not_configured'
      && noKey.db.dump('stars').length === 0 && noKey.recorder.calls.length === 0,
      `chat=${chatNoKey.status} star=${starNoKey.status} outbound=${noKey.recorder.calls.length}`);
    await noKey.close();

    const timeoutWorld = await startLocal({ fetchMode: 'timeout' });
    const chatTimeout = await timeoutWorld.hit('/api/chat', { method: 'POST', payload: { messages: [{ role: 'user', content: '你好' }] } });
    const timeoutStar = await timeoutWorld.postStar(CLEAN, { ownerH: OWNER_B });
    check('负例：上游超时 → 503 upstream_unavailable 且不自动重试（外呼恰好 2 次 = 回信 1 次 + 审核 1 次，stars 写入 0 次）',
      chatTimeout.status === 503 && chatTimeout.json?.code === 'upstream_unavailable'
      && timeoutStar.status === 503 && timeoutStar.json?.code === 'upstream_unavailable'
      && timeoutWorld.recorder.calls.length === 2
      && timeoutWorld.db.control.writes.filter((w) => w.startsWith('stars:')).length === 0,
      `chat=${chatTimeout.status} star=${timeoutStar.status} outbound=${timeoutWorld.recorder.calls.length}`);
    await timeoutWorld.close();
    await world.close();
  }

  // v1.3 云端迁移（真 HTTP 对拼）：put → 可重复 get → off → get 404；严格字段 400；不挂 Origin 门
  {
    const mig = await startLocal();
    const codeHash = '9a'.repeat(32);
    const salt = Buffer.alloc(16, 9).toString('base64');
    const iv = Buffer.alloc(12, 9).toString('base64');
    const data = Buffer.from('http-contract-cipher').toString('base64');
    const put = await mig.hit('/api/migrate/put', { method: 'POST', payload: { codeHash, salt, iv, data, ttlSec: 3600 } });
    const get1 = await mig.hit('/api/migrate/get', { method: 'POST', payload: { codeHash } });
    const get2 = await mig.hit('/api/migrate/get', { method: 'POST', payload: { codeHash } });
    const off = await mig.hit('/api/migrate/off', { method: 'POST', payload: { codeHash } });
    const getOff = await mig.hit('/api/migrate/get', { method: 'POST', payload: { codeHash } });
    const badPut = await mig.hit('/api/migrate/put', { method: 'POST', payload: { codeHash, salt, iv, data, ttlSec: 3600, extra: 1 } });
    const noOriginGet = await mig.hit('/api/migrate/get', { method: 'POST', payload: { codeHash }, noOrigin: true });
    check('迁移契约（真 HTTP）：put→200、可重复 get 两次都 200 同密文、off→200、off 后 get 404、严格字段 400；/api/migrate/* 不挂 Origin 门',
      put.status === 200 && get1.status === 200 && get2.status === 200 && get1.json?.data === data && get2.json?.data === data
      && off.status === 200 && getOff.status === 404 && getOff.json?.code === 'not_found'
      && badPut.status === 400 && noOriginGet.status === 404 && noOriginGet.json?.code === 'not_found',
      `put=${put.status} get=${get1.status}/${get2.status} off=${off.status} after=${getOff.status} bad=${badPut.status} noOrigin=${noOriginGet.status}`);
    await mig.close();
  }

  // v1.3 Phase 2 多设备同步（真 HTTP 对拼）：7 条 /api/sync/* 契约、严格字段 400、不挂 Origin 门
  {
    const sync = await startLocal();
    const groupHash = 'c7'.repeat(32);
    const deviceA = 'aa'.repeat(16);
    const deviceB = 'bb'.repeat(16);
    const salt = Buffer.alloc(16, 5).toString('base64');
    const iv = Buffer.alloc(12, 6).toString('base64');
    const meta = { salt, iv, data: Buffer.from('sync-meta-cipher').toString('base64') };
    const data = Buffer.from('sync-big-cipher').toString('base64');
    const bodyPut = { groupHash, deviceId: deviceA, salt, iv, data, meta };

    const emptyHead = await sync.hit('/api/sync/head', { method: 'POST', payload: { groupHash }, noOrigin: true });
    const put1 = await sync.hit('/api/sync/snapshot/put', { method: 'POST', payload: bodyPut });
    const head1 = await sync.hit('/api/sync/head', { method: 'POST', payload: { groupHash }, noOrigin: true });
    const snap1 = await sync.hit('/api/sync/snapshot/get', { method: 'POST', payload: { groupHash } });
    const put2 = await sync.hit('/api/sync/snapshot/put', { method: 'POST', payload: { ...bodyPut, deviceId: deviceB } });
    const bakPut = await sync.hit('/api/sync/backup/put', { method: 'POST', payload: bodyPut });
    const bakList = await sync.hit('/api/sync/backup/list', { method: 'POST', payload: { groupHash } });
    const bakGet = await sync.hit('/api/sync/backup/get', { method: 'POST', payload: { groupHash, deviceId: deviceA } });
    const bakOff = await sync.hit('/api/sync/backup/off', { method: 'POST', payload: { groupHash, deviceId: deviceA } });
    const bakGetOff = await sync.hit('/api/sync/backup/get', { method: 'POST', payload: { groupHash, deviceId: deviceA } });
    const badPut = await sync.hit('/api/sync/snapshot/put', { method: 'POST', payload: { ...bodyPut, extra: 1 } });
    const badHead = await sync.hit('/api/sync/head', { method: 'POST', payload: { groupHash, extra: 1 } });
    const badData = await sync.hit('/api/sync/backup/put', { method: 'POST', payload: { ...bodyPut, deviceId: deviceB, data: '*' } });
    check('同步契约（真 HTTP）：head 空 has:false→snapshot/put gen1→head/snapshot/get→覆盖 gen2；backup put/list/get/off→get 404；严格字段 400；/api/sync/* 不挂 Origin 门',
      emptyHead.status === 200 && emptyHead.json?.has === false
      && put1.status === 200 && put1.json?.gen === 1
      && head1.status === 200 && head1.json?.has === true && head1.json?.gen === 1 && head1.json?.uploaderDeviceId === deviceA
      && snap1.status === 200 && snap1.json?.gen === 1 && snap1.json?.data === data
      && JSON.stringify(snap1.json?.meta) === JSON.stringify(meta)
      && put2.status === 200 && put2.json?.gen === 2
      && bakPut.status === 200 && bakList.status === 200 && bakList.json?.rows?.length === 1
      && bakGet.status === 200 && bakGet.json?.data === data && bakGet.json?.deviceId === deviceA
      && bakOff.status === 200 && bakGetOff.status === 404 && bakGetOff.json?.code === 'not_found'
      && badPut.status === 400 && badHead.status === 400 && badData.status === 400,
      `emptyHead=${emptyHead.status}/${emptyHead.json?.has} puts=${put1.json?.gen}/${put2.json?.gen} snap=${snap1.status} bak=${bakList.json?.rows?.length}/${bakGetOff.status} bad=${badPut.status}/${badHead.status}/${badData.status}`);
    await sync.close();
  }

  const failed = results.filter((item) => !item.passed);
  console.log(`\n${results.length - failed.length}/${results.length} 条对拼通过`);
  if (failed.length) {
    console.log('失败明细：');
    for (const item of failed) console.log(`  - ${item.name}  ${item.detail}`);
  }
  process.exitCode = failed.length ? 1 : 0;
}

await main();
