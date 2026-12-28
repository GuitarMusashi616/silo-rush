// Gathering contexts. Each click adds the tool's power to the current target's
// progress; finishing a target rolls its drops and costs 1 durability.
// Tiers: -1 bare hands, 0 wood, 1 stone, 2 iron, 3 diamond.
//
// Biomes (River, Village, Taiga, Desert, Jungle, Dark Forest) are hidden until
// you stumble on one while gathering in the same tab; then they stay open.
// A Compass in storage doubles the odds and a Map quadruples them.
//
// Some zones are discoveries: a mineshaft, ravine or dungeon found while
// mining, a pyramid in the desert, a temple in the jungle. They open for one
// visit, run through a fixed set of fights and loot, then close again.
import type { Drop, FortuneRule, GatherContext, GatherTarget, GatherZone, LootingRule } from '../core/types';

const d = (item: string, min = 1, max = min, chance = 1000): Drop => ({ item, min, max, chance });
/** A drop that Fortune changes. */
const f = (fortune: FortuneRule, item: string, min = 1, max = min, chance = 1000): Drop => ({ ...d(item, min, max, chance), fortune });
/** A mob drop with its own Looting rule. */
const l = (looting: LootingRule, item: string, min = 1, max = min, chance = 1000): Drop => ({ ...d(item, min, max, chance), looting });

function t(
  id: string,
  name: string,
  color: string,
  hardness: number,
  minTier: number,
  weight: number,
  drops: Drop[],
  extra: Partial<GatherTarget> = {},
): GatherTarget {
  return { id, name, color, hardness, minTier, weight, drops, ...extra };
}

const STONE = '#7d7d7d';
const SHOVEL: Partial<GatherTarget> = { tool: 'shovel' };
/** An ore that gives experience. Fortune only helps those that drop their item rather than the ore block (vanilla). */
const ORE = (xp: number): Partial<GatherTarget> => ({ xp });
const NIGHT: Partial<GatherTarget> = { time: 'night' };

/**
 * A mob that fights back. Once you start on it, it hits for `damage`
 * half-hearts every `every` ticks until it dies (or you leave it), and each of
 * your swings has a `chance` per mille of a hit back. Fought with a sword.
 */
const MOB = (damage: number, every: number, chance: number, xp = 5, explode = false): Partial<GatherTarget> => ({
  tool: 'sword',
  mob: true,
  hostile: { damage, every, chance, explode },
  xp,
});

// Mobs, shared by the zones they turn up in (vanilla damage, roughly hard difficulty).
const zombie = (w: number, x: Partial<GatherTarget> = {}) =>
  t('zombie', 'Zombie', '#3a7a3a', 8, -1, w, [d('rotten_flesh', 0, 2), l('rare', 'iron_ingot', 1, 1, 8)], { ...MOB(4, 20, 8), ...x });
const skeleton = (w: number, x: Partial<GatherTarget> = {}) =>
  t('skeleton', 'Skeleton', '#d8d8d0', 8, -1, w, [d('bone', 0, 2), d('arrow', 0, 2)], { ...MOB(4, 30, 8), ...x });
const spider = (w: number, x: Partial<GatherTarget> = {}) =>
  t('spider', 'Spider', '#3a2a2a', 7, -1, w, [d('string', 0, 2), l('eye', 'spider_eye', 1, 1, 330)], { accent: '#c41a1a', ...MOB(3, 20, 8), ...x });
// A creeper doesn't swing: it hisses and blows up if you take too long, and then drops nothing.
const creeper = (w: number, x: Partial<GatherTarget> = {}) =>
  t('creeper', 'Creeper', '#4ab83a', 8, -1, w, [d('gunpowder', 0, 2)], { ...MOB(15, 30, 0, 5, true), ...x });
const enderman = (w: number, x: Partial<GatherTarget> = {}) =>
  t('enderman', 'Enderman', '#1a1a1a', 16, 1, w, [d('ender_pearl', 0, 1)], { accent: '#c43ad8', ...MOB(7, 20, 6), ...x });
const caveSpider = (w: number) =>
  t('cave_spider', 'Cave Spider', '#1a3a4a', 5, -1, w, [d('string', 0, 2), l('eye', 'spider_eye', 1, 1, 330)], { accent: '#c41a1a', ...MOB(2, 15, 10) });

const chest = (id: string, name: string, drops: Drop[]) => t(id, name, '#8a5a2a', 3, -1, 0, drops, { tool: 'axe', accent: '#d8a83a' });

