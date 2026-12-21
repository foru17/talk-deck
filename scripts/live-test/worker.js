import { handleLive, LiveRoom as Room } from '../../src/live-room.js';

// Only the test Worker can fast-forward expiry on real SQLite storage.
export class LiveRoom extends Room {
  async fetch(request) {
    if (!request.url.endsWith('/expire')) return super.fetch(request);
    if (await this.ctx.storage.getAlarm() !== this.meta.deadline ||
        this.kv.get('meta')?.resets !== 1 || this.kv.get('minKeyVersion') !== 2) {
      return new Response('reset did not persist alarm, count and key version', { status: 500 });
    }
    this.meta.deadline = Date.now();
    await this.alarm();
    return new Response(null, { status: 204 });
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const slug = /^\/api\/live\/(live-on|live-off)\//.exec(url.pathname)?.[1];
    if (slug !== 'live-on') return new Response(null, { status: 404 });
    if (url.pathname.endsWith('/expire')) return env.LIVE_ROOM.getByName(slug).fetch(request);
    // Local fixtures only. No namespace is provided on the emergency-stop path.
    if (url.searchParams.has('disabled')) return handleLive(request, { LIVE_ENABLED: env.TEST_DISABLED }, slug);
    const live = url.searchParams.has('post') ? { moderation: 'post' } : undefined;
    return handleLive(request, env, slug, live);
  },
};
