// Item registry. Names follow the source mods (vanilla, Mekanism, ICBM Classic,
// VoltzEngine, Atomic Science); the game itself uses its own original art.
import type { ArmorSlot, ItemCategory, ItemDef, Source, ToolStats } from '../core/types';
import { ENCHANTS, bookId, enchantLabel } from './enchants';

const defs: ItemDef[] = [];

function item(
  id: string,
  name: string,
  category: ItemCategory,
  color: string,
  source: Source,
  extra: Partial<ItemDef> = {},
): void {
  defs.push({ id, name, category, color, source, ...extra });
}

function tool(id: string, name: string, color: string, source: Source, t: ToolStats, accent = '#7a5230'): void {
  item(id, name, 'tool', color, source, { tool: t, accent });
}

// ── Raw materials ───────────────────────────────────────────────────────────
item('dirt', 'Dirt', 'raw', '#7a5534', 'vanilla');
item('cobblestone', 'Cobblestone', 'raw', '#7d7d7d', 'vanilla');
item('stone', 'Stone', 'block', '#8f8f8f', 'vanilla');
item('gravel', 'Gravel', 'raw', '#857f7c', 'vanilla');
item('sand', 'Sand', 'raw', '#dbd3a0', 'vanilla');
item('flint', 'Flint', 'raw', '#3a3a3a', 'vanilla');
item('log', 'Log', 'raw', '#6b5030', 'vanilla', { burnTicks: 300, accent: '#a88454' });
item('planks', 'Planks', 'block', '#b08a55', 'vanilla', { burnTicks: 300 });
item('stick', 'Stick', 'component', '#8a6a3a', 'vanilla', { burnTicks: 100 });
item('sapling', 'Sapling', 'raw', '#4f8f2f', 'vanilla', { burnTicks: 100 });
item('apple', 'Apple', 'food', '#d23a2a', 'vanilla', { food: { hunger: 4, saturation: 24 } });
item('seeds', 'Seeds', 'raw', '#6fae3a', 'vanilla');
item('wheat', 'Wheat', 'raw', '#d8c25a', 'vanilla');
item('sugar_cane', 'Sugar Cane', 'raw', '#8fd06a', 'vanilla');
item('paper', 'Paper', 'component', '#f2f2ea', 'vanilla');
item('snowball', 'Snowball', 'raw', '#f4f8ff', 'vanilla');
item('snow_block', 'Snow Block', 'block', '#eef4fb', 'vanilla');
item('ice', 'Ice', 'block', '#9cc4f4', 'vanilla');
item('leather', 'Leather', 'raw', '#9a5b30', 'vanilla');
item('feather', 'Feather', 'raw', '#f0f0f0', 'vanilla');
item('string', 'String', 'raw', '#e8e8e8', 'vanilla');
item('bone', 'Bone', 'raw', '#e6e2cf', 'vanilla');
item('rotten_flesh', 'Rotten Flesh', 'food', '#8a5a3a', 'vanilla', { food: { hunger: 4, saturation: 8, effect: { kind: 'hunger', ticks: 600, chance: 800 } } });
item('spider_eye', 'Spider Eye', 'food', '#9a2238', 'vanilla', { food: { hunger: 2, saturation: 32, effect: { kind: 'poison', ticks: 100, chance: 1000 } } });
item('gunpowder', 'Gunpowder', 'raw', '#5a5a5a', 'vanilla');
item('ender_pearl', 'Ender Pearl', 'raw', '#1f6f5f', 'vanilla');
item('raw_beef', 'Raw Beef', 'food', '#c4473a', 'vanilla', { food: { hunger: 3, saturation: 18 } });
item('steak', 'Steak', 'food', '#8a4a2a', 'vanilla', { food: { hunger: 8, saturation: 128 } });
item('raw_chicken', 'Raw Chicken', 'food', '#f0c8b0', 'vanilla', { food: { hunger: 2, saturation: 12, effect: { kind: 'hunger', ticks: 600, chance: 300 } } });
item('raw_porkchop', 'Raw Porkchop', 'food', '#f0a0a0', 'vanilla', { food: { hunger: 3, saturation: 18 } });
item('cooked_porkchop', 'Cooked Porkchop', 'food', '#c87a4a', 'vanilla', { food: { hunger: 8, saturation: 128 } });
item('melon_slice', 'Melon Slice', 'food', '#e8503a', 'vanilla', { food: { hunger: 2, saturation: 12 }, accent: '#4a9a2a' });
item('clay_ball', 'Clay', 'raw', '#a8b0c0', 'vanilla');
item('brick', 'Brick', 'ingot', '#b0583a', 'vanilla');
item('cooked_chicken', 'Cooked Chicken', 'food', '#d8a060', 'vanilla', { food: { hunger: 6, saturation: 72 } });
item('bread', 'Bread', 'food', '#c89a4a', 'vanilla', { food: { hunger: 5, saturation: 60 } });
item('cactus', 'Cactus', 'raw', '#3a8a3a', 'vanilla', { accent: '#2a6a2a' });
item('book', 'Book', 'component', '#8a3a2a', 'vanilla', { accent: '#f0e8d0' });
// Loot tables drop this; it turns into a random real enchanted book when found.
item('enchanted_book', 'Enchanted Book', 'book', '#7a3aa8', 'game');
for (const e of ENCHANTS) {
  for (let l = 1; l <= e.max; l++) {
    item(bookId(e.id, l), `Enchanted Book (${enchantLabel(e.id, l)})`, 'book', '#7a3aa8', 'vanilla', {
      description: `Put it on gear at an Anvil to give it ${enchantLabel(e.id, l)}. ${e.blurb}`,
    });
  }
}
item('bookshelf', 'Bookshelf', 'block', '#b08a55', 'vanilla', {
  accent: '#8a3a2a',
  description: 'Put up to 15 around an Enchanting Table for stronger enchantments.',
});
item('enchanting_table', 'Enchanting Table', 'machine', '#2a1a3a', 'vanilla', {
  accent: '#c43a3a',
  description: 'Spend experience levels to enchant your equipped tools and armor. Bookshelves raise the levels on offer (up to 30).',
});
item('compass', 'Compass', 'component', '#c8c8c8', 'vanilla', { accent: '#d83a3a', description: 'Kept in storage, you find new biomes twice as often.' });
item('map', 'Map', 'component', '#e8dcb0', 'vanilla', { accent: '#6a8a4a', description: 'Kept in storage, you find new biomes four times as often.' });
item('fish', 'Raw Fish', 'food', '#7aa0b8', 'vanilla', { food: { hunger: 2, saturation: 4 } });
item('cooked_fish', 'Cooked Fish', 'food', '#c9a27a', 'vanilla', { food: { hunger: 5, saturation: 60 } });
item('coal', 'Coal', 'raw', '#262626', 'vanilla', { burnTicks: 1600, infuse: { type: 'carbon', amount: 10 } });
item('charcoal', 'Charcoal', 'raw', '#3b3024', 'vanilla', { burnTicks: 1600, infuse: { type: 'carbon', amount: 10 } });
item('redstone', 'Redstone', 'dust', '#c41a1a', 'vanilla', { infuse: { type: 'redstone', amount: 10 } });
item('lapis', 'Lapis Lazuli', 'gem', '#2346a8', 'vanilla');
item('diamond', 'Diamond', 'gem', '#5ee0d8', 'vanilla');
item('emerald', 'Emerald', 'gem', '#2fc760', 'vanilla');
item('obsidian', 'Obsidian', 'block', '#1e1430', 'vanilla', { accent: '#4a2f7a' });
item('glass', 'Glass', 'block', '#cfe8ee', 'vanilla');
item('glass_pane', 'Glass Pane', 'block', '#d9eef3', 'vanilla');
item('end_stone', 'End Stone', 'block', '#e6e8a8', 'vanilla', {
  description: 'Only found in the End. Not reachable yet.',
});

