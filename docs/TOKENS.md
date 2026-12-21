# Talk Deck 设计 Tokens

三层结构：**基础（primitive）→ 语义（semantic）→ 组件（component）**。版式与引擎 CSS 只引用语义层和组件层；换品牌只动基础层的品牌色板，或在 `deck.json.theme.tokens` 覆盖少数语义值。

投屏页和讲者视图先加载 `site/engine/tokens.css`（三层全部定义），再加载 `style.css` 和 `layouts.css`。直播相关组件 token 预留给直播端使用。

## 1. 基础层（primitive）

只描述「有哪些颜色和尺度」，不带用途。命名 `--p-<族>-<阶>`。

| 族 | 阶 | 说明 |
|---|---|---|
| `--p-neutral-*` | 0, 25, 50, 100, 200, 300, 400, 500, 600, 700, 800, 850, 900, 950 | 冷灰，偏蓝，0 = 纯白，950 = 近黑 |
| `--p-brand-*` | 50 … 900 | 品牌主色（Talk Deck 默认青绿 `#00695f` 为 700） |
| `--p-brand2-*` | 50 … 900 | 品牌辅色（默认蓝 `#185aa4` 为 700） |
| `--p-warn-*` / `--p-bad-*` / `--p-ok-*` | 100, 500, 700 | 状态色 |
| `--space-1 … --space-8` | 4, 8, 12, 16, 24, 32, 48, 64 px | 间距阶梯 |
| `--r-sm / md / lg / xl / full` | 6, 10, 16, 24, 999 px × `--radius-scale` | 圆角 |
| `--font` / `--mono` | 系统字体栈 | 可被 `theme.tokens.font` 覆盖 |
| `--dur-fast / base / slow` | 120 / 220 / 420 ms | 动效时长 |
| `--ease-out / in-out / spring` | cubic-bezier | 缓动 |
| `--shadow-1 … 3` | | 阴影层级（亮暗各一套） |

## 2. 语义层（semantic）

描述用途，引擎与版式只用这一层。**保留现有变量名**，不做大改名。亮暗用 `light-dark()` 一次声明，靠 `color-scheme` 切换。

| token | 亮色取值 | 暗色取值 | 用途 |
|---|---|---|---|
| `--bg` | neutral-25 | neutral-950 | 页面底 |
| `--bg-2` | neutral-50 | neutral-900 | 次级底 |
| `--surface` / `-2` / `-3` | 0 / 25 / 50 | 900 / 850 / 800 | 卡片、幻灯片面 |
| `--ink` / `--ink-2` | 900 / 700 | 25 / 200 | 正文、次正文 |
| `--muted` / `--faint` | 600 / 500 | 400 / 400 | 说明文字（`--muted` 对比度 ≥ 4.5:1） |
| `--line` / `--line-2` | ink 8% / 14% | ink 10% / 17% | 分隔线 |
| `--accent` / `--accent-2` | brand-700 / brand2-700 | brand-300 / brand2-300 | 强调色 |
| `--accent-ink` | 白 | neutral-950 | 强调底上的字 |
| `--accent-soft` | `color-mix(in oklab, var(--accent) 9%, transparent)` | 12% | 强调浅底 |
| `--accent-line` | `color-mix(… 28%)` | 34% | 强调描边 |
| `--grad` | `linear-gradient(135deg, var(--accent), var(--accent-2))` | 同 | 标题渐变、进度条 |
| `--glow` | `color-mix(… var(--accent) 16%)` | 20% | 背景光晕 |
| `--warn*` / `--bad*` / `--ok*` | 状态色 + soft | | 提示、错误、成功 |
| `--shadow-sm / --shadow / --shadow-lg` | shadow-1..3 | 暗色加深 | |

`-soft`、`-line`、`--glow` 由 `--accent` 派生，所以**品牌主题只需要改 `--accent` 和 `--accent-2` 两个值**。

## 3. 组件层（component）

只在需要单独调的地方加，默认指向语义层。

| token | 默认 | 组件 |
|---|---|---|
| `--toolbar-bg` | `color-mix(var(--surface) 80%, transparent)` | 投屏页工具栏（毛玻璃） |
| `--slide-pad` | `clamp(24px, 4cqi, 64px)` | 幻灯片内边距 |
| `--card-bg` / `--card-border` | surface / line | 卡片 |
| `--chip-bg` / `--chip-ink` | accent-soft / accent | 标签 |
| `--chat-bubble-bg` | surface-2 | 观众端留言气泡 |
| `--chat-pending` | warn-soft | 待审留言底色（管理端） |
| `--onscreen-bg` / `--onscreen-ink` | `color-mix(neutral-950 82%)` / neutral-0 | 投屏上屏留言 |
| `--qr-bg` | 白（亮暗都白，保证可扫） | 二维码底 |

## 4. 主题预设（`theme.preset`）

`<html data-brand="…">` 切换，只覆盖基础层品牌色板：

| preset | brand | brand2 | 气质 |
|---|---|---|---|
| `talkdeck`（默认） | 青绿 `#00695f` | 蓝 `#185aa4` | 冷静、科技 |
| `mono` | 中性 `#18181b` | 中性 `#52525b` | 极简黑白，适合正式场合 |
| `warm` | 橙 `#c2410c` | 玫红 `#be185d` | 活泼，适合社区分享 |

## 5. deck 级覆盖（`deck.json.theme.tokens`）

白名单 key 与校验（引擎与 `check.mjs` 用同一份规则）：

| key | 值 | 写入 |
|---|---|---|
| `accent` | `"#hex"` 或 `["#亮", "#暗"]` | `--accent: light-dark(亮, 暗)` |
| `accent-2` | 同上 | `--accent-2` |
| `radius-scale` | 0.5 – 2 的数字 | `--radius-scale` |
| `font` | 字体栈，只允许 `[\w\s,"'-]` | `--font` |

颜色只接受 `#rgb/#rrggbb`、`rgb()`、`hsl()`、`oklch()`。单个颜色用于亮暗两种模式，不支持 `light-dark()` 的浏览器只写入亮色。其它 key 在浏览器中忽略，在 check 中报错。白名单内的非法值在两端都会报错。

## 6. 亮暗切换

- `theme.mode`: `auto`（跟系统）/ `light` / `dark`；用户按 D 后存 localStorage。
- 实现：`:root { color-scheme: light dark }`；`[data-theme=light]` / `[data-theme=dark]` / `.slide.dark` 只改 `color-scheme`，所有颜色由 `light-dark()` 自动取值，不再维护三份暗色块。
- 兼容：`light-dark()` 需要 Safari 17.5+ / Chrome 123+。老设备回退：`@supports not (color: light-dark(#000, #fff))` 下给一套只有亮色的值，保证可读。

## 7. 验收

- 每个 preset × 亮暗，`--ink` 对 `--surface`、`--muted` 对 `--surface` 对比度 ≥ 4.5:1（`scripts/contrast.mjs` 计算）。
- 改 `theme.tokens.accent` 后 `getComputedStyle(documentElement).getPropertyValue('--accent')` 变化；非法值被拒且 check 失败。
