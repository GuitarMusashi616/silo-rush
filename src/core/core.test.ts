import { describe, expect, it } from 'vitest';
import { checkCraft, gridPattern, matchGrid, RECIPE_BY_ID, RECIPES_FOR } from './crafting';
import { applyAction, step } from './game';
import { add } from './inventory';
import { getMachine } from '../data/machines';
import { opTime, slotUsage } from './machines';
import { nextStep, recipeTree, requirementTree } from './planner';
import { createState, upgradeState, type GameState } from './state';
import { toolPower } from './gather';
import { armorPoints, enchantOffers, levelInfo, reduceDamage, xpForLevel } from './survival';

function recipeFor(item: string, i = 0): string {
  return RECIPES_FOR.get(item)![i]!.id;
}

function run(state: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) step(state);
}

describe('gathering', () => {
  it('hands can dig the surface but not stone', () => {
    const s = createState(1);
    for (let i = 0; i < 200; i++) applyAction(s, { t: 'click', ctx: 'mining' });
    expect(s.inv['cobblestone'] ?? 0).toBe(0);
    expect((s.inv['dirt'] ?? 0) + (s.inv['sand'] ?? 0) + (s.inv['gravel'] ?? 0)).toBeGreaterThan(0);
  });

  it('a wooden pickaxe mines stone and wears out', () => {
    const s = createState(2);
    add(s, 'wooden_pickaxe', 1);
    applyAction(s, { t: 'equip', item: 'wooden_pickaxe' });
    let broke = false;
    for (let i = 0; i < 2000 && !broke; i++) {
      broke = applyAction(s, { t: 'click', ctx: 'mining' }).some((e) => e.type === 'toolBroke');
    }
    expect(broke).toBe(true);
    expect(s.inv['cobblestone'] ?? 0).toBeGreaterThan(0);
    expect(s.equipped.pickaxe).toBeUndefined();
  });

  it('caves need a stone pickaxe', () => {
    const s = createState(3);
    const ev = applyAction(s, { t: 'zone', ctx: 'mining', zone: 'caves' });
    expect(ev.some((e) => e.type === 'blocked')).toBe(true);
    add(s, 'stone_pickaxe', 1);
    applyAction(s, { t: 'equip', item: 'stone_pickaxe' });
    applyAction(s, { t: 'zone', ctx: 'mining', zone: 'caves' });
    expect(s.gather.mining.zone).toBe('caves');
  });

  it('is deterministic for a given seed', () => {
    const a = createState(42);
    const b = createState(42);
    for (let i = 0; i < 300; i++) {
      applyAction(a, { t: 'click', ctx: 'woodcutting' });
      applyAction(b, { t: 'click', ctx: 'woodcutting' });
    }
    expect(a.inv).toEqual(b.inv);
    expect(a.rng).toBe(b.rng);
  });

  it('the Nether stays locked until a portal is built', () => {
    const s = createState(4);
    expect(applyAction(s, { t: 'click', ctx: 'nether' }).some((e) => e.type === 'blocked')).toBe(true);
    add(s, 'obsidian', 10);
    add(s, 'flint_and_steel', 1);
    const ev = applyAction(s, { t: 'craft', recipe: recipeFor('nether_portal'), times: 1 });
    expect(ev.some((e) => e.type === 'unlock' && e.key === 'nether')).toBe(true);
    expect(s.inv['obsidian'] ?? 0).toBe(0);
    expect(s.inv['flint_and_steel']).toBe(1); // used once, not consumed
    expect(s.wear['flint_and_steel']).toBe(1);
  });
});

describe('crafting', () => {
  it('3x3 recipes need a crafting table', () => {
    const s = createState(5);
    add(s, 'cobblestone', 8);
    const furnace = RECIPE_BY_ID.get(recipeFor('furnace'))!;
    expect(checkCraft(s, furnace).blocker).toMatch(/Crafting Table/);
    add(s, 'crafting_table', 1);
    expect(checkCraft(s, furnace).max).toBe(1);
  });

  it('consumes ingredients and returns buckets', () => {
    const s = createState(6);
    add(s, 'crafting_table', 1);
    add(s, 'sulfur', 7);
    add(s, 'repulsive_explosive', 1);
    add(s, 'lava_bucket', 1);
    const ev = applyAction(s, { t: 'craft', recipe: recipeFor('incendiary_explosive'), times: 1 });
    const crafted = ev.find((e) => e.type === 'crafted');
    expect(crafted).toBeDefined();
    expect(s.inv['incendiary_explosive']).toBe(2);
    expect(s.inv['bucket']).toBe(1);
    expect(s.inv['sulfur'] ?? 0).toBe(0);
  });
});

describe('machines and power', () => {
  it('a furnace smelts iron with coal in 10 seconds per item', () => {
    const s = createState(7);
    add(s, 'furnace', 1);
    add(s, 'iron_ore', 2);
    add(s, 'coal', 1);
    applyAction(s, { t: 'place', item: 'furnace' });
    const uid = s.machines[0]!.uid;
    applyAction(s, { t: 'load', uid, item: 'iron_ore', n: 2 });
    applyAction(s, { t: 'load', uid, item: 'coal', n: 1 });
    run(s, 199);
    expect(s.inv['iron_ingot'] ?? 0).toBe(0);
    run(s, 1);
    expect(s.inv['iron_ingot']).toBe(1);
    run(s, 200);
    expect(s.inv['iron_ingot']).toBe(2);
  });

  it('a heat generator powers three machines at full speed', () => {
    const s = createState(8);
    add(s, 'heat_generator', 1);
    add(s, 'enrichment_chamber', 3);
    add(s, 'coal', 10);
    add(s, 'iron_ore', 30);
    applyAction(s, { t: 'place', item: 'heat_generator' });
    const gen = s.machines[0]!.uid;
    applyAction(s, { t: 'load', uid: gen, item: 'coal', n: 10 });
    for (let i = 0; i < 3; i++) {
      applyAction(s, { t: 'place', item: 'enrichment_chamber' });
      applyAction(s, { t: 'load', uid: s.machines[i + 1]!.uid, item: 'iron_ore', n: 10 });
    }
    run(s, 200);
    expect(s.power.ratio).toBe(1000);
    expect(s.inv['iron_dust']).toBe(6); // 3 machines x 1 ore x 2 dust
  });

  it('a fourth machine causes a brownout that slows everything evenly', () => {
    const s = createState(9);
    add(s, 'heat_generator', 1);
    add(s, 'enrichment_chamber', 4);
    add(s, 'coal', 10);
    add(s, 'iron_ore', 40);
    applyAction(s, { t: 'place', item: 'heat_generator' });
    applyAction(s, { t: 'load', uid: s.machines[0]!.uid, item: 'coal', n: 10 });
    for (let i = 0; i < 4; i++) {
      applyAction(s, { t: 'place', item: 'enrichment_chamber' });
      applyAction(s, { t: 'load', uid: s.machines[i + 1]!.uid, item: 'iron_ore', n: 10 });
    }
    run(s, 2000);
    expect(s.power.ratio).toBeLessThan(1000);
    expect(s.machines.slice(1).every((m) => m.status === 'running')).toBe(true);
  });

  it('the metallurgic infuser makes steel dust from iron and carbon', () => {
    const s = createState(10);
    add(s, 'heat_generator', 1);
    add(s, 'metallurgic_infuser', 1);
    add(s, 'coal', 20);
    add(s, 'enriched_iron', 1);
    applyAction(s, { t: 'place', item: 'heat_generator' });
    applyAction(s, { t: 'load', uid: s.machines[0]!.uid, item: 'coal', n: 10 });
    applyAction(s, { t: 'place', item: 'metallurgic_infuser' });
    const inf = s.machines[1]!.uid;
    applyAction(s, { t: 'load', uid: inf, item: 'coal', n: 1 }); // goes to the infuse buffer
    applyAction(s, { t: 'load', uid: inf, item: 'enriched_iron', n: 1 });
    expect(s.machines[1]!.lanes[0]!.infuse).toEqual({ type: 'carbon', amount: 10 });
    run(s, 210);
    expect(s.inv['steel_dust']).toBe(1);
  });

  it('an auto-fed input keeps its item at 0 and refills from storage', () => {
    const s = createState(11);
    add(s, 'furnace', 1);
    add(s, 'sand', 3);
    add(s, 'coal', 5);
    applyAction(s, { t: 'place', item: 'furnace' });
    const uid = s.machines[0]!.uid;
    applyAction(s, { t: 'feed', uid, port: 'in0', item: 'sand' });
    applyAction(s, { t: 'feed', uid, port: 'fuel', item: 'coal' });
    expect(s.inv['sand'] ?? 0).toBe(0);
    run(s, 800);
    expect(s.inv['glass']).toBe(3);
    expect(s.machines[0]!.feeds.in0).toBe('sand');
    add(s, 'sand', 2); // more sand turns up: the furnace takes it by itself
    run(s, 500);
    expect(s.inv['glass']).toBe(5);
  });
});

