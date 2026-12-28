import { BALANCE } from '../data/balance';
import { CONTEXTS, getContext } from '../data/gathering';
import { ITEMS, getItem } from '../data/items';
import type { GameEvent } from './events';
import { add, putPiece, take, takePiece } from './inventory';
import { rollDrop } from './loot';
import { randInt, chance, weightedIndex } from './rng';
import type { GameState, ToolSlot } from './state';
import { addXp, enchantLevel, exhaust, hurt, maxUses, wearOut } from './survival';
import { SURVIVAL } from '../data/survival';
import { ENCHANTS, bookId } from '../data/enchants';
import { isDay } from './machines';
import { TRADE_BY_ID } from '../data/trades';
import type { ContextId, GatherTarget, GatherZone, ItemId, Stack, ToolKind } from './types';

const PAXEL_COVERS: readonly ToolKind[] = ['pickaxe', 'axe', 'shovel'];

/** Which equipped slot does the work for a kind: its own tool or the paxel, whichever is better at it. */
function activeKind(state: GameState, kind: ToolKind, target?: GatherTarget | null): ToolKind | null {
  const own = state.equipped[kind];
  const paxel = PAXEL_COVERS.includes(kind) ? state.equipped.paxel : undefined;
  if (own && paxel) return toolScore(paxel, target) > toolScore(own, target) ? 'paxel' : kind;
  return own ? kind : paxel ? 'paxel' : null;
}

/** It has to be hard enough for the target; then Fortune wins where it helps, and power otherwise. */
function toolScore(slot: ToolSlot, target?: GatherTarget | null): number {
  const tier = getItem(slot.item).tool?.tier ?? 0;
  if (target && tier < target.minTier) return -2;
  if (drained(slot)) return -1;
  const fortune = target?.drops.some((d) => d.fortune) ? enchantLevel(slot, 'fortune') : 0;
  return fortune * 10_000 + slotPower(slot);
}

/** The equipped tool used for a tool kind (on a target). A paxel stands in for a pickaxe, axe or shovel. */
export function activeTool(state: GameState, kind: ToolKind, target?: GatherTarget | null): ToolSlot | null {
  const k = activeKind(state, kind, target);
  return k ? (state.equipped[k] ?? null) : null;
}

export function toolTier(state: GameState, kind: ToolKind): number {
  const tier = (slot?: ToolSlot) => (slot ? (getItem(slot.item).tool?.tier ?? -1) : -1);
  return Math.max(tier(state.equipped[kind]), PAXEL_COVERS.includes(kind) ? tier(state.equipped.paxel) : -1);
}

function drained(slot: ToolSlot): boolean {
  const def = getItem(slot.item);
  return !!def.powered && slot.damage >= maxUses(def);
}

/** Power per click: the tool's own, plus Efficiency, Sharpness or Lure. A drained powered tool works like a hand. */
export function toolPower(state: GameState, kind: ToolKind, target?: GatherTarget | null): number {
  const slot = activeTool(state, kind, target);
  return slot ? slotPower(slot) : BALANCE.handPower;
}

function slotPower(slot: ToolSlot): number {
  if (drained(slot)) return BALANCE.handPower;
  const def = getItem(slot.item);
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
  const z = c.zones.find((x) => x.id === state.gather[ctx].zone);
  // A discovery that has closed sends you back to the first zone.
  if (!z || (z.temporary && state.finds?.[ctx]?.zone !== z.id)) return c.zones[0]!;
  return z;
}

/** The discovery open in a context, if any. */
export function openFind(state: GameState, ctx: ContextId): { zone: GatherZone; left: number } | null {
  const f = state.finds?.[ctx];
  if (!f) return null;
  const zone = getContext(ctx).zones.find((z) => z.id === f.zone);
  return zone ? { zone, left: f.left.length } : null;
}

/** Has this biome been found (or isn't it one)? */
export function biomeKnown(state: GameState, ctx: ContextId, zone: GatherZone): boolean {
  return !zone.biome || !!state.biomes?.[`${ctx}:${zone.id}`];
}

export function canEnterZone(state: GameState, ctx: ContextId, zone: GatherZone): boolean {
  if (zone.temporary) return state.finds?.[ctx]?.zone === zone.id;
  if (!biomeKnown(state, ctx, zone)) return false;
  if (zone.needs && (state.inv[zone.needs] ?? 0) <= 0) return false;
  return toolTier(state, getContext(ctx).tool) >= zone.minTier;
}

