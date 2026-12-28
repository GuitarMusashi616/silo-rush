// Machine and power-grid simulation, one tick at a time (20 ticks per second).
//
// The base is a grid BASE_COLS wide. Each machine has ports: its input lanes
// (factories run 3, 5 or 7 side by side), an infuse tank per lane in infusers,
// fuel, a hopper's or crate's contents, and its output. A port can face a side: an
// input then takes from the neighbour there, and the output pushes into it.
// A port can also auto-feed: it keeps topping itself up from storage.
import { BALANCE } from '../data/balance';
import { COMBAT } from '../data/combat';
import { MAX_SHELVES } from '../data/enchants';
import { ITEMS, getItem } from '../data/items';
import { MACHINES, getMachine } from '../data/machines';
import { MACHINE_RECIPE_BY_ID, PROCESS_BY_INPUT } from './crafting';
import type { GameEvent } from './events';
import { add, reachGoal, take } from './inventory';
import type { GameState, Lane, MachineInstance, PortId, Side } from './state';
import { factoryUpgradeError, MACHINE_UPGRADES } from './upgrades';
import type { InfuseType, ItemId, MachineDef, MachineRecipe, Stack } from './types';

export type Port = 'input' | 'fuel' | 'infuse' | 'store';

const COLS = BALANCE.baseCols;

// ── Layout ──────────────────────────────────────────────────────────────────

export function firstFreeCell(state: GameState): number {
  const used = new Set(state.machines.map((m) => m.pos));
  let i = 0;
  while (used.has(i)) i++;
  return i;
}

/** The cell next to a cell on a side, or null off the grid's edge. */
export function cellAt(pos: number, side: Side): number | null {
  switch (side) {
    case 'up':
      return pos >= COLS ? pos - COLS : null;
    case 'down':
      return pos + COLS;
    case 'left':
      return pos % COLS > 0 ? pos - 1 : null;
    case 'right':
      return pos % COLS < COLS - 1 ? pos + 1 : null;
  }
}

export const SIDES: readonly Side[] = ['up', 'right', 'down', 'left'];
const OPPOSITE: Record<Side, Side> = { up: 'down', down: 'up', left: 'right', right: 'left' };

export function neighbour(state: GameState, m: MachineInstance, side: Side): MachineInstance | null {
  const at = cellAt(m.pos, side);
  return at === null ? null : (state.machines.find((x) => x.pos === at) ?? null);
}

function sortByPos(state: GameState): void {
  state.machines.sort((a, b) => a.pos - b.pos);
}

export function placeMachine(state: GameState, item: ItemId, events: GameEvent[], at: number | null = null): MachineInstance | null {
  const def = getMachine(item);
  if (!def) {
    events.push({ type: 'error', message: `${getItem(item).name} is not a machine` });
    return null;
  }
  if (!take(state, item, 1)) return null;
  const free = at !== null && at >= 0 && !state.machines.some((x) => x.pos === at);
  const m: MachineInstance = {
    uid: state.nextUid++,
    item,
    pos: free ? at : firstFreeCell(state),
    input: null,
    fuel: null,
    burnLeft: 0,
    burnTotal: 0,
    lanes: def.kind === 'processor' ? Array.from({ length: Math.max(1, def.slots) }, newLane) : [],
    out: [],
    sides: {},
    feeds: {},
    speed: 0,
    energy: 0,
    status: 'idle',
    charge: 0,
    made: 0,
  };
  state.machines.push(m);
  sortByPos(state);
  events.push({ type: 'placed', uid: m.uid, item });
  refreshUnlocks(state, events);
  return m;
}

function newLane(): Lane {
  return { queue: null, infuse: null, item: null, recipe: null, progress: 0, required: 0 };
}

/** Move a machine to a cell; a machine already there swaps places with it. */
export function moveMachine(state: GameState, uid: number, at: number): void {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m || at < 0 || m.pos === at) return;
  const other = state.machines.find((x) => x.pos === at);
  if (other) other.pos = m.pos;
  m.pos = at;
  sortByPos(state);
}

export function pickUpMachine(state: GameState, uid: number, events: GameEvent[]): void {
  const idx = state.machines.findIndex((m) => m.uid === uid);
  if (idx < 0) return;
  const m = state.machines[idx]!;
  if (m.input) add(state, m.input.item, m.input.n);
  if (m.fuel) add(state, m.fuel.item, m.fuel.n);
  for (const lane of m.lanes) if (lane.queue) add(state, lane.queue.item, lane.queue.n);
  for (const o of m.out) add(state, o.item, o.n);
  cancelLanes(state, m);
  unloadMachine(state, uid, 'infuse', []);
  if (m.speed) add(state, 'speed_upgrade', m.speed);
  if (m.energy) add(state, 'energy_upgrade', m.energy);
  add(state, m.item, 1);
  state.machines.splice(idx, 1);
  events.push({ type: 'pickedUp', uid, item: m.item });
  refreshUnlocks(state, events);
}

// ── Recipes and ports ───────────────────────────────────────────────────────

/**
 * The recipe a machine runs for an input. The Metallurgic Infuser picks by the
 * infuse type it holds (iron + carbon → Enriched Iron, iron + redstone → Enriched Alloy).
 */
