// Our own relay (server/relay.js, a Cloudflare Worker that fits the free plan):
// one WebSocket per topic, and every text frame goes to the topic's other sockets.
import { BaseBus, Socket } from '../bus';

export class RelayBus extends BaseBus {
  private sockets = new Map<string, { socket: Socket; open: boolean }>();

  constructor(private url: string) {
    super();
    // Nothing to connect to until there is a topic.
    this.status = 'open';
  }

  private update(): void {
    const all = [...this.sockets.values()];
    this.setStatus(all.every((s) => s.open) ? 'open' : 'connecting');
  }

  publish(topic: string, data: string): void {
    this.sockets.get(topic)?.socket.send(data);
  }

  protected join(topic: string): void {
    const entry = {
      open: false,
      socket: new Socket(`${this.url.replace(/^http/, 'ws').replace(/\/+$/, '')}/${topic}`, {
        open: () => {
          entry.open = true;
          entry.socket.healthy();
          this.update();
        },
        message: (d) => typeof d === 'string' && this.deliver(topic, d),
        down: () => {
          entry.open = false;
          this.update();
        },
      }),
    };
    this.sockets.set(topic, entry);
    this.update();
  }

  protected part(topic: string): void {
    this.sockets.get(topic)?.socket.close();
    this.sockets.delete(topic);
    if (this.status !== 'closed') this.update();
  }

  close(): void {
    for (const s of this.sockets.values()) s.socket.close();
    this.sockets.clear();
    this.setStatus('closed');
  }
}
