<p align="center">
  <img src="./assets/readme/banner.png" width="100%" alt="温暖心灵岛 —— 一座写给心事、接住回音的深夜小岛">
</p>

<p align="center">
  <a href="https://island-of-warm-hearts-a3lxcktckv9.qoder.zone"><img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-%E7%AB%8B%E5%8D%B3%E5%89%8D%E5%BE%80-f0b263?style=for-the-badge&amp;labelColor=1a2338" alt="在线体验 · 立即前往" /></a>
  <a href="#3-快速开始"><img src="https://img.shields.io/badge/Single%20File-Offline%20Ready-f0b263?style=for-the-badge&amp;labelColor=1a2338" alt="单文件 · 离线即用" /></a>
  <a href="#4-工作原理"><img src="https://img.shields.io/badge/Vanilla%20JS-No%20Framework-8fae86?style=for-the-badge&amp;labelColor=1a2338" alt="原生 JavaScript · 无框架" /></a>
  <a href="#7-运行与部署"><img src="https://img.shields.io/badge/Deno%20Edge-PostgreSQL-d98a86?style=for-the-badge&amp;labelColor=1a2338" alt="Deno Edge · PostgreSQL" /></a>
  <a href="#6-隐私与数据"><img src="https://img.shields.io/badge/Privacy-Local%20First-6b4526?style=for-the-badge&amp;labelColor=1a2338" alt="隐私优先" /></a>
</p>

---

<p align="center">
  <a href="#1-它是什么"><b>它是什么</b></a> &nbsp;·&nbsp;
  <a href="#2-界面预览"><b>界面预览</b></a> &nbsp;·&nbsp;
  <a href="#3-快速开始"><b>快速开始</b></a> &nbsp;·&nbsp;
  <a href="#4-工作原理"><b>工作原理</b></a> &nbsp;·&nbsp;
  <a href="#5-主要功能"><b>主要功能</b></a> &nbsp;·&nbsp;
  <a href="#6-隐私与数据"><b>隐私与数据</b></a> &nbsp;·&nbsp;
  <a href="#7-运行与部署"><b>运行与部署</b></a>
</p>

## 1. 它是什么

**温暖心灵岛** 是一座面向大学生、考研党和「社恐」青年的线上情绪小站。无需注册，选一位回信人，把没说出口的话写下来；也可以把烦恼揉成团送进粉碎机，抽一颗情绪盲盒，或给未来的自己寄一封信。

<table>
  <tr>
    <td width="25%" align="center">🏝️<br><b>6 个主题场景</b><br><sub>首页 · 树洞 · 盲盒 · 粉碎机 · 信箱 · 星星树</sub></td>
    <td width="25%" align="center">🫧<br><b>0 注册</b><br><sub>私人内容默认留在本机</sub></td>
    <td width="25%" align="center">🧪<br><b>166 项自动检查</b><br><sub>132 项行为 + 34 项 HTTP 契约</sub></td>
    <td width="25%" align="center">📦<br><b>113 份静态素材</b><br><sub>首屏 HTML 约 0.87 MB，按需加载</sub></td>
  </tr>
</table>

- **一条从表达到安放的情绪路径**：树洞里有人回信，杂货铺里可以把烦恼撕碎、抓一颗情绪胶囊，信箱替你把话寄给未来，星星树把心愿留在夜空里。
- **AI 不可用时自动回落**：站点模型、DeepSeek、火山方舟或任意 OpenAI 兼容端点无法连通时，自动切换到本地人设引擎；单文件离线版保留主要本地功能。
- **隐私是默认选项**：私人信件和回信默认保存在当前浏览器；只有你主动公开、导出或加入同步组的数据，才会额外传输或存储。

## 2. 界面预览

<p align="center">
  <a href="https://island-of-warm-hearts-a3lxcktckv9.qoder.zone" title="打开温暖心灵岛"><img src="screenshots/home.jpg" width="100%" alt="温暖心灵岛线上首页：冬夜星空下，左侧是多角色树洞，中间是星星树，右侧是解忧杂货铺与红色邮筒" /></a>
</p>
<p align="center"><sub>线上界面实拍 · 冬夜星空下的温暖心灵岛，点击画面即可进入</sub></p>

