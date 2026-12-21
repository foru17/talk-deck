// talk-deck：静态页 + 翻页中继。
// /api/sync/<pair id> 升级为 WebSocket，同一 pair 的连接（投屏页、副屏、手机）互相转发消息。
// 用 Durable Object 的 WebSocket Hibernation：空闲时不计时长；每个房间最多 8 个连接、单条消息 ≤ 512 字节、只转发翻页消息。
import { DurableObject } from 'cloudflare:workers';
import { handleLive } from './src/live-room.js';
export { LiveRoom } from './src/live-room.js';

const MAX_CONN = 8;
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
    if (this.ctx.getWebSockets().length >= MAX_CONN) return new Response('room full', { status: 429 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || enc.encode(msg).length > MAX_MSG) return;
    if (msg === '{"type":"ping"}') return;
    let type;
    try { type = JSON.parse(msg)?.type; } catch { return; }
    if (!TYPES.has(type)) return;
    for (const peer of this.ctx.getWebSockets()) {
      if (peer !== ws) { try { peer.send(msg); } catch {} }
    }
  }
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch {} }
  webSocketError(ws) { try { ws.close(1011, 'error'); } catch {} }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/(?:api\/)?sync\/([a-z0-9]{6,16})$/);
    if (m) {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      return env.SYNC_ROOM.get(env.SYNC_ROOM.idFromName(m[1])).fetch(request);
    }
    const asset = path => env.ASSETS.fetch(new Request(new URL(path, url), request));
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

    const deck = url.pathname.match(/^\/d\/([\w-]+)\/(.*)$/);
    if (deck) {
      const [, slug, file] = deck;
      if (file === 'deck.json') return env.ASSETS.fetch(request);
      if (!(await config(slug)).ok) return missing();
      if (!file) return asset('/engine/deck.html');
      if (file === 'presenter' || file === 'remote') return asset('/engine/presenter.html');
      if (file === 'live' || file === 'admin') return asset(`/engine/${file}.html`);
    }
    return env.ASSETS.fetch(request);
  },
};
