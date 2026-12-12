import { MAX_SHELVES } from '../data/enchants';
// Machine and power-grid simulation, one tick at a time (20 ticks per second).
import { BALANCE } from '../data/balance';
import { COMBAT } from '../data/combat';
import { ITEMS, getItem } from '../data/items';
import { MACHINES, getMachine } from '../data/machines';
import { MACHINE_RECIPE_BY_ID, PROCESS_BY_INPUT } from './crafting';
import type { GameEvent } from './events';
import { add, take } from './inventory';
import type { GameState, MachineInstance } from './state';
import type { InfuseType, ItemId, MachineDef, MachineRecipe, Stack } from './types';

export function placeMachine(state: GameState, item: ItemId, events: GameEvent[], before: number | null = null): MachineInstance | null {
  const def = getMachine(item);
  if (!def) {
    events.push({ type: 'error', message: `${getItem(item).name} is not a machine` });
    return null;
  }
  if (!take(state, item, 1)) return null;
  const m: MachineInstance = {
    uid: state.nextUid++,
    item,
    input: null,
    fuel: null,
    burnLeft: 0,
    burnTotal: 0,
    infuse: null,
    slots: Array.from({ length: def.slots }, () => ({ item: null, recipe: null, progress: 0, required: 0 })),
    speed: 0,
    energy: 0,
    autoFeed: !!state.unlocks['autofeed'],
    feedItem: null,
    status: 'idle',
    charge: 0,
    made: 0,
  };
  const at = before === null ? -1 : state.machines.findIndex((x) => x.uid === before);
  if (at >= 0) state.machines.splice(at, 0, m);
  else state.machines.push(m);
  events.push({ type: 'placed', uid: m.uid, item });
  refreshUnlocks(state, events);
  return m;
}

export function pickUpMachine(state: GameState, uid: number, events: GameEvent[]): void {
  const idx = state.machines.findIndex((m) => m.uid === uid);
  if (idx < 0) return;
  const m = state.machines[idx]!;
  if (m.input) add(state, m.input.item, m.input.n);
  if (m.fuel) add(state, m.fuel.item, m.fuel.n);
  cancelSlots(state, m);
  if (m.infuse) unloadMachine(state, uid, 'infuse', []);
  if (m.speed) add(state, 'speed_upgrade', m.speed);
  if (m.energy) add(state, 'energy_upgrade', m.energy);
  add(state, m.item, 1);
  state.machines.splice(idx, 1);
  events.push({ type: 'pickedUp', uid, item: m.item });
  refreshUnlocks(state, events);
}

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

function slotRecipe(slot: { recipe: string | null }): MachineRecipe | undefined {
  return slot.recipe ? MACHINE_RECIPE_BY_ID.get(slot.recipe) : undefined;
}

/** Which slot an item would go into for this machine, or null if it can't be used. */
export function slotFor(m: MachineInstance, item: ItemId): 'input' | 'fuel' | 'infuse' | null {
  const def = getMachine(m.item)!;
  const it = ITEMS.get(item);
  if (!it) return null;
  // An Enchanting Table "holds" the bookshelves set around it.
  if (def.kind === 'enchanter') return item === 'bookshelf' ? 'input' : null;
  if (def.kind === 'generator') {
    if (def.genKind === 'burn' && it.burnTicks) return 'fuel';
    if (def.genKind === 'bio' && item === 'bio_fuel') return 'fuel';
    return null;
  }
  if (def.process === 'infusing' && it.infuse) return 'infuse';
  if (findRecipe(def, item)) return 'input';
  if (def.burnsFuel && it.burnTicks) return 'fuel';
  return null;
}

function queueCap(def: MachineDef): number {
  if (def.kind === 'enchanter') return MAX_SHELVES;
  return BALANCE.queuePerSlot * Math.max(1, def.slots);
}