// ── Ores ────────────────────────────────────────────────────────────────────
item('iron_ore', 'Iron Ore', 'ore', '#7d7d7d', 'vanilla', { accent: '#d8af93' });
item('gold_ore', 'Gold Ore', 'ore', '#7d7d7d', 'vanilla', { accent: '#f5d63a' });
item('copper_ore', 'Copper Ore', 'ore', '#7d7d7d', 'mekanism', { accent: '#d9773a' });
item('tin_ore', 'Tin Ore', 'ore', '#7d7d7d', 'mekanism', { accent: '#d6dde2' });
item('osmium_ore', 'Osmium Ore', 'ore', '#7d7d7d', 'mekanism', { accent: '#9ab5d6' });
item('uranium_ore', 'Uranium Ore', 'ore', '#5d6b55', 'atomic', { accent: '#7cf04a' });

// ── Ingots ──────────────────────────────────────────────────────────────────
item('iron_ingot', 'Iron Ingot', 'ingot', '#d8d8d8', 'vanilla');
item('gold_ingot', 'Gold Ingot', 'ingot', '#f5d63a', 'vanilla');
item('copper_ingot', 'Copper Ingot', 'ingot', '#d9773a', 'mekanism');
item('tin_ingot', 'Tin Ingot', 'ingot', '#d6dde2', 'mekanism');
item('osmium_ingot', 'Osmium Ingot', 'ingot', '#9ab5d6', 'mekanism');
item('bronze_ingot', 'Bronze Ingot', 'ingot', '#c48a3a', 'mekanism');
item('steel_ingot', 'Steel Ingot', 'ingot', '#8a8f96', 'mekanism');
item('uranium_ingot', 'Uranium Ingot', 'ingot', '#7cf04a', 'atomic', {
  description: 'Simplified: Atomic Science refines it through yellowcake first.',
});

