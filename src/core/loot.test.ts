// Fortune and Looting against vanilla 1.7.10's odds, measured by actually
// breaking and killing things with every tool that should count.
import { describe, expect, it } from 'vitest';
import { CONTEXTS } from '../data/gathering';
import { applyAction } from './game';
import { createState, type GameState } from './state';
import type { ContextId, GatherTarget, ToolKind } from './types';

const N = 3000;

function find(id: string): { ctx: ContextId; zone: string; t: GatherTarget } {
  for (const c of CONTEXTS) for (const z of c.zones) for (const t of z.targets) if (t.id === id && !z.temporary) return { ctx: c.id, zone: z.id, t };
  throw new Error(id);
}

/** Average drops per finished target. */
function average(id: string, gear: GameState['equipped']): Record<string, number> {
  const { ctx, zone, t } = find(id);
  const s = createState(7);
  s.biomes![`${ctx}:${zone}`] = true;
  s.unlocks['nether'] = true;
  // Some monsters live where you need a pickaxe to get in.
  s.equipped = t.mob ? { pickaxe: { item: 'diamond_pickaxe', damage: 0 }, ...gear } : gear;
  s.tick = 4000; // night, so monsters are out
  for (let i = 0; i < N; i++) {
    for (const slot of Object.values(s.equipped)) slot!.damage = 0;
    Object.assign(s.player, { hp: 20, food: 20, dead: 0 });
    if (t.consumes) s.inv[t.consumes.item] = 1;
    s.finds = {};
    s.gather[ctx] = { zone, target: id, progress: t.hardness };
    applyAction(s, { t: 'click', ctx });
  }
  return Object.fromEntries(Object.entries(s.inv).map(([k, n]) => [k, n / N]));
}

const ITEM: Partial<Record<ToolKind, string>> = { pickaxe: 'diamond_pickaxe', shovel: 'diamond_shovel', axe: 'diamond_axe', paxel: 'steel_paxel', sword: 'diamond_sword' };
const holding = (kind: ToolKind, ench: Record<string, number>): GameState['equipped'] => ({ [kind]: { item: ITEM[kind]!, damage: 0, ench } });
const near = (got: number | undefined, want: number) => {
  expect(got ?? 0).toBeGreaterThan(want * 0.93 - 0.01);
  expect(got ?? 0).toBeLessThan(want * 1.07 + 0.01);
};

/** Vanilla's average ×1.33, ×1.75, ×2.2 for ores that drop their item. */
const ORE = [1, 4 / 3, 7 / 4, 11 / 5];

