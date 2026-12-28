import { parseBook } from './enchants';
import { describe, expect, it } from 'vitest';
import { ingredients, PROCESSES_FOR, RECIPES_FOR } from '../core/crafting';
import { upgradedFrom } from '../core/upgrades';
import { CONTEXTS } from './gathering';
import { GOALS } from './goals';
import { ITEMS } from './items';
import { MACHINES } from './machines';
import { CRAFT_RECIPES, MACHINE_RECIPES } from './recipes';

const known = (id: string) => ITEMS.has(id);

describe('game data', () => {
  it('every crafting recipe references known items', () => {
    for (const r of CRAFT_RECIPES) {
      expect(known(r.out.item), `${r.id} output`).toBe(true);
      for (const ing of ingredients(r)) expect(known(ing.item), `${r.id} needs ${ing.item}`).toBe(true);
      for (const t of r.tools ?? []) expect(known(t), `${r.id} tool ${t}`).toBe(true);
      for (const s of r.returns ?? []) expect(known(s.item), `${r.id} returns ${s.item}`).toBe(true);
    }
  });

  it('shaped recipes fit a 3x3 grid', () => {
    for (const r of CRAFT_RECIPES) {
      if (!r.shape) continue;
      expect(r.shape.length, r.id).toBeLessThanOrEqual(3);
      for (const row of r.shape) expect(row.length, r.id).toBeLessThanOrEqual(3);
    }
  });

  it('every machine recipe references known items', () => {
    for (const r of MACHINE_RECIPES) {
      expect(known(r.in.item), r.id).toBe(true);
      expect(known(r.out.item), r.id).toBe(true);
    }
  });

  it('every machine definition is an item', () => {
    for (const m of MACHINES.values()) expect(known(m.item), m.item).toBe(true);
  });

  it('every gather drop is a known item', () => {
    for (const c of CONTEXTS) for (const z of c.zones) for (const t of z.targets) {
      for (const d of t.drops) expect(known(d.item), `${c.id}/${t.id} drops ${d.item}`).toBe(true);
      if (t.consumes) expect(known(t.consumes.item)).toBe(true);
    }
  });

  it('every item can be obtained somehow (except future content)', () => {
    const future = new Set(['end_stone', 'ender_explosive', 'ender_missile']);
    const gathered = new Set<string>();
    for (const c of CONTEXTS) for (const z of c.zones) for (const t of z.targets) for (const d of t.drops) gathered.add(d.item);
    const orphans = [...ITEMS.keys()].filter(
      // Enchanted books come from the Enchanting Table and from loot chests.
      (id) => !future.has(id) && !parseBook(id) && !gathered.has(id) && !RECIPES_FOR.has(id) && !PROCESSES_FOR.has(id) && !upgradedFrom(id),
    );
    expect(orphans).toEqual([]);
  });

  it('goals point at real items', () => {
    for (const g of GOALS) expect(known(g.item), g.id).toBe(true);
  });
});