const CHEST_MINE = [
  d('iron_ingot', 1, 5, 600), d('gold_ingot', 1, 3, 300), d('redstone', 4, 9, 400), d('lapis', 4, 9, 300), d('diamond', 1, 2, 150),
  d('coal', 3, 8, 500), d('bread', 1, 3, 600), d('enchanted_book', 1, 1, 100),
];
const CHEST_DUNGEON = [
  d('gunpowder', 1, 4, 700), d('string', 1, 4, 500), d('bone', 1, 6, 500), d('bread', 1, 1, 400), d('iron_ingot', 1, 4, 400),
  d('redstone', 1, 4, 400), d('bucket', 1, 1, 200), d('wheat', 1, 4, 500), d('gold_ingot', 1, 4, 150), d('enchanted_book', 1, 1, 300),
];
const CHEST_TEMPLE = [
  d('bone', 4, 6), d('rotten_flesh', 3, 7, 600), d('gold_ingot', 2, 7, 500), d('iron_ingot', 1, 5, 500), d('diamond', 1, 3, 250),
  d('emerald', 1, 3, 150), d('gunpowder', 1, 4, 500), d('enchanted_book', 1, 1, 200),
];

/** A discovery: a one-off zone with a fixed run of targets. */
function find(id: string, name: string, color: string, targets: GatherTarget[], script: string[]): GatherZone {
  return { id, name, minTier: -1, color, temporary: script, targets };
}

const MINESHAFT = find(
  'mineshaft',
  'Abandoned Mineshaft',
  '#8a6a3a',
  [
    t('cobweb', 'Cobweb', '#e8e8e8', 6, -1, 0, [d('string', 1, 2)], { tool: 'sword' }),
    caveSpider(0),
    t('rail', 'Old Rails', '#8a8a8a', 5, 0, 0, [d('iron_ingot', 1, 2), d('stick', 1, 2)], { accent: '#7a5230' }),
    zombie(0),
    skeleton(0),
    chest('mine_chest', 'Minecart Chest', CHEST_MINE),
  ],
  ['cobweb', 'cave_spider', 'rail', 'zombie', 'mine_chest', 'cave_spider', 'cobweb', 'rail', 'skeleton', 'cave_spider', 'rail', 'mine_chest'],
);

const RAVINE = find(
  'ravine',
  'Ravine',
  '#5a5a60',
  [
    zombie(0),
    skeleton(0),
    creeper(0),
    spider(0),
    t('coal_ore', 'Coal Ore', STONE, 14, 0, 0, [f('ore', 'coal', 2, 3)], { accent: '#1a1a1a', ...ORE(1) }),
    t('iron_ore', 'Iron Ore', STONE, 16, 1, 0, [d('iron_ore', 1, 2)], { accent: '#d8af93', ...ORE(1) }),
    t('gold_ore', 'Gold Ore', STONE, 16, 2, 0, [d('gold_ore', 1, 2)], { accent: '#f5d63a', ...ORE(1) }),
    t('redstone_ore', 'Redstone Ore', STONE, 16, 2, 0, [f('redstone', 'redstone', 4, 5)], { accent: '#c41a1a', ...ORE(3) }),
    t('lapis_ore', 'Lapis Ore', STONE, 16, 1, 0, [f('ore', 'lapis', 4, 8)], { accent: '#2346a8', ...ORE(3) }),
    t('diamond_ore', 'Diamond Ore', STONE, 20, 2, 0, [f('ore', 'diamond')], { accent: '#5ee0d8', ...ORE(5) }),
  ],
  ['zombie', 'iron_ore', 'coal_ore', 'skeleton', 'gold_ore', 'redstone_ore', 'creeper', 'iron_ore', 'diamond_ore', 'lapis_ore', 'zombie', 'spider', 'gold_ore', 'diamond_ore'],
);

const DUNGEON = find(
  'dungeon',
  'Monster Dungeon',
  '#4a5a4a',
  [
    zombie(0),
    skeleton(0),
    spider(0),
    t('spawner', 'Monster Spawner', '#2a2a3a', 30, 1, 0, [], { accent: '#f05a3a', xp: 25 }),
    chest('dungeon_chest', 'Dungeon Chest', CHEST_DUNGEON),
  ],
  ['zombie', 'skeleton', 'zombie', 'spider', 'skeleton', 'zombie', 'spawner', 'dungeon_chest', 'dungeon_chest'],
);

