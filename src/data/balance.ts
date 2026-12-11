// Tunable numbers. Keep everything an integer so the simulation is deterministic.
export const BALANCE = {
  ticksPerSecond: 20,
  /** Progress added per click with bare hands. */
  handPower: 1,
  /** Length of a full day/night cycle (solar output), in ticks. 6 minutes. */
  dayLengthTicks: 7200,
  /** Wind cycles between 60 and 480 J/t over this many ticks. */
  windPeriodTicks: 2400,
  windMin: 60,
  /** Bio-Generator: ticks of output per bio fuel (assumed). */
  bioFuelTicks: 200,
  /** Max items queued per machine slot. */
  queuePerSlot: 64,
  /** Auto-feed tops a machine up when its queue drops below this per slot. */
  autoFeedThreshold: 8,
  /** Metallurgic Infuser buffer size. */
  infuseCapacity: 1000,
  /** Mekanism's UpgradeModifier is 10: 8 speed upgrades make a machine 10x faster. */
  maxUpgrades: 8,
  /** Ticks multiplier ×1000 for 0..8 speed upgrades: 10^(-n/8). */
  speedTimeTable: [1000, 750, 562, 422, 316, 237, 178, 133, 100],
  /** Energy per tick multiplier ×1000 for 0..8 speed upgrades: 10^(2n/8). */
  speedEnergyTable: [1000, 1778, 3162, 5623, 10000, 17783, 31623, 56234, 100000],
  /** Energy per tick multiplier ×1000 for 0..8 energy upgrades: 10^(-n/8). */
  energyUpgradeTable: [1000, 750, 562, 422, 316, 237, 178, 133, 100],
  /** Ticks simulated at most per animation frame when catching up. */
  maxCatchUpTicksPerFrame: 400,
} as const;
