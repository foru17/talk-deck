# AGENTS.md · 给编码助手的说明

这是一个零构建的网页幻灯片模板。帮用户做演讲时按下面来。

## 改什么

- 内容：只改 `site/slides.js`（`TALK`、`SLIDES`、`QA`）。版式和 `data` 结构见文件头注释与 README「版式」表。
- 素材：放 `site/assets/`，`data` 里写 `assets/文件名`。替换占位素材后删掉不再引用的 `placeholder-*`。
- 新版式：`site/layouts.js` 加函数 + `site/layouts.css` 加样式。所有文本经 `esc()`，链接只允许 http(s)/#/mailto。
- 不要改 `site/app.js`、`site/sync.js`、`site/presenter.*`、`worker.js` 的翻页/同步逻辑，除非用户明确要求。
- 不加依赖、不加构建步骤。

## 写讲稿的口径

- `say`：能直接念的口语原文，不写提纲。
- `do`：台上动作——指哪里、停几秒、按几次 →。
- `next`：翻页前说的那一句，让两页接上。
- `seconds`：口播字数 ÷ 3 + 停顿/互动秒数；整场不超过 `TALK.budgetSeconds`。
- 每页标题是一句可带走的观点，不写「背景」「介绍」这类名词标题。

## 验收

```bash
npm run check                       # 必须输出 CHECK OK
npm run dev                         # 打开 http://127.0.0.1:4320 逐页翻
```

交付前在桌面宽屏、手机竖屏（390 宽）、暗色模式各看一遍：文字不溢出、暗色下看得清。
