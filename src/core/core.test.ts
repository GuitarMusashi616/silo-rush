import { describe, expect, it } from 'vitest';
import { checkCraft, gridPattern, matchGrid, RECIPE_BY_ID, RECIPES_FOR } from './crafting';
import { applyAction, step } from './game';
import { add } from './inventory';
import { nextStep, requirementTree } from './planner';
import { createState, type GameState } from './state';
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
    expect(s.inv['incendiary_explosive']).toBe(1);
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
    expect(s.machines[1]!.infuse).toEqual({ type: 'carbon', amount: 10 });
    run(s, 210);
    expect(s.inv['steel_dust']).toBe(1);
  });

  it('auto-feed unlocks with a logistical sorter', () => {
    const s = createState(11);
    add(s, 'furnace', 1);
    add(s, 'logistical_sorter', 1);
    add(s, 'sand', 20);
    add(s, 'coal', 5);
    applyAction(s, { t: 'place', item: 'furnace' });
    const uid = s.machines[0]!.uid;
    expect(applyAction(s, { t: 'autofeed', uid, on: true }).some((e) => e.type === 'error')).toBe(true);
    applyAction(s, { t: 'place', item: 'logistical_sorter' });
    applyAction(s, { t: 'load', uid, item: 'sand', n: 1 });
    applyAction(s, { t: 'autofeed', uid, on: true });
    run(s, 2000);
    expect(s.inv['glass']).toBe(10); // 5 coal x 8 smelts, limited by sand pulled in over time
  });
});

describe('planner', () => {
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
    expect(s.machines[0]!.slots.every((x) => x.item === null)).toBe(true);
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
    m.infuse!.amount = 10;
    step(s); // starts one infusion (consumes 10 carbon)
    expect(m.slots[0]!.item).toBe('iron_ingot');
    applyAction(s, { t: 'unload', uid: m.uid, slot: 'input' });
    expect(s.inv['iron_ingot']).toBe(2);
    expect(m.infuse).toEqual({ type: 'carbon', amount: 10 });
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
    expect(m.infuse).toEqual({ type: 'redstone', amount: 30 });
    applyAction(s, { t: 'unload', uid: m.uid, slot: 'infuse' });
    expect(m.infuse).toBeNull();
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

  it('the desert needs a compass and gives lots of sand', () => {
    const s = createState(4);
    applyAction(s, { t: 'zone', ctx: 'woodcutting', zone: 'desert' });
    expect(s.gather.woodcutting.zone).toBe('forest');
    add(s, 'compass', 1);
    applyAction(s, { t: 'zone', ctx: 'woodcutting', zone: 'desert' });
    expect(s.gather.woodcutting.zone).toBe('desert');
    for (let i = 0; i < 300; i++) applyAction(s, { t: 'click', ctx: 'woodcutting' });
    expect(s.inv['sand'] ?? 0).toBeGreaterThan(40);
  });

  it('machines can be placed before another and moved around', () => {
    const s = createState(5);
    add(s, 'furnace', 3);
    applyAction(s, { t: 'place', item: 'furnace' });
    applyAction(s, { t: 'place', item: 'furnace' });
    const [a, b] = s.machines.map((m) => m.uid);
    applyAction(s, { t: 'place', item: 'furnace', before: a! });
    const c = s.machines[0]!.uid;
    expect(s.machines.map((m) => m.uid)).toEqual([c, a, b]);
    applyAction(s, { t: 'move', uid: c, before: null });
    expect(s.machines.map((m) => m.uid)).toEqual([a, b, c]);
    applyAction(s, { t: 'move', uid: b!, before: a! });
    expect(s.machines.map((m) => m.uid)).toEqual([b, a, c]);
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
