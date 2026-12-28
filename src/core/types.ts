// Shared type definitions for game data and simulation state.
// All simulation numbers are integers so the game stays deterministic across
// browsers (online matches run the same simulation on both sides: see src/net/).

export type ItemId = string;

/** Where a piece of data came from. `assumed` marks values we could not read from the mod files. */
export type Source = 'vanilla' | 'mekanism' | 'icbm' | 'voltz' | 'atomic' | 'mffs' | 'assumed' | 'game';

export type ItemCategory =
  | 'raw'
  | 'ore'
  | 'ingot'
  | 'dust'
  | 'gem'
  | 'component'
  | 'tool'
  | 'machine'
  | 'generator'
  | 'storage'
  | 'explosive'
  | 'missile'
  | 'launcher'
  | 'defense'
  | 'block'
  | 'food'
  | 'armor'
  | 'book'
  | 'structure';

export type ToolKind = 'pickaxe' | 'axe' | 'shovel' | 'sword' | 'rod' | 'paxel' | 'hammer' | 'igniter';

export type ArmorSlot = 'head' | 'chest' | 'legs' | 'feet';

/** Gear that runs on energy instead of wearing out. Recharges from the base's power. */
export interface Powered {
  /** Joules it holds. */
  capacity: number;
  /** Joules per use (one block, one hit). */
  perUse: number;
}

export interface ToolStats {
  kind: ToolKind;
  /** Harvest tier: -1 hand, 0 wood/gold, 1 stone, 2 iron, 3 diamond. */
  tier: number;
  /** Progress added per click. */
  power: number;
  durability: number;
}

export interface ItemDef {
  id: ItemId;
  name: string;
  category: ItemCategory;
  /** Base colour for the generated icon. */
  color: string;
  /** Optional second colour (ore specks, stripes). */
  accent?: string;
  tool?: ToolStats;
  armor?: { slot: ArmorSlot; points: number; durability: number };
  /** Hunger points restored and saturation (×10) when eaten. */
  food?: { hunger: number; saturation: number; effect?: { kind: 'hunger' | 'poison'; ticks: number; chance: number } };
  /** How well it takes enchantments (vanilla/Mekanism enchantability). */
  enchantability?: number;
  powered?: Powered;
  /** Fuel value in ticks when burned in a furnace or heat generator. */
  burnTicks?: number;
  /** Infusion value for the Metallurgic Infuser. */
  infuse?: { type: InfuseType; amount: number };
  /** Explosive / missile tier (ICBM). */
  tier?: number;
  description?: string;
  source: Source;
}

export type InfuseType = 'carbon' | 'redstone' | 'diamond' | 'obsidian' | 'tin';

export interface Stack {
  item: ItemId;
  n: number;
}

/** Crafting-grid recipe. Shaped recipes keep the real 3x3 pattern for display and animation. */
export interface CraftRecipe {
  id: string;
  out: Stack;
  /** Rows of the crafting grid, each up to 3 chars. Space = empty cell. */
  shape?: string[];
  key?: Record<string, ItemId>;
  /** Shapeless ingredients (one entry per grid cell). */
  shapeless?: ItemId[];
  /** Items returned after crafting (e.g. empty buckets). */
  returns?: Stack[];
  /** Tools used in the recipe: they lose one durability instead of being consumed. */
  tools?: ItemId[];
  /** Structures (portals) are built from piles of items rather than a 3x3 grid. */
  structure?: Stack[];
  source: Source;
  note?: string;
}

export type ProcessKind = 'smelting' | 'enriching' | 'crushing' | 'infusing';

export interface MachineRecipe {
  id: string;
  process: ProcessKind;
  in: Stack;
  out: Stack;
  /** Second output with a chance in per-mille (e.g. sawdust). Not used yet. */
  infuse?: { type: InfuseType; amount: number };
  source: Source;
}

