import { GOALS } from '../data/goals';
import type { GameEvent } from './events';
import type { GameState } from './state';
import type { ItemId } from './types';

const SPLIT_ITEMS = new Map(GOALS.map((g) => [g.item, g.id]));

export function add(state: GameState, item: ItemId, n: number, events?: GameEvent[]): void {
  if (n <= 0) return;
  state.inv[item] = (state.inv[item] ?? 0) + n;
  const goal = SPLIT_ITEMS.get(item);
  if (goal !== undefined && state.splits[goal] === undefined) {
    const g = GOALS.find((x) => x.id === goal)!;
    if ((state.inv[item] ?? 0) >= g.n) {
      state.splits[goal] = state.tick;
      events?.push({ type: 'split', key: goal, tick: state.tick });
    }
  }
}

/** Ticks during which throwing something away can be undone (10 s). */
export const UNDO_TRASH_TICKS = 200;

/** Throw items away for good (undoable for a few seconds). */
export function trash(state: GameState, item: ItemId, n: number, events: GameEvent[]): void {
  const amount = Math.min(Math.floor(n), state.inv[item] ?? 0);
  if (amount <= 0) return;
  take(state, item, amount);
  state.lastTrash = { item, n: amount, tick: state.tick };
  events.push({ type: 'trashed', item, n: amount });
}

export function canUndoTrash(state: GameState): boolean {
  return !!state.lastTrash && state.tick - state.lastTrash.tick <= UNDO_TRASH_TICKS;
}

export function undoTrash(state: GameState, events: GameEvent[]): void {
  if (!canUndoTrash(state)) return;
  const { item, n } = state.lastTrash!;
  state.lastTrash = null;
  add(state, item, n, events);
  events.push({ type: 'untrashed', item, n });
}

/** Removes n items; returns false (and changes nothing) if there are not enough. */
export function take(state: GameState, item: ItemId, n: number): boolean {
  const have = state.inv[item] ?? 0;
  if (have < n) return false;
  if (have === n) delete state.inv[item];
  else state.inv[item] = have - n;
  return true;
}
