import { COMBAT } from '../data/combat';
import type { ContextId, InfuseType, ItemId, Stack, ToolKind } from './types';

export interface ToolSlot {
  item: ItemId;
  /** Durability used so far. */
  damage: number;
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
    gather: {
      mining: { zone: 'surface', target: null, progress: 0 },
      woodcutting: { zone: 'forest', target: null, progress: 0 },
      hunting: { zone: 'night', target: null, progress: 0 },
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

export function count(state: GameState, item: ItemId): number {
  return state.inv[item] ?? 0;
}