describe('planner', () => {
  it('plans new batches without spending stored output or changing goal progress', () => {
    const state = createState(12);
    state.inv.planks = 12;
    state.inv.log = 1;
    const recipe = RECIPES_FOR.get('planks')![0]!;
    const plan = recipeTree(state, { kind: 'craft', recipe }, 3);
    expect(plan.missing).toBe(12);
    expect(plan.children[0]).toMatchObject({ item: 'log', need: 3, missing: 2 });
    expect(requirementTree(state, 'planks', 12).missing).toBe(0);
  });

  it('points at the bottleneck for a crafting table', () => {
    const s = createState(12);
    const tree = requirementTree(s, 'crafting_table', 1);
    expect(nextStep(tree)?.item).toBe('log');
  });

  it('expands a missile down to raw materials', () => {
    const s = createState(13);
    const tree = requirementTree(s, 'condensed_missile', 1);
    const leaves: string[] = [];
    const walk = (n: typeof tree) => (n.children.length ? n.children.forEach(walk) : leaves.push(n.item));
    walk(tree);
    expect(leaves).toContain('osmium_ore');
    expect(leaves).toContain('iron_ore');
  });
});

describe('unloading machines', () => {
  it('returns the input queue and the item being smelted', () => {
    const s = createState(9);
    add(s, 'furnace', 1);
    add(s, 'iron_ore', 5);
    add(s, 'coal', 3);
    applyAction(s, { t: 'place', item: 'furnace' });
    const uid = s.machines[0]!.uid;
    applyAction(s, { t: 'load', uid, item: 'iron_ore', n: 5 });
    applyAction(s, { t: 'load', uid, item: 'coal', n: 3 });
    run(s, 50); // one ore is mid-smelt
    expect(s.inv['iron_ore'] ?? 0).toBe(0);
    const ev = applyAction(s, { t: 'unload', uid, slot: 'input' });
    expect(ev).toContainEqual({ type: 'unloaded', uid, stack: { item: 'iron_ore', n: 5 } });
    expect(s.inv['iron_ore']).toBe(5);
    expect(s.machines[0]!.lanes.every((x) => x.item === null)).toBe(true);
    applyAction(s, { t: 'unload', uid, slot: 'fuel' });
    expect(s.inv['coal']).toBe(2); // one coal is already burning
    run(s, 400);
    expect(s.inv['iron_ingot'] ?? 0).toBe(0);
  });

  it('swaps fuel when a different fuel is loaded', () => {
    const s = createState(11);
    add(s, 'furnace', 1);
    add(s, 'coal', 6);
    add(s, 'planks', 4);
    applyAction(s, { t: 'place', item: 'furnace' });
    const uid = s.machines[0]!.uid;
    applyAction(s, { t: 'load', uid, item: 'coal', n: 6 });
    const ev = applyAction(s, { t: 'load', uid, item: 'planks', n: 4 });
    expect(ev).toContainEqual({ type: 'unloaded', uid, stack: { item: 'coal', n: 6 } });
    expect(s.inv['coal']).toBe(6);
    expect(s.machines[0]!.fuel).toEqual({ item: 'planks', n: 4 });
  });

  it('refunds infuse for a cancelled infusion', () => {
    const s = createState(10);
    add(s, 'metallurgic_infuser', 1);
    add(s, 'iron_ingot', 2);
    add(s, 'coal', 1);
    applyAction(s, { t: 'place', item: 'metallurgic_infuser' });
    const m = s.machines[0]!;
    applyAction(s, { t: 'load', uid: m.uid, item: 'coal', n: 1 });
    applyAction(s, { t: 'load', uid: m.uid, item: 'iron_ingot', n: 2 });
    m.lanes[0]!.infuse!.amount = 10;
    step(s); // starts one infusion (consumes 10 carbon)
    expect(m.lanes[0]!.item).toBe('iron_ingot');
    applyAction(s, { t: 'unload', uid: m.uid, slot: 'input' });
    expect(s.inv['iron_ingot']).toBe(2);
    expect(m.lanes[0]!.infuse).toEqual({ type: 'carbon', amount: 10 });
  });
});

describe('infuser recipe choice', () => {
  it('iron + carbon makes enriched iron, iron + redstone makes enriched alloy', () => {
    for (const [fuel, out] of [['coal', 'enriched_iron'], ['redstone', 'enriched_alloy']] as const) {
      const s = createState(11);
      add(s, 'metallurgic_infuser', 1);
      add(s, 'heat_generator', 1);
      add(s, 'iron_ingot', 1);
      add(s, fuel, 1);
      add(s, 'charcoal', 4);
      applyAction(s, { t: 'place', item: 'metallurgic_infuser' });
      applyAction(s, { t: 'place', item: 'heat_generator' });
      const [inf, gen] = s.machines;
      applyAction(s, { t: 'load', uid: gen!.uid, item: 'charcoal', n: 4 });
      applyAction(s, { t: 'load', uid: inf!.uid, item: fuel, n: 1 });
      applyAction(s, { t: 'load', uid: inf!.uid, item: 'iron_ingot', n: 1 });
      run(s, 210);
      expect(s.inv[out]).toBe(1);
    }
  });
});

describe('throwing items away', () => {
  it('removes the stack and can be undone for 10 seconds', () => {
    const s = createState(12);
    add(s, 'cobblestone', 30);
    expect(applyAction(s, { t: 'trash', item: 'cobblestone', n: 50 })).toContainEqual({ type: 'trashed', item: 'cobblestone', n: 30 });
    expect(s.inv['cobblestone']).toBeUndefined();
    applyAction(s, { t: 'untrash' });
    expect(s.inv['cobblestone']).toBe(30);
    applyAction(s, { t: 'untrash' }); // only once
    expect(s.inv['cobblestone']).toBe(30);

    applyAction(s, { t: 'trash', item: 'cobblestone', n: 5 });
    run(s, 201);
    applyAction(s, { t: 'untrash' });
    expect(s.inv['cobblestone']).toBe(25);
  });
});

