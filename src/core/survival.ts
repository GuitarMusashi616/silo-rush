// Health, hunger, experience, armor and enchanting for the player.
import { ENCHANTS, MAX_SHELVES, type EnchantId, type Gear } from '../data/enchants';
import { ITEMS, getItem } from '../data/items';
import { SURVIVAL, xpToNext } from '../data/survival';
import type { GameEvent } from './events';
import { add, take } from './inventory';
import { chance, randInt, weightedIndex } from './rng';
import { newPlayer, type GameState, type ToolSlot } from './state';
import type { ArmorSlot, ItemDef, ItemId, ToolKind } from './types';

export const ARMOR_SLOTS: readonly ArmorSlot[] = ['head', 'chest', 'legs', 'feet'];

// ── Experience ──────────────────────────────────────────────────────────────

export function levelInfo(xp: number): { level: number; into: number; need: number } {
  let level = 0;
  let left = xp;
  while (left >= xpToNext(level)) {
    left -= xpToNext(level);
    level++;
  }
  return { level, into: left, need: xpToNext(level) };
}

/** Total points it takes to reach a level from zero. */
export function xpForLevel(level: number): number {
  let n = 0;
  for (let i = 0; i < level; i++) n += xpToNext(i);
  return n;
}

export function addXp(state: GameState, n: number, events: GameEvent[]): void {
  if (n <= 0) return;
  const before = levelInfo(state.player.xp).level;
  state.player.xp += n;
  const after = levelInfo(state.player.xp).level;
  if (after > before) events.push({ type: 'levelUp', level: after });
}

// ── Hunger ──────────────────────────────────────────────────────────────────

/** Work makes you hungry: saturation goes first, then the food bar. */
export function exhaust(state: GameState, amount: number): void {
  const p = state.player;
  p.exhaustion += amount;
  while (p.exhaustion >= SURVIVAL.exhaustionPerFood) {
    p.exhaustion -= SURVIVAL.exhaustionPerFood;
    if (p.saturation > 0) p.saturation = Math.max(0, p.saturation - 10);
    else if (p.food > 0) p.food--;
  }
}

export function eat(state: GameState, item: ItemId, events: GameEvent[]): boolean {
  const food = ITEMS.get(item)?.food;
  if (!food) return false;
  if (!take(state, item, 1)) return false;
  const p = state.player;
  p.food = Math.min(SURVIVAL.maxFood, p.food + food.hunger);
  // Saturation can't go above the food level (vanilla).
  p.saturation = Math.min(p.food * 10, p.saturation + food.saturation);
  events.push({ type: 'ate', item });
  return true;
}

/** Choose the food eaten automatically (null to stop). */
export function setFood(state: GameState, item: ItemId | null, events: GameEvent[]): void {
  if (item && !ITEMS.get(item)?.food) {
    events.push({ type: 'error', message: `${getItem(item).name} isn't food` });
    return;
  }
  state.player.eat = item;
}

/** Eat the chosen food once it won't go to waste, or straight away when low. */
function autoEat(state: GameState, events: GameEvent[]): void {
  const p = state.player;
  const item = p.eat;
  if (!item || (state.inv[item] ?? 0) <= 0) return;
  const food = ITEMS.get(item)?.food;
  if (!food) return;
  const room = SURVIVAL.maxFood - p.food;
  const hurtAndHungry = p.hp < SURVIVAL.maxHp && p.food < SURVIVAL.regenFood;
  if (room >= food.hunger || p.food <= 6 || hurtAndHungry) eat(state, item, events);
}

// ── Armor ───────────────────────────────────────────────────────────────────

function charged(slot: ToolSlot, def: ItemDef): boolean {
  if (!def.powered) return true;
  return slot.damage < Math.floor(def.powered.capacity / def.powered.perUse);
}

/** Armor points worn (each is 4% less damage, vanilla). Powered pieces count only while charged. */
export function armorPoints(state: GameState): number {
  let n = 0;
  for (const s of ARMOR_SLOTS) {
    const slot = state.armor[s];
    if (!slot) continue;
    const def = getItem(slot.item);
    if (def.armor && charged(slot, def)) n += def.armor.points;
  }
  return n;
}

export function protectionLevels(state: GameState): number {
  let n = 0;
  for (const s of ARMOR_SLOTS) n += state.armor[s]?.ench?.['protection'] ?? 0;
  return n;
}

export function wearArmor(state: GameState, item: ItemId, events: GameEvent[]): void {
  const a = ITEMS.get(item)?.armor;
  if (!a) {
    events.push({ type: 'error', message: `${getItem(item).name} isn't armor` });
    return;
  }
  if (!take(state, item, 1)) return;
  const prev = state.armor[a.slot];
  if (prev) stash(state, prev);
  state.armor[a.slot] = unstash(state, item);
}

export function takeOffArmor(state: GameState, slot: ArmorSlot): void {
  const prev = state.armor[slot];
  if (!prev) return;
  stash(state, prev);
  delete state.armor[slot];
}