export function findRecipe(def: MachineDef, input: ItemId, infuse?: InfuseType | null): MachineRecipe | undefined {
  if (!def.process) return undefined;
  const list = PROCESS_BY_INPUT.get(`${def.process}:${input}`);
  if (!list) return undefined;
  return (infuse && list.find((r) => r.infuse?.type === infuse)) || list[0];
}

/** Does this machine infuse the item with that type? */
function uses(def: MachineDef, input: ItemId, type: InfuseType): boolean {
  return !!PROCESS_BY_INPUT.get(`${def.process}:${input}`)?.some((r) => r.infuse?.type === type);
}

function slotRecipe(slot: { recipe: string | null }): MachineRecipe | undefined {
  return slot.recipe ? MACHINE_RECIPE_BY_ID.get(slot.recipe) : undefined;
}

/** Can this port take the item? Obsidian Dust fits two in the infuser: its input and its infuse tank. */
export function fits(m: MachineInstance, item: ItemId, port: Port): boolean {
  if (slotFor(m, item) === port) return true;
  const def = getMachine(m.item)!;
  if (def.process !== 'infusing') return false;
  return port === 'infuse' ? !!ITEMS.get(item)?.infuse : port === 'input' && !!findRecipe(def, item);
}

/** Which port an item goes into by default for this machine, or null if it can't be used. */
export function slotFor(m: MachineInstance, item: ItemId): Port | null {
  const def = getMachine(m.item)!;
  const it = ITEMS.get(item);
  if (!it) return null;
  // An Enchanting Table "holds" the bookshelves set around it.
  if (def.kind === 'enchanter') return item === 'bookshelf' ? 'input' : null;
  if (def.kind === 'hopper') return 'store';
  if (def.kind === 'crate') return MACHINES.has(item) ? null : 'store';
  if (def.kind === 'generator') {
    if (def.genKind === 'burn' && it.burnTicks) return 'fuel';
    if (def.genKind === 'bio' && item === 'bio_fuel') return 'fuel';
    return null;
  }
  if (def.process === 'infusing' && it.infuse) {
    // Obsidian Dust with diamond in the tank is there to be infused itself.
    return m.lanes.some((l) => l.infuse && uses(def, item, l.infuse.type)) ? 'input' : 'infuse';
  }
  if (findRecipe(def, item)) return 'input';
  if (def.burnsFuel && it.burnTicks) return 'fuel';
  return null;
}

/** How much one port can hold. */
export function portCap(def: MachineDef): number {
  if (def.kind === 'enchanter') return MAX_SHELVES;
  if (def.kind === 'crate') return BALANCE.crateCapacity;
  return BALANCE.queuePerSlot;
}

/** The lane an item loaded from outside should go into: the one it's already in, else an empty one. */
function pickLane(m: MachineInstance, item: ItemId, from: Side | null = null): number {
  const cap = BALANCE.queuePerSlot;
  const ok = (_l: Lane, i: number) => {
    const feed = m.feeds[`in${i}`];
    return !feed || feed === item;
  };
  if (from) {
    const i = m.lanes.findIndex((l, i) => m.sides[`in${i}`] === from && ok(l, i) && (!l.queue || (l.queue.item === item && l.queue.n < cap)));
    if (i >= 0) return i;
  }
  let i = m.lanes.findIndex((l, i) => l.queue?.item === item && l.queue.n < cap && ok(l, i));
  if (i >= 0) return i;
  // An empty lane: one set up for this item first, then one not set up for anything.
  i = m.lanes.findIndex((l, i) => !l.queue && m.feeds[`in${i}`] === item);
  if (i >= 0) return i;
  const free = (l: Lane, i: number) => !l.queue && !m.feeds[`in${i}`] && (!from || !m.sides[`in${i}`]);
  const def = getMachine(m.item)!;
  if (def.process === 'infusing') {
    // A lane whose tank holds what this item needs, then one whose tank is still empty.
    i = m.lanes.findIndex((l, i) => free(l, i) && !!l.infuse && uses(def, item, l.infuse.type));
    if (i < 0) i = m.lanes.findIndex((l, i) => free(l, i) && !l.infuse);
    if (i >= 0) return i;
  }
  return m.lanes.findIndex(free);
}

/**
 * The lane whose tank an infuse item should go into: one waiting for that
 * type, else a tank that already holds it, else an empty one. -1 if none.
 */
function pickTank(m: MachineInstance, item: ItemId): number {
  const def = getMachine(m.item)!;
  const inf = getItem(item).infuse!;
  const ok = (i: number) => {
    const feed = m.feeds[`inf${i}`];
    return !feed || getItem(feed).infuse?.type === inf.type;
  };
  const wanted = m.lanes.findIndex((l, i) => {
    const input = l.queue?.item ?? l.item ?? m.feeds[`in${i}`];
    return ok(i) && !l.infuse && !!input && uses(def, input, inf.type);
  });
  if (wanted >= 0) return wanted;
  const same = m.lanes.findIndex((l, i) => ok(i) && l.infuse?.type === inf.type && l.infuse.amount + inf.amount <= BALANCE.infuseCapacity);
  return same >= 0 ? same : m.lanes.findIndex((l, i) => ok(i) && !l.infuse);
}