/** Load up to n items from inventory into a machine. Returns how many were loaded. */
export function loadMachine(
  state: GameState,
  uid: number,
  item: ItemId,
  n: number,
  events: GameEvent[],
  slot?: 'input' | 'fuel' | 'infuse',
): number {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m) return 0;
  const def = getMachine(m.item)!;
  const target = slot ?? slotFor(m, item);
  const have = state.inv[item] ?? 0;
  if (!target || have <= 0) {
    if (!target) events.push({ type: 'error', message: `${getItem(item).name} can't go in a ${getItem(m.item).name}` });
    return 0;
  }
  let moved = 0;
  if (target === 'infuse') {
    const inf = getItem(item).infuse!;
    if (m.infuse && m.infuse.amount > 0 && m.infuse.type !== inf.type) {
      events.push({ type: 'error', message: `Infuser holds ${m.infuse.type}; use it up first` });
      return 0;
    }
    const room = Math.floor((BALANCE.infuseCapacity - (m.infuse?.amount ?? 0)) / inf.amount);
    moved = Math.min(n, have, room);
    if (moved <= 0) return 0;
    take(state, item, moved);
    m.infuse = { type: inf.type, amount: (m.infuse?.amount ?? 0) + moved * inf.amount };
  } else {
    const key = target === 'input' ? 'input' : 'fuel';
    const q = m[key];
    if (q && q.item !== item) {
      // Swap: the old stack goes back to storage (the piece already burning stays lit).
      add(state, q.item, q.n);
      m[key] = null;
      events.push({ type: 'unloaded', uid, stack: { ...q } });
    }
    const current = m[key]?.n ?? 0;
    moved = Math.min(n, have, queueCap(def) - current);
    if (moved <= 0) return 0;
    take(state, item, moved);
    m[key] = { item, n: current + moved };
    if (key === 'input') m.feedItem = item;
  }
  events.push({ type: 'loaded', uid, stack: { item, n: moved }, slot: target });
  return moved;
}

/** Stop every operation in progress and give its ingredients (and infuse) back. Returns items refunded. */
function cancelSlots(state: GameState, m: MachineInstance): Stack[] {
  const back: Stack[] = [];
  for (const slot of m.slots) {
    if (!slot.item) continue;
    const recipe = slotRecipe(slot);
    const n = recipe?.in.n ?? 1;
    add(state, slot.item, n);
    back.push({ item: slot.item, n });
    if (recipe?.infuse) {
      const amount = (m.infuse?.type === recipe.infuse.type ? m.infuse.amount : 0) + recipe.infuse.amount;
      if (!m.infuse || m.infuse.type === recipe.infuse.type) m.infuse = { type: recipe.infuse.type, amount: Math.min(BALANCE.infuseCapacity, amount) };
    }
    slot.item = null;
    slot.recipe = null;
    slot.progress = 0;
    slot.required = 0;
  }
  return back;
}

/**
 * Take a machine's input queue (and anything half-processed) or its fuel back
 * to storage. Outputs never wait in a machine: they go straight to storage.
 * Auto-feed is switched off so it doesn't immediately load them again.
 */
export function unloadMachine(state: GameState, uid: number, slot: 'input' | 'fuel' | 'infuse', events: GameEvent[]): void {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m) return;
  const back: Stack[] = [];
  if (slot === 'input') {
    if (m.input) {
      add(state, m.input.item, m.input.n);
      back.push({ ...m.input });
      m.input = null;
    }
    for (const s of cancelSlots(state, m)) {
      const same = back.find((b) => b.item === s.item);
      if (same) same.n += s.n;
      else back.push(s);
    }
    m.feedItem = null;
  } else if (slot === 'fuel' && m.fuel) {
    add(state, m.fuel.item, m.fuel.n);
    back.push({ ...m.fuel });
    m.fuel = null;
  } else if (slot === 'infuse' && m.infuse) {
    // Infuse is stored as an amount, so it comes back as its basic item
    // (Coal for carbon, Redstone for redstone...). A partial item is lost.
    const src = infuseSources(m.infuse.type)[0];
    const n = src ? Math.floor(m.infuse.amount / src.amount) : 0;
    if (src && n > 0) {
      add(state, src.item, n);
      back.push({ item: src.item, n });
    }
    m.infuse = null;
  }
  if (!back.length) return;
  m.autoFeed = false;
  for (const stack of back) events.push({ type: 'unloaded', uid, stack });
}