// ── Dusts ───────────────────────────────────────────────────────────────────
item('iron_dust', 'Iron Dust', 'dust', '#cfc6bd', 'mekanism');
item('gold_dust', 'Gold Dust', 'dust', '#f0cf3a', 'mekanism');
item('copper_dust', 'Copper Dust', 'dust', '#d0703a', 'mekanism');
item('tin_dust', 'Tin Dust', 'dust', '#cfd6db', 'mekanism', { infuse: { type: 'tin', amount: 10 } });
item('osmium_dust', 'Osmium Dust', 'dust', '#93add0', 'mekanism');
item('steel_dust', 'Steel Dust', 'dust', '#7e848b', 'mekanism');
item('obsidian_dust', 'Obsidian Dust', 'dust', '#2c2040', 'mekanism', { infuse: { type: 'obsidian', amount: 10 } });
item('diamond_dust', 'Diamond Dust', 'dust', '#8aece4', 'mekanism', { infuse: { type: 'diamond', amount: 10 } });
item('sulfur', 'Sulfur', 'dust', '#e8d83a', 'icbm');
item('saltpeter', 'Saltpeter', 'dust', '#f0ece0', 'icbm');
item('poison_powder', 'Poison Powder', 'dust', '#7ab83a', 'icbm');
item('glowstone_dust', 'Glowstone Dust', 'dust', '#f6d26a', 'vanilla');
item('glowstone_ingot', 'Glowstone Ingot', 'ingot', '#f6d26a', 'mekanism');
item('refined_obsidian_dust', 'Refined Obsidian Dust', 'dust', '#5a3a8a', 'mekanism');
item('refined_obsidian_ingot', 'Refined Obsidian Ingot', 'ingot', '#5a3a8a', 'mekanism');
item('blaze_powder', 'Blaze Powder', 'dust', '#f0a020', 'vanilla');

// ── Nether ──────────────────────────────────────────────────────────────────
item('netherrack', 'Netherrack', 'raw', '#7a2a2a', 'vanilla');
item('nether_quartz', 'Nether Quartz', 'gem', '#ece6dc', 'vanilla');
item('soul_sand', 'Soul Sand', 'raw', '#544034', 'vanilla');
item('blaze_rod', 'Blaze Rod', 'raw', '#f0b020', 'vanilla', { burnTicks: 2400 });
item('wither_skull', 'Wither Skeleton Skull', 'raw', '#2a2a2a', 'vanilla');
item('wither_altar', 'Wither Altar', 'structure', '#3a2f2a', 'vanilla', {
  description: 'Soul sand and skulls arranged to summon the Wither.',
});
item('nether_star', 'Nether Star', 'gem', '#fafaf0', 'vanilla');
item('eye_of_ender', 'Eye of Ender', 'component', '#2f8f6f', 'vanilla');
item('nether_portal', 'Nether Portal', 'structure', '#5b2a9a', 'game', {
  description: 'Unlocks the Nether expedition.',
});