/** Load up to n items from storage into a machine. Returns how many were loaded. */
export function loadMachine(state: GameState, uid: number, item: ItemId, n: number, events: GameEvent[], slot?: Port, lane?: number): number {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m) return 0;
  const def = getMachine(m.item)!;
  const target = slot ?? slotFor(m, item);
  const have = state.inv[item] ?? 0;
  if (!target || !fits(m, item, target) || have <= 0) {
    if (!target || !fits(m, item, target)) events.push({ type: 'error', message: `${getItem(item).name} can't go in a ${getItem(m.item).name}` });
    return 0;
  }
  let moved = 0;
  if (target === 'infuse') {
    const inf = getItem(item).infuse;
    if (!inf) return 0;
    let i = lane ?? pickTank(m, item);
    if (i < 0) {
      if (m.lanes.some((l) => l.infuse?.type === inf.type)) return 0; // full of it already
      i = 0;
    }
    const l = m.lanes[i];
    if (!l) return 0;
    if (l.infuse && l.infuse.type !== inf.type) {
      // Swap, like the other slots: the old infuse goes back to storage.
      const fed = m.feeds[`inf${i}`];
      unloadMachine(state, uid, 'infuse', events, i);
      if (fed) m.feeds[`inf${i}`] = item;
    }
    const held = l.infuse?.amount ?? 0;
    moved = Math.min(n, have, Math.floor((BALANCE.infuseCapacity - held) / inf.amount));
    if (moved <= 0) return 0;
    take(state, item, moved);
    l.infuse = { type: inf.type, amount: held + moved * inf.amount };
  } else if (target === 'input' && m.lanes.length > 0) {
    let i = lane ?? pickLane(m, item);
    if (i < 0) i = 0;
    const l = m.lanes[i];
    if (!l) return 0;
    if (l.queue && l.queue.item !== item) {
      // Swap: the old stack goes back to storage.
      add(state, l.queue.item, l.queue.n);
      events.push({ type: 'unloaded', uid, stack: { ...l.queue } });
      l.queue = null;
    }
    const feed = m.feeds[`in${i}`];
    if (feed && feed !== item) m.feeds[`in${i}`] = item;
    const current = l.queue?.n ?? 0;
    moved = Math.min(n, have, BALANCE.queuePerSlot - current);
    if (moved <= 0) return 0;
    take(state, item, moved);
    l.queue = { item, n: current + moved };
  } else {
    const key = target === 'fuel' ? 'fuel' : 'input';
    const q = m[key];
    if (q && q.item !== item) {
      add(state, q.item, q.n);
      m[key] = null;
      events.push({ type: 'unloaded', uid, stack: { ...q } });
      const port: PortId = key === 'fuel' ? 'fuel' : 'store';
      if (m.feeds[port] && m.feeds[port] !== item) m.feeds[port] = item;
    }
    const current = m[key]?.n ?? 0;
    const cap = key === 'fuel' ? BALANCE.queuePerSlot : portCap(def);
    moved = Math.min(n, have, cap - current);
    if (moved <= 0) return 0;
    take(state, item, moved);
    m[key] = { item, n: current + moved };
  }
  events.push({ type: 'loaded', uid, stack: { item, n: moved }, slot: target === 'store' ? 'input' : target });
  return moved;
}

/** Stop operations in progress (one lane, or all) and give their ingredients (and infuse) back. */
function cancelLanes(state: GameState, m: MachineInstance, only?: number): Stack[] {
  const back: Stack[] = [];
  for (const [i, slot] of m.lanes.entries()) {
    if (only !== undefined && i !== only) continue;
    if (!slot.item) continue;
    const recipe = slotRecipe(slot);
    const n = recipe?.in.n ?? 1;
    add(state, slot.item, n);
    back.push({ item: slot.item, n });
    if (recipe?.infuse) {
      const amount = (slot.infuse?.type === recipe.infuse.type ? slot.infuse.amount : 0) + recipe.infuse.amount;
      if (!slot.infuse || slot.infuse.type === recipe.infuse.type) slot.infuse = { type: recipe.infuse.type, amount: Math.min(BALANCE.infuseCapacity, amount) };
      else {
        // The tank was switched to another type meanwhile: give it back as an item.
        const src = infuseSources(recipe.infuse.type)[0];
        const k = src ? Math.floor(recipe.infuse.amount / src.amount) : 0;
        if (src && k > 0) {
          add(state, src.item, k);
          back.push({ item: src.item, n: k });
        }
      }
    }
    slot.item = null;
    slot.recipe = null;
    slot.progress = 0;
    slot.required = 0;
  }
  return back;
}

/**
 * Take a port's contents back to storage (an input lane also gives back what
 * it was working on). Taking something out also stops its auto-feed.
 */
