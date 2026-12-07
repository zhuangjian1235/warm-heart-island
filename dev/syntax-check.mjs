// 语法门（本机没有 deno 时的等价做法，A7.1 第 5 条要求如实说明等价性局限）：
//   node dev/syntax-check.mjs
// 做三件事：
//   1) functions/*.mjs 与 dev/*.mjs 逐个 node --check；
//   2) 两个 .ts 入口先用 node:module 的 stripTypeScriptTypes 抹掉类型标注（写到 os.tmpdir，
//      不往工作区里拉临时文件），再对抹平后的 ESM 做 node --check —— Node 的 --check 本身不认 TS；
//   3) 如实打印 deno / tsc 是否存在。deno 不在就报 NOT-RUN，绝不算通过。
// 局限（必须写进报告）：node --check 只验语法，不做类型检查，也不认识 Deno 专属 API
// （Deno.serve / Deno.env / Deno.uid 等在 Node 眼里只是普通标识符，语法过但运行时才炸）；
// tsc --noEmit 本机未安装，因此「类型层」这一关是 NOT-RUN，不是通过。
// functions/index.ts 引用的 ./_qoder/backend.mjs 只有部署后才存在，工作区里禁止自建该目录，
// 所以 index.ts 到真正 deno check 之前只能算「语法已过、类型未证」。
import { spawnSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { readdirSync, readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const results = [];
const run = (label, args) => {
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  results.push({ label, ok: r.status === 0, detail: (r.stderr || r.stdout || '').trim().split('\n')[0] || '' });
};

const mjs = ['functions', 'dev']
  .flatMap((dir) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.mjs')).map((f) => `${dir}/${f}`))
  .sort();
for (const file of mjs) run(`node --check ${file}`, ['--check', join(ROOT, file)]);

const scratch = mkdtempSync(join(tmpdir(), 'jyzhp-syntax-'));
for (const file of ['functions/index.ts', 'dev/function-local.ts']) {
  const source = readFileSync(join(ROOT, file), 'utf8');
  const out = join(scratch, `${file.replace('/', '-')}.checked.mjs`);
  try {
    writeFileSync(out, stripTypeScriptTypes(source, { mode: 'strip' }), 'utf8');
  } catch (error) {
    results.push({ label: `stripTypeScriptTypes ${file}`, ok: false, detail: error.message });
    continue;
  }
  run(`node --check ${file}（抹掉类型标注后）`, ['--check', out]);
}

const which = (cmd) => {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim().split('\n')[0] : null;
};
const deno = which('deno');
const tsc = which('tsc');
console.log(`node ${process.version}  (process.execPath = ${process.execPath})`);
console.log(`deno: ${deno ?? '未安装 → deno check 记 NOT-RUN'}`);
console.log(`tsc : ${tsc ?? '未安装 → tsc --noEmit 记 NOT-RUN'}`);
if (deno) {
  for (const file of [...mjs, 'functions/index.ts', 'dev/function-local.ts']) {
    run(`deno check ${file}`, ['check', '--allow-all', join(ROOT, file)]);
  }
} else {
  console.log('（deno 不在本机：按 A7.1 第 5 条的第一选项，需要先安装 deno 才能真跑 deno check；本轮未安装，如实记 NOT-RUN）');
}

for (const item of results) console.log(`${item.ok ? 'OK   ' : 'FAIL '} ${item.label}${item.detail ? `  —— ${item.detail}` : ''}`);
const failed = results.filter((item) => !item.ok);
console.log(`\n${results.length - failed.length}/${results.length} 项通过${failed.length ? '，失败项见上一行 FAIL' : ''}`);
process.exitCode = failed.length ? 1 : 0;
