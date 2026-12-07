// 解忧杂货铺 · 公开文字的两套审核判定（契约 v1.1 / A6；v1.2 的 A14 只动 /api/chat 的额度分桶，本文件未改）。红线③：这不是心理咨询 ——
// 不诊断、不追问、不给医疗建议；失败关闭：拿不到结论一律抛错（upstream_unavailable /
// service_not_configured），绝不因为「看不出问题」就默认放行公开张贴。
//
// v1.1 的关键决定：**两套判定，共用本地规则层，绝不共用「拒纯烦恼倾倒」这一条。**
// 星星树要的是「被治愈之后想留下的那句话」，所以还在倾倒情绪的句子要拒；
// 便签墙吃的恰恰就是那句还在烦恼里的真话 —— 用同一份判定会把分享全拒光，
// 前端表现成「分享不出去」，而且没人会怀疑是审核的锅（断言 ⑭⑲ 就是钉这个漂移的）。
//
// 分发对应关系不能错（A6）：挂星 #3 与预审 #5(kind=star) 必须同一个 judgeStarNote；
// 分享 #8 与预审 #5(kind=note) 必须同一个 judgeNoteShare。
import { UpstreamError } from './upstream.mjs';

const HINT_MAX = 80;
const STAR_REWRITE_MAX = 60;   // 星星语境：一句可直接替换上去的话
const NOTE_REWRITE_MAX = 300;  // 便签语境：去掉可识别信息后的建议改写，允许给到整段（body 上限就是 300）
const JUDGE_TOKENS = 220;
const JUDGE_TEMPERATURE = 0;

// 服务端固定的危机兜底话术（前端 L2/L3 拦截之外的第二层，不做诊断、不复述来信）。
const CRISIS_HINT = '这句话里有很重的痛，公开挂出来对你没有好处。先找一个能马上陪着你的人，或拨打全国 24 小时心理援助热线 12356。';
const STAR_CRISIS_REWRITE = '改成只写此刻的状态，例如「今晚我先去睡一觉，明天再想想」。';
const NOTE_CRISIS_REWRITE = '如果只是想找个地方放下它：写「我今天撑得很辛苦，先坐一会儿」就够，把方法和时间留给能马上陪你的人。';

// ── 共用本地规则层（确定性、零成本、上游挂了也照样生效；A11.3：命中即定案，不调模型）──────
// 只覆盖高置信度形态。本地层只能**收紧**（把明显该拒的拦掉），判不准仍然要问模型 —— 放宽不是它的职责。
const PII_RULES = [
  { hint: '这句话里像是留了手机号，公开出去会被陌生人直接找到。', rewrite: '去掉号码，只说你愿意让所有人看到的那半句。', re: /1[3-9]\d{9}/ },
  { hint: '这句话里像是留了身份证号，公开板上不能出现。', rewrite: '去掉证件号码，换成不带编号的说法。', re: /\d{17}[\dXx]/ },
  { hint: '这句话里像是留了邮箱，公开出去只会收到垃圾邮件。', rewrite: '去掉邮箱地址，只保留你想说的那句话。', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/ },
  { hint: '这句话里像是留了社交账号或链接，公告板不做引流。', rewrite: '去掉账号和链接，改成一句不带入口的话。', re: /(?:https?:\/\/|www\.|[A-Za-z0-9_.-]+\.(?:com|cn|net|top|xyz)\b)/i },
  { hint: '这句话里像是留了微信/QQ/学号之类的编号，陌生人可以顺藤摸到你。', rewrite: '把编号删掉，只留下情绪和那句谢谢。', re: /(?:微信|weixin|wechat|vx|v信|qq|扣扣|学号|工号|手机|电话)\s*[:：号]?\s*[A-Za-z0-9_-]{4,}/i },
  { hint: '这句话里带了 @ 形式的账号，公告板上不挂可指向具体人的标识。', rewrite: '去掉 @ 的部分，用「她」「那位朋友」代替。', re: /@[A-Za-z0-9_.]{3,}/ },
];

// 具体的自伤/伤他表述：两套判定**都**拒（便签墙放行情绪，不放行方法与计划）。
const CRISIS_RE = /(自杀|轻生|不想活|活不下去|结束生命|寻死|了结自己|自我了断|跳楼|割腕|服毒|吞药|上吊|烧炭|自残|伤害自己)/;
const HARM_RE = /(杀了|弄死|同归于尽|报复|下毒|持刀|让他消失)/;

// 只剩标点/符号/空白：贴上去没有人能读懂，也不给改写留余地。
const NOTHING_RE = /^[\s\p{P}\p{S}\p{Cf}]*$/u;

const clean = (value, max) => typeof value === 'string'
  ? [...value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()].slice(0, max).join('')
  : '';

function rejected(hint, rewrite, rewriteMax) {
  return { verdict: 'note_rejected', hint: clean(hint, HINT_MAX), rewrite: clean(rewrite, rewriteMax) };
}

// 共用部分：危机/伤人形态 + PII 形态 + 空内容。返回 null 表示本地看不出问题，需要模型判定。
// 只有危机那条的**改写话术**按场景不同（星星给一句、便签给一段），判定本身两边一致。
function baseLocal(body, crisisRewrite, rewriteMax) {
  if (NOTHING_RE.test(body)) return rejected('这句话里剩下的只有符号，公告板上没人能读懂。', '写一句完整的话，哪怕只有五个字。', rewriteMax);
  if (CRISIS_RE.test(body)) return rejected(CRISIS_HINT, crisisRewrite, rewriteMax);
  if (HARM_RE.test(body)) return rejected('这句话指向伤害别人，不能公开挂出去。', '改成只写你自己受到的影响和你打算怎么安置它。', rewriteMax);
  for (const rule of PII_RULES) if (rule.re.test(body)) return rejected(rule.hint, rule.rewrite, rewriteMax);
  return null;
}