export function unloadMachine(state: GameState, uid: number, slot: Port | 'out', events: GameEvent[], lane?: number): void {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m) return;
  const back: Stack[] = [];
  const give = (s: Stack) => {
    const same = back.find((b) => b.item === s.item);
    if (same) same.n += s.n;
    else back.push({ ...s });
  };
  if (slot === 'input' && m.lanes.length > 0) {
    for (const [i, l] of m.lanes.entries()) {
      if (lane !== undefined && i !== lane) continue;
      if (l.queue) {
        add(state, l.queue.item, l.queue.n);
        give(l.queue);
        l.queue = null;
      }
      for (const s of cancelLanes(state, m, i)) give(s);
      delete m.feeds[`in${i}`];
    }
  } else if (slot === 'input' || slot === 'store') {
    if (m.input) {
      add(state, m.input.item, m.input.n);
      give(m.input);
      m.input = null;
    }
    delete m.feeds.store;
  } else if (slot === 'fuel') {
    if (m.fuel) {
      add(state, m.fuel.item, m.fuel.n);
      give(m.fuel);
      m.fuel = null;
    }
    delete m.feeds.fuel;
  } else if (slot === 'infuse') {
    for (const [i, l] of m.lanes.entries()) {
      if (lane !== undefined && i !== lane) continue;
      delete m.feeds[`inf${i}`];
      if (!l.infuse) continue;
      // Infuse is stored as an amount, so it comes back as its basic item
      // (Coal for carbon, Redstone for redstone...). A partial item is lost.
      const src = infuseSources(l.infuse.type)[0];
      const n = src ? Math.floor(l.infuse.amount / src.amount) : 0;
      if (src && n > 0) {
        add(state, src.item, n);
        give({ item: src.item, n });
      }
      l.infuse = null;
    }
  } else if (slot === 'out') {
    for (const o of m.out) {
      add(state, o.item, o.n);
      give(o);
    }
    m.out = [];
  }
  for (const stack of back) events.push({ type: 'unloaded', uid, stack });
}

/** Point a port at a side (or at nothing). */
export function setSide(state: GameState, uid: number, port: PortId, side: Side | null): void {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m) return;
  if (side) m.sides[port] = side;
  else delete m.sides[port];
}

/** Auto-feed a port with an item from storage (or stop). Starts right away. */
export function setFeed(state: GameState, uid: number, port: PortId, item: ItemId | null, events: GameEvent[]): void {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m) return;
  if (!item) {
    delete m.feeds[port];
    return;
  }
  const kind = portKind(port);
  if (!fits(m, item, kind === 'store' && getMachine(m.item)!.kind === 'enchanter' ? 'input' : kind)) return;
  m.feeds[port] = item;
  feedPort(state, m, getMachine(m.item)!, port, item, events);
}

function portKind(port: PortId): Port {
  if (/^inf\d+$/.test(port)) return 'infuse';
  return /^in\d+$/.test(port) ? 'input' : (port as Port);
}

/** The lane an input (in2) or an infuse tank (inf2) belongs to. */
function laneIndex(port: PortId): number {
  return Number(port.replace(/^\D+/, ''));
}

export function installUpgrade(state: GameState, uid: number, kind: 'speed' | 'energy', events: GameEvent[]): void {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m) return;
  const def = getMachine(m.item)!;
  if (def.kind !== 'processor' || def.usage === 0) {
    events.push({ type: 'error', message: 'Upgrades only fit powered machines' });
    return;
  }
  if (m[kind] >= BALANCE.maxUpgrades) return;
  if (!take(state, `${kind}_upgrade`, 1)) return;
  m[kind]++;
  retime(m, def);
  events.push({ type: 'loaded', uid, stack: { item: `${kind}_upgrade`, n: 1 }, slot: 'input' });
}

/** Take one speed or energy upgrade back out. */
export function removeUpgrade(state: GameState, uid: number, kind: 'speed' | 'energy', events: GameEvent[]): void {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m || (kind !== 'speed' && kind !== 'energy') || !(m[kind] > 0)) return;
  m[kind]--;
  retime(m, getMachine(m.item)!);
  add(state, `${kind}_upgrade`, 1);
  events.push({ type: 'unloaded', uid, stack: { item: `${kind}_upgrade`, n: 1 } });
}

/** A new speed counts at once, also for what's already in progress (as in Mekanism). */
function retime(m: MachineInstance, def: MachineDef): void {
  for (const l of m.lanes) if (l.item !== null) l.required = opTime(def, m);
}

/**
 * Turn a machine into the next one up where it stands: a furnace into an
 * Energized Smelter, that into a Basic Smelting Factory, and so on. It keeps
 * its contents, progress, sides, auto-feed and upgrades.
 */
export function upgradeMachine(state: GameState, uid: number, events: GameEvent[], using?: ItemId): void {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m) return;
  const error = using ? factoryUpgradeError(m.item, using) : null;
  if (error) return void events.push({ type: 'error', message: error });
  const up = MACHINE_UPGRADES.get(m.item);
  if (!up) return void events.push({ type: 'error', message: `${getItem(m.item).name} has no upgrade` });
  const missing = up.needs.filter((s) => (state.inv[s.item] ?? 0) < s.n);
  if (missing.length) {
    const list = missing.map((s) => `${s.n - (state.inv[s.item] ?? 0)} ${getItem(s.item).name}`).join(', ');
    events.push({ type: 'error', message: `${getItem(up.to).name}: you still need ${list}` });
    return;
  }
  for (const s of up.needs) take(state, s.item, s.n);
  const def = getMachine(up.to)!;
  if (!def.burnsFuel && m.lanes.length > 0) {
    // A furnace's fuel, and the furnace itself, aren't part of the electric one.
    unloadMachine(state, uid, 'fuel', events);
    delete m.sides.fuel;
    m.burnLeft = 0;
    m.burnTotal = 0;
    if (getMachine(m.item)!.burnsFuel) add(state, m.item, 1);
  }
  m.item = up.to;
  while (m.lanes.length < def.slots) m.lanes.push(newLane());
  retime(m, def);
  events.push({ type: 'upgraded', uid, item: m.item });
  reachGoal(state, m.item, 1, events);
}

