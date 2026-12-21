// Node 22+, real local workerd for the wire protocol. No production bindings.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = fileURLToPath(new URL('..', import.meta.url));
const origin = 'http://127.0.0.1:8810';
const base = origin + '/api/live/live-on';
const secret = randomBytes(32).toString('hex');
const pass = label => console.log('PASS  ' + label);

function keyCLI(args, value = secret) {
  return spawnSync(process.execPath, ['scripts/live-key.mjs', 'live-on', ...args], {
    cwd: root, encoding: 'utf8', env: { ...process.env, LIVE_ADMIN_SECRET: value },
  });
}
function key(ver = 1) {
  const result = keyCLI(ver === 1 ? [] : ['--hours', '1', '--ver', String(ver)]);
  assert.equal(result.status, 0);
  const [token, link] = result.stdout.trim().split('\n');
  assert.ok(link === '/d/live-on/admin#k=' + token);
  return token;
}
function signed(exp, slug = 'live-on') {
  return `v1.${exp}.` + createHmac('sha256', secret).update(`live-admin-v1|${slug}|1|${exp}`).digest('base64url');
}

function handshake(path, from = origin) {
  return new Promise((resolve, reject) => {
    const req = request(origin + '/api/live/' + path, {
      headers: {
        Connection: 'Upgrade', Upgrade: 'websocket', ...(from ? { Origin: from } : {}),
        'Sec-WebSocket-Key': randomBytes(16).toString('base64'), 'Sec-WebSocket-Version': '13',
      },
    }, res => { res.resume(); resolve(res.statusCode); });
    req.on('upgrade', (res, socket) => { socket.destroy(); resolve(res.statusCode); });
    req.on('error', reject);
    req.setTimeout(4000, () => req.destroy(new Error('upgrade timeout')));
    req.end();
  });
}

const sockets = new Set();
async function connect(suffix = '') {
  const ws = new WebSocket(base.replace('http:', 'ws:') + '/ws' + suffix, { headers: { Origin: origin } });
  sockets.add(ws);
  const log = [];
  const waiters = new Set();
  ws.onmessage = e => {
    log.push(e.data === 'pong' ? { t: 'rawPong' } : JSON.parse(e.data));
    for (const check of waiters) check();
  };
  ws.onclose = () => {
    sockets.delete(ws);
    log.push({ t: 'end' });
    for (const check of waiters) check();
  };
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('open timeout')), 5000);
    ws.onopen = () => { clearTimeout(timer); resolve(); };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('unexpected upgrade failure')); };
  });
  function wait(t, matches = () => true, from = 0, ms = 4000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiters.delete(check);
        reject(new Error(`timeout: ${t}, received ${log.slice(from).map(m => m.code ?? m.t)}`));
      }, ms);
      function check() {
        const item = log.slice(from).find(m => m.t === t && matches(m));
        if (!item) return;
        clearTimeout(timer);
        waiters.delete(check);
        resolve(item);
      }
      waiters.add(check);
      check();
    });
  }
  const send = msg => ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  const ask = (msg, t, fn) => { const from = log.length; send(msg); return wait(t, fn, from); };
  const err = (msg, code) => ask(msg, 'err', m => m.code === code);
  return { send, wait, ask, err, log, closing: () => ws.readyState >= WebSocket.CLOSING, close: () => ws.close() };
}

async function join(role = 'audience', options = {}, suffix = '') {
  const c = await connect(suffix);
  await c.ask({ t: 'hello', role, ...options }, 'state');
  if (role === 'audience') c.vid = (await c.wait('welcome')).vid;
  return c;
}
async function admin(token) {
  const c = await connect('?admin=1');
  await c.ask({ t: 'auth', key: token }, 'queue');
  return c;
}
async function denied(msg, code = 'auth') {
  const c = await connect('?admin=1');
  await c.err(msg, code);
  await c.wait('end');
  assert.deepEqual(c.log.map(m => m.t), ['err', 'end']);
}

