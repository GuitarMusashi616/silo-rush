// Owns the game state in the browser: runs the fixed 20 Hz tick loop, routes
// player actions through applyAction(), saves to localStorage and tells the
// UI when to redraw.
import { useEffect, useState } from 'preact/hooks';
import { BALANCE } from '../data/balance';
import type { GameEvent } from '../core/events';
import { applyAction, step, type Action } from '../core/game';
import { createState, type GameState } from '../core/state';

const SAVE_KEY = 'silo-rush-save-v1';
const TICK_MS = 1000 / BALANCE.ticksPerSecond;

export type EventListener = (events: GameEvent[]) => void;

export class GameStore {
  state: GameState;
  version = 0;
  paused = false;
  private listeners = new Set<() => void>();
  private eventListeners = new Set<EventListener>();
  private acc = 0;
  private last = 0;
  private notifyQueued = false;
  private saveTimer = 0;

  constructor() {
    this.state = this.load() ?? createState(newSeed());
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
    const events = applyAction(this.state, action);
    this.emit(events);
    return events;
  }

  /** Run ticks for the real time elapsed (timestamps, not timer counts, so throttled tabs catch up). */
  private frame(now: number): void {
    const dt = Math.min(now - this.last, 60_000);
    this.last = now;
    if (this.paused) return;
    this.acc += dt;
    const events: GameEvent[] = [];
    let n = 0;
    while (this.acc >= TICK_MS && n < BALANCE.maxCatchUpTicksPerFrame) {
      events.push(...step(this.state));
      this.acc -= TICK_MS;
      n++;
    }
    if (n === BALANCE.maxCatchUpTicksPerFrame) this.acc = Math.min(this.acc, TICK_MS * 20 * 60);
    if (n > 0) this.emit(events);
  }

  private emit(events: GameEvent[]): void {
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
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
    } catch {
      // Storage full or blocked: the game still runs, it just won't persist.
    }
  }

  private load(): GameState | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as GameState;
      return s.version === 1 ? s : null;
    } catch {
      return null;
    }
  }

  newGame(): void {
    this.state = createState(newSeed());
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