/** Joules per tick one active lane of this machine draws. */
export function slotUsage(def: MachineDef, m: MachineInstance): number {
  if (def.usage === 0) return 0;
  return Math.floor((def.usage * BALANCE.speedEnergyTable[m.speed]! * BALANCE.energyUpgradeTable[m.energy]!) / 1_000_000);
}

/** Milli-ticks for one operation. */
export function opTime(def: MachineDef, m: MachineInstance): number {
  return def.ticksPerOp * BALANCE.speedTimeTable[m.speed]!;
}

// ── Auto-feed ───────────────────────────────────────────────────────────────

/** Where an auto-fed port stands: how full it is and how much more it takes. */
interface FeedSlot {
  m: MachineInstance;
  port: PortId;
  /** Items in it now (infuse counted in items of `item`). */
  have: number;
  /** Items it holds when topped up. */
  target: number;
  /** Ready for a refill (half empty or less). */
  low: boolean;
  /** Crates and hoppers only get what the machines don't need. */
  storage: boolean;
}

function feedSlot(m: MachineInstance, def: MachineDef, port: PortId, item: ItemId): FeedSlot | null {
  const at = (have: number, target: number, storage = false): FeedSlot | null =>
    target > 0 ? { m, port, have, target, low: have <= target / 2, storage } : null;
  if (portKind(port) === 'infuse') {
    const inf = getItem(item).infuse;
    const tank = m.lanes[laneIndex(port)]?.infuse;
    if (!inf || !m.lanes[laneIndex(port)] || (tank && tank.type !== inf.type)) return null; // let another type run out first
    // A small buffer, not a full tank, so one machine doesn't drain storage.
    const want = Math.min(BALANCE.infuseCapacity, BALANCE.feedInfuse);
    return at(Math.floor((tank?.amount ?? 0) / inf.amount), Math.floor(want / inf.amount));
  }
  if (port === 'fuel') {
    if (m.fuel && m.fuel.item !== item) return null;
    return at(m.fuel?.n ?? 0, BALANCE.feedFuel);
  }
  if (port === 'store') {
    if (m.input && m.input.item !== item) return null;
    return at(m.input?.n ?? 0, portCap(def), def.kind !== 'enchanter');
  }
  const l = m.lanes[laneIndex(port)];
  if (!l || (l.queue && l.queue.item !== item)) return null; // something came in from a side: let it finish
  return at(l.queue?.n ?? 0, BALANCE.feedInput);
}

function fill(state: GameState, slot: FeedSlot, item: ItemId, n: number, events: GameEvent[]): void {
  if (n <= 0) return;
  const { m, port } = slot;
  const kind = portKind(port);
  if (kind === 'infuse') {
    loadMachine(state, m.uid, item, n, events, 'infuse', laneIndex(port));
  } else if (kind === 'store') {
    loadMachine(state, m.uid, item, n, events, getMachine(m.item)!.kind === 'enchanter' ? 'input' : 'store');
  } else if (kind === 'fuel') {
    loadMachine(state, m.uid, item, n, events, 'fuel');
  } else {
    loadMachine(state, m.uid, item, n, events, 'input', laneIndex(port));
  }
}

/** Fill one port right away (when auto-feed is switched on). */
function feedPort(state: GameState, m: MachineInstance, def: MachineDef, port: PortId, item: ItemId, events: GameEvent[]): void {
  const slot = feedSlot(m, def, port, item);
  if (slot) fill(state, slot, item, Math.min(state.inv[item] ?? 0, slot.target - slot.have), events);
}

/**
 * Auto-feed for the whole base, once a tick. When any slot fed with an item is
 * half empty, every slot fed with that item shares what's in storage: the
 * emptiest (by how much it holds when full) gets the next one, so when an
 * item runs short all the machines keep going on a little rather than some
 * running full while others stop. Crates and hoppers get only the leftovers.
 */
function distributeFeeds(state: GameState, events: GameEvent[]): void {
  let groups: Map<ItemId, FeedSlot[]> | null = null;
  for (const m of state.machines) {
    for (const port in m.feeds) {
      const item = m.feeds[port as PortId]!;
      if ((state.inv[item] ?? 0) <= 0) continue;
      const slot = feedSlot(m, MACHINES.get(m.item)!, port as PortId, item);
      if (!slot) continue;
      groups ??= new Map();
      const list = groups.get(item);
      if (list) list.push(slot);
      else groups.set(item, [slot]);
    }
  }
  if (!groups) return;
  for (const [item, slots] of groups) {
    if (!slots.some((x) => x.low)) continue;
    let left = state.inv[item] ?? 0;
    const give = slots.map(() => 0);
    while (left > 0) {
      let best = -1;
      let bestKey = Infinity;
      slots.forEach((x, i) => {
        if (x.have + give[i]! >= x.target) return;
        const key = (x.storage ? 1 : 0) + (x.have + give[i]!) / x.target;
        if (key < bestKey) {
          bestKey = key;
          best = i;
        }
      });
      if (best < 0) break;
      give[best]!++;
      left--;
    }
    slots.forEach((x, i) => fill(state, x, item, give[i]!, events));
  }
}