const say = text => ({ t: 'say', text });
const room = op => ({ t: 'room', op });
const mod = (op, id) => ({ t: 'mod', op, id });
const ping = { t: 'ping' };
async function state() {
  const r = await fetch(base + '/state');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const data = await r.json();
  assert.deepEqual(Object.keys(data).sort(), ['onscreen', 'open', 'pinned', 'viewers']);
  return data;
}

async function protocol() {
  assert.equal(await handshake('live-off/ws'), 404);
  assert.equal(await handshake('live-on/ws?disabled'), 503);
  assert.equal(await handshake('live-on/ws', origin + '.invalid'), 403);
  assert.equal(await handshake('live-on/ws', ''), 403);
  assert.equal((await fetch(base + '/other')).status, 404);
  assert.equal((await state()).open, false);
  pass('live-off 404 · disabled 503 without DO · wrong/missing Origin 403 · closed by default');

  const idle = await connect();
  const idleStart = Date.now();
  const stranger = await connect();
  await stranger.err(mod('show', '1'), 'auth');
  stranger.close();
  await denied(mod('show', '1'));
  const now = Math.floor(Date.now() / 1000);
  const token = key();
  for (const bad of ['wrong', signed(now - 1), signed(now + 86460), signed(now + 60, 'live-off'),
    token.replace(/\.(?=[^.]+$)./, s => s === '.A' ? '.B' : '.A')]) {
    await denied({ t: 'auth', key: bad });
  }
  for (const args of [['--hours', '25'], ['--hours', '0'], ['--ver', '0']]) assert.notEqual(keyCLI(args).status, 0);
  assert.notEqual(keyCLI([], 'x'.repeat(31)).status, 0);
  pass('no hello/auth · malformed, expired, >24h, cross-slug and invalid MAC keys closed · CLI bounds');

  const a = await admin(token), b = await admin(token), d = await admin(token);
  await denied({ t: 'auth', key: token }, 'full');
  const waiting = [];
  for (let i = 0; i < 5; i++) waiting.push(await connect('?admin=1'));
  assert.equal(await handshake('live-on/ws?admin=1'), 429);
  await a.ask(room('open'), 'state', m => m.open);
  for (const c of waiting) assert.deepEqual(c.log, []);
  await Promise.all(waiting.map(c => c.wait('err', m => m.code === 'auth', 0, 7000)));
  // workerd can send the close frame before the dev proxy finishes the TCP teardown.
  for (let i = 0; i < 30 && !waiting.every(c => c.closing()); i++) await delay(20);
  assert.ok(waiting.every(c => c.closing()));
  await denied({ t: 'auth', key: token }, 'full');
  for (const c of waiting) assert.equal(c.log[0].code, 'auth');
  pass('CLI key authenticated · 3 admins + 5 pending · no pre-auth broadcast · 5s timeout');

  const xss = '<img src=x onerror=alert(1)>';
  const author = await join('audience', { nick: xss, vid: 'invalid' });
  const viewer = await join(), screen = await join('screen'), presenter = await join('presenter');
  assert.match(author.vid, /^[\da-f-]{36}$/);
  await screen.err(say('read-only'), 'auth');
  await presenter.err(mod('show', '1'), 'auth');
  await viewer.err(mod('show', '1'), 'auth');
  const { id } = await author.ask(say(xss), 'mine', m => m.status === 'pending');
  const q = await a.wait('queue', m => m.items.some(i => i.id === id && i.status === 'pending'));
  assert.equal(q.items[0].nick, xss.slice(0, 20));
  assert.equal(q.items[0].text, xss);
  assert.ok(!/ipHash|vid/.test(JSON.stringify(q)));
  await a.err(mod('show', id), 'bad');
  await a.err(mod('pin', id), 'bad');
  await author.err(say('too soon'), 'rate');
  assert.deepEqual(await state(), { open: true, viewers: 2, onscreen: null, pinned: null });
  for (const c of [viewer, screen, presenter]) {
    await c.ask(ping, 'pong');
    assert.ok(!JSON.stringify(c.log).includes(xss));
    assert.ok(!c.log.some(m => ['msg', 'queue', 'mine'].includes(m.t)));
  }
  pass('pending private · /state JSON no-store · read-only roles · 20-char nick · literal XSS text · 5s rate');

  await a.ask(mod('approve', id), 'queue', m => m.items.some(i => i.id === id && i.status === 'approved'));
  for (const c of [viewer, presenter, author]) assert.equal((await c.wait('msg', m => m.id === id)).text, xss);
  const display = async (who, op, field, value) => {
    const from = screen.log.length;
    who.send(mod(op, id));
    await screen.wait('state', m => value ? m[field]?.id === id : m[field] === null, from);
  };
  await display(a, 'show', 'onscreen', true);
  await display(a, 'pin', 'pinned', true);
  await display(a, 'unpin', 'pinned', false);
  await display(a, 'hide', 'onscreen', false);
  await b.ask(mod('remove', id), 'queue', m => !m.items.length);
  const fresh = await join();
  await fresh.ask(ping, 'pong');
  assert.ok(!fresh.log.some(m => m.t === 'msg'));
  assert.ok(!screen.log.some(m => m.t === 'msg'));
  assert.ok(!JSON.stringify(viewer.log).includes(author.vid));
  pass('approve → msg · show → screen · pin/unpin · hide · remove absent from snapshot');

  const other = await join('audience', { nick: '  <b>Hi</b>\u0000  ' }, '?post');
  const direct = await other.ask(say('  x\u0000y  '), 'msg');
  assert.equal(direct.nick, '<b>Hi</b>');
  assert.equal(direct.text, 'xy');
  await b.ask(mod('show', direct.id), 'state', m => !!m.onscreen);
  await b.ask(mod('pin', direct.id), 'state', m => !!m.pinned);
  await b.ask(room('clear'), 'state', m => !m.onscreen && !m.pinned);
  await b.ask(room('close'), 'state', m => !m.open);
  await viewer.err(say('no'), 'closed');
  await b.ask(room('open'), 'state', m => m.open);
  pass('post approved · trim/control characters · clear unpins and hides · closed rejects say');

  const long = await join();
  await long.err(say('字'.repeat(201)), 'too_long');
  await long.err('字'.repeat(341) + 'xx', 'bad');
  await long.wait('end');
  await idle.wait('err', m => m.code === 'auth', 0, 12000);
  for (let i = 0; i < 30 && !idle.closing(); i++) await delay(20);
  assert.ok(idle.closing());
  assert.ok(Date.now() - idleStart >= 9500);
  pass('idle public connection closed without hello after 10s');
  const flood = await join();
  await flood.ask('ping', 'rawPong');
  await flood.err('{', 'bad');
  await flood.err({ t: 'hello', role: 'admin' }, 'bad');
  for (let i = 0; i < 7; i++) await flood.ask(ping, 'pong');
  await flood.err(ping, 'rate');
  await flood.err(ping, 'rate');
  await flood.wait('end');
  pass('201 chars · 1025 UTF-8 bytes · transport pong · malformed JSON + repeat hello + JSON ping rate/close');

  await d.err({ t: 'rules', blockPatterns: Array(51).fill('a') }, 'bad');
  await d.err({ t: 'rules', blockPatterns: ['字'.repeat(65)] }, 'bad');
  await d.ask({ t: 'rules', blockPatterns: ['a.*B'] }, 'queue');
  const suspect = await join('audience', {}, '?post');
  const hold = await suspect.ask(say('A.*b'), 'mine', m => m.status === 'pending');
  const normal = await join();
  const pending = await normal.ask(say('axyb'), 'mine');
  await d.wait('queue', m => m.items[0]?.id === pending.id && !m.items[0].suspect && m.items[1]?.suspect);
  await d.ask(mod('reject', pending.id), 'queue', m => m.items.length === 1);
  await d.ask(mod('ban', hold.id), 'queue', m => !m.items.length);
  const same = await join('audience', { vid: suspect.vid });
  assert.equal(same.vid, suspect.vid);
  await same.err(say('again'), 'banned');
  await viewer.err(say('same IP'), 'banned');
  pass('51 patterns / 65 chars rejected · literal case-insensitive suspect last · reject · ban vid + IP');

  d.send(room('revoke'));
  for (const c of [a, b, d]) await c.wait('end');
  await denied({ t: 'auth', key: token });
  const next = await admin(key(2));
  await next.ask(room('clear'), 'queue');
  await next.ask(room('reset'), 'state', m => !m.open);
  await denied({ t: 'auth', key: token });
  pass('revoke disconnects all admins · v2 accepted · v1 denied after clear/reset');
  assert.equal((await fetch(base + '/expire')).status, 204);
  await next.wait('end');
  await denied({ t: 'auth', key: token });
  await admin(key(2));
  pass('workerd SQLite alarm cleanup · v1 still denied · v2 accepted');
}