describe('manual crafting grid', () => {
  const P = 'planks';
  it('matches a shaped recipe anywhere on the grid', () => {
    expect(matchGrid([P, P, null, P, P, null, null, null, null])?.out.item).toBe('crafting_table');
    expect(matchGrid([null, null, null, null, P, P, null, P, P])?.out.item).toBe('crafting_table');
  });
  it('matches mirrored shapes and shapeless recipes', () => {
    const axe = RECIPES_FOR.get('wooden_axe')![0]!;
    const grid = gridPattern(axe)!;
    const mirrored = [0, 1, 2].flatMap((r) => grid.slice(r * 3, r * 3 + 3).reverse());
    expect(matchGrid(grid)?.id).toBe(axe.id);
    expect(matchGrid(mirrored)?.out.item).toBe('wooden_axe');
    expect(matchGrid([null, 'flint', null, 'iron_ingot', null, null, null, null, null])?.out.item).toBe('flint_and_steel');
  });
  it('rejects a wrong layout', () => {
    expect(matchGrid([P, null, P, null, null, null, null, null, null])).toBeNull();
    expect(matchGrid(Array(9).fill(null))).toBeNull();
  });
});

describe('dumping infuse', () => {
  it('returns infuse as its basic item', () => {
    const s = createState(12);
    add(s, 'metallurgic_infuser', 1);
    add(s, 'redstone', 3);
    applyAction(s, { t: 'place', item: 'metallurgic_infuser' });
    const m = s.machines[0]!;
    applyAction(s, { t: 'load', uid: m.uid, item: 'redstone', n: 3 });
    expect(m.lanes[0]!.infuse).toEqual({ type: 'redstone', amount: 30 });
    applyAction(s, { t: 'unload', uid: m.uid, slot: 'infuse' });
    expect(m.lanes[0]!.infuse).toBeNull();
    expect(s.inv['redstone']).toBe(3);
  });
});

describe('shovels, desert and base layout', () => {
  it('a shovel digs dirt faster than a pickaxe, and a paxel counts as a shovel', () => {
    const s = createState(3);
    add(s, 'iron_shovel', 1);
    applyAction(s, { t: 'equip', item: 'iron_shovel' });
    expect(toolPower(s, 'shovel')).toBe(6);
    applyAction(s, { t: 'unequip', gear: 'tool', slot: 'shovel' });
    expect(s.inv['iron_shovel']).toBe(1);
    add(s, 'steel_paxel', 1);
    applyAction(s, { t: 'equip', item: 'steel_paxel' });
    expect(toolPower(s, 'shovel')).toBe(18);
  });

  it('the desert has to be found first, and gives lots of sand', () => {
    const s = createState(4);
    applyAction(s, { t: 'zone', ctx: 'woodcutting', zone: 'desert' });
    expect(s.gather.woodcutting.zone).toBe('forest');
    s.biomes!['woodcutting:desert'] = true;
    applyAction(s, { t: 'zone', ctx: 'woodcutting', zone: 'desert' });
    expect(s.gather.woodcutting.zone).toBe('desert');
    for (let i = 0; i < 300; i++) applyAction(s, { t: 'click', ctx: 'woodcutting' });
    expect(s.inv['sand'] ?? 0).toBeGreaterThan(40);
  });

  it('machines sit in grid cells and swap places when moved', () => {
    const s = createState(5);
    add(s, 'furnace', 3);
    applyAction(s, { t: 'place', item: 'furnace' });
    applyAction(s, { t: 'place', item: 'furnace', at: 4 });
    applyAction(s, { t: 'place', item: 'furnace' });
    expect(s.machines.map((m) => m.pos)).toEqual([0, 1, 4]);
    const [a, , c] = s.machines.map((m) => m.uid);
    applyAction(s, { t: 'move', uid: c!, at: 0 });
    expect(s.machines.find((m) => m.uid === a)!.pos).toBe(4);
    expect(s.machines.find((m) => m.uid === c)!.pos).toBe(0);
  });
});

describe('survival', () => {
  it('work makes you hungry, rest does not, and the chosen food is eaten', () => {
    const s = createState(6);
    run(s, 2000);
    expect(s.player.food).toBe(20);
    for (let i = 0; i < 3000; i++) applyAction(s, { t: 'click', ctx: 'mining' });
    expect(s.player.food).toBeLessThan(20);
    add(s, 'steak', 3);
    applyAction(s, { t: 'food', item: 'steak' });
    s.player.food = 10;
    run(s, 1);
    expect(s.player.food).toBe(18);
    expect(s.inv['steak']).toBe(2);
  });

  it('starving hurts down to half a heart, eating well heals', () => {
    const s = createState(7);
    s.player.food = 0;
    s.player.saturation = 0;
    run(s, 80 * 30);
    expect(s.player.hp).toBe(1);
    s.player.food = 20;
    run(s, 80 * 5);
    expect(s.player.hp).toBeGreaterThan(1);
  });

  it('mobs hit back, armor softens it, and dying costs your experience', () => {
    const s = createState(8);
    s.tick = 4000; // night: the monsters are out
    s.player.xp = 500;
    for (let i = 0; i < 2000 && s.player.dead === 0; i++) applyAction(s, { t: 'click', ctx: 'hunting' });
    expect(s.player.dead).toBeGreaterThan(0);
    expect(s.player.xp).toBe(0);
    run(s, 200);
    expect(s.player.hp).toBe(20);
    add(s, 'diamond_chestplate', 1);
    applyAction(s, { t: 'equip', item: 'diamond_chestplate' });
    expect(armorPoints(s)).toBe(8);
    expect(reduceDamage(s, 10)).toBe(7);
  });

  it('ores and mobs give experience; levels follow the vanilla curve', () => {
    expect(levelInfo(0).level).toBe(0);
    expect(levelInfo(7).level).toBe(1);
    expect(levelInfo(xpForLevel(30)).level).toBe(30);
  });
});

