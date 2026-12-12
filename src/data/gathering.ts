// Gathering contexts. Each click adds the tool's power to the current target's
// progress; finishing a target rolls its drops and costs 1 durability.
// Tiers: -1 bare hands, 0 wood, 1 stone, 2 iron, 3 diamond.
import type { Drop, GatherContext, GatherTarget } from '../core/types';

const d = (item: string, min = 1, max = min, chance = 1000): Drop => ({ item, min, max, chance });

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
/** An ore that gives experience and that Fortune multiplies. */
const ORE = (xp: number): Partial<GatherTarget> => ({ xp, fortune: true });
/**
 * A mob that fights back: half-hearts per hit, the chance per mille that a hit
 * lands each time you swing, and the experience it drops (vanilla: 5).
 */
const MOB = (damage: number, chance: number, xp = 5): Partial<GatherTarget> => ({ hostile: { damage, chance }, xp });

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
          // Dirt, sand and gravel dig fastest with a shovel (or a paxel).
          t('dirt', 'Dirt', '#7a5534', 3, -1, 30, [d('dirt')], SHOVEL),
          t('sand', 'Sand', '#dbd3a0', 3, -1, 22, [d('sand')], SHOVEL),
          t('gravel', 'Gravel', '#857f7c', 4, -1, 16, [d('gravel'), d('flint', 1, 1, 150)], SHOVEL),
          t('stone', 'Stone', STONE, 8, 0, 60, [d('cobblestone')]),
          t('coal_ore', 'Coal Ore', STONE, 14, 0, 18, [d('coal')], { accent: '#1a1a1a', ...ORE(1) }),
        ],
      },
      {
        id: 'caves',
        name: 'Caves',
        minTier: 1,
        targets: [
          t('stone', 'Stone', STONE, 8, 0, 36, [d('cobblestone')]),
          t('coal_ore', 'Coal Ore', STONE, 14, 0, 16, [d('coal')], { accent: '#1a1a1a', ...ORE(1) }),
          t('iron_ore', 'Iron Ore', STONE, 16, 1, 15, [d('iron_ore')], { accent: '#d8af93' }),
          t('copper_ore', 'Copper Ore', STONE, 16, 1, 12, [d('copper_ore')], { accent: '#d9773a' }),
          t('tin_ore', 'Tin Ore', STONE, 16, 1, 10, [d('tin_ore')], { accent: '#d6dde2' }),
          t('osmium_ore', 'Osmium Ore', STONE, 16, 1, 10, [d('osmium_ore')], { accent: '#9ab5d6' }),
          // ICBM sulfur ore. Saltpeter as a bonus drop is a game assumption.
          t('sulfur_ore', 'Sulfur Ore', STONE, 16, 1, 10, [d('sulfur', 2, 4), d('saltpeter', 1, 2, 700)], { accent: '#e8d83a' }),
          t('lapis_ore', 'Lapis Ore', STONE, 16, 1, 4, [d('lapis', 4, 8)], { accent: '#2346a8', ...ORE(3) }),
          t('redstone_ore', 'Redstone Ore', STONE, 16, 2, 6, [d('redstone', 4, 5)], { accent: '#c41a1a', ...ORE(3) }),
        ],
      },
      {
        id: 'deep',
        name: 'Deep Layers',
        minTier: 2,
        targets: [
          t('deepslate', 'Deep Stone', '#5a5a60', 10, 0, 26, [d('cobblestone')]),
          t('iron_ore', 'Iron Ore', STONE, 16, 1, 9, [d('iron_ore')], { accent: '#d8af93' }),
          t('redstone_ore', 'Redstone Ore', STONE, 16, 2, 12, [d('redstone', 4, 5)], { accent: '#c41a1a', ...ORE(3) }),
          t('gold_ore', 'Gold Ore', STONE, 16, 2, 8, [d('gold_ore')], { accent: '#f5d63a' }),
          t('diamond_ore', 'Diamond Ore', STONE, 20, 2, 4, [d('diamond')], { accent: '#5ee0d8', ...ORE(5) }),
          t('emerald_ore', 'Emerald Ore', STONE, 20, 2, 1, [d('emerald')], { accent: '#2fc760', ...ORE(5) }),
          t('uranium_ore', 'Uranium Ore', '#5d6b55', 24, 3, 5, [d('uranium_ore')], { accent: '#7cf04a' }),
          t('obsidian', 'Obsidian', '#1e1430', 160, 3, 5, [d('obsidian')], { accent: '#4a2f7a' }),
          t('lava_pool', 'Lava Pool', '#f05a10', 4, 2, 6, [d('lava_bucket')], {
            accent: '#ffb030',
            consumes: { item: 'bucket', n: 1 },
          }),
        ],
      },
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
          t('oak', 'Oak Tree', '#6b5030', 10, -1, 50, [d('log', 2, 3), d('sapling', 1, 1, 300), d('apple', 1, 1, 50)], {
            accent: '#4f8f2f',
          }),
          t('grass', 'Tall Grass', '#5aa83a', 1, -1, 22, [d('seeds', 1, 1, 500)], { tool: 'axe' }),
          t('sugar_cane', 'Sugar Cane', '#8fd06a', 2, -1, 14, [d('sugar_cane', 1, 3)]),
          t('wheat', 'Wild Wheat', '#d8c25a', 2, -1, 10, [d('wheat', 1, 2), d('seeds', 0, 1)]),
        ],
      },
      {
        id: 'taiga',
        name: 'Snowy Taiga',
        minTier: 0,
        targets: [
          t('spruce', 'Spruce Tree', '#4a3820', 12, -1, 45, [d('log', 2, 4), d('sapling', 1, 1, 250)], { accent: '#2f5f3f' }),
          t('snow', 'Snow Drift', '#eef4fb', 2, -1, 30, [d('snowball', 2, 4)], SHOVEL),
          t('ice', 'Ice', '#9cc4f4', 6, 0, 20, [d('ice')]),
        ],
      },
      {
        // Lots of sand for TNT and glass. A compass shows the way.
        id: 'desert',
        name: 'Desert',
        minTier: -1,
        needs: 'compass',
        needsHint: 'Keep a Compass (4 iron + redstone) in storage to find the Desert.',
        targets: [
          t('dune', 'Sand Dune', '#e3d7a0', 3, -1, 60, [d('sand', 2, 4)], SHOVEL),
          t('red_sand', 'Sandy Gravel', '#c9a070', 4, -1, 10, [d('sand', 1, 2), d('gravel', 1, 1), d('flint', 1, 1, 200)], SHOVEL),
          t('cactus', 'Cactus', '#3a8a3a', 3, -1, 16, [d('cactus', 1, 3)], { accent: '#2a6a2a', hostile: { damage: 1, chance: 15 } }),
          t('dead_bush', 'Dead Bush', '#9a7a4a', 1, -1, 10, [d('stick', 0, 2)]),
          t('husk', 'Desert Zombie', '#a8945a', 8, -1, 8, [d('rotten_flesh', 0, 2), d('sand', 0, 2)], { tool: 'sword', ...MOB(3, 15) }),
          // Desert temples hide TNT and gunpowder under the floor, as in vanilla.
          t('desert_temple', 'Desert Temple', '#d8c48a', 30, 0, 3, [d('gunpowder', 2, 6), d('tnt', 1, 2, 500), d('gold_ingot', 1, 3, 500), d('diamond', 1, 1, 150), d('bone', 1, 3), d('emerald', 1, 1, 100)], {
            tool: 'pickaxe',
            accent: '#c47a3a',
            xp: 5,
          }),
        ],
      },
    ],
  },
  {
    id: 'hunting',
    name: 'Hunting',
    tool: 'sword',
    zones: [
      {
        id: 'night',
        name: 'Night Fields',
        minTier: -1,
        targets: [
          t('zombie', 'Zombie', '#3a7a3a', 8, -1, 22, [d('rotten_flesh', 0, 2)], MOB(3, 15)),
          t('skeleton', 'Skeleton', '#d8d8d0', 8, -1, 18, [d('bone', 0, 2), d('arrow', 0, 2)], MOB(3, 18)),
          t('spider', 'Spider', '#3a2a2a', 7, -1, 18, [d('string', 0, 2), d('spider_eye', 1, 1, 330)], { accent: '#c41a1a', ...MOB(2, 15) }),
          t('creeper', 'Creeper', '#4ab83a', 8, -1, 14, [d('gunpowder', 0, 2)], MOB(10, 6)),
          t('cow', 'Cow', '#4a3a2a', 4, -1, 14, [d('leather', 0, 2), d('raw_beef', 1, 3)], { accent: '#f0f0f0', xp: 2 }),
          t('chicken', 'Chicken', '#f0f0f0', 2, -1, 10, [d('feather', 0, 2), d('raw_chicken', 1, 1)], { accent: '#d83a2a', xp: 2 }),
          t('enderman', 'Enderman', '#1a1a1a', 16, 1, 6, [d('ender_pearl', 1, 1, 500)], { accent: '#c43ad8', ...MOB(7, 15) }),
        ],
      },
      {
        // Where creepers gather: the place to farm gunpowder for TNT (Looting helps).
        id: 'dark_forest',
        name: 'Dark Forest',
        minTier: 1,
        targets: [
          t('creeper', 'Creeper', '#4ab83a', 8, -1, 40, [d('gunpowder', 0, 2)], MOB(10, 6)),
          t('witch', 'Witch', '#4a2a5a', 12, -1, 12, [d('gunpowder', 0, 2), d('redstone', 0, 2), d('glowstone_dust', 0, 2), d('stick', 0, 2), d('spider_eye', 0, 1)], {
            accent: '#3a8a3a',
            ...MOB(4, 20),
          }),
          t('zombie', 'Zombie', '#3a7a3a', 8, -1, 14, [d('rotten_flesh', 0, 2)], MOB(3, 15)),
          t('spider', 'Spider', '#3a2a2a', 7, -1, 12, [d('string', 0, 2), d('spider_eye', 1, 1, 330)], { accent: '#c41a1a', ...MOB(2, 15) }),
          t('mushroom', 'Giant Mushroom', '#b83a2a', 6, -1, 6, [d('log', 1, 2)], { accent: '#f0f0f0' }),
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
          t('treasure', 'Sunken Treasure', '#d8a83a', 12, 0, 4, [d('iron_ingot', 1, 3), d('gold_ingot', 1, 2, 400)]),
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
          t('quartz_ore', 'Nether Quartz Ore', '#7a2a2a', 14, 0, 16, [d('nether_quartz', 1, 2)], { accent: '#ece6dc', ...ORE(3) }),
          t('glowstone', 'Glowstone', '#f6d26a', 3, -1, 10, [d('glowstone_dust', 2, 4)]),
          t('soul_sand', 'Soul Sand', '#544034', 4, -1, 12, [d('soul_sand')], SHOVEL),
          t('blaze', 'Blaze', '#f0b020', 20, 1, 8, [d('blaze_rod', 1, 1, 600)], { tool: 'sword', accent: '#f05a10', ...MOB(5, 20, 10) }),
          t('wither_skeleton', 'Wither Skeleton', '#2a2a2a', 20, 2, 6, [d('coal', 0, 1), d('bone', 0, 2), d('wither_skull', 1, 1, 80)], {
            tool: 'sword',
            ...MOB(8, 20),
          }),
          t('wither', 'The Wither', '#1a1a1a', 300, 3, 30, [d('nether_star')], {
            tool: 'sword',
            accent: '#fafaf0',
            consumes: { item: 'wither_altar', n: 1 },
            ...MOB(8, 30, 50),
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
