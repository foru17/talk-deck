import { DurableObject } from 'cloudflare:workers';

export class LiveRoom extends DurableObject {
  fetch() { return new Response(null, { status: 501 }); }
}

export function handleLive() { return new Response(null, { status: 501 }); }
