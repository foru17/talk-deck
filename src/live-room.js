import { DurableObject } from 'cloudflare:workers';

const NICK_MAX = 20, TEXT_MAX = 200, FRAME_MAX_BYTES = 1024;
const PUBLIC_CONN_MAX = 300, ADMIN_CONN_MAX = 3, ADMIN_PENDING_MAX = 5, PER_IP_CONN_MAX = 150;
const SESSION_CONN_TOTAL_MAX = 20_000, SESSION_MSG_TOTAL_MAX = 1_000_000;
const ADMIN_HANDSHAKE_MAX = 200, RESET_MAX_PER_DAY = 3, PUBLIC_HELLO_TIMEOUT_MS = 10_000;
const SESSION_WRITE_BUDGET = 100_000, ADMIN_OPS_MAX = 20_000;
const PER_CONN_MSG = 10, CONN_WINDOW_MS = 10_000, RATE_STRIKES = 2, ROOM_MSG_PER_SEC = 100;
const SAY_PER_VID = 1, SAY_WINDOW_MS = 5000, SAY_LONG_MAX = 20, SAY_LONG_MS = 600_000;
const ROOM_SAY_PER_SEC = 5, ROOM_SAY_BURST = 30;
const PENDING_MAX = 200, PENDING_PER_VID = 3;
const BLOCK_PATTERNS_MAX = 50, PATTERN_MAX = 64;
const SNAPSHOT_MAX = 50, SNAPSHOT_BYTES = 64 * 1024;
const ROOM_TTL_MS = 24 * 3600_000, AUTH_TIMEOUT_MS = 5000;
const KEY_TTL_SEC = 24 * 3600, SECRET_MIN_BYTES = 32, IP_HASH_BYTES = 16;
const enc = new TextEncoder();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const clean = value => typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cs}]/gu, '').trim() : '';
const fail = (code, status) => Response.json({ t: 'err', code }, { status, headers: { 'Cache-Control': 'no-store' } });

function patterns(list) {
  if (!Array.isArray(list) || list.length > BLOCK_PATTERNS_MAX ||
      list.some(s => !clean(s) || [...s].length > PATTERN_MAX)) return null;
  return list.map(s => clean(s).toLowerCase());
}

export function allowedOrigin(request, env) {
  const origin = request.headers.get('Origin');
  return !!origin && (env.ALLOWED_ORIGINS || '').split(',').some(value => value.trim() === origin);
}

export async function handleLive(request, env, slug, deckLive) {
  if (env.LIVE_ENABLED === '0') return fail('closed', 503);
  const url = new URL(request.url);
  const ws = url.pathname === `/api/live/${slug}/ws`;
  if (request.method !== 'GET' || (!ws && url.pathname !== `/api/live/${slug}/state`)) return fail('bad', 404);
  if (ws) {
    if (!allowedOrigin(request, env)) return fail('auth', 403);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return fail('bad', 426);
  }
  const max = deckLive?.maxViewers;
  const config = {
    slug, chat: deckLive?.chat !== false, post: deckLive?.moderation === 'post',
    max: Number.isSafeInteger(max) ? Math.max(0, Math.min(max, PUBLIC_CONN_MAX)) : PUBLIC_CONN_MAX,
    patterns: patterns(deckLive?.rules?.blockPatterns ?? []),
  };
  if (!config.patterns) return fail('bad', 400);
  // Only the Worker supplies configuration. Ignore client headers and query overrides.
  const headers = new Headers(request.headers);
  headers.set('X-Live-Config', encodeURIComponent(JSON.stringify(config)));
  return env.LIVE_ROOM.getByName(slug).fetch(new Request(request, { headers }));
}

async function hashIP(salt, ip) {
  if (ip.includes(':')) {
    // URL normalizes IPv6, including IPv4-mapped addresses. Expand :: before masking.
    const [left, right = ''] = new URL(`http://[${ip}]/`).hostname.slice(1, -1).split('::');
    const head = left ? left.split(':') : [], tail = right ? right.split(':') : [];
    ip = [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail].slice(0, 4).join(':') + '::';
  }
  const bytes = await crypto.subtle.digest('SHA-256', enc.encode(salt + ip));
  return Array.from(new Uint8Array(bytes, 0, IP_HASH_BYTES), b => b.toString(16).padStart(2, '0')).join('');
}

