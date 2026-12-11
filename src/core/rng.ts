// Seeded PRNG (mulberry32). The whole state is one uint32 kept inside GameState,
// so saving, replaying and peer-to-peer lockstep all reproduce the same rolls.
// Never use Math.random() in the simulation.

export function nextRandom(state: { rng: number }): number {
  let t = (state.rng = (state.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** Integer in [min, max], inclusive. */
export function randInt(state: { rng: number }, min: number, max: number): number {
  if (max <= min) return min;
  return min + (nextRandom(state) % (max - min + 1));
}

/** True with probability perMille / 1000. */
export function chance(state: { rng: number }, perMille: number): boolean {
  if (perMille >= 1000) return true;
  if (perMille <= 0) return false;
  return nextRandom(state) % 1000 < perMille;
}

/** Pick by integer weight. Returns -1 when the list is empty. */
export function weightedIndex(state: { rng: number }, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  if (total <= 0) return -1;
  let roll = nextRandom(state) % total;
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i]!;
    if (roll < 0) return i;
  }
  return weights.length - 1;
}