// Exercise real handlers with a controllable clock, SQLite KV stand-in and
// near-limit counters. No test backdoor, reduced production caps or mass traffic.
async function boundaries() {
  const source = readFileSync(root + 'src/live-room.js', 'utf8')
    .replace("import { DurableObject } from 'cloudflare:workers';", `
      class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
      class WebSocketRequestResponsePair {}
      export const timers = new Map();
      function setTimeout(fn, ms) { timers.set(fn, ms); return fn; }
      function clearTimeout(fn) { timers.delete(fn); }
      export class WebSocketPair { constructor() { this[1] = WebSocketPair.make(); } }
      class Response extends globalThis.Response {
        constructor(body, options) {
          if (options.status === 101) return { status: 101 };
          super(body, options);
        }
      }
      const Date = { now: () => clock.now };
      export const clock = { now: 1800000000000 };
    `);
  const { LiveRoom, handleLive, clock, WebSocketPair, timers } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const rows = new Map(), alarms = [], peers = [];
  let writes = 0;
  const kv = {
    get: k => structuredClone(rows.get(k)),
    put(k, v) { writes++; rows.set(k, structuredClone(v)); },
    delete(k) { writes++; rows.delete(k); },
    list({ prefix, reverse, limit }) {
      const pairs = [...rows].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b));
      return (reverse ? pairs.reverse() : pairs).slice(0, limit).map(pair => structuredClone(pair));
    },
  };
  const ctx = {
    storage: { kv, setAlarm: t => alarms.push(t), deleteAll: () => rows.clear() },
    acceptWebSocket: ws => peers.push(ws), getWebSockets: () => peers, setWebSocketAutoResponse() {},
  };
  function socket(role = 'audience', ipHash = 'ip') {
    return {
      readyState: WebSocket.OPEN, out: [],
      a: { role, authed: !!role, vid: crypto.randomUUID(), nick: 'x', ipHash, connection: 1, times: [], frames: 0 },
      serializeAttachment(a) { this.a = structuredClone(a); },
      deserializeAttachment() { return structuredClone(this.a); },
      send(s) { this.out.push(JSON.parse(s)); },
      close() { this.readyState = WebSocket.CLOSED; },
      check(code) { assert.equal(this.out.at(-1)?.code, code); this.out.length = 0; },
    };
  }
  WebSocketPair.make = () => socket(null);
  let live;
  function fresh() {
    rows.clear();
    peers.length = alarms.length = 0;
    timers.clear();
    live = new LiveRoom(ctx, {});
    live.meta.config = { chat: true, patterns: [] };
    live.meta.open = true;
    return socket();
  }
  const upgrade = (maxViewers, ip = '::1', suffix = '') => handleLive(new Request(base + '/ws' + suffix, {
    headers: { Origin: origin, Upgrade: 'websocket', 'CF-Connecting-IP': ip },
  }), { ALLOWED_ORIGINS: origin, LIVE_ROOM: { getByName: () => live } }, 'live-on', { maxViewers });

  let c = fresh();
  peers.push(c);
  assert.equal((await upgrade(1)).status, 429);
  for (let i = 1; i < 300; i++) peers.push(socket());
  assert.equal((await upgrade(301)).status, 429);
  peers.length = 149;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(live.meta.salt + '2001:db8:0:0::'));
  for (const peer of peers) peer.a.ipHash = Buffer.from(hash).subarray(0, 16).toString('hex');
  assert.equal((await upgrade(300, '2001:db8::abcd')).status, 101);
  assert.equal((await upgrade(300, '2001:db8::abcd')).status, 429);
  assert.equal((await upgrade(300, '2001:db8::abcd', '?admin=1')).status, 101);
  live.meta.connections = 19999;
  assert.equal((await upgrade(300)).status, 101);
  assert.equal((await (await upgrade(300)).json()).code, 'budget');
  pass('public 300 · deck max cannot raise cap · 150 per IPv6 /64 · 20000 per session');

  c = fresh();
  peers.push(c);
  const before = writes;
  for (const frame of ['{', '{"t":"hello"}', '{"t":"ping"}']) live.webSocketMessage(c, frame);
  assert.equal(writes, before);
  live = new LiveRoom(ctx, {});
  assert.equal(live.frames, 3);
  assert.equal(c.a.times.length, 3);
  for (let i = 0; i < 10; i++) {
    const peer = socket();
    for (let j = 0; j < 10; j++) live.webSocketMessage(peer, '{"t":"ping"}');
    assert.equal(peer.out.at(-1).t, 'pong');
  }
  live.webSocketMessage(c, '{"t":"ping"}');
  c.check('rate');
  live.frames = 999999;
  live.webSocketMessage(c, '{"t":"ping"}');
  c.check('budget');
  assert.equal(writes, before);
  pass('invalid/duplicate/ping zero writes · attachment recovery · 100 frames/s · session 1,000,000');

  c = fresh();
  live.save();
  c.a.session = live.meta.salt;
  live.webSocketMessage(c, '{"t":"ping"}');
  c.close();
  live = new LiveRoom(ctx, {});
  live.webSocketClose(c);
  assert.equal(new LiveRoom(ctx, {}).frames, 1);
  rows.clear();
  new LiveRoom(ctx, {}).webSocketClose(c);
  assert.equal(rows.size, 0);
  pass('last socket closes on wake · late close cannot recreate an expired room');

  c = fresh();
  const submit = (peer = c) => live.say(peer, peer.a, say('hello'), clock.now);
  for (let i = 0; i < 3; i++) { submit(); clock.now += 5000; }
  assert.equal(live.pending.size, 3);
  submit();
  c.check('full');
  for (let i = 3; i < 200; i++) { clock.now += 200; submit(socket()); }
  assert.equal(live.pending.size, 200);
  c = socket();
  clock.now += 200;
  submit();
  c.check('full');

  c = fresh();
  live.meta.config.post = true;
  for (let i = 0; i < 20; i++) { submit(); clock.now += 5000; }
  assert.equal(live.approved().length, 20);
  submit();
  c.check('rate');
  c = fresh();
  live.meta.config.post = true;
  for (let i = 0; i < 30; i++) submit(socket());
  assert.equal(live.approved().length, 30);
  submit();
  c.check('rate');
  clock.now += 1000;
  for (let i = 0; i < 5; i++) submit(socket());
  assert.equal(live.approved().length, 35);
  submit();
  c.check('rate');
  pass('pending 3/vid and 200 total · 20/10min · room burst 30 then 5/s');

  c = fresh();
  live.meta.config.post = true;
  for (const op of ['reject', 'remove', 'ban']) {
    submit();
    const { id } = live.approved()[0];
    live.moderate(c, mod('show', id));
    live.moderate(c, mod('pin', id));
    assert.equal(live.state().onscreen.id, id);
    assert.equal(live.state().pinned.id, id);
    live.moderate(c, mod(op, id));
    assert.equal(live.state().onscreen, null);
    assert.equal(live.state().pinned, null);
    assert.deepEqual(live.approved(), []);
    clock.now += 5000;
  }
  const differentIP = socket('audience', 'other');
  differentIP.a.vid = c.a.vid;
  submit(differentIP);
  differentIP.check('banned');
  const differentVid = socket();
  submit(differentVid);
  differentVid.check('banned');
  pass('reject/remove/ban clear both displays · vid and IP bans independently enforced');

  c = fresh();
  live.meta.config.post = true;
  for (let i = 0; i < 51; i++) { clock.now += 200; submit(socket()); }
  const snap = socket(null);
  await live.identify(snap, snap.a, { t: 'hello', role: 'presenter' });
  assert.equal(snap.out.length, 50);
  assert.ok(snap.out.every(m => m.t === 'msg'));
  for (const item of live.approved()) {
    item.text = '😀'.repeat(400);
    kv.put(live.prefix('approved') + item.id, item);
  }
  const big = socket(null);
  await live.identify(big, big.a, { t: 'hello', role: 'audience' });
  const bytes = big.out.filter(m => m.t === 'msg').reduce((n, m) => n + Buffer.byteLength(JSON.stringify(m)), 0);
  assert.ok(bytes > 0 && bytes <= 65536);
  pass('snapshot bounded by both 50 approved messages and 64 KiB');

  c = fresh();
  live.meta.ops = 20000;
  c.a.role = 'admin';
  c.a.ver = 1;
  c.a.exp = clock.now / 1000 + 300;
  live.webSocketMessage(c, JSON.stringify(room('reset')));
  c.check('budget');
  assert.equal(live.meta.open, true);
  peers.push(c);
  clock.now += 300000;
  live.queue();
  c.check('auth');
  assert.equal(c.readyState, WebSocket.CLOSED);
  pass('20,000 admin operations · expired admin excluded from private queue');
  c = fresh();
  live.meta.writes = 99998;
  const start = writes;
  submit();
  c.check('budget');
  assert.equal(live.state().open, false);
  live.manage(c, c.a, room('open'), clock.now);
  c.check('budget');
  assert.equal(writes - start, 1);
  assert.equal(new LiveRoom(ctx, {}).exhausted(), true);
  pass('100,000 rows fail closed and stay closed');

  fresh();
  const day = 86400000;
  assert.equal((await upgrade(1)).status, 101);
  assert.equal(live.state().viewers, 0);
  assert.deepEqual(alarms, [clock.now + day]);
  assert.equal((await upgrade(1)).status, 429);
  const idle = peers.at(-1);
  assert.equal([...timers.values()][0], 10000);
  clock.now += 10000;
  for (const fire of timers.keys()) fire();
  assert.equal(idle.readyState, WebSocket.CLOSED);
  assert.equal((await upgrade(1)).status, 101);
  assert.equal(alarms.length, 1);
  clock.now += 10000;
  await live.webSocketMessage(peers.at(-1), '{"t":"hello","role":"screen"}');
  assert.equal(peers.at(-1).readyState, WebSocket.CLOSED);
  pass('first public handshake starts 24h · idle slot released at 10s · late hello denied');

  const authenticate = async (token, accepted = true) => {
    assert.equal((await upgrade(1, '::1', '?admin=1')).status, 101);
    const peer = peers.at(-1);
    live.env.LIVE_ADMIN_SECRET = secret;
    await live.webSocketMessage(peer, JSON.stringify({ t: 'auth', key: token }));
    assert.equal(peer.a.authed, accepted);
    if (!accepted) peer.check('auth');
    return peer;
  };
  fresh();
  const manager = await authenticate(signed(Math.floor(clock.now / 1000) + 600));
  assert.deepEqual(alarms, [clock.now + day]);
  for (const op of ['open', 'close', 'clear', 'open']) {
    clock.now += 1000;
    await live.webSocketMessage(manager, JSON.stringify(room(op)));
  }
  assert.equal(alarms.length, 1);
  let adminWrites = writes;
  for (let i = 0; i < 250; i++) {
    assert.equal((await upgrade(1, '::1', '?admin=1')).status, 101);
    const p = peers.pop(); p.close(); live.webSocketClose(p, 1000);
  }
  assert.equal(writes, adminWrites);
  live = new LiveRoom(ctx, {});
  await authenticate(signed(Math.floor(clock.now / 1000) + 600));
  assert.equal((await upgrade(1)).status, 101);
  pass('first admin starts 24h · open/close/clear do not extend · 250 anonymous admin handshakes write nothing and do not lock out the real admin');

  fresh();
  assert.equal((await upgrade(1)).status, 101);
  const old = peers.at(-1);
  await live.webSocketMessage(old, '{"t":"hello","role":"audience"}');
  live.meta.open = true;
  submit(old);
  live = new LiveRoom(ctx, {});
  assert.equal(live.pending.size, 1);
  live.meta.connections = 20000;
  live.meta.writes = 100000;
  live.meta.blocked = true;
  live.frames = 1000000;
  live.inbound = Array(100).fill(clock.now);
  assert.equal((await upgrade(1)).status, 429);
  const recovery = await authenticate(signed(Math.floor(clock.now / 1000) + 600));
  assert.equal(live.meta.writes, 100000);
  assert.equal(live.frames, 1000000);
  for (let i = 1; i <= 3; i++) {
    clock.now += 1000;
    await live.webSocketMessage(recovery, JSON.stringify(room('reset')));
    assert.equal(alarms.at(-1), clock.now + day);
    live.webSocketClose(old);
    live = new LiveRoom(ctx, {});
    assert.equal(live.meta.resets, i);
    assert.deepEqual([...rows.keys()], ['meta']);
    assert.equal(live.frames, 0);
    assert.equal(live.meta.connections, 0);
    assert.equal(live.pending.size, 0);
    assert.equal(live.exhausted(), false);
    assert.equal(live.state().open, false);
    assert.equal((await upgrade(1)).status, 101);
    await live.webSocketMessage(peers.at(-1), '{"t":"hello","role":"audience"}');
    assert.equal(live.state().viewers, 1);
  }
  await live.webSocketMessage(recovery, JSON.stringify(room('reset')));
  recovery.check('budget');
  assert.equal(alarms.length, 4);
  assert.equal(live.state().viewers, 1);
  pass('admin recovers full room + exhausted handshakes/frames/writes · audience rejoins · reset 4 denied');

  const deadline = alarms.at(-1);
  clock.now = deadline - 10000;
  const stillValid = signed(Math.floor(clock.now / 1000) + 600);
  const revoker = await authenticate(stillValid);
  await live.webSocketMessage(revoker, JSON.stringify(room('revoke')));
  clock.now = deadline;
  assert.equal((await upgrade(300)).status, 410);
  await live.alarm();
  assert.deepEqual([...rows], [['minKeyVersion', 2]]);
  assert.ok(peers.every(p => p.readyState === WebSocket.CLOSED));
  live = new LiveRoom(ctx, {});
  assert.equal(live.meta.deadline, 0);
  assert.equal(live.meta.resets, 0);
  await authenticate(stillValid, false);
  assert.equal(alarms.at(-1), clock.now + day);
  pass('alarm disconnects and erases session · counters restart · unexpired revoked key denied after wake');
}