const PYRAMID = find(
  'pyramid',
  'Desert Pyramid',
  '#d8c48a',
  [
    t('husk', 'Desert Zombie', '#a8945a', 8, -1, 0, [d('rotten_flesh', 0, 2), d('sand', 0, 2)], MOB(4, 20, 8)),
    chest('temple_chest', 'Hidden Chest', CHEST_TEMPLE),
    // The pressure-plate trap: dig the TNT out before it goes off.
    t('tnt_trap', 'TNT Trap', '#c43a2a', 10, -1, 0, [d('tnt', 9), d('sand', 2, 4)], {
      tool: 'pickaxe',
      accent: '#f0f0f0',
      hostile: { damage: 14, every: 60, chance: 0, explode: true },
    }),
  ],
  ['husk', 'temple_chest', 'temple_chest', 'tnt_trap', 'temple_chest', 'temple_chest'],
);

const JUNGLE_TEMPLE = find(
  'jungle_temple',
  'Jungle Temple',
  '#5a7a4a',
  [
    spider(0),
    creeper(0),
    t('arrow_trap', 'Arrow Trap', '#6a6a5a', 10, -1, 0, [d('arrow', 2, 6), d('redstone', 1, 3), d('string', 1, 2)], {
      tool: 'pickaxe',
      hostile: { damage: 3, every: 15, chance: 0 },
    }),
    chest('jungle_chest', 'Temple Chest', CHEST_TEMPLE),
  ],
  ['spider', 'arrow_trap', 'jungle_chest', 'creeper', 'arrow_trap', 'jungle_chest'],
);

