// Supabase Realtime "broadcast" channels, spoken directly over its WebSocket so
// the game does not have to ship the Supabase SDK. Needs a (free) project; the
// anon / publishable key is meant to be public.
import { BaseBus, Socket } from '../bus';

interface Frame {
  topic: string;
  event: string;
  payload: { event?: string; status?: string; payload?: { d?: unknown } };
  ref?: string | null;
}

export class SupabaseBus extends BaseBus {
  private socket: Socket;
  private ping: ReturnType<typeof setInterval>;
  private ref = 0;
  private joinRefs = new Map<string, string>();

  constructor(projectUrl: string, key: string) {
    super();
    const url = `${projectUrl.replace(/^http/, 'ws').replace(/\/+$/, '')}/realtime/v1/websocket?apikey=${encodeURIComponent(key)}&vsn=1.0.0`;
    this.socket = new Socket(url, {
      open: () => {
        this.socket.healthy();
        for (const t of this.topics.keys()) this.enter(t);
        this.setStatus('open');
      },
      message: (data) => {
        if (typeof data !== 'string') return;
        let f: Frame;
        try {
          f = JSON.parse(data) as Frame;
        } catch {
          return;
        }
        const d = f.payload?.payload?.d;
        if (f.event === 'broadcast' && f.payload.event === 'm' && typeof d === 'string') {
          this.deliver(f.topic.slice('realtime:'.length), d);
        } else if ((f.event === 'phx_error' || f.event === 'phx_close') && f.topic.startsWith('realtime:')) {
          // The server dropped just this channel (a rate limit, say): come back to it.
          const topic = f.topic.slice('realtime:'.length);
          setTimeout(() => this.topics.has(topic) && this.enter(topic), 2000);
        }
      },
      down: () => this.setStatus('connecting'),
    });
    this.ping = setInterval(() => this.push('phoenix', 'heartbeat', {}), 25_000);
  }

  private push(topic: string, event: string, payload: object, joinRef?: string): void {
    this.socket.send(JSON.stringify({ topic, event, payload, ref: String(++this.ref), join_ref: joinRef }));
  }

  private enter(topic: string): void {
    const joinRef = String(this.ref + 1);
    this.joinRefs.set(topic, joinRef);
    this.push(
      `realtime:${topic}`,
      'phx_join',
      { config: { broadcast: { ack: false, self: false }, presence: { key: '' }, postgres_changes: [], private: false } },
      joinRef,
    );
  }

  publish(topic: string, data: string): void {
    this.push(`realtime:${topic}`, 'broadcast', { type: 'broadcast', event: 'm', payload: { d: data } }, this.joinRefs.get(topic));
  }

  protected join(topic: string): void {
    if (this.status === 'open') this.enter(topic);
  }

  protected part(topic: string): void {
    this.push(`realtime:${topic}`, 'phx_leave', {}, this.joinRefs.get(topic));
    this.joinRefs.delete(topic);
  }

  close(): void {
    clearInterval(this.ping);
    this.socket.close();
    this.setStatus('closed');
  }
}
