import { BALANCE } from '../data/balance';
import { CONTEXTS, getContext } from '../data/gathering';
import { ITEMS, getItem } from '../data/items';
import type { GameEvent } from './events';
import { add, take } from './inventory';
import { randInt, chance, weightedIndex } from './rng';
import type { GameState, ToolSlot } from './state';
import type { ContextId, GatherTarget, GatherZone, ItemId, Stack, ToolKind } from './types';

/** The equipped tool used for a tool kind. A paxel stands in for a pickaxe or axe. */
export function activeTool(state: GameState, kind: ToolKind): ToolSlot | null {
  const slot = state.equipped[kind];
  if (slot) return slot;
  if (kind === 'pickaxe' || kind === 'axe') return state.equipped.paxel ?? null;
  return null;
}

export function toolTier(state: GameState, kind: ToolKind): number {
  const slot = activeTool(state, kind);
  return slot ? (getItem(slot.item).tool?.tier ?? -1) : -1;
}

export function toolPower(state: GameState, kind: ToolKind): number {
  const slot = activeTool(state, kind);
  return slot ? (getItem(slot.item).tool?.power ?? BALANCE.handPower) : BALANCE.handPower;
}

export function isContextUnlocked(state: GameState, ctx: ContextId): boolean {
  const c = getContext(ctx);
  return !c.unlock || !!state.unlocks[c.unlock];
}

export function zoneOf(state: GameState, ctx: ContextId): GatherZone {
  const c = getContext(ctx);
  return c.zones.find((z) => z.id === state.gather[ctx].zone) ?? c.zones[0]!;
}

export function canEnterZone(state: GameState, ctx: ContextId, zone: GatherZone): boolean {
  return toolTier(state, getContext(ctx).tool) >= zone.minTier;
}

function targetTool(ctx: ContextId, target: GatherTarget): ToolKind {
  return target.tool ?? getContext(ctx).tool;
}

/** Targets that can currently be rolled in a zone. */
export function eligibleTargets(state: GameState, ctx: ContextId, zone: GatherZone): GatherTarget[] {
  return zone.targets.filter((t) => {
    if (toolTier(state, targetTool(ctx, t)) < t.minTier) return false;
    if (t.consumes && (state.inv[t.consumes.item] ?? 0) < t.consumes.n) return false;
    return true;
  });
}

export function currentTarget(state: GameState, ctx: ContextId): GatherTarget | null {
  const g = state.gather[ctx];
  if (!g.target) return null;
  return zoneOf(state, ctx).targets.find((t) => t.id === g.target) ?? null;
}

function rollTarget(state: GameState, ctx: ContextId): GatherTarget | null {
  const zone = zoneOf(state, ctx);
  const options = eligibleTargets(state, ctx, zone);
  const idx = weightedIndex(state, options.map((t) => t.weight));
  const target = idx >= 0 ? options[idx]! : null;
  state.gather[ctx].target = target?.id ?? null;
  state.gather[ctx].progress = 0;
  return target;
}

export function setZone(state: GameState, ctx: ContextId, zoneId: string, events: GameEvent[]): void {
  const zone = getContext(ctx).zones.find((z) => z.id === zoneId);
  if (!zone) return;
  if (!canEnterZone(state, ctx, zone)) {
    events.push({ type: 'blocked', ctx, reason: `${zone.name} needs a better ${getContext(ctx).tool}` });
    return;
  }
  state.gather[ctx] = { zone: zoneId, target: null, progress: 0 };
}

