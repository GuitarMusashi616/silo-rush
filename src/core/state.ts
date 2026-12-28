import { COMBAT } from '../data/combat';
import { SURVIVAL } from '../data/survival';
import type { ArmorSlot, ContextId, InfuseType, ItemId, Stack, ToolKind } from './types';

export interface ToolSlot {
  item: ItemId;
  /** Durability used so far (for powered gear: uses drained from its charge). */
  damage: number;
  /** Enchantments and their levels. */
  ench?: Record<string, number>;
  /** Times it has been on an anvil (each doubles the next extra cost). */
  work?: number;
}

export interface Player {
  hp: number;
  food: number;
  /** Saturation ×10: burned before food. */
  saturation: number;
  /** Exhaustion in thousandths; every 4000 costs a saturation or food point. */
  exhaustion: number;
  /** Total experience points. */
  xp: number;
  /** Ticks since the last heal or starvation hit. */
  timer: number;
  /** Ticks until respawn; 0 when alive. */
  dead: number;
  /** The food eaten automatically when hungry. */
  eat: ItemId | null;
  /** Ticks left on food effects: Hunger (from rotten flesh, raw chicken) and Poison (spider eyes). */
  hunger?: number;
  poison?: number;
}

/** A mob you're fighting: it hits you on its own timer until it dies or you leave it. */
export interface Fight {
  ctx: ContextId;
  target: string;
  /** Ticks until its next hit. */
  timer: number;
  /** Ticks since you last swung at it; after 10 s you've walked away. */
  idle: number;
}

/** A discovery that's open: the zone, the zone it was found from, and what's left in it. */
export interface Find {
  zone: string;
  from: string;
  left: string[];
}

export interface GatherProgress {
  zone: string;
  /** Target currently being mined/hunted; null when a new one must be rolled. */
  target: string | null;
  progress: number;
}

export interface MachineSlot {
  /** Item being processed in this slot, or null when idle. */
  item: ItemId | null;
  recipe: string | null;
  /** Progress in milli-ticks (1000 = one tick at full speed). */
  progress: number;
  /** Milli-ticks needed to finish. */
  required: number;
}

/** One input of a processor: its queue and the operation it feeds. Factories have 3, 5 or 7. */
export interface Lane extends MachineSlot {
  queue: Stack | null;
  /** Infusers: this lane's own infuse tank. */
  infuse: { type: InfuseType; amount: number } | null;
}

/** A side of a machine in the base grid. */
export type Side = 'up' | 'down' | 'left' | 'right';

/**
 * A machine's ports: each input lane (in0, in1...), each lane's infuse tank in
 * an infuser (inf0, inf1...), the fuel, a hopper's or crate's contents (store)
 * and the output (out).
 */
export type PortId = `in${number}` | `inf${number}` | 'fuel' | 'store' | 'out';

export interface MachineInstance {
  uid: number;
  item: ItemId;
  /** Cell in the base grid (BASE_COLS wide), counted row by row. */
  pos: number;
  /** Enchanting Table: its bookshelves. Hopper and Crate: what they hold. */
  input: Stack | null;
  /** Queued fuel (furnace, heat generator, bio generator). */
  fuel: Stack | null;
  burnLeft: number;
  burnTotal: number;
  /** Processors: one per parallel operation. */
  lanes: Lane[];
  /** Finished items waiting to move to a neighbour (only when the output has a side or a neighbour pulls). */
  out: Stack[];
  /** The side each port faces: inputs take from there, the output pushes there. */
  sides: Partial<Record<PortId, Side>>;
  /** Auto-feed: the item each port keeps topping up from storage. */
  feeds: Partial<Record<PortId, ItemId>>;
  speed: number;
  energy: number;
  /** Status for the UI. */
  status: 'idle' | 'running' | 'no-power' | 'no-fuel' | 'no-infuse' | 'no-input' | 'charging' | 'ready' | 'offline' | 'blocked' | 'standby' | 'spare';
  /** EMP Tower: the base's shared charge in joules (see GameState.emp). */
  charge: number;
  /** Output produced in total (for the card). */
  made: number;
}

