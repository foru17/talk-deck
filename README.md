# talk-deck · 网页演讲幻灯片模板

一套零依赖、零构建的网页幻灯片：投屏页 + 讲者视图 + 手机遥控翻页，内容集中在一个文件里。适合 20–30 分钟的技术/产品分享。

- 15 种通用版式，亮色 / 暗色 / 手机竖屏都已适配
- 每页带口播、台上动作、转场句和时长，自动算出整场时间线
- 讲者视图（副屏）：当前页 / 下一页缩略图、逐页讲稿、计时、预算
- 手机扫码：提词 + 遥控翻页（经 Cloudflare Durable Object 中继）
- 开场视频页：首次前进有声播放、防翻页笔连按
- 页内分步揭示，翻页笔（PageUp / PageDown）可用

所有图片、视频都是占位素材，换成你自己的即可。

## 本地运行

需要 Python 3（只用来起静态服务）和 Node 18+（跑校验脚本）。

```bash
git clone https://github.com/foru17/talk-deck.git my-talk && cd my-talk
npm run dev          # = python3 -m http.server 4320 --bind 127.0.0.1 --directory site
# 打开 http://127.0.0.1:4320
npm run check        # 校验：页 id 唯一、版式存在、素材存在、总时长不超预算
```

本地 `http.server` 下，投屏页与讲者视图在同一浏览器里经 BroadcastChannel 同步；手机遥控需要部署后（HTTPS + WebSocket）才可用，或用 `npx wrangler dev` 在本地起 Worker 试。

## 快捷键

| 键 | 作用 |
|---|---|
| → / ↓ / 空格 / PageDown | 下一步（页内有分步时先逐步出现，出完再翻页） |
| ← / ↑ / PageUp | 上一步 |
| Home / End | 第一页 / 最后一页 |
| G | 目录 |
| N | 讲稿抽屉 |
| D | 深浅色切换 |
| F | 全屏 |
| M | 当前页所有视频开 / 关声音 |
| 空格（开场页） | 播放 / 暂停开场片 |

工具栏的「副屏」打开讲者视图，「手机」弹出二维码。触屏左右滑动也能翻页。URL 带 `#页id` 可直接定位到某页。

## 改内容

**只改 `site/slides.js`**。文件头注释写了每个字段和每种版式的 `data` 结构。

```js
export const TALK = {
  title: '演讲标题', subtitle: '副标题', speaker: '你的名字', event: '活动名',
  date: '示例日期', time: '示例时间',
  budgetSeconds: 1200,                     // 整场上限（秒），check 超出即失败
  // brand: { logo: 'assets/xxx.svg', text: '主办方' },   // 可选：每页角标
};
```

每一页：

```js
{
  id: 'scope',              // 唯一英文锚点，用于 URL #scope
  chapter: '方法',           // 章名：目录分组、页眉小字
  seconds: 65,              // 本页预算秒数（口播字数 ÷ 3 + 停顿，按你自己的语速调）
  layout: 'statement',      // 版式名，见下表
  title: '给第一版划一条线',   // 页眉标题 + 目录
  data: { ... },            // 版式内容，只写纯文本和 assets/ 下的路径
  say: '……',                // 口播原文（讲者视图大字显示）
  do: '……',                 // 台上动作：指哪里、停几秒、按几次 →
  next: '……',               // 转场句：翻页前说的最后一句；末页留空则显示 QA
  // dark: true,            // 可选：强制深色页
}
```

`QA` 数组是答疑预案，最后一页的讲稿和讲者视图会显示。

### 版式

| layout | 用途 | data 要点 |
|---|---|---|
| `opener` | 开场视频 | `src, poster, label, hint, caption?` |
| `cover` | 封面 | `event, headline, highlight, subtitle, speaker, role, avatar, image?` |
| `profile` | 自我介绍 + 平台数字 | `avatar, name, bio, platforms[{logo?, name, value, unit, step?}]` |
| `statement` | 大字观点 + 要点 | `quote, highlight, points[{text, step}]` |
| `pipeline` | 流程步骤 | `text, items[{label, text}]` |
| `logoWall` | 工具 / 产品墙 | `items[{logo?, name, text}]`（没 logo 显示首字） |
| `peopleCards` | 人物卡 | `items[{avatar, name, text, image}]` |
| `compare` | 前后对比 | `before{src,label,text}, after{src,label,text,step}` |
| `carousel3d` | 多图 3D 轮播 | `items[{src, label}]`，建议 3–5 张 |
| `rounds` | 多轮方案对比 + 选中 | `items[{src, label, text, selected?}]` |
| `phoneShots` | 手机截图 1–3 张 | `items[{src, label}]` |
| `videoStage` | 录屏 + 说明 | `src, poster, label, heading, text, playAt?` |
| `barStats` | 大数字 + 数据条 | `value, label, items[{label, value, percent}]` |
| `checklist` | 清单 | `items[{label, text}]` |
| `end` | 结束页 | `headline, highlight, text, links[{label, href}], qr?, qrLabel?` |

### 分步揭示