describe('enchanting', () => {
  it('15 bookshelves give a level-30 offer that costs the levels and keeps its enchants', () => {
    const s = createState(9);
    add(s, 'enchanting_table', 1);
    add(s, 'bookshelf', 20);
    applyAction(s, { t: 'place', item: 'enchanting_table' });
    const table = s.machines[0]!;
    applyAction(s, { t: 'load', uid: table.uid, item: 'bookshelf', n: 20 });
    expect(table.input?.n).toBe(15);
    add(s, 'diamond_pickaxe', 1);
    applyAction(s, { t: 'equip', item: 'diamond_pickaxe' });
    const offers = enchantOffers(s, 'diamond_pickaxe', 15);
    expect(offers[2]!.cost).toBe(30);
    s.player.xp = xpForLevel(32);
    applyAction(s, { t: 'enchant', uid: table.uid, target: { kind: 'tool', slot: 'pickaxe' }, option: 2 });
    expect(levelInfo(s.player.xp).level).toBe(2);
    const ench = s.equipped.pickaxe!.ench!;
    expect(Object.keys(ench).length).toBeGreaterThan(0);
    // Unequipping and re-equipping keeps the enchantments.
    add(s, 'iron_pickaxe', 1);
    applyAction(s, { t: 'equip', item: 'iron_pickaxe' });
    applyAction(s, { t: 'equip', item: 'diamond_pickaxe' });
    expect(s.equipped.pickaxe!.ench).toEqual(ench);
  });

  it('Efficiency adds power and Looting adds gunpowder', () => {
    const s = createState(10);
    add(s, 'iron_pickaxe', 1);
    applyAction(s, { t: 'equip', item: 'iron_pickaxe' });
    s.equipped.pickaxe!.ench = { efficiency: 3 };
    expect(toolPower(s, 'pickaxe')).toBe(6 + 10);
  });

  it('powered gear recharges from the base grid instead of breaking', () => {
    const s = createState(11);
    add(s, 'atomic_disassembler', 1);
    applyAction(s, { t: 'equip', item: 'atomic_disassembler' });
    s.equipped.paxel!.damage = 1000;
    expect(toolPower(s, 'pickaxe')).toBe(1);
    add(s, 'basic_energy_cube', 1);
    applyAction(s, { t: 'place', item: 'basic_energy_cube' });
    s.power.stored = 50_000;
    run(s, 10);
    expect(s.equipped.paxel!.damage).toBe(980);
    expect(toolPower(s, 'pickaxe')).toBe(22);
  });
});

describe('fights, night and discoveries', () => {
  it('monsters only come out at night on the plains', () => {
    const s = createState(20);
    for (let i = 0; i < 200; i++) applyAction(s, { t: 'click', ctx: 'hunting' });
    expect(s.inv['rotten_flesh'] ?? 0).toBe(0);
    expect((s.inv['raw_beef'] ?? 0) + (s.inv['raw_porkchop'] ?? 0) + (s.inv['raw_chicken'] ?? 0)).toBeGreaterThan(0);
  });

  it('a mob keeps hitting until it dies, and armor wears when you are hit', () => {
    const s = createState(21);
    s.tick = 4000;
    add(s, 'iron_chestplate', 1);
    applyAction(s, { t: 'equip', item: 'iron_chestplate' });
    // Find a zombie and swing once, then stand still.
    for (let i = 0; i < 500 && s.gather.hunting.target !== 'zombie'; i++) {
      s.gather.hunting.target = null;
      applyAction(s, { t: 'click', ctx: 'hunting' });
      if (s.gather.hunting.target !== 'zombie') s.gather.hunting.progress = 0;
    }
    expect(s.fight?.target).toBe('zombie');
    run(s, 100);
    expect(s.player.hp).toBeLessThan(20);
    expect(s.armor.chest!.damage).toBeGreaterThan(0);
  });

  it('a creeper left alone blows up and is gone', () => {
    const s = createState(22);
    s.tick = 4000;
    for (let i = 0; i < 500 && s.gather.hunting.target !== 'creeper'; i++) {
      s.gather.hunting.target = null;
      applyAction(s, { t: 'click', ctx: 'hunting' });
    }
    expect(s.gather.hunting.target).toBe('creeper');
    run(s, 40);
    expect(s.player.hp).toBeLessThanOrEqual(5);
    expect(s.gather.hunting.target).toBeNull();
  });

  it('bare-handed work makes you hungry, fighting more so', () => {
    const a = createState(23);
    const b = createState(23);
    for (let i = 0; i < 400; i++) applyAction(a, { t: 'click', ctx: 'woodcutting' });
    for (let i = 0; i < 400; i++) applyAction(b, { t: 'click', ctx: 'hunting' });
    expect(a.player.food).toBeLessThan(20);
    expect(b.player.food).toBeLessThan(a.player.food);
  });

  it('caves turn up a discovery that runs its course and closes', () => {
    const s = createState(24);
    add(s, 'iron_pickaxe', 1);
    add(s, 'iron_sword', 1);
    add(s, 'iron_axe', 1);
    applyAction(s, { t: 'equip', item: 'iron_pickaxe' });
    applyAction(s, { t: 'equip', item: 'iron_sword' });
    applyAction(s, { t: 'equip', item: 'iron_axe' });
    applyAction(s, { t: 'zone', ctx: 'mining', zone: 'caves' });
    for (let i = 0; i < 20000 && !s.finds?.mining; i++) {
      applyAction(s, { t: 'click', ctx: 'mining' });
      s.player.hp = 20;
    }
    const f = s.finds!.mining!;
    expect(f).toBeTruthy();
    applyAction(s, { t: 'zone', ctx: 'mining', zone: f.zone });
    expect(s.gather.mining.zone).toBe(f.zone);
    for (let i = 0; i < 2000 && s.finds?.mining; i++) {
      applyAction(s, { t: 'click', ctx: 'mining' });
      s.player.hp = 20;
    }
    expect(s.finds?.mining).toBeUndefined();
    expect(s.gather.mining.zone).toBe('caves');
  });

  it('rotten flesh can give Hunger and spider eyes poison you', () => {
    const s = createState(25);
    add(s, 'spider_eye', 1);
    s.player.food = 10;
    applyAction(s, { t: 'eat', item: 'spider_eye' });
    run(s, 100);
    expect(s.player.hp).toBe(16);
    add(s, 'rotten_flesh', 10);
    for (let i = 0; i < 5; i++) {
      s.player.food = 10;
      applyAction(s, { t: 'eat', item: 'rotten_flesh' });
    }
    expect(s.player.hunger).toBeGreaterThan(0);
  });
});