export interface PowerGrid {
  stored: number;
  capacity: number;
  /** Last tick's numbers for the UI. */
  generated: number;
  demanded: number;
  used: number;
  /** Supply ratio per mille last tick. */
  ratio: number;
}

/** An ICBM launcher standing in the base. */
export interface Silo {
  uid: number;
  tier: number;
  missile: ItemId | null;
  /** Ticks until it can fire again. */
  cooldown: number;
}

export interface GameState {
  version: 2;
  seed: number;
  rng: number;
  tick: number;
  inv: Record<ItemId, number>;
  /** Used or enchanted pieces in storage, by item. They're part of the count in `inv` (see inventory.ts). */
  gear: Record<ItemId, ToolSlot[]>;
  /** Durability used on the top instance of crafting tools held in inventory (hammer, flint and steel). */
  wear: Record<ItemId, number>;
  equipped: Partial<Record<ToolKind, ToolSlot>>;
  armor: Partial<Record<ArmorSlot, ToolSlot>>;
  player: Player;
  /** Picks the Enchanting Table's offers; changes after each enchant (like vanilla 1.8's seed). */
  enchantSeed: number;
  fight?: Fight | null;
  finds?: Partial<Record<ContextId, Find>>;
  gather: Record<ContextId, GatherProgress>;
  machines: MachineInstance[];
  nextUid: number;
  power: PowerGrid;
  unlocks: Record<string, boolean>;
  /** Biomes found so far, as "context:zone". */
  biomes?: Record<string, boolean>;
  /** Tick at which each goal/milestone item was first obtained. */
  splits: Record<string, number>;
  stats: { clicks: number; crafts: number; gathered: number; smelted: number };
  base: { hp: number; maxHp: number };
  silos: Silo[];
  /** Ticks left on status effects from enemy warheads. */
  effects: { sick: number; offline: number; offlineCause: string };
  /** Is a forcefield projected? It burns stored power to absorb damage (see match.ts). */
  shield: { up: boolean };
  /** All EMP Towers share one charge (J). `pulse`: ticks left on a triggered pulse. */
  emp: { charge: number; pulse: number };
  combat: { fired: number; hits: number; intercepted: number; damageDealt: number };
  /** The last stack thrown away, so it can be undone for a short while. */
  lastTrash?: { item: ItemId; n: number; tick: number; gear?: ToolSlot[] } | null;
}

export function createState(seed: number): GameState {
  const s = seed >>> 0;
  return {
    version: 2,
    seed: s,
    rng: s,
    tick: 0,
    inv: {},
    gear: {},
    wear: {},
    equipped: {},
    armor: {},
    player: newPlayer(),
    fight: null,
    finds: {},
    biomes: {},
    enchantSeed: (s * 2654435761) >>> 0,
    gather: {
      mining: { zone: 'surface', target: null, progress: 0 },
      woodcutting: { zone: 'forest', target: null, progress: 0 },
      hunting: { zone: 'plains', target: null, progress: 0 },
      fishing: { zone: 'river', target: null, progress: 0 },
      nether: { zone: 'wastes', target: null, progress: 0 },
    },
    machines: [],
    nextUid: 1,
    power: { stored: 0, capacity: 0, generated: 0, demanded: 0, used: 0, ratio: 1000 },
    unlocks: {},
    splits: {},
    stats: { clicks: 0, crafts: 0, gathered: 0, smelted: 0 },
    base: { hp: COMBAT.baseHp, maxHp: COMBAT.baseHp },
    silos: [],
    effects: { sick: 0, offline: 0, offlineCause: '' },
    shield: { up: false },
    emp: { charge: 0, pulse: 0 },
    combat: { fired: 0, hits: 0, intercepted: 0, damageDealt: 0 },
  };
}

export function newPlayer(): Player {
  return { hp: SURVIVAL.maxHp, food: SURVIVAL.maxFood, saturation: SURVIVAL.startSaturation, exhaustion: 0, xp: 0, timer: 0, dead: 0, eat: null };
}