/** Why a zone is closed, for the UI and the blocked message. */
export function zoneLock(state: GameState, ctx: ContextId, zone: GatherZone): string | null {
  if (zone.temporary) return state.finds?.[ctx]?.zone === zone.id ? null : `${zone.name}: not found yet`;
  if (!biomeKnown(state, ctx, zone)) return 'Not found yet';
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
  const day = isDay(state.tick);
  return zone.targets.filter((t) => {
    if (t.time && (t.time === 'day') !== day) return false;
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
  if (zone.temporary) {
    // A discovery runs through its targets in order.
    const f = state.finds![ctx]!;
    const target = zone.targets.find((t) => t.id === f.left[0]) ?? null;
    state.gather[ctx].target = target?.id ?? null;
    state.gather[ctx].progress = 0;
    return target;
  }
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
  if (target && !zoneOf(state, ctx).temporary) {
    // Re-check: tool may have broken, the consumed item may be gone, or the night may be over.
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
  const power = toolPower(state, kind, target);
  const fighting = kind === 'sword';
  exhaust(state, fighting ? SURVIVAL.exhaustAttack : SURVIVAL.exhaustMine);
  // Sickness from chemical warheads, or an empty stomach, halves click power.
  const weak = state.effects.sick > 0 || state.player.food <= 0;
  g.progress += weak ? Math.max(1, power >> 1) : power;
  // Mobs fight back: your first swing starts the fight, and every swing risks a hit.
  if (target.hostile) {
    const f = state.fight;
    if (target.hostile.every > 0 && !(f && f.ctx === ctx && f.target === target.id)) {
      state.fight = { ctx, target: target.id, timer: target.hostile.every, idle: 0 };
    } else if (f) f.idle = 0;
    if (chance(state, rangedChance(state, target.hostile.chance))) {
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
  const tool = activeTool(state, kind, target);
  // Looting is the sword's and works on mobs and animals; Fortune is the digging tool's and works on blocks.
  const looting = target.mob ? enchantLevel(tool, 'looting') : 0;
  const fortune = target.mob ? 0 : enchantLevel(tool, 'fortune');
  const fire = fighting && enchantLevel(tool, 'fire_aspect') > 0;
  const drops: Stack[] = [];
  const rolls = target.drops.map((d) => ({ d, n: rollDrop(state, d, fortune, looting) }));
  // Flint comes instead of the gravel (vanilla), not on top of it.
  const flint = rolls.some((x) => x.d.fortune === 'flint' && x.n > 0);
  for (const { d, n } of rolls) {
    if (n <= 0 || (flint && d.item === 'gravel')) continue;
    let item = fire ? (COOKED[d.item] ?? d.item) : d.item;
    if (item === 'enchanted_book') item = randomBook(state);
    add(state, item, n, events);
    drops.push({ item, n });
    state.stats.gathered += n;
  }
  events.push({ type: 'gathered', ctx, target: target.id, drops });
  if (state.fight?.ctx === ctx) state.fight = null;
  exhaust(state, SURVIVAL.exhaustFinish);
  if (target.xp) addXp(state, target.xp, events);
  damageTool(state, activeKind(state, kind, target), events);
  advanceFind(state, ctx, zone, events);
  if (!zone.temporary) exploreBiomes(state, ctx, events);
  rollTarget(state, ctx);
}

/** Odds of finding a new biome: better with a Compass in storage, better still with a Map. */
export function biomeChance(state: GameState): number {
  const has = (id: string) => (state.inv[id] ?? 0) > 0;
  return BALANCE.biomeChance * (has('map') ? 4 : has('compass') ? 2 : 1);
}

/** Every finished target might turn up a biome of the same tab that you haven't found yet. */
function exploreBiomes(state: GameState, ctx: ContextId, events: GameEvent[]): void {
  const hidden = getContext(ctx).zones.filter((z) => z.biome && !state.biomes?.[`${ctx}:${z.id}`]);
  if (hidden.length === 0 || !chance(state, biomeChance(state))) return;
  const z = hidden[randInt(state, 0, hidden.length - 1)]!;
  (state.biomes ??= {})[`${ctx}:${z.id}`] = true;
  events.push({ type: 'biomeFound', ctx, zone: z.id });
}

/** Trade with a villager (you must be in a Village), as many times as you can up to `times`. */
export function trade(state: GameState, id: string, times: number, events: GameEvent[]): void {
  const t = TRADE_BY_ID.get(id);
  if (!t || state.gather.woodcutting.zone !== 'village' || !canEnterZone(state, 'woodcutting', zoneOf(state, 'woodcutting'))) return;
  let done = 0;
  while (done < times && t.give.every((g) => (state.inv[g.item] ?? 0) >= g.n)) {
    for (const g of t.give) take(state, g.item, g.n);
    const item = t.get.item === 'enchanted_book' ? randomBook(state) : t.get.item;
    add(state, item, t.get.n, events);
    done++;
  }
  if (done > 0) events.push({ type: 'traded', id, times: done });
  else events.push({ type: 'error', message: "You don't have enough to trade" });
}

/** After a target is done: move a discovery along, or maybe stumble on one. */
function advanceFind(state: GameState, ctx: ContextId, zone: GatherZone, events: GameEvent[]): void {
  state.finds ??= {};
  const f = state.finds[ctx];
  if (zone.temporary && f && f.zone === zone.id) {
    f.left.shift();
    // Skip anything the tools can't break (an ore too hard for the pickaxe).
    while (f.left.length) {
      const next = zone.targets.find((t) => t.id === f.left[0]);
      if (next && toolTier(state, targetTool(ctx, next)) >= next.minTier) break;
      f.left.shift();
    }
    if (f.left.length === 0) {
      delete state.finds[ctx];
      state.gather[ctx] = { zone: f.from, target: null, progress: 0 };
      events.push({ type: 'findCleared', ctx, zone: zone.id });
    }
    return;
  }
  if (f || !zone.discover) return;
  for (const [id, perMille] of zone.discover) {
    if (!chance(state, perMille)) continue;
    const found = getContext(ctx).zones.find((z) => z.id === id);
    if (!found?.temporary) continue;
    state.finds[ctx] = { zone: id, from: zone.id, left: [...found.temporary] };
    events.push({ type: 'discovered', ctx, zone: id });
    return;
  }
}

/** An Electric Bow keeps mobs at range: half as many of their hits land. */
function rangedChance(state: GameState, perMille: number): number {
  const bow = activeTool(state, 'sword')?.item === 'electric_bow' && toolPower(state, 'sword') > BALANCE.handPower;
  return bow ? perMille >> 1 : perMille;
}

/** Every tick: the mob you're fighting hits you on its own timer, until it dies or you walk away. */
export function stepFight(state: GameState, events: GameEvent[]): void {
  const f = state.fight;
  if (!f) return;
  const g = state.gather[f.ctx];
  const target = currentTarget(state, f.ctx);
  if (state.player.dead > 0 || !target?.hostile || g.target !== f.target || ++f.idle > 200) {
    state.fight = null;
    return;
  }
  if (--f.timer > 0) return;
  f.timer = target.hostile.every;
  if (target.hostile.explode) {
    // It goes off: you take the blast and it's gone, drops and all.
    state.fight = null;
    g.target = null;
    g.progress = 0;
    events.push({ type: 'exploded', ctx: f.ctx, target: target.id });
    hurt(state, target.hostile.damage, target.name, events);
    if (zoneOf(state, f.ctx).temporary) advanceFind(state, f.ctx, zoneOf(state, f.ctx), events);
    return;
  }
  if (chance(state, rangedChance(state, 1000))) hurt(state, target.hostile.damage, target.name, events);
}

/** A random enchanted book from loot: any enchantment, weighted like the table, at any level. */
function randomBook(state: GameState): ItemId {
  const e = ENCHANTS[weightedIndex(state, ENCHANTS.map((x) => x.weight))]!;
  return bookId(e.id, randInt(state, 1, e.max));
}

/** What Fire Aspect turns animal drops into. */
const COOKED: Record<string, string> = { raw_beef: 'steak', raw_chicken: 'cooked_chicken', raw_porkchop: 'cooked_porkchop', fish: 'cooked_fish' };

function damageTool(state: GameState, slotKind: ToolKind | null, events: GameEvent[]): void {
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

/** Equip a tool from storage (a certain piece of it, if given); the previous one goes back there as it is. */
export function equip(state: GameState, item: ItemId, events: GameEvent[], piece?: number): void {
  const t = ITEMS.get(item)?.tool;
  if (!t || t.kind === 'hammer' || t.kind === 'igniter') {
    events.push({ type: 'error', message: `${ITEMS.get(item)?.name ?? item} can't be equipped` });
    return;
  }
  // Take the new one out before the old one goes in, or two of the same tool would get mixed up.
  const next = takePiece(state, item, piece);
  if (!next) return;
  const prev = state.equipped[t.kind];
  if (prev) putPiece(state, prev);
  state.equipped[t.kind] = next;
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
  putPiece(state, slot);
  delete state.equipped[kind];
  for (const c of CONTEXTS) state.gather[c.id].target = state.gather[c.id].progress ? state.gather[c.id].target : null;
}
