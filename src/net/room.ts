// A room: two seats, a chat and the match. The host opened it and decides who
// gets in, the settings and when to start.
import type { GameEvent } from '../core/events';
import type { Bus } from './bus';
import type { Direct, DirectSignal } from './direct';
import { Duel, type DuelMessage } from './duel';
import { Link, type LinkPacket } from './link';
import { Announcer, shortText } from './lobby';
import { createSeal, randomId, type Seal } from './seal';

export interface RoomSettings {
  public: boolean;
  distance: number;
}

/** What a page needs to get back into its room after a reload. */
export interface RoomTicket {
  code: string;
  host: boolean;
  /** Stays the same across reloads, so the seat is still ours. */
  id: string;
  name: string;
  settings: RoomSettings;
}

export interface ChatLine {
  id: number;
  from: 'me' | 'them' | 'system';
  text: string;
}

export interface Result {
  won: boolean;
  reason: 'destroyed' | 'surrender' | 'left' | 'lost';
}

type Body =
  | { k: 'chat'; text: string }
  | { k: 'ready'; on: boolean }
  | { k: 'settings'; s: RoomSettings }
  | { k: 'start'; seed: number; distance: number; e: number }
  | { k: 'surrender' }
  | { k: 'rtc'; s: DirectSignal }
  | DuelMessage;

/**
 * Everything on the wire. `f` is the player, `s` their page load: a reload
 * changes it, which tells the other side to start the conversation over.
 */
type Packet = { f: string; s: string; to?: string } & (
  | { k: 'open' }
  | { k: 'hello'; name: string; build: string }
  | { k: 'welcome'; name: string; conv: string; settings: RoomSettings; playing: boolean }
  | { k: 'refuse'; why: 'full' | 'version' }
  | { k: 'bye' }
  | { k: 'm'; p: LinkPacket<Body> }
);

interface Peer {
  id: string;
  session: string;
  name: string;
  conv: string;
  link: Link<Body>;
  lastSeen: number;
}

export type RoomPhase = 'joining' | 'lobby' | 'playing' | 'closed';

export type MakeDirect = (offer: boolean, signal: (s: DirectSignal) => void, onData: (d: string) => void, onChange: () => void) => Direct;

const HELLO_MS = 1000;
const BEAT_MS = 2000;
const QUIET_MS = 7000;
const FREE_SEAT_MS = 25_000;
/** How long a player may be gone before the other can claim the match. */
export const CLAIM_MS = 25_000;
const JOIN_MS = 15_000;
export const CHAT_MAX = 300;

const CLOSED_TEXT = {
  full: 'That room is full.',
  version: 'The host has a different version of the game. Both of you reload the page and try again.',
  nobody: 'No room answered. Check the code, or ask whether the host still has it open.',
  bye: 'The host closed the room.',
  gone: 'The connection to the host was lost.',
};

export class Room {
  phase: RoomPhase;
  closedWhy = '';
  settings: RoomSettings;
  ready = false;
  chat: ChatLine[] = [];
  duel: Duel | null = null;
  result: Result | null = null;
  /** The latest opponent's name: the result still needs it once they are gone. */
  foeName = 'Opponent';
  private peer: Peer | null = null;
  private seal: Seal | null = null;
  private readonly session = randomId();
  private retired = new Set<string>();
  private listeners = new Set<() => void>();
  private off: (() => void) | null = null;
  private announcer: Announcer | null = null;
  private direct: Direct | null = null;
  private epoch = 0;
  private lastSent = 0;
  private lastHello = 0;
  private openSince = 0;
  private lastTick = 0;
  private wasConnected = false;
  private nextLine = 1;

  constructor(
    private bus: Bus,
    readonly ticket: RoomTicket,
    private build: string,
    private makeDirect: MakeDirect | null = null,
    private now: () => number = Date.now,
  ) {
    this.settings = { ...ticket.settings };
    this.phase = ticket.host ? 'lobby' : 'joining';
  }