/** Fill in fields added since a save was written, so old saves keep working. */
export function upgradeState(s: GameState): GameState {
  s.armor ??= {};
  s.emp ??= { charge: 0, pulse: 0 };
  s.player ??= newPlayer();
  upgradeGear(s);
  s.shield = { up: s.shield?.up ?? false };
  s.enchantSeed ??= (s.seed * 2654435761) >>> 0;
  s.finds ??= {};
  s.biomes ??= {};
  // Wherever you already are stays open.
  for (const [ctx, g] of Object.entries(s.gather)) s.biomes[`${ctx}:${g.zone}`] = true;
  refundRemoved(s);
  upgradeLauncherParts(s);
  upgradeMachines(s);
  // The factory goal became the Energized Smelter and the Basic Factory Upgrade.
  const factory = s.splits['factory'];
  const smelter = /^energized_smelter$|_smelting_factory$/;
  if (s.machines.some((m) => smelter.test(m.item)) || Object.keys(s.inv).some((id) => smelter.test(id))) s.splits['smelter'] ??= factory ?? s.tick;
  if (factory !== undefined) {
    s.splits['smelter'] ??= factory;
    s.splits['factory_upgrade'] ??= factory;
  }
  // The Night Fields became the Plains.
  if (s.gather.hunting.zone === 'night') s.gather.hunting = { zone: 'plains', target: null, progress: 0 };
  return s;
}

export function count(state: GameState, item: ItemId): number {
  return state.inv[item] ?? 0;
}

function renamePort(ports: Partial<Record<string, unknown>>): void {
  if (ports['infuse'] !== undefined) ports['inf0'] = ports['infuse'];
  delete ports['infuse'];
}

/** Saves that remembered the wear and enchantments of only one stored piece per item. */
function upgradeGear(s: GameState): void {
  const old = s as GameState & { enchStash?: Record<string, Record<string, number>> };
  const stash = old.enchStash ?? {};
  delete old.enchStash;
  if (s.gear) return;
  s.gear = {};
  for (const key of new Set([...Object.keys(s.wear), ...Object.keys(stash)])) {
    if (!key.startsWith('equipped:')) continue;
    const item = key.slice('equipped:'.length);
    const slot: ToolSlot = { item, damage: s.wear[key] ?? 0 };
    if (stash[key]) slot.ench = stash[key];
    if (s.wear[`work:${item}`]) slot.work = s.wear[`work:${item}`];
    delete s.wear[key];
    delete s.wear[`work:${item}`];
    if ((s.inv[item] ?? 0) > 0 && (slot.damage || slot.ench || slot.work)) s.gear[item] = [slot];
  }
}

/** Machines the forcefield no longer needs, and what they were made of. */
export const REMOVED: Record<ItemId, Record<ItemId, number>> = {
  coercion_deriver: { steel_ingot: 6, focus_matrix: 1, energy_tablet: 1 },
  fortron_capacitor: { steel_ingot: 4, focus_matrix: 4, energy_tablet: 1 },
};

function refundRemoved(s: GameState): void {
  if (s.lastTrash && REMOVED[s.lastTrash.item]) s.lastTrash = null;
  for (const [item, parts] of Object.entries(REMOVED)) {
    const n = (s.inv[item] ?? 0) + s.machines.filter((m) => m.item === item).length;
    s.machines = s.machines.filter((m) => m.item !== item);
    delete s.inv[item];
    if (n > 0) for (const [part, k] of Object.entries(parts)) s.inv[part] = (s.inv[part] ?? 0) + k * n;
  }
}

/** What each launcher part added at each tier (a higher part was built around the one below). */
const LAUNCHER_PARTS: Record<string, ReadonlyArray<Record<ItemId, number>>> = {
  platform: [{ bronze_ingot: 7, basic_circuit: 1 }, { steel_ingot: 6, advanced_circuit: 1 }, { steel_plate: 6, elite_circuit: 1 }],
  frame: [{ bronze_ingot: 7 }, { steel_ingot: 6 }, { steel_plate: 6 }],
  panel: [{ glass: 7, basic_circuit: 1, copper_wire: 1 }, { steel_ingot: 6, advanced_circuit: 1, copper_wire: 1 }, { gold_ingot: 6, elite_circuit: 1, copper_wire: 1 }],
};

