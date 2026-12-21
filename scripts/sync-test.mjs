// 同步链路验收：在 Node 里加载真实的 site/engine/sync.js，
// 通过本地 wrangler dev（真实 Worker + Durable Object）和一层可控 TCP 代理，验证：
//   1. 同 pair 两端互转；2. ping 收到 pong；
//   3. 连接被掐断后 10 秒内自动重连，重连后副屏页码与投屏页一致；
//   4. 半死连接（不断开但不回包）被心跳判死并重连。
// 用法：node scripts/sync-test.mjs   （会自行拉起并关闭 wrangler dev，端口 8799/8800）
import { spawn } from 'node:child_process';
import net from 'node:net';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WPORT = 8799, PPORT = 8800, PAIR = 'synctest' + Math.random().toString(36).slice(2, 6);
const ORIGIN = 'http://127.0.0.1:4320';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' · ' + extra : ''}`); };
async function until(fn, ms, step = 50) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return Date.now() - t; await sleep(step); } return -1; }

// Near-limit attachments and clock on the real handler, without 5000 network frames or a six-hour wait.
async function boundaries() {
  const source = readFileSync(ROOT + 'worker.js', 'utf8')
    .replace("import { DurableObject } from 'cloudflare:workers';", `
      class DurableObject { constructor(ctx) { this.ctx = ctx; } }
      class WebSocketRequestResponsePair {}
      class WebSocketPair { constructor() { this[1] = clock.socket(); } }
      class Response extends globalThis.Response {
        constructor(body, init) {
          if (init.status === 101) return { status: 101 };
          super(body, init);
        }
      }
      export const clock = { now: 1800000000000 };
      const Date = { now: () => clock.now };
    `)
    .replace(/^.*from '\.\/src\/live-room\.js';$/gm, '');
  const { SyncRoom, default: worker, clock } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const peers = [], alarms = [];
  clock.socket = () => ({
    readyState: WebSocket.OPEN,
    serializeAttachment(a) { this.a = structuredClone(a); },
    deserializeAttachment() { return structuredClone(this.a); },
    close(code, reason) { this.reason = reason; this.readyState = WebSocket.CLOSED; },
  });
  const ctx = {
    getWebSockets: () => peers, acceptWebSocket: ws => peers.push(ws), setWebSocketAutoResponse() {},
    storage: { getAlarm: () => alarms.at(-1) ?? null, setAlarm: t => alarms.push(t) },
  };
  const room = new SyncRoom(ctx);
  const deadline = clock.now + 6 * 3600000;
  await room.fetch();
  const ws = peers[0];
  ws.a.frames = 4999;
  room.webSocketMessage(ws, '{"type":"ping"}');
  assert.equal(ws.a.frames, 4999);
  room.webSocketMessage(ws, '{');
  assert.equal(ws.a.frames, 5000);
  assert.equal(ws.readyState, WebSocket.OPEN);
  new SyncRoom(ctx).webSocketMessage(ws, '{');
  assert.equal(ws.reason, 'budget');
  check('attachment 恢复 · ping 免计 · 非法帧计数 · 第 5001 帧断开', true);
  await room.fetch();
  for (let i = 0; i < 20; i++) room.webSocketMessage(peers[1], '{');
  clock.now += 10000;
  room.webSocketMessage(peers[1], '{');
  assert.equal(peers[1].a.times.length, 1);
  clock.now = deadline - 1;
  await room.fetch();
  room.webSocketMessage(peers[1], '{');
  assert.equal(peers[1].readyState, WebSocket.OPEN);
  clock.now++;
  room.webSocketMessage(peers[1], '{');
  assert.equal(peers[1].reason, 'expired');
  assert.deepEqual(alarms, [deadline]);
  new SyncRoom(ctx).alarm();
  assert.equal(peers[2].reason, 'expired');
  check('10 秒窗口释放 · 6h 到期 · 首次 alarm 不续期并关闭后来连接', true);

  for (const path of ['/api/sync/abc123', '/sync/abc123']) {
    const req = new Request(ORIGIN + path, { headers: { Origin: ORIGIN, Upgrade: 'websocket' } });
    assert.equal((await worker.fetch(req, { SYNC_ENABLED: '0' })).status, 503);
  }
  check('SYNC_ENABLED=0 两条路由均在访问 DO 前返回 503', true);
  const config = JSON.parse(readFileSync(ROOT + 'wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  for (const env of [config, config.env.official]) {
    assert.deepEqual(env.ratelimits, [{ name: 'API_RL', namespace_id: '1001', simple: { limit: 600, period: 60 } }]);
  }
  assert.equal(config.env.official.workers_dev, false);
  assert.equal(config.env.official.preview_urls, false);
  const ip = '192.0.2.1', keys = [];
  const API_RL = { async limit({ key }) { keys.push(key); return { success: false }; } };
  for (const path of ['/api/sync/abc123', '/sync/abc123', '/api/live/demo/state', '/api/live/demo/ws']) {
    const req = new Request(ORIGIN + path, { headers: { 'CF-Connecting-IP': ip } });
    assert.equal((await worker.fetch(req, { API_RL })).status, 429);
    assert.equal((await worker.fetch(req, { API_RL: { limit() { throw Error(); } } })).status, 429);
  }
  assert.deepEqual(keys, [ip, ip, ip, ip]);
  check('API_RL 600/60s · 两个同步入口和直播 ws/state 同 IP 超限或异常返回 429', true);
}
await boundaries();

function handshake(path, origin) {
  return new Promise((resolve, reject) => {
    const req = request(`http://127.0.0.1:${WPORT}${path}`, { headers: {
      Upgrade: 'websocket', Connection: 'Upgrade', ...(origin && { Origin: origin }),
      'Sec-WebSocket-Key': randomBytes(16).toString('base64'), 'Sec-WebSocket-Version': '13',
    } }, res => { res.resume(); resolve(res.statusCode); });
    req.on('upgrade', (res, socket) => { socket.destroy(); resolve(res.statusCode); });
    req.on('error', reject);
    req.setTimeout(4000, () => req.destroy(new Error('upgrade timeout')));
    req.end();
  });
}

