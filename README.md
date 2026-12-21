# Talk Deck · 一份数据，每一块屏

One deck file. Every screen in the room.

一套零构建的网页演讲引擎。每场演讲有自己的配置、页面和素材，投屏页、副屏和手机共用这份内容。

- 15 种通用版式，亮色 / 暗色 / 手机竖屏都已适配
- 主题预设与设计令牌，支持自定义双色、字体和圆角
- 直播留言可先审后发或先发后审，支持管理、置顶与上屏
- 每页带口播、台上动作、转场句和时长，自动算出整场时间线
- 讲者视图（副屏）：当前页 / 下一页缩略图、逐页讲稿、计时、预算
- 手机扫码：提词 + 遥控翻页（经 Cloudflare Durable Object 中继）
- 开场视频页：首次前进有声播放、防翻页笔连按
- 页内分步揭示，翻页笔（PageUp / PageDown）可用

所有图片、视频都是占位素材，换成你自己的即可。

## 本地运行

使用 Node.js 22+。22 系列请使用 22.15.0 或更新版本，校验脚本需要 [module.registerHooks](https://nodejs.org/api/module.html#moduleregisterhooksoptions)。可选的静态模式需要 Python 3。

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
| L | 打开观众留言二维码（需开启直播） |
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
- `features` 的值须为布尔值。`toc`、`notes` 控制投屏页按钮及 G、N 快捷键，`presenter`、`remote` 控制副屏和手机入口。`opener: false` 会从投屏、讲者视图和时间线跳过开场片。`live` 控制直播入口，省略时关闭。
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

颜色按亮色、暗色成对填写，支持十六进制、`rgb()`、`hsl()`。圆角倍数为 0.5–2（含端点），字体栈可含英文字母、数字、下划线、空白、逗号、引号和连字符。改完请在两种模式下检查对比度。

### 导出讲稿

```bash
node scripts/script.mjs demo    # 生成 SCRIPT.md：按章节的完整口播稿 + 时间线 + QA（已在 .gitignore，需要时自行提交）
```

## 讲者视图与手机遥控

- 投屏电脑：主屏全屏放 `/d/<slug>/`，点「副屏」在另一块屏打开讲者视图（同浏览器自动配对）。讲者视图里「实时画面」可以用屏幕共享镜像投屏窗口。
- 手机：点「手机」扫码，手机上是大字提词 + 上一页 / 下一页按钮。需要部署到 HTTPS 域名。
- 投屏页按 slug 在本地保存随机配对码。讲者链接 `/d/<slug>/presenter?pair=…` 和手机链接 `/d/<slug>/remote?pair=…` 指向同一个自适应页面。

## 直播模式

在 `deck.json` 设置 `features.live: true`，保留 `live.chat: true`。demo 已开启入口，新房间默认关闭留言。纯静态预览不提供直播服务。

1. 本地使用以下命令创建临时密钥文件（已有文件时请保留原值）。先启动服务，在另一个终端签发管理链接。两个进程必须使用同一串密钥。

   ```bash
   (umask 077; set -C; printf 'LIVE_ADMIN_SECRET=%s\n' "$(openssl rand -hex 32)" > .dev.vars)
   npm run dev
   # 另一个终端，在项目根目录
   source .dev.vars
   LIVE_ADMIN_SECRET="$LIVE_ADMIN_SECRET" node scripts/live-key.mjs demo
   ```

2. 将输出的第二行路径接到 `http://127.0.0.1:4320` 后打开，点击「开启留言」。管理链接默认有效 8 小时，页面读取后清除片段，刷新需重新输入密钥。不要公开管理链接、签名密钥或提交 `.dev.vars`。线上用 HTTPS，在 Worker 设置同名 secret，将实际 Origin 加入 `ALLOWED_ORIGINS`。
3. 在投屏页按 **L** 或点「直播」，观众扫码打开 `/d/demo/live`。真机需使用观众可访问的地址。投屏页此时才连接直播，也可用 `?live=1` 直接连接。同一标签页按 slug 记住选择，刷新后恢复。预览页始终不连直播。讲者副屏需点「连接直播留言」，只读显示当前上屏和最近 5 条已通过留言。
4. `live.moderation` 支持 `pre`（默认，先审后发）和 `post`（先发后审）。规则按字面匹配，命中后转入待审。`live.onscreen` 可选底部浮层 `toast` 或右栏 `sidebar`。「撤下」只结束上屏，「清屏」清空队列和上屏、置顶，已发送至观众设备的内容无法收回。

**合规与费用**　用 `live.notice` 告知观众审核方式、公开展示范围、留存时间和发布要求。首个直播连接启动 24 小时倒计时，到期清库。管理员重置会清空留言、关闭发言、断开公共连接，重开 24 小时场次。每个到期周期最多重置 3 次，撤销的密钥不会复活。

每场最多 300 个公共连接（含投屏和讲者，可用 `live.maxViewers` 下调），单 IP 最多 150 个，10 秒内未发 hello 则断开。公共连接累计 20,000 次、入站 100 万帧、写入预算 10 万行。管理员每场独立握手 200 次，最多 3 人已认证、5 人待认证。每个到期周期最多 2 万次有效管理操作。应用配额无法限制全部平台费用，上线前配置用量告警。详见 [直播协议与硬上限](docs/LIVE.md#硬上限)。

紧急停用时先关闭留言、撤销管理链接，再将 Worker 变量 `LIVE_ENABLED=0` 发布。开关拦截新请求，已有连接需另行关闭。撤销后用更高的 `--ver` 重新签发，详见 [鉴权与运维](docs/LIVE.md#鉴权与运维)。

## 部署到 Cloudflare Workers

`worker.js` 把 `site/` 当静态资源，并在 `/api/sync/<pair>`（兼容 `/sync/<pair>`）提供 WebSocket 中继（Durable Object，Hibernation 模式；每房间最多 8 个连接、单条消息 ≤ 512 字节、只转发翻页消息类型，**不要去掉这些限制**）。

翻页和直播的 WebSocket 握手共用 `ALLOWED_ORIGINS`，填逗号分隔的完整来源（含协议和端口，不加尾斜杠）。翻页连接每 10 秒最多 20 帧，累计 5,000 帧，自动回复的 ping 除外。首次连接 6 小时后关闭全房连接，后来加入不会延期。

**部署前先管住费用**

1. 不需要手机遥控时，优先只部署静态站点（见本节末尾），不开 Durable Object，就没有按量计费风险。
2. 启用中继或直播前，先在 Cloudflare 后台确认 Billing 用量告警已配置。告警不会自动停止消费，休眠也无法免去全部消息费用。
3. 默认环境与 official 都绑定 `API_RL`（命名空间 `1001`）。`/api/sync/<pair>`、`/sync/<pair>` 和 `/api/live/*` 共用每 IP 每 60 秒 600 次的入口限速（只计握手和 /state 请求，不计 WS 消息），超限返回 429。会场共用出口时约可容纳 300 人在一分钟内同时扫码。该[限速绑定](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)按 Cloudflare 节点近似计数。建议另在 zone 为 `/api/*` 和兼容路径 `/sync/*` 配置 [WAF 限速规则](https://developers.cloudflare.com/waf/rate-limiting-rules/)。
4. 中继是公开端点：任何拿到配对码的人都能翻你的页。中继只转发翻页协议的几种消息（`goto` / `nav` / `opener` / `hello`，≤ 512 字节），不能当通用消息通道用；讲完可以 `npx wrangler delete` 或停掉 Worker。

**讲稿是公开的**：`slides.js` 里的口播、台上动作和 QA 会随站点一起发布，任何人打开 `/d/<slug>/presenter` 都能看到。别把内部数据、未公开信息写进讲稿；需要保密就只在本地放映。

```bash
npx wrangler login
npx wrangler deploy          # 默认发布到 talk-deck.<你的子域>.workers.dev
```

- 自定义域名：取消 `wrangler.jsonc` 里 `routes` 的注释，改成你自己的域名。
- 默认环境的 `HOME_DECK` 是 `demo`，访问根路径会跳转到 `/d/demo/`。同一个 Worker 可以托管多场演讲。
- 启用官方直播前，用 `npx wrangler secret put LIVE_ADMIN_SECRET --env official` 交互录入与签发端相同的随机密钥。该命令会更新线上环境，只做打包检查时跳过。
- 急停时将目标环境的 `LIVE_ENABLED` 或 `SYNC_ENABLED` 设为字符串 `"0"` 并发布，对应的新请求返回 503，已有连接需另行关闭。恢复时改回 `"1"`。
- 官方环境 `official` 对应 `slide.zuoluo.tv`，明确关闭 workers.dev 和预览 URL。`HOME_DECK` 为空时根路径读取 `site/www/index.html`，`/gallery` 读取 `site/www/gallery.html`。用 `npx wrangler deploy --dry-run --env official` 检查打包。如果你的 Cloudflare 登录下有多个账号，部署前先 `export CLOUDFLARE_ACCOUNT_ID=<你的账号 ID>`（不要写进 `wrangler.jsonc` 再提交）。首次绑定自定义域名后，证书签发通常需要几分钟到十几分钟，期间 HTTPS 握手会失败。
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
    tokens.css      主题预设与设计令牌
    style.css       通用样式与主题
    live.*          观众页、连接协议和投屏留言
    admin.*         直播管理与审核
    sync.js         同机广播与跨设备中继
    vendor/         二维码模块
  www/              官网与版式画廊（独立维护）
docs/*              直播协议、主题令牌、路线图与发布资料
scripts/live-key.mjs  签发限时管理链接
scripts/check.mjs   逐个校验 deck
scripts/script.mjs  按 slug 导出讲稿
worker.js           路由与 SyncRoom
src/live-room.js    直播房间、鉴权与审核
```

## 用 AI 改这份模板

仓库根目录的 `AGENTS.md` 写给 Claude Code / Codex 等编码助手：改哪个文件、怎么验收。把你的大纲和素材交给它，让它按版式表填 `slides.js` 即可。

## License

MIT。`site/engine/vendor/qrcode.mjs` 版权归 Kazuhiko Arase（MIT）；`site/engine/icons.js` 的图标路径改写自 Lucide（ISC），声明见 LICENSE。