/** Launchers used to be crafted in three parts: full sets become a launcher and its upgrades, loose parts their materials. */
function upgradeLauncherParts(s: GameState): void {
  const give = (item: ItemId, n: number) => {
    if (n > 0) s.inv[item] = (s.inv[item] ?? 0) + n;
  };
  if (s.lastTrash && /^launcher_(platform|frame|panel)_t\d$/.test(s.lastTrash.item)) s.lastTrash = null;
  let owned = s.silos.length > 0;
  let upgraded = s.silos.some((x) => x.tier > 1);
  for (const tier of [1, 2, 3]) {
    const have = Object.keys(LAUNCHER_PARTS).map((part) => ({ part, id: `launcher_${part}_t${tier}` })).map((x) => ({ ...x, n: s.inv[x.id] ?? 0 }));
    const sets = Math.min(...have.map((x) => x.n));
    give('launcher_t1', sets);
    for (let t = 2; t <= tier; t++) give(`launcher_t${t}_upgrade`, sets);
    owned ||= sets > 0;
    upgraded ||= sets > 0 && tier > 1;
    for (const { part, id, n } of have) {
      for (const mats of LAUNCHER_PARTS[part]!.slice(0, tier)) for (const [item, k] of Object.entries(mats)) give(item, k * (n - sets));
      delete s.inv[id];
    }
  }
  const { platform, panel, frame } = s.splits;
  if (platform !== undefined && panel !== undefined && frame !== undefined) s.splits['launcher'] ??= Math.max(platform, panel, frame);
  else if (owned) s.splits['launcher'] ??= s.tick;
  if (upgraded) s.splits['launcher_t2'] ??= s.tick;
}

/** Saves from before lanes, sides and the base grid; the Logistical Sorter is gone (refunded). */
function upgradeMachines(s: GameState): void {
  const old = s.machines as unknown as Array<MachineInstance & { slots?: MachineSlot[]; feedItem?: ItemId | null; autoFeed?: boolean; infuse?: Lane['infuse'] }>;
  s.machines = [];
  for (const [i, m] of old.entries()) {
    if (m.item === 'logistical_sorter') {
      s.inv['iron_ingot'] = (s.inv['iron_ingot'] ?? 0) + 7;
      s.inv['basic_circuit'] = (s.inv['basic_circuit'] ?? 0) + 1;
      s.inv['piston'] = (s.inv['piston'] ?? 0) + 1;
      continue;
    }
    if (!m.lanes) {
      const slots = m.slots ?? [];
      m.lanes = slots.map((x) => ({ ...x, queue: null, infuse: null }));
      // The old shared input queue goes to the first lane; the enchanting table keeps its shelves.
      if (m.lanes.length > 0 && m.input) {
        m.lanes[0]!.queue = m.input;
        m.input = null;
      }
      if (m.autoFeed && m.feedItem && m.lanes.length > 0) m.feeds = { in0: m.feedItem };
      delete m.slots;
      delete m.feedItem;
      delete m.autoFeed;
    }
    m.pos ??= i;
    m.out ??= [];
    m.sides ??= {};
    m.feeds ??= {};
    // The infuser's tank moved into its lane.
    for (const l of m.lanes) l.infuse ??= null;
    if (m.infuse && m.lanes[0]) m.lanes[0].infuse = m.infuse;
    delete m.infuse;
    renamePort(m.feeds);
    renamePort(m.sides);
    s.machines.push(m);
  }
  if (s.inv['logistical_sorter']) {
    const n = s.inv['logistical_sorter'];
    s.inv['iron_ingot'] = (s.inv['iron_ingot'] ?? 0) + 7 * n;
    s.inv['basic_circuit'] = (s.inv['basic_circuit'] ?? 0) + n;
    s.inv['piston'] = (s.inv['piston'] ?? 0) + n;
    delete s.inv['logistical_sorter'];
  }
}
