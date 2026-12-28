import { describe, expect, it } from 'vitest';
import { COMBAT } from '../data/combat';
import type { GameEvent } from './events';
import { createMatch, matchApply, matchStep, type Match } from './match';
import { getRival } from './rival';
import type { GameState } from './state';

function quietMatch(seed = 7): Match {
  const m = createMatch(seed, { distance: 800, difficulty: 'recruit' });
  m.rival = null; // no scripted opponent unless a test wants one
  return m;
}

function give(p: GameState, item: string, n = 1) {
  p.inv[item] = (p.inv[item] ?? 0) + n;
}

/** Place an energy cube and fill it so launches and defenses have power. */
function power(match: Match, side: number, joules = 1_000_000) {
  const p = match.players[side]!;
  give(p, 'basic_energy_cube');
  matchApply(match, side, { t: 'place', item: 'basic_energy_cube' });
  matchStep(match);
  p.power.stored = joules;
}

function launcher(match: Match, side: number, tier = 1): number {
  const p = match.players[side]!;
  give(p, 'launcher_t1');
  matchApply(match, side, { t: 'assemble' });
  const { uid } = p.silos[p.silos.length - 1]!;
  for (let t = 2; t <= tier; t++) {
    give(p, `launcher_t${t}_upgrade`);
    matchApply(match, side, { t: 'upgradeLauncher', uid });
  }
  return uid;
}

function run(match: Match, ticks: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) out.push(...matchStep(match));
  return out;
}

function launch(match: Match, side: number, missile: string, tier = 1): GameEvent[] {
  const uid = launcher(match, side, tier);
  give(match.players[side]!, missile);
  matchApply(match, side, { t: 'arm', uid, item: missile });
  return matchApply(match, side, { t: 'fire', uid });
}

describe('launchers', () => {
  it('is placed as Tier 1 and upgraded in place, one tier at a time', () => {
    const m = quietMatch();
    const p = m.players[0]!;
    expect(matchApply(m, 0, { t: 'assemble' })[0]?.type).toBe('error');
    const uid = launcher(m, 0);
    const silo = p.silos[0]!;
    Object.assign(silo, { missile: 'condensed_missile', cooldown: 50 });
    const error = (using?: string) => (matchApply(m, 0, { t: 'upgradeLauncher', uid, using })[0] as { message?: string }).message;
    expect(error()).toBe('You need a Tier 2 Launcher Upgrade');
    give(p, 'launcher_t3_upgrade');
    expect(error('launcher_t3_upgrade')).toBe('This launcher needs the Tier 2 Launcher Upgrade first');
    give(p, 'launcher_t2_upgrade', 2);
    matchApply(m, 0, { t: 'upgradeLauncher', uid, using: 'launcher_t2_upgrade' });
    expect(error('launcher_t2_upgrade')).toMatch(/Tier 3 Launcher Upgrade first|already Tier 2/);
    matchApply(m, 0, { t: 'upgradeLauncher', uid });
    expect(error()).toBe('This launcher is already Tier 3');
    expect(silo).toEqual({ uid, tier: 3, missile: 'condensed_missile', cooldown: 50 });
    silo.cooldown = 0;
    matchApply(m, 0, { t: 'dismantle', uid });
    expect(p.inv).toEqual({ launcher_t1: 1, launcher_t2_upgrade: 2, launcher_t3_upgrade: 1, condensed_missile: 1 });
  });

  it('needs stored power and range to fire', () => {
    const m = quietMatch();
    const uid = launcher(m, 0);
    give(m.players[0]!, 'condensed_missile');
    matchApply(m, 0, { t: 'arm', uid, item: 'condensed_missile' });
    expect(matchApply(m, 0, { t: 'fire', uid })[0]).toMatchObject({ type: 'error' });
    power(m, 0);
    m.distance = 2500;
    expect((matchApply(m, 0, { t: 'fire', uid })[0] as { message: string }).message).toMatch(/Out of range/);
    m.distance = 800;
    const ev = matchApply(m, 0, { t: 'fire', uid });
    expect(ev[0]).toMatchObject({ type: 'launched', eta: 800 });
    expect(m.players[0]!.power.stored).toBe(1_000_000 - COMBAT.launchCost[1]!);
  });

  it('a base holds four, and one that is reloading cannot be dismantled', () => {
    const m = quietMatch();
    power(m, 0);
    const p = m.players[0]!;
    for (let i = 0; i < 3; i++) launcher(m, 0);
    launch(m, 0, 'condensed_missile');
    launcher(m, 0);
    expect(p.silos).toHaveLength(4);
    const fired = p.silos[3]!.uid;
    expect(matchApply(m, 0, { t: 'dismantle', uid: fired })[0]).toMatchObject({ type: 'error' });
    expect(p.silos).toHaveLength(4);
    run(m, COMBAT.reloadTicks);
    matchApply(m, 0, { t: 'dismantle', uid: fired });
    expect(p.silos).toHaveLength(3);
  });

  it('a condensed missile lands after its flight time and does 60 damage', () => {
    const m = quietMatch();
    power(m, 0);
    launch(m, 0, 'condensed_missile');
    run(m, 799);
    expect(m.players[1]!.base.hp).toBe(1000);
    const ev = run(m, 1);
    expect(ev.find((e) => e.type === 'impact')).toMatchObject({ side: 1, damage: 60 });
    expect(m.players[1]!.base.hp).toBe(940);
  });
});