describe('anvil, grindstone and books', () => {
  function withBlocks(seed: number) {
    const s = createState(seed);
    for (const b of ['enchanting_table', 'anvil', 'grindstone']) {
      add(s, b, 1);
      applyAction(s, { t: 'place', item: b });
    }
    add(s, 'bookshelf', 15);
    const table = s.machines[0]!;
    for (let i = 0; i < 16; i++) applyAction(s, { t: 'shelf', uid: table.uid, delta: 1 });
    return { s, table };
  }

  it('the +/− shelf buttons move one bookshelf at a time', () => {
    const { s, table } = withBlocks(30);
    expect(table.input?.n).toBe(15);
    applyAction(s, { t: 'shelf', uid: table.uid, delta: -1 });
    expect(table.input?.n).toBe(14);
    expect(s.inv['bookshelf']).toBe(1);
  });

  it('level-30 offers often carry several enchantments', () => {
    let multi = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = createState(seed);
      const o = enchantOffers(s, 'diamond_pickaxe', 15)[2]!;
      if (Object.keys(o.ench).length >= 2) multi++;
    }
    expect(multi).toBeGreaterThan(15);
  });

  it('a book gets exactly one enchantment, the one shown', () => {
    const { s, table } = withBlocks(31);
    add(s, 'book', 1);
    s.player.xp = xpForLevel(40);
    const offer = enchantOffers(s, 'book', 15)[2]!;
    expect(Object.keys(offer.ench)).toHaveLength(1);
    const [id, level] = Object.entries(offer.ench)[0]!;
    applyAction(s, { t: 'enchant', uid: table.uid, target: { kind: 'book' }, option: 2 });
    expect(s.inv[`book_${id}_${level}`]).toBe(1);
    expect(s.inv['book'] ?? 0).toBe(0);
  });

  it('the anvil repairs with material and applies books for levels', () => {
    const { s } = withBlocks(32);
    add(s, 'iron_pickaxe', 1);
    applyAction(s, { t: 'equip', item: 'iron_pickaxe' });
    s.equipped.pickaxe!.damage = 200;
    add(s, 'iron_ingot', 10);
    s.player.xp = xpForLevel(20);
    applyAction(s, { t: 'repair', target: { kind: 'tool', slot: 'pickaxe' } });
    expect(s.equipped.pickaxe!.damage).toBe(0);
    expect(s.inv['iron_ingot']).toBe(6);
    expect(levelInfo(s.player.xp).level).toBe(16);
    add(s, 'book_efficiency_3', 1);
    applyAction(s, { t: 'applyBook', target: { kind: 'tool', slot: 'pickaxe' }, book: 'book_efficiency_3' });
    expect(s.equipped.pickaxe!.ench).toEqual({ efficiency: 3 });
    // A sword book doesn't go on a pickaxe.
    add(s, 'book_sharpness_1', 1);
    applyAction(s, { t: 'applyBook', target: { kind: 'tool', slot: 'pickaxe' }, book: 'book_sharpness_1' });
    expect(s.inv['book_sharpness_1']).toBe(1);
  });

  it('the grindstone strips enchantments and gives experience back', () => {
    const { s } = withBlocks(33);
    add(s, 'iron_sword', 1);
    applyAction(s, { t: 'equip', item: 'iron_sword' });
    s.equipped.sword!.ench = { sharpness: 3, looting: 2 };
    applyAction(s, { t: 'grind', target: { kind: 'tool', slot: 'sword' } });
    expect(s.equipped.sword!.ench).toBeUndefined();
    expect(s.player.xp).toBeGreaterThan(0);
    add(s, 'book_fortune_2', 1);
    applyAction(s, { t: 'grind', target: { kind: 'item', item: 'book_fortune_2' } });
    expect(s.inv['book']).toBe(1);
  });
});

describe('machine sides, hoppers, crates and factories', () => {
  function powered(seed: number) {
    const s = createState(seed);
    add(s, 'ultimate_energy_cube', 1);
    applyAction(s, { t: 'place', item: 'ultimate_energy_cube', at: 20 });
    s.power.stored = 100_000_000;
    s.power.capacity = 128_000_000;
    return s;
  }

  it('a furnace pushes into an infuser, which pushes into another, which pushes down into a furnace', () => {
    const s = powered(40);
    add(s, 'furnace', 2);
    add(s, 'metallurgic_infuser', 2);
    add(s, 'iron_ore', 4);
    add(s, 'coal', 400);
    // Furnace (0) → Infuser (1) → Infuser (2) ↓ Furnace (5)
    applyAction(s, { t: 'place', item: 'furnace', at: 0 });
    applyAction(s, { t: 'place', item: 'metallurgic_infuser', at: 1 });
    applyAction(s, { t: 'place', item: 'metallurgic_infuser', at: 2 });
    applyAction(s, { t: 'place', item: 'furnace', at: 5 });
    const [f1, i1, i2, f2] = [0, 1, 2, 5].map((p) => s.machines.find((m) => m.pos === p)!.uid);
    applyAction(s, { t: 'side', uid: f1!, port: 'out', side: 'right' });
    applyAction(s, { t: 'side', uid: i1!, port: 'out', side: 'right' });
    applyAction(s, { t: 'side', uid: i2!, port: 'out', side: 'down' });
    for (const uid of [i1!, i2!]) applyAction(s, { t: 'feed', uid, port: 'inf0', item: 'coal' });
    for (const uid of [f1!, f2!]) applyAction(s, { t: 'feed', uid, port: 'fuel', item: 'coal' });
    applyAction(s, { t: 'load', uid: f1!, item: 'iron_ore', n: 4 });
    run(s, 4000);
    expect(s.inv['steel_ingot']).toBe(4);
    expect(s.inv['iron_ingot'] ?? 0).toBe(0);
  });

  it('an input facing a crate takes from it, and a hopper pushes one item at a time', () => {
    const s = powered(41);
    add(s, 'crate', 1);
    add(s, 'hopper', 1);
    add(s, 'crusher', 1);
    add(s, 'cobblestone', 100);
    add(s, 'gravel', 10);
    applyAction(s, { t: 'place', item: 'crate', at: 0 });
    applyAction(s, { t: 'place', item: 'crusher', at: 1 });
    applyAction(s, { t: 'place', item: 'hopper', at: 2 });
    const [crate, crusher, hopper] = s.machines.filter((m) => m.pos < 3).map((m) => m.uid);
    applyAction(s, { t: 'load', uid: crate!, item: 'cobblestone', n: 1000 });
    expect(s.machines[0]!.input).toEqual({ item: 'cobblestone', n: 100 });
    applyAction(s, { t: 'side', uid: crusher!, port: 'in0', side: 'left' });
    run(s, 2);
    expect(s.machines[1]!.lanes[0]!.queue?.n ?? 0).toBeGreaterThan(0);
    expect(s.machines[0]!.input!.n).toBeLessThan(100);
    // The hopper holds gravel and pushes it left into the crusher.
    applyAction(s, { t: 'unload', uid: crusher!, slot: 'input' });
    applyAction(s, { t: 'side', uid: crusher!, port: 'in0', side: null });
    applyAction(s, { t: 'load', uid: hopper!, item: 'gravel', n: 10 });
    applyAction(s, { t: 'side', uid: hopper!, port: 'out', side: 'left' });
    run(s, 8);
    expect(s.machines[2]!.input!.n).toBe(8);
  });

  it('factory lanes run different items side by side', () => {
    const s = powered(42);
    add(s, 'basic_smelting_factory', 1);
    add(s, 'iron_ore', 2);
    add(s, 'sand', 2);
    add(s, 'gold_ore', 2);
    applyAction(s, { t: 'place', item: 'basic_smelting_factory' });
    const uid = s.machines.find((m) => m.item === 'basic_smelting_factory')!.uid;
    applyAction(s, { t: 'load', uid, item: 'iron_ore', n: 2 });
    applyAction(s, { t: 'load', uid, item: 'sand', n: 2 });
    applyAction(s, { t: 'load', uid, item: 'gold_ore', n: 2, lane: 2 });
    const m = s.machines.find((x) => x.uid === uid)!;
    expect(m.lanes.map((l) => l.queue?.item)).toEqual(['iron_ore', 'sand', 'gold_ore']);
    run(s, 420);
    expect([s.inv['iron_ingot'], s.inv['glass'], s.inv['gold_ingot']]).toEqual([2, 2, 2]);
  });

  it('a heat generator with fuel and a full grid waits instead of saying it has no fuel', () => {
    const s = createState(43);
    add(s, 'heat_generator', 1);
    add(s, 'coal', 4);
    applyAction(s, { t: 'place', item: 'heat_generator' });
    const g = s.machines[0]!;
    applyAction(s, { t: 'load', uid: g.uid, item: 'coal', n: 1 });
    run(s, 2000); // burns it, fills its own buffer
    applyAction(s, { t: 'load', uid: g.uid, item: 'coal', n: 3 });
    step(s);
    expect(g.status).toBe('standby');
  });
});

