// Live now-playing: one Durable Object holds every open media page's WebSocket (hibernating, so
// idle connections cost nothing). When the Cider plugin publishes, the Worker hands the fresh
// listening payload to this object, which sends it down every connection at once. Pages keep
// polling as a fallback, so a dropped connection only means the old, slower behaviour.
import {DurableObject} from 'cloudflare:workers';

export class NowPlaying extends DurableObject {
  async fetch(request) {
    if (request.headers.get('Upgrade') === 'websocket') {
      if (this.ctx.getWebSockets().length >= 500) return new Response('Busy', {status: 503});
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      return new Response(null, {status: 101, webSocket: client});
    }
    if (request.method === 'POST' && new URL(request.url).pathname === '/broadcast') {
      const body = await request.text();
      for (const ws of this.ctx.getWebSockets()) { try { ws.send(body); } catch {} }
      return new Response(null, {status: 204});
    }
    return new Response('Not found', {status: 404});
  }
  // Pages only listen. Anything they send is ignored, apart from a keep-alive.
  webSocketMessage(ws, message) { if (message === 'ping') try { ws.send('pong'); } catch {} }
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch {} }
  webSocketError() {}
}

const room = env => env.NOW.get(env.NOW.idFromName('now'));

// The page's side: GET /api/listening/live with Upgrade: websocket, from an allowed origin.
export function openLive(request, env) {
  if (!env.NOW) return new Response('Not configured', {status: 503});
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', {status: 426});
  return room(env).fetch(request);
}

// After a publish: send everyone the same payload /api/listening would return.
export async function broadcast(env, payload) {
  if (!env.NOW) return;
  await room(env).fetch('https://now/broadcast', {method: 'POST', body: JSON.stringify(payload)});
}