<p align="center"><sub>以下画面均截自线上小岛的真实界面。昼夜与节气氛围会随北京时间自动切换。</sub></p>

<table>
  <tr>
    <td width="50%" align="center">
      <a href="screenshots/tree-hollow.jpg"><img src="screenshots/tree-hollow.jpg" width="100%" alt="多角色树洞界面：五张回信人角色卡" /></a><br>
      <sub><b>🌳 多角色树洞</b> · 先选一位回信人，也可以自己捏一个</sub>
    </td>
    <td width="50%" align="center">
      <a href="screenshots/shop-pano.jpg"><img src="screenshots/shop-pano.jpg" width="100%" alt="解忧杂货铺 180° 环视界面：货架上摆满小物，画面中有情绪盲盒与烦恼粉碎机两个入口" /></a><br>
      <sub><b>🏪 解忧杂货铺</b> · 拖动环视 180°，找到盲盒与粉碎机</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="screenshots/mood-box.jpg"><img src="screenshots/mood-box.jpg" width="100%" alt="情绪盲盒界面：暖色抓娃娃机里装满了彩色情绪胶囊" /></a><br>
      <sub><b>🎁 情绪盲盒</b> · 每天 4 次手气，抓一颗情绪胶囊</sub>
    </td>
    <td width="50%" align="center">
      <a href="screenshots/shred-game.jpg"><img src="screenshots/shred-game.jpg" width="100%" alt="烦恼粉碎机界面：一张写着烦恼的纸条叠在杂货铺环视画面中央" /></a><br>
      <sub><b>🎐 烦恼粉碎机</b> · 写下烦恼，揉成团，送进粉碎机</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="screenshots/mailbox.jpg"><img src="screenshots/mailbox.jpg" width="100%" alt="我的信箱界面：星夜海边的邮局、红色邮筒与自行车" /></a><br>
      <sub><b>📮 我的信箱</b> · 打开红色邮筒取信，也可以给未来寄一封信</sub>
    </td>
    <td width="50%" align="center">
      <a href="screenshots/star-tree.jpg"><img src="screenshots/star-tree.jpg" width="100%" alt="星星树界面：夜空下挂满星星的蓝色大树，树下是女孩、黑猫和星形灯火" /></a><br>
      <sub><b>⭐ 星星树</b> · 接住一颗星，或挂一句想留下的话</sub>
    </td>
  </tr>
</table>

<p align="center"><sub>截图摄于 2026-12-16，线上功能会持续迭代，细节请以实际页面为准。</sub></p>

## 3. 快速开始

### 3.1 在线体验