describe('defenses', () => {
  it('radar spots missiles at 500 blocks and an armed ABM goes after them', () => {
    const m = quietMatch(3);
    power(m, 0);
    power(m, 1);
    const def = m.players[1]!;
    give(def, 'radar_station');
    matchApply(m, 1, { t: 'place', item: 'radar_station' });
    const abm = launcher(m, 1);
    give(def, 'anti_ballistic_missile');
    matchApply(m, 1, { t: 'arm', uid: abm, item: 'anti_ballistic_missile' });
    launch(m, 0, 'condensed_missile');
    const ev = run(m, 900);
    const detected = ev.find((e) => e.type === 'detected');
    expect(detected).toMatchObject({ side: 1, eta: 500 });
    expect(ev.some((e) => e.type === 'abmFired')).toBe(true);
    const outcome = ev.find((e) => e.type === 'intercepted' || e.type === 'abmMissed');
    expect(outcome).toBeDefined();
    if (outcome?.type === 'intercepted') expect(def.base.hp).toBe(1000);
  });

  it('without radar nothing is seen and the ABM never fires', () => {
    const m = quietMatch();
    power(m, 0);
    const abm = launcher(m, 1);
    give(m.players[1]!, 'anti_ballistic_missile');
    matchApply(m, 1, { t: 'arm', uid: abm, item: 'anti_ballistic_missile' });
    launch(m, 0, 'condensed_missile');
    const ev = run(m, 900);
    expect(ev.some((e) => e.type === 'detected' || e.type === 'abmFired')).toBe(false);
    expect(m.players[1]!.base.hp).toBe(940);
  });

  it('an EMP Tower does nothing until triggered, then destroys what is inside 150 blocks', () => {
    const setup = () => {
      const m = quietMatch();
      power(m, 0);
      power(m, 1);
      const def = m.players[1]!;
      give(def, 'emp_tower');
      matchApply(m, 1, { t: 'place', item: 'emp_tower' });
      def.emp.charge = 1_200_000;
      launch(m, 0, 'condensed_missile');
      return { m, def };
    };
    const idle = setup();
    run(idle.m, 900);
    expect(idle.def.base.hp).toBe(940);

    const { m, def } = setup();
    run(m, 660); // 660 blocks: 140 to go
    expect(matchApply(m, 1, { t: 'pulse' })[0]).toMatchObject({ type: 'empFired', side: 1 });
    expect(run(m, 1).find((e) => e.type === 'intercepted')).toMatchObject({ by: 'emp', side: 1 });
    expect(def.base.hp).toBe(1000);
    expect(matchApply(m, 1, { t: 'pulse' })[0]).toMatchObject({ type: 'error' });
  });

  it('a pulse triggered too early runs out before the missile arrives', () => {
    const m = quietMatch();
    power(m, 0);
    power(m, 1);
    give(m.players[1]!, 'emp_tower');
    matchApply(m, 1, { t: 'place', item: 'emp_tower' });
    m.players[1]!.emp.charge = 1_200_000;
    launch(m, 0, 'condensed_missile');
    run(m, 500);
    matchApply(m, 1, { t: 'pulse' });
    run(m, 400);
    expect(m.players[1]!.base.hp).toBe(940);
  });

  it('several EMP Towers share one charge, which takes a minute', () => {
    const m = quietMatch();
    power(m, 1, 2_000_000);
    const def = m.players[1]!;
    give(def, 'emp_tower', 3);
    for (let i = 0; i < 3; i++) matchApply(m, 1, { t: 'place', item: 'emp_tower' });
    run(m, 1199);
    expect(matchApply(m, 1, { t: 'pulse' })[0]).toMatchObject({ type: 'error' });
    run(m, 1);
    expect(matchApply(m, 1, { t: 'pulse' })[0]).toMatchObject({ type: 'empFired' });
    run(m, 1);
    expect(matchApply(m, 1, { t: 'pulse' })[0]).toMatchObject({ type: 'error' });
  });

  it('an ABM uses launch power and the same reload as a strike', () => {
    const m = quietMatch();
    power(m, 0);
    power(m, 1);
    const def = m.players[1]!;
    give(def, 'radar_station');
    matchApply(m, 1, { t: 'place', item: 'radar_station' });
    const uid = launcher(m, 1);
    give(def, 'anti_ballistic_missile');
    matchApply(m, 1, { t: 'arm', uid, item: 'anti_ballistic_missile' });
    launch(m, 0, 'condensed_missile');
    run(m, 200);
    def.power.stored = 1000; // too little to launch
    run(m, 200);
    expect(def.silos[0]!.missile).toBe('anti_ballistic_missile');
    def.power.stored = 500_000;
    run(m, 1);
    expect(def.silos[0]!.missile).toBeNull();
    expect(def.silos[0]!.cooldown).toBe(COMBAT.reloadTicks);
    expect(def.power.stored).toBe(500_000 - 100 - COMBAT.launchCost[1]!);
  });

  it('nothing tells the target what is coming until it lands', () => {
    const m = quietMatch();
    power(m, 0);
    power(m, 1);
    const def = m.players[1]!;
    give(def, 'radar_station');
    matchApply(m, 1, { t: 'place', item: 'radar_station' });
    launch(m, 0, 'shrapnel_missile');
    const ev = run(m, 799);
    expect(ev.find((e) => e.type === 'detected')).not.toHaveProperty('item');
    const texts = () => m.log.filter((l) => l.side === 1).map((l) => l.text).join('\n');
    expect(texts()).toMatch(/unknown missile/);
    expect(texts()).not.toMatch(/Shrapnel/);
    run(m, 1);
    expect(texts()).toMatch(/Hit by Shrapnel Missile/);
  });

  /** Player 1 behind a forcefield, hit by one missile with `stored` joules banked and no generators. */
  function shielded(stored: number, missile: string, tier = 1) {
    const m = quietMatch();
    power(m, 0, 2_000_000);
    power(m, 1, 0);
    const def = m.players[1]!;
    for (const item of ['elite_energy_cube', 'forcefield_projector']) {
      give(def, item);
      matchApply(m, 1, { t: 'place', item });
    }
    launch(m, 0, missile, tier);
    while (m.missiles.length) {
      def.power.stored = stored;
      run(m, 1);
    }
    return { m, def };
  }

  it('the forcefield burns all your power to stop a small part of a hit', () => {
    const { m, def } = shielded(2_000_000, 'condensed_missile');
    expect(def.base.hp).toBe(1000 - (60 - 20));
    expect(def.power.stored).toBe(0);
    expect(m.log.some((l) => l.side === 1 && /all your power/.test(l.text))).toBe(true);
    expect(m.log.some((l) => l.side === 0 && /power|burned/.test(l.text))).toBe(false);
  });

  it('a big enough bank stops a small missile and keeps the change', () => {
    const { def } = shielded(1_000_000 * 8, 'condensed_missile');
    expect(def.base.hp).toBe(1000);
    expect(def.power.stored).toBe(8_000_000 - 60 * COMBAT.shieldJoulesPerHp);
  });

  it('breaching missiles go through it, and it draws nothing when idle', () => {
    const { def } = shielded(2_000_000, 'breaching_missile', 1);
    expect(def.base.hp).toBe(850);
    expect(def.power.stored).toBe(2_000_000);
    expect(def.power.demanded).toBe(0);
  });

  it('a steady status: the forcefield never flickers, and extra ones are spares', () => {
    const m = quietMatch();
    power(m, 1);
    const def = m.players[1]!;
    give(def, 'forcefield_projector', 2);
    for (let i = 0; i < 2; i++) matchApply(m, 1, { t: 'place', item: 'forcefield_projector' });
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      run(m, 1);
      seen.add(def.machines.filter((x) => x.item === 'forcefield_projector').map((x) => x.status).join());
    }
    expect([...seen]).toEqual(['ready,spare']);
  });
});

