// Enchantments, after vanilla Minecraft 1.7: the same names, level caps,
// weights and power ranges, so the Enchanting Table behaves as you remember.
import type { ToolKind } from '../core/types';

export type EnchantId = 'efficiency' | 'unbreaking' | 'fortune' | 'sharpness' | 'looting' | 'fire_aspect' | 'protection' | 'lure';
export type Gear = ToolKind | 'armor';

export interface EnchantDef {
  id: EnchantId;
  name: string;
  max: number;
  weight: number;
  /** Lowest enchant power for level i (1-based): base + (i - 1) × step; highest = that + range. */
  base: number;
  step: number;
  range: number;
  on: readonly Gear[];
  blurb: string;
}

const DIG: readonly Gear[] = ['pickaxe', 'axe', 'shovel', 'paxel'];

export const ENCHANTS: readonly EnchantDef[] = [
  { id: 'efficiency', name: 'Efficiency', max: 5, weight: 10, base: 1, step: 10, range: 50, on: DIG, blurb: 'Digs faster: +level² + 1 power.' },
  { id: 'unbreaking', name: 'Unbreaking', max: 3, weight: 5, base: 5, step: 8, range: 50, on: [...DIG, 'sword', 'rod', 'armor'], blurb: 'Only a 1 in (level + 1) chance to lose durability.' },
  { id: 'fortune', name: 'Fortune', max: 3, weight: 2, base: 15, step: 9, range: 50, on: DIG, blurb: 'More from ores that drop their item (coal, diamond, redstone, lapis, quartz...), flint, saplings and seeds. Ores you smelt always drop one, as in Minecraft.' },
  { id: 'sharpness', name: 'Sharpness', max: 5, weight: 10, base: 1, step: 11, range: 20, on: ['sword'], blurb: 'More damage per swing: +1.25 per level.' },
  { id: 'looting', name: 'Looting', max: 3, weight: 2, base: 15, step: 9, range: 50, on: ['sword'], blurb: 'Mobs and animals drop up to +level more of each item (gunpowder!), and rare drops turn up more often.' },
  { id: 'fire_aspect', name: 'Fire Aspect', max: 2, weight: 2, base: 10, step: 20, range: 50, on: ['sword'], blurb: 'Sets mobs alight: animals drop cooked meat.' },
  { id: 'protection', name: 'Protection', max: 4, weight: 10, base: 1, step: 11, range: 20, on: ['armor'], blurb: 'Each level takes 4% off all damage (up to 80% across your armor).' },
  { id: 'lure', name: 'Lure', max: 3, weight: 2, base: 15, step: 9, range: 50, on: ['rod'], blurb: 'Fish bite sooner: +2 power per level.' },
];

export const ENCHANT_BY_ID = new Map(ENCHANTS.map((e) => [e.id, e]));

export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

export function enchantLabel(id: string, level: number): string {
  return `${ENCHANT_BY_ID.get(id as EnchantId)?.name ?? id} ${ROMAN[level] ?? level}`;
}

/** Most bookshelves that count around a table (vanilla: 15). */
export const MAX_SHELVES = 15;

/** Enchanted books are one item per enchantment and level, so they stack like the real thing. */
export const bookId = (ench: string, level: number): string => `book_${ench}_${level}`;

export function parseBook(item: string): { ench: EnchantId; level: number } | null {
  const m = /^book_([a-z_]+)_(\d)$/.exec(item);
  if (!m || !ENCHANT_BY_ID.has(m[1] as EnchantId)) return null;
  return { ench: m[1] as EnchantId, level: Number(m[2]) };
}
