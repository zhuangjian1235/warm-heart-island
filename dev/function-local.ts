// 本机演练入口（不随站点上传）：用 dev/ 的假依赖起一个和本机线上完全同一段业务路由的 Deno 服务。
// 前提：本机已安装 deno（本轮开发机没有，见 BACKEND_NOTES.md 的「本机没跑成的检查」）。
//   deno run --allow-net=127.0.0.1:8000 dev/function-local.ts
//   curl http://127.0.0.1:8000/functions/v1/app/api/health
// 前端联调时在 Vite 里把 /functions/v1/app 代理到 127.0.0.1:8000（保留路径）。
import { application } from "../functions/routes.mjs";
import { getUser } from "../functions/auth.mjs";
import { createChat } from "../functions/upstream.mjs";
import { createFakeDb } from "./fake-db.mjs";
import { createFakeContext } from "./fake-context.mjs";
import { createRecordingFetch } from "./fake-upstream.mjs";

const db = createFakeDb();
const context = createFakeContext(); // 假 LLM_API_KEY：值只在内存里，不是真凭据
const recorder = createRecordingFetch();

const handle = application({
  db,
  getUser,
  readEnv: context.readEnv,
  chat: createChat({ readEnv: context.readEnv, fetch: recorder.fetchImpl }),
});

for (const seed of [
  { body: "原来真的有人会因为一句话就撑过了一天。", sign: "阿禾", owner_h: "ab".repeat(32), pos: 3 },
  { body: "我把那封信寄出去了，收件人是五年前的自己。", sign: "小舟", owner_h: "cd".repeat(32), pos: 11 },
]) {
  await db.from("stars").insert({ ...seed, idempotency_key: crypto.randomUUID(), status: "live" });
}

Deno.serve({ hostname: "127.0.0.1", port: 8000 }, (request) => handle({ request }));
console.log("local functions: http://127.0.0.1:8000/functions/v1/app/api/health");