describe('warhead effects', () => {
  it('an EMP missile drains power and knocks machines offline', () => {
    const m = quietMatch();
    power(m, 0);
    power(m, 1, 500_000);
    const def = m.players[1]!;
    give(def, 'enrichment_chamber');
    matchApply(m, 1, { t: 'place', item: 'enrichment_chamber' });
    give(def, 'iron_ore', 10);
    const uid = def.machines.find((x) => x.item === 'enrichment_chamber')!.uid;
    matchApply(m, 1, { t: 'load', uid, item: 'iron_ore', n: 10 });
    launch(m, 0, 'emp_missile', 2);
    run(m, Math.ceil((800 * 20) / 55) + 2); // tier 3: 55 blocks/s
    expect(def.power.stored).toBe(0);
    expect(def.effects.offline).toBeGreaterThan(COMBAT.empOfflineTicks - 10);
    expect(def.machines.find((x) => x.uid === uid)!.status).toBe('offline');
  });

  it('chemical warheads halve click power', () => {
    const m = quietMatch();
    power(m, 0);
    launch(m, 0, 'chemical_missile');
    run(m, 801);
    const def = m.players[1]!;
    expect(def.effects.sick).toBeGreaterThan(0);
    def.gather.woodcutting.target = 'oak';
    matchApply(m, 1, { t: 'click', ctx: 'woodcutting' });
    expect(def.gather.woodcutting.progress).toBe(1); // hand power 1 stays at least 1
  });

  it('rejuvenation lands on your own base and repairs it', () => {
    const m = quietMatch();
    power(m, 0, 2_000_000);
    m.players[0]!.base.hp = 500;
    launch(m, 0, 'rejuvenation_missile', 1);
    run(m, 80); // 100 blocks at 25 blocks/s
    expect(m.players[0]!.base.hp).toBe(750);
  });

  it('reducing a base to 0 HP ends the match', () => {
    const m = quietMatch();
    power(m, 0);
    m.players[1]!.base.hp = 50;
    launch(m, 0, 'condensed_missile');
    const ev = run(m, 800);
    expect(ev.find((e) => e.type === 'gameOver')).toMatchObject({ winner: 0 });
    expect(m.winner).toBe(0);
    expect(matchApply(m, 0, { t: 'click', ctx: 'woodcutting' })).toEqual([]);
  });
});

describe('training rival', () => {
  it('fires its first missile on schedule and is deterministic', () => {
    const plan = getRival('recruit');
    const play = () => {
      const m = createMatch(42, { distance: 800, difficulty: 'recruit' });
      const out: GameEvent[] = [];
      for (let i = 0; i < (plan.launcher + 60) * 20; i++) out.push(...matchStep(m));
      return m;
    };
    const a = play();
    const b = play();
    expect(a.players[1]!.combat.fired).toBeGreaterThan(0);
    expect(a.missiles.length + a.players[0]!.base.maxHp - a.players[0]!.base.hp).toBeGreaterThan(0);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('waits for a long enough launcher on far maps', () => {
    const plan = getRival('soldier');
    const m = createMatch(5, { distance: 2500, difficulty: 'soldier' });
    for (let i = 0; i < (plan.t2 - 10) * 20; i++) matchStep(m);
    expect(m.players[1]!.combat.fired).toBe(0);
    for (let i = 0; i < 40 * 20; i++) matchStep(m);
    expect(m.players[1]!.combat.fired).toBeGreaterThan(0);
  });
});
