// An online match. Both browsers run the same deterministic simulation and only
// exchange actions. Your own actions show at once: `view` runs ahead on the
// guess that the opponent did nothing lately, while `confirmed` holds only the
// ticks for which both players' actions are known. When the opponent did act,
// the view is rebuilt from `confirmed`.
import type { GameEvent } from '../core/events';
import type { Action } from '../core/game';
import { createDuel, matchApply, matchStep, type Match } from '../core/match';
import { BALANCE } from '../data/balance';

export type DuelMessage =
  /** My actions for every tick below `to`. `lead`: how far I am ahead of what I know of you. */
  | { k: 'in'; e: number; to: number; a: Array<[number, Action[]]>; lead: number }
  /** Fingerprint of my confirmed match at a tick, to catch the two sides drifting apart. */
  | { k: 'chk'; e: number; tick: number; hash: number }
  /** The whole match, for a player who reloaded the page or drifted. */
  | { k: 'snap'; e: number; you: number; tick: number; match: Match; to: [number, number]; a: [TickActions, TickActions] };

type TickActions = Array<[number, Action[]]>;

const TICK_MS = 1000 / BALANCE.ticksPerSecond;
/** Ticks between two messages (100 ms). */
const SEND_EVERY = 2;
/** Wait for the opponent rather than guess further than this (3 s). */
export const MAX_LEAD = 60;
const MAX_ACTIONS_PER_TICK = 60;
const CHECK_EVERY = 200;

/** Shown once both sides agree on them. The rest are about your own base and show right away. */
const SHARED = new Set<GameEvent['type']>(['detected', 'abmFired', 'abmMissed', 'intercepted', 'impact', 'gameOver']);
/** Only the side they are about may know. */
const PRIVATE = new Set<GameEvent['type']>(['detected', 'abmFired', 'abmMissed']);

export class Duel {
  view: Match;
  /** The two simulations turned out to differ; the host answers with a snapshot. */
  drifted = false;
  private confirmed: Match;
  /** Ticks finished in `confirmed` and in `view`. */
  private done = 0;
  private tick = 0;
  /** The opponent's actions are known for every tick below this. */
  private known = 0;
  private mine = new Map<number, Action[]>();
  private theirs = new Map<number, Action[]>();
  private outbox: TickActions = [];
  private sent = 0;
  private acc = 0;
  private theirLead = 0;
  private checks = new Map<number, number>();
  private pending: GameEvent[] = [];

  constructor(
    readonly me: number,
    seed: number,
    distance: number,
    private epoch: number,
    private send: (m: DuelMessage) => void,
  ) {
    this.confirmed = createDuel(seed, distance);
    this.view = clone(this.confirmed);
  }

  static fromSnapshot(m: Extract<DuelMessage, { k: 'snap' }>, send: (m: DuelMessage) => void): Duel {
    const d = new Duel(m.you === 1 ? 1 : 0, 0, 0, m.e, send);
    d.adopt(m);
    return d;
  }

  /** The agreed result: a side, or null while the war goes on. */
  get winner(): number | null {
    return this.confirmed.winner;
  }

  /** Too far ahead of the opponent to go on. */
  get stalled(): boolean {
    return this.winner === null && this.tick - this.known >= MAX_LEAD;
  }

  act(action: Action): GameEvent[] {
    if (this.stalled || this.view.winner !== null || !isAction(action)) return [];
    const list = this.mine.get(this.tick) ?? [];
    if (list.length >= MAX_ACTIONS_PER_TICK) return [];
    list.push(action);
    this.mine.set(this.tick, list);
    return safeApply(this.view, this.me, action);
  }

  /** Run for `ms` of real time. Returns what to show on this player's screen. */
  advance(ms: number): GameEvent[] {
    const events = this.pending;
    this.pending = [];
    // Both clocks run at 20 Hz but not from the same moment: whoever is ahead slows a little.
    const ahead = (this.tick - this.known - this.theirLead) / 2;
    const rate = Math.abs(ahead) <= 1 ? 1 : Math.max(0.8, Math.min(1.2, 1 - ahead * 0.03));
    this.acc += Math.min(ms, 2000) * rate;
    while (this.acc >= TICK_MS) {
      if (this.stalled || this.winner !== null) {
        this.acc = 0;
        break;
      }
      this.acc -= TICK_MS;
      const list = this.mine.get(this.tick);
      if (list) this.outbox.push([this.tick, list]);
      for (const e of matchStep(this.view, this.me)) if (!SHARED.has(e.type)) events.push(e);
      this.tick++;
      if (this.tick - this.sent >= SEND_EVERY) this.flush();
      this.confirm(events);
    }
    return events;
  }