// ── Vanilla blocks and components ───────────────────────────────────────────
item('crafting_table', 'Crafting Table', 'block', '#9c6b3a', 'vanilla', {
  description: 'Unlocks 3×3 crafting.',
});
item('furnace', 'Furnace', 'machine', '#6d6d6d', 'vanilla', { accent: '#f08a2a' });
item('bucket', 'Bucket', 'component', '#c8c8c8', 'vanilla');
item('water_bucket', 'Water Bucket', 'component', '#3a6ad8', 'vanilla');
item('lava_bucket', 'Lava Bucket', 'component', '#f05a10', 'vanilla', { burnTicks: 20000 });
item('flint_and_steel', 'Flint and Steel', 'tool', '#8a8a8a', 'vanilla', {
  tool: { kind: 'igniter', tier: 0, power: 1, durability: 64 },
});
item('piston', 'Piston', 'component', '#a88a5a', 'vanilla');
item('stone_button', 'Stone Button', 'component', '#8f8f8f', 'vanilla');
item('note_block', 'Note Block', 'block', '#6b4a2a', 'vanilla');
item('iron_block', 'Block of Iron', 'block', '#e0e0e0', 'vanilla');
item('gold_block', 'Block of Gold', 'block', '#f5d63a', 'vanilla');
item('diamond_block', 'Block of Diamond', 'block', '#5ee0d8', 'vanilla');
item('redstone_block', 'Block of Redstone', 'block', '#a81010', 'vanilla');
item('anvil', 'Anvil', 'machine', '#4a4a4a', 'vanilla', {
  description: 'Repair gear with its material, or put an enchanted book on it, for experience levels.',
});
item('grindstone', 'Grindstone', 'machine', '#8a8a8a', 'vanilla', {
  accent: '#7a5230',
  description: 'Takes the enchantments off gear (and books) and gives some of the experience back.',
});
item('clock', 'Clock', 'component', '#f5d63a', 'vanilla');
item('arrow', 'Arrow', 'component', '#b0b0b0', 'vanilla');
item('tnt', 'TNT', 'explosive', '#d8402a', 'vanilla', { accent: '#f0f0f0' });

// ── Tools and armor ─────────────────────────────────────────────────────────
// One row per material. Mining power is the material's dig speed (efficiency),
// so Mekanism's values come straight from config/Mekanism.cfg (tool-balance and
// armor-balance); vanilla values are vanilla's. Harvest tiers: -1 hand, 0 wood/
// gold, 1 stone, 2 iron, 3 diamond.
const W = '#b08a55';
export interface Material {
  prefix: string;
  name: string;
  color: string;
  source: Source;
  /** Item the tools and armor are made from. */
  mat: string;
  tier: number;
  power: number;
  durability: number;
  /** Extra sword damage over a hand's 4 (vanilla weapon damage = 4 + this). */
  damage: number;
  enchantability: number;
  /** Mekanism paxel (pickaxe + axe + shovel in one). */
  paxel?: { tier: number; power: number; durability: number };
  /** Armor: durability factor and protection for head, chest, legs, feet. */
  armor?: { factor: number; points: [number, number, number, number] };
  /** Which tools exist (some vanilla materials lack a sword etc.). */
  tools?: ReadonlyArray<'pickaxe' | 'axe' | 'shovel' | 'sword'>;
}

