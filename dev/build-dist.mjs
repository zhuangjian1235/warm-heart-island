// 把单文件离线版（温暖心灵岛final.html）生成线上拆分产物：
//   dist/index.html               —— 去掉内嵌 base64、不含大段内联 CSS/JS 的页面
//   dist/assets/app.<hash>.css    —— 合并并压缩后的样式表
//   dist/assets/app.<hash>.js     —— 合并并压缩后的脚本（defer 加载，不阻塞首屏）
//   dist/assets/media/<name>      —— 从各 data URI 还原出的图片 / 音频原文件（字节完全一致）
// 这样首屏只加载当前场景真正用到的素材，而不是先下载 40 MB 的 HTML。
// 单文件本身不改，仍然可以双击离线打开；每次改完 final 后运行本脚本重建 dist。
// 用法：node dev/build-dist.mjs
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const SRC = join(ROOT, '温暖心灵岛final.html');
const OUT_DIR = join(ROOT, 'dist');
const ASSETS_DIR = join(OUT_DIR, 'assets');
const MEDIA_DIR = join(OUT_DIR, 'assets', 'media');
const MEDIA_REL = 'assets/media';
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'audio/wav': 'wav', 'audio/mpeg': 'mp3' };

const html = readFileSync(SRC, 'utf8');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// 天幕关键帧：按 window.JYSkyData 里的 季-序号 预生成文件名（对象字面量不是严格 JSON，按顺序扫描）
const skyStart = html.indexOf('window.JYSkyData=');
if (skyStart < 0) throw new Error('找不到 window.JYSkyData');
const skyEnd = html.indexOf('</script>', skyStart);
if (skyEnd < 0) throw new Error('找不到 sky-frames 脚本结尾');
const skyAssign = html.slice(skyStart, skyEnd);
const seasons = [...skyAssign.matchAll(/(spring|summer|autumn|winter):\[/g)].map((m) => ({ season: m[1], pos: m.index }));
if (!seasons.length) throw new Error('JYSkyData 里没有找到季节数组');
const skyNames = [];
let skySeasonIdx = 0, frameInSeason = 0;
for (const fm of skyAssign.matchAll(/\{h:[\d.]+,u:"data:([a-z0-9.+-]+)\//g)) {
  while (skySeasonIdx + 1 < seasons.length && fm.index > seasons[skySeasonIdx + 1].pos) {
    skySeasonIdx += 1;
    frameInSeason = 0;
  }
  const ext = EXT[fm[1].toLowerCase()] || 'webp';
  frameInSeason += 1;
  skyNames.push(`sky-${seasons[skySeasonIdx].season}-${String(frameInSeason).padStart(2, '0')}.${ext}`);
}
let skyCursor = 0;

const NAME_SAFE = (s) => s.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();

function baseName(pre) {
  let mm = pre.match(/(--[a-zA-Z0-9_-]+)\s*:\s*url\(["']?$/);
  if (mm) {
    let name = mm[1].slice(2);
    if (name === 'scene') {
      const sel = pre.match(/\.bg-(forest|door|room)\s*\{[^{}]*$/);
      if (sel) name = `scene-${sel[1]}`;
    }
    return name;
  }
  mm = pre.match(/\.mail-art\.art-(night|day)\s*\{\s*background-image:\s*url\(["']?$/);
  if (mm) return `mail-art-${mm[1]}`;
  mm = pre.match(/window\.(JY_PANO|JY_SHRED_IMG)\s*=\s*['"]?$/);
  if (mm) return mm[1] === 'JY_PANO' ? 'pano-shop' : 'shredder-clear';
  mm = pre.match(/\b(rain|waves)\s*:\s*['"]?$/);
  if (mm) return `audio-${mm[1]}`;
  return null;
}

const DATA_URI = /data:([a-zA-Z0-9.+\/-]+);base64,([A-Za-z0-9+\/=]+)/g;
const files = new Map();   // 文件名 -> Buffer
const byHash = new Map();  // sha256 -> 文件名
const usedNames = new Set();
const chunks = [];
let last = 0, generic = 0, match;
let totalDataBytes = 0;

while ((match = DATA_URI.exec(html))) {
  const mime = match[1].toLowerCase();
  const ext = EXT[mime];
  if (!ext) throw new Error(`未知的内嵌素材类型: ${mime}`);
  const buf = Buffer.from(match[2], 'base64');
  const hash = sha256(buf);
  totalDataBytes += match[0].length;

  let filename;
  if (match.index >= skyStart && match.index < skyEnd) {
    filename = skyNames[skyCursor++];
    if (!filename) throw new Error('天幕关键帧数量与 JYSkyData 不一致');
  }
  if (byHash.has(hash)) {
    filename = byHash.get(hash); // 同字节内容只存一份
  } else {
    if (!filename) {
      const pre = html.slice(Math.max(0, match.index - 240), match.index);
      let base = baseName(pre);
      if (!base) base = `media-${String(++generic).padStart(2, '0')}`;
      base = NAME_SAFE(base) || 'media';
      filename = `${base}.${ext}`;
      for (let n = 2; usedNames.has(filename); n += 1) filename = `${base}-${n}.${ext}`;
    }
    usedNames.add(filename);
    files.set(filename, buf);
    byHash.set(hash, filename);
  }
  chunks.push(html.slice(last, match.index), `${MEDIA_REL}/${filename}`);
  last = match.index + match[0].length;
}
chunks.push(html.slice(last));
if (skyCursor !== skyNames.length) throw new Error(`天幕关键帧替换不完整: ${skyCursor}/${skyNames.length}`);

let outHtml = chunks.join('');
if (/data:(?:image|audio|video)\/[a-z0-9.+-]+;base64,/i.test(outHtml)) throw new Error('仍有未替换的 base64 素材');

// ── 零依赖压缩器：只删注释与多余空白，不改标识符；JS 保留必要换行以保护 ASI ──
function minifyCss(css) {
  let out = '';
  let i = 0;
  const n = css.length;
  let pendingSpace = false;
  const tightNext = new Set(['{', '}']);
  while (i < n) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? n : end + 2;
      pendingSpace = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (pendingSpace && out && !/[{}:;,]/.test(out[out.length - 1])) out += ' ';
      pendingSpace = false;
      let j = i + 1;
      while (j < n) {
        if (css[j] === '\\') { j += 2; continue; }
        if (css[j] === ch) { j++; break; }
        j++;
      }
      out += css.slice(i, j);
      i = j;
      continue;
    }
    if ((ch === 'u' || ch === 'U') && /^url\(\s*[^'"]/.test(css.slice(i, i + 6)) && !/[\w-]/.test(out[out.length - 1] || '')) {
      if (pendingSpace && out && !/[{}:;,]/.test(out[out.length - 1])) out += ' ';
      pendingSpace = false;
      let j = i + 4;
      while (j < n && css[j] !== ')') j++;
      out += css.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (/\s/.test(ch)) {
      pendingSpace = true;
      i++;
      continue;
    }
    if (pendingSpace) {
      const prev = out[out.length - 1];
      // 只在可能改变语义处留空格：如 `.a :hover`、`calc(100% - 4px)` 等
      if (out && !/[{}:;,]/.test(prev) && !tightNext.has(ch)) out += ' ';
      pendingSpace = false;
    }
    out += ch;
    i++;
  }
  return out.replace(/;}/g, '}');
}

function minifyJs(js) {
  const out = [];
  let i = 0;
  const n = js.length;
  let lastSig = '', lastWord = '';
  const regexKeywords = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
  const stack = []; // 'tpl' 或数字（${ } 内的花括号深度）
  let pendingNl = false, pendingSp = false;

  const isIdent = (c) => /[A-Za-z0-9_$]/.test(c);
  const lastOut = () => (out.length ? out[out.length - 1] : '');
  function flushBefore(tok) {
    if (!out.length) { pendingNl = false; pendingSp = false; return; }
    const prev = lastOut();
    const next = tok[0];
    if (pendingNl) {
      pendingNl = false; pendingSp = false;
      if (';{,'.includes(prev) || '})],;'.includes(next)) { /* 换行可省 */ } else { out.push('\n'); return; }
    }
    if (pendingSp) {
      pendingSp = false;
      if (prev === '\n') return;
      if (isIdent(prev) && isIdent(next)) { out.push(' '); return; }
      if ((prev === '+' && next === '+') || (prev === '-' && next === '-')) { out.push(' '); return; }
    }
  }
  function emit(tok) {
    flushBefore(tok);
    out.push(tok);
  }
  function regexAllowed() {
    if (!lastSig) return true;
    if (/[A-Za-z0-9_$]/.test(lastSig)) return regexKeywords.has(lastWord);
    if (lastSig === ')' || lastSig === ']') return false;
    return true;
  }

  while (i < n) {
    const ch = js[i];
    const inTpl = stack.length && stack[stack.length - 1] === 'tpl';
    if (inTpl) {
      flushBefore('`');
      let j = i;
      while (j < n && js[j] !== '`' && !(js[j] === '$' && js[j + 1] === '{')) {
        if (js[j] === '\\') j++;
        j++;
      }
      if (j > i) out.push(js.slice(i, j));
      if (j < n && js[j] === '`') { out.push('`'); stack.pop(); lastSig = '`'; lastWord = ''; i = j + 1; }
      else if (j < n && js[j] === '$' && js[j + 1] === '{') { out.push('${'); stack.push(0); lastSig = '{'; lastWord = ''; i = j + 2; }
      else i = j;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      pendingNl = true; pendingSp = false;
      i++;
      if (ch === '\r' && js[i] === '\n') i++;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v' || ch === '\u00a0' || ch === '\ufeff') { pendingSp = true; i++; continue; }
    if (ch === '/' && js[i + 1] === '/') {
      while (i < n && js[i] !== '\n' && js[i] !== '\r') i++;
      continue;
    }
    if (ch === '/' && js[i + 1] === '*') {
      const end = js.indexOf('*/', i + 2);
      const stop = end < 0 ? n : end + 2;
      if (js.slice(i, stop).includes('\n')) pendingNl = true; else pendingSp = true;
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < n) {
        if (js[j] === '\\') { j += 2; continue; }
        if (js[j] === ch) { j++; break; }
        if (js[j] === '\n' || js[j] === '\r') break;
        j++;
      }
      emit(js.slice(i, j));
      lastSig = 'x'; lastWord = '';
      i = j;
      continue;
    }
    if (ch === '`') {
      emit('`');
      stack.push('tpl');
      lastSig = '`'; lastWord = '';
      i++;
      continue;
    }
    if (ch === '/' && regexAllowed()) {
      let j = i + 1, cls = false;
      while (j < n) {
        const c = js[j];
        if (c === '\\') { j += 2; continue; }
        if (c === '[') cls = true;
        else if (c === ']') cls = false;
        else if (c === '/' && !cls) { j++; break; }
        else if (c === '\n' || c === '\r') break;
        j++;
      }
      while (j < n && /[a-zA-Z]/.test(js[j])) j++;
      emit(js.slice(i, j));
      lastSig = 'x'; lastWord = '';
      i = j;
      continue;
    }
    if (stack.length && typeof stack[stack.length - 1] === 'number') {
      if (ch === '{') { stack[stack.length - 1] += 1; }
      else if (ch === '}') {
        if (stack[stack.length - 1] === 0) {
          stack.pop();
          emit('}');
          lastSig = '}'; lastWord = '';
          i++;
          continue;
        }
        stack[stack.length - 1] -= 1;
      }
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[\w$]/.test(js[j])) j++;
      const w = js.slice(i, j);
      emit(w);
      lastSig = w[w.length - 1]; lastWord = w;
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(js[i + 1] || ''))) {
      let j = i + 1;
      while (j < n && /[\w.]/.test(js[j])) {
        if ((js[j] === 'e' || js[j] === 'E') && (js[j + 1] === '+' || js[j + 1] === '-')) j++;
        j++;
      }
      emit(js.slice(i, j));
      lastSig = 'x'; lastWord = '';
      i = j;
      continue;
    }
    emit(ch);
    lastSig = ch; lastWord = '';
    i++;
  }
  return out.join('');
}

// ── 拆出内联样式 / 脚本：合并成带内容哈希的独立文件；只保留 <head> 里极小的主题脚本内联 ──
const CSS_LINK = '\u0000CSS_LINK\u0000';
const cssParts = [];
outHtml = outHtml.replace(/<style[^>]*>([\s\S]*?)<\/style>/g, (m, body) => {
  cssParts.push(body);
  return cssParts.length === 1 ? CSS_LINK : '';
});
if (!cssParts.length) throw new Error('找不到 <style> 块');
// 样式表在 assets/ 下，里面引用素材的相对路径要减一层
let css = minifyCss(cssParts.join('\n').replace(/assets\/media\//g, 'media/'));

const jsParts = [];
let keptInline = false;
outHtml = outHtml.replace(/<script([^>]*)>([\s\S]*?)<\/script>/g, (m, attrs, body) => {
  if (!keptInline && !/\bid\s*=/.test(attrs)) { keptInline = true; return m; }
  jsParts.push(body);
  return '';
});
if (!keptInline || !jsParts.length) throw new Error('脚本拆分异常：找不到首屏内联脚本或其余脚本');
const js = minifyJs(jsParts.join('\n;\n'));

const cssName = `app.${sha256(Buffer.from(css)).slice(0, 8)}.css`;
const jsName = `app.${sha256(Buffer.from(js)).slice(0, 8)}.js`;
if (!outHtml.includes(CSS_LINK)) throw new Error('样式表占位符丢失');
outHtml = outHtml.replace(CSS_LINK, `<link rel="stylesheet" href="assets/${cssName}">`);
const headClose = outHtml.indexOf('</head>');
if (headClose < 0) throw new Error('找不到 </head>');
outHtml = outHtml.slice(0, headClose) + `<script defer src="assets/${jsName}"></script>\n` + outHtml.slice(headClose);
if ((outHtml.match(/<script\b/g) || []).length !== 2) throw new Error('拆分后 <script> 数量异常');
if (/<style\b/.test(outHtml)) throw new Error('拆分后仍有内联 <style>');
if (/data:(?:image|audio|video)\/[a-z0-9.+-]+;base64,/i.test(outHtml)) throw new Error('拆分后仍有内嵌 base64 素材');
try { new Function(js); } catch (e) { throw new Error(`压缩后的脚本语法错误: ${e.message}`); }

rmSync(ASSETS_DIR, { recursive: true, force: true });
mkdirSync(MEDIA_DIR, { recursive: true });
let mediaBytes = 0;
for (const [name, buf] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  writeFileSync(join(MEDIA_DIR, name), buf);
  mediaBytes += buf.length;
}
writeFileSync(join(ASSETS_DIR, cssName), css, 'utf8');
writeFileSync(join(ASSETS_DIR, jsName), js, 'utf8');
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'index.html'), outHtml, 'utf8');

const srcBytes = Buffer.byteLength(html);
const outBytes = Buffer.byteLength(outHtml);
const cssBytes = Buffer.byteLength(css);
const jsBytes = Buffer.byteLength(js);
console.log(`src  ${SRC}: ${srcBytes} B`);
console.log(`dist/index.html: ${outBytes} B  (减小 ${(100 - outBytes / srcBytes * 100).toFixed(2)}%)`);
console.log(`dist/assets/${cssName}: ${cssBytes} B  (原内联样式 ${Buffer.byteLength(cssParts.join('\n'))} B)`);
console.log(`dist/assets/${jsName}: ${jsBytes} B  (原内联脚本 ${Buffer.byteLength(jsParts.join('\n;\n'))} B)`);
console.log(`dist/assets/media/: ${files.size} 个文件, ${mediaBytes} B (原内嵌 base64 ${totalDataBytes} B)`);
console.log(`index.html sha256: ${sha256(readFileSync(join(OUT_DIR, 'index.html'))).slice(0, 16)}`);
console.log(`final.html size on disk: ${statSync(SRC).size} B`);
