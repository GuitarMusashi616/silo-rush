import { getItem } from '../data/items';
import { CRAFT_RECIPES, MACHINE_RECIPES } from '../data/recipes';
import type { GameEvent } from './events';
import { add, take, usableCount } from './inventory';
import type { GameState } from './state';
import type { CraftRecipe, ItemId, MachineRecipe, Stack } from './types';

export const RECIPE_BY_ID: ReadonlyMap<string, CraftRecipe> = new Map(CRAFT_RECIPES.map((r) => [r.id, r]));

/** Craft recipes grouped by output item. */
export const RECIPES_FOR: ReadonlyMap<ItemId, CraftRecipe[]> = groupBy(CRAFT_RECIPES, (r) => r.out.item);
/** Machine recipes grouped by output item. */
export const PROCESSES_FOR: ReadonlyMap<ItemId, MachineRecipe[]> = groupBy(MACHINE_RECIPES, (r) => r.out.item);
/** Machine recipes keyed by `${process}:${input}`. Several can share an input (iron + carbon or + redstone). */
export const PROCESS_BY_INPUT: ReadonlyMap<string, MachineRecipe[]> = groupBy(MACHINE_RECIPES, (r) => `${r.process}:${r.in.item}`);
export const MACHINE_RECIPE_BY_ID: ReadonlyMap<string, MachineRecipe> = new Map(MACHINE_RECIPES.map((r) => [r.id, r]));

function groupBy<T>(list: readonly T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    const arr = m.get(k);
    if (arr) arr.push(x);
    else m.set(k, [x]);
  }
  return m;
}

const ingredientCache = new Map<string, Stack[]>();

/** Ingredients consumed by one craft, merged by item. */
export function ingredients(recipe: CraftRecipe): Stack[] {
  const cached = ingredientCache.get(recipe.id);
  if (cached) return cached;
  const totals = new Map<ItemId, number>();
  const bump = (item: ItemId, n = 1) => totals.set(item, (totals.get(item) ?? 0) + n);
  if (recipe.shape && recipe.key) {
    for (const row of recipe.shape) {
      for (const ch of row) {
        if (ch === ' ') continue;
        const item = recipe.key[ch];
        if (!item) throw new Error(`Recipe ${recipe.id} has no key for '${ch}'`);
        bump(item);
      }
    }
  }
  for (const item of recipe.shapeless ?? []) bump(item);
  for (const s of recipe.structure ?? []) bump(s.item, s.n);
  const list = [...totals].map(([item, n]) => ({ item, n }));
  ingredientCache.set(recipe.id, list);
  return list;
}

/** Recipes wider or taller than 2×2 need a crafting table. */
export function needsTable(recipe: CraftRecipe): boolean {
  if (recipe.structure) return false;
  if (recipe.shape) return recipe.shape.length > 2 || recipe.shape.some((r) => r.length > 2);
  return (recipe.shapeless?.length ?? 0) > 4;
}

export function hasTable(state: GameState): boolean {
  return (state.inv['crafting_table'] ?? 0) > 0;
}

/** Remaining uses of a crafting tool held in inventory (hammer, flint and steel). */
export function toolUses(state: GameState, tool: ItemId): number {
  const n = state.inv[tool] ?? 0;
  if (n === 0) return 0;
  const durability = getItem(tool).tool?.durability ?? 1;
  return n * durability - (state.wear[tool] ?? 0);
}

export interface CraftCheck {
  max: number;
  /** Why it can't be crafted (first blocker), for the UI. */
  blocker: string | null;
  missing: Stack[];
}

export function checkCraft(state: GameState, recipe: CraftRecipe): CraftCheck {
  const missing: Stack[] = [];
  let max = Number.MAX_SAFE_INTEGER;
  for (const ing of ingredients(recipe)) {
    const have = usableCount(state, ing.item);
    max = Math.min(max, Math.floor(have / ing.n));
    if (have < ing.n) missing.push({ item: ing.item, n: ing.n - have });
  }
  for (const tool of recipe.tools ?? []) {
    const uses = toolUses(state, tool);
    max = Math.min(max, uses);
    if (uses === 0) missing.push({ item: tool, n: 1 });
  }
  let blocker: string | null = null;
  if (needsTable(recipe) && !hasTable(state)) {
    blocker = 'Needs a Crafting Table';
    max = 0;
  } else if (missing.length > 0) {
    blocker = `Missing ${missing.map((m) => `${m.n} ${getItem(m.item).name}`).join(', ')}`;
    if (missing.some((m) => usableCount(state, m.item) < (state.inv[m.item] ?? 0))) blocker += ' (enchanted ones are kept)';
  }
  return { max: missing.length > 0 ? 0 : max, blocker, missing };
}