/** One click in a gathering context. */
export function click(state: GameState, ctx: ContextId, events: GameEvent[]): void {
  if (!isContextUnlocked(state, ctx)) {
    events.push({ type: 'blocked', ctx, reason: getContext(ctx).lockedHint ?? 'Locked' });
    return;
  }
  const zone = zoneOf(state, ctx);
  if (!canEnterZone(state, ctx, zone)) {
    // The tool that allowed this zone broke: fall back to the first zone.
    state.gather[ctx] = { zone: getContext(ctx).zones[0]!.id, target: null, progress: 0 };
  }
  let target = currentTarget(state, ctx);
  if (target) {
    // Re-check: tool may have broken or the consumed item may be gone.
    const stillOk = eligibleTargets(state, ctx, zoneOf(state, ctx)).some((t) => t.id === target!.id);
    if (!stillOk) target = null;
  }
  target ??= rollTarget(state, ctx);
  if (!target) {
    const tool = getContext(ctx).tool;
    events.push({ type: 'blocked', ctx, reason: `You need a ${tool === 'rod' ? 'fishing rod' : tool} here` });
    return;
  }
  state.stats.clicks++;
  const kind = targetTool(ctx, target);
  const g = state.gather[ctx];
  const power = toolPower(state, kind);
  // Sickness from chemical warheads halves click power.
  g.progress += state.effects.sick > 0 ? Math.max(1, power >> 1) : power;
  if (g.progress < target.hardness) {
    events.push({ type: 'hit', ctx, target: target.id, progress: g.progress, hardness: target.hardness });
    return;
  }
  // Finished: consume, roll drops, wear the tool, pick the next target.
  if (target.consumes) take(state, target.consumes.item, target.consumes.n);
  const drops: Stack[] = [];
  for (const d of target.drops) {
    if (!chance(state, d.chance)) continue;
    const n = randInt(state, d.min, d.max);
    if (n > 0) {
      add(state, d.item, n, events);
      drops.push({ item: d.item, n });
      state.stats.gathered += n;
    }
  }
  events.push({ type: 'gathered', ctx, target: target.id, drops });
  damageTool(state, kind, events);
  rollTarget(state, ctx);
}

function damageTool(state: GameState, kind: ToolKind, events: GameEvent[]): void {
  let slotKind: ToolKind = kind;
  let slot = state.equipped[kind];
  if (!slot && (kind === 'pickaxe' || kind === 'axe') && state.equipped.paxel) {
    slotKind = 'paxel';
    slot = state.equipped.paxel;
  }
  if (!slot) return;
  slot.damage++;
  const durability = getItem(slot.item).tool?.durability ?? 1;
  if (slot.damage < durability) return;
  const broken = slot.item;
  delete state.equipped[slotKind];
  // Auto-equip the best spare of the same kind, so a frantic player keeps going.
  const spare = bestToolInInventory(state, slotKind);
  if (spare) equip(state, spare, events);
  events.push({ type: 'toolBroke', item: broken, replacedWith: spare });
}

export function bestToolInInventory(state: GameState, kind: ToolKind): ItemId | null {
  let best: ItemId | null = null;
  let bestScore = -Infinity;
  for (const [id, n] of Object.entries(state.inv)) {
    if (n <= 0) continue;
    const t = ITEMS.get(id)?.tool;
    if (!t || t.kind !== kind) continue;
    const score = t.tier * 100 + t.power;
    if (score > bestScore) {
      best = id;
      bestScore = score;
    }
  }
  return best;
}

/** Equip a tool from inventory; the previous one goes back to inventory. */
export function equip(state: GameState, item: ItemId, events: GameEvent[]): void {
  const t = ITEMS.get(item)?.tool;
  if (!t || t.kind === 'hammer' || t.kind === 'igniter') {
    events.push({ type: 'error', message: `${ITEMS.get(item)?.name ?? item} can't be equipped` });
    return;
  }
  if (!take(state, item, 1)) return;
  const prev = state.equipped[t.kind];
  if (prev) {
    // A partly used tool returns to inventory as a fresh one would be unfair;
    // keep its damage by stashing it back into the slot list instead.
    add(state, prev.item, 1);
    state.wear[`equipped:${prev.item}`] = prev.damage;
  }
  const stashed = state.wear[`equipped:${item}`];
  state.equipped[t.kind] = { item, damage: stashed ?? 0 };
  delete state.wear[`equipped:${item}`];
  // A better tool may open a new zone or new targets: reroll the current target.
  for (const c of CONTEXTS) {
    const g = state.gather[c.id];
    if (g.progress === 0) g.target = null;
  }
}