async function verifyKey(secret, slug, key) {
  const match = typeof key === 'string' && /^v([1-9]\d*)\.([1-9]\d*)\.([\w-]{43})$/.exec(key);
  if (!match || !secret || enc.encode(secret).length < SECRET_MIN_BYTES) return null;
  const [, version, expiry, mac] = match;
  const ver = Number(version), exp = Number(expiry), now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(ver) || ver >= Number.MAX_SAFE_INTEGER || exp <= now || exp > now + KEY_TTL_SEC) return null;
  const raw = mac.replaceAll('-', '+').replaceAll('_', '/');
  const signature = atob(raw + '=');
  if (btoa(signature) !== raw + '=') return null;
  const hmac = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify('HMAC', hmac, Uint8Array.from(signature, c => c.charCodeAt(0)),
    enc.encode(`live-admin-v1|${slug}|${version}|${expiry}`));
  return valid ? { ver, exp } : null;
}

function send(ws, data) {
  try { ws.send(typeof data === 'string' ? data : JSON.stringify(data)); } catch { /* disconnected */ }
}
function error(ws, code, close = false) {
  send(ws, { t: 'err', code });
  if (close) ws.close(1008, code);
}
const visible = ({ id, nick, text }) => ({ id, nick, text });
const message = item => ({ t: 'msg', ...visible(item), ts: item.ts });
const recent = (times, now, window) => times.filter(t => t > now - window);
const expiredAdmin = a => a.role === 'admin' && a.authed && Date.now() >= a.exp * 1000;

