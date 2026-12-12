// Player survival numbers, after vanilla Minecraft (normal difficulty), scaled
// to integers: exhaustion in thousandths (4000 = one food point), saturation in
// tenths. A clicker is a lot of swings, so each click costs less than a vanilla hit.
export const SURVIVAL = {
  maxHp: 20,
  maxFood: 20,
  /** Saturation (×10) on a new game: vanilla starts you at 5. */
  startSaturation: 50,
  exhaustionPerFood: 4000,
  /** Each swing at a block or tree. */
  exhaustMine: 20,
  /** Each swing at a mob. */
  exhaustAttack: 40,
  /** Extra when you finish a block or kill a mob. */
  exhaustFinish: 25,
  /** Taking a hit (vanilla 0.3). */
  exhaustHurt: 300,
  /** Healing half a heart (vanilla 3.0). */
  exhaustRegen: 3000,
  /** Heal half a heart every this many ticks while food >= regenFood (vanilla 80). */
  regenTicks: 80,
  regenFood: 18,
  /** Starving: lose half a heart every this many ticks, down to starveFloor. */
  starveTicks: 80,
  starveFloor: 1,
  /** Ticks you wait after dying. */
  respawnTicks: 200,
  /** Powered gear recharges from the base grid at this many J/t. */
  rechargePerTick: 2000,
} as const;

/** Experience needed to go from level L to L + 1 (vanilla 1.8 curve). */
export function xpToNext(level: number): number {
  if (level < 16) return 2 * level + 7;
  if (level < 31) return 5 * level - 38;
  return 9 * level - 158;
}
