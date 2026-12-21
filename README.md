# Talk Deck · 一份数据，每一块屏

One deck file. Every screen in the room.

一套零构建的网页演讲引擎。每场演讲有自己的配置、页面和素材，投屏页、副屏和手机共用这份内容。

- 15 种通用版式，亮色 / 暗色 / 手机竖屏都已适配
- 每页带口播、台上动作、转场句和时长，自动算出整场时间线
- 讲者视图（副屏）：当前页 / 下一页缩略图、逐页讲稿、计时、预算
- 手机扫码：提词 + 遥控翻页（经 Cloudflare Durable Object 中继）
- 开场视频页：首次前进有声播放、防翻页笔连按
- 页内分步揭示，翻页笔（PageUp / PageDown）可用

所有图片、视频都是占位素材，换成你自己的即可。

## 本地运行

推荐 Node.js 24 或更新版本。校验脚本使用 Node.js 的 `module.registerHooks`。可选的静态模式需要 Python 3。

```bash
git clone https://github.com/foru17/talk-deck.git my-talk && cd my-talk
npm run check        # 遍历 site/d/*/，正常时输出 CHECK OK
npm run dev          # npx wrangler dev --local --port 4320
# 打开 http://127.0.0.1:4320/d/demo/
```

只需本机预览时，可以改用 `npm run dev:static`。Python 的 `http.server` 也提供 `/d/demo/` 和讲者视图，只有同一浏览器内的 BroadcastChannel 同步。端口被占用时可用 `PORT=14320 npm run dev:static`。

`npm run test:sync` 会启动本地 Worker 和代理测试中继，使用端口 8799 和 8800。配置校验的反例用 `node scripts/check.mjs --deck-dir scripts/fixtures` 单独运行，预期以非零状态退出。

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
| P | 演示模式 |
| M | 当前页所有视频开 / 关声音 |
| 空格（开场页） | 播放 / 暂停开场片 |

工具栏的「副屏」打开讲者视图，「手机」弹出二维码。触屏左右滑动也能翻页。URL 带 `#页id` 可直接定位到某页。

## 加一场演讲

复制 `site/d/demo` 为 `site/d/<slug>`。slug 使用英文字母、数字、下划线或连字符。

```bash
cp -R site/d/demo site/d/my-talk
# 修改 site/d/my-talk/deck.json 和 site/d/my-talk/slides.js，替换 assets/ 中的素材
npm run check
# 开发服务中打开 /d/my-talk/
```

### deck.json

```json
{
  "meta": { "title": "演讲标题", "subtitle": "副标题", "speaker": "讲者", "event": "活动名", "lang": "zh-CN" },
  "brand": { "logo": "assets/placeholder-logo.svg", "text": "主办方" },
  "theme": { "preset": "talkdeck", "mode": "auto", "tokens": {} },
  "features": { "toc": true, "notes": true, "presenter": true, "remote": true, "opener": true, "live": false }
}
```

- `meta.title` 必填。工具栏和网页标题读取 `meta`，可用 `ogImage` 指定分享图片。封面的标题、活动、副标题、讲者、角色以及自我介绍页的姓名默认取自 `meta`，页面可单独覆盖。`date`、`time` 用于讲稿导出。
- `brand` 是可选的每页角标。所有素材用相对当前 deck 的路径，如 `assets/logo.svg`。
- `features` 的值须为布尔值。`toc`、`notes` 控制投屏页按钮及 G、N 快捷键，`presenter`、`remote` 控制副屏和手机入口。`opener: false` 会从投屏、讲者视图和时间线跳过开场片。`live` 默认关闭，当前只预留接口。
- `slides.js` 导出 `SLIDES`、`QA` 和 `budgetSeconds`（整场上限，默认 1200 秒）。文件头列出了版式的字段。

### 改一页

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
2. 素材放进 `site/d/<slug>/assets/`，在 `data` 里写 `'assets/文件名'`。
3. `npm run check` 通过后刷新浏览器。

要新增版式：在 `site/engine/layouts.js` 里加一个 `名字: (s) => html` 函数（文本一律用 `esc()`），样式写进 `site/engine/layouts.css`，再在 `slides.js` 用这个名字。

### 换主题色

在 `deck.json` 设置 `theme.preset`（`talkdeck`、`mono`、`warm`）和 `theme.mode`（`auto`、`light`、`dark`）。D 键手动切换的偏好按 slug 保存。可用 `theme.tokens` 覆盖以下四项。

```json
{
  "accent": ["#00695f", "#61e1c3"],
  "accent-2": ["#185aa4", "#8fc4ff"],
  "radius-scale": 1,
  "font": "system-ui, sans-serif"
}
```

颜色按亮色、暗色成对填写，支持十六进制、`rgb()`、`hsl()`。圆角倍数为非负数，字体栈可含英文字母、数字、下划线、空白、逗号、引号和连字符。改完请在两种模式下检查对比度。

