// Villager trades, offered while you're in a Village. Each trade swaps what
// you give for what you get, any number of times. Prices follow vanilla's
// ranges (rounded to one fixed price each).
import type { Stack } from '../core/types';

export interface Trade {
  id: string;
  villager: string;
  give: Stack[];
  /** `enchanted_book` is a random enchanted book. */
  get: Stack;
}

const s = (item: string, n = 1): Stack => ({ item, n });

export const VILLAGERS = ['Farmer', 'Librarian', 'Blacksmith', 'Butcher', 'Cleric'] as const;

export const TRADES: readonly Trade[] = [
  { id: 'farmer_wheat', villager: 'Farmer', give: [s('wheat', 20)], get: s('emerald') },
  { id: 'farmer_bread', villager: 'Farmer', give: [s('emerald')], get: s('bread', 4) },
  { id: 'farmer_apple', villager: 'Farmer', give: [s('emerald')], get: s('apple', 6) },
  { id: 'farmer_melon', villager: 'Farmer', give: [s('melon_slice', 24)], get: s('emerald') },
  { id: 'lib_paper', villager: 'Librarian', give: [s('paper', 24)], get: s('emerald') },
  { id: 'lib_book', villager: 'Librarian', give: [s('book', 6)], get: s('emerald') },
  { id: 'lib_shelf', villager: 'Librarian', give: [s('emerald', 3)], get: s('bookshelf') },
  { id: 'lib_compass', villager: 'Librarian', give: [s('emerald', 6)], get: s('compass') },
  { id: 'lib_map', villager: 'Librarian', give: [s('emerald', 8)], get: s('map') },
  { id: 'lib_ench', villager: 'Librarian', give: [s('emerald', 12), s('book')], get: s('enchanted_book') },
  { id: 'smith_coal', villager: 'Blacksmith', give: [s('coal', 16)], get: s('emerald') },
  { id: 'smith_iron', villager: 'Blacksmith', give: [s('iron_ingot', 7)], get: s('emerald') },
  { id: 'smith_diamond', villager: 'Blacksmith', give: [s('emerald', 2)], get: s('diamond') },
  { id: 'smith_pick', villager: 'Blacksmith', give: [s('emerald', 6)], get: s('iron_pickaxe') },
  { id: 'smith_chest', villager: 'Blacksmith', give: [s('emerald', 8)], get: s('iron_chestplate') },
  { id: 'butcher_beef', villager: 'Butcher', give: [s('raw_beef', 14)], get: s('emerald') },
  { id: 'butcher_pork', villager: 'Butcher', give: [s('raw_porkchop', 14)], get: s('emerald') },
  { id: 'butcher_chicken', villager: 'Butcher', give: [s('raw_chicken', 14)], get: s('emerald') },
  { id: 'butcher_steak', villager: 'Butcher', give: [s('emerald')], get: s('steak', 6) },
  { id: 'cleric_flesh', villager: 'Cleric', give: [s('rotten_flesh', 32)], get: s('emerald') },
  { id: 'cleric_gold', villager: 'Cleric', give: [s('gold_ingot', 8)], get: s('emerald') },
  { id: 'cleric_redstone', villager: 'Cleric', give: [s('emerald')], get: s('redstone', 4) },
  { id: 'cleric_glow', villager: 'Cleric', give: [s('emerald')], get: s('glowstone_dust', 3) },
  { id: 'cleric_pearl', villager: 'Cleric', give: [s('emerald', 5)], get: s('ender_pearl') },
  { id: 'cleric_lapis', villager: 'Cleric', give: [s('emerald')], get: s('lapis', 8) },
];

export const TRADE_BY_ID: ReadonlyMap<string, Trade> = new Map(TRADES.map((t) => [t.id, t]));
