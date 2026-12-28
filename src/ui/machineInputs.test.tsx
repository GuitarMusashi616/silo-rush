// @vitest-environment happy-dom
// Every input of every machine, loaded through the phone version of the Base
// screen: slot menus, suggestions and right-click.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { applyAction, step, type Action } from '../core/game';
import { add } from '../core/inventory';
import { fits, infuseSources } from '../core/machines';
import { createState, type GameState } from '../core/state';
import { ITEMS } from '../data/items';
import { MACHINES } from '../data/machines';
import { MACHINE_RECIPES } from '../data/recipes';
import { MachinesPanel } from './MachinesPanel';
import type { GameStore } from './store';

let root: HTMLElement | null = null;
afterEach(() => {
  if (root) act(() => render(null, root!));
  document.body.innerHTML = '';
  root = null;
});

function base(machine: string, stock: Record<string, number>) {
  const s = createState(1);
  add(s, machine, 1);
  applyAction(s, { t: 'place', item: machine });
  for (const [id, n] of Object.entries(stock)) add(s, id, n);
  root = document.body.appendChild(document.createElement('div'));
  const draw = () => act(() => render(<MachinesPanel mobile store={store} state={s} focus={new Set()} />, root!));
  const store = {
    dispatch(a: Action) {
      const events = applyAction(s, a);
      draw();
      return events;
    },
  } as unknown as GameStore;
  draw();
  return { s, m: s.machines[0]! };
}

function el(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`Not on screen: ${selector}`);
  return found;
}
const tap = (e: HTMLElement) => act(() => e.click());
const rightClick = (e: HTMLElement) => act(() => void e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));

const LANE = '.lane-in .slot-btn';
const SIDE = '.fuel-slot .slot-btn'; // the fuel or infuse slot

/** Open a slot and load one of an item with its "1" button. */
function loadOne(slot: string, item: string) {
  tap(el(slot));
  tap(el(`.slot-pop [aria-label="Load one ${ITEMS.get(item)!.name}"]`));
  tap(el(slot));
}

/** Run until the item comes out, with free power. */
function makes(s: GameState, item: string): boolean {
  const before = s.inv[item] ?? 0;
  for (let i = 0; i < 1000; i++) {
    s.power.stored = 1e6;
    step(s);
    if ((s.inv[item] ?? 0) > before) return true;
  }
  return false;
}

const processors = [...MACHINES.values()].filter((d) => d.kind === 'processor');
const cases = processors.flatMap((d) => MACHINE_RECIPES.filter((r) => r.process === d.process).map((r) => [d.item, r.id, r] as const));

describe('machine inputs on a phone', () => {
  it.each(cases)('%s runs %s from its slot menus', (machine, _id, r) => {
    const sources = r.infuse ? infuseSources(r.infuse.type).map((x) => x.item) : [undefined];
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) {
      const stock: Record<string, number> = { [r.in.item]: r.in.n };
      if (source) stock[source] = (stock[source] ?? 0) + 1;
      if (MACHINES.get(machine)!.burnsFuel) stock['coal'] = (stock['coal'] ?? 0) + 1;
      const { s, m } = base(machine, stock);
      for (let i = 0; i < r.in.n; i++) loadOne(LANE, r.in.item);
      expect(m.lanes[0]!.queue).toEqual({ item: r.in.item, n: r.in.n });
      if (source) loadOne(SIDE, source);
      if (MACHINES.get(machine)!.burnsFuel) loadOne(SIDE, 'coal');
      expect(makes(s, r.out.item)).toBe(true);
      act(() => render(null, root!));
      document.body.innerHTML = '';
    }
  });

  const fuels = [...MACHINES.values()].flatMap((d) => [...ITEMS.keys()].map((id) => [d.item, id] as const)).filter(([machine, id]) => {
    const def = MACHINES.get(machine)!;
    if (!def.burnsFuel && def.genKind !== 'burn' && def.genKind !== 'bio') return false;
    const s = createState(1);
    add(s, machine, 1);
    applyAction(s, { t: 'place', item: machine });
    return fits(s.machines[0]!, id, 'fuel');
  });
  it('has fuels to check', () => expect(fuels.length).toBeGreaterThan(5));
  it.each(fuels)('%s takes %s as fuel', (machine, fuel) => {
    const { m } = base(machine, { [fuel]: 2 });
    loadOne(SIDE, fuel);
    expect(m.fuel).toEqual({ item: fuel, n: 1 });
  });

  it('makes bronze from the suggestions, whatever else is in storage', () => {
    const stock = Object.fromEntries([...ITEMS.keys()].filter((id) => !MACHINES.has(id)).map((id) => [id, 5]));
    const { s, m } = base('metallurgic_infuser', stock);
    tap(el('[data-load="infuse:tin_dust"]'));
    expect(m.lanes[0]!.infuse).toEqual({ type: 'tin', amount: 50 });
    tap(el('[data-load="input:copper_ingot"]'));
    expect(makes(s, 'bronze_ingot')).toBe(true);
  });

  it('suggests every infuse type', () => {
    const stock = Object.fromEntries([...ITEMS.values()].filter((i) => i.infuse).map((i) => [i.id, 1]));
    base('metallurgic_infuser', stock);
    const types = [...document.querySelectorAll<HTMLElement>('[data-load^="infuse:"]')].map((b) => ITEMS.get(b.dataset.load!.slice(7))!.infuse!.type);
    expect(types.sort()).toEqual(['carbon', 'diamond', 'obsidian', 'redstone', 'tin']);
  });

  it('switching the infuse type gives the old one back', () => {
    const { s, m } = base('metallurgic_infuser', { coal: 3, tin_dust: 2 });
    tap(el('[data-load="infuse:coal"]'));
    expect(s.inv['coal'] ?? 0).toBe(0);
    tap(el('[data-load="infuse:tin_dust"]'));
    expect(m.lanes[0]!.infuse).toEqual({ type: 'tin', amount: 20 });
    expect(s.inv['coal']).toBe(3);
  });

  it('switching mid-operation loses nothing when the machine is picked up', () => {
    const { s, m } = base('metallurgic_infuser', { coal: 1, iron_ingot: 1, tin_dust: 1 });
    loadOne(LANE, 'iron_ingot');
    loadOne(SIDE, 'coal');
    s.power.stored = 1e6;
    step(s);
    expect(m.lanes[0]!.item).toBe('iron_ingot');
    applyAction(s, { t: 'load', uid: m.uid, item: 'tin_dust', n: 1 });
    applyAction(s, { t: 'pickup', uid: m.uid });
    expect(s.inv).toMatchObject({ coal: 1, iron_ingot: 1, tin_dust: 1 });
  });
});

