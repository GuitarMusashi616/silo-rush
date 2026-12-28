// The list of public rooms. There is no server to keep it: waiting hosts
// announce themselves on a shared topic every few seconds, and browsers forget
// a room that went quiet.
import type { Bus } from './bus';
import { cleanCode, isCode } from './seal';

const TOPIC = 'silorush/v1/lobby';
const ANNOUNCE_MS = 4000;
const FORGET_MS = 13_000;
const MAX_ROOMS = 100;

export interface RoomAd {
  code: string;
  name: string;
  distance: number;
  /** The host's game version: only equal ones can play together. */
  build: string;
}

type LobbyMessage = { k: 'ad'; ad: RoomAd } | { k: 'gone'; code: string } | { k: 'who' };

const parse = (data: string): LobbyMessage | null => {
  try {
    const m = JSON.parse(data) as LobbyMessage | null;
    return m && typeof m === 'object' ? m : null;
  } catch {
    return null;
  }
};

/** Trim something a stranger sent to a short, single-line text. */
export function shortText(s: unknown, max: number): string {
  return String(s ?? '').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, max);
}

/** Watches the public rooms. */
export class Browser {
  private seen = new Map<string, { ad: RoomAd; at: number }>();
  private offs: Array<() => void> = [];
  private timer: ReturnType<typeof setInterval>;

  constructor(bus: Bus, private onChange: () => void) {
    const ask = () => bus.status === 'open' && bus.publish(TOPIC, JSON.stringify({ k: 'who' }));
    this.offs.push(bus.subscribe(TOPIC, (d) => this.onMessage(d)), bus.onStatus(ask));
    // Asking right after subscribing can outrun the subscription: the timer asks again.
    ask();
    let n = 0;
    this.timer = setInterval(() => {
      if (++n === 1 || n % 10 === 0) ask();
      for (const [code, r] of this.seen) if (Date.now() - r.at > FORGET_MS) this.drop(code);
    }, 1000);
  }

  get rooms(): RoomAd[] {
    return [...this.seen.values()].map((r) => r.ad);
  }

  private drop(code: string): void {
    if (this.seen.delete(code)) this.onChange();
  }

  private onMessage(data: string): void {
    const m = parse(data);
    if (m?.k === 'gone') this.drop(cleanCode(String(m.code)));
    if (m?.k !== 'ad' || !m.ad) return;
    const code = cleanCode(String(m.ad.code));
    if (!isCode(code) || (!this.seen.has(code) && this.seen.size >= MAX_ROOMS)) return;
    const ad = { code, name: shortText(m.ad.name, 20) || 'Player', distance: Number(m.ad.distance) || 0, build: shortText(m.ad.build, 20) };
    const known = this.seen.get(code);
    this.seen.set(code, { ad, at: Date.now() });
    if (JSON.stringify(known?.ad) !== JSON.stringify(ad)) this.onChange();
  }

  close(): void {
    clearInterval(this.timer);
    for (const off of this.offs) off();
  }
}

/** Puts one room on the list for as long as `current` returns it. */
export class Announcer {
  private off: () => void;
  private timer: ReturnType<typeof setInterval>;
  private up: string | null = null;

  constructor(private bus: Bus, private current: () => RoomAd | null) {
    this.off = bus.subscribe(TOPIC, (d) => {
      // Spread the answers out a little when many hosts are waiting.
      if (parse(d)?.k === 'who') setTimeout(() => this.update(), Math.random() * 400);
    });
    this.timer = setInterval(() => this.update(), ANNOUNCE_MS);
  }

  update(): void {
    const ad = this.current();
    if (this.up && this.up !== ad?.code) this.bus.publish(TOPIC, JSON.stringify({ k: 'gone', code: this.up } satisfies LobbyMessage));
    this.up = ad?.code ?? null;
    if (ad) this.bus.publish(TOPIC, JSON.stringify({ k: 'ad', ad } satisfies LobbyMessage));
  }

  close(): void {
    this.current = () => null;
    this.update();
    clearInterval(this.timer);
    this.off();
  }
}
