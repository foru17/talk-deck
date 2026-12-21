# AGENTS.md · 给编码助手的说明

Talk Deck 是零构建的多演讲网页幻灯片引擎。帮用户做演讲时按下面来。

## 改什么

- 加一场演讲时，复制 `site/d/demo` 为 `site/d/<slug>`，改 `deck.json` 和 `slides.js`。slug 只用英文字母、数字、下划线和连字符。
- `deck.json` 管理 `meta`（必填 `title`）、`theme`、`brand`、`features` 和 `live`。每场演讲的内容只改对应目录里 `slides.js` 的 `SLIDES`、`QA`、`budgetSeconds`。版式和 `data` 结构见文件头注释与 README「版式」表。
- 素材：放 `site/d/<slug>/assets/`，`data` 里写 `assets/文件名`。替换占位素材后删掉不再引用的 `placeholder-*`。
- 新版式：`site/engine/layouts.js` 加函数 + `site/engine/layouts.css` 加样式。所有文本经 `esc()`，链接只允许 http(s)/#/mailto。
- 不要改 `site/engine/app.js`、`site/engine/sync.js`、`site/engine/presenter.*`、`worker.js` 的翻页/同步逻辑，除非用户明确要求。
- 不加依赖、不加构建步骤。

## 写讲稿的口径

- `say`：能直接念的口语原文，不写提纲。
- `do`：台上动作——指哪里、停几秒、按几次 →。
- `next`：翻页前说的那一句，让两页接上。
- `seconds`：口播字数 ÷ 3 + 停顿/互动秒数；整场不超过 `budgetSeconds`。
- 每页标题是一句可带走的观点，不写「背景」「介绍」这类名词标题。

## 验收

```bash
npm run check                       # 必须输出 CHECK OK
npm run dev                         # 打开 http://127.0.0.1:4320/d/<slug>/ 逐页翻
npm run test:sync                   # 涉及同步时须输出 SYNC TEST OK
```

静态预览用 `npm run dev:static`，访问 `/d/demo/`，只有同机同步。

交付前在桌面宽屏、手机竖屏（390 宽）、暗色模式各看一遍：文字不溢出、暗色下看得清。

## UI 基准

- 线上正式版：https://slide.zuoluo.tv（`--env official`）。改版前对它截桌面 / 移动 / 暗色三图做 diff，验收产物放 `.ui-acceptance/<日期>/`（已 gitignore）。