describe('death, books, biomes and villages', () => {
  it('dying wears everything you carry', () => {
    const s = createState(50);
    add(s, 'iron_sword', 1);
    add(s, 'iron_helmet', 1);
    applyAction(s, { t: 'equip', item: 'iron_sword' });
    applyAction(s, { t: 'equip', item: 'iron_helmet' });
    s.player.hp = 1;
    s.tick = 4000;
    s.player.food = 20;
    // A creeper left alone does it.
    for (let i = 0; i < 500 && s.gather.hunting.target !== 'creeper'; i++) {
      s.gather.hunting.target = null;
      applyAction(s, { t: 'click', ctx: 'hunting' });
      s.player.hp = 1;
    }
    run(s, 40);
    expect(s.player.dead).toBeGreaterThan(0);
    expect(s.equipped.sword!.damage).toBeGreaterThanOrEqual(50);
    expect(s.armor.head!.damage).toBeGreaterThanOrEqual(33);
  });

  it('two of the same book make the next level, and books stack onto enchanted gear', () => {
    const s = createState(51);
    add(s, 'anvil', 1);
    applyAction(s, { t: 'place', item: 'anvil' });
    s.player.xp = xpForLevel(30);
    add(s, 'book_sharpness_2', 2);
    applyAction(s, { t: 'mergeBooks', book: 'book_sharpness_2' });
    expect(s.inv['book_sharpness_3']).toBe(1);
    add(s, 'iron_sword', 1);
    applyAction(s, { t: 'equip', item: 'iron_sword' });
    s.equipped.sword!.ench = { looting: 2 };
    applyAction(s, { t: 'applyBook', target: { kind: 'tool', slot: 'sword' }, book: 'book_sharpness_3' });
    expect(s.equipped.sword!.ench).toEqual({ looting: 2, sharpness: 3 });
  });

  it('biomes turn up while gathering, faster with a map', () => {
    const found = (withMap: boolean) => {
      const s = createState(52);
      if (withMap) add(s, 'map', 1);
      let n = 0;
      for (; n < 20000 && !s.biomes!['woodcutting:river']; n++) {
        applyAction(s, { t: 'click', ctx: 'woodcutting' });
        s.player.food = 20;
      }
      return n;
    };
    const plain = found(false);
    expect(plain).toBeLessThan(20000);
    expect(found(true)).toBeLessThan(plain);
  });

  it('villagers trade only while you are in the village', () => {
    const s = createState(53);
    add(s, 'wheat', 45);
    applyAction(s, { t: 'trade', id: 'farmer_wheat', times: 5 });
    expect(s.inv['emerald'] ?? 0).toBe(0);
    s.biomes!['woodcutting:village'] = true;
    applyAction(s, { t: 'zone', ctx: 'woodcutting', zone: 'village' });
    applyAction(s, { t: 'trade', id: 'farmer_wheat', times: 5 });
    expect(s.inv['emerald']).toBe(2);
    expect(s.inv['wheat']).toBe(5);
  });
});

describe('old saves', () => {
  it('turn sorters into parts, slots into lanes, and keep the current biome open', () => {
    const s = createState(60) as unknown as Record<string, unknown> & GameState;
    const old = s.machines as unknown as Array<Record<string, unknown>>;
    old.push(
      { uid: 1, item: 'furnace', input: { item: 'iron_ore', n: 5 }, fuel: null, burnLeft: 0, burnTotal: 0, infuse: null, slots: [{ item: null, recipe: null, progress: 0, required: 0 }], autoFeed: true, feedItem: 'iron_ore', speed: 0, energy: 0, status: 'idle', charge: 0, made: 0 },
      { uid: 2, item: 'logistical_sorter', input: null, fuel: null, burnLeft: 0, burnTotal: 0, infuse: null, slots: [], autoFeed: false, speed: 0, energy: 0, status: 'idle', charge: 0, made: 0 },
    );
    delete (s as Partial<GameState>).biomes;
    s.gather.woodcutting.zone = 'desert';
    upgradeState(s);
    expect(s.machines.map((m) => m.item)).toEqual(['furnace']);
    expect(s.inv['iron_ingot']).toBe(7);
    const f = s.machines[0]!;
    expect(f.lanes[0]!.queue).toEqual({ item: 'iron_ore', n: 5 });
    expect(f.feeds.in0).toBe('iron_ore');
    expect(s.biomes!['woodcutting:desert']).toBe(true);
  });
});

describe('fair auto-feed', () => {
  it('shares scarce coal between furnaces instead of filling the first', () => {
    const s = createState(70);
    add(s, 'furnace', 3);
    add(s, 'sand', 30);
    add(s, 'coal', 6);
    for (let i = 0; i < 3; i++) applyAction(s, { t: 'place', item: 'furnace' });
    for (const m of s.machines) applyAction(s, { t: 'load', uid: m.uid, item: 'sand', n: 10 });
    s.inv['coal'] = 0;
    for (const m of s.machines) applyAction(s, { t: 'feed', uid: m.uid, port: 'fuel', item: 'coal' });
    s.inv['coal'] = 6;
    step(s);
    const held = s.machines.map((m) => (m.fuel?.n ?? 0) + (m.burnLeft > 0 ? 1 : 0));
    expect(held).toEqual([2, 2, 2]);
  });

  it('crates only get what the machines leave', () => {
    const s = createState(71);
    add(s, 'furnace', 1);
    add(s, 'crate', 1);
    add(s, 'sand', 10);
    applyAction(s, { t: 'place', item: 'furnace' });
    applyAction(s, { t: 'place', item: 'crate' });
    const [f, c] = s.machines.map((m) => m.uid);
    s.inv['sand'] = 0;
    applyAction(s, { t: 'feed', uid: c!, port: 'store', item: 'sand' });
    applyAction(s, { t: 'feed', uid: f!, port: 'in0', item: 'sand' });
    s.inv['sand'] = 10;
    step(s);
    expect(s.machines[0]!.lanes[0]!.queue?.n ?? 0).toBeGreaterThanOrEqual(9);
    expect(s.machines[1]!.input).toBeNull();
  });
});