describe('Fortune', () => {
  const cases: Array<[string, ToolKind, string, number[]]> = [
    ['coal_ore', 'pickaxe', 'coal', ORE],
    ['diamond_ore', 'pickaxe', 'diamond', ORE],
    ['emerald_ore', 'pickaxe', 'emerald', ORE],
    ['lapis_ore', 'pickaxe', 'lapis', ORE.map((x) => x * 6)],
    ['quartz_ore', 'pickaxe', 'nether_quartz', ORE.map((x) => x * 1.5)],
    ['sulfur_ore', 'pickaxe', 'sulfur', ORE.map((x) => x * 3)],
    ['redstone_ore', 'pickaxe', 'redstone', [4.5, 5, 5.5, 6]],
    ['glowstone', 'pickaxe', 'glowstone_dust', [3, 20 / 6, 32 / 9, 11 / 3]],
    // Ores you smelt drop themselves, whatever the level.
    ...['iron_ore', 'gold_ore', 'copper_ore', 'tin_ore', 'osmium_ore', 'uranium_ore'].map((o): [string, ToolKind, string, number[]] => [o, 'pickaxe', o, [1, 1, 1, 1]]),
    ['gravel', 'shovel', 'flint', [0.15, 0.214, 0.375, 1]],
    ['river_gravel', 'shovel', 'flint', [0.2, 0.285, 0.5, 1]],
    ['gravel', 'shovel', 'gravel', [0.85, 0.786, 0.625, 0]],
    ['dirt', 'shovel', 'dirt', [1, 1, 1, 1]],
    ['clay', 'shovel', 'clay_ball', [4, 4, 4, 4]],
    ['oak', 'axe', 'sapling', [0.3, 0.375, 0.5, 0.6]],
    ['oak', 'axe', 'log', [2.5, 2.5, 2.5, 2.5]],
    ['grass', 'axe', 'seeds', [0.5, 1, 1.5, 2]],
    ['wheat', 'axe', 'seeds', [0.5, 1.033, 1.567, 2.1]],
    ['melon', 'axe', 'melon_slice', [5, 5.5, 5.95, 6.35]],
  ];
  it.each(cases)('%s with a %s: %s', (target, kind, item, want) => {
    want.forEach((avg, level) => {
      near(average(target, holding(kind, { fortune: level }))[item], avg);
      near(average(target, holding('paxel', { fortune: level }))[item], avg);
    });
  });

  it('a Fortune paxel is not overruled by a plain tool of the same kind', () => {
    for (const [target, kind, item, avg] of [['coal_ore', 'pickaxe', 'coal', 2.2], ['gravel', 'shovel', 'flint', 1], ['oak', 'axe', 'sapling', 0.6]] as const) {
      near(average(target, { ...holding('paxel', { fortune: 3 }), ...holding(kind, {}) })[item], avg);
      near(average(target, { ...holding('paxel', {}), ...holding(kind, { fortune: 3 }) })[item], avg);
    }
  });

  it('does nothing for mobs, and Looting nothing for blocks', () => {
    near(average('cow', { ...holding('sword', {}), ...holding('paxel', { fortune: 3 }) })['raw_beef'], 2);
    near(average('coal_ore', { ...holding('pickaxe', {}), ...holding('sword', { looting: 3 }) })['coal'], 1);
  });
});

describe('Looting', () => {
  const cases: Array<[string, string, number[]]> = [
    // Animals
    ['cow', 'raw_beef', [2, 2.5, 3, 3.5]],
    ['cow', 'leather', [1, 1.5, 2, 2.5]],
    ['pig', 'raw_porkchop', [2, 2.5, 3, 3.5]],
    ['chicken', 'feather', [1, 1.5, 2, 2.5]],
    ['chicken', 'raw_chicken', [1, 1, 1, 1]],
    // Monsters
    ['zombie', 'rotten_flesh', [1, 1.5, 2, 2.5]],
    ['skeleton', 'bone', [1, 1.5, 2, 2.5]],
    ['skeleton', 'arrow', [1, 1.5, 2, 2.5]],
    ['spider', 'string', [1, 1.5, 2, 2.5]],
    ['spider', 'spider_eye', [1 / 3, 2 / 3, 7 / 9, 5 / 6]],
    ['creeper', 'gunpowder', [1, 1.5, 2, 2.5]],
    ['enderman', 'ender_pearl', [0.5, 1, 1.5, 2]],
    ['blaze', 'blaze_rod', [0.5, 1, 1.5, 2]],
  ];
  it.each(cases)('%s: %s', (target, item, want) => {
    want.forEach((avg, level) => near(average(target, holding('sword', { looting: level }))[item], avg));
  });

  it('makes rare drops likelier, not bigger', () => {
    const skulls = [0, 1, 2, 3].map((looting) => average('wither_skeleton', holding('sword', { looting }))['wither_skull'] ?? 0);
    expect(skulls[0]).toBeGreaterThan(0.06);
    expect(skulls[3]).toBeGreaterThan(skulls[0]!);
    expect(skulls[3]).toBeLessThan(0.16);
    expect(average('wither', holding('sword', { looting: 3, sharpness: 5 }))['nether_star'] ?? 0).toBeLessThanOrEqual(1);
  });
});
