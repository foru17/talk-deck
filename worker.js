// talk-deck：静态页 + 翻页中继。
// /api/sync/<pair id> 升级为 WebSocket，同一 pair 的连接（投屏页、副屏、手机）互相转发消息。
// 用 Durable Object 的 WebSocket Hibernation：空闲时不计时长；每个房间最多 8 个连接、单条消息 ≤ 512 字节、只转发翻页消息。
import { DurableObject } from 'cloudflare:workers';
import { allowedOrigin, handleLive } from './src/live-room.js';
export { LiveRoom } from './src/live-room.js';

const MAX_CONN = 8;
const SYNC_PER_CONN_MSG = 20, SYNC_WINDOW_MS = 10_000;
const SYNC_CONN_FRAMES_MAX = 5000, SYNC_CONN_MAX_AGE_MS = 6 * 3600_000;
const MAX_MSG = 512; // 字节；翻页消息只有几十字节
// 只转发翻页协议里的消息类型，避免中继被当成通用消息通道
const TYPES = new Set(['goto', 'nav', 'opener', 'hello']);
const enc = new TextEncoder();

export class SyncRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // 心跳回执：由运行时直接回 pong，不唤醒休眠的 DO（不增加计时）。客户端收不到 pong 就判死重连。
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
  }
  async fetch(request) {
    const deadline = await this.ctx.storage.getAlarm();
    if (this.ctx.getWebSockets().length >= MAX_CONN) return new Response('room full', { status: 429 });
    const { 0: client, 1: server } = new WebSocketPair();
    const started = Date.now();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ started, frames: 0, times: [] });
    if (deadline === null) await this.ctx.storage.setAlarm(started + SYNC_CONN_MAX_AGE_MS);
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, msg) {
    if (msg === '{"type":"ping"}') return;
    const a = ws.deserializeAttachment(), now = Date.now();
    if (!a || now - a.started >= SYNC_CONN_MAX_AGE_MS) return ws.close(1008, 'expired');
    if (a.frames >= SYNC_CONN_FRAMES_MAX) return ws.close(1008, 'budget');
    a.times = a.times.filter(t => t > now - SYNC_WINDOW_MS);
    if (a.times.length >= SYNC_PER_CONN_MSG) return ws.close(1008, 'rate');
    a.times.push(now);
    a.frames++;
    ws.serializeAttachment(a);
    if (typeof msg !== 'string' || msg.length > MAX_MSG || enc.encode(msg).length > MAX_MSG) return;
    let type;
    try { type = JSON.parse(msg)?.type; } catch { return; }
    if (!TYPES.has(type)) return;
    for (const peer of this.ctx.getWebSockets()) {
      if (peer !== ws) { try { peer.send(msg); } catch {} }
    }
  }
  alarm() {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState === WebSocket.OPEN) ws.close(1001, 'expired');
    }
  }
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch {} }
  webSocketError(ws) { try { ws.close(1011, 'error'); } catch {} }
}

const PAGE_CSP = "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src 'self'; frame-ancestors 'self'";
// 官网页允许 Cloudflare Web Analytics（zone 开了自动注入时）；引擎页一律 no-transform，不让边缘往演讲/管理页里注入任何脚本。
const WWW_CSP = PAGE_CSP.replace("script-src 'self'", "script-src 'self' https://static.cloudflareinsights.com").replace("connect-src 'self'", "connect-src 'self' https://cloudflareinsights.com");

async function serveAsset(env, request) {
  const response = await env.ASSETS.fetch(request);
  if (!response.headers.get('Content-Type')?.startsWith('text/html')) return response;
  const page = new Response(response.body, response);
  const path = new URL(request.url).pathname;
  if (path.startsWith('/www/')) {
    page.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    page.headers.set('Content-Security-Policy', WWW_CSP);
    return page;
  }
  page.headers.set('Cache-Control', 'no-cache, no-transform');
  if (path === '/engine/admin.html' || path === '/engine/live.html') {
    page.headers.set('X-Frame-Options', 'DENY');
    page.headers.set('Referrer-Policy', 'no-referrer');
  } else {
    page.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    page.headers.set('Content-Security-Policy', PAGE_CSP);
  }
  return page;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/(?:api\/)?sync\/([a-z0-9]{6,16})$/);
    if (env.API_RL && (m || url.pathname.startsWith('/api/live/'))) {
      const key = request.headers.get('CF-Connecting-IP') || 'unknown';
      let allowed = false;
      try { allowed = (await env.API_RL.limit({ key })).success; } catch { /* fail closed */ }
      if (!allowed) return new Response('rate limited', { status: 429 });
    }
    if (m) {
      if (env.SYNC_ENABLED === '0') return new Response('disabled', { status: 503 });
      if (!allowedOrigin(request, env)) return new Response('forbidden', { status: 403 });
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 });
      return env.SYNC_ROOM.get(env.SYNC_ROOM.idFromName(m[1])).fetch(request);
    }
    const asset = path => serveAsset(env, new Request(new URL(path, url), request));
    const config = slug => env.ASSETS.fetch(new URL(`/d/${slug}/deck.json`, url));
    const missing = () => new Response('找不到演讲，请检查地址和 deck.json。', {
      status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
    if (url.pathname === '/') {
      if (!env.HOME_DECK) return asset('/www/index.html');
      url.pathname = `/d/${env.HOME_DECK}/`;
      return Response.redirect(url, 302);
    }
    if (url.pathname === '/gallery') return asset('/www/gallery.html');

    const live = url.pathname.match(/^\/api\/live\/([\w-]+)\/(?:ws|state)$/);
    if (live) {
      const response = await config(live[1]);
      const deck = response.ok ? await response.json().catch(() => null) : null;
      if (deck?.features?.live !== true) return missing();
      return handleLive(request, env, live[1], deck.live);
    }

    if (/^\/d\/[\w-]+$/.test(url.pathname)) {
      url.pathname += '/';
      return Response.redirect(url, 301);
    }
    const deck = url.pathname.match(/^\/d\/([\w-]+)\/(.*)$/);
    if (deck) {
      const [, slug, file] = deck;
      if (file === 'deck.json') return env.ASSETS.fetch(request);
      if (!(await config(slug)).ok) return missing();
      if (!file) return asset('/engine/deck.html');
      if (file === 'presenter' || file === 'remote') return asset('/engine/presenter.html');
      if (file === 'live' || file === 'admin') return asset(`/engine/${file}.html`);
    }
    return serveAsset(env, request);
  },
};