export function setAutoFeed(state: GameState, uid: number, on: boolean, events: GameEvent[]): void {
  const m = state.machines.find((x) => x.uid === uid);
  if (!m) return;
  if (on && !state.unlocks['autofeed']) {
    events.push({ type: 'error', message: 'Place a Logistical Sorter to unlock auto-feed' });
    return;
  }
  m.autoFeed = on;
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
}

/** Joules per tick one active slot of this machine draws. */
export function slotUsage(def: MachineDef, m: MachineInstance): number {
  if (def.usage === 0) return 0;
  return Math.floor(
    (def.usage * BALANCE.speedEnergyTable[m.speed]! * BALANCE.energyUpgradeTable[m.energy]!) / 1_000_000,
  );
}

/** Milli-ticks for one operation. */
export function opTime(def: MachineDef, m: MachineInstance): number {
  return def.ticksPerOp * BALANCE.speedTimeTable[m.speed]!;
}

const FUEL_PREFERENCE: readonly ItemId[] = ['coal', 'charcoal', 'planks', 'log', 'stick', 'sapling'];

function autoFeed(state: GameState, m: MachineInstance, def: MachineDef, events: GameEvent[]): void {
  if (!m.autoFeed || !state.unlocks['autofeed']) return;
  const threshold = BALANCE.autoFeedThreshold * Math.max(1, def.slots);
  if (def.kind === 'processor' && m.feedItem && (m.input?.n ?? 0) < threshold) {
    const want = queueCap(def) - (m.input?.n ?? 0);
    if ((state.inv[m.feedItem] ?? 0) > 0) loadMachine(state, m.uid, m.feedItem, want, events, 'input');
  }
  const burns = def.burnsFuel || def.genKind === 'burn';
  if (burns && (m.fuel?.n ?? 0) < 4) {
    const fuelItem = m.fuel?.item ?? FUEL_PREFERENCE.find((f) => (state.inv[f] ?? 0) > 0 && f !== m.feedItem);
    if (fuelItem) loadMachine(state, m.uid, fuelItem, 16, events, 'fuel');
  }
  if (def.genKind === 'bio' && (m.fuel?.n ?? 0) < 4 && (state.inv['bio_fuel'] ?? 0) > 0) {
    loadMachine(state, m.uid, 'bio_fuel', 32, events, 'fuel');
  }
  if (def.process === 'infusing' && m.feedItem && (m.infuse?.amount ?? 0) < 100) {
    // Keep the infuser topped up with whatever its current recipe needs.
    const recipe = findRecipe(def, m.feedItem, m.infuse?.type);
    const need = recipe?.infuse?.type;
    if (need) {
      const src = Object.keys(state.inv).find((id) => ITEMS.get(id)?.infuse?.type === need);
      if (src) loadMachine(state, m.uid, src, 16, events, 'infuse');
    }
  }
}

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

  // 1. Generators produce power.
  for (const m of state.machines) {
    const def = MACHINES.get(m.item)!;
    if (def.kind === 'storage') capacity += def.capacity ?? 0;
    if (def.kind !== 'generator') continue;
    capacity += def.capacity ?? 0;
    autoFeed(state, m, def, events);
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
        m.status = lit ? 'running' : 'no-fuel';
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
  let shieldCap = 0;
  let hasProjector = false;
  for (const m of state.machines) {
    const def = MACHINES.get(m.item)!;
    if (def.kind === 'defense') {
      if (def.defense === 'projector') hasProjector = true;
      if (def.defense === 'projector' || def.defense === 'capacitor') shieldCap += def.capacity ?? 0;
    }
  }
  for (const m of state.machines) {
    const def = MACHINES.get(m.item)!;
    if (def.kind === 'defense') {
      if (offline) {
        m.status = 'offline';
        continue;
      }
      let want = 0;
      if (def.defense === 'radar') want = def.usage;
      else if (def.defense === 'emp') want = Math.min(def.usage, (def.capacity ?? 0) - m.charge);
      else if (def.defense === 'deriver' && hasProjector && state.shield.fortron < shieldCap) want = def.usage;
      if (def.defense === 'capacitor' || def.defense === 'projector') m.status = 'running';
      else if (want === 0) m.status = def.defense === 'emp' ? 'ready' : 'idle';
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
    autoFeed(state, m, def, events);
    startSlots(m, def);
    const working = m.slots.filter((s) => s.item !== null).length;
    if (working === 0) {
      m.status = m.input ? (def.process === 'infusing' ? 'no-infuse' : 'idle') : 'no-input';
      if (def.burnsFuel && m.burnLeft > 0) m.burnLeft--;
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

  // 5. Defenses: radar needs full power, the EMP Tower charges, the deriver makes fortron.
  for (const { m, def, want } of defenses) {
    const got = Math.floor((want * ratio) / 1000);
    if (def.defense === 'radar') m.status = ratio >= 1000 ? 'running' : 'no-power';
    else if (def.defense === 'emp') {
      m.charge = Math.min(def.capacity ?? 0, m.charge + got);
      m.status = got > 0 ? 'charging' : 'no-power';
    } else if (def.defense === 'deriver') {
      state.shield.fortron += Math.floor((COMBAT.deriverOutput * ratio) / 1000);
      m.status = got > 0 ? 'running' : 'no-power';
    }
  }
  const sh = state.shield;
  sh.capacity = shieldCap;
  sh.up = hasProjector && !offline && sh.fortron > 0;
  if (sh.up) sh.fortron -= Math.min(sh.fortron, COMBAT.projectorUpkeep);
  sh.fortron = Math.min(sh.fortron, sh.capacity);
}

/** Powered, working radar? */
export function hasRadar(state: GameState): boolean {
  return state.effects.offline === 0 && state.machines.some((m) => m.item === 'radar_station' && m.status === 'running');
}

function startSlots(m: MachineInstance, def: MachineDef): void {
  for (const slot of m.slots) {
    if (slot.item !== null || !m.input) continue;
    const recipe = findRecipe(def, m.input.item, m.infuse?.type);
    if (!recipe || m.input.n < recipe.in.n) continue;
    if (recipe.infuse) {
      if (!m.infuse || m.infuse.type !== recipe.infuse.type || m.infuse.amount < recipe.infuse.amount) continue;
      m.infuse.amount -= recipe.infuse.amount;
      if (m.infuse.amount === 0) m.infuse = null;
    }
    m.input.n -= recipe.in.n;
    slot.item = m.input.item;
    if (m.input.n === 0) m.input = null;
    slot.recipe = recipe.id;
    slot.progress = 0;
    slot.required = opTime(def, m);
  }
}

function advance(state: GameState, m: MachineInstance, amount: number, events: GameEvent[]): void {
  for (const slot of m.slots) {
    if (slot.item === null) continue;
    slot.progress += amount;
    if (slot.progress < slot.required) continue;
    const recipe = slotRecipe(slot);
    if (recipe) {
      add(state, recipe.out.item, recipe.out.n, events);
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
  set('autofeed', state.machines.some((m) => m.item === 'logistical_sorter'));
}

/** Items that supply an infuse type, smallest portion first (Coal before Enriched Carbon). */
export function infuseSources(type: string): Array<{ item: ItemId; amount: number }> {
  const list: Array<{ item: ItemId; amount: number }> = [];
  for (const it of ITEMS.values()) if (it.infuse?.type === type) list.push({ item: it.id, amount: it.infuse.amount });
  return list.sort((a, b) => a.amount - b.amount);
}

/** Reorder the base: move a machine in front of another (or to the end). Layout only. */
export function moveMachine(state: GameState, uid: number, before: number | null): void {
  const from = state.machines.findIndex((m) => m.uid === uid);
  if (from < 0 || uid === before) return;
  const [m] = state.machines.splice(from, 1);
  const to = before === null ? -1 : state.machines.findIndex((x) => x.uid === before);
  if (to >= 0) state.machines.splice(to, 0, m!);
  else state.machines.push(m!);
}