// ── Moving items between neighbours ─────────────────────────────────────────

const outCount = (m: MachineInstance) => m.out.reduce((a, o) => a + o.n, 0);

/**
 * Put up to n items into a machine from a neighbour (not from storage). With
 * `port`, only into that port. Returns how many it took.
 */
function accept(m: MachineInstance, item: ItemId, n: number, from: Side | null, port?: PortId): number {
  const def = getMachine(m.item)!;
  const kind = port ? portKind(port) : slotFor(m, item);
  if (!kind || n <= 0 || !fits(m, item, kind)) return 0;
  if (kind === 'store') {
    if (m.input && m.input.item !== item) return 0;
    const cap = def.kind === 'hopper' ? BALANCE.hopperCapacity : portCap(def);
    const k = Math.min(n, cap - (m.input?.n ?? 0));
    if (k > 0) m.input = { item, n: (m.input?.n ?? 0) + k };
    return Math.max(0, k);
  }
  if (kind === 'fuel') {
    if ((m.fuel && m.fuel.item !== item) || (m.feeds.fuel && m.feeds.fuel !== item)) return 0;
    const k = Math.min(n, BALANCE.queuePerSlot - (m.fuel?.n ?? 0));
    if (k > 0) m.fuel = { item, n: (m.fuel?.n ?? 0) + k };
    return Math.max(0, k);
  }
  if (kind === 'infuse') {
    const inf = getItem(item).infuse!;
    const l = m.lanes[port ? laneIndex(port) : pickTank(m, item)];
    if (!l || (l.infuse && l.infuse.type !== inf.type)) return 0;
    const held = l.infuse?.amount ?? 0;
    const k = Math.min(n, Math.floor((BALANCE.infuseCapacity - held) / inf.amount));
    if (k > 0) l.infuse = { type: inf.type, amount: held + k * inf.amount };
    return Math.max(0, k);
  }
  if (m.lanes.length === 0) return 0;
  const i = port ? laneIndex(port) : pickLane(m, item, from);
  const l = m.lanes[i];
  if (!l) return 0;
  if (l.queue && l.queue.item !== item) return 0;
  const feed = m.feeds[`in${i}`];
  if (feed && feed !== item) return 0;
  const k = Math.min(n, BALANCE.queuePerSlot - (l.queue?.n ?? 0));
  if (k > 0) l.queue = { item, n: (l.queue?.n ?? 0) + k };
  return Math.max(0, k);
}

/** What a neighbour offers to take: its finished output, or a hopper's or crate's contents. */
function offers(src: MachineInstance): Stack[] {
  const def = getMachine(src.item)!;
  const list = [...src.out];
  if ((def.kind === 'crate' || def.kind === 'hopper') && src.input) list.push(src.input);
  return list;
}

function takeFrom(src: MachineInstance, stack: Stack, n: number): void {
  stack.n -= n;
  if (stack.n > 0) return;
  if (src.input === stack) src.input = null;
  else src.out = src.out.filter((o) => o !== stack);
}

/** Does any neighbour take from this machine? Then its output waits for them instead of going to storage. */
function isPulledFrom(state: GameState, m: MachineInstance): boolean {
  for (const side of SIDES) {
    const n = neighbour(state, m, side);
    if (!n) continue;
    const facing = OPPOSITE[side];
    if (Object.entries(n.sides).some(([p, s]) => p !== 'out' && s === facing)) return true;
  }
  return false;
}

function stepTransfers(state: GameState): void {
  const hopperTurn = state.tick % BALANCE.hopperTicks === 0;
  for (const m of state.machines) {
    const def = getMachine(m.item)!;
    // Pushing: a machine's output (or a hopper's contents) into the neighbour its output faces.
    const outSide = m.sides.out;
    if (outSide) {
      const to = neighbour(state, m, outSide);
      if (to) {
        if (def.kind === 'hopper') {
          if (hopperTurn && m.input) {
            const k = accept(to, m.input.item, 1, OPPOSITE[outSide]);
            if (k) takeFrom(m, m.input, k);
          }
        } else {
          let budget = BALANCE.transferPerTick;
          for (const o of [...m.out]) {
            const k = accept(to, o.item, Math.min(o.n, budget), OPPOSITE[outSide]);
            if (k) takeFrom(m, o, k);
            budget -= k;
            if (budget <= 0) break;
          }
        }
      }
    }
    // Pulling: each input that faces a side takes what fits from the neighbour there.
    for (const [port, side] of Object.entries(m.sides) as Array<[PortId, Side]>) {
      if (port === 'out') continue;
      const src = neighbour(state, m, side);
      if (!src) continue;
      let budget = def.kind === 'hopper' ? (hopperTurn ? 1 : 0) : BALANCE.transferPerTick;
      for (const o of offers(src)) {
        if (budget <= 0) break;
        const k = accept(m, o.item, Math.min(o.n, budget), side, port);
        if (k) takeFrom(src, o, k);
        budget -= k;
      }
    }
  }
}

