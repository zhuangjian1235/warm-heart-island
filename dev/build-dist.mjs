// 把单文件离线版（温暖心灵岛final.html）生成线上拆分产物：
//   dist/index.html               —— 去掉内嵌 base64 的页面（约 0.4 MB）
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
const MEDIA_DIR = join(OUT_DIR, 'assets', 'media');
const MEDIA_REL = 'assets/media';
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'audio/wav': 'wav' };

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

const outHtml = chunks.join('');
if (/data:(?:image|audio|video)\/[a-z0-9.+-]+;base64,/i.test(outHtml)) throw new Error('仍有未替换的 base64 素材');

rmSync(MEDIA_DIR, { recursive: true, force: true });
mkdirSync(MEDIA_DIR, { recursive: true });
let mediaBytes = 0;
for (const [name, buf] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  writeFileSync(join(MEDIA_DIR, name), buf);
  mediaBytes += buf.length;
}
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'index.html'), outHtml, 'utf8');

const srcBytes = Buffer.byteLength(html);
const outBytes = Buffer.byteLength(outHtml);
console.log(`src  ${SRC}: ${srcBytes} B`);
console.log(`dist/index.html: ${outBytes} B  (减小 ${(100 - outBytes / srcBytes * 100).toFixed(2)}%)`);
console.log(`dist/assets/media/: ${files.size} 个文件, ${mediaBytes} B (原内嵌 base64 ${totalDataBytes} B)`);
console.log(`index.html sha256: ${sha256(readFileSync(join(OUT_DIR, 'index.html'))).slice(0, 16)}`);
console.log(`final.html size on disk: ${statSync(SRC).size} B`);
