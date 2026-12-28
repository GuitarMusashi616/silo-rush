// Owns the game state in the browser: runs the fixed 20 Hz tick loop, routes
// player actions through applyAction(), saves to localStorage and tells the
// UI when to redraw. During an online match the room runs the simulation
// instead, and the solo match waits where it was.
import { useEffect, useState } from 'preact/hooks';
import { BALANCE } from '../data/balance';
import type { GameEvent } from '../core/events';
import type { Action } from '../core/game';
import { createMatch, matchApply, matchStep, type Match, type MatchOptions } from '../core/match';
import { getRival } from '../core/rival';
import type { Room } from '../net/room';
import { REMOVED, upgradeState, type GameState } from '../core/state';

const SAVE_KEY = 'silo-rush-save-v2';
const OPTS_KEY = 'silo-rush-options';
export const DEFAULT_OPTIONS: MatchOptions = { distance: 800, difficulty: 'soldier' };
const TICK_MS = 1000 / BALANCE.ticksPerSecond;

export type EventListener = (events: GameEvent[]) => void;

export class GameStore {
  /** The match against the training rival (the one that is saved). */
  private solo: Match;
  /** The online room we are in, if any. */
  room: Room | null = null;
  version = 0;
  paused = false;
  private listeners = new Set<() => void>();
  private eventListeners = new Set<EventListener>();
  private acc = 0;
  private last = 0;
  private notifyQueued = false;
  private saveTimer = 0;

  constructor() {
    this.solo = this.load() ?? createMatch(newSeed(), this.options());
  }

  /** An online match is on screen (its result stays up until dismissed). */
  get online(): boolean {
    return !!this.room?.duel && (this.room.phase === 'playing' || this.room.result !== null);
  }

  get match(): Match {
    return this.online ? this.room!.duel!.view : this.solo;
  }

  /** Which of the match's two players is the local one. */
  get me(): number {
    return this.online ? this.room!.duel!.me : 0;
  }

  get rivalName(): string | null {
    if (this.online) return this.room!.foeName;
    return this.solo.rival ? getRival(this.solo.rival.difficulty).name : null;
  }

  /** The local player's base. */
  get state(): GameState {
    return this.match.players[this.me]!;
  }

  options(): MatchOptions {
    try {
      return { ...DEFAULT_OPTIONS, ...(JSON.parse(localStorage.getItem(OPTS_KEY) ?? '{}') as Partial<MatchOptions>) };
    } catch {
      return DEFAULT_OPTIONS;
    }
  }

  start(): void {
    this.last = performance.now();
    const frame = (now: number) => {
      this.frame(now);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    this.saveTimer = window.setInterval(() => this.save(), 5000);
    window.addEventListener('beforeunload', () => this.save());
  }

  dispatch(action: Action): GameEvent[] {
    if (this.online) {
      const events = this.room!.phase === 'playing' ? this.room!.duel!.act(action) : [];
      this.emit(events);
      return events;
    }
    if (this.paused || this.room) return [];
    const events = matchApply(this.solo, 0, action);
    this.emit(events);
    return events;
  }

  /** Run ticks for the real time elapsed (timestamps, not timer counts, so throttled tabs catch up). */
  private frame(now: number): void {
    const dt = Math.min(now - this.last, 60_000);
    this.last = now;
    if (this.paused || this.room) return;
    this.acc += dt;
    const events: GameEvent[] = [];
    let n = 0;
    while (this.acc >= TICK_MS && n < BALANCE.maxCatchUpTicksPerFrame) {
      events.push(...matchStep(this.solo));
      this.acc -= TICK_MS;
      n++;
    }
    if (n === BALANCE.maxCatchUpTicksPerFrame) this.acc = Math.min(this.acc, TICK_MS * 20 * 60);
    if (n > 0) this.emit(events);
  }

  /** Show what happened: animations, sounds and a redraw. */
  emit(events: GameEvent[]): void {
    // Nobody watches a background tab (online matches keep running there): only sound the alarm.
    if (document.hidden) events = events.filter((e) => e.type === 'detected' || e.type === 'impact' || e.type === 'gameOver');
    // Event listeners run synchronously, before the DOM re-renders, so
    // animations can measure where items were.
    if (events.length) for (const l of this.eventListeners) l(events);
    this.version++;
    if (!this.notifyQueued) {
      this.notifyQueued = true;
      requestAnimationFrame(() => {
        this.notifyQueued = false;
        for (const l of this.listeners) l();
      });
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onEvents(fn: EventListener): () => void {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  save(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.solo));
    } catch {
      // Storage full or blocked: the game still runs, it just won't persist.
    }
  }

  private load(): Match | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as Match;
      if (s.version !== 2 || !Array.isArray(s.players)) return null;
      // The stone pickaxe goal became the wooden pickaxe goal: anyone past it is past this too.
      for (const p of s.players) {
        upgradeState(p);
        if (p.splits.iron_pick !== undefined) p.splits.stone_pick ??= p.splits.iron_pick;
        const old = p.splits['stone_pick'];
        if (old !== undefined && p.splits['wood_pick'] === undefined) p.splits['wood_pick'] = old;
      }
      // The rival doesn't rebuild machines that no longer exist.
      if (s.rival) for (const item of Object.keys(REMOVED)) delete s.rival.want[item];
      return s;
    } catch {
      return null;
    }
  }

  newGame(opts: MatchOptions = this.options()): void {
    try {
      localStorage.setItem(OPTS_KEY, JSON.stringify(opts));
    } catch {
      // ignore
    }
    this.solo = createMatch(newSeed(), opts);
    this.acc = 0;
    this.save();
    this.emit([]);
  }

  stop(): void {
    window.clearInterval(this.saveTimer);
  }
}

function newSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

/** Re-render a component whenever the store changes (at most once per frame). */
export function useStore(store: GameStore): GameState {
  const [, setV] = useState(0);
  useEffect(() => store.subscribe(() => setV(store.version)), [store]);
  return store.state;
}