### 导出讲稿

```bash
node scripts/script.mjs demo    # 生成 SCRIPT.md：按章节的完整口播稿 + 时间线 + QA（已在 .gitignore，需要时自行提交）
```

## 讲者视图与手机遥控

- 投屏电脑：主屏全屏放 `/d/<slug>/`，点「副屏」在另一块屏打开讲者视图（同浏览器自动配对）。讲者视图里「实时画面」可以用屏幕共享镜像投屏窗口。
- 手机：点「手机」扫码，手机上是大字提词 + 上一页 / 下一页按钮。需要部署到 HTTPS 域名。
- 投屏页按 slug 在本地保存随机配对码。讲者链接 `/d/<slug>/presenter?pair=…` 和手机链接 `/d/<slug>/remote?pair=…` 指向同一个自适应页面。

## 部署到 Cloudflare Workers

`worker.js` 把 `site/` 当静态资源，并在 `/api/sync/<pair>`（兼容 `/sync/<pair>`）提供 WebSocket 中继（Durable Object，Hibernation 模式；每房间最多 8 个连接、单条消息 ≤ 512 字节、只转发翻页消息类型，**不要去掉这些限制**）。

**部署前先管住费用**：

1. 不需要手机遥控时，优先只部署静态站点（见本节末尾），不开 Durable Object，就没有按量计费风险。
2. 要用中继：先在 Cloudflare 后台 → Billing 配好用量告警；付费计划再到 Spend Management 给 Workers / Durable Objects 设支出上限。告警本身不会停止消费，上限的生效也有延迟。
3. Hibernation 只省空闲时长，WebSocket 消息仍按请求计费；免费计划 DO 每日额度用完后中继会失败，演讲当天别和别的项目共用账号额度。
4. 中继是公开端点：任何拿到配对码的人都能翻你的页。中继只转发翻页协议的几种消息（`goto` / `nav` / `opener` / `hello`，≤ 512 字节），不能当通用消息通道用；讲完可以 `npx wrangler delete` 或停掉 Worker。

**讲稿是公开的**：`slides.js` 里的口播、台上动作和 QA 会随站点一起发布，任何人打开 `/d/<slug>/presenter` 都能看到。别把内部数据、未公开信息写进讲稿；需要保密就只在本地放映。

```bash
npx wrangler login
npx wrangler deploy          # 默认发布到 talk-deck.<你的子域>.workers.dev
```

- 自定义域名：取消 `wrangler.jsonc` 里 `routes` 的注释，改成你自己的域名。
- 默认环境的 `HOME_DECK` 是 `demo`，访问根路径会跳转到 `/d/demo/`。同一个 Worker 可以托管多场演讲。
- 官方环境 `official` 对应 `slide.zuoluo.tv`，`HOME_DECK` 为空时根路径读取 `site/www/index.html`，`/gallery` 读取 `site/www/gallery.html`。用 `npx wrangler deploy --dry-run --env official` 检查打包。
- 本地调中继时运行 `npm run dev`，分别打开 `/d/demo/?ws&pair=abc12345` 和 `/d/demo/presenter?ws&pair=abc12345`。本地 HTTP 下二维码不带 `ws`，真机遥控请用部署后的 HTTPS 地址。
- 纯静态托管需要把 `/d/<slug>/` 重写到 `/engine/deck.html`，把同目录的 `presenter`、`remote` 重写到 `/engine/presenter.html`，保留浏览器原地址。资源路径从站点根目录解析。

## 目录

```
site/
  d/<slug>/         每场演讲各一份 deck.json、slides.js 和 assets/
  engine/
    deck.html       投屏壳
    presenter.html  副屏和手机壳
    load.js         加载演讲并应用主题
    config.js       配置校验、页面默认值和开场片过滤
    app.js          投屏与翻页
    presenter.js    讲者视图与手机遥控
    layouts.js      版式渲染函数，样式在 layouts.css
    style.css       通用样式与主题
    sync.js         同机广播与跨设备中继
    vendor/         二维码模块
  www/              官网与版式画廊（独立维护）
scripts/check.mjs   逐个校验 deck
scripts/script.mjs  按 slug 导出讲稿
worker.js           路由与 SyncRoom
src/live-room.js    LiveRoom 接口占位
```

## 用 AI 改这份模板

仓库根目录的 `AGENTS.md` 写给 Claude Code / Codex 等编码助手：改哪个文件、怎么验收。把你的大纲和素材交给它，让它按版式表填 `slides.js` 即可。

## License

MIT。`site/engine/vendor/qrcode.mjs` 版权归 Kazuhiko Arase（MIT）；`site/engine/icons.js` 的图标路径改写自 Lucide（ISC），声明见 LICENSE。