  receive(m: DuelMessage): void {
    if (m.k === 'snap') {
      if (m.you === this.me) this.adopt(m);
      return;
    }
    if (m.e !== this.epoch) return; // left over from before a restart or snapshot
    if (m.k === 'in') {
      if (!Number.isSafeInteger(m.to) || !Array.isArray(m.a)) return;
      for (const [t, list] of m.a) {
        if (!Number.isSafeInteger(t) || t < this.known || t >= m.to || !Array.isArray(list)) continue;
        this.theirs.set(t, list.slice(0, MAX_ACTIONS_PER_TICK).filter(isAction));
      }
      this.known = Math.max(this.known, m.to);
      this.theirLead = Number(m.lead) || 0;
      this.confirm(this.pending);
    } else this.compare(m.tick, m.hash);
  }

  /** Everything the opponent needs to go on from here. Starts a new epoch. */
  snapshot(): Extract<DuelMessage, { k: 'snap' }> {
    this.epoch++;
    this.outbox = [];
    this.sent = this.tick;
    this.checks.clear();
    this.drifted = false;
    const a: [TickActions, TickActions] = [[], []];
    a[this.me] = [...this.mine].filter(([t]) => t < this.tick);
    a[1 - this.me] = [...this.theirs];
    const to: [number, number] = [this.tick, this.tick];
    to[1 - this.me] = this.known;
    return clone({ k: 'snap', e: this.epoch, you: 1 - this.me, tick: this.done, match: this.confirmed, to, a });
  }

  private adopt(m: Extract<DuelMessage, { k: 'snap' }>): void {
    this.epoch = m.e;
    this.confirmed = clone(m.match);
    this.done = m.tick;
    this.tick = this.sent = m.to[this.me]!;
    this.known = m.to[1 - this.me]!;
    this.mine = new Map(m.a[this.me]);
    this.theirs = new Map(m.a[1 - this.me]);
    this.outbox = [];
    this.checks.clear();
    this.drifted = false;
    this.acc = 0;
    this.theirLead = 0;
    this.rebuild();
  }

  private flush(): void {
    this.send({ k: 'in', e: this.epoch, to: this.tick, a: this.outbox, lead: this.tick - this.known });
    this.outbox = [];
    this.sent = this.tick;
  }

  /** Run `confirmed` up to where both sides' actions are known. */
  private confirm(events: GameEvent[]): void {
    const wasOver = this.winner !== null;
    let surprise = false;
    while (this.done < Math.min(this.tick, this.known) && this.winner === null) {
      const t = this.done;
      for (const side of [0, 1]) {
        const list = (side === this.me ? this.mine : this.theirs).get(t);
        for (const a of list ?? []) safeApply(this.confirmed, side, a);
        if (list?.length && side !== this.me) surprise = true;
      }
      for (const e of matchStep(this.confirmed, this.me)) {
        if (!SHARED.has(e.type) || (PRIVATE.has(e.type) && 'side' in e && e.side !== this.me)) continue;
        events.push(e);
      }
      this.mine.delete(t);
      this.theirs.delete(t);
      this.done++;
      if (this.done % CHECK_EVERY === 0) {
        const h = hash(this.confirmed);
        this.send({ k: 'chk', e: this.epoch, tick: this.done, hash: h });
        this.compare(this.done, h);
      }
    }
    if (surprise) this.rebuild();
    // The opponent can only confirm the end once they have all my ticks up to it.
    if (!wasOver && this.winner !== null) this.flush();
  }

  private rebuild(): void {
    const v = clone(this.confirmed);
    for (let t = this.done; t <= this.tick; t++) {
      for (const a of this.mine.get(t) ?? []) safeApply(v, this.me, a);
      if (t < this.tick) matchStep(v, this.me);
    }
    this.view = v;
  }

  /** Whichever fingerprint comes second decides. */
  private compare(tick: number, h: number): void {
    const other = this.checks.get(tick);
    if (other === undefined) {
      this.checks.set(tick, h);
      if (this.checks.size > 20) this.checks.delete(this.checks.keys().next().value!);
      return;
    }
    this.checks.delete(tick);
    if (other !== h) this.drifted = true;
  }
}

const clone = <T>(m: T): T => JSON.parse(JSON.stringify(m)) as T;

/** FNV-1a over the match as JSON. */
function hash(m: Match): number {
  const s = JSON.stringify(m);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** A nonsense action must not stop the match. It fails alike on both sides. */
function safeApply(m: Match, side: number, a: Action): GameEvent[] {
  try {
    return matchApply(m, side, a);
  } catch (err) {
    console.warn('Action failed', a, err);
    return [];
  }
}

/** The opponent's browser is not to be trusted: plain, small, non-negative values only. */
export function isAction(a: unknown, depth = 0): a is Action {
  if (typeof a !== 'object' || a === null || Array.isArray(a)) return false;
  if (depth === 0 && typeof (a as Action).t !== 'string') return false;
  return Object.entries(a).every(([key, v]) => {
    if (v === null || v === undefined || typeof v === 'boolean') return true;
    if (typeof v === 'number') return Number.isSafeInteger(v) && v <= 1_000_000_000 && (v >= 0 || ((key === 'delta' || key === 'piece') && v === -1));
    if (typeof v === 'string') return v.length <= 64 && v !== '__proto__' && v !== 'constructor' && v !== 'prototype';
    return depth === 0 && isAction(v, 1);
  });
}
