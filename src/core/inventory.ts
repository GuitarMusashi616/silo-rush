import { GOALS } from '../data/goals';
import type { GameEvent } from './events';
import type { GameState, ToolSlot } from './state';
import type { ItemId } from './types';

const SPLIT_ITEMS = new Map(GOALS.map((g) => [g.item, g.id]));

export function add(state: GameState, item: ItemId, n: number, events?: GameEvent[]): void {
  if (n <= 0) return;
  state.inv[item] = (state.inv[item] ?? 0) + n;
  reachGoal(state, item, state.inv[item]!, events);
}

/** Record a goal's time once you've had enough of its item. */
export function reachGoal(state: GameState, item: ItemId, n: number, events?: GameEvent[]): void {
  const goal = SPLIT_ITEMS.get(item);
  if (goal === undefined || state.splits[goal] !== undefined || n < GOALS.find((x) => x.id === goal)!.n) return;
  state.splits[goal] = state.tick;
  events?.push({ type: 'split', key: goal, tick: state.tick });
}

// ── Used and enchanted gear ─────────────────────────────────────────────────
// `inv` counts every piece of an item. The ones that are worn or enchanted are
// also listed one by one in `gear`; the rest of the count is brand new.

/** Stands for a brand-new piece where a piece's place in the list is expected. */
export const FRESH = -1;

export function pieces(state: GameState, item: ItemId): readonly ToolSlot[] {
  return state.gear[item] ?? [];
}

export function freshCount(state: GameState, item: ItemId): number {
  return (state.inv[item] ?? 0) - pieces(state, item).length;
}

/** How many can be used up in a recipe: enchanted pieces are never crafted away. */
export function usableCount(state: GameState, item: ItemId): number {
  return (state.inv[item] ?? 0) - pieces(state, item).filter((p) => Object.keys(p.ench ?? {}).length > 0).length;
}

/** The more enchanted the better, then the less worn. */
function worth(p: ToolSlot): number {
  return Object.values(p.ench ?? {}).reduce((a, b) => a + b, 0) * 1_000_000 - p.damage;
}

/** Look at a stored piece (a new one for FRESH), or null if there is none. */
export function peekPiece(state: GameState, item: ItemId, piece: number): ToolSlot | null {
  if (piece === FRESH) return freshCount(state, item) > 0 ? { item, damage: 0 } : null;
  return pieces(state, item)[piece] ?? null;
}

/** Take one piece out of storage. Without `piece`: the best enchanted one, else a new one, else the least worn. */
export function takePiece(state: GameState, item: ItemId, piece?: number): ToolSlot | null {
  const list = state.gear[item] ?? [];
  if (piece === undefined) {
    let best = FRESH;
    list.forEach((p, i) => {
      if (best === FRESH || worth(p) > worth(list[best]!)) best = i;
    });
    piece = best !== FRESH && worth(list[best]!) <= 0 && freshCount(state, item) > 0 ? FRESH : best;
  }
  const slot = peekPiece(state, item, piece);
  if (!slot) return null;
  if (piece !== FRESH) {
    list.splice(piece, 1);
    if (list.length === 0) delete state.gear[item];
  }
  take(state, item, 1);
  return slot;
}

/** Put a piece into storage with its wear and enchantments. */
export function putPiece(state: GameState, slot: ToolSlot): void {
  add(state, slot.item, 1);
  if (slot.damage > 0 || slot.work || Object.keys(slot.ench ?? {}).length) (state.gear[slot.item] ??= []).push(slot);
}

/** Ticks during which throwing something away can be undone (10 s). */
export const UNDO_TRASH_TICKS = 200;

/** Throw items away for good (undoable for a few seconds). `piece` picks one stored piece of gear. */
export function trash(state: GameState, item: ItemId, n: number, events: GameEvent[], piece?: number): void {
  let amount = Math.min(Math.floor(n), state.inv[item] ?? 0);
  let gear: ToolSlot[];
  if (piece !== undefined && piece !== FRESH) {
    const slot = takePiece(state, item, piece);
    if (!slot) return;
    amount = 1;
    gear = [slot];
  } else {
    if (piece === FRESH) amount = Math.min(amount, freshCount(state, item));
    if (amount <= 0) return;
    gear = takeOut(state, item, amount)!;
  }
  state.lastTrash = { item, n: amount, tick: state.tick, ...(gear.length ? { gear } : {}) };
  events.push({ type: 'trashed', item, n: amount });
}

export function canUndoTrash(state: GameState): boolean {
  return !!state.lastTrash && state.tick - state.lastTrash.tick <= UNDO_TRASH_TICKS;
}

export function undoTrash(state: GameState, events: GameEvent[]): void {
  if (!canUndoTrash(state)) return;
  const { item, n, gear } = state.lastTrash!;
  state.lastTrash = null;
  add(state, item, n, events);
  if (gear) (state.gear[item] ??= []).push(...gear);
  events.push({ type: 'untrashed', item, n });
}

/** Removes n items; returns false (and changes nothing) if there are not enough. */
export function take(state: GameState, item: ItemId, n: number): boolean {
  return takeOut(state, item, n) !== null;
}

/** Like take(), but returns the used or enchanted pieces that went too: new ones go first, then the least valuable. */
function takeOut(state: GameState, item: ItemId, n: number): ToolSlot[] | null {
  const have = state.inv[item] ?? 0;
  if (have < n) return null;
  if (have === n) delete state.inv[item];
  else state.inv[item] = have - n;
  const gone: ToolSlot[] = [];
  const list = state.gear[item];
  if (!list) return gone;
  while (list.length > have - n) {
    let worst = 0;
    list.forEach((p, i) => {
      if (worth(p) < worth(list[worst]!)) worst = i;
    });
    gone.push(...list.splice(worst, 1));
  }
  if (list.length === 0) delete state.gear[item];
  return gone;
}