/** Gear going back to storage keeps its wear and enchantments for when it is worn again. */
export function stash(state: GameState, slot: ToolSlot): void {
  add(state, slot.item, 1);
  state.wear[`equipped:${slot.item}`] = slot.damage;
  if (slot.ench && Object.keys(slot.ench).length) state.enchStash[`equipped:${slot.item}`] = slot.ench;
}

export function unstash(state: GameState, item: ItemId): ToolSlot {
  const key = `equipped:${item}`;
  const slot: ToolSlot = { item, damage: state.wear[key] ?? 0 };
  const ench = state.enchStash[key];
  if (ench) slot.ench = ench;
  delete state.wear[key];
  delete state.enchStash[key];
  return slot;
}

/** Durability of a worn or held item: its own, or its charge for powered gear. */
export function maxUses(def: ItemDef): number {
  if (def.powered) return Math.floor(def.powered.capacity / def.powered.perUse);
  return def.tool?.durability ?? def.armor?.durability ?? 1;
}

/**
 * Use up one point of durability, unless Unbreaking saves it. Powered gear drains
 * its charge instead and never breaks. Returns true when the item broke.
 */
export function wearOut(state: GameState, slot: ToolSlot, amount = 1): boolean {
  const def = getItem(slot.item);
  const unbreaking = slot.ench?.['unbreaking'] ?? 0;
  for (let i = 0; i < amount; i++) {
    if (unbreaking > 0 && !chance(state, Math.floor(1000 / (unbreaking + 1)))) continue;
    slot.damage++;
  }
  if (def.powered) {
    slot.damage = Math.min(slot.damage, maxUses(def));
    return false;
  }
  return slot.damage >= maxUses(def);
}

// ── Taking damage ───────────────────────────────────────────────────────────

/** Half-hearts after armor and Protection (vanilla: 4% per armor point, 4% per Protection level, capped). */
export function reduceDamage(state: GameState, damage: number): number {
  const armor = Math.min(20, armorPoints(state));
  const prot = Math.min(20, protectionLevels(state) * 1);
  let d = (damage * (25 - armor)) / 25;
  d = (d * (25 - prot)) / 25;
  return Math.max(0, Math.round(d));
}

export function hurt(state: GameState, damage: number, source: string, events: GameEvent[]): void {
  const p = state.player;
  if (p.dead > 0 || damage <= 0) return;
  const taken = reduceDamage(state, damage);
  // Every hit wears each armor piece (vanilla: a quarter of the damage, at least 1).
  for (const s of ARMOR_SLOTS) {
    const slot = state.armor[s];
    if (!slot) continue;
    if (wearOut(state, slot, Math.max(1, Math.floor(damage / 4)))) {
      delete state.armor[s];
      events.push({ type: 'toolBroke', item: slot.item, replacedWith: null });
    }
  }
  exhaust(state, SURVIVAL.exhaustHurt);
  if (taken <= 0) return;
  p.hp -= taken;
  events.push({ type: 'hurt', damage: taken, source });
  if (p.hp <= 0) die(state, source, events);
}

function die(state: GameState, source: string, events: GameEvent[]): void {
  const lost = levelInfo(state.player.xp).level;
  const eatChoice = state.player.eat;
  // You keep your storage (it's at the base), but lose your experience.
  state.player = { ...newPlayer(), dead: SURVIVAL.respawnTicks, eat: eatChoice, hp: 0 };
  for (const g of Object.values(state.gather)) {
    g.target = null;
    g.progress = 0;
  }
  events.push({ type: 'died', source, levels: lost });
}

// ── Every tick ──────────────────────────────────────────────────────────────

export function stepSurvival(state: GameState, events: GameEvent[]): void {
  const p = state.player;
  if (p.dead > 0) {
    p.dead--;
    if (p.dead === 0) {
      p.hp = SURVIVAL.maxHp;
      events.push({ type: 'respawned' });
    }
    return;
  }
  autoEat(state, events);
  p.timer++;
  if (p.food >= SURVIVAL.regenFood && p.hp < SURVIVAL.maxHp) {
    if (p.timer >= SURVIVAL.regenTicks) {
      p.timer = 0;
      p.hp++;
      exhaust(state, SURVIVAL.exhaustRegen);
    }
  } else if (p.food <= 0 && p.hp > SURVIVAL.starveFloor) {
    if (p.timer >= SURVIVAL.starveTicks) {
      p.timer = 0;
      p.hp--;
      events.push({ type: 'hurt', damage: 1, source: 'starving' });
    }
  } else if (p.timer > SURVIVAL.regenTicks) {
    p.timer = SURVIVAL.regenTicks;
  }
  recharge(state);
}