/** Craft `times` times (clamped to what is possible). Emits one `crafted` event. */
export function craft(state: GameState, recipeId: string, times: number, events: GameEvent[]): void {
  const recipe = RECIPE_BY_ID.get(recipeId);
  if (!recipe) {
    events.push({ type: 'craftFailed', recipe: recipeId, reason: 'Unknown recipe' });
    return;
  }
  const check = checkCraft(state, recipe);
  const n = Math.min(Math.max(1, Math.floor(times)), check.max);
  if (n <= 0) {
    events.push({ type: 'craftFailed', recipe: recipeId, reason: check.blocker ?? 'Cannot craft' });
    return;
  }
  const consumed = ingredients(recipe).map((s) => ({ item: s.item, n: s.n * n }));
  for (const s of consumed) take(state, s.item, s.n);
  for (const tool of recipe.tools ?? []) wearTool(state, tool, n);
  const produced: Stack[] = [{ item: recipe.out.item, n: recipe.out.n * n }];
  for (const r of recipe.returns ?? []) produced.push({ item: r.item, n: r.n * n });
  for (const s of produced) add(state, s.item, s.n, events);
  state.stats.crafts += n;
  events.push({ type: 'crafted', recipe: recipeId, times: n, consumed, produced, toolsUsed: recipe.tools ?? [] });
}

function wearTool(state: GameState, tool: ItemId, uses: number): void {
  const durability = getItem(tool).tool?.durability ?? 1;
  let wear = (state.wear[tool] ?? 0) + uses;
  while (wear >= durability && take(state, tool, 1)) wear -= durability;
  if (wear > 0 && (state.inv[tool] ?? 0) > 0) state.wear[tool] = wear;
  else delete state.wear[tool];
}

// ── Manual crafting grid ────────────────────────────────────────────────────

/** A recipe laid out on the 3×3 grid (row-major, null = empty). Null for structures. */
export function gridPattern(recipe: CraftRecipe): Array<ItemId | null> | null {
  if (recipe.structure) return null;
  const cells: Array<ItemId | null> = Array(9).fill(null);
  if (recipe.shape && recipe.key) {
    recipe.shape.forEach((row, r) => [...row].forEach((ch, c) => (cells[r * 3 + c] = ch === ' ' ? null : recipe.key![ch]!)));
  } else if (recipe.shapeless) {
    recipe.shapeless.forEach((item, i) => (cells[i] = item));
  }
  return cells;
}

/** The filled part of a grid, trimmed to its bounding box, as a lookup key. */
function shapeKey(rows: Array<Array<ItemId | null>>): string | null {
  const filled = (r: number, c: number) => rows[r]?.[c] != null;
  const h = rows.length;
  const w = Math.max(0, ...rows.map((r) => r.length));
  let top = h,
    bottom = -1,
    left = w,
    right = -1;
  for (let r = 0; r < h; r++)
    for (let c = 0; c < w; c++)
      if (filled(r, c)) {
        top = Math.min(top, r);
        bottom = Math.max(bottom, r);
        left = Math.min(left, c);
        right = Math.max(right, c);
      }
  if (bottom < 0) return null;
  const out: string[] = [];
  for (let r = top; r <= bottom; r++) {
    const row: string[] = [];
    for (let c = left; c <= right; c++) row.push(rows[r]?.[c] ?? '_');
    out.push(row.join(','));
  }
  return out.join('/');
}

function shapelessKey(items: ItemId[]): string {
  return `S:${[...items].sort().join(',')}`;
}

const GRID_INDEX: Map<string, CraftRecipe> = (() => {
  const index = new Map<string, CraftRecipe>();
  const put = (k: string | null, r: CraftRecipe) => {
    if (k && !index.has(k)) index.set(k, r);
  };
  for (const r of CRAFT_RECIPES) {
    if (r.shape && r.key) {
      const rows = r.shape.map((row) => [...row].map((ch) => (ch === ' ' ? null : r.key![ch]!)));
      put(shapeKey(rows), r);
      put(shapeKey(rows.map((row) => [...row].reverse())), r); // mirrored, as in Minecraft
    } else if (r.shapeless) {
      put(shapelessKey(r.shapeless), r);
    }
  }
  return index;
})();

/** The recipe a hand-filled 3×3 grid makes, if any. Shaped recipes may sit anywhere and be mirrored. */
export function matchGrid(grid: ReadonlyArray<ItemId | null>): CraftRecipe | null {
  const rows = [0, 1, 2].map((r) => grid.slice(r * 3, r * 3 + 3).map((x) => x ?? null));
  const key = shapeKey(rows);
  if (!key) return null;
  return GRID_INDEX.get(key) ?? GRID_INDEX.get(shapelessKey(grid.filter((x): x is ItemId => !!x))) ?? null;
}