export const MATERIALS: readonly Material[] = [
  { prefix: 'wooden', name: 'Wooden', color: W, source: 'vanilla', mat: 'planks', tier: 0, power: 2, durability: 59, damage: 0, enchantability: 15 },
  { prefix: 'stone', name: 'Stone', color: '#8f8f8f', source: 'vanilla', mat: 'cobblestone', tier: 1, power: 4, durability: 131, damage: 1, enchantability: 5 },
  { prefix: 'leather', name: 'Leather', color: '#9a5b30', source: 'vanilla', mat: 'leather', tier: 0, power: 0, durability: 0, damage: 0, enchantability: 15, armor: { factor: 5, points: [1, 3, 2, 1] }, tools: [] },
  { prefix: 'iron', name: 'Iron', color: '#e0e0e0', source: 'vanilla', mat: 'iron_ingot', tier: 2, power: 6, durability: 250, damage: 2, enchantability: 14, armor: { factor: 15, points: [2, 6, 5, 2] } },
  { prefix: 'gold', name: 'Golden', color: '#f5d63a', source: 'vanilla', mat: 'gold_ingot', tier: 0, power: 12, durability: 32, damage: 0, enchantability: 22, armor: { factor: 7, points: [2, 5, 3, 1] } },
  { prefix: 'diamond', name: 'Diamond', color: '#5ee0d8', source: 'vanilla', mat: 'diamond', tier: 3, power: 8, durability: 1561, damage: 3, enchantability: 10, armor: { factor: 33, points: [3, 8, 6, 3] } },
  { prefix: 'lapis', name: 'Lapis', color: '#2346a8', source: 'mekanism', mat: 'lapis', tier: 2, power: 5, durability: 200, damage: 2, enchantability: 8, paxel: { tier: 2, power: 6, durability: 250 }, armor: { factor: 13, points: [2, 5, 6, 2] } },
  { prefix: 'osmium', name: 'Osmium', color: '#9ab5d6', source: 'mekanism', mat: 'osmium_ingot', tier: 2, power: 10, durability: 500, damage: 4, enchantability: 12, paxel: { tier: 3, power: 12, durability: 700 }, armor: { factor: 30, points: [3, 5, 6, 3] } },
  { prefix: 'bronze', name: 'Bronze', color: '#c48a3a', source: 'mekanism', mat: 'bronze_ingot', tier: 2, power: 14, durability: 800, damage: 6, enchantability: 10, paxel: { tier: 3, power: 16, durability: 1100 }, armor: { factor: 35, points: [3, 6, 5, 2] } },
  { prefix: 'glowstone', name: 'Glowstone', color: '#f6d26a', source: 'mekanism', mat: 'glowstone_ingot', tier: 2, power: 14, durability: 300, damage: 5, enchantability: 18, paxel: { tier: 2, power: 18, durability: 450 }, armor: { factor: 18, points: [3, 7, 6, 3] } },
  { prefix: 'steel', name: 'Steel', color: '#8a8f96', source: 'mekanism', mat: 'steel_ingot', tier: 3, power: 14, durability: 850, damage: 4, enchantability: 10, paxel: { tier: 3, power: 18, durability: 1250 }, armor: { factor: 40, points: [3, 7, 6, 3] } },
  { prefix: 'obsidian', name: 'Refined Obsidian', color: '#5a3a8a', source: 'mekanism', mat: 'refined_obsidian_ingot', tier: 3, power: 20, durability: 2500, damage: 10, enchantability: 40, paxel: { tier: 3, power: 25, durability: 3000 }, armor: { factor: 50, points: [5, 12, 8, 5] } },
];

export const ARMOR_PIECES: ReadonlyArray<[slot: ArmorSlot, suffix: string, label: string, base: number]> = [
  ['head', 'helmet', 'Helmet', 11],
  ['chest', 'chestplate', 'Chestplate', 16],
  ['legs', 'leggings', 'Leggings', 15],
  ['feet', 'boots', 'Boots', 13],
];

/** What each piece of gear is mended with on an anvil. */
export const REPAIR_MATERIAL = new Map<string, string>();

for (const m of MATERIALS) {
  const kinds = m.tools ?? (['pickaxe', 'axe', 'shovel', 'sword'] as const);
  for (const k of [...kinds, 'paxel', 'helmet', 'chestplate', 'leggings', 'boots']) REPAIR_MATERIAL.set(`${m.prefix}_${k}`, m.mat);
  for (const kind of kinds) {
    const label = kind === 'pickaxe' ? 'Pickaxe' : kind === 'axe' ? 'Axe' : kind === 'shovel' ? 'Shovel' : 'Sword';
    // A sword's "power" is its damage per swing.
    const power = kind === 'sword' ? 4 + m.damage : m.power;
    tool(`${m.prefix}_${kind}`, `${m.name} ${label}`, m.color, m.source, { kind, tier: m.tier, power, durability: m.durability });
    defs[defs.length - 1]!.enchantability = m.enchantability;
  }
  if (m.paxel) {
    tool(`${m.prefix}_paxel`, `${m.name} Paxel`, m.color, m.source, { kind: 'paxel', ...m.paxel });
    defs[defs.length - 1]!.enchantability = m.enchantability + 4;
  }
  if (m.armor) {
    ARMOR_PIECES.forEach(([slot, suffix, label, base], i) => {
      item(`${m.prefix}_${suffix}`, `${m.name} ${label}`, 'armor', m.color, m.source, {
        armor: { slot, points: m.armor!.points[i]!, durability: base * m.armor!.factor },
        enchantability: m.enchantability,
      });
    });
  }
}

