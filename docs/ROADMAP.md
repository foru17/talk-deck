# Talk Deck 产品路线

> 一份数据，每一块屏。One deck file. Every screen in the room.

Talk Deck 是跑在 Cloudflare 上的网页演讲引擎：内容写在一个 `slides.js` + `deck.json` 里，投屏、讲者副屏、手机遥控、观众直播间四块屏同步。官方实例 https://slide.zuoluo.tv 。

## 定位

| | Talk Deck | 传统 PPT / Keynote | Slidev / reveal.js | Slido / Mentimeter |
|---|---|---|---|---|
| 内容 | 一份 JS/JSON 数据 + 版式库，AI 友好 | 手工排版 | Markdown + Vue/HTML | 不管内容 |
| 讲者副屏 + 手机遥控 | 内置，跨设备经 DO 中继 | 需同机 | 有，偏本机 | 无 |
| 观众互动 | 留言、审核、上屏（Beta） | 无 | 无 | 核心功能，SaaS 订阅 |
| 部署 | 自己的 Cloudflare 账号，一条命令 | 文件分发 | 静态托管 | 第三方 SaaS |
| 构建 | 零依赖、零构建 | — | Node 构建链 | — |

目标用户：经常做技术/产品分享、想用 AI 写稿排版、在线下活动需要多端协同和现场互动的个人讲者与小团队。

## 已完成（v0.2，2026-12）

- **引擎**：15 种数据驱动版式、页内分步、开场视频、目录 G、讲稿 N、深浅色 D、全屏 F / 演示模式 P、声音 M、触屏滑动、hash 定位。
- **多 deck**：`site/d/<slug>/{deck.json, slides.js, assets/}`，一个 Worker 托管任意多场演讲；`/d/<slug>/` 投屏、`/presenter` 副屏、`/remote` 手机、`/live` 观众、`/admin` 管理中台。
- **配置化**：`deck.json` 管 meta、主题 preset（talkdeck / mono / warm）、亮暗模式、token 覆盖（白名单 + 校验）、功能开关、直播参数；`npm run check` 校验 schema。
- **设计 tokens**：基础 → 语义 → 组件三层，`light-dark()` 一次声明亮暗，`color-mix()` 派生强调色；对比度测试 `npm run test:contrast`。见 [TOKENS.md](TOKENS.md)。
- **远端同步**：BroadcastChannel 同机 + Durable Object WebSocket 跨设备；心跳回执判死重连、断线补发当前页、副屏未响应提示；`npm run test:sync`。
- **直播模式（Beta）**：LiveRoom DO（SQLite + Hibernation），先审后发、上屏 / 置顶 / 撤下 / 删除 / 封禁 / 清屏、屏蔽词（字面量）、HMAC 派生的限时管理链接与一键撤销、全套硬上限与紧急停用。见 [LIVE.md](LIVE.md)。
- **官网**：落地页 + 版式画廊，`wrangler deploy --env official`。

## 下一步

### P1 · 让同事能独立用起来
- [ ] `npx create-talk-deck <slug>`：交互式生成一个新 deck 目录（不引运行时依赖，脚本放 scripts/）。
- [ ] 版式补充：`quote`（大字引用 + 出处）、`code`（代码块带高亮行）、`timeline`、`table`。
- [ ] 讲稿导出 PDF / 打印样式；`?print` 一页一张。
- [ ] 观众端「跟随翻页」：观众手机上同步显示当前页（只读，复用 screen 角色）。
- [ ] 每场演讲的 og 图自动生成（封面页截图）。

### P2 · 直播增强
- [ ] 点赞 / 快速表情（只计数，不落库逐条）。
- [ ] 投票（管理端发起、观众单选、结果上屏）。
- [ ] 留言导出（演讲结束后管理员下载 CSV，随后清库）。
- [ ] 可选 Turnstile（观众首次发言时校验，防脚本刷屏）。
- [ ] 可选 LLM 预审（Workers AI，带每日调用硬上限；只打「疑似」标记，不自动删）。

### P3 · 托管与多人
- [ ] 纯 JSON deck 上传：`deck.json + slides.json + assets → R2`，发布 token，不执行上传者的 JS（版式已全部数据驱动 + `esc()`，主题 token 已白名单，是这一步的前提）。
- [ ] 主题编辑器：在线调 token，导出 `theme` 片段。
- [ ] 多场次房间：同一 deck 多次演讲，各自独立的直播间与留言。
- [ ] i18n：引擎 UI 中英文切换。
- [ ] 独立文档站。

## 原则

- 零构建、零运行时依赖；内容即数据，AI 能直接写。
- 公开端点一律有具名硬上限 + 反向测试；计费资源先有告警再上线。
- 观众内容默认先审后发、只用 textContent 渲染、24 小时自动清除。
- 每次 UI 改动看桌面 / 手机 / 暗色三张图。
