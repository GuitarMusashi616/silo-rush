// Combat numbers. Launcher ranges, radar range and EMP Tower radius come from
// the pack's config/ICBM.cfg; damage, flight speed and effects are game
// balance (ICBM's real explosions break blocks, which a web game can't).
import type { ItemId } from '../core/types';

export const COMBAT = {
  baseHp: 1000,
  /** Launcher range in blocks per tier (ICBM.cfg: 1000 / 3000 / 10000). */
  launcherRange: [0, 1000, 3000, 10_000],
  /** Joules taken from the grid to fire, per launcher tier. */
  launchCost: [0, 25_000, 50_000, 100_000],
  /** Ticks before a launcher can fire again, whether it fired a strike or an anti-ballistic missile. */
  reloadTicks: 600,
  /** Launchers per base. Every one kept for defense is one less for attack. */
  maxLaunchers: 4,
  /** ICBM.cfg MAX_DETECTION_RANGE. */
  radarRange: 500,
  /** ICBM.cfg EMP Tower MAX_RADIUS. */
  empRadius: 150,
  /** Ticks an EMP pulse stays up once triggered. */
  empPulseTicks: 60,
  /** An anti-ballistic missile reaches its target in this many ticks. */
  abmFlightTicks: 40,
  /** Chance per mille that an ABM kills its target, by the target's tier. */
  abmHitChance: [0, 800, 600, 400, 250],
  /** Fortron per tick from a powered Coercion Deriver (MFFS.cfg output = 40). */
  deriverOutput: 40,
  /** Fortron per tick the projector burns while the shield is up. */
  projectorUpkeep: 5,
  /** Fortron spent per point of damage the shield absorbs. */
  fortronPerHp: 250,
  /** Ticks a blast keeps the target's electronics offline. */
  empOfflineTicks: 600,
  freezeTicks: 900,
} as const;

export type WarheadEffect = 'fire' | 'sick' | 'emp' | 'freeze' | 'steal' | 'disarm' | 'heal';

export interface Warhead {
  /** Missile item id. */
  missile: ItemId;
  tier: number;
  /** Base damage (bases have 1000 HP). */
  damage: number;
  /** Flight speed in blocks per second. */
  speed: number;
  /** Machines that may be wrecked: [rolls, chance per mille each]. */
  wreck?: [number, number];
  effect?: WarheadEffect;
  /** Strength of the effect: per mille of stacks burnt/stolen, ticks of sickness, HP healed. */
  power?: number;
  /** Ignores the forcefield. */
  breaching?: boolean;
  /** Chance per mille that an ABM hits it, instead of the usual one for its tier. */
  evasive?: number;
  /** Lands on your own base (Rejuvenation). */
  self?: boolean;
  blurb: string;
}

const SPEED = [0, 20, 35, 55, 70];

function w(missile: string, tier: number, damage: number, extra: Partial<Warhead> & { blurb: string }): Warhead {
  return { missile, tier, damage, speed: SPEED[tier]!, ...extra };
}