// Mekanism's powered gear: runs on joules from the base's grid instead of wearing out.
tool('atomic_disassembler', 'Atomic Disassembler', '#3a4a5a', 'mekanism', { kind: 'paxel', tier: 3, power: 22, durability: 1000 }, '#3ad8f0');
Object.assign(defs[defs.length - 1]!, {
  powered: { capacity: 1_000_000, perUse: 1000 },
  enchantability: 14,
  description: 'Pickaxe, axe and shovel in one, and a fair weapon. Runs on power: it recharges from your base grid and never breaks.',
});
tool('electric_bow', 'Electric Bow', '#4a5a6a', 'mekanism', { kind: 'sword', tier: 2, power: 9, durability: 120 }, '#3ad8f0');
Object.assign(defs[defs.length - 1]!, {
  powered: { capacity: 120_000, perUse: 1000 },
  enchantability: 10,
  description: 'Shoots mobs from range: they hit back half as often. Recharges from your base grid.',
});
item('free_runners', 'Free Runners', 'armor', '#3a4a5a', 'mekanism', {
  armor: { slot: 'feet', points: 2, durability: 160 },
  powered: { capacity: 64_000, perUse: 400 },
  enchantability: 10,
  accent: '#3ad8f0',
  description: 'Powered boots: soak up blows while charged and recharge from your base grid.',
});

tool('fishing_rod', 'Fishing Rod', '#8a6a3a', 'vanilla', { kind: 'rod', tier: 0, power: 2, durability: 64 });
defs[defs.length - 1]!.enchantability = 1;
tool('hammer', 'Hammer', '#8a8f96', 'voltz', { kind: 'hammer', tier: 0, power: 1, durability: 256 });

// ── VoltzEngine parts ───────────────────────────────────────────────────────
item('steel_plate', 'Steel Plate', 'component', '#9aa0a8', 'voltz');
item('copper_wire', 'Copper Wire', 'component', '#d9773a', 'voltz');
item('copper_coil', 'Copper Coil', 'component', '#c0602a', 'voltz');
item('iron_rod', 'Iron Rod', 'component', '#cfcfcf', 'voltz');
item('motor', 'Motor', 'component', '#5a6a7a', 'voltz');

// ── Mekanism components ─────────────────────────────────────────────────────
item('enriched_iron', 'Enriched Iron', 'component', '#a8a8b0', 'mekanism');
item('enriched_alloy', 'Enriched Alloy', 'component', '#c4302a', 'mekanism');
item('reinforced_alloy', 'Reinforced Alloy', 'component', '#2ab8c4', 'mekanism');
item('atomic_alloy', 'Atomic Alloy', 'component', '#7a2ac4', 'mekanism');
item('compressed_carbon', 'Compressed Carbon', 'component', '#1a1a1a', 'mekanism', {
  infuse: { type: 'carbon', amount: 80 },
});
item('compressed_redstone', 'Compressed Redstone', 'component', '#a81010', 'mekanism', {
  infuse: { type: 'redstone', amount: 80 },
});
item('compressed_diamond', 'Compressed Diamond', 'component', '#3ac0b8', 'mekanism', {
  infuse: { type: 'diamond', amount: 80 },
});
item('basic_circuit', 'Basic Control Circuit', 'component', '#3a8a3a', 'mekanism');
item('advanced_circuit', 'Advanced Control Circuit', 'component', '#c4302a', 'mekanism');
item('elite_circuit', 'Elite Control Circuit', 'component', '#2ab8c4', 'mekanism');
item('ultimate_circuit', 'Ultimate Control Circuit', 'component', '#7a2ac4', 'mekanism');
item('steel_casing', 'Steel Casing', 'component', '#6a7078', 'mekanism');
item('energy_tablet', 'Energy Tablet', 'component', '#3a8ad8', 'mekanism', {
  description: 'Also used wherever ICBM asks for a battery.',
});
item('speed_upgrade', 'Speed Upgrade', 'component', '#d83a8a', 'mekanism');
item('energy_upgrade', 'Energy Upgrade', 'component', '#3ad88a', 'mekanism');
item('basic_factory_upgrade', 'Basic Factory Upgrade', 'component', '#3a8a3a', 'mekanism');
item('advanced_factory_upgrade', 'Advanced Factory Upgrade', 'component', '#c4302a', 'mekanism');
item('elite_factory_upgrade', 'Elite Factory Upgrade', 'component', '#2ab8c4', 'mekanism');
item('bio_fuel', 'Bio Fuel', 'raw', '#5a8a2a', 'mekanism');
item('solar_panel', 'Solar Panel', 'component', '#2a4a8a', 'mekanism');