// ---- 1. wrangler dev ----
const wr = spawn('npx', ['wrangler', 'dev', '--port', String(WPORT), '--local', '--ip', '127.0.0.1'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
let wlog = '';
wr.stdout.on('data', (d) => { wlog += d; }); wr.stderr.on('data', (d) => { wlog += d; });
const stopAll = () => { try { process.kill(-wr.pid, 'SIGTERM'); } catch {} };
process.on('exit', stopAll);
const ready = await until(async () => { try { const r = await fetch(`http://127.0.0.1:${WPORT}/d/demo/deck.json`); return r.ok; } catch { return false; } }, 60000, 300);
if (ready < 0) { console.error('wrangler dev 没起来\n' + wlog.slice(-2000)); process.exit(1); }

// ---- 2. 可控 TCP 代理：PPORT -> WPORT（可整体掐断，也可把现有连接冻成“半死”）----
const conns = new Set();
const proxy = net.createServer((c) => {
  const up = net.connect(WPORT, '127.0.0.1');
  const pair = { c, up, frozen: false };
  conns.add(pair);
  c.on('data', (d) => { if (!pair.frozen) up.write(d); });
  up.on('data', (d) => { if (!pair.frozen) c.write(d); });
  const end = () => { conns.delete(pair); c.destroy(); up.destroy(); };
  c.on('close', end); up.on('close', end); c.on('error', end); up.on('error', end);
});
await new Promise((r) => proxy.listen(PPORT, '127.0.0.1', r));
const cut = () => { for (const { c, up } of conns) { c.destroy(); up.destroy(); } conns.clear(); };

// ---- 3. 浏览器环境最小替身（关掉 BroadcastChannel，逼消息走网络）----
delete globalThis.BroadcastChannel;
globalThis.WebSocket = class extends WebSocket {
  constructor(url) { super(url, { headers: { Origin: ORIGIN } }); }
};
const docListeners = {};
globalThis.window = globalThis;
globalThis.location = new URL(`http://127.0.0.1:${PPORT}/d/demo/?pair=${PAIR}&ws=1#cover`);
globalThis.history = { state: null, replaceState(_s, _t, url) { globalThis.location = new URL(url, location.href); } };
const mkStore = () => { const o = {}; return { getItem: (k) => o[k] ?? null, setItem: (k, v) => { o[k] = String(v); } }; };
globalThis.sessionStorage = mkStore(); globalThis.localStorage = mkStore();
globalThis.document = {
  hidden: false,
  addEventListener(t, f) { (docListeners[t] ||= []).push(f); },
  dispatchEvent(e) { (docListeners[e.type] || []).forEach((f) => f(e)); return true; },
};
globalThis.addEventListener = () => {};

const { pair } = await import('../site/engine/sync.js');
const HB = 400; // 测试用短心跳
const deck = pair('deck', { heartbeat: HB });
const pres = pair('presenter', { heartbeat: HB });

// 模拟两端的业务逻辑（与 app.js / presenter.js 同协议）
let deckIndex = 0, presIndex = -1;
const deckAnnounce = () => deck.send({ type: 'goto', index: deckIndex });
deck.onOpen(deckAnnounce);
deck.on((m) => {
  if (m.type === 'nav') { deckIndex += m.dir; deckAnnounce(); }
  else if (m.type === 'hello') deckAnnounce();
  else if (m.type === 'goto') deckIndex = m.index; // 同 app.js：副屏点议程直接跳页
});
pres.onOpen(() => pres.send({ type: 'hello' }));
pres.on((m) => { if (m.type === 'goto') presIndex = m.index; });

try {
  check('两端沿用地址栏里的 pair，投屏页 pair 存进 localStorage', deck.id === PAIR && pres.id === PAIR && localStorage.getItem('deck-pair:demo') === PAIR && sessionStorage.getItem('deck-pair:demo') === PAIR);
  // 1. 互转
  const t1 = await until(() => deck.state === 'on' && pres.state === 'on' && presIndex === 0, 10000);
  check('两端连上并完成首次对齐', t1 >= 0, `${t1}ms`);
  pres.send({ type: 'nav', dir: 1 });
  const t2 = await until(() => presIndex === 1, 3000);
  check('副屏翻页 → 投屏页翻页 → 回执', t2 >= 0 && deckIndex === 1, `${t2}ms`);

  // 2. ping/pong（直接连中继验证自动回执）
  const raw = new WebSocket(`ws://127.0.0.1:${WPORT}/api/sync/${PAIR}`);
  await new Promise((r, j) => { raw.onopen = r; raw.onerror = j; });
  const pong = await new Promise((r) => { raw.onmessage = (e) => r(e.data); raw.send('{"type":"ping"}'); setTimeout(() => r(null), 3000); });
  check('ping 收到 pong', pong === '{"type":"pong"}', String(pong));
  raw.close();

  for (const prefix of ['/api/sync/', '/sync/']) {
    assert.equal(await handshake(prefix + PAIR, ORIGIN + '.invalid'), 403);
    assert.equal(await handshake(prefix + PAIR), 403);
  }
  check('错误或缺失 Origin 403（含兼容路由）', true);
  const flood = new WebSocket(`ws://127.0.0.1:${WPORT}/sync/${PAIR}rate`);
  await new Promise((r, j) => { flood.onopen = r; flood.onerror = j; });
  const closed = new Promise(r => {
    flood.onclose = e => r(e.code === 1008 && e.reason === 'rate');
    setTimeout(() => r(false), 4000);
  });
  for (let i = 0; i < 21; i++) flood.send('{"type":"nav"}');
  check('10 秒内第 21 帧触发断开', await closed);

  // 3. 掐断连接：断线期间投屏页翻页，重连后副屏应自动对齐
  cut();
  await until(() => deck.state !== 'on' && pres.state !== 'on', 3000);
  deckIndex = 5; deckAnnounce(); // 断线期间翻页（消息应被暂存）
  const t3 = await until(() => deck.state === 'on' && pres.state === 'on' && presIndex === 5, 10000);
  check('断线后 10 秒内重连，且副屏页码对齐', t3 >= 0, t3 >= 0 ? `${t3}ms` : `pres=${presIndex} states=${deck.state}/${pres.state}`);

  // 4. 半死连接：现有连接不断开但不再转发任何字节（新连接正常）→ 客户端心跳判死 → 重连
  const stale = [...conns]; stale.forEach((p) => { p.frozen = true; });
  deckIndex = 7; deckAnnounce(); // 这条会掉进半死连接里
  const t4 = await until(() => presIndex === 7 && deck.state === 'on' && pres.state === 'on', HB * 2 * 4 + 10000);
  check('半死连接被心跳判死并重连，页码对齐', t4 >= 0 && [...conns].some((p) => !stale.includes(p)), t4 >= 0 ? `${t4}ms` : `pres=${presIndex}`);

  // 5. 副屏断线期间发的旧 goto 不得在重连后把投屏页拽回去（评审 BLOCKER 回归）
  cut();
  await until(() => deck.state !== 'on' && pres.state !== 'on', 3000);
  pres.send({ type: 'goto', index: 20 }); // 副屏断线时点了议程某页
  deckIndex = 25; deckAnnounce();         // 讲者改在电脑上翻到 25
  const t5 = await until(() => deck.state === 'on' && pres.state === 'on' && presIndex === 25, 10000);
  await sleep(800);
  check('副屏断线期间的旧 goto 不会把投屏页拽回', t5 >= 0 && deckIndex === 25 && presIndex === 25, `deck=${deckIndex} pres=${presIndex}`);
} finally {
  stopAll(); proxy.close();
}
const ok = results.every(Boolean);
console.log(ok ? '\nSYNC TEST OK' : '\nSYNC TEST FAIL');
process.exit(ok ? 0 : 1);