/** Powered gear tops up from the base's stored energy. */
function recharge(state: GameState): void {
  let budget = Math.min(SURVIVAL.rechargePerTick, state.power.stored);
  if (budget <= 0) return;
  const slots = [...Object.values(state.equipped), ...Object.values(state.armor)];
  for (const slot of slots) {
    if (!slot || slot.damage <= 0) continue;
    const pw = getItem(slot.item).powered;
    if (!pw) continue;
    const uses = Math.min(slot.damage, Math.floor(budget / pw.perUse));
    if (uses <= 0) continue;
    slot.damage -= uses;
    budget -= uses * pw.perUse;
    state.power.stored -= uses * pw.perUse;
  }
}

// ── Enchanting ──────────────────────────────────────────────────────────────

export type EnchantTarget = { kind: 'tool'; slot: ToolKind } | { kind: 'armor'; slot: ArmorSlot };

export function targetSlot(state: GameState, t: EnchantTarget): ToolSlot | undefined {
  return t.kind === 'tool' ? state.equipped[t.slot] : state.armor[t.slot];
}

function gearOf(def: ItemDef): Gear | null {
  if (def.armor) return 'armor';
  return def.tool?.kind ?? null;
}

export interface EnchantOffer {
  /** Levels it costs (and needs). */
  cost: number;
  ench: Record<string, number>;
}

/**
 * The table's three offers for an item, vanilla 1.7 style: costs come from the
 * bookshelves (up to 30 with 15), the enchantments from the cost and the item's
 * enchantability. Pure: the same seed, item and shelves give the same offers.
 */
export function enchantOffers(state: GameState, item: ItemId, shelves: number): EnchantOffer[] {
  const def = getItem(item);
  const gear = gearOf(def);
  const ability = def.enchantability ?? 0;
  if (!gear || ability <= 0) return [];
  const rng = { rng: (state.enchantSeed ^ hash(item)) >>> 0 };
  const b = Math.min(MAX_SHELVES, shelves);
  const base = randInt(rng, 1, 8) + (b >> 1) + randInt(rng, 0, b);
  const costs = [Math.max(Math.floor(base / 3), 1), Math.floor((base * 2) / 3) + 1, Math.max(base, b * 2)];
  return costs.map((cost) => ({ cost, ench: rollEnchants(rng, gear, ability, cost) }));
}

function rollEnchants(rng: { rng: number }, gear: Gear, ability: number, cost: number): Record<string, number> {
  // Vanilla: power = cost + 1 + rand(ability/4) + rand(ability/4), then ±15%.
  const q = Math.max(0, Math.floor(ability / 4));
  let power = cost + 1 + randInt(rng, 0, q) + randInt(rng, 0, q);
  power = Math.max(1, Math.round((power * randInt(rng, 850, 1150)) / 1000));
  const out: Record<string, number> = {};
  const pool = () =>
    ENCHANTS.filter((e) => e.on.includes(gear) && !out[e.id])
      .map((e) => {
        let level = 0;
        for (let i = e.max; i >= 1; i--) {
          const lo = e.base + (i - 1) * e.step;
          if (power >= lo && power <= lo + e.range) {
            level = i;
            break;
          }
        }
        return { e, level };
      })
      .filter((x) => x.level > 0);
  for (;;) {
    const options = pool();
    const i = weightedIndex(rng, options.map((x) => x.e.weight));
    if (i < 0) break;
    out[options[i]!.e.id] = options[i]!.level;
    // Each extra enchantment is less likely (vanilla: (power + 1) / 50, halving).
    power = Math.floor(power / 2);
    if (randInt(rng, 0, 49) > power) break;
  }
  return out;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function shelvesAt(state: GameState, uid: number): number {
  const m = state.machines.find((x) => x.uid === uid);
  return m?.input?.item === 'bookshelf' ? Math.min(MAX_SHELVES, m.input.n) : 0;
}

export function enchant(state: GameState, uid: number, target: EnchantTarget, option: number, events: GameEvent[]): void {
  const table = state.machines.find((m) => m.uid === uid && m.item === 'enchanting_table');
  const slot = targetSlot(state, target);
  if (!table || !slot) return;
  if (slot.ench && Object.keys(slot.ench).length) {
    events.push({ type: 'error', message: `${getItem(slot.item).name} is already enchanted` });
    return;
  }
  const offer = enchantOffers(state, slot.item, shelvesAt(state, uid))[option];
  if (!offer || !Object.keys(offer.ench).length) return;
  const level = levelInfo(state.player.xp).level;
  if (level < offer.cost) {
    events.push({ type: 'error', message: `Needs level ${offer.cost} (you are ${level})` });
    return;
  }
  // Vanilla 1.7 takes the whole cost in levels.
  state.player.xp = xpForLevel(level - offer.cost) + Math.min(levelInfo(state.player.xp).into, xpToNext(level - offer.cost) - 1);
  slot.ench = { ...offer.ench };
  state.enchantSeed = (Math.imul(state.enchantSeed ^ 0x5bd1e995, 2654435761) + state.tick) >>> 0;
  events.push({ type: 'enchanted', item: slot.item, ench: slot.ench });
}

export function enchantLevel(slot: ToolSlot | null | undefined, id: EnchantId): number {
  return slot?.ench?.[id] ?? 0;
}