  get isHost(): boolean {
    return this.ticket.host;
  }
  get code(): string {
    return this.ticket.code;
  }
  get opponent(): { name: string } | null {
    return this.peer;
  }
  /** False while the opponent is not answering. */
  get connected(): boolean {
    return !!this.peer && this.now() - this.peer.lastSeen < QUIET_MS;
  }
  get goneFor(): number {
    return this.peer ? this.now() - this.peer.lastSeen : 0;
  }
  get isDirect(): boolean {
    return !!this.direct?.open;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const l of [...this.listeners]) l();
  }

  async start(): Promise<void> {
    const seal = await createSeal(this.code);
    if (this.phase === 'closed') return;
    this.seal = seal;
    this.off = this.bus.subscribe(seal.topic, (d) => void this.onData(d));
    if (this.isHost) {
      this.announcer = new Announcer(this.bus, () =>
        this.phase === 'lobby' && this.settings.public && !this.peer
          ? { code: this.code, name: this.ticket.name, distance: this.settings.distance, build: this.build }
          : null,
      );
      // After a reload: a guest may still be sitting in the room.
      this.post({ k: 'open' });
    }
    this.announcer?.update();
  }

  // ── What the player does ──────────────────────────────────────────────────

  say(text: string): void {
    const t = shortText(text, CHAT_MAX);
    if (!t || !this.peer) return;
    this.line('me', t);
    this.peer.link.send({ k: 'chat', text: t });
  }

  setReady(on: boolean): void {
    this.ready = on;
    this.peer?.link.send({ k: 'ready', on });
    this.changed();
  }

  setSettings(s: RoomSettings): void {
    if (!this.isHost || this.phase === 'playing') return;
    this.settings = s;
    this.ticket.settings = s;
    if (this.ready) this.ready = false;
    this.peer?.link.send({ k: 'settings', s });
    this.announcer?.update();
    this.changed();
  }

  get canStart(): boolean {
    return this.isHost && this.phase === 'lobby' && this.ready && this.connected;
  }

  /** Host only. The guest's `ready` is kept in our `ready`. */
  startMatch(): void {
    if (!this.canStart) return;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const { distance } = this.settings;
    this.epoch++;
    this.peer!.link.send({ k: 'start', seed, distance, e: this.epoch });
    this.begin(new Duel(0, seed, distance, this.epoch, this.sendBody));
  }

  surrender(): void {
    if (this.phase !== 'playing') return;
    this.peer?.link.send({ k: 'surrender' });
    this.finish({ won: false, reason: 'surrender' });
  }

  /** Take the win from an opponent who dropped out and did not come back. */
  claim(): void {
    if (this.phase !== 'playing' || this.goneFor < CLAIM_MS) return;
    this.finish({ won: true, reason: 'lost' });
    if (this.isHost) this.dropPeer();
    else this.close('gone');
  }

  dismissResult(): void {
    this.result = null;
    this.changed();
  }

  leave(): void {
    this.post({ k: 'bye' });
    this.close('bye');
  }

  // ── Time ──────────────────────────────────────────────────────────────────

  /** Call about 20 times a second. Returns the match events to show. */
  tick(ms: number): GameEvent[] {
    const now = this.now();
    if (this.phase === 'closed' || !this.seal) return [];
    // We were asleep (a phone in the background), not they: give them time to answer.
    if (this.peer && this.lastTick && now - this.lastTick > 3000) this.peer.lastSeen = Math.max(this.peer.lastSeen, now - QUIET_MS);
    this.lastTick = now;
    if (this.phase === 'joining' && this.bus.status === 'open') this.openSince ||= now;
    if (this.phase === 'joining' && this.openSince && now - this.openSince > JOIN_MS) {
      this.close('nobody');
      return [];
    }
    if (!this.isHost && (!this.peer || !this.connected) && now - this.lastHello > HELLO_MS) this.hello();
    if (this.peer) {
      this.peer.link.tick();
      if (now - this.lastSent > BEAT_MS) this.post({ k: 'm', p: { a: 0 } });
      if (this.connected !== this.wasConnected) {
        this.wasConnected = this.connected;
        this.changed();
      }
      if (this.phase === 'lobby' && this.goneFor > FREE_SEAT_MS) {
        if (this.isHost) this.dropPeer();
        else this.close('gone');
      }
    }
    if (!this.duel || this.phase !== 'playing') return [];
    if (this.duel.drifted && this.isHost) this.sendSnapshot();
    const events = this.duel.advance(ms);
    if (this.duel.winner !== null) this.finish({ won: this.duel.winner === this.duel.me, reason: 'destroyed' });
    return events;
  }

  // ── The wire ──────────────────────────────────────────────────────────────

  private hello(): void {
    this.lastHello = this.now();
    this.post({ k: 'hello', name: this.ticket.name, build: this.build });
  }

  private post(p: DistributiveOmit<Packet, 'f' | 's'>, relayOnly = false): Promise<void> {
    const { seal } = this;
    if (!seal) return Promise.resolve();
    this.lastSent = this.now();
    // Turn it into text now: what it refers to may change while it is encrypted.
    const text = JSON.stringify({ ...p, f: this.ticket.id, s: this.session });
    return seal.seal(text).then((data) => {
      if (relayOnly || !this.direct?.send(data)) this.bus.publish(seal.topic, data);
    });
  }

  private async onData(data: string): Promise<void> {
    const text = await this.seal?.open(data);
    if (!text || this.phase === 'closed') return;
    try {
      const p = JSON.parse(text) as Packet;
      if (p.s === this.session || this.retired.has(p.s)) return;
      if (p.to && p.to !== this.session) {
        // A guest still talking to our page from before a reload.
        if (this.isHost && p.k === 'm') void this.post({ k: 'open', to: p.s });
        return;
      }
      this.onPacket(p);
    } catch (err) {
      console.warn('Bad message in the room', err);
    }
  }

  private onPacket(p: Packet): void {
    if (p.k === 'hello') {
      if (this.isHost) this.onHello(p);
      return;
    }
    if (p.k === 'welcome') {
      if (!this.isHost) this.onWelcome(p);
      return;
    }
    if (p.k === 'refuse') {
      if (this.phase === 'joining') this.close(p.why === 'version' ? 'version' : 'full');
      return;
    }
    if (p.k === 'open') {
      if (!this.isHost) this.hello();
      return;
    }
    const peer = this.peer;
    if (peer?.session !== p.s) {
      // Someone thinks they are in here, but we reloaded or gave their seat up.
      if (this.isHost && p.k === 'm') void this.post({ k: 'open', to: p.s });
      return;
    }
    peer.lastSeen = this.now();
    if (p.k === 'm') peer.link.receive(p.p);
    else if (this.isHost) {
      this.line('system', `${peer.name} left.`);
      if (this.phase === 'playing') this.finish({ won: true, reason: 'left' });
      this.dropPeer();
    } else {
      if (this.phase === 'playing') this.finish({ won: true, reason: 'left' });
      this.close('bye');
    }
  }

  private onHello(p: Extract<Packet, { k: 'hello' }>): void {
    if (p.build !== this.build) return void this.post({ k: 'refuse', why: 'version', to: p.s });
    if (this.peer && this.peer.id !== p.f) return void this.post({ k: 'refuse', why: 'full', to: p.s });
    const fresh = this.peer?.session !== p.s;
    if (fresh) this.seat(p.f, p.s, shortText(p.name, 20) || 'Guest', randomId(4));
    else this.peer!.lastSeen = this.now();
    void this.post({
      k: 'welcome',
      to: p.s,
      name: this.ticket.name,
      conv: this.peer!.conv,
      settings: this.settings,
      playing: this.phase === 'playing',
    });
    if (fresh) this.met();
  }

  private onWelcome(p: Extract<Packet, { k: 'welcome' }>): void {
    if (this.peer && this.peer.id !== p.f && this.connected) return;
    this.settings = cleanSettings(p.settings);
    if (this.peer?.session === p.s && this.peer.conv === p.conv) {
      this.peer.lastSeen = this.now();
      return;
    }
    const sameHostPage = this.peer?.session === p.s;
    this.seat(p.f, p.s, shortText(p.name, 20) || 'Host', String(p.conv));
    if (this.phase === 'joining') this.phase = 'lobby';
    // The host stayed but no longer has our match: they claimed it while we were away.
    if (this.phase === 'playing' && sameHostPage && !p.playing) this.finish({ won: false, reason: 'lost' });
    this.met();
  }

  /** A (new) conversation with the other player. */
  private seat(id: string, session: string, name: string, conv: string): void {
    const back = this.peer?.id === id;
    if (this.peer && this.peer.session !== session) this.retired.add(this.peer.session);
    this.foeName = name;
    this.direct?.close();
    this.direct = null;
    this.peer = {
      id,
      session,
      name,
      conv,
      lastSeen: this.now(),
      link: new Link<Body>(
        (p, resend) => void this.post({ k: 'm', to: session, p }, resend),
        (b) => this.onBody(b),
        this.now,
      ),
    };
    if (!back) this.line('system', this.isHost ? `${name} joined.` : `You joined ${name}'s room.`);
  }

  /** Right after the welcome: whoever still has the match hands it to the other. */
  private met(): void {
    if (this.phase === 'playing' && this.duel) {
      this.sendSnapshot();
      this.connectDirect();
    } else if (this.phase === 'lobby') this.ready = false;
    this.announcer?.update();
    this.changed();
  }

  private dropPeer(): void {
    if (this.peer) this.retired.delete(this.peer.session);
    this.direct?.close();
    this.direct = null;
    this.peer = null;
    this.ready = false;
    this.announcer?.update();
    this.changed();
  }

  private onBody(b: Body): void {
    switch (b.k) {
      case 'chat': {
        const t = shortText(b.text, CHAT_MAX);
        if (t) this.line('them', t);
        return;
      }
      case 'ready':
        if (this.isHost) this.ready = !!b.on;
        break;
      case 'settings':
        if (this.isHost) return;
        this.settings = cleanSettings(b.s);
        this.ready = false;
        break;
      case 'start':
        if (this.isHost || !Number.isSafeInteger(b.seed)) return;
        this.settings = cleanSettings({ ...this.settings, distance: b.distance });
        this.begin(new Duel(1, b.seed, this.settings.distance, b.e, this.sendBody));
        return;
      case 'surrender':
        if (this.phase === 'playing') this.finish({ won: true, reason: 'surrender' });
        return;
      case 'rtc':
        if ('sdp' in b.s && b.s.sdp.type === 'offer') this.answerDirect();
        void this.direct?.onSignal(b.s);
        return;
      case 'snap':
        if (this.duel && this.phase === 'playing') {
          if (!this.isHost) this.duel.receive(b);
        } else if (!this.result && !(this.isHost && this.duel)) {
          // We reloaded the page and they kept the match.
          this.begin(Duel.fromSnapshot(b, this.sendBody));
          this.epoch = b.e;
        }
        return;
      case 'in':
      case 'chk':
        this.duel?.receive(b);
        return;
    }
    this.changed();
  }

  // ── The match ─────────────────────────────────────────────────────────────

  private sendBody = (b: Body): void => this.peer?.link.send(b);

  private sendSnapshot(): void {
    const snap = this.duel!.snapshot();
    this.epoch = snap.e;
    this.sendBody(snap);
  }

  private begin(duel: Duel): void {
    this.duel = duel;
    this.phase = 'playing';
    this.result = null;
    this.ready = false;
    this.line('system', 'The match is on!');
    this.announcer?.update();
    if (!this.isDirect) this.connectDirect();
    this.changed();
  }

  private finish(r: Result): void {
    this.result = r;
    this.phase = 'lobby';
    this.ready = false;
    this.changed();
  }

  /** The host calls, the guest answers. */
  private connectDirect(): void {
    if (this.isHost) this.openDirect(true);
  }

  private answerDirect(): void {
    if (!this.isHost) this.openDirect(false);
  }

  private openDirect(offer: boolean): void {
    this.direct?.close();
    this.direct = null;
    if (!this.makeDirect) return;
    try {
      this.direct = this.makeDirect(
        offer,
        (s) => this.sendBody({ k: 'rtc', s }),
        (d) => void this.onData(d),
        () => this.changed(),
      );
    } catch (err) {
      console.warn('No direct connection', err);
    }
  }

  // ── Odds and ends ─────────────────────────────────────────────────────────

  private line(from: ChatLine['from'], text: string): void {
    this.chat = [...this.chat.slice(-99), { id: this.nextLine++, from, text }];
    this.changed();
  }

  private close(why: keyof typeof CLOSED_TEXT): void {
    if (this.phase === 'closed') return;
    this.phase = 'closed';
    this.closedWhy = CLOSED_TEXT[why];
    this.announcer?.close();
    this.off?.();
    const direct = this.direct;
    // Let a last message (the goodbye) out first.
    setTimeout(() => direct?.close(), 500);
    this.changed();
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

function cleanSettings(s: RoomSettings): RoomSettings {
  const d = Math.floor(Number(s?.distance));
  return { public: !!s?.public, distance: d >= 100 && d <= 100_000 ? d : 800 };
}
