// The hand-filled 3×3 crafting grid. It only holds a layout: items stay in
// Storage until you press Craft, so nothing can be lost by leaving it filled.
import { useEffect, useState } from 'preact/hooks';
import type { ItemId } from '../core/types';

export type Grid = ReadonlyArray<ItemId | null>;

export const EMPTY_GRID: Grid = Array(9).fill(null);
let cells: Grid = EMPTY_GRID;
const listeners = new Set<() => void>();

export function getWorkbench(): Grid {
  return cells;
}

export function setWorkbench(next: Grid): void {
  cells = next.slice(0, 9);
  for (const l of listeners) l();
}

export function setCell(i: number, item: ItemId | null): void {
  const next = cells.slice();
  next[i] = item;
  setWorkbench(next);
}

export function swapCells(a: number, b: number): void {
  if (a === b) return;
  const next = cells.slice();
  [next[a], next[b]] = [next[b] ?? null, next[a] ?? null];
  setWorkbench(next);
}

export function useWorkbench(): Grid {
  const [, setV] = useState(0);
  useEffect(() => {
    const l = () => setV((v) => v + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return cells;
}