await boundaries();
mkdirSync(root + '.wrangler', { recursive: true });
const dir = mkdtempSync(root + '.wrangler/live-test-');
const wr = spawn('npx', ['wrangler', 'dev', '--local', '--config', 'scripts/live-test/wrangler.jsonc',
  '--port', '8810', '--ip', '127.0.0.1', '--var', 'LIVE_ADMIN_SECRET:' + secret, '--persist-to', dir],
{ cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
for (const stream of [wr.stdout, wr.stderr]) stream.on('data', chunk => { log = (log + chunk).slice(-4000); });
function stop() {
  for (const ws of sockets) ws.close();
  try { process.kill(-wr.pid, 'SIGTERM'); } catch {}
  rmSync(dir, { recursive: true, force: true });
}
process.once('exit', stop);
process.once('SIGINT', () => process.exit(130));
process.once('SIGTERM', () => process.exit(143));
try {
  let ready = false;
  for (let i = 0; i < 150 && wr.exitCode === null; i++) {
    try {
      const r = await fetch(base + '/state', { signal: AbortSignal.timeout(1000) });
      if (r.ok) { ready = true; break; }
      if (r.status >= 500) throw new Error('startup HTTP ' + r.status);
    } catch (e) { if (e.message.startsWith('startup')) throw e; }
    await delay(300);
  }
  assert.ok(ready, 'wrangler dev unavailable');
  await protocol();
  console.log('LIVE TEST OK');
  process.exit(0);
} catch (e) {
  console.error(e, log.replaceAll(secret, '[redacted]').slice(-1200));
  process.exit(1);
}