- **线上小岛**：[打开温暖心灵岛](https://island-of-warm-hearts-a3lxcktckv9.qoder.zone)
- **服务健康检查**：[`/functions/v1/app/api/health`](https://island-of-warm-hearts-a3lxcktckv9.qoder.zone/functions/v1/app/api/health) 返回 `200 {"ok":true}`
- **源码仓库**：[zhuangjian1235/warm-heart-island](https://github.com/zhuangjian1235/warm-heart-island)
- **产品宣传页仓库**：[zhuangjian1235/warm-heart-island-promo](https://github.com/zhuangjian1235/warm-heart-island-promo)（宣传页源文件、截图素材、部署产物与单文件离线版）

### 3.2 本地打开

```bash
git clone https://github.com/zhuangjian1235/warm-heart-island.git
cd warm-heart-island
```

双击 `温暖心灵岛final.html`，或把它拖进浏览器即可。所有图片、样式和脚本都在同一个文件里，不需要构建、服务器或账号。

> [!TIP]
> 完全离线打开 `温暖心灵岛final.html` 时，本地人设引擎、私人信件、时光邮局、烦恼粉碎机和外观设置仍可用。AI 回信接口不通时会自动回落到本地引擎；依赖后端的公开分享、访客计数与云端迁移/同步不可用。

### 3.3 前置条件

| 使用场景 | 需要准备 | 说明 |
| --- | --- | --- |
| 在线 / 离线单文件 | 现代浏览器 | 离线版不需要 Node.js、服务器或账号 |
| 生成 `dist/` 拆分版 | Node.js 20.11+ | 无第三方依赖；脚本会重写 `dist/` |
| 部署联网后端 | Deno Edge + PostgreSQL + 站点 Secret | 纯静态托管不能直接调用跨域后端 |

## 4. 工作原理

### 4.1 一次心事的旅程

![从选一个入口到把情绪安放好的体验流程图](./assets/readme/flow.png)

| 步骤 | 发生位置 | 发生了什么 |
| --- | --- | --- |
| 1. 选一个入口 | 浏览器 | 首页就是小岛地图：树洞、解忧杂货铺、我的信箱和星星树都可以进入。 |
| 2. 写下此刻的心事 | 浏览器 | 选一位回信人，或自己捏一个角色；也可以在杂货铺、邮局和星星树参与各自的互动。 |
| 3. 等一盏灯回信 | Edge Function / 模型 | `POST /api/chat` 调用受控上游模型；离线或接口不可用时自动回落到本地人设引擎。 |
| 4. 把情绪安放好 | 浏览器 / Edge Function | 私人内容留在本机；主动公开的星星和便签审核后入库；迁移与同步只保存密文。 |

### 4.2 前后端与模型边界

```mermaid
flowchart LR
    L[("localStorage<br/>私人信件 · 人设 · 设置")] -->|"读写"| B["浏览器<br/>单文件小岛"]
    B -->|"同源调用 /functions/v1/app"| E["Edge Function<br/>Deno"]
    E --> D[("PostgreSQL<br/>app schema")]
    E --> M["受控上游模型<br/>回信 / 审核"]
    classDef night fill:#1a2338,stroke:#f0b263,color:#f7edd8,stroke-width:1px;
    class L,B,E,D,M night;
```

| 边界 | 做法 |
| --- | --- |
| 前端 | 原生 HTML / CSS / JavaScript。`温暖心灵岛final.html` 把图片、样式与脚本全部内联在一个文件里，双击即可离线使用；线上部署的 `dist/` 由 `node dev/build-dist.mjs` 从它生成，把内嵌素材拆成独立文件按需加载、内联样式与脚本合并压缩为带哈希的外链文件，不使用打包器或第三方依赖。 |
| 后端 | Qoder Sites 上的 Deno Edge Function，配合 `schema.sql` 定义的 PostgreSQL `app` schema（7 张表）。路由采用严格字段校验、幂等键、CAS 固定窗口限流与统一错误折叠；`/api/chat` 与 `/api/review` 两条会调用上游的接口额外要求同源 `Origin`。 |
| 模型 | 站点模式的上游地址、模型、超时和密钥都固定在服务端，浏览器不能给本站后端指定 `baseUrl`、`apiKey` 或 `model`；BYOK 模式由浏览器直接请求用户选择的服务商。 |
| 数据 | 只有用户主动公开的内容进入普通业务表；迁移与同步只保存端到端加密后的密文。 |

## 5. 主要功能

### 5.1 六个场景

| 场景 | 你可以在这里做什么 |
| --- | --- |
| 🏝️ **岛上首页** | 昼夜与节气氛围随北京时间自动切换；四季粒子与色调不同，也可在「外观」里预览并保存自定义外观。解忧杂货铺可 180° 拖动环视，岛上的树洞、星星树与邮筒都是入口；页面底部还有「📦 迁移与同步」独立入口。 |
| 🌳 **多角色树洞** | 选一位回信人写下一封心事，可以私密投递，也可以在确认后匿名公开到「听听你的烦恼」。也可以捏一个只属于自己的回信角色。 |
| 🎁 **情绪盲盒** | 在抓娃娃机里用「今日手气」抓一颗情绪胶囊（每天 4 次），拆开情绪糖、牛皮纸名言、陪伴磁带和盲盒月历。 |
| 🎐 **烦恼粉碎机** | 摇响风铃、推门进店，把烦恼写在纸条上，揉成团、亲手送进粉碎机；最后可以收下一句安慰，或把心愿留成一颗星。 |
| 📮 **我的信箱** | 红色邮筒开盖取信，收下回信与句子；支持预览、打包导出 txt 和清空抽屉。信件只留在本机。 |
| ⭐ **星星树** | 接住一颗星、挂一句话、打开星星瓶；「我挂的星星」只对自己可见，可随时摘回。 |

### 5.2 回信人与角色工坊

| 回信人 | 定位 |
| --- | --- |
| 🌙 温老师 | 温柔的心理导师 |
| 🌶️ 阿毒 | 毒舌但清醒的闺蜜 |
| 🐱 布丁 | 只会喵喵叫的治愈猫猫 |
| 🏮 解忧爷爷 | 杂货铺守夜老板 |
| 🧮 拆弹学长 | 选择困难拆解专家 |

**人设工坊**：先挑一个底子，再逐句调语气；最多保存 8 个自捏角色，全部存放在当前浏览器，还可以让 AI 帮忙改句。

### 5.3 时光邮局

从「我的信箱」里的邮局门进入，给未来的自己写一封 3 个月后、6 个月后、1 年后或自定义日期的信，并可自由选择开启时刻（默认 `09:00`，按北京时间）。自定义日期支持当天，只要开启时刻晚于现在；到点前只显示等待倒计时，到点后自动解锁、可以拆阅并生成一张分享卡。信只存在本机。

### 5.4 数据迁移与多设备同步

首页底部的「📦 迁移与同步」会打开独立弹窗，提供以下能力：

| 能力 | 说明 |
| --- | --- |
| 迁移包文件 | 把信件、便签、星星等本机记录打包导出为 JSON 文件，可在另一台设备导入恢复；可选口令加密（留空即明文）；自定义 API Key 不会进入迁移包。 |
| 云端迁移码 | 生成 10 分钟 / 1 小时 / 24 小时有效的迁移码；有效期内可重复取回，可随时作废；同一迁移码重新上传会覆盖旧包并刷新有效期。 |
| 多设备同步 | 多台设备用同一个迁移码加入同步组。发现云端有新版本时先提示并预览，确认后才覆盖本机；覆盖前自动把本机记录加密上传为备份，备份失败即中止覆盖。每台设备保留一份云端备份，可恢复（只修改本机，不再上传）或删除；更换迁移码会立即断开同步并给出醒目提醒。 |
| 端到端加密 | 云端迁移码与同步快照全链路加密（本地迁移包可选口令加密）；云端只存密文和不可逆的派生信息，原始迁移码始终只在你手里。 |

### 5.5 其它体验

| 体验 | 说明 |
| --- | --- |
| 回信引擎 | 默认使用站点代理的模型；也可以在设置里选择 DeepSeek、火山方舟 Ark 或任意 OpenAI 兼容端点，填入自己的 Key。接口不通时自动回落到本地人设引擎；开启离线模式后可完全断开联网。 |
| 访问与适配 | 手机和桌面端自适应；弹层支持 Esc 与遮罩关闭，关键控件带有 ARIA 标签，并支持「减弱动效」。 |
| 首页问候 | 按自然日匿名计数，离线或接口失败时该行自动隐藏，不影响其它功能。 |

### 5.6 近期更新

| 更新 | 内容 |
| --- | --- |
| 时光邮局 | 支持自定义具体开启时刻（默认 `09:00`，按北京时间），自定义日期可以选择今天，只需开启时刻晚于现在；封存页、列表与分享卡都会显示具体时刻。 |
| 首页入口 | 新增「📦 迁移与同步」独立入口，本地迁移包、云端迁移码与多设备同步都能从这里进入。 |
| 加载体验 | 线上产物拆出压缩后的外链样式 / 脚本与 113 份按需素材，首屏 HTML 约 118 KB（线上约 175 KB，含平台注入的水印脚本）；日 / 夜岛景只加载当前主题，杂货铺全景图进入后才加载，联网字体延后到页面加载之后，首屏总下载从约 5 MB 降到约 0.8 MB。 |

## 6. 隐私与数据

> [!IMPORTANT]
> 私人信件与回信默认保存在当前浏览器的 `localStorage` 里。请求 AI 回信时，当次消息会发送给模型用于生成结果，本站应用层不落库、不写日志；只有你主动公开、导出或加入同步组时，内容才会被额外存储或传输。

| 数据 | 处理方式 |
| --- | --- |
| 私人信件、回信与树洞留痕 | 烦恼原文、回信正文、自捏人设、情绪、树洞留痕与时光信写入本机。树洞留痕可设为「完整体 / 只留摘要 / 不落盘」；高风险 L2/L3 的信永远不落盘。 |
| 公开星星 | 只有你主动发布才入库：正文最多 40 码点、署名最多 24 码点；列表匿名展示，可在「我挂的星星」中摘回。 |
| 公开便签 | 只有明确确认后才会入库：正文最多 300 码点；匿名代号由服务端生成，不保存署名，可随时摘回。 |
| 危机内容 | L2/L3 高风险内容在前端拦截并走本地安全信，不调用外部模型；页脚常驻心理援助热线。 |
| 迁移与同步 | PBKDF2-SHA256 310,000 次 + AES-256-GCM 端到端加密。云端数据表只存派生哈希、盐、IV、密文、时间与版本号；设备名和记录数放在加密元数据里。相关数据表没有明文、原始迁移码、API Key 或 IP 字段。 |
| 访客计数 | 按自然日匿名计数；服务端用本机哈希去重，业务表不记录 IP；接口失败或离线时整行不显示。 |

| 项目 | 说明 |
| --- | --- |
| 自定义 API Key | 仅存本机，不进入迁移包与同步备份，也不会发送给本站后端；使用时由浏览器直接向所选服务商发起请求。 |
| 公开内容审核 | 挂星与便签在入库前会经过审核；审核服务不可用时按失败关闭处理，不会默认放行。 |
| 第三方模型 | 经本站模型回信时，文本必然要发送给模型服务完成生成；本站应用层不存储，模型服务商侧的数据处理规则以其政策为准。 |

> [!WARNING]
> 温暖心灵岛是情绪陪伴与自我表达工具，不能替代专业心理咨询或医疗诊断。若你或身边的人正面临危机，请优先联系当地急救（110 / 120）或心理援助热线（如 12356），并尽量让可信赖的人陪在身边。

## 7. 运行与部署

### 7.1 生成线上拆分版

在仓库根目录执行：

```bash
node dev/build-dist.mjs
```

脚本读取 `温暖心灵岛final.html`，把其中内嵌的 base64 图片 / 音频还原为 `dist/assets/media/` 下的 113 个文件（天幕关键帧 76 帧、场景与插画 35 张 WebP、音频 2 段 MP3），并把 HTML 里的引用替换为相对路径；同时把内联样式与脚本合并、压缩为带内容哈希的 `dist/assets/app.<hash>.css` 与 `dist/assets/app.<hash>.js`（`defer` 加载，只保留 `<head>` 里的首屏主题脚本内联），生成约 118 KB 的 `dist/index.html`。`温暖心灵岛final.html` 本身不改，仍然双击离线可用；每次修改 final 后重新运行一次本脚本即可重建 `dist/`。启动入口 `boot()` 统一等到 `DOMContentLoaded` 才执行：合并后的 `defer` 脚本在 `readyState === 'interactive'` 时就开始跑，若仍按 `loading` 判断会立即启动，早于同文件后面的 shop / star / note 模块定义，导致挂星、便签墙等模块初始化缺失。线上首屏只需下载 HTML、样式、脚本与当前主题 / 场景用到的少量素材（天幕只取当前时刻相邻关键帧，全景图与杂货铺 / 粉碎机场景在进入后才加载，环境音只在选择时加载，联网字体在页面 `load` 后延后挂载）。

> [!NOTE]
> 构建脚本需要 Node.js 20.11+，无第三方依赖；它会重写 `dist/index.html`、`dist/assets/app.<hash>.css`、`dist/assets/app.<hash>.js` 与 `dist/assets/media/`，不会修改单文件离线版。

### 7.2 本地接口演练

```bash
node dev/serve-local.mjs
```

默认监听 `http://127.0.0.1:8123/functions/v1/app`；使用内存假数据库与假定上游，不需要真实 API Key，也不会访问或修改真实数据。

### 7.3 部署后端

线上版本由静态站点与 Edge Function 组成，函数逻辑名为 `app`，公网访问前缀是 `/functions/v1/app`。静态部署上传整个 `dist/` 目录：入口 `dist/index.html`，样式与脚本在 `dist/assets/app.<hash>.css` / `dist/assets/app.<hash>.js`，素材在 `dist/assets/media/`。

1. 部署 `functions/`；入口是 `functions/index.ts`。平台会在部署时注入 `functions/_qoder/backend.mjs`，仓库内不包含该目录。
2. 在 PostgreSQL 中执行 `schema.sql`，会在 `app` schema 下创建 7 张表：`stars`、`notes`、`jy_views`、`jy_config`、`jy_limiter`、`jy_migrations`、`jy_sync`。
3. 在站点后台配置 Secret（值只写在托管后台，不会进入仓库）：

| Secret | 用途 | 说明 |
| --- | --- | --- |
| `LLM_API_KEY` | 调用上游模型 | 缺少时 `/api/chat` 返回 503，前端回落到本地引擎；依赖审核的公开写入也会失败关闭 |
| `ALLOWED_ORIGINS` | 额外允许调用 `/api/chat`、`/api/review` 的来源 | 逗号分隔；同源请求始终放行，可留空 |
| `LLM_SYNC_MS` | 等待上游的同步时限（毫秒） | 按实际网络情况设置 |
| `PROBE_ENABLED` | 开启调试探针接口 | 生产环境请保持未设置或 `0` |

> [!NOTE]
> 前端按同源方式调用后端，服务不返回跨域 CORS 响应头。若前端与后端不在同一域名，请在同域通过反向代理把 `/functions/v1/app` 转发到函数；普通的纯静态托管（如 GitHub Pages）只能运行纯前端部分，不能直接调用跨域后端。

函数路由（公网地址都加 `/functions/v1/app` 前缀）：

| 分组 | 路由 | 说明 |
| --- | --- | --- |
| 探活 | `GET /api/health` | 不访问数据库，返回 `{"ok":true}` |
| 公开内容 | `GET/POST /api/stars`、`POST /api/stars/off`、`GET/POST /api/notes`、`POST /api/notes/off`、`POST /api/views` | 星星树、便签墙与自然日访客计数；发布与摘回按本机身份哈希鉴权 |
| 回信与审核 | `POST /api/chat`、`POST /api/review` | 树洞回信、人设工坊改句与公开内容审核；这两条会调用上游，要求同源 Origin |
| 数据迁移 | `POST /api/migrate/{put,get,off}` | 加密迁移包的短期存放、取回与作废 |
| 多设备同步 | `POST /api/sync/{head,snapshot/get,snapshot/put,backup/put,backup/list,backup/get,backup/off}` | 同步组头、最新快照与每台设备的加密备份 |

更完整的字段契约、限流桶、错误码与隐私红线见 [BACKEND_NOTES.md](BACKEND_NOTES.md)。

## 8. 项目结构

```text
温暖心灵岛/
├── 温暖心灵岛final.html   # 单文件离线版成品，双击可用（素材全部内联）
├── dist/index.html         # 线上部署入口（由 build-dist.mjs 生成）
├── dist/assets/app.*.css   # 合并压缩后的外链样式表（文件名带内容哈希）
├── dist/assets/app.*.js    # 合并压缩后的外链脚本（defer 加载，文件名带内容哈希）
├── dist/assets/media/      # 从 final 拆出的图片 / 音频素材，按场景按需加载
├── functions/              # Edge Function 入口与业务路由（Deno）
├── dev/                    # 本地测试、假数据库/假上游、拆分构建与 HTTP 演练
├── schema.sql              # PostgreSQL app schema（7 张表）
├── screenshots/            # README 界面实拍（截自线上小岛）
├── assets/                 # 场景视觉素材
│   └── readme/             # 本 README 的首图 banner 与流程图 flow（插件生成）
├── archive/demos/          # demo01–demo12 历史页面
├── archive/plans/          # plan01–plan11 历史方案与验收记录
├── BACKEND_NOTES.md        # 后端契约、隐私口径与验收记录
└── README.md
```

历史版本命名规则：`demoNN / planNN` 按创建时间排序；外部修改后返回的 HTML 在文件名末尾带「回N」标注；外部提供的原始素材带「-外部」标注。

## 9. 测试与验收

| 检查 | 命令 | 最近结果 |
| --- | --- | --- |
| 本地行为、隐私与迁移/同步断言 | `node dev/check.mjs` | 132 / 132 通过（2026-12-28 复核） |
| 真 HTTP 接口契约与负例 | `node dev/http-contract.mjs` | 34 / 34 通过（2026-12-28 复核） |
| 拆分部署产物构建 | `node dev/build-dist.mjs` | 现有产物：`dist/index.html` 118,036 B、`assets/app.13343cd4.css` 178,343 B、`assets/app.b2de2eb4.js` 413,521 B、`assets/media/` 113 个文件共 20,631,095 B（2026-12-28 重建，含 `boot()` 等待 `DOMContentLoaded` 修复） |

| 项目 | 说明 |
| --- | --- |
| 线上一致性 | 线上入口由仓库的 `dist/` 发布；托管平台会在 `</body>` 前自动注入「Qoder」水印脚本（约 57 KB），因此线上 HTML 为 175,078 B，与本地 `dist/index.html` 除水印外逐字符一致；线上 CSS / JS 走 gzip（实测下载 38,109 B / 132,088 B）。已复核：线上无残留 base64 素材，旧 `.jpg` / `.wav` 素材返回 404，`/functions/v1/app/api/health`、`/api/stars`、`/api/notes` 均返回 200；真实浏览器里「挂一颗星」可打开挂星瓶并计数、接住一颗星可打开阅读弹窗、便签墙已注入，`/api/review` 返回 `accept:true`，挂星→摘回全链路走通。 |
| 迁移与同步 E2E | 三台隔离无头 Edge 上做过 144 项端到端验收（迁移码可重复取、作废、覆盖刷新，同步确认、覆盖前备份、备份失败中止、恢复不上传、删除备份、换码断组等），完整记录见 [BACKEND_NOTES.md](BACKEND_NOTES.md) 第 9 节。 |

## 10. 常见问题

| 问题 | 回答 |
| --- | --- |
| 需要注册或登录吗？ | 不需要。私人信件和回信默认保存在当前浏览器；只有公开分享和迁移/同步等功能会把数据发到服务端。 |
| 离线版还能使用 AI 回信吗？ | 打开离线单文件时，本地人设引擎可用；使用 AI 回信需要对应接口或自备 Key 处于可连通状态，不通时会自动回落本地引擎。 |
| 我的信会被保存到服务器吗？ | 私人信件与回信留在本机；经本站请求模型时，当次文本会发给模型生成回复，但本站应用层不落库、不写日志。只有主动公开、导出或加入同步组才会额外存储或传输。 |
| 换设备时怎么带走记录？ | 从首页底部的「📦 迁移与同步」导出迁移包，或生成云端迁移码；自定义 API Key 不会进入迁移包。 |
| 可以部署到 GitHub Pages 吗？ | 可以托管纯前端部分；跨域后端不能从纯静态托管直接调用。需要完整联网功能时，请把 `/functions/v1/app` 放在同一域名下或通过反向代理转发。 |
| 这是专业的心理咨询吗？ | 不是。它只用于情绪陪伴与自我表达，不能替代专业心理咨询或医疗诊断。面临危机时，请优先联系当地急救（110 / 120）或心理援助热线（如 12356）。 |

## 11. AI 工具与团队分工

### 11.1 所使用的 AI 工具

| 工具 | 用途 |
| --- | --- |
| Qoder（CN） | 贯穿需求梳理、方案设计、前后端编码、无头浏览器自动化回归、部署上线与线上核验。 |
| DeepSeek API | 树洞回信、人设工坊 AI 改句与公开内容审核的受控上游；密钥只存在服务端，浏览器不接触。BYOK 模式下，用户自己的 Key 只留本地、不进入导出。 |

### 11.2 成员分工和实际贡献

| 成员 | 分工 |
| --- | --- |
| 苏佳靖 | 网页内容的策划，网页前端的设计与优化，网页的反复调试与改进，PPT 的制作 |
| 王婧钰 | 网页内容的策划，网页前端的设计与优化，网页的反复调试与改进 |
| 李梓涵 | 后端运营、前后端对接、功能组装改进和实现 |
| 肖钧泽 | 体验网页并反馈评价，宣传网页的制作 |

## 12. License（许可）

本项目仅供课程作品展示与学习交流使用。请勿在公开星星与便签中填写真实姓名、联系方式等可识别个人信息。

<p align="center"><sub>愿每一句没说出口的话，都有一盏灯接住。</sub></p>
