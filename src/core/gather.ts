import { BALANCE } from '../data/balance';
import { CONTEXTS, getContext } from '../data/gathering';
import { ITEMS, getItem } from '../data/items';
import type { GameEvent } from './events';
import { add, take } from './inventory';
import { randInt, chance, weightedIndex } from './rng';
import type { GameState, ToolSlot } from './state';
import { addXp, enchantLevel, exhaust, hurt, maxUses, stash, unstash, wearOut } from './survival';
import { SURVIVAL } from '../data/survival';
import type { ContextId, GatherTarget, GatherZone, ItemId, Stack, ToolKind } from './types';

const PAXEL_COVERS: readonly ToolKind[] = ['pickaxe', 'axe', 'shovel'];

/** The equipped tool used for a tool kind. A paxel stands in for a pickaxe, axe or shovel. */
export function activeTool(state: GameState, kind: ToolKind): ToolSlot | null {
  const slot = state.equipped[kind];
  if (slot) return slot;
  if (PAXEL_COVERS.includes(kind)) return state.equipped.paxel ?? null;
  return null;
}

/** Which equipped slot does the work for a kind (the paxel's, when it stands in). */
function activeKind(state: GameState, kind: ToolKind): ToolKind | null {
  if (state.equipped[kind]) return kind;
  if (PAXEL_COVERS.includes(kind) && state.equipped.paxel) return 'paxel';
  return null;
}

export function toolTier(state: GameState, kind: ToolKind): number {
  const slot = activeTool(state, kind);
  return slot ? (getItem(slot.item).tool?.tier ?? -1) : -1;
}

/** Power per click: the tool's own, plus Efficiency, Sharpness or Lure. A drained powered tool works like a hand. */
export function toolPower(state: GameState, kind: ToolKind): number {
  const slot = activeTool(state, kind);
  if (!slot) return BALANCE.handPower;
  const def = getItem(slot.item);
  if (def.powered && slot.damage >= maxUses(def)) return BALANCE.handPower;
  let power = def.tool?.power ?? BALANCE.handPower;
  const t = def.tool?.kind;
  const eff = enchantLevel(slot, 'efficiency');
  if (eff && t !== 'sword' && t !== 'rod') power += eff * eff + 1;
  const sharp = enchantLevel(slot, 'sharpness');
  if (sharp && t === 'sword') power += Math.ceil(sharp * 1.25);
  const lure = enchantLevel(slot, 'lure');
  if (lure && t === 'rod') power += lure * 2;
  return power;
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
  if (zone.needs && (state.inv[zone.needs] ?? 0) <= 0) return false;
  return toolTier(state, getContext(ctx).tool) >= zone.minTier;
}

/** Why a zone is closed, for the UI and the blocked message. */
export function zoneLock(state: GameState, ctx: ContextId, zone: GatherZone): string | null {
  if (zone.needs && (state.inv[zone.needs] ?? 0) <= 0) return zone.needsHint ?? `Needs a ${getItem(zone.needs).name}`;
  const tool = getContext(ctx).tool;
  if (toolTier(state, tool) < zone.minTier) return `${zone.name} needs a better ${tool === 'rod' ? 'fishing rod' : tool}`;
  return null;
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
  const lock = zoneLock(state, ctx, zone);
  if (lock) {
    events.push({ type: 'blocked', ctx, reason: lock });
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
  if (state.player.dead > 0) {
    events.push({ type: 'blocked', ctx, reason: `You died. Respawning in ${Math.ceil(state.player.dead / 20)} s` });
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
  const fighting = kind === 'sword';
  exhaust(state, fighting ? SURVIVAL.exhaustAttack : SURVIVAL.exhaustMine);
  // Sickness from chemical warheads, or an empty stomach, halves click power.
  const weak = state.effects.sick > 0 || state.player.food <= 0;
  g.progress += weak ? Math.max(1, power >> 1) : power;
  // Mobs fight back. An Electric Bow keeps them at range: half as many hits land.
  if (target.hostile) {
    const bow = activeTool(state, 'sword')?.item === 'electric_bow' && toolPower(state, 'sword') > BALANCE.handPower;
    if (chance(state, bow ? target.hostile.chance >> 1 : target.hostile.chance)) {
      hurt(state, target.hostile.damage, target.name, events);
      if (state.player.dead > 0) return;
    }
  }
  if (g.progress < target.hardness) {
    events.push({ type: 'hit', ctx, target: target.id, progress: g.progress, hardness: target.hardness });
    return;
  }
  // Finished: consume, roll drops, wear the tool, pick the next target.
  if (target.consumes) take(state, target.consumes.item, target.consumes.n);
  const tool = activeTool(state, kind);
  const looting = fighting ? enchantLevel(tool, 'looting') : 0;
  const fortune = target.fortune && !fighting ? enchantLevel(tool, 'fortune') : 0;
  const fire = fighting && enchantLevel(tool, 'fire_aspect') > 0;
  const drops: Stack[] = [];
  for (const d of target.drops) {
    if (!chance(state, d.chance)) continue;
    // Looting raises the most a mob can drop of each item (vanilla).
    let n = randInt(state, d.min, d.max + looting);
    // Fortune: vanilla multiplies ore drops by 1 to level + 1.
    if (fortune && n > 0) n *= Math.max(0, randInt(state, 0, fortune + 1) - 1) + 1;
    if (n > 0) {
      const item = fire ? (COOKED[d.item] ?? d.item) : d.item;
      add(state, item, n, events);
      drops.push({ item, n });
      state.stats.gathered += n;
    }
  }
  events.push({ type: 'gathered', ctx, target: target.id, drops });
  exhaust(state, SURVIVAL.exhaustFinish);
  if (target.xp) addXp(state, target.xp, events);
  damageTool(state, kind, events);
  rollTarget(state, ctx);
}

/** What Fire Aspect turns animal drops into. */
const COOKED: Record<string, string> = { raw_beef: 'steak', raw_chicken: 'cooked_chicken', fish: 'cooked_fish' };

function damageTool(state: GameState, kind: ToolKind, events: GameEvent[]): void {
  const slotKind = activeKind(state, kind);
  const slot = slotKind ? state.equipped[slotKind] : undefined;
  if (!slotKind || !slot) return;
  if (!wearOut(state, slot)) return;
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
  // A partly used tool keeps its wear and enchantments when it goes back to storage.
  if (prev) stash(state, prev);
  state.equipped[t.kind] = unstash(state, item);
  // A better tool may open a new zone or new targets: reroll the current target.
  for (const c of CONTEXTS) {
    const g = state.gather[c.id];
    if (g.progress === 0) g.target = null;
  }
}

/** Put an equipped tool back in storage (it keeps its wear and enchantments). */
export function unequip(state: GameState, kind: ToolKind): void {
  const slot = state.equipped[kind];
  if (!slot) return;
  stash(state, slot);
  delete state.equipped[kind];
  for (const c of CONTEXTS) state.gather[c.id].target = state.gather[c.id].progress ? state.gather[c.id].target : null;
}