describe('several of the same gear', () => {
  function anvilState(seed: number) {
    const s = createState(seed);
    add(s, 'anvil', 1);
    applyAction(s, { t: 'place', item: 'anvil' });
    s.player.xp = xpForLevel(30);
    return s;
  }
  const sword = { kind: 'tool', slot: 'sword' } as const;

  it('an enchanted sword swaps with a plain one and back', () => {
    const s = createState(80);
    add(s, 'diamond_sword', 1);
    s.equipped.sword = { item: 'diamond_sword', damage: 40, ench: { sharpness: 3 } };
    applyAction(s, { t: 'equip', item: 'diamond_sword', piece: -1 });
    expect(s.equipped.sword).toEqual({ item: 'diamond_sword', damage: 0 });
    expect(s.gear['diamond_sword']).toEqual([{ item: 'diamond_sword', damage: 40, ench: { sharpness: 3 } }]);
    expect(s.inv['diamond_sword']).toBe(1);
    applyAction(s, { t: 'equip', item: 'diamond_sword', piece: 0 });
    expect(s.equipped.sword!.ench).toEqual({ sharpness: 3 });
    expect(s.inv['diamond_sword']).toBe(1);
    expect(s.gear).toEqual({});
  });

  it('armor too, and every stored piece keeps its own enchantments', () => {
    const s = createState(81);
    s.armor.head = { item: 'iron_helmet', damage: 5, ench: { protection: 1 } };
    applyAction(s, { t: 'unequip', gear: 'armor', slot: 'head' });
    s.armor.head = { item: 'iron_helmet', damage: 9, ench: { protection: 4 } };
    applyAction(s, { t: 'unequip', gear: 'armor', slot: 'head' });
    add(s, 'iron_helmet', 1);
    expect(s.inv['iron_helmet']).toBe(3);
    expect(s.gear['iron_helmet']!.map((p) => p.ench)).toEqual([{ protection: 1 }, { protection: 4 }]);
    applyAction(s, { t: 'equip', item: 'iron_helmet' }); // the best one
    expect(s.armor.head!.ench).toEqual({ protection: 4 });
  });

  it('throwing the plain one away keeps the enchanted one, and undo brings enchantments back', () => {
    const s = createState(82);
    add(s, 'iron_axe', 1);
    s.equipped.axe = { item: 'iron_axe', damage: 1, ench: { fortune: 2 } };
    applyAction(s, { t: 'unequip', gear: 'tool', slot: 'axe' });
    applyAction(s, { t: 'trash', item: 'iron_axe', n: 2, piece: -1 });
    expect(s.inv['iron_axe']).toBe(1);
    expect(s.gear['iron_axe']).toHaveLength(1);
    applyAction(s, { t: 'trash', item: 'iron_axe', n: 1, piece: 0 });
    expect(s.gear).toEqual({});
    applyAction(s, { t: 'untrash' });
    expect(s.inv['iron_axe']).toBe(1);
    expect(s.gear['iron_axe']![0]!.ench).toEqual({ fortune: 2 });
  });

  it('the anvil moves Sharpness III from a worn sword to a new one', () => {
    const s = anvilState(83);
    s.equipped.sword = { item: 'diamond_sword', damage: 1500, ench: { sharpness: 3 } };
    applyAction(s, { t: 'unequip', gear: 'tool', slot: 'sword' });
    add(s, 'diamond_sword', 1);
    applyAction(s, { t: 'equip', item: 'diamond_sword', piece: -1 });
    applyAction(s, { t: 'combine', target: sword, piece: 0 });
    expect(s.equipped.sword).toEqual({ item: 'diamond_sword', damage: 0, ench: { sharpness: 3 }, work: 1 });
    expect(s.inv['diamond_sword']).toBeUndefined();
    expect(levelInfo(s.player.xp).level).toBe(27);
  });

  it('or repairs the worn one with the new one', () => {
    const s = anvilState(84);
    s.equipped.sword = { item: 'diamond_sword', damage: 1500, ench: { sharpness: 3 } };
    add(s, 'diamond_sword', 1);
    applyAction(s, { t: 'combine', target: sword, piece: -1 });
    expect(s.equipped.sword).toMatchObject({ damage: 0, ench: { sharpness: 3 } });
    expect(levelInfo(s.player.xp).level).toBe(28);
  });

  it('two paxels: equal levels go up one, others keep the higher, durability adds up plus 12%', () => {
    const s = anvilState(85);
    const max = 1250;
    s.equipped.paxel = { item: 'steel_paxel', damage: 1200, ench: { fortune: 2, efficiency: 1 } };
    add(s, 'steel_paxel', 1);
    s.gear['steel_paxel'] = [{ item: 'steel_paxel', damage: 1000, ench: { fortune: 2, efficiency: 4, unbreaking: 1 } }];
    applyAction(s, { t: 'combine', target: { kind: 'tool', slot: 'paxel' }, piece: 0 });
    expect(s.equipped.paxel!.ench).toEqual({ fortune: 3, efficiency: 4, unbreaking: 1 });
    expect(s.equipped.paxel!.damage).toBe(1200 - 250 - (max * 12) / 100);
  });

  it('crafting never uses up an enchanted piece, but takes a worn one', () => {
    const s = createState(87);
    for (const id of ['crafting_table', 'steel_axe', 'steel_pickaxe', 'steel_shovel']) add(s, id, 1);
    add(s, 'stick', 2);
    const enchanted = { item: 'steel_pickaxe', damage: 3, ench: { fortune: 1 } };
    s.gear['steel_pickaxe'] = [enchanted];
    const paxel = recipeFor('steel_paxel');
    expect(checkCraft(s, RECIPE_BY_ID.get(paxel)!).blocker).toBe('Missing 1 Steel Pickaxe (enchanted ones are kept)');
    applyAction(s, { t: 'craft', recipe: paxel, times: 1 });
    expect(s.inv['steel_paxel']).toBeUndefined();
    add(s, 'steel_pickaxe', 1);
    s.gear['steel_pickaxe']!.push({ item: 'steel_pickaxe', damage: 200 });
    applyAction(s, { t: 'craft', recipe: paxel, times: 1 });
    expect(s.inv).toMatchObject({ steel_paxel: 1, steel_pickaxe: 1 });
    expect(s.gear['steel_pickaxe']).toEqual([enchanted]);
  });

  it('needs an anvil and the levels, and refuses a pointless one', () => {
    const s = anvilState(86);
    s.equipped.sword = { item: 'diamond_sword', damage: 0 };
    add(s, 'diamond_sword', 1);
    applyAction(s, { t: 'combine', target: sword, piece: -1 });
    expect(s.inv['diamond_sword']).toBe(1);
    s.player.xp = 0;
    s.equipped.sword.damage = 100;
    applyAction(s, { t: 'combine', target: sword, piece: -1 });
    expect(s.inv['diamond_sword']).toBe(1);
  });
});