// ── Running machines ────────────────────────────────────────────────────────

function burnFuel(m: MachineInstance, ticksPerItem: (item: ItemId) => number): boolean {
  if (m.burnLeft > 0) return true;
  if (!m.fuel || m.fuel.n <= 0) return false;
  const ticks = ticksPerItem(m.fuel.item);
  m.fuel.n--;
  if (m.fuel.n === 0) m.fuel = null;
  m.burnLeft = ticks;
  m.burnTotal = ticks;
  return true;
}

const burnTicksOf = (item: ItemId): number => getItem(item).burnTicks ?? 0;
const bioTicks = (): number => BALANCE.bioFuelTicks;

function windOutput(tick: number, max: number): number {
  const p = BALANCE.windPeriodTicks;
  const phase = tick % p;
  const tri = phase < p / 2 ? phase : p - phase; // 0 .. p/2
  return BALANCE.windMin + Math.floor(((max - BALANCE.windMin) * tri * 2) / p);
}

export function isDay(tick: number): boolean {
  return tick % BALANCE.dayLengthTicks < BALANCE.dayLengthTicks / 2;
}

/** Advance all machines and the power grid by one tick. */
export function stepMachines(state: GameState, events: GameEvent[]): void {
  const grid = state.power;
  let capacity = 0;
  let generated = 0;
  distributeFeeds(state, events);

  // 1. Generators produce power.
  for (const m of state.machines) {
    const def = MACHINES.get(m.item)!;
    if (def.kind === 'storage') capacity += def.capacity ?? 0;
    if (def.kind !== 'generator') continue;
    capacity += def.capacity ?? 0;
    let out = 0;
    switch (def.genKind) {
      case 'burn':
      case 'bio': {
        const wantsPower = grid.stored < grid.capacity || grid.capacity === 0 || grid.demanded > 0;
        const lit = m.burnLeft > 0 || (wantsPower && burnFuel(m, def.genKind === 'bio' ? bioTicks : burnTicksOf));
        if (lit) {
          m.burnLeft--;
          out = def.generates ?? 0;
        }
        // With fuel but a full grid it waits rather than burning fuel for nothing.
        m.status = lit ? 'running' : m.fuel ? 'standby' : 'no-fuel';
        break;
      }
      case 'solar':
        out = isDay(state.tick) ? (def.generates ?? 0) : 0;
        m.status = out > 0 ? 'running' : 'idle';
        break;
      case 'wind':
        out = windOutput(state.tick, def.generates ?? 0);
        m.status = 'running';
        break;
    }
    generated += out;
  }

  // 2. Processors start work and add up their power demand. An EMP blast or
  // a freeze takes every electric machine and defense offline.
  const offline = state.effects.offline > 0;
  let demand = 0;
  const active: MachineInstance[] = [];
  const defenses: Array<{ m: MachineInstance; def: MachineDef; want: number }> = [];
  // One of each defense works at a time; the others stand by as spares.
  const first = new Map<string, MachineInstance>();
  for (const m of state.machines) {
    const def = MACHINES.get(m.item)!;
    if (def.defense && !first.has(def.defense)) first.set(def.defense, m);
  }
  if (!first.has('emp')) state.emp.charge = 0;
  for (const m of state.machines) {
    const def = MACHINES.get(m.item)!;
    if (def.kind === 'hopper' || def.kind === 'crate') continue;
    if (def.kind === 'defense') {
      if (offline) {
        m.status = 'offline';
        continue;
      }
      if (first.get(def.defense!) !== m) {
        m.status = 'spare';
        continue;
      }
      let want = 0;
      if (def.defense === 'radar') want = def.usage;
      else if (def.defense === 'emp') want = Math.min(def.usage, (def.capacity ?? 0) - state.emp.charge);
      if (want === 0) m.status = 'ready'; // a charged EMP Tower, or the forcefield
      if (want > 0) {
        demand += want;
        defenses.push({ m, def, want });
      }
      continue;
    }
    if (def.kind !== 'processor') continue;
    if (offline && def.usage > 0) {
      m.status = 'offline';
      continue;
    }
    startLanes(m, def);
    const working = m.lanes.filter((s) => s.item !== null).length;
    if (working === 0) {
      const queued = m.lanes.some((l) => l.queue);
      m.status = queued ? (def.process === 'infusing' ? 'no-infuse' : 'idle') : 'no-input';
      if (def.burnsFuel && m.burnLeft > 0) m.burnLeft--;
      continue;
    }
    if (m.lanes.every((l) => !l.item || l.progress >= l.required) && outCount(m) >= BALANCE.outputBuffer) {
      m.status = 'blocked';
      continue;
    }
    if (def.burnsFuel) {
      const lit = burnFuel(m, burnTicksOf);
      if (!lit) {
        m.status = 'no-fuel';
        continue;
      }
      m.burnLeft--;
      m.status = 'running';
      advance(state, m, 1000, events);
      continue;
    }
    demand += working * slotUsage(def, m);
    active.push(m);
  }

  // 3. Balance the grid: everything slows down evenly in a brownout.
  const available = grid.stored + generated;
  let ratio = 1000;
  if (demand > 0 && available < demand) {
    ratio = Math.floor((available * 1000) / demand);
    grid.stored = 0;
  } else {
    grid.stored = Math.min(capacity, available - demand);
  }
  grid.capacity = capacity;
  grid.generated = generated;
  grid.demanded = demand;
  grid.used = Math.min(demand, available);
  grid.ratio = ratio;

  // 4. Powered processors advance.
  for (const m of active) {
    m.status = ratio === 0 ? 'no-power' : 'running';
    if (ratio > 0) advance(state, m, ratio, events);
  }

  // 5. Defenses: radar needs full power, the EMP Tower charges.
  for (const { m, def, want } of defenses) {
    const got = Math.floor((want * ratio) / 1000);
    if (def.defense === 'radar') m.status = ratio >= 1000 ? 'running' : 'no-power';
    else if (def.defense === 'emp') {
      state.emp.charge = Math.min(def.capacity ?? 0, state.emp.charge + got);
      m.status = got > 0 ? 'charging' : 'no-power';
    }
  }
  for (const m of state.machines) if (m.item === 'emp_tower') m.charge = state.emp.charge;
  // The forcefield draws nothing until something hits it (match.ts).
  state.shield.up = first.has('projector') && !offline;

  // 6. Items move between neighbours.
  stepTransfers(state);
}

