// Builds the "what do I still need" tree for a goal, and finds the bottleneck.
// Used by the Goals panel now and by the AI planner later.
import { CONTEXTS } from '../data/gathering';
import { getItem } from '../data/items';
import { MACHINES } from '../data/machines';
import { PROCESSES_FOR, RECIPES_FOR, ingredients } from './crafting';
import type { GameState } from './state';
import type { ContextId, CraftRecipe, ItemId, MachineRecipe } from './types';

export interface GatherSource {
  ctx: ContextId;
  zone: string;
  zoneName: string;
  target: string;
  targetName: string;
  minTier: number;
}

export type Via =
  | { kind: 'craft'; recipe: CraftRecipe }
  | { kind: 'process'; recipe: MachineRecipe; machines: ItemId[] }
  | { kind: 'gather'; sources: GatherSource[] }
  | { kind: 'none' };

export interface ReqNode {
  item: ItemId;
  need: number;
  have: number;
  /** need - have, never negative. */
  missing: number;
  via: Via;
  children: ReqNode[];
}

const gatherSources = new Map<ItemId, GatherSource[]>();
for (const c of CONTEXTS) {
  for (const z of c.zones) {
    for (const t of z.targets) {
      for (const d of t.drops) {
        const list = gatherSources.get(d.item) ?? [];
        if (!list.some((s) => s.ctx === c.id && s.zone === z.id && s.target === t.id)) {
          list.push({ ctx: c.id, zone: z.id, zoneName: z.name, target: t.id, targetName: t.name, minTier: Math.max(t.minTier, z.minTier) });
        }
        gatherSources.set(d.item, list);
      }
    }
  }
}

export function sourcesFor(item: ItemId): GatherSource[] {
  return gatherSources.get(item) ?? [];
}

export function machinesFor(process: MachineRecipe['process']): ItemId[] {
  return [...MACHINES.values()].filter((m) => m.process === process).map((m) => m.item);
}

/** Preferred way to obtain an item: gathering beats processing beats crafting for raw drops. */
export function bestVia(item: ItemId): Via {
  const crafts = RECIPES_FOR.get(item) ?? [];
  const procs = PROCESSES_FOR.get(item) ?? [];
  const sources = sourcesFor(item);
  const cat = getItem(item).category;
  const rawish = cat === 'raw' || cat === 'ore' || cat === 'gem' || cat === 'food';
  if (sources.length > 0 && (rawish || (crafts.length === 0 && procs.length === 0))) {
    return { kind: 'gather', sources };
  }
  // Ingots and dusts come from machines; prefer the simplest input (ore over dust).
  if (procs.length > 0 && (crafts.length === 0 || cat === 'ingot' || cat === 'dust')) {
    const recipe = [...procs].sort((a, b) => procScore(a) - procScore(b))[0]!;
    return { kind: 'process', recipe, machines: machinesFor(recipe.process) };
  }
  if (crafts.length > 0) return { kind: 'craft', recipe: crafts[0]! };
  if (sources.length > 0) return { kind: 'gather', sources };
  return { kind: 'none' };
}

function procScore(r: MachineRecipe): number {
  const order = { smelting: 0, infusing: 1, enriching: 2, crushing: 3 } as const;
  const fromOre = getItem(r.in.item).category === 'ore' ? 0 : 10;
  return order[r.process] + fromOre;
}

/**
 * Requirement tree. `pool` tracks inventory as it gets "reserved" by earlier
 * branches, so two branches don't both count the same 3 iron ingots.
 */
export function requirementTree(state: GameState, item: ItemId, need: number, depth = 0, path: ItemId[] = [], pool?: Map<ItemId, number>, via = bestVia(item)): ReqNode {
  const avail = pool ?? new Map(Object.entries(state.inv));
  const have = Math.min(need, avail.get(item) ?? 0);
  avail.set(item, (avail.get(item) ?? 0) - have);
  const missing = need - have;
  const node: ReqNode = { item, need, have, missing, via, children: [] };
  if (missing <= 0 || depth > 12 || path.includes(item)) return node;
  const nextPath = [...path, item];
  if (via.kind === 'craft') {
    const batches = Math.ceil(missing / via.recipe.out.n);
    for (const ing of ingredients(via.recipe)) {
      node.children.push(requirementTree(state, ing.item, ing.n * batches, depth + 1, nextPath, avail));
    }
    for (const tool of via.recipe.tools ?? []) {
      node.children.push(requirementTree(state, tool, 1, depth + 1, nextPath, avail));
    }
  } else if (via.kind === 'process') {
    const batches = Math.ceil(missing / via.recipe.out.n);
    node.children.push(requirementTree(state, via.recipe.in.item, via.recipe.in.n * batches, depth + 1, nextPath, avail));
  }
  return node;
}

/** Book quantities count new batches. Existing output cannot satisfy the request. */
export function recipeTree(state: GameState, via: Extract<Via, { kind: 'craft' | 'process' }>, batches: number): ReqNode {
  const { item, n } = via.recipe.out;
  const pool = new Map(Object.entries(state.inv));
  pool.delete(item);
  return requirementTree(state, item, batches * n, 0, [], pool, via);
}

/** Deepest unmet leaf on the first unmet branch: what to work on right now. */
export function nextStep(node: ReqNode): ReqNode | null {
  if (node.missing <= 0) return null;
  for (const c of node.children) {
    const s = nextStep(c);
    if (s) return s;
  }
  return node;
}

/** 0..1 completion estimate for a goal, weighted by leaf requirements. */
export function completion(node: ReqNode): number {
  if (node.children.length === 0) return node.need === 0 ? 1 : (node.need - node.missing) / node.need;
  if (node.missing <= 0) return 1;
  const own = node.have / node.need;
  const kids = node.children.reduce((sum, c) => sum + completion(c), 0) / node.children.length;
  // Having every ingredient still leaves the craft/process step itself, so cap below 100%.
  return own + (1 - own) * kids * 0.9;
}
