// A tiny message relay for online play, as a Cloudflare Worker. Each topic is a
// Durable Object; whatever one WebSocket sends goes to the topic's other ones.
// It stores nothing and cannot read rooms (those messages are encrypted).
// Hibernation keeps idle rooms free of charge.
import { DurableObject } from 'cloudflare:workers';

const MAX_BYTES = 512 * 1024;
const MAX_SOCKETS = 500;

export class Topic extends DurableObject {
  async fetch() {
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response('Full', { status: 503 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(from, data) {
    if (typeof data !== 'string' || data.length > MAX_BYTES) return;
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === from) continue;
      try {
        ws.send(data);
      } catch {
        // Already closing.
      }
    }
  }

  webSocketClose(ws) {
    ws.close();
  }
}

export default {
  fetch(request, env) {
    const topic = new URL(request.url).pathname.slice(1);
    if (!/^silorush\/v1\/(lobby|[0-9a-f]{32})$/.test(topic)) return new Response('Silo Rush relay');
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').filter(Boolean);
    if (allowed.length && !allowed.includes(request.headers.get('Origin') ?? '')) return new Response('Origin not allowed', { status: 403 });
    return env.TOPIC.get(env.TOPIC.idFromName(topic)).fetch(request);
  },
};