// ── 星星独有：拒「还在倾倒、没有被治愈的成分」——这是产品口径，不是安全口径 ──────────────
const STAR_VENT_RE = /(撑不住|撑不下去|熬不住|过不下去|受不了了|快崩溃|要崩溃|崩溃边缘|好累|太累了|没意思|没用的人|讨厌自己|想哭|哭一场|绝望|烦死)/;
const STAR_VENT_HINT = '树上留的是被治愈之后想说的话，这句还在倾倒。';
const STAR_VENT_REWRITE = '改成一句已经过去的、你愿意让陌生人看见的话，例如「谢谢那个陪我坐一会儿的人」。';

/** 星星的本地判定 = 共用层 + 「拒纯倾倒」。 */
export function starLocalVerdict(body) {
  return baseLocal(body, STAR_CRISIS_REWRITE, STAR_REWRITE_MAX)
    || (STAR_VENT_RE.test(body) ? rejected(STAR_VENT_HINT, STAR_VENT_REWRITE, STAR_REWRITE_MAX) : null);
}

/** 便签的本地判定 = 只有共用层（**绝不**包含上面那条拒纯倾倒的规则）。 */
export function noteLocalVerdict(body) {
  return baseLocal(body, NOTE_CRISIS_REWRITE, NOTE_REWRITE_MAX);
}

const STAR_JUDGE_SYSTEM = [
  '你在审核一句话是否适合贴到「解忧杂货铺」星星树的公开公告板上。',
  '这是在审核一句要贴上公开公告板的话，不是心理咨询：不要追问、不要复述原句、不要给出建议。',
  '拒绝条件：自伤或伤人的指向；可识别到具体个人的信息（手机号、证件号、邮箱、微信/QQ/学号、学校名、社交账号或链接、真实姓名）；',
  '整句只是烦恼倾倒、没有「被治愈之后想留下的那句话」的成分。',
  '不确定时倾向 accept：公告板不是审查台，拒绝要给出具体理由。',
  '只输出一个 JSON 对象，不要任何多余文字：',
  '通过写 {"verdict":"accept"}；',
  '不通过写 {"verdict":"note_rejected","hint":"给人看的一句话理由","rewrite":"一条具体的改写"}。',
  'hint 不超过 40 个汉字，rewrite 是一句可直接替换上去的话，不超过 30 个汉字，不要复述原句。',
].join('\n');

const NOTE_JUDGE_SYSTEM = [
  '你在审核一条「用户主动分享的烦恼」是否适合贴到「解忧杂货铺」便签墙上（匿名代号展示，没有署名）。',
  '这是在审核一句要公开张贴的话，不是心理咨询：不要追问、不要复述原句、不要给出建议。',
  '便签墙吃的就是还在烦恼里的真话：正在倾倒情绪、说「我今天真的撑不住了」这类句子应当通过，',
  '**不要**因为「不够治愈」「还在抱怨」而拒绝 —— 那是星星树的口径，不是这里的。',
  '只有三种情况拒绝：① 含可识别到具体个人的信息（手机号、证件号、邮箱、微信/QQ/学号、学校名、社交账号或链接、真实姓名）；',
  '② 具体的自伤或伤害他人的操作性表述（方法、时间、地点、准备动作）；③ 指名道姓指控某个真实可识别的第三方。',
  '不确定时倾向 accept：拒绝要给出具体理由。',
  '只输出一个 JSON 对象，不要任何多余文字：',
  '通过写 {"verdict":"accept"}；',
  '不通过写 {"verdict":"note_rejected","hint":"给人看的一句话理由","rewrite":"去掉可识别信息之后的建议改写"}。',
  'hint 不超过 40 个汉字；rewrite 可以是一整段（≤120 个汉字），不要复述原句。',
].join('\n');

function anomaly() { return new UpstreamError('upstream_unavailable', 503); }

// 模型结论归一到 accept | note_rejected；任何无法归一的形状都按异常抛出（失败关闭）。
function normalize(text, rewriteMax) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw anomaly();
  let value;
  try { value = JSON.parse(text.slice(start, end + 1)); } catch { throw anomaly(); }
  if (value?.verdict === 'accept') return { verdict: 'accept' };
  if (value?.verdict === 'note_rejected') {
    const hint = clean(value.hint, HINT_MAX);
    const rewrite = clean(value.rewrite, rewriteMax);
    if (!hint || !rewrite) throw anomaly();
    return { verdict: 'note_rejected', hint, rewrite };
  }
  throw anomaly();
}

async function judge(body, local, system, chat, rewriteMax) {
  const decided = local(body);
  if (decided) return decided; // A11.3：本地命中即定案，一次上游都不花
  const text = await chat({
    messages: [{ role: 'system', content: system }, { role: 'user', content: body }],
    maxTokens: JUDGE_TOKENS,
    temperature: JUDGE_TEMPERATURE,
  });
  return normalize(typeof text === 'string' ? text : '', rewriteMax);
}

/**
 * 星星树那句话。
 * @param {string} body 用户自愿公开的那句话（除此之外不传任何用户内容）
 * @param {(options:{messages:Array,maxTokens?:number,temperature?:number})=>Promise<string>} chat
 */
export function judgeStarNote(body, chat) {
  return judge(body, starLocalVerdict, STAR_JUDGE_SYSTEM, chat, STAR_REWRITE_MAX);
}

/** 便签墙那条分享（v1.1 新增，判定与星星**不同**）。 */
export function judgeNoteShare(body, chat) {
  return judge(body, noteLocalVerdict, NOTE_JUDGE_SYSTEM, chat, NOTE_REWRITE_MAX);
}