export const WARHEADS: readonly Warhead[] = [
  w('condensed_missile', 1, 60, { wreck: [1, 200], blurb: 'Plain, cheap, reliable.' }),
  w('shrapnel_missile', 1, 50, { wreck: [1, 350], blurb: 'Shreds machinery.' }),
  w('incendiary_missile', 1, 40, { effect: 'fire', power: 250, blurb: 'Burns 25% of fuel and wood in storage.' }),
  w('debilitation_missile', 1, 20, { effect: 'sick', power: 600, blurb: 'Sickens the enemy: half click power for 30 s.' }),
  w('chemical_missile', 1, 30, { effect: 'sick', power: 900, blurb: 'Poison gas: half click power for 45 s.' }),
  w('anvil_missile', 1, 75, { blurb: 'Heavy rain.' }),
  w('repulsive_missile', 1, 30, { effect: 'disarm', power: 250, blurb: 'Blows tools apart: −25% durability on equipped tools.' }),
  w('attractive_missile', 1, 30, { effect: 'steal', power: 100, blurb: 'Pulls 10% of a random stack back to you.' }),
  w('homing_missile', 1, 50, { evasive: 300, blurb: 'Jinks: ABMs hit it only 30% of the time.' }),
  { ...w('decoy_missile', 1, 0, { blurb: 'An empty shell that flies as fast as a nuke. Baits out EMP pulses and anti-ballistic missiles.' }), speed: SPEED[3]! },
  w('fragmentation_missile', 2, 120, { wreck: [2, 400], blurb: 'Wrecks up to two machines.' }),
  w('contagious_missile', 2, 40, { effect: 'sick', power: 2400, blurb: 'Plague: half click power for 2 minutes.' }),
  w('sonic_missile', 2, 100, { wreck: [1, 600], blurb: 'Shatters machines.' }),
  w('breaching_missile', 2, 150, { breaching: true, blurb: 'Punches straight through forcefields.' }),
  w('rejuvenation_missile', 2, 0, { effect: 'heal', power: 250, self: true, blurb: 'Lands on your own base and repairs 250 HP.' }),
  w('thermobaric_missile', 2, 250, { wreck: [3, 500], effect: 'fire', power: 400, blurb: 'Blast, fire and pressure.' }),
  w('s_mine_missile', 2, 90, { wreck: [1, 300], blurb: 'Bouncing mines.' }),
  w('cluster_missile', 2, 300, { wreck: [3, 300], blurb: 'Splits into several warheads.' }),
  w('nuclear_missile', 3, 500, { wreck: [4, 700], effect: 'fire', power: 500, blurb: 'Flattens most of a base.' }),
  w('emp_missile', 3, 0, { effect: 'emp', blurb: 'Drains all power and shields; electronics offline for 30 s.' }),
  w('exothermic_missile', 3, 200, { wreck: [2, 400], effect: 'fire', power: 600, blurb: 'Lava rain: burns 60% of fuel and wood.' }),
  w('endothermic_missile', 3, 150, { effect: 'freeze', blurb: 'Freezes every machine for 45 s.' }),
  w('anti_gravitational_missile', 3, 250, { wreck: [2, 500], blurb: 'Lifts machines off the ground.' }),
  w('ender_missile', 3, 100, { wreck: [2, 300], blurb: 'Teleports chunks of base away.' }),
  { ...w('hypersonic_missile', 3, 150, { wreck: [1, 400], evasive: 200, blurb: 'Too fast for most defenses.' }), speed: 100 },
  w('nuclear_cluster_missile', 3, 1000, { wreck: [6, 800], effect: 'fire', power: 700, blurb: 'Several nukes at once.' }),
  w('antimatter_missile', 4, 1500, { wreck: [10, 1000], blurb: 'Ends the war.' }),
  w('red_matter_missile', 4, 1500, { wreck: [10, 1000], blurb: 'A black hole where their base was.' }),
];

export const WARHEAD_BY_MISSILE: ReadonlyMap<ItemId, Warhead> = new Map(WARHEADS.map((x) => [x.missile, x]));

export const ABM = 'anti_ballistic_missile';

/** Chance per mille that an anti-ballistic missile hits this one. */
export function abmOdds(item: ItemId): number {
  const wh = WARHEAD_BY_MISSILE.get(item);
  return wh?.evasive ?? COMBAT.abmHitChance[wh?.tier ?? 1]!;
}

/** Can this item go in a launcher? */
export function isLaunchable(item: ItemId): boolean {
  return item === ABM || WARHEAD_BY_MISSILE.has(item);
}

export interface MatchDistance {
  id: string;
  name: string;
  blocks: number;
  blurb: string;
}

export const DISTANCES: readonly MatchDistance[] = [
  { id: 'near', name: 'Neighbors', blocks: 800, blurb: 'Tier 1 launchers reach. 40 s flights.' },
  { id: 'far', name: 'Rivals', blocks: 2500, blurb: 'Needs a Tier 2 launcher. Long warning times.' },
  { id: 'global', name: 'Continents', blocks: 8000, blurb: 'Tier 3 launchers only.' },
];

export function tierForRange(blocks: number): number {
  return COMBAT.launcherRange.findIndex((r, t) => t > 0 && r >= blocks);
}
