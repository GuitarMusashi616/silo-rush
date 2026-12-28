// The training rival: a scripted opponent that follows a timetable instead
// of playing the economy. It builds its base and fires through the same
// actions a player uses, so its missiles, radar and shields behave exactly
// like yours. A real AI that gathers and crafts replaces it later.
import { ABM, COMBAT, WARHEAD_BY_MISSILE, tierForRange } from '../data/combat';
import { add } from './inventory';
import { pulseReady } from './machines';
import { launcherParts } from './launchers';
import type { Match } from './match';
import { matchApply } from './match';
import { randInt } from './rng';
import type { ItemId } from './types';

export type Difficulty = 'recruit' | 'soldier' | 'veteran' | 'warlord';

export interface RivalPlan {
  id: Difficulty;
  name: string;
  blurb: string;
  /** Seconds into the match. Infinity = never. */
  launcher: number;
  volley: number;
  radar: number;
  abm: number;
  emp: number;
  shield: number;
  t2: number;
  t3: number;
  /** [from second, missiles] — later entries are preferred. */
  arsenal: Array<[number, ItemId[]]>;
}

const never = Infinity;

export const RIVALS: readonly RivalPlan[] = [
  {
    id: 'recruit',
    name: 'Recruit',
    blurb: 'First missile around 15:00, one every 2 minutes. No EMP or shields.',
    launcher: 900, volley: 120, radar: 1500, abm: 2100, emp: never, shield: never, t2: 1800, t3: never,
    arsenal: [
      [0, ['condensed_missile']],
      [1500, ['shrapnel_missile', 'incendiary_missile']],
      [2400, ['fragmentation_missile', 'chemical_missile']],
    ],
  },
  {
    id: 'soldier',
    name: 'Soldier',
    blurb: 'Launches from 10:00, every 75 s. Radar at 12:00, EMP Tower at 30:00.',
    launcher: 600, volley: 75, radar: 720, abm: 900, emp: 1800, shield: 2400, t2: 1200, t3: 2700,
    arsenal: [
      [0, ['condensed_missile', 'shrapnel_missile']],
      [900, ['incendiary_missile', 'debilitation_missile', 'anvil_missile']],
      [1500, ['fragmentation_missile', 'sonic_missile', 'contagious_missile']],
      [2400, ['thermobaric_missile', 'emp_missile']],
      [3300, ['nuclear_missile']],
    ],
  },
  {
    id: 'veteran',
    name: 'Veteran',
    blurb: 'Launches from 7:00, every 50 s. Full defenses by 25:00, nukes at 30:00.',
    launcher: 420, volley: 50, radar: 480, abm: 600, emp: 1080, shield: 1500, t2: 780, t3: 1500,
    arsenal: [
      [0, ['condensed_missile', 'shrapnel_missile', 'anvil_missile']],
      [600, ['fragmentation_missile', 'chemical_missile', 'incendiary_missile', 'homing_missile']],
      [1080, ['thermobaric_missile', 'breaching_missile', 'emp_missile']],
      [1800, ['nuclear_missile', 'endothermic_missile', 'hypersonic_missile']],
      [2700, ['antimatter_missile']],
    ],
  },
  {
    id: 'warlord',
    name: 'Warlord',
    blurb: 'Launches from 5:00, every 35 s. Antimatter by 35:00. Good luck.',
    launcher: 300, volley: 35, radar: 300, abm: 360, emp: 720, shield: 900, t2: 540, t3: 1080,
    arsenal: [
      [0, ['condensed_missile', 'shrapnel_missile', 'homing_missile']],
      [420, ['fragmentation_missile', 'contagious_missile', 'attractive_missile']],
      [720, ['thermobaric_missile', 'breaching_missile', 'emp_missile']],
      [1200, ['nuclear_missile', 'hypersonic_missile', 'endothermic_missile']],
      [2100, ['antimatter_missile', 'red_matter_missile']],
    ],
  },
];

export function getRival(id: Difficulty): RivalPlan {
  return RIVALS.find((r) => r.id === id) ?? RIVALS[1]!;
}

export interface RivalState {
  difficulty: Difficulty;
  /** Stages already built. */
  done: Record<string, boolean>;
  /** Machines the rival wants standing; it rebuilds one every 90 s. */
  want: Record<ItemId, number>;
  rebuildAt: number;
  nextVolley: number;
  strikeSilo: number | null;
  abmSilo: number | null;
  abmAt: number;
}

export function createRival(difficulty: Difficulty): RivalState {
  return { difficulty, done: {}, want: {}, rebuildAt: 0, nextVolley: 0, strikeSilo: null, abmSilo: null, abmAt: 0 };
}

const SIDE = 1;

