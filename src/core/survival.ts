// Health, hunger, experience, armor and enchanting for the player.
import { ENCHANTS, MAX_SHELVES, bookId, parseBook, type EnchantId, type Gear } from '../data/enchants';
import { ITEMS, REPAIR_MATERIAL, getItem } from '../data/items';
import { SURVIVAL, xpToNext } from '../data/survival';
import type { GameEvent } from './events';
import { add, peekPiece, putPiece, take, takePiece } from './inventory';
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
  // Rotten flesh and raw chicken may give you Hunger; spider eyes poison you (vanilla).
  if (food.effect && chance(state, food.effect.chance)) p[food.effect.kind] = Math.max(p[food.effect.kind] ?? 0, food.effect.ticks);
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

export function wearArmor(state: GameState, item: ItemId, events: GameEvent[], piece?: number): void {
  const a = ITEMS.get(item)?.armor;
  if (!a) {
    events.push({ type: 'error', message: `${getItem(item).name} isn't armor` });
    return;
  }
  const next = takePiece(state, item, piece);
  if (!next) return;
  takeOffArmor(state, a.slot);
  state.armor[a.slot] = next;
}

export function takeOffArmor(state: GameState, slot: ArmorSlot): void {
  const prev = state.armor[slot];
  if (!prev) return;
  putPiece(state, prev);
  delete state.armor[slot];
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
  // You keep your storage (it's at the base), but lose your experience, and
  // everything you carry takes a beating.
  state.player = { ...newPlayer(), dead: SURVIVAL.respawnTicks, eat: eatChoice, hp: 0 };
  const worn: Array<[Partial<Record<string, ToolSlot>>, string]> = [
    ...Object.keys(state.equipped).map((k) => [state.equipped as Partial<Record<string, ToolSlot>>, k] as [Partial<Record<string, ToolSlot>>, string]),
    ...Object.keys(state.armor).map((k) => [state.armor as Partial<Record<string, ToolSlot>>, k] as [Partial<Record<string, ToolSlot>>, string]),
  ];
  for (const [holder, key] of worn) {
    const slot = holder[key];
    if (!slot) continue;
    const def = getItem(slot.item);
    const max = maxUses(def);
    slot.damage = Math.min(def.powered ? max : max + 1, slot.damage + Math.ceil((max * SURVIVAL.deathWear) / 100));
    if (!def.powered && slot.damage >= max) {
      delete holder[key];
      events.push({ type: 'toolBroke', item: slot.item, replacedWith: null });
    }
  }
  state.fight = null;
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
  if (p.hunger) {
    p.hunger--;
    exhaust(state, SURVIVAL.hungerEffect);
  }
  if (p.poison) {
    p.poison--;
    if (p.poison % SURVIVAL.poisonTicks === 0 && p.hp > 1) {
      p.hp--;
      events.push({ type: 'hurt', damage: 1, source: 'poison' });
    }
  }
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

/** Gear you wear or hold, or (at the table) a plain book, or (at the grindstone) an enchanted book from storage. */
export type EnchantTarget =
  | { kind: 'tool'; slot: ToolKind }
  | { kind: 'armor'; slot: ArmorSlot }
  | { kind: 'book' }
  | { kind: 'item'; item: ItemId };

export function targetSlot(state: GameState, t: EnchantTarget): ToolSlot | undefined {
  if (t.kind === 'tool') return state.equipped[t.slot];
  if (t.kind === 'armor') return state.armor[t.slot];
  return undefined;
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

/** The level of an enchantment that a given enchant power gives (vanilla ranges), or 0. */
function levelAt(e: (typeof ENCHANTS)[number], power: number): number {
  for (let i = e.max; i >= 1; i--) {
    const lo = e.base + (i - 1) * e.step;
    if (power >= lo && power <= lo + e.range) return i;
  }
  return 0;
}

/** Vanilla: power = cost + 1 + rand(ability/4) twice, then ±15%. */
function enchantPower(rng: { rng: number }, ability: number, cost: number): number {
  const q = Math.max(0, Math.floor(ability / 4));
  const power = cost + 1 + randInt(rng, 0, q) + randInt(rng, 0, q);
  return Math.max(1, Math.round((power * randInt(rng, 850, 1150)) / 1000));
}

function tableCosts(rng: { rng: number }, shelves: number): number[] {
  const b = Math.min(MAX_SHELVES, shelves);
  const base = randInt(rng, 1, 8) + (b >> 1) + randInt(rng, 0, b);
  return [Math.max(Math.floor(base / 3), 1), Math.floor((base * 2) / 3) + 1, Math.max(base, b * 2)];
}

/**
 * The table's three offers, vanilla style: costs come from the bookshelves (up
 * to 30 with 15), the enchantments from the cost and the item's enchantability.
 * Gear can come out with several enchantments; you only see a hint before you
 * pay. A book gets exactly one, shown up front, so you choose it.
 * Pure: the same seed, item and shelves give the same offers.
 */
export function enchantOffers(state: GameState, item: ItemId, shelves: number): EnchantOffer[] {
  const rng = { rng: (state.enchantSeed ^ hash(item)) >>> 0 };
  if (item === 'book') {
    return tableCosts(rng, shelves).map((cost) => {
      const power = enchantPower(rng, 1, cost);
      const options = ENCHANTS.map((e) => ({ e, level: levelAt(e, power) })).filter((x) => x.level > 0);
      const i = weightedIndex(rng, options.map((x) => x.e.weight));
      return { cost, ench: i < 0 ? {} : { [options[i]!.e.id]: options[i]!.level } };
    });
  }
  const def = getItem(item);
  const gear = gearOf(def);
  const ability = def.enchantability ?? 0;
  if (!gear || ability <= 0) return [];
  return tableCosts(rng, shelves).map((cost) => ({ cost, ench: rollEnchants(rng, gear, ability, cost) }));
}

function rollEnchants(rng: { rng: number }, gear: Gear, ability: number, cost: number): Record<string, number> {
  const power = enchantPower(rng, ability, cost);
  // Every enchantment the power reaches, at the level it reaches (vanilla picks them all from one list).
  const options = ENCHANTS.filter((e) => e.on.includes(gear))
    .map((e) => ({ e, level: levelAt(e, power) }))
    .filter((x) => x.level > 0);
  const out: Record<string, number> = {};
  const pick = () => {
    const left = options.filter((x) => !out[x.e.id]);
    const i = weightedIndex(rng, left.map((x) => x.e.weight));
    if (i < 0) return false;
    out[left[i]!.e.id] = left[i]!.level;
    return true;
  };
  if (!pick()) return out;
  // Vanilla: another one while rand(50) <= k, halving k each time.
  for (let k = power; randInt(rng, 0, 49) <= k; k >>= 1) if (!pick()) break;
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

/** Put one bookshelf around a table (+1) or take one back (−1). */
export function moveShelf(state: GameState, uid: number, delta: 1 | -1): void {
  const m = state.machines.find((x) => x.uid === uid && x.item === 'enchanting_table');
  if (!m) return;
  const n = m.input?.item === 'bookshelf' ? m.input.n : 0;
  if (delta > 0) {
    if (n >= MAX_SHELVES || !take(state, 'bookshelf', 1)) return;
    m.input = { item: 'bookshelf', n: n + 1 };
  } else {
    if (n <= 0) return;
    add(state, 'bookshelf', 1);
    m.input = n > 1 ? { item: 'bookshelf', n: n - 1 } : null;
  }
}

/** Take levels (vanilla takes whole levels and keeps your progress into the next). */
function spendLevels(state: GameState, n: number): void {
  const now = levelInfo(state.player.xp);
  const to = now.level - n;
  state.player.xp = xpForLevel(to) + Math.min(now.into, xpToNext(to) - 1);
}

function reseed(state: GameState): void {
  state.enchantSeed = (Math.imul(state.enchantSeed ^ 0x5bd1e995, 2654435761) + state.tick) >>> 0;
}

export function enchant(state: GameState, uid: number, target: EnchantTarget, option: number, events: GameEvent[]): void {
  const table = state.machines.find((m) => m.uid === uid && m.item === 'enchanting_table');
  if (!table) return;
  const level = levelInfo(state.player.xp).level;
  if (target.kind === 'book') {
    const offer = enchantOffers(state, 'book', shelvesAt(state, uid))[option];
    const e = offer && Object.entries(offer.ench)[0];
    if (!offer || !e) return;
    if (level < offer.cost) return void events.push({ type: 'error', message: `Needs level ${offer.cost}` });
    if (!take(state, 'book', 1)) return;
    spendLevels(state, offer.cost);
    const book = bookId(e[0], e[1]);
    add(state, book, 1, events);
    reseed(state);
    events.push({ type: 'enchanted', item: book, ench: offer.ench });
    return;
  }
  const slot = targetSlot(state, target);
  if (!slot) return;
  if (slot.ench && Object.keys(slot.ench).length) {
    events.push({ type: 'error', message: `${getItem(slot.item).name} is already enchanted` });
    return;
  }
  const offer = enchantOffers(state, slot.item, shelvesAt(state, uid))[option];
  if (!offer || !Object.keys(offer.ench).length) return;
  if (level < offer.cost) {
    events.push({ type: 'error', message: `Needs level ${offer.cost} (you are ${level})` });
    return;
  }
  spendLevels(state, offer.cost);
  slot.ench = { ...offer.ench };
  reseed(state);
  events.push({ type: 'enchanted', item: slot.item, ench: slot.ench });
}

// ── Anvil ───────────────────────────────────────────────────────────────────

/** Vanilla refuses anything that would cost this many levels or more. */
export const TOO_EXPENSIVE = 40;

/** Prior-work penalty: every anvil use doubles the next one's extra cost (vanilla). */
function workCost(slot: ToolSlot): number {
  return (1 << (slot.work ?? 0)) - 1;
}

export interface RepairQuote {
  material: ItemId;
  /** Material units used (each mends a quarter of the item). */
  units: number;
  cost: number;
}

export function repairQuote(state: GameState, slot: ToolSlot): RepairQuote | null {
  const def = getItem(slot.item);
  const material = REPAIR_MATERIAL.get(slot.item);
  if (!material || def.powered || slot.damage <= 0) return null;
  const quarter = Math.max(1, Math.floor(maxUses(def) / 4));
  const units = Math.min(Math.ceil(slot.damage / quarter), state.inv[material] ?? 0);
  if (units <= 0) return { material, units: 0, cost: 0 };
  return { material, units, cost: units + workCost(slot) };
}

/** What a book would do to a piece of gear, and its level cost (vanilla: level × rarity, halved for books). */
export function bookQuote(slot: ToolSlot, book: ItemId): { ench: Record<string, number>; cost: number } | null {
  const b = parseBook(book);
  const gear = gearOf(getItem(slot.item));
  const e = b && ENCHANTS.find((x) => x.id === b.ench);
  if (!b || !e || !gear || !e.on.includes(gear)) return null;
  const had = slot.ench?.[b.ench] ?? 0;
  const level = had === b.level ? Math.min(e.max, had + 1) : Math.max(had, b.level);
  if (level === had) return null;
  const rarity = e.weight >= 5 ? 1 : e.weight >= 2 ? 2 : 4;
  return { ench: { ...(slot.ench ?? {}), [b.ench]: level }, cost: level * rarity + workCost(slot) };
}

/** Two copies of the same enchanted book make one of the next level (vanilla anvil). */
export function mergeQuote(book: ItemId): { result: ItemId; cost: number } | null {
  const b = parseBook(book);
  const e = b && ENCHANTS.find((x) => x.id === b.ench);
  if (!b || !e || b.level >= e.max) return null;
  const rarity = e.weight >= 5 ? 1 : e.weight >= 2 ? 2 : 4;
  return { result: bookId(b.ench, b.level + 1), cost: Math.max(1, Math.ceil(((b.level + 1) * rarity) / 2)) };
}

export function anvilMerge(state: GameState, book: ItemId, events: GameEvent[]): void {
  const q = mergeQuote(book);
  if (!q || !hasBlock(state, 'anvil') || (state.inv[book] ?? 0) < 2) return;
  if (!payLevels(state, q.cost, events)) return;
  take(state, book, 2);
  add(state, q.result, 1, events);
  events.push({ type: 'enchanted', item: q.result, ench: {} });
}

export interface CombineQuote {
  ench: Record<string, number>;
  /** Durability used after the repair. */
  damage: number;
  cost: number;
}

/**
 * Two of the same item into one (vanilla anvil): their durability adds up plus
 * a 12% bonus, equal enchantments go up a level and otherwise the higher one
 * stays. Costs 2 levels for the repair and level × rarity for each enchantment
 * carried over. Null when it would change nothing.
 */
export function combineQuote(slot: ToolSlot, other: ToolSlot): CombineQuote | null {
  const def = getItem(slot.item);
  if (other.item !== slot.item) return null;
  const max = maxUses(def);
  let cost = 0;
  let damage = slot.damage;
  if (!def.powered && damage > 0) {
    damage = Math.max(0, damage - (max - other.damage) - Math.floor((max * 12) / 100));
    if (damage < slot.damage) cost += 2;
  }
  const ench = { ...(slot.ench ?? {}) };
  let changed = damage < slot.damage;
  for (const [id, theirs] of Object.entries(other.ench ?? {})) {
    const e = ENCHANTS.find((x) => x.id === id);
    if (!e) continue;
    const had = ench[id] ?? 0;
    const level = had === theirs ? Math.min(e.max, had + 1) : Math.max(had, theirs);
    if (level !== had) changed = true;
    ench[id] = level;
    cost += level * (e.weight >= 10 ? 1 : e.weight >= 5 ? 2 : e.weight >= 2 ? 4 : 8);
  }
  if (!changed) return null;
  return { ench, damage, cost: cost + workCost(slot) + workCost(other) };
}

/** Use up a piece from storage (FRESH for a new one) to repair and enchant the same item you hold or wear. */
export function anvilCombine(state: GameState, target: EnchantTarget, piece: number, events: GameEvent[]): void {
  const slot = targetSlot(state, target);
  if (!slot || !hasBlock(state, 'anvil')) return;
  const other = peekPiece(state, slot.item, piece);
  const q = other && combineQuote(slot, other);
  if (!q || !payLevels(state, q.cost, events)) return;
  takePiece(state, slot.item, piece);
  slot.damage = q.damage;
  slot.work = Math.max(slot.work ?? 0, other.work ?? 0) + 1;
  if (Object.keys(q.ench).length) {
    slot.ench = q.ench;
    events.push({ type: 'enchanted', item: slot.item, ench: q.ench });
  } else events.push({ type: 'repaired', item: slot.item });
}

export function anvilRepair(state: GameState, target: EnchantTarget, events: GameEvent[]): void {
  const slot = targetSlot(state, target);
  if (!slot || !hasBlock(state, 'anvil')) return;
  const q = repairQuote(state, slot);
  if (!q || q.units <= 0) return;
  if (!payLevels(state, q.cost, events)) return;
  take(state, q.material, q.units);
  const quarter = Math.max(1, Math.floor(maxUses(getItem(slot.item)) / 4));
  slot.damage = Math.max(0, slot.damage - q.units * quarter);
  slot.work = (slot.work ?? 0) + 1;
  events.push({ type: 'repaired', item: slot.item });
}

export function anvilBook(state: GameState, target: EnchantTarget, book: ItemId, events: GameEvent[]): void {
  const slot = targetSlot(state, target);
  if (!slot || !hasBlock(state, 'anvil') || (state.inv[book] ?? 0) <= 0) return;
  const q = bookQuote(slot, book);
  if (!q) return;
  if (!payLevels(state, q.cost, events)) return;
  take(state, book, 1);
  slot.ench = q.ench;
  slot.work = (slot.work ?? 0) + 1;
  events.push({ type: 'enchanted', item: slot.item, ench: q.ench });
}

function payLevels(state: GameState, cost: number, events: GameEvent[]): boolean {
  if (cost >= TOO_EXPENSIVE) {
    events.push({ type: 'error', message: 'Too expensive!' });
    return false;
  }
  const level = levelInfo(state.player.xp).level;
  if (level < cost) {
    events.push({ type: 'error', message: `Needs level ${cost} (you are ${level})` });
    return false;
  }
  spendLevels(state, cost);
  return true;
}

function hasBlock(state: GameState, item: ItemId): boolean {
  return state.machines.some((m) => m.item === item);
}

// ── Grindstone ──────────────────────────────────────────────────────────────

/** Experience a grindstone gives back: half to all of the enchantments' minimum power (vanilla). */
export function grindRefund(ench: Record<string, number>): [number, number] {
  let sum = 0;
  for (const [id, level] of Object.entries(ench)) {
    const e = ENCHANTS.find((x) => x.id === id);
    if (e) sum += e.base + (level - 1) * e.step;
  }
  return [Math.ceil(sum / 2), sum];
}

export function grind(state: GameState, target: EnchantTarget, events: GameEvent[]): void {
  if (!hasBlock(state, 'grindstone')) return;
  if (target.kind === 'item') {
    const b = parseBook(target.item);
    if (!b || !take(state, target.item, 1)) return;
    const [lo, hi] = grindRefund({ [b.ench]: b.level });
    add(state, 'book', 1, events);
    addXp(state, randInt(state, lo, hi), events);
    events.push({ type: 'ground', item: target.item });
    return;
  }
  const slot = targetSlot(state, target);
  if (!slot?.ench || !Object.keys(slot.ench).length) return;
  const [lo, hi] = grindRefund(slot.ench);
  delete slot.ench;
  slot.work = 0;
  addXp(state, randInt(state, lo, hi), events);
  events.push({ type: 'ground', item: slot.item });
}

export function enchantLevel(slot: ToolSlot | null | undefined, id: EnchantId): number {
  return slot?.ench?.[id] ?? 0;
}