export interface MachineDef {
  item: ItemId;
  kind: 'processor' | 'generator' | 'storage' | 'hopper' | 'crate' | 'defense' | 'enchanter' | 'anvil' | 'grindstone';
  /** What a defense block does. */
  defense?: DefenseKind;
  process?: ProcessKind;
  /** Parallel processing slots (factories). */
  slots: number;
  /** Ticks per operation at zero speed upgrades. */
  ticksPerOp: number;
  /** Joules per tick while running (0 = burns fuel items instead). */
  usage: number;
  /** Burns fuel items (vanilla furnace). */
  burnsFuel?: boolean;
  /** Generators: joules per tick produced. */
  generates?: number;
  genKind?: 'burn' | 'solar' | 'wind' | 'bio';
  /** Internal energy buffer (generators, cubes). */
  capacity?: number;
  /** Tier, shown in the UI (Basic/Advanced/Elite). */
  tierName?: string;
  source: Source;
}

export type DefenseKind = 'radar' | 'emp' | 'projector';

export type ContextId = 'mining' | 'woodcutting' | 'hunting' | 'fishing' | 'nether';

export interface Drop {
  item: ItemId;
  min: number;
  max: number;
  /** Chance per mille (1000 = always). */
  chance: number;
  /** What Fortune does to it (nothing if unset). Formulas: core/loot.ts. */
  fortune?: FortuneRule;
  /** What Looting does to a mob's drop; 'max' if unset. */
  looting?: LootingRule;
}

/** Named after the vanilla 1.7.10 block whose Fortune formula applies. */
export type FortuneRule = 'ore' | 'redstone' | 'glowstone' | 'melon' | 'flint' | 'sapling' | 'apple' | 'grass' | 'crop';

/**
 * Vanilla 1.7.10 Looting: raises the most that can drop (max), adds a separate
 * 0 to level roll (add), makes a rare drop likelier (rare), the spider eye's own
 * odds (eye), or nothing (none).
 */
export type LootingRule = 'max' | 'add' | 'rare' | 'eye' | 'none';

export interface GatherTarget {
  id: string;
  name: string;
  color: string;
  accent?: string;
  /** Progress needed to finish (block hardness / mob health). */
  hardness: number;
  /** Minimum tool tier (-1 = bare hands). */
  minTier: number;
  /** Tool kind needed; defaults to the context's tool. */
  tool?: ToolKind;
  weight: number;
  drops: Drop[];
  /** Consumes this item when gathered (e.g. an empty bucket for lava). */
  consumes?: Stack;
  /**
   * Fights back: once engaged it deals `damage` half-hearts every `every` ticks
   * (0 = never on its own) until it dies, plus a `chance` per mille of a hit
   * each time you swing. An exploding one (creeper, TNT trap) goes off once and is gone.
   */
  hostile?: { damage: number; every: number; chance: number; explode?: boolean };
  /** Only turns up by day or by night. */
  time?: 'day' | 'night';
  /** Experience for finishing it. */
  xp?: number;
  /** A mob or animal: Looting works on it. */
  mob?: boolean;
}

export interface GatherZone {
  id: string;
  name: string;
  /** Minimum tool tier to enter the zone. */
  minTier: number;
  /** An item that must be in storage to go there (kept, not used up). */
  needs?: ItemId;
  needsHint?: string;
  /** Chip colour for discoveries. */
  color?: string;
  /** A discovery: the fixed run of target ids it holds. It closes once they're done. */
  temporary?: readonly string[];
  /** A biome: hidden until you stumble on it while gathering in the same tab, then open for good. */
  biome?: boolean;
  /** Discoveries this zone can turn up: [zone id, chance per mille per finished target]. */
  discover?: ReadonlyArray<readonly [string, number]>;
  targets: GatherTarget[];
}

export interface GatherContext {
  id: ContextId;
  name: string;
  tool: ToolKind;
  zones: GatherZone[];
  /** Locked until this flag is set in state.unlocks. */
  unlock?: string;
  lockedHint?: string;
}

export interface Goal {
  id: string;
  item: ItemId;
  n: number;
  age: string;
  blurb: string;
}
