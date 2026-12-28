// How many of a drop you get, with Fortune (blocks) and Looting (mobs). The
// formulas are vanilla 1.7.10's, applied to this game's own base amounts.
import { chance, randInt } from './rng';
import type { Drop } from './types';

/** Vanilla rolls 1 in 20 for a sapling, 1 in 16 / 12 / 10 with Fortune. */
const SAPLING = [20, 16, 12, 10];
/** 1 in 200 for an apple, 1 in 180 / 160 / 120. */
const APPLE = [200, 180, 160, 120];

/** Chance per mille that the drop happens at all. */
export function dropOdds(d: Drop, fortune: number, looting: number): number {
  const lv = Math.min(3, fortune);
  if (lv > 0) {
    // Gravel: 1 in 10 for flint, then 1 in 7, 1 in 4 and always.
    if (d.fortune === 'flint') return Math.min(1000, Math.floor((d.chance * 10) / (10 - 3 * lv)));
    if (d.fortune === 'sapling') return Math.min(1000, Math.floor((d.chance * SAPLING[0]!) / SAPLING[lv]!));
    if (d.fortune === 'apple') return Math.min(1000, Math.floor((d.chance * APPLE[0]!) / APPLE[lv]!));
  }
  if (looting > 0) {
    // Rare drops: 5 in 200, plus 1 in 200 per level.
    if (d.looting === 'rare') return Math.min(1000, Math.floor((d.chance * (5 + looting)) / 5));
    // Spider eyes: a failed roll gets another try that fails 1 time in (level + 1).
    if (d.looting === 'eye') return 1000 - Math.floor((1000 - d.chance) / (looting + 1));
  }
  return d.chance;
}

/** Roll one drop. `looting` must be 0 for anything that isn't a mob. */
export function rollDrop(state: { rng: number }, d: Drop, fortune: number, looting: number): number {
  if (!chance(state, dropOdds(d, fortune, looting))) return 0;
  const rule = looting > 0 ? (d.looting ?? 'max') : 'none';
  let n = randInt(state, d.min, rule === 'max' ? d.max + looting : d.max);
  if (rule === 'add') n += randInt(state, 0, looting);
  if (fortune <= 0) return n;
  switch (d.fortune) {
    case 'ore':
      // Coal, diamond, lapis, quartz: ×1 to ×(level + 1), with ×1 twice as likely as each of the others.
      return n * (Math.max(0, randInt(state, 0, fortune + 1) - 1) + 1);
    case 'redstone':
      return n + randInt(state, 0, fortune);
    case 'glowstone':
      return Math.min(4, n + randInt(state, 0, fortune));
    case 'melon':
      return Math.min(9, n + randInt(state, 0, fortune));
    case 'grass':
      return n + randInt(state, 0, fortune * 2);
    case 'crop':
      // One more try per level, each 8 in 15.
      for (let i = 0; i < fortune; i++) if (chance(state, 533)) n++;
      return n;
    default:
      return n;
  }
}