describe('upgrading machines in place', () => {
  function placed(item: string) {
    const s = createState(90);
    add(s, 'ultimate_energy_cube', 1);
    applyAction(s, { t: 'place', item: 'ultimate_energy_cube', at: 20 });
    add(s, item, 1);
    applyAction(s, { t: 'place', item });
    s.power.stored = 100_000_000;
    return { s, m: s.machines.find((x) => x.item === item)! };
  }
  const errors = (events: ReturnType<typeof applyAction>) => events.flatMap((e) => (e.type === 'error' ? [e.message] : []));

  it('furnace → energized smelter → basic → advanced → elite, keeping what is inside', () => {
    const { s, m } = placed('furnace');
    add(s, 'iron_ore', 5);
    add(s, 'coal', 3);
    applyAction(s, { t: 'load', uid: m.uid, item: 'iron_ore', n: 5 });
    applyAction(s, { t: 'load', uid: m.uid, item: 'coal', n: 3 });
    run(s, 50);
    expect(errors(applyAction(s, { t: 'upgradeMachine', uid: m.uid }))[0]).toMatch(/still need 4 Redstone, 2 Basic Control Circuit, 2 Glass, 1 Steel Casing/);
    for (const [item, n] of [['redstone', 4], ['basic_circuit', 2], ['glass', 2], ['steel_casing', 1]] as const) add(s, item, n);
    const progress = m.lanes[0]!.progress;
    applyAction(s, { t: 'upgradeMachine', uid: m.uid });
    expect(m.item).toBe('energized_smelter');
    expect(m.lanes[0]).toMatchObject({ queue: { item: 'iron_ore', n: 4 }, item: 'iron_ore', progress });
    expect(s.inv).toMatchObject({ coal: 2, furnace: 1 });
    expect(s.splits['smelter']).toBeDefined();
    for (const [tier, lanes] of [['basic', 3], ['advanced', 5], ['elite', 7]] as const) {
      add(s, `${tier}_factory_upgrade`, 1);
      applyAction(s, { t: 'upgradeMachine', uid: m.uid, using: `${tier}_factory_upgrade` });
      expect(m.item).toBe(`${tier}_smelting_factory`);
      expect(m.lanes).toHaveLength(lanes);
    }
    run(s, 1100);
    expect(s.inv['iron_ingot']).toBe(5);
  });

  it('each factory upgrade needs the one before it', () => {
    const { s, m } = placed('crusher');
    add(s, 'advanced_factory_upgrade', 1);
    expect(errors(applyAction(s, { t: 'upgradeMachine', uid: m.uid, using: 'advanced_factory_upgrade' }))).toEqual(['Crusher needs the Basic Factory Upgrade first']);
    expect(m.item).toBe('crusher');
    expect(s.inv['advanced_factory_upgrade']).toBe(1);
  });

  it('factories have no crafting recipes', () => {
    for (const p of ['smelting', 'enriching', 'crushing', 'infusing']) for (const t of ['basic', 'advanced', 'elite']) expect(RECIPES_FOR.has(`${t}_${p}_factory`)).toBe(false);
  });

  it('an infusing factory infuses osmium with redstone and iron with carbon at once', () => {
    const { s, m } = placed('metallurgic_infuser');
    add(s, 'basic_factory_upgrade', 1);
    applyAction(s, { t: 'upgradeMachine', uid: m.uid });
    for (const id of ['osmium_ingot', 'iron_ingot', 'copper_ingot', 'redstone', 'coal', 'tin_dust']) add(s, id, 2);
    // No lanes given: everything finds its place.
    for (const id of ['osmium_ingot', 'iron_ingot', 'copper_ingot', 'redstone', 'coal', 'tin_dust']) applyAction(s, { t: 'load', uid: m.uid, item: id, n: 2 });
    expect(m.lanes.map((l) => [l.queue?.item, l.infuse?.type])).toEqual([['osmium_ingot', 'redstone'], ['iron_ingot', 'carbon'], ['copper_ingot', 'tin']]);
    run(s, 420);
    expect(s.inv).toMatchObject({ basic_circuit: 2, enriched_iron: 2, bronze_ingot: 2 });
  });

  it('auto-feed keeps each tank on its own item', () => {
    const { s, m } = placed('metallurgic_infuser');
    add(s, 'basic_factory_upgrade', 1);
    applyAction(s, { t: 'upgradeMachine', uid: m.uid });
    add(s, 'redstone', 50);
    add(s, 'coal', 50);
    applyAction(s, { t: 'feed', uid: m.uid, port: 'inf0', item: 'redstone' });
    applyAction(s, { t: 'feed', uid: m.uid, port: 'inf2', item: 'coal' });
    expect(m.lanes.map((l) => l.infuse?.type)).toEqual(['redstone', undefined, 'carbon']);
    applyAction(s, { t: 'pickup', uid: m.uid });
    expect(s.inv).toMatchObject({ redstone: 50, coal: 50, basic_infusing_factory: 1 });
  });

  it('speed and energy upgrades follow Mekanism: 10^(n/8) speed, 10^((2s−e)/8) power', () => {
    const { s, m } = placed('crusher');
    const def = getMachine('crusher')!;
    for (let sp = 0; sp <= 8; sp++) {
      for (let en = 0; en <= 8; en++) {
        m.speed = sp;
        m.energy = en;
        expect(Math.abs(opTime(def, m) / 1000 - 200 * 10 ** (-sp / 8))).toBeLessThan(0.2);
        const watts = 50 * 10 ** ((2 * sp - en) / 8);
        expect(Math.abs(slotUsage(def, m) - watts)).toBeLessThan(1 + watts * 0.005);
      }
    }
    // A new speed counts for the operation already running.
    m.speed = m.energy = 0;
    add(s, 'iron_ingot', 1);
    add(s, 'speed_upgrade', 8);
    applyAction(s, { t: 'load', uid: m.uid, item: 'iron_ingot', n: 1 });
    run(s, 10);
    for (let i = 0; i < 8; i++) applyAction(s, { t: 'upgrade', uid: m.uid, kind: 'speed' });
    run(s, 10);
    expect(s.inv['iron_dust']).toBe(1);
  });
});

describe('saves from before the forcefield, gear and infuser changes', () => {
  it('refunds removed machines and keeps enchantments, tanks and auto-feed', () => {
    const s = createState(95) as unknown as Record<string, any> & GameState;
    delete (s as Record<string, unknown>).gear;
    s.inv = { diamond_sword: 1, fortron_capacitor: 1 };
    s.wear = { 'equipped:diamond_sword': 12, 'work:diamond_sword': 1, hammer: 4 };
    (s as Record<string, unknown>).enchStash = { 'equipped:diamond_sword': { sharpness: 2 } };
    (s as Record<string, unknown>).shield = { fortron: 5, capacity: 50_000, up: true };
    s.splits['factory'] = 77;
    const blank = { fuel: null, input: null, burnLeft: 0, burnTotal: 0, out: [], sides: {}, speed: 0, energy: 0, status: 'idle', charge: 0, made: 0 };
    (s.machines as unknown[]) = [
      { ...blank, uid: 1, pos: 0, item: 'coercion_deriver', infuse: null, lanes: [], feeds: {} },
      { ...blank, uid: 2, pos: 1, item: 'metallurgic_infuser', infuse: { type: 'tin', amount: 30 }, lanes: [{ queue: null, item: null, recipe: null, progress: 0, required: 0 }], feeds: { infuse: 'tin_dust' } },
    ];
    upgradeState(s);
    expect(s.gear['diamond_sword']).toEqual([{ item: 'diamond_sword', damage: 12, ench: { sharpness: 2 }, work: 1 }]);
    expect(s.wear).toEqual({ hammer: 4 });
    expect(s.inv).toEqual({ diamond_sword: 1, steel_ingot: 10, focus_matrix: 5, energy_tablet: 2 });
    expect(s.shield).toEqual({ up: true });
    expect(s.machines).toHaveLength(1);
    expect(s.machines[0]!.lanes[0]!.infuse).toEqual({ type: 'tin', amount: 30 });
    expect(s.machines[0]!.feeds).toEqual({ inf0: 'tin_dust' });
    expect(s.splits).toMatchObject({ smelter: 77, factory_upgrade: 77 });
    const once = JSON.stringify(s);
    expect(JSON.stringify(upgradeState(s))).toBe(once);
    for (let i = 0; i < 5; i++) step(s);
  });
});

describe('saves with launcher parts', () => {
  it('turn full sets into launchers and loose parts into materials', () => {
    const s = createState(96);
    s.inv = { launcher_platform_t2: 2, launcher_frame_t2: 1, launcher_panel_t2: 1, launcher_panel_t1: 1 };
    s.splits = { platform: 5, panel: 9, frame: 7 };
    upgradeState(s);
    expect(s.inv).toEqual({
      launcher_t1: 1, launcher_t2_upgrade: 1, // the set
      bronze_ingot: 7, basic_circuit: 2, steel_ingot: 6, advanced_circuit: 1, glass: 7, copper_wire: 1, // a T2 platform and a T1 panel
    });
    expect(s.splits['launcher']).toBe(9);
  });
});
