# Talk Deck 直播留言

每个 deck 的 slug 对应一个 SQLite Durable Object。新房间默认关闭，管理员发 `{"t":"room","op":"open"}` 后观众才能留言。任意角色首次成功升级 WebSocket 时设置 24 小时绝对到期时间。读取 state、开关留言、清屏、消息和重连都不会延期。

## 接入

生产入口应先读取 `site/d/<slug>/deck.json`，只在 `features.live === true` 时调用 `handleLive(request, env, slug, deck.live)`，其他情况返回 404。入口须从 `src/live-room.js` 导出 `LiveRoom`，为 `LIVE_ROOM` 绑定这个类，迁移用 `new_sqlite_classes`。测试配置仅用于本地。

| 绑定 | 用途 |
| --- | --- |
| `LIVE_ROOM` | 按 slug 取房间，公开连接和管理员共用同一房间 |
| `LIVE_ADMIN_SECRET` | Worker secret，至少 32 个随机字节，签发端使用完全相同的 UTF-8 字符串 |
| `LIVE_ENABLED` | 字符串 `"0"` 使入口直接返回 503，不访问 DO |
| `SYNC_ENABLED` | 字符串 `"0"` 使两个翻页中继入口返回 503 |
| `API_RL` | 按 CF-Connecting-IP 共用每 60 秒 600 次的入口限速，覆盖直播所有请求及两个翻页握手入口 |
| `ALLOWED_ORIGINS` | 翻页与直播 WebSocket 共用，逗号分隔的完整 Origin，含协议和非默认端口，无路径或尾斜杠。示例 `https://talk.example.org,http://127.0.0.1:8810` |

可省略 `live`。以下为默认值。

```json
{
  "chat": true,
  "moderation": "pre",
  "onscreen": "toast",
  "maxViewers": 300,
  "rules": { "blockPatterns": [] },
  "notice": ""
}
```

`chat: false` 禁止开房发言。`maxViewers` 可以下调公开连接配额。`onscreen` 的 `toast` 或 `sidebar` 以及 `notice` 由前端使用。配置由 Worker 传入，客户端不能用请求头或查询参数覆盖。

投屏页按 L 或点「直播」打开二维码后才连接，`?live=1` 也可触发。同一标签页的 sessionStorage 按 slug 记忆，刷新后恢复。讲者副屏需点击「连接直播留言」。preview 模式即使带有 live 参数或已有记录，也不连接直播。

## 协议

- `GET /api/live/<slug>/state` 公开只读，返回 `Cache-Control: no-store` 和 `{"open":false,"viewers":0,"onscreen":null,"pinned":null}`。人数只计已完成 hello 的 audience 连接。上屏与置顶分别是单个 `{id,nick,text}` 或 null。
- `GET /api/live/<slug>/ws` 升级为 WebSocket。Origin 须精确匹配，缺失或错误返回 403。未请求升级返回 426。超过连接配额返回 429。其他路径或方法返回 404。
- 文本帧使用 JSON 对象，以 `t` 区分消息。留言 ID 是不透明字符串，`ts` 是 Unix 毫秒。客户端必须用 `textContent` 显示昵称和正文，不能写入 `innerHTML`。服务端去除控制字符并修剪首尾空白，保留尖括号等普通文本。

| 连接 | 首帧 | 后续权限与下行 |
| --- | --- | --- |
| 观众 | `{"t":"hello","role":"audience","nick":"小林"}` | 收 `welcome{vid}`、`state` 和 `msg`，可发 `say{text}`，仅原发言连接收 `mine{id,status}` |
| 投屏 | `{"t":"hello","role":"screen"}` | 只读，仅通过 `state` 获取上屏与置顶内容 |
| 讲者 | `{"t":"hello","role":"presenter"}` | 只读，收 `state` 和 `msg` |
| 管理员 | 路径追加 `?admin=1`，在 5 秒内发 `{"t":"auth","key":"…"}` | 单次认证，失败发 `err{code:"auth"}` 后关闭。认证前无业务下行，成功后收 `state` 和 `queue{items}`，可发 `mod`、`room`、`rules` |

服务端分配 UUID v4。观众重连可在 hello 带回 `vid`，格式无效时重新生成。它只用于限流和封禁，不能证明持有人身份。封禁同时记录 vid 和 IP 摘要，任一命中均拒绝发言。IP 取 `CF-Connecting-IP`，IPv6 先归并到 /64，再计算 SHA-256(salt + ip) 的前 16 字节。每场 salt 独立。共享出口的其他观众也可能受影响。

