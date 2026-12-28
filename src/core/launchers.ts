// ICBM launchers on one player's base: assemble from parts, arm, disarm.
// Firing needs the other base, so it lives in match.ts.
import { getItem } from '../data/items';
import { COMBAT, isLaunchable, WARHEAD_BY_MISSILE } from '../data/combat';
import type { GameEvent } from './events';
import { add, take } from './inventory';
import type { GameState } from './state';
import type { ItemId } from './types';

export const launcherParts = (tier: number): ItemId[] => [
  `launcher_platform_t${tier}`,
  `launcher_frame_t${tier}`,
  `launcher_panel_t${tier}`,
];

export function canAssemble(state: GameState, tier: number): boolean {
  return launcherParts(tier).every((p) => (state.inv[p] ?? 0) > 0);
}

export function assembleLauncher(state: GameState, tier: number, events: GameEvent[]): void {
  if (tier < 1 || tier > 3) return;
  if (state.silos.length >= COMBAT.maxLaunchers) {
    events.push({ type: 'error', message: `A base holds ${COMBAT.maxLaunchers} launchers: dismantle one first` });
    return;
  }
  if (!canAssemble(state, tier)) {
    events.push({ type: 'error', message: `A Tier ${tier} launcher needs a platform, support frame and control panel` });
    return;
  }
  for (const p of launcherParts(tier)) take(state, p, 1);
  const uid = state.nextUid++;
  state.silos.push({ uid, tier, missile: null, cooldown: 0 });
  events.push({ type: 'assembled', side: 0, uid, tier });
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
  for (const p of launcherParts(s.tier)) add(state, p, 1);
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