export function stepRival(match: Match, r: RivalState): void {
  if (match.tick % 20 !== 0) return;
  const plan = getRival(r.difficulty);
  const t = match.tick / 20;
  const p = match.players[SIDE]!;
  const act = (a: Parameters<typeof matchApply>[2]) => matchApply(match, SIDE, a);

  const build = (item: ItemId, n: number) => {
    r.want[item] = (r.want[item] ?? 0) + n;
    for (let i = 0; i < n; i++) {
      add(p, item, 1);
      act({ t: 'place', item });
    }
  };
  const stage = (key: string, at: number, fn: () => void) => {
    if (!r.done[key] && t >= at) {
      r.done[key] = true;
      fn();
    }
  };

  stage('power', plan.launcher - 30, () => {
    build('wind_generator', 2);
    build('basic_energy_cube', 1);
  });
  stage('radar', plan.radar, () => build('radar_station', 1));
  stage('emp', plan.emp, () => {
    build('wind_generator', 3);
    build('emp_tower', 1);
  });
  stage('shield', plan.shield, () => {
    build('wind_generator', 3);
    build('forcefield_projector', 1);
    build('coercion_deriver', 1);
    build('fortron_capacitor', 1);
  });

  // Rebuild what missiles wrecked, one machine at a time.
  if (match.tick >= r.rebuildAt) {
    for (const [item, n] of Object.entries(r.want)) {
      if (p.machines.filter((m) => m.item === item).length < n) {
        add(p, item, 1);
        act({ t: 'place', item });
        r.rebuildAt = match.tick + 90 * 20;
        break;
      }
    }
  }

  // EMP pulse: at the first missile on its radar that gets within reach before
  // the next look. Like a player it can't tell what's coming, so decoys work.
  const close = match.missiles.some((m) => m.to === SIDE && m.from !== SIDE && m.seen && m.dist - m.pos - m.speed * 20 <= COMBAT.empRadius * 1000);
  if (close && pulseReady(p)) act({ t: 'pulse' });

  // Strike launcher: upgrade as the timetable allows.
  if (t >= plan.launcher) {
    const tier = t >= plan.t3 ? 3 : t >= plan.t2 ? 2 : 1;
    const silo = p.silos.find((s) => s.uid === r.strikeSilo);
    if (!silo || (silo.tier < tier && silo.cooldown === 0)) {
      if (silo) act({ t: 'dismantle', uid: silo.uid });
      for (const part of launcherParts(tier)) add(p, part, 1);
      act({ t: 'assemble', tier });
      r.strikeSilo = p.silos[p.silos.length - 1]?.uid ?? null;
      if (!r.nextVolley) r.nextVolley = match.tick;
    }
  }

  // Defensive launcher with anti-ballistic missiles, re-armed every minute.
  if (t >= plan.abm) {
    if (r.abmSilo === null) {
      for (const part of launcherParts(1)) add(p, part, 1);
      act({ t: 'assemble', tier: 1 });
      r.abmSilo = p.silos[p.silos.length - 1]?.uid ?? null;
    }
    const silo = p.silos.find((s) => s.uid === r.abmSilo);
    if (silo && !silo.missile && match.tick >= r.abmAt) {
      add(p, ABM, 1);
      act({ t: 'arm', uid: silo.uid, item: ABM });
      r.abmAt = match.tick + 60 * 20;
    }
  }

  // Volleys.
  const strike = p.silos.find((s) => s.uid === r.strikeSilo);
  if (!strike || match.tick < r.nextVolley || strike.cooldown > 0) return;
  if (COMBAT.launcherRange[strike.tier]! < match.distance) return; // can't reach yet
  if (!strike.missile) {
    const item = pickMissile(match, plan, strike.tier, t);
    if (!item) return;
    add(p, item, 1);
    act({ t: 'arm', uid: strike.uid, item });
  }
  const before = p.combat.fired;
  act({ t: 'fire', uid: strike.uid });
  if (p.combat.fired > before) {
    const jitter = randInt(p, -plan.volley * 4, plan.volley * 4); // ±20%
    r.nextVolley = match.tick + plan.volley * 20 + jitter;
  }
}

function pickMissile(match: Match, plan: RivalPlan, tier: number, t: number): ItemId | null {
  const p = match.players[SIDE]!;
  const unlocked = plan.arsenal.filter(([at]) => t >= at);
  if (!unlocked.length) return null;
  // 60%: newest weapons; otherwise anything unlocked so far.
  const pool = randInt(p, 0, 9) < 6 ? unlocked[unlocked.length - 1]![1] : unlocked.flatMap(([, items]) => items);
  const usable = pool.filter((m) => (WARHEAD_BY_MISSILE.get(m)?.tier ?? 9) <= tier + 1);
  const list = usable.length ? usable : unlocked.flatMap(([, items]) => items).filter((m) => (WARHEAD_BY_MISSILE.get(m)?.tier ?? 9) <= tier + 1);
  if (!list.length) return null;
  return list[randInt(p, 0, list.length - 1)]!;
}

/** The launcher tier this match's distance needs. */
export function neededTier(match: Match): number {
  return tierForRange(match.distance);
}