`state` 的业务字段与 HTTP 一致。`msg{id,nick,text,ts}` 只包含已通过留言。观众和讲者连接后收到最近已通过留言的快照，按提交顺序从旧到新发送。管理队列包含待审、最近 50 条已通过及仍在上屏或置顶的留言。每项含 `id,nick,text,ts,status,suspect,onscreen,pinned`，不下发 vid、IP 摘要、规则或封禁表。

### 审核与房间操作

- `{"t":"say","text":"提问内容"}` 在 `pre` 下进入 pending，`post` 下直接 approved。命中规则的留言在两种模式下都标记 `suspect: true` 并排到待审末尾，保留给人审核。发言者收到的 `mine.status` 为 pending、approved、rejected 或 removed。
- `{"t":"rules","blockPatterns":["示例"]}` 替换规则，空数组清空。仅对后续正文做大小写不敏感的字面量包含匹配，不执行正则。
- `{"t":"mod","op":"approve","id":"…"}` 通过待审留言。show / pin 只接受已通过留言。hide / unpin 需传当前对应的 ID。reject / remove 同步撤下该条上屏和置顶。ban 移除该条并封禁作者。已发给客户端的历史数据无法收回。
- `{"t":"room","op":"close"}` 关闭新发言，open 重新开放。clear 清空当前留言、上屏和置顶，保留开关、封禁和规则。clear 仅切换留言存储前缀，计数与到期时间不变。
- `{"t":"room","op":"reset"}` 仅限已认证管理员。即使公共预算已耗尽，也可清库并重新计时 24 小时。房间关闭发言，恢复 deck 规则，解除封禁，刷新 salt 和发言窗口，清零公共计数与管理握手次数。公共连接断开后可重连。管理操作数、重置次数和最低 key 版本跨 reset 保留。自上次到期清库以来最多重置 3 次，第 4 次返回 budget。
- `{"t":"ping"}` 返回 `{"t":"pong"}`，计入入站限额。所有当前连接均完成身份握手后可另用纯文本 `ping` 获取纯文本 `pong`。这是 [Cloudflare 自动回复](https://developers.cloudflare.com/durable-objects/api/state/#setwebsocketautoresponse)，无需唤醒房间。运行时只提供最近回复时间，无法对这种传输心跳逐帧计数。存在待握手连接时停用自动回复，客户端可始终使用 JSON ping。
- `{"t":"err","code":"…"}` 取值为 rate（限流）、closed（关闭）、full（配额已满）、banned（封禁）、too_long（正文超长）、auth（无权限）、bad（非法帧或操作）、budget（场次预算耗尽）。

## 硬上限

| 常量 | 每房间的约束 |
| --- | --- |
| NICK_MAX / TEXT_MAX | 昵称截到 20 个 Unicode 码点，正文超过 200 个码点拒绝 |
| FRAME_MAX_BYTES | 入站 1024 UTF-8 字节，先检查再解析，拒绝二进制 |
| PUBLIC_CONN_MAX / PER_IP_CONN_MAX | 公共并发 300，单 IP 150，含等待 hello 的连接 |
| PUBLIC_HELLO_TIMEOUT_MS | 公共连接 10,000 毫秒内未完成 hello 则断开，不计入在线人数 |
| ADMIN_HANDSHAKE_MAX | 每场 200 次管理握手，含后续认证失败，独立于公共 IP、连接、帧和写入预算 |
| RESET_MAX_PER_DAY | 每个到期周期最多 3 次，只有 alarm 到期清库才归零 |
| ADMIN_CONN_MAX / ADMIN_PENDING_MAX / AUTH_TIMEOUT_MS | 已认证 3，待认证 5，独立于公开配额，认证期限 5000 毫秒 |
| SESSION_CONN_TOTAL_MAX | 每场公共连接累计升级成功 20,000 次，含重连 |
| PER_CONN_MSG / CONN_WINDOW_MS / RATE_STRIKES | 每连接滚动 10 秒 10 帧，连续 2 次超限断开 |
| ROOM_MSG_PER_SEC / SESSION_MSG_TOTAL_MAX | 公共连接合计每秒 100 帧，每场累计 1,000,000 帧 |
| SAY_PER_VID / SAY_WINDOW_MS / SAY_LONG_MAX / SAY_LONG_MS | 每个 vid 每 5 秒 1 条，滚动 10 分钟 20 条 |
| ROOM_SAY_PER_SEC / ROOM_SAY_BURST | 每秒补充 5 条，最多积累 30 条 |
| PENDING_MAX / PENDING_PER_VID | 待审共 200 条，单 vid 3 条 |
| SESSION_WRITE_BUDGET / ADMIN_OPS_MAX | 每场 100,000 行写入预算，每个到期周期 20,000 次有效管理操作 |
| BLOCK_PATTERNS_MAX / PATTERN_MAX | 50 条规则，每条 64 个码点，仍受单帧限制 |
| SNAPSHOT_MAX / SNAPSHOT_BYTES | 最近 50 条已通过留言，总计不超过 64 KiB |
| SECRET_MIN_BYTES / KEY_TTL_SEC | secret 至少 32 字节，key 剩余有效期最多 24 小时 |
| IP_HASH_BYTES / ROOM_TTL_MS | IP 摘要保留 16 字节，首个连接或 reset 后 24 小时绝对到期 |

管理连接保留单连接速率限制。公共入站帧在解析前计数，包含无效 JSON、重复 hello 和 JSON ping。这些帧本身不写 SQLite。连接身份和窗口随 attachment 恢复，房间累计帧数在连接变化和业务写入时随 meta 保存。留言、发言窗口、封禁和 meta 使用 [SQLite 同步 KV](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#synchronous-kv-api)。写预算按业务行的写入和删除预扣，管理握手使用独立预算。余量不足时关闭留言并返回 budget，管理员仍可认证并 reset。alarm 到期断开所有连接并清除业务数据和全部计数，仅保留独立的 minKeyVersion。

入口 [API_RL](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) 在访问 DO 前运行，拒绝或调用异常返回 429，本地无绑定时跳过。各 Cloudflare 节点近似计数，场馆共享出口的管理员和观众共用同一 IP 额度。应用计数无法限制到达 Worker 的 HTTP 请求数、平台直接回复的传输心跳或全部账单费用。上线前确认账号已设置用量告警，并在入口限制异常请求。

## 鉴权与运维

1. 从安全存储向本地进程注入 `LIVE_ADMIN_SECRET`。生产 Worker 通过 `npx wrangler secret put LIVE_ADMIN_SECRET --env official` 交互录入相同值。不要提交 secret、管理 key、带 key 的链接或 `.dev.vars`。
2. 用 `node scripts/live-key.mjs live-on` 生成默认 8 小时、版本 1 的 key。也可运行 `node scripts/live-key.mjs live-on --hours 2 --ver 2`。小时为 1 至 24 的整数，版本为正整数。第一行是 key，第二行是 `/d/live-on/admin#k=<key>`。由管理页从片段取值，尽快清除片段，只在加密 WebSocket 的 auth 帧发送，禁止放进查询字符串。
3. 格式为 `v<ver>.<expUnixSec>.<mac>`。mac 为 HMAC-SHA256 对 UTF-8 文本 `live-admin-v1|<slug>|<ver>|<expUnixSec>` 的签名，使用无填充 base64url。服务端用 Web Crypto verify 校验，要求 `now < exp <= now + 86400` 且版本不低于房间的 `minKeyVersion`。
4. 单房间撤销时用当前管理员发送 `{"t":"room","op":"revoke"}`。最低版本升为此次认证版本加一，断开所有管理连接。按新版本重新签发。请使用当前最高已签发版本执行撤销。清屏、重置和到期清库后仍保留版本门槛。签名 secret 泄露时必须轮换。
5. 紧急停用时将生产变量 `LIVE_ENABLED` 设置为字符串 `"0"` 并发布，确认 state 和新握手返回 503。入口开关只拦截新请求，已有连接需另行关闭或撤销。若仍有管理权限，先 close、revoke 再停用。全局轮换时更换随机 secret，同步更新签发端，重新生成所有房间的 key，再恢复 `"1"` 并验证新旧 key。
6. 本地验收用 Node.js 22+（22 系列请用 22.15.0 或更新版本）运行 `node scripts/live-test.mjs`。脚本先用可控时钟和模拟存储验证大额上限与到期，再在 127.0.0.1:8810 拉起本地 Wrangler，用随机测试 secret、独立存储及 Node WebSocket 测协议。成功输出 `LIVE TEST OK`。测试专用 Worker 中的 post、disabled 和 expire 入口不可带入生产。
