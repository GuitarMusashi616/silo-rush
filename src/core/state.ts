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

export interface MachineInstance {
  uid: number;
  item: ItemId;
  /** Queued input (single item type). */
  input: Stack | null;
  /** Queued fuel (furnace, heat generator, bio generator). */
  fuel: Stack | null;
  burnLeft: number;
  burnTotal: number;
  infuse: { type: InfuseType; amount: number } | null;
  slots: MachineSlot[];
  speed: number;
  energy: number;
  autoFeed: boolean;
  /** What auto-feed pulls into the input queue. */
  feedItem: ItemId | null;
  /** Status for the UI. */
  status: 'idle' | 'running' | 'no-power' | 'no-fuel' | 'no-infuse' | 'no-input' | 'charging' | 'ready' | 'offline';
  /** Defenses: EMP Tower charge in joules. */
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

/** An assembled ICBM launcher (platform + support frame + control panel). */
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
  /** Durability used on the top instance of crafting tools held in inventory (hammer, flint and steel). */
  wear: Record<ItemId, number>;
  equipped: Partial<Record<ToolKind, ToolSlot>>;
  armor: Partial<Record<ArmorSlot, ToolSlot>>;
  player: Player;
  /** Enchantments of gear put back in storage, keyed like `wear` ("equipped:<item>"). */
  enchStash: Record<string, Record<string, number>>;
  /** Picks the Enchanting Table's offers; changes after each enchant (like vanilla 1.8's seed). */
  enchantSeed: number;
  fight?: Fight | null;
  finds?: Partial<Record<ContextId, Find>>;
  gather: Record<ContextId, GatherProgress>;
  machines: MachineInstance[];
  nextUid: number;
  power: PowerGrid;
  unlocks: Record<string, boolean>;
  /** Tick at which each goal/milestone item was first obtained. */
  splits: Record<string, number>;
  stats: { clicks: number; crafts: number; gathered: number; smelted: number };
  base: { hp: number; maxHp: number };
  silos: Silo[];
  /** Ticks left on status effects from enemy warheads. */
  effects: { sick: number; offline: number; offlineCause: string };
  /** Forcefield: fortron stored, capacity, and whether it's projected. */
  shield: { fortron: number; capacity: number; up: boolean };
  combat: { fired: number; hits: number; intercepted: number; damageDealt: number };
  /** The last stack thrown away, so it can be undone for a short while. */
  lastTrash?: { item: ItemId; n: number; tick: number } | null;
}

export function createState(seed: number): GameState {
  const s = seed >>> 0;
  return {
    version: 2,
    seed: s,
    rng: s,
    tick: 0,
    inv: {},
    wear: {},
    equipped: {},
    armor: {},
    player: newPlayer(),
    enchStash: {},
    fight: null,
    finds: {},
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
    shield: { fortron: 0, capacity: 0, up: false },
    combat: { fired: 0, hits: 0, intercepted: 0, damageDealt: 0 },
  };
}

export function newPlayer(): Player {
  return { hp: SURVIVAL.maxHp, food: SURVIVAL.maxFood, saturation: SURVIVAL.startSaturation, exhaustion: 0, xp: 0, timer: 0, dead: 0, eat: null };
}

/** Fill in fields added since a save was written, so old saves keep working. */
export function upgradeState(s: GameState): GameState {
  s.armor ??= {};
  s.player ??= newPlayer();
  s.enchStash ??= {};
  s.enchantSeed ??= (s.seed * 2654435761) >>> 0;
  s.finds ??= {};
  // The Night Fields became the Plains.
  if (s.gather.hunting.zone === 'night') s.gather.hunting = { zone: 'plains', target: null, progress: 0 };
  return s;
}

export function count(state: GameState, item: ItemId): number {
  return state.inv[item] ?? 0;
}
