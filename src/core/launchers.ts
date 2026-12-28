// ICBM launchers on one player's base: place, upgrade, arm, disarm.
// Firing needs the other base, so it lives in match.ts.
import { getItem } from '../data/items';
import { COMBAT, isLaunchable, WARHEAD_BY_MISSILE } from '../data/combat';
import type { GameEvent } from './events';
import { add, take } from './inventory';
import type { GameState } from './state';
import type { ItemId } from './types';

export const LAUNCHER = 'launcher_t1';

/** The item that takes a launcher from this tier to the next, or null at the top. */
export function launcherUpgrade(tier: number): ItemId | null {
  return tier >= 1 && tier < 3 ? `launcher_t${tier + 1}_upgrade` : null;
}

export function isLauncherUpgrade(item: ItemId): boolean {
  return item === launcherUpgrade(1) || item === launcherUpgrade(2);
}

/** Why an upgrade can't go on a launcher of this tier, or null if it can. */
export function launcherUpgradeError(tier: number, upgrade: ItemId): string | null {
  const next = launcherUpgrade(tier);
  if (next === upgrade) return null;
  if (!next || upgrade === launcherUpgrade(tier - 1)) return `This launcher is already Tier ${tier}`;
  return `This launcher needs the ${getItem(next).name} first`;
}

export function assembleLauncher(state: GameState, events: GameEvent[]): void {
  if (state.silos.length >= COMBAT.maxLaunchers) {
    events.push({ type: 'error', message: `A base holds ${COMBAT.maxLaunchers} launchers: dismantle one first` });
    return;
  }
  if (!take(state, LAUNCHER, 1)) {
    events.push({ type: 'error', message: `Craft a ${getItem(LAUNCHER).name} first` });
    return;
  }
  const uid = state.nextUid++;
  state.silos.push({ uid, tier: 1, missile: null, cooldown: 0 });
  events.push({ type: 'assembled', side: 0, uid, tier: 1 });
}

/** Raise a launcher one tier where it stands. It keeps its missile, and its reload if it's reloading. */
export function upgradeLauncher(state: GameState, uid: number, events: GameEvent[], using?: ItemId): void {
  const s = state.silos.find((x) => x.uid === uid);
  if (!s) return;
  const item = launcherUpgrade(s.tier);
  const error = using || !item ? launcherUpgradeError(s.tier, using ?? '') : null;
  if (error || !item) return void events.push({ type: 'error', message: error ?? '' });
  if (!take(state, item, 1)) return void events.push({ type: 'error', message: `You need a ${getItem(item).name}` });
  s.tier++;
  events.push({ type: 'launcherUpgraded', uid, tier: s.tier });
}

export function dismantleLauncher(state: GameState, uid: number, events: GameEvent[]): void {
  const i = state.silos.findIndex((s) => s.uid === uid);
  if (i < 0) return;
  const s = state.silos[i]!;
  // Otherwise rebuilding it would skip the reload.
  if (s.cooldown > 0) {
    events.push({ type: 'error', message: `Launcher reloading: wait ${Math.ceil(s.cooldown / 20)}s to dismantle it` });
    return;
  }
  if (s.missile) add(state, s.missile, 1);
  add(state, LAUNCHER, 1);
  for (let t = 1; t < s.tier; t++) add(state, launcherUpgrade(t)!, 1);
  state.silos.splice(i, 1);
}

export function armSilo(state: GameState, uid: number, item: ItemId, events: GameEvent[]): void {
  const s = state.silos.find((x) => x.uid === uid);
  if (!s) return;
  if (!isLaunchable(item)) {
    events.push({ type: 'error', message: `${getItem(item).name} can't be launched` });
    return;
  }
  const wh = WARHEAD_BY_MISSILE.get(item);
  if (wh && wh.tier > s.tier + 1) {
    // A launcher carries missiles up to one tier above its own (nukes need T2, antimatter T3).
    events.push({ type: 'error', message: `${getItem(item).name} needs a Tier ${wh.tier - 1} launcher` });
    return;
  }
  if (!take(state, item, 1)) return;
  if (s.missile) add(state, s.missile, 1);
  s.missile = item;
  events.push({ type: 'armed', side: 0, uid, item });
}

export function disarmSilo(state: GameState, uid: number, events: GameEvent[]): void {
  const s = state.silos.find((x) => x.uid === uid);
  if (!s?.missile) return;
  add(state, s.missile, 1);
  events.push({ type: 'disarmed', side: 0, uid, item: s.missile });
  s.missile = null;
}