列表项、`before/after`、链接等都可以加 `step: 1 / 2 / 3`：按 → 时按序出现，同号同时出现，省略即常显。`videoStage` 的 `playAt: 1` 表示按到第 1 步才开始播放。

### 加一页

1. 在 `SLIDES` 里复制一页相近版式的条目，改 `id`、`title`、`data`、讲稿。
2. 素材放进 `site/assets/`，在 `data` 里写 `'assets/文件名'`。
3. `npm run check` 通过后刷新浏览器。

要新增版式：在 `site/layouts.js` 里加一个 `名字: (s) => html` 函数（文本一律用 `esc()`），样式写进 `site/layouts.css`，再在 `slides.js` 用这个名字。

### 换主题色

设计 token 在 `site/style.css` 顶部（亮色）和 `prefers-color-scheme: dark` / `[data-theme="dark"]` 两段（暗色）。改 `--accent`、`--grad` 等即可。改完两种模式都看一遍对比度。

### 导出讲稿

```bash
node scripts/script.mjs    # 生成 SCRIPT.md：按章节的完整口播稿 + 时间线 + QA（已在 .gitignore，需要时自行提交）
```

## 讲者视图与手机遥控

- 投屏电脑：主屏全屏放 `index.html`，点「副屏」在另一块屏打开讲者视图（同浏览器自动配对）。讲者视图里「实时画面」可以用屏幕共享镜像投屏窗口。
- 手机：点「手机」扫码，手机上是大字提词 + 上一页 / 下一页按钮。需要部署到 HTTPS 域名。
- 配对靠 URL 里的 `?pair=xxxx`，每个浏览器会话随机生成，多人同时演示互不干扰。

## 部署到 Cloudflare Workers

`worker.js` 把 `site/` 当静态资源，并在 `/sync/<pair>` 提供 WebSocket 中继（Durable Object，Hibernation 模式；每房间最多 8 个连接、单条消息 ≤ 512 字节、只转发翻页消息类型，**不要去掉这些限制**）。

**部署前先管住费用**：

1. 不需要手机遥控时，优先只部署静态站点（见本节末尾），不开 Durable Object，就没有按量计费风险。
2. 要用中继：先在 Cloudflare 后台 → Billing 配好用量告警；付费计划再到 Spend Management 给 Workers / Durable Objects 设支出上限。告警本身不会停止消费，上限的生效也有延迟。
3. Hibernation 只省空闲时长，WebSocket 消息仍按请求计费；免费计划 DO 每日额度用完后中继会失败，演讲当天别和别的项目共用账号额度。
4. 中继是公开端点：任何拿到配对码的人都能翻你的页。中继只转发翻页协议的几种消息（`goto` / `nav` / `opener` / `hello`，≤ 512 字节），不能当通用消息通道用；讲完可以 `npx wrangler delete` 或停掉 Worker。

**讲稿是公开的**：`slides.js` 里的口播、台上动作和 QA 会随站点一起发布，任何人打开 `presenter.html` 都能看到。别把内部数据、未公开信息写进讲稿；需要保密就只在本地放映。

```bash
npx wrangler login
npx wrangler deploy          # 默认发布到 talk-deck.<你的子域>.workers.dev
```

- 自定义域名：取消 `wrangler.jsonc` 里 `routes` 的注释，改成你自己的域名。
- Worker 名字在 `wrangler.jsonc` 的 `name`，多场演讲各用一个名字，避免互相覆盖。
- 本地调中继：`npx wrangler dev`，打开两个标签页 `http://localhost:8787/?ws&pair=abc12345`，互相翻页。本地 http 下「手机」弹窗里的二维码不带 `?ws`，手机扫了连不上中继，真机遥控请用部署后的 HTTPS 地址。

不需要手机遥控的话，`site/` 目录可以直接丢到任何静态托管（GitHub Pages、Vercel、Netlify），同机讲者视图照常可用。

## 目录

```
site/
  index.html        投屏页
  presenter.html/js 讲者视图 / 手机提词
  slides.js         ← 唯一内容源
  layouts.js        版式渲染函数
  layouts.css       版式样式
  app.js            引擎：翻页、分步、开场片、目录、讲稿、主题、同步
  style.css         设计 token + 引擎 UI
  sync.js           BroadcastChannel + WebSocket 配对同步
  icons.js          通用 UI 图标（Lucide，ISC）
  vendor/qrcode.mjs 二维码（Kazuhiko Arase，MIT）
  assets/           占位素材
scripts/check.mjs   校验
scripts/script.mjs  导出讲稿
worker.js           Cloudflare Worker + 翻页中继
```

## 用 AI 改这份模板

仓库根目录的 `AGENTS.md` 写给 Claude Code / Codex 等编码助手：改哪个文件、怎么验收。把你的大纲和素材交给它，让它按版式表填 `slides.js` 即可。

## License

MIT。`site/vendor/qrcode.mjs` 版权归 Kazuhiko Arase（MIT）；`site/icons.js` 的图标路径改写自 Lucide（ISC），声明见 LICENSE。