describe('right-clicking a slot adds one item', () => {
  it('coal into the infuse slot, one per click', () => {
    const { s, m } = base('metallurgic_infuser', { coal: 5 });
    rightClick(el(SIDE));
    expect(m.lanes[0]!.infuse).toEqual({ type: 'carbon', amount: 10 });
    rightClick(el(SIDE));
    expect(m.lanes[0]!.infuse).toEqual({ type: 'carbon', amount: 20 });
    expect(s.inv['coal']).toBe(3);
  });

  it('keeps to the infuse type in the tank', () => {
    const { s, m } = base('metallurgic_infuser', { charcoal: 2, tin_dust: 2, copper_ingot: 2 });
    loadOne(SIDE, 'charcoal');
    rightClick(el(SIDE));
    expect(m.lanes[0]!.infuse).toEqual({ type: 'carbon', amount: 20 });
    rightClick(el(SIDE)); // no carbon left: the tank is not swapped
    expect(m.lanes[0]!.infuse).toEqual({ type: 'carbon', amount: 20 });
    expect(s.inv['tin_dust']).toBe(2);
  });

  it('smelts one item in a furnace', () => {
    const { s, m } = base('furnace', { iron_ore: 5, coal: 2 });
    rightClick(el(LANE));
    expect(m.lanes[0]!.queue).toEqual({ item: 'iron_ore', n: 1 });
    rightClick(el(SIDE));
    expect(m.fuel).toEqual({ item: 'coal', n: 1 });
    expect(makes(s, 'iron_ingot')).toBe(true);
    expect(s.inv).toMatchObject({ iron_ore: 4, iron_ingot: 1, coal: 1 });
  });

  it('never swaps out what a slot holds', () => {
    const { s, m } = base('furnace', { sand: 1, iron_ore: 5 });
    loadOne(LANE, 'sand');
    rightClick(el(LANE));
    expect(m.lanes[0]!.queue).toEqual({ item: 'sand', n: 1 });
    expect(s.inv['iron_ore']).toBe(5);
  });
});

describe('upgrades on a machine', () => {
  const upgrade = (kind: string) => el(`[data-upgrade="${kind}"]`);

  it('click adds, right-click takes out, also when none are left in storage', () => {
    const { s, m } = base('crusher', { speed_upgrade: 1, energy_upgrade: 1 });
    tap(upgrade('speed'));
    tap(upgrade('energy'));
    expect([m.speed, m.energy, s.inv['speed_upgrade']]).toEqual([1, 1, undefined]);
    tap(upgrade('speed')); // none left: nothing happens
    expect(m.speed).toBe(1);
    rightClick(upgrade('speed'));
    tap(el('[aria-label="Take out one energy upgrade"]'));
    expect([m.speed, m.energy]).toEqual([0, 0]);
    expect(s.inv).toMatchObject({ speed_upgrade: 1, energy_upgrade: 1 });
  });

  it('the arrow lists what the next machine takes and builds it', () => {
    const { s, m } = base('enrichment_chamber', { basic_factory_upgrade: 1 });
    const arrow = el('.x.up');
    expect(arrow.title).toBe('Upgrade to Basic Enriching Factory\n1/1 Basic Factory Upgrade');
    tap(arrow);
    expect(m.item).toBe('basic_enriching_factory');
    expect(s.inv['basic_factory_upgrade']).toBeUndefined();
    expect(document.querySelectorAll('.lane')).toHaveLength(3);
  });

  it('dropping a factory upgrade on the card does the same', () => {
    const { m } = base('metallurgic_infuser', { basic_factory_upgrade: 1 });
    const data: Record<string, string> = { 'application/x-silo-item': 'basic_factory_upgrade' };
    const drop = new Event('ondrop' in el('.machine') ? 'drop' : 'Drop', { bubbles: true, cancelable: true });
    Object.assign(drop, { dataTransfer: { types: Object.keys(data), getData: (t: string) => data[t] ?? '' } });
    act(() => void el('.machine').dispatchEvent(drop));
    expect(m.item).toBe('basic_infusing_factory');
    expect(document.querySelectorAll('.lane .fuel-slot')).toHaveLength(3);
  });
});