export const CONTEXTS: readonly GatherContext[] = [
  {
    id: 'mining',
    name: 'Mining',
    tool: 'pickaxe',
    zones: [
      {
        id: 'surface',
        name: 'Surface',
        minTier: -1,
        targets: [
          // Dirt, sand, gravel and clay dig fastest with a shovel (or a paxel).
          t('dirt', 'Dirt', '#7a5534', 3, -1, 30, [d('dirt')], SHOVEL),
          t('sand', 'Sand', '#dbd3a0', 3, -1, 22, [d('sand')], SHOVEL),
          t('gravel', 'Gravel', '#857f7c', 4, -1, 16, [d('gravel'), f('flint', 'flint', 1, 1, 150)], SHOVEL),
          t('stone', 'Stone', STONE, 8, 0, 60, [d('cobblestone')]),
          t('coal_ore', 'Coal Ore', STONE, 14, 0, 18, [f('ore', 'coal')], { accent: '#1a1a1a', ...ORE(1) }),
          zombie(6, NIGHT),
          spider(4, NIGHT),
        ],
      },
      {
        id: 'caves',
        name: 'Caves',
        minTier: 1,
        discover: [
          ['mineshaft', 8],
          ['ravine', 6],
          ['dungeon', 5],
        ],
        targets: [
          t('stone', 'Stone', STONE, 8, 0, 36, [d('cobblestone')]),
          t('coal_ore', 'Coal Ore', STONE, 14, 0, 16, [f('ore', 'coal')], { accent: '#1a1a1a', ...ORE(1) }),
          t('iron_ore', 'Iron Ore', STONE, 16, 1, 15, [d('iron_ore')], { accent: '#d8af93', ...ORE(1) }),
          t('copper_ore', 'Copper Ore', STONE, 16, 1, 12, [d('copper_ore')], { accent: '#d9773a', ...ORE(1) }),
          t('tin_ore', 'Tin Ore', STONE, 16, 1, 10, [d('tin_ore')], { accent: '#d6dde2', ...ORE(1) }),
          t('osmium_ore', 'Osmium Ore', STONE, 16, 1, 10, [d('osmium_ore')], { accent: '#9ab5d6', ...ORE(1) }),
          // ICBM sulfur ore. Saltpeter as a bonus drop is a game assumption.
          t('sulfur_ore', 'Sulfur Ore', STONE, 16, 1, 10, [f('ore', 'sulfur', 2, 4), f('ore', 'saltpeter', 1, 2, 700)], { accent: '#e8d83a', ...ORE(1) }),
          t('lapis_ore', 'Lapis Ore', STONE, 16, 1, 4, [f('ore', 'lapis', 4, 8)], { accent: '#2346a8', ...ORE(3) }),
          t('redstone_ore', 'Redstone Ore', STONE, 16, 2, 6, [f('redstone', 'redstone', 4, 5)], { accent: '#c41a1a', ...ORE(3) }),
          // It's always dark underground.
          zombie(6),
          skeleton(5),
          spider(4),
          creeper(4),
        ],
      },
      {
        id: 'deep',
        name: 'Deep Layers',
        minTier: 2,
        discover: [
          ['ravine', 6],
          ['dungeon', 6],
          ['mineshaft', 4],
        ],
        targets: [
          t('deepslate', 'Deep Stone', '#5a5a60', 10, 0, 26, [d('cobblestone')]),
          t('iron_ore', 'Iron Ore', STONE, 16, 1, 9, [d('iron_ore')], { accent: '#d8af93', ...ORE(1) }),
          t('redstone_ore', 'Redstone Ore', STONE, 16, 2, 12, [f('redstone', 'redstone', 4, 5)], { accent: '#c41a1a', ...ORE(3) }),
          t('gold_ore', 'Gold Ore', STONE, 16, 2, 8, [d('gold_ore')], { accent: '#f5d63a', ...ORE(1) }),
          t('diamond_ore', 'Diamond Ore', STONE, 20, 2, 4, [f('ore', 'diamond')], { accent: '#5ee0d8', ...ORE(5) }),
          t('emerald_ore', 'Emerald Ore', STONE, 20, 2, 1, [f('ore', 'emerald')], { accent: '#2fc760', ...ORE(5) }),
          t('uranium_ore', 'Uranium Ore', '#5d6b55', 24, 3, 5, [d('uranium_ore')], { accent: '#7cf04a', ...ORE(1) }),
          t('obsidian', 'Obsidian', '#1e1430', 160, 3, 5, [d('obsidian')], { accent: '#4a2f7a' }),
          t('lava_pool', 'Lava Pool', '#f05a10', 4, 2, 6, [d('lava_bucket')], {
            accent: '#ffb030',
            consumes: { item: 'bucket', n: 1 },
          }),
          zombie(5),
          skeleton(5),
          creeper(4),
          enderman(2),
        ],
      },
      MINESHAFT,
      RAVINE,
      DUNGEON,
    ],
  },
  {
    id: 'woodcutting',
    name: 'Harvesting',
    tool: 'axe',
    zones: [
      {
        id: 'forest',
        name: 'Forest',
        minTier: -1,
        targets: [
          t('oak', 'Oak Tree', '#6b5030', 10, -1, 50, [d('log', 2, 3), f('sapling', 'sapling', 1, 1, 300), f('apple', 'apple', 1, 1, 50)], {
            accent: '#4f8f2f',
          }),
          t('grass', 'Tall Grass', '#5aa83a', 1, -1, 22, [f('grass', 'seeds', 1, 1, 500)], { tool: 'axe' }),
          t('wheat', 'Wild Wheat', '#d8c25a', 2, -1, 10, [d('wheat', 1, 2), f('crop', 'seeds', 0, 1)]),
          zombie(5, NIGHT),
          spider(4, NIGHT),
        ],
      },
      {
        id: 'river',
        name: 'River',
        minTier: -1,
        biome: true,
        targets: [
          t('sugar_cane', 'Sugar Cane', '#8fd06a', 2, -1, 30, [d('sugar_cane', 1, 3)]),
          t('clay', 'Clay', '#9aa4b4', 3, -1, 18, [d('clay_ball', 4)], SHOVEL),
          t('river_gravel', 'Gravel Bank', '#857f7c', 4, -1, 16, [d('gravel', 1, 2), f('flint', 'flint', 1, 1, 200)], SHOVEL),
          t('river_sand', 'Sand Bar', '#dbd3a0', 3, -1, 12, [d('sand', 1, 2)], SHOVEL),
          t('willow', 'Willow', '#5a4a2a', 10, -1, 10, [d('log', 1, 3), f('sapling', 'sapling', 1, 1, 250)], { accent: '#5a8a3a' }),
          zombie(4, NIGHT),
          spider(3, NIGHT),
        ],
      },
      {
        id: 'village',
        name: 'Village',
        minTier: -1,
        biome: true,
        targets: [
          t('farm', 'Wheat Farm', '#d8c25a', 3, -1, 30, [d('wheat', 2, 4), f('crop', 'seeds', 1, 2)], { accent: '#6b4a2a' }),
          t('hay', 'Hay Bale', '#d8b040', 5, -1, 14, [d('wheat', 4, 9)], { accent: '#9a6a20' }),
          t('orchard', 'Apple Tree', '#6b5030', 10, -1, 12, [d('log', 1, 2), d('apple', 1, 2)], { accent: '#d83030' }),
          t('bookcase', 'Library Shelf', '#8a6a40', 6, -1, 6, [d('book', 1, 2), d('paper', 1, 3)], { accent: '#c83a3a' }),
          t('smithy', 'Blacksmith Chest', '#8a5a2a', 3, -1, 4, [d('iron_ingot', 1, 5), d('bread', 1, 3), d('obsidian', 1, 3, 300), d('apple', 1, 3, 500), d('diamond', 1, 2, 100)], { tool: 'axe', accent: '#d8a83a' }),
          zombie(6, NIGHT),
          creeper(3, NIGHT),
        ],
      },
      {
        id: 'taiga',
        name: 'Snowy Taiga',
        minTier: 0,
        biome: true,
        targets: [
          t('spruce', 'Spruce Tree', '#4a3820', 12, -1, 45, [d('log', 2, 4), f('sapling', 'sapling', 1, 1, 250)], { accent: '#2f5f3f' }),
          t('snow', 'Snow Drift', '#eef4fb', 2, -1, 30, [d('snowball', 2, 4)], SHOVEL),
          t('ice', 'Ice', '#9cc4f4', 6, 0, 20, [d('ice')]),
          skeleton(5, NIGHT),
          zombie(4, NIGHT),
        ],
      },
      {
        // Lots of sand for TNT and glass.
        id: 'desert',
        name: 'Desert',
        minTier: -1,
        biome: true,
        discover: [['pyramid', 10]],
        targets: [
          t('dune', 'Sand Dune', '#e3d7a0', 3, -1, 60, [d('sand', 2, 4)], SHOVEL),
          t('red_sand', 'Sandy Gravel', '#c9a070', 4, -1, 10, [d('sand', 1, 2), d('gravel', 1, 1), f('flint', 'flint', 1, 1, 200)], SHOVEL),
          t('cactus', 'Cactus', '#3a8a3a', 3, -1, 16, [d('cactus', 1, 3)], { accent: '#2a6a2a', hostile: { damage: 1, every: 0, chance: 60 } }),
          t('dead_bush', 'Dead Bush', '#9a7a4a', 1, -1, 10, [d('stick', 0, 2)]),
          t('husk', 'Desert Zombie', '#a8945a', 8, -1, 8, [d('rotten_flesh', 0, 2), d('sand', 0, 2)], { ...MOB(4, 20, 8), ...NIGHT }),
          spider(4, NIGHT),
        ],
      },
      {
        id: 'jungle',
        name: 'Jungle',
        minTier: 1,
        biome: true,
        discover: [['jungle_temple', 8]],
        targets: [
          t('jungle_tree', 'Jungle Tree', '#5a4020', 16, -1, 45, [d('log', 3, 6), f('sapling', 'sapling', 1, 1, 200)], { accent: '#2f7a2f' }),
          t('melon', 'Melon', '#5a9a2a', 5, -1, 16, [f('melon', 'melon_slice', 3, 7)], { accent: '#2a5a1a' }),
          t('vines', 'Vines', '#3a7a2a', 2, -1, 14, [d('string', 0, 1), d('stick', 0, 1)]),
          t('ocelot', 'Ocelot', '#e0c040', 6, -1, 5, [l('add', 'fish', 0, 1)], { tool: 'sword', accent: '#3a2a1a', xp: 2, mob: true }),
          zombie(5, NIGHT),
          spider(6, NIGHT),
          creeper(5, NIGHT),
        ],
      },
      PYRAMID,
      JUNGLE_TEMPLE,
    ],
  },
  {
    id: 'hunting',
    name: 'Hunting',
    tool: 'sword',
    zones: [
      {
        // Animals any time; the monsters only come out at night.
        id: 'plains',
        name: 'Plains',
        minTier: -1,
        targets: [
          t('cow', 'Cow', '#4a3a2a', 4, -1, 14, [l('add', 'leather', 0, 2), l('add', 'raw_beef', 1, 3)], { accent: '#f0f0f0', xp: 2, mob: true }),
          t('pig', 'Pig', '#f0a8a8', 4, -1, 12, [l('add', 'raw_porkchop', 1, 3)], { accent: '#d87a7a', xp: 2, mob: true }),
          t('chicken', 'Chicken', '#f0f0f0', 2, -1, 10, [l('add', 'feather', 0, 2), l('none', 'raw_chicken')], { accent: '#d83a2a', xp: 2, mob: true }),
          zombie(22, NIGHT),
          skeleton(18, NIGHT),
          spider(18, NIGHT),
          creeper(14, NIGHT),
          enderman(6, NIGHT),
        ],
      },
      {
        // So dark that monsters roam all day: the place to farm gunpowder for TNT (Looting helps).
        id: 'dark_forest',
        name: 'Dark Forest',
        minTier: 1,
        biome: true,
        targets: [
          creeper(40),
          t('witch', 'Witch', '#4a2a5a', 12, -1, 12, [l('add', 'gunpowder', 0, 2), l('add', 'redstone', 0, 2), l('add', 'glowstone_dust', 0, 2), l('add', 'stick', 0, 2), l('add', 'spider_eye', 0, 1)], {
            accent: '#3a8a3a',
            ...MOB(6, 40, 8),
          }),
          zombie(14),
          spider(12),
          t('mushroom', 'Giant Mushroom', '#b83a2a', 6, -1, 6, [d('log', 1, 2)], { accent: '#f0f0f0', tool: 'axe' }),
        ],
      },
    ],
  },
  {
    id: 'fishing',
    name: 'Fishing',
    tool: 'rod',
    zones: [
      {
        id: 'river',
        name: 'River',
        minTier: 0,
        targets: [
          t('fish', 'Fish', '#7aa0b8', 6, 0, 64, [d('fish')], { xp: 2 }),
          t('boot', 'Old Boot', '#6a4a2a', 6, 0, 8, [d('leather')]),
          t('tangle', 'Tangled Line', '#d8d8d8', 6, 0, 8, [d('string', 1, 2)]),
          t('driftwood', 'Driftwood', '#8a6a3a', 6, 0, 8, [d('stick', 2, 4)]),
          t('ink', 'Ink Squid', '#2a2a4a', 8, 0, 6, [d('fish', 1, 2)]),
          t('treasure', 'Sunken Treasure', '#d8a83a', 12, 0, 4, [d('iron_ingot', 1, 3), d('gold_ingot', 1, 2, 400), d('enchanted_book', 1, 1, 150)]),
          t('chest', 'Sunken Chest', '#7a5230', 16, 0, 2, [d('diamond', 1, 1), d('ender_pearl', 1, 1, 300)]),
        ],
      },
    ],
  },
  {
    id: 'nether',
    name: 'Nether',
    tool: 'pickaxe',
    unlock: 'nether',
    lockedHint: 'Build a Nether Portal: 10 Obsidian and a Flint and Steel.',
    zones: [
      {
        id: 'wastes',
        name: 'Nether Wastes',
        minTier: 0,
        targets: [
          t('netherrack', 'Netherrack', '#7a2a2a', 3, 0, 46, [d('netherrack')]),
          t('quartz_ore', 'Nether Quartz Ore', '#7a2a2a', 14, 0, 16, [f('ore', 'nether_quartz', 1, 2)], { accent: '#ece6dc', ...ORE(3) }),
          t('glowstone', 'Glowstone', '#f6d26a', 3, -1, 10, [f('glowstone', 'glowstone_dust', 2, 4)]),
          t('soul_sand', 'Soul Sand', '#544034', 4, -1, 12, [d('soul_sand')], SHOVEL),
          t('blaze', 'Blaze', '#f0b020', 20, 1, 8, [d('blaze_rod', 0, 1)], { accent: '#f05a10', ...MOB(6, 30, 8, 10) }),
          t('wither_skeleton', 'Wither Skeleton', '#2a2a2a', 20, 2, 6, [d('coal', 0, 1), d('bone', 0, 2), l('rare', 'wither_skull', 1, 1, 80)], MOB(8, 20, 8)),
          t('wither', 'The Wither', '#1a1a1a', 300, 3, 30, [l('none', 'nether_star')], {
            accent: '#fafaf0',
            consumes: { item: 'wither_altar', n: 1 },
            ...MOB(10, 20, 12, 50),
          }),
        ],
      },
    ],
  },
];

export function getContext(id: string): GatherContext {
  const c = CONTEXTS.find((x) => x.id === id);
  if (!c) throw new Error(`Unknown context ${id}`);
  return c;
}
