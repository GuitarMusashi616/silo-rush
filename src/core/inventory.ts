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

/** Removes n items; returns false (and changes nothing) if there are not enough. */
export function take(state: GameState, item: ItemId, n: number): boolean {
  const have = state.inv[item] ?? 0;
  if (have < n) return false;
  if (have === n) delete state.inv[item];
  else state.inv[item] = have - n;
  return true;
}