// ── Mekanism machines ───────────────────────────────────────────────────────
const M = '#5a6470';
item('metallurgic_infuser', 'Metallurgic Infuser', 'machine', M, 'mekanism', { accent: '#d83a3a' });
item('enrichment_chamber', 'Enrichment Chamber', 'machine', M, 'mekanism', { accent: '#3a8ad8' });
item('crusher', 'Crusher', 'machine', M, 'mekanism', { accent: '#d8a83a' });
item('energized_smelter', 'Energized Smelter', 'machine', M, 'mekanism', { accent: '#f08a2a' });
for (const [proc, label, accent] of [
  ['smelting', 'Smelting', '#f08a2a'],
  ['enriching', 'Enriching', '#3a8ad8'],
  ['crushing', 'Crushing', '#d8a83a'],
  ['infusing', 'Infusing', '#d83a3a'],
] as const) {
  item(`basic_${proc}_factory`, `Basic ${label} Factory`, 'machine', '#4a6a4a', 'mekanism', { accent });
  item(`advanced_${proc}_factory`, `Advanced ${label} Factory`, 'machine', '#6a3a3a', 'mekanism', { accent });
  item(`elite_${proc}_factory`, `Elite ${label} Factory`, 'machine', '#2a5a6a', 'mekanism', { accent });
}
item('hopper', 'Hopper', 'machine', '#4a4a4e', 'vanilla', { description: 'Holds a stack and pushes it, one item at a time, into the machine on the side you pick.' });
item('crate', 'Crate', 'machine', '#8a6a40', 'vanilla', { description: 'Holds up to 32 stacks of one item. Machines next to it can take from it.' });
item('heat_generator', 'Heat Generator', 'generator', '#6a5040', 'mekanism', { accent: '#f05a10' });
item('solar_generator', 'Solar Generator', 'generator', '#2a3a6a', 'mekanism', { accent: '#f5d63a' });
item('advanced_solar_generator', 'Advanced Solar Generator', 'generator', '#1a2a5a', 'mekanism', {
  accent: '#f5d63a',
});
item('bio_generator', 'Bio-Generator', 'generator', '#3a5a2a', 'mekanism', { accent: '#8ad83a' });
item('wind_generator', 'Wind Generator', 'generator', '#8a9aa8', 'mekanism', { accent: '#f0f0f0' });
item('basic_energy_cube', 'Basic Energy Cube', 'storage', '#3a3a3a', 'mekanism', { accent: '#3a8a3a' });
item('advanced_energy_cube', 'Advanced Energy Cube', 'storage', '#3a3a3a', 'mekanism', { accent: '#c4302a' });
item('elite_energy_cube', 'Elite Energy Cube', 'storage', '#3a3a3a', 'mekanism', { accent: '#2ab8c4' });
item('ultimate_energy_cube', 'Ultimate Energy Cube', 'storage', '#3a3a3a', 'mekanism', { accent: '#7a2ac4' });

