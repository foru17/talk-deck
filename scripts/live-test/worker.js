import { handleLive } from '../../src/live-room.js';
export { LiveRoom } from '../../src/live-room.js';

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const slug = /^\/api\/live\/(live-on|live-off)\//.exec(url.pathname)?.[1];
    if (slug !== 'live-on') return new Response(null, { status: 404 });
    // Local fixtures only. No namespace is provided on the emergency-stop path.
    if (url.searchParams.has('disabled')) return handleLive(request, { LIVE_ENABLED: env.TEST_DISABLED }, slug);
    const live = url.searchParams.has('post') ? { moderation: 'post' } : undefined;
    return handleLive(request, env, slug, live);
  },
};