export class LiveRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // SQLite-backed synchronous KV. One meta row plus bounded, individually keyed business rows.
    this.kv = ctx.storage.kv;
    this.timers = new Map();
    this.restore();
  }

  restore() {
    this.meta = this.kv.get('meta') ?? {
      salt: crypto.randomUUID(), open: false, deadline: 0, minKeyVersion: this.kv.get('minKeyVersion') ?? 1,
      connections: 0, frames: 0, writes: 0, ops: 0, epoch: 0, banEpoch: 0,
      onscreen: null, pinned: null, rules: null, tokens: ROOM_SAY_BURST, refill: 0,
    };
    this.meta.adminHandshakes ??= 0;
    this.meta.resets ??= 0;
    this.frames = this.meta.frames;
    this.inbound = [];
    this.pending = new Map();
    for (const [, item] of this.kv.list({ prefix: this.prefix('pending'), limit: PENDING_MAX })) {
      this.pending.set(item.id, item);
    }
    for (const [ws, a] of this.peers()) {
      if (a.role !== 'admin') this.frames = Math.max(this.frames, a.frames);
      if (!a.authed) this.timeout(ws, a);
    }
    this.heartbeat();
  }

  *peers() {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const a = ws.deserializeAttachment();
      if (expiredAdmin(a)) error(ws, 'auth', true);
      else yield [ws, a];
    }
  }

  heartbeat() {
    // Auto-replies are room-wide and bypass webSocketMessage. Reserve raw ping for
    // transport keepalive only, and never auto-reply before hello/auth.
    const ready = !Array.from(this.peers()).some(([, a]) => !a.authed);
    this.ctx.setWebSocketAutoResponse(ready ? new WebSocketRequestResponsePair('ping', 'pong') : undefined);
  }

  timeout(ws, a) {
    const timer = setTimeout(() => {
      this.timers.delete(ws);
      if (ws.readyState === WebSocket.OPEN && !ws.deserializeAttachment().authed) error(ws, 'auth', true);
    }, Math.max(0, a.until - Date.now()));
    this.timers.set(ws, timer);
  }

  cancelTimeout(ws) {
    clearTimeout(this.timers.get(ws));
    this.timers.delete(ws);
  }

  prefix(status) { return `${this.meta.epoch}:${status}:`; }
  banKey(id) { return `ban:${this.meta.banEpoch}:${id}`; }
  expired() { return this.meta.deadline && Date.now() >= this.meta.deadline; }
  exhausted() { return this.meta.blocked || this.meta.writes >= SESSION_WRITE_BUDGET || this.frames >= SESSION_MSG_TOTAL_MAX; }

  // Reserve the final meta write to latch closed. No per-frame storage operations.
  save(extra = 0) {
    const m = this.meta;
    m.frames = this.frames;
    m.writes += 1 + extra;
    if (this.exhausted()) m.open = false;
    this.kv.put('meta', m);
  }

  budget(ws, extra = 0) {
    if (!this.exhausted() && this.meta.writes + 1 + extra < SESSION_WRITE_BUDGET) return true;
    if (!this.exhausted()) {
      this.meta.blocked = true;
      this.save();
    }
    error(ws, 'budget');
    this.broadcastState();
    return false;
  }

  async fetch(request) {
    if (this.expired()) return fail('closed', 410);
    const url = new URL(request.url);
    const config = JSON.parse(decodeURIComponent(request.headers.get('X-Live-Config')));
    if (url.pathname.endsWith('/state')) {
      return Response.json(this.state(config), { headers: { 'Cache-Control': 'no-store' } });
    }
    const m = this.meta;
    const admin = url.searchParams.get('admin') === '1';
    const ipHash = admin ? null : await hashIP(m.salt, request.headers.get('CF-Connecting-IP') || 'unknown');
    if (m !== this.meta || this.expired()) return fail('closed', 410);
    if (admin ? m.adminHandshakes >= ADMIN_HANDSHAKE_MAX :
        m.connections >= SESSION_CONN_TOTAL_MAX || this.exhausted()) return fail('budget', 429);
    let pending = 0, count = 0, sameIP = 0;
    for (const [, a] of this.peers()) {
      if (a.role === 'admin') {
        if (!a.authed) pending++;
      } else {
        count++;
        if (a.ipHash === ipHash) sameIP++;
      }
    }
    if (admin ? pending >= ADMIN_PENDING_MAX : sameIP >= PER_IP_CONN_MAX || count >= config.max) return fail('full', 429);
    m.config = config;
    const first = !m.deadline;
    const alarm = first && this.ctx.storage.setAlarm(m.deadline = Date.now() + ROOM_TTL_MS);
    if (admin) {
      m.adminHandshakes++;
      // This checkpoint is paid for by the independent handshake budget.
      m.frames = this.frames;
      this.kv.put('meta', m);
    } else {
      m.connections++;
      this.save(first ? 1 : 0);
    }
    const { 0: client, 1: ws } = new WebSocketPair();
    this.ctx.setWebSocketAutoResponse();
    this.ctx.acceptWebSocket(ws);
    const a = {
      role: admin ? 'admin' : null, authed: false, vid: null, ipHash, connection: admin ? null : m.connections, session: m.salt,
      until: Date.now() + (admin ? AUTH_TIMEOUT_MS : PUBLIC_HELLO_TIMEOUT_MS), times: [], strikes: 0, frames: admin ? 0 : this.frames,
    };
    ws.serializeAttachment(a);
    this.timeout(ws, a);
    if (first) await alarm;
    return new Response(null, { status: 101, webSocket: client });
  }

  state(config = this.meta.config) {
    const { open, onscreen, pinned } = this.meta;
    let viewers = 0;
    for (const [, a] of this.peers()) if (a.role === 'audience') viewers++;
    return { open: !!(open && config.chat && !this.exhausted()), viewers, onscreen, pinned };
  }

  broadcastState() {
    const payload = JSON.stringify({ t: 'state', ...this.state() });
    for (const [ws, a] of this.peers()) if (a.authed) send(ws, payload);
  }

  approved() {
    return Array.from(this.kv.list({ prefix: this.prefix('approved'), reverse: true, limit: SNAPSHOT_MAX }), ([, item]) => item);
  }

  queue() {
    const admins = Array.from(this.peers()).filter(([, a]) => a.role === 'admin' && a.authed);
    if (!admins.length) return;
    const { onscreen, pinned } = this.meta;
    const rows = [...this.pending.values()].sort((a, b) => Number(a.suspect) - Number(b.suspect));
    rows.push(...this.approved());
    for (const ref of [onscreen, pinned]) {
      if (ref && !rows.some(r => r.id === ref.id)) rows.push(this.kv.get(this.prefix('approved') + ref.id));
    }
    const items = rows.map(r => ({
      ...visible(r), ts: r.ts, status: r.status, suspect: r.suspect,
      onscreen: onscreen?.id === r.id, pinned: pinned?.id === r.id,
    }));
    const payload = JSON.stringify({ t: 'queue', items });
    for (const [ws] of admins) send(ws, payload);
  }

  async identify(ws, a, msg) {
    if (a.role === 'admin') {
      if (a.tried || msg?.t !== 'auth' || Date.now() >= a.until) return error(ws, 'auth', true);
      a.tried = true;
      ws.serializeAttachment(a);
      const key = await verifyKey(this.env.LIVE_ADMIN_SECRET, this.meta.config.slug, msg.key);
      if (ws.readyState !== WebSocket.OPEN) return;
      if (!key || key.ver < this.meta.minKeyVersion || Date.now() >= key.exp * 1000 ||
          Date.now() >= a.until || this.expired()) return error(ws, 'auth', true);
      const admins = Array.from(this.peers()).filter(([, peer]) => peer.role === 'admin' && peer.authed);
      if (admins.length >= ADMIN_CONN_MAX) return error(ws, 'full', true);
      a.ver = key.ver;
      a.exp = key.exp;
    } else {
      if (Date.now() >= a.until) return error(ws, 'auth', true);
      if (msg?.t !== 'hello' || !['audience', 'screen', 'presenter'].includes(msg.role)) return error(ws, 'auth');
      a.role = msg.role;
      if (a.role === 'audience') {
        a.vid = typeof msg.vid === 'string' && uuid.test(msg.vid) ? msg.vid.toLowerCase() : crypto.randomUUID();
        a.nick = [...clean(msg.nick)].slice(0, NICK_MAX).join('') || '匿名';
        send(ws, { t: 'welcome', vid: a.vid });
      }
    }
    this.cancelTimeout(ws);
    a.authed = true;
    ws.serializeAttachment(a);
    this.heartbeat();
    this.broadcastState();
    if (a.role === 'admin') this.queue();
    if (a.role === 'audience' || a.role === 'presenter') {
      const snapshot = [];
      let bytes = 0;
      for (const item of this.approved()) {
        const data = JSON.stringify(message(item));
        bytes += enc.encode(data).length;
        if (bytes > SNAPSHOT_BYTES) break;
        snapshot.push(data);
      }
      for (const data of snapshot.reverse()) send(ws, data);
    }
  }

  webSocketMessage(ws, raw) {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (this.expired()) return ws.close(1001, 'expired');
    const a = ws.deserializeAttachment(), now = Date.now();
    const admin = a.role === 'admin';
    a.times = recent(a.times, now, CONN_WINDOW_MS);
    let limited = a.times.length >= PER_CONN_MSG;
    if (!limited) a.times.push(now);
    if (!admin) {
      if (this.frames >= SESSION_MSG_TOTAL_MAX) return error(ws, 'budget', true);
      a.frames = ++this.frames;
      this.inbound = recent(this.inbound, now, 1000);
      if (this.inbound.length >= ROOM_MSG_PER_SEC) limited = true;
      else this.inbound.push(now);
    }
    a.strikes = limited ? a.strikes + 1 : 0;
    ws.serializeAttachment(a);
    if (expiredAdmin(a)) return error(ws, 'auth', true);
    if (!admin && this.frames === SESSION_MSG_TOTAL_MAX) {
      this.broadcastState();
      return error(ws, 'budget', true);
    }
    if (limited) return error(ws, 'rate', a.strikes >= RATE_STRIKES || !a.authed && a.role === 'admin');
    const auth = !a.authed && a.role === 'admin';
    if (typeof raw !== 'string' || raw.length > FRAME_MAX_BYTES || enc.encode(raw).length > FRAME_MAX_BYTES) {
      return error(ws, auth ? 'auth' : 'bad', true);
    }
    let msg;
    try { msg = JSON.parse(raw); } catch { return error(ws, auth ? 'auth' : 'bad', auth); }
    if (!a.authed) return this.identify(ws, a, msg);
    if (msg?.t === 'ping') return send(ws, { t: 'pong' });
    if (msg?.t === 'hello' || !msg?.t) return error(ws, 'bad');
    if (a.role === 'audience' && msg.t === 'say') return this.say(ws, a, msg, now);
    if (a.role !== 'admin' || a.ver < this.meta.minKeyVersion) return error(ws, 'auth');
    if (this.meta.ops >= ADMIN_OPS_MAX) return error(ws, 'budget');
    if (msg.t === 'mod') return this.moderate(ws, msg);
    if (msg.t === 'room' || msg.t === 'rules') return this.manage(ws, a, msg, now);
    return error(ws, 'bad');
  }

  notify(item, status) {
    const data = status === 'approved' ? JSON.stringify(message(item)) : null;
    for (const [ws, a] of this.peers()) {
      if (a.connection === item.author) send(ws, { t: 'mine', id: item.id, status });
      if (data && (a.role === 'audience' || a.role === 'presenter')) send(ws, data);
    }
  }

  say(ws, a, msg, now) {
    const m = this.meta;
    if (this.exhausted()) return error(ws, 'budget');
    if (!m.open || !m.config.chat) return error(ws, 'closed');
    if (this.kv.get(this.banKey(a.vid)) || this.kv.get(this.banKey(a.ipHash))) return error(ws, 'banned');
    const text = clean(msg.text);
    if (!text) return error(ws, 'bad');
    if ([...text].length > TEXT_MAX) return error(ws, 'too_long');
    const key = 'rate:' + a.vid;
    const times = recent(this.kv.get(key) ?? [], now, SAY_LONG_MS);
    const tokens = Math.min(ROOM_SAY_BURST, m.tokens + (now - m.refill) * ROOM_SAY_PER_SEC / 1000);
    if (times.length >= SAY_LONG_MAX || recent(times, now, SAY_WINDOW_MS).length >= SAY_PER_VID || tokens < 1) {
      return error(ws, 'rate');
    }
    const lower = text.toLowerCase();
    const suspect = (m.rules ?? m.config.patterns).some(s => lower.includes(s));
    const pending = suspect || !m.config.post;
    if (pending && (this.pending.size >= PENDING_MAX ||
        [...this.pending.values()].filter(i => i.vid === a.vid).length >= PENDING_PER_VID)) return error(ws, 'full');
    if (!this.budget(ws, 2)) return;
    const item = {
      id: String(m.resets * SESSION_WRITE_BUDGET + m.writes + 1).padStart(String(SESSION_WRITE_BUDGET).length, '0'),
      ts: now, nick: a.nick, text, suspect, status: pending ? 'pending' : 'approved',
      vid: a.vid, ipHash: a.ipHash, author: a.connection,
    };
    m.tokens = tokens - 1;
    m.refill = now;
    this.kv.put(key, [...times, now]);
    this.kv.put(this.prefix(item.status) + item.id, item);
    this.save(2);
    if (pending) this.pending.set(item.id, item);
    this.notify(item, item.status);
    this.queue();
  }

  moderate(ws, { op, id }) {
    const m = this.meta;
    if (typeof id !== 'string' || !/^\d+$/.test(id)) return error(ws, 'bad');
    const item = this.pending.get(id) ?? this.kv.get(this.prefix('approved') + id);
    if (!item) return error(ws, 'bad');
    let status, extra = 0;
    if (op === 'approve' && item.status === 'pending') {
      if (!this.budget(ws, 2)) return;
      this.pending.delete(id);
      this.kv.delete(this.prefix('pending') + id);
      status = item.status = 'approved';
      this.kv.put(this.prefix('approved') + id, item);
      extra = 2;
    } else if (['remove', 'reject', 'ban'].includes(op)) {
      extra = op === 'ban' ? 3 : 1;
      if (!this.budget(ws, extra)) return;
      if (op === 'ban') {
        this.kv.put(this.banKey(item.vid), true);
        this.kv.put(this.banKey(item.ipHash), true);
      }
      this.pending.delete(id);
      this.kv.delete(this.prefix(item.status) + id);
      if (m.onscreen?.id === id) m.onscreen = null;
      if (m.pinned?.id === id) m.pinned = null;
      status = op === 'reject' ? 'rejected' : 'removed';
    } else {
      if (item.status !== 'approved' || !['show', 'hide', 'pin', 'unpin'].includes(op)) return error(ws, 'bad');
      const field = op === 'show' || op === 'hide' ? 'onscreen' : 'pinned';
      const clear = op === 'hide' || op === 'unpin';
      if (clear && m[field]?.id !== id) return error(ws, 'bad');
      if (!this.budget(ws)) return;
      m[field] = clear ? null : visible(item);
    }
    m.ops++;
    this.save(extra);
    if (status) this.notify(item, status);
    this.broadcastState();
    this.queue();
  }

  manage(ws, a, msg, now) {
    const m = this.meta;
    const op = msg.t === 'rules' ? 'rules' : msg.op;
    const list = msg.t === 'rules' && patterns(msg.blockPatterns);
    if (op === 'rules' ? !list : !['open', 'close', 'clear', 'reset', 'revoke'].includes(op)) return error(ws, 'bad');
    if (op === 'open' && !m.config.chat) return error(ws, 'closed');
    if (op === 'reset') {
      if (m.resets >= RESET_MAX_PER_DAY) return error(ws, 'budget');
      // Drop old public attachments so a late close/wake cannot restore exhausted counters.
      this.meta = {
        ...m, resets: m.resets + 1, deadline: now + ROOM_TTL_MS, salt: crypto.randomUUID(),
        open: false, blocked: false, connections: 0, frames: 0, writes: 0, adminHandshakes: 0,
        epoch: m.epoch + 1, banEpoch: m.banEpoch + 1, rules: null, onscreen: null, pinned: null,
        tokens: ROOM_SAY_BURST, refill: 0, ops: m.ops + 1,
      };
      this.frames = 0;
      this.inbound = [];
      this.pending.clear();
      for (const [peer, info] of this.peers()) {
        if (info.role !== 'admin') peer.close(1001, 'reset');
        else peer.serializeAttachment({ ...info, session: this.meta.salt, frames: 0 });
      }
      // A reset extends the deadline, so erase the previous session now.
      const clearing = this.eraseSession();
      const alarm = this.ctx.storage.setAlarm(this.meta.deadline);
      this.save(1);
      this.broadcastState();
      this.queue();
      return Promise.all([clearing, alarm]);
    }
    if (!this.budget(ws, op === 'revoke' ? 1 : 0)) return;
    if (op === 'open' || op === 'close') m.open = op === 'open';
    if (op === 'rules') m.rules = list;
    if (op === 'clear') {
      // Rotate key prefixes in O(1). The absolute alarm physically erases all generations.
      m.epoch++;
      m.onscreen = m.pinned = null;
      this.pending.clear();
    }
    if (op === 'revoke') {
      m.minKeyVersion = a.ver + 1;
      this.kv.put('minKeyVersion', m.minKeyVersion);
    }
    m.ops++;
    this.save(op === 'revoke' ? 1 : 0);
    if (op === 'revoke') {
      for (const [peer, info] of this.peers()) if (info.role === 'admin') error(peer, 'auth', true);
    } else {
      this.broadcastState();
      this.queue();
    }
  }

  webSocketClose(ws) {
    this.cancelTimeout(ws);
    const a = ws.deserializeAttachment();
    if (this.expired() || a?.session !== this.meta.salt) return;
    // Checkpoint the high water mark when the attachment disappears, never per ping.
    if (a.role !== 'admin') this.frames = Math.max(this.frames, a.frames);
    if (a.role !== 'admin' && this.frames > this.meta.frames && this.meta.writes < SESSION_WRITE_BUDGET) this.save();
    this.heartbeat();
    if (a.role === 'audience') this.broadcastState();
  }

  webSocketError(ws) { ws.close(1011, 'error'); }

  eraseSession() {
    // SQLite deleteAll includes KV. Reinsert the revocation floor in the same turn
    // before yielding, so no new session can observe a missing floor.
    const floor = this.meta.minKeyVersion;
    const clearing = this.ctx.storage.deleteAll();
    if (floor > 1) this.kv.put('minKeyVersion', floor);
    return clearing;
  }

  async alarm() {
    if (!this.expired()) return;
    for (const [ws] of this.peers()) ws.close(1001, 'expired');
    await this.eraseSession();
    this.restore();
  }
}