// ── ICBM: launchers, defenses, tools ────────────────────────────────────────
for (const t of [1, 2, 3]) {
  item(`launcher_platform_t${t}`, `Launcher Platform T${t}`, 'launcher', '#4a5a3a', 'icbm', { tier: t });
  item(`launcher_frame_t${t}`, `Launcher Support Frame T${t}`, 'launcher', '#5a5a4a', 'icbm', { tier: t });
  item(`launcher_panel_t${t}`, `Launcher Control Panel T${t}`, 'launcher', '#3a4a5a', 'icbm', { tier: t });
}
item('radar_gun', 'Radar Gun', 'component', '#4a5a6a', 'icbm');
item('radar_station', 'Radar Station', 'defense', '#3a5a4a', 'icbm', { accent: '#3ad83a' });
item('emp_tower', 'EMP Tower', 'defense', '#2a3a5a', 'icbm', { accent: '#3ad8f0' });
item('reinforced_glass', 'Reinforced Glass', 'block', '#9ab8c8', 'icbm');
// ── MFFS (Modular Force Field System): the forcefield ───────────────────────
item('focus_matrix', 'Focus Matrix', 'component', '#3a6ad8', 'mffs', { accent: '#8ad8f0' });
item('forcefield_projector', 'Force Field Projector', 'defense', '#2a4a6a', 'mffs', { accent: '#5ae0ff' });
item('missile_module', 'Missile Module', 'missile', '#c8c8c8', 'icbm', { accent: '#d83a3a' });

// ── ICBM explosives and missiles ────────────────────────────────────────────
export const EXPLOSIVES: Array<[id: string, name: string, tier: number, color: string]> = [
  ['condensed', 'Condensed', 1, '#d8402a'],
  ['shrapnel', 'Shrapnel', 1, '#8a8a8a'],
  ['incendiary', 'Incendiary', 1, '#f05a10'],
  ['debilitation', 'Debilitation', 1, '#8a6ab8'],
  ['chemical', 'Chemical', 1, '#7ab83a'],
  ['anvil', 'Anvil', 1, '#4a4a4a'],
  ['repulsive', 'Repulsive', 1, '#3a8ad8'],
  ['attractive', 'Attractive', 1, '#d83a8a'],
  ['fragmentation', 'Fragmentation', 2, '#a87a3a'],
  ['contagious', 'Contagious', 2, '#3a8a2a'],
  ['sonic', 'Sonic', 2, '#3ad8d8'],
  ['breaching', 'Breaching', 2, '#a83a2a'],
  ['rejuvenation', 'Rejuvenation', 2, '#3ad86a'],
  ['thermobaric', 'Thermobaric', 2, '#f0a020'],
  ['s_mine', 'S-Mine', 2, '#6a7a4a'],
  ['nuclear', 'Nuclear', 3, '#d8d83a'],
  ['emp', 'EMP', 3, '#3ad8f0'],
  ['exothermic', 'Exothermic', 3, '#f03a10'],
  ['endothermic', 'Endothermic', 3, '#9cc4f4'],
  ['anti_gravitational', 'Anti-Gravitational', 3, '#a83ad8'],
  ['ender', 'Ender', 3, '#1f6f5f'],
  ['hypersonic', 'Hypersonic', 3, '#f0f0f0'],
  ['antimatter', 'Antimatter', 4, '#f03ad8'],
  ['red_matter', 'Red Matter', 4, '#a81010'],
];

for (const [id, name, tier, color] of EXPLOSIVES) {
  item(`${id}_explosive`, `${name} Explosives`, 'explosive', color, 'icbm', { tier, accent: '#f0f0f0' });
  item(`${id}_missile`, `${name} Missile`, 'missile', '#d0d0d0', 'icbm', { tier, accent: color });
}
item('homing_missile', 'Homing Missile', 'missile', '#d0d0d0', 'icbm', { tier: 1, accent: '#3ad83a' });
item('decoy_missile', 'Decoy Missile', 'missile', '#d0d0d0', 'game', { tier: 1, accent: '#8a8a9a' });
item('anti_ballistic_missile', 'Anti-ballistic Missile', 'missile', '#d0d0d0', 'icbm', {
  tier: 1,
  accent: '#3a8ad8',
});
item('cluster_missile', 'Cluster Missile', 'missile', '#d0d0d0', 'icbm', { tier: 2, accent: '#a87a3a' });
item('nuclear_cluster_missile', 'Nuclear Cluster Missile', 'missile', '#d0d0d0', 'icbm', {
  tier: 3,
  accent: '#d8d83a',
});

export const ITEMS: ReadonlyMap<string, ItemDef> = new Map(defs.map((d) => [d.id, d]));

export function getItem(id: string): ItemDef {
  const def = ITEMS.get(id);
  if (!def) throw new Error(`Unknown item: ${id}`);
  return def;
}
