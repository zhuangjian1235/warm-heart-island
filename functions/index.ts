// 解忧杂货铺 · Functions 入口（部署用；打包为 runtime/app.zip，入口在 ZIP 根、逻辑名 app、runtime edge、formatVersion 2、无 authMode）。
// backend.mjs 由平台在部署前注入（本机 import 不到它）：不要为此在 functions/ 下新建那个下划线目录，打包器会直接拒绝。
// 本地类型检查与验收走 dev/function-local.ts + node dev/check.mjs，见 BACKEND_NOTES.md。
import { createDatabaseClient, createSiteContext, errorResponse } from './_qoder/backend.mjs';
import { application } from './routes.mjs';
import { getUser } from './auth.mjs';
import { createChat } from './upstream.mjs';

const readEnv = (name: string) => Deno.env.get(name);

// Secret 只用名字 LLM_API_KEY，值只在站点 Portal Settings 里填：源码、SQL、命令行、对话里都不出现它的值。
const handle = application({
  db: createDatabaseClient(),
  getUser,
  readEnv,
  chat: createChat({ readEnv }),
});

Deno.serve(async (request) => {
  let context;
  try {
    context = createSiteContext(request);
    return await handle(context);
  } catch (error) {
    return errorResponse(error, context?.requestId);
  }
});
