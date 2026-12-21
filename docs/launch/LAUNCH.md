# Talk Deck 发布物料

本文件是宣传稿草稿，由本人账号发布，AI 不代发。所有数字和功能以仓库当前实现为准。

## 品牌

- **名称**：Talk Deck
- **Slogan**：一份数据，每一块屏。/ One deck file. Every screen in the room.
- **一句话**：跑在 Cloudflare 上的开源网页演讲引擎——投屏、讲者副屏、手机遥控、观众直播间，四块屏同步。
- **官网**：https://slide.zuoluo.tv
- **在线 Demo**：https://slide.zuoluo.tv/d/demo/
- **GitHub**：https://github.com/foru17/talk-deck
- **品牌色**：亮 `#00695f` → `#185aa4`，暗 `#61e1c3` → `#8fc4ff`
- **Logo**：两块错位圆角屏 + 同步点（`site/www/assets/logo.svg`、`logo-mark.svg`）

## 核心卖点（按优先级）

1. **内容是一份数据**：`slides.js` + `deck.json`，15 种版式，AI 直接能写、能改，不用拖拽排版。
2. **四块屏同步**：投屏页、讲者副屏（缩略图 / 逐页讲稿 / 计时 / 预算）、手机扫码提词遥控、观众直播间。跨设备经 Durable Object 中继，心跳判死自动重连。
3. **直播留言（Beta）**：观众扫码留言，主持人在管理中台审核、上屏、置顶、撤下；默认先审后发、24 小时自动清除。
4. **部署在你自己的 Cloudflare**：零依赖、零构建，`npx wrangler deploy` 一条命令；多场演讲放在同一个 Worker 里。
5. **可配置**：三套主题、亮暗、token 覆盖、功能开关。

## X（中文，≤ 280 字）

> 把我做演讲用的网页幻灯片开源了：Talk Deck。
>
> 内容只是一份 slides.js，15 种版式；投屏、讲者副屏、手机遥控、观众留言四块屏同步，跑在你自己的 Cloudflare 上，零依赖零构建。
>
> 留言先审后上屏，管理中台一键置顶 / 撤下。
>
> Demo：slide.zuoluo.tv
> GitHub：github.com/foru17/talk-deck

## X（English）

> Open-sourced the web slide engine I use for talks: Talk Deck.
>
> One slides.js file, 15 data-driven layouts. Projector, presenter view, phone remote and an audience live chat stay in sync — on your own Cloudflare account, zero deps, zero build.
>
> Demo: slide.zuoluo.tv · Code: github.com/foru17/talk-deck

## 即刻 / 朋友圈（长一点）

> 做了几场线下分享，每次都在 Keynote 里拖拽排版、找人帮忙翻页、现场问答靠喊。这次把自己用的网页幻灯片整理成了一个开源项目 Talk Deck：
>
> · 内容写在一份 slides.js 里，交给 AI 改稿、排版都很顺；
> · 电脑投屏，iPad 当讲者副屏看讲稿和计时，手机扫码就能翻页；
> · 观众扫码留言，我在后台审核后挑几条上屏，回答完撤下；
> · 部署在 Cloudflare，一条命令上线，演讲结束直播留言 24 小时自动清除。
>
> 在线看：slide.zuoluo.tv　代码：github.com/foru17/talk-deck

## 20 秒演示录屏脚本

| 秒 | 画面 | 字幕 |
|---|---|---|
| 0–3 | 官网首屏，光标点「打开在线 Demo」 | 一份数据，每一块屏 |
| 3–7 | 投屏页按 → 翻两页，分步出现 | 15 种版式，内容只是 slides.js |
| 7–11 | 分屏：左投屏、右 iPad 讲者视图，右边点「下一页」，左边同步 | 讲者副屏：讲稿、计时、预算 |
| 11–14 | 手机扫二维码，手机上点下一页 | 手机扫码遥控 |
| 14–18 | 观众手机发留言 → 管理中台点「通过」「上屏」→ 投屏出现留言浮层 | 留言审核后上屏 |
| 18–20 | 终端 `npx wrangler deploy`，落版 logo + slide.zuoluo.tv | 部署到你自己的 Cloudflare |

录屏时：测有声视频后关闭浏览器自动化会话（会外放）；观众留言用示例文字，不出现真实观众信息。