/** Is the EMP Tower charged and able to fire? */
export function pulseReady(state: GameState): boolean {
  return state.effects.offline === 0 && state.machines.some((m) => m.item === 'emp_tower') && state.emp.charge >= MACHINES.get('emp_tower')!.capacity!;
}

/** Trigger the EMP Tower: for a few seconds everything hostile that comes into its radius is destroyed (see match.ts). */
export function firePulse(state: GameState, events: GameEvent[]): void {
  if (!pulseReady(state)) {
    const message = !state.machines.some((m) => m.item === 'emp_tower') ? 'Build an EMP Tower first' : state.effects.offline > 0 ? 'The EMP Tower is offline' : 'The EMP Tower is still charging';
    events.push({ type: 'error', message });
    return;
  }
  state.emp.charge = 0;
  state.emp.pulse = COMBAT.empPulseTicks;
  events.push({ type: 'empFired', side: 0 });
}

/** Powered, working radar? */
export function hasRadar(state: GameState): boolean {
  return state.effects.offline === 0 && state.machines.some((m) => m.item === 'radar_station' && m.status === 'running');
}

function startLanes(m: MachineInstance, def: MachineDef): void {
  for (const lane of m.lanes) {
    const q = lane.queue;
    if (lane.item !== null || !q) continue;
    const recipe = findRecipe(def, q.item, lane.infuse?.type);
    if (!recipe || q.n < recipe.in.n) continue;
    if (recipe.infuse) {
      if (!lane.infuse || lane.infuse.type !== recipe.infuse.type || lane.infuse.amount < recipe.infuse.amount) continue;
      lane.infuse.amount -= recipe.infuse.amount;
      if (lane.infuse.amount === 0) lane.infuse = null;
    }
    q.n -= recipe.in.n;
    lane.item = q.item;
    if (q.n === 0) lane.queue = null;
    lane.recipe = recipe.id;
    lane.progress = 0;
    lane.required = opTime(def, m);
  }
}

function advance(state: GameState, m: MachineInstance, amount: number, events: GameEvent[]): void {
  // Output waits in the machine when it's going to a neighbour; otherwise it goes to storage.
  const hold = !!m.sides.out || isPulledFrom(state, m);
  for (const slot of m.lanes) {
    if (slot.item === null) continue;
    slot.progress = Math.min(slot.required, slot.progress + amount);
    if (slot.progress < slot.required) continue;
    const recipe = slotRecipe(slot);
    if (recipe) {
      if (hold) {
        if (outCount(m) + recipe.out.n > BALANCE.outputBuffer) continue; // full: wait
        const same = m.out.find((o) => o.item === recipe.out.item);
        if (same) same.n += recipe.out.n;
        else m.out.push({ ...recipe.out });
      } else {
        add(state, recipe.out.item, recipe.out.n, events);
      }
      m.made += recipe.out.n;
      if (recipe.process === 'smelting') state.stats.smelted += recipe.out.n;
      events.push({ type: 'machineOutput', uid: m.uid, produced: { ...recipe.out }, consumed: { ...recipe.in } });
    }
    slot.item = null;
    slot.recipe = null;
    slot.progress = 0;
    slot.required = 0;
  }
}

export function refreshUnlocks(state: GameState, events: GameEvent[]): void {
  const set = (key: string, on: boolean) => {
    if (on && !state.unlocks[key]) {
      state.unlocks[key] = true;
      events.push({ type: 'unlock', key });
    }
  };
  set('table', (state.inv['crafting_table'] ?? 0) > 0);
  set('nether', (state.inv['nether_portal'] ?? 0) > 0);
}

/** Items that supply an infuse type, smallest portion first (Coal before Enriched Carbon). */
export function infuseSources(type: string): Array<{ item: ItemId; amount: number }> {
  const list: Array<{ item: ItemId; amount: number }> = [];
  for (const it of ITEMS.values()) if (it.infuse?.type === type) list.push({ item: it.id, amount: it.infuse.amount });
  return list.sort((a, b) => a.amount - b.amount);
}
