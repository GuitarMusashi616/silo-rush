// Turns a channel that drops, repeats and reorders messages into one that
// delivers each message once and in order: sequence numbers, cumulative
// acknowledgements and resends.

export interface LinkPacket<T> {
  /** This message's number, with its body. Absent on a bare acknowledgement. */
  n?: number;
  b?: T;
  /** Everything up to here has arrived. */
  a: number;
}

const RESEND_MS = 1200;
const ACK_MS = 200;
const RESEND_MAX = 30;
/** How far ahead of the next expected message we keep things. */
const WINDOW = 2000;

export class Link<T> {
  private outSeq = 0;
  private inSeq = 0;
  private unacked: Array<{ n: number; b: T; at: number }> = [];
  private early = new Map<number, T>();
  private ackDue = 0;

  constructor(
    private transmit: (p: LinkPacket<T>, resend: boolean) => void,
    private onMessage: (body: T) => void,
    private now: () => number,
  ) {}

  send(b: T): void {
    const n = ++this.outSeq;
    this.unacked.push({ n, b, at: this.now() });
    this.ackDue = 0;
    this.transmit({ n, b, a: this.inSeq }, false);
  }

  receive(p: LinkPacket<T>): void {
    this.unacked = this.unacked.filter((u) => u.n > p.a);
    if (p.n === undefined) return;
    this.ackDue ||= this.now() + ACK_MS;
    if (p.n <= this.inSeq || p.n > this.inSeq + WINDOW) return;
    this.early.set(p.n, p.b as T);
    while (this.early.has(this.inSeq + 1)) {
      const body = this.early.get(++this.inSeq) as T;
      this.early.delete(this.inSeq);
      this.onMessage(body);
    }
  }

  /** Call often: resends what went unanswered and sends late acknowledgements. */
  tick(): void {
    const now = this.now();
    for (const u of this.unacked.slice(0, RESEND_MAX)) {
      if (now - u.at < RESEND_MS) continue;
      u.at = now;
      this.ackDue = 0;
      this.transmit({ n: u.n, b: u.b, a: this.inSeq }, true);
    }
    if (this.ackDue && now >= this.ackDue) {
      this.ackDue = 0;
      this.transmit({ a: this.inSeq }, false);
    }
  }
}
