// A match: two bases, the missiles flying between them, and the defenses
// that try to stop them. Like the rest of the core it is deterministic: the
// same seed and the same action log always give the same war.
import { ABM, abmOdds, COMBAT, WARHEAD_BY_MISSILE } from '../data/combat';
import { getItem } from '../data/items';
import type { GameEvent } from './events';
import { applyAction, step, type Action } from './game';
import { add, take } from './inventory';
import { hasRadar } from './machines';
import { createRival, stepRival, type Difficulty, type RivalState } from './rival';
import { chance, randInt } from './rng';
import { createState, type GameState } from './state';
import type { ItemId } from './types';

export interface Missile {
  id: number;
  from: number;
  to: number;
  item: ItemId;
  /** Flight length and position in milli-blocks. */
  dist: number;
  pos: number;
  /** Milli-blocks per tick. */
  speed: number;
  /** The target's radar has seen it. */
  seen: boolean;
  /** An anti-ballistic missile is on its way to it. */
  engaged: boolean;
  launchedAt: number;
}

export interface Interceptor {
  id: number;
  /** The defending player who fired it. */
  side: number;
  target: number;
  eta: number;
}

export interface LogEntry {
  tick: number;
  /** Who sees this entry: a player index, or -1 for both. */
  side: number;
  text: string;
  tone: 'good' | 'bad' | 'info';
}

export interface MatchOptions {
  distance: number;
  difficulty: Difficulty;
}

export interface Match {
  version: 2;
  seed: number;
  tick: number;
  /** Blocks between the two bases. */
  distance: number;
  players: GameState[];
  missiles: Missile[];
  interceptors: Interceptor[];
  nextId: number;
  winner: number | null;
  endedAt: number | null;
  log: LogEntry[];
  rival: RivalState | null;
}

export function createMatch(seed: number, opts: MatchOptions): Match {
  const s = seed >>> 0;
  return {
    version: 2,
    seed: s,
    tick: 0,
    distance: opts.distance,
    players: [createState(s), createState((s ^ 0x9e3779b9) >>> 0)],
    missiles: [],
    interceptors: [],
    nextId: 1,
    winner: null,
    endedAt: null,
    log: [],
    rival: createRival(opts.difficulty),
  };
}

/** A match between two people: no scripted rival. Player 0 is the host. */
export function createDuel(seed: number, distance: number): Match {
  return { ...createMatch(seed, { distance, difficulty: 'recruit' }), rival: null };
}

const num = (n: number) => n.toLocaleString('en-US');
const name = (item: ItemId) => getItem(item).name;
const secs = (ticks: number) => `${Math.ceil(ticks / 20)}s`;

function log(match: Match, side: number, text: string, tone: LogEntry['tone'] = 'info'): void {
  match.log.push({ tick: match.tick, side, text, tone });
  if (match.log.length > 80) match.log.splice(0, match.log.length - 80);
}

/** Apply one player's action. Returns that player's events. */
export function matchApply(match: Match, side: number, action: Action): GameEvent[] {
  if (match.winner !== null) return [];
  const p = match.players[side]!;
  if (action.t === 'fire') {
    const events: GameEvent[] = [];
    fire(match, side, action.uid, events);
    return events;
  }
  const events = applyAction(p, action);
  for (const e of events) {
    if ('side' in e) e.side = side;
    if (e.type !== 'empFired') continue;
    log(match, side, '⚡ EMP pulse triggered');
    log(match, 1 - side, '⚡ The enemy triggered an EMP pulse: their tower has to recharge');
  }
  return events;
}

function fire(match: Match, side: number, uid: number, events: GameEvent[]): void {
  const p = match.players[side]!;
  const silo = p.silos.find((s) => s.uid === uid);
  if (!silo) return;
  const err = (message: string) => events.push({ type: 'error', message });
  if (!silo.missile) return void err('Load a missile into the launcher first');
  if (silo.missile === ABM) return void err('Anti-ballistic missiles launch by themselves at missiles your radar sees');
  if (silo.cooldown > 0) return void err(`Launcher reloading (${secs(silo.cooldown)})`);
  if (p.effects.offline > 0) return void err('Launch controls are offline');
  const wh = WARHEAD_BY_MISSILE.get(silo.missile)!;
  const range = COMBAT.launcherRange[silo.tier]!;
  if (!wh.self && range < match.distance) {
    return void err(`Out of range: a Tier ${silo.tier} launcher reaches ${num(range)} blocks, the enemy is ${num(match.distance)} away`);
  }
  const cost = COMBAT.launchCost[silo.tier]!;
  if (p.power.stored < cost) return void err(`Launching takes ${num(cost)} J of stored power (you have ${num(p.power.stored)} J)`);
  p.power.stored -= cost;

  const to = wh.self ? side : 1 - side;
  const dist = (wh.self ? 100 : match.distance) * 1000;
  const speed = wh.speed * 50; // blocks/s → milli-blocks per tick
  p.combat.fired++;
  // Numbered per side, so one player's launch never renumbers the other's
  // missiles when an online match re-runs its last few ticks.
  const id = 1000 + p.combat.fired * 2 + side;
  const m: Missile = { id, from: side, to, item: silo.missile, dist, pos: 0, speed, seen: false, engaged: false, launchedAt: match.tick };
  match.missiles.push(m);
  silo.missile = null;
  silo.cooldown = COMBAT.reloadTicks;
  const eta = Math.ceil(dist / speed);
  events.push({ type: 'launched', side, uid, missile: m.id, item: m.item, eta });
  log(match, side, `🚀 Launched ${name(m.item)}, impact in ${secs(eta)}`);
}

/**
 * Advance the whole match by one tick. Returns events for player `viewer`'s
 * screen; the viewer never affects the simulation itself.
 */
export function matchStep(match: Match, viewer = 0): GameEvent[] {
  if (match.winner !== null) return [];
  const a = step(match.players[0]!);
  const b = step(match.players[1]!);
  const out = viewer === 0 ? a : b;
  if (match.rival) stepRival(match, match.rival);

  for (const m of [...match.missiles]) {
    m.pos = Math.min(m.dist, m.pos + m.speed);
    const remaining = m.dist - m.pos;
    const def = match.players[m.to]!;
    if (m.from !== m.to) {
      if (!m.seen && remaining <= COMBAT.radarRange * 1000 && hasRadar(def)) {
        m.seen = true;
        const eta = Math.ceil(remaining / m.speed);
        out.push({ type: 'detected', side: m.to, missile: m.id, eta });
        log(match, m.to, `📡 Radar: unknown missile incoming, ${secs(eta)} out`, 'bad');
      }
      if (m.seen && !m.engaged) fireAbm(match, m, out);
      if (pulseKills(match, m, out)) continue;
    }
    if (m.pos >= m.dist) impact(match, m, out);
  }

  for (const icp of [...match.interceptors]) {
    if (--icp.eta > 0) continue;
    match.interceptors.splice(match.interceptors.indexOf(icp), 1);
    const target = match.missiles.find((x) => x.id === icp.target);
    if (!target) continue;
    const def = match.players[icp.side]!;
    if (chance(def, abmOdds(target.item))) {
      match.missiles.splice(match.missiles.indexOf(target), 1);
      def.combat.intercepted++;
      out.push({ type: 'intercepted', side: icp.side, missile: target.id, item: target.item, by: 'abm' });
      log(match, icp.side, `🎯 ABM destroyed ${name(target.item)}`, 'good');
      log(match, target.from, `Your ${name(target.item)} was shot down`, 'bad');
    } else {
      target.engaged = false;
      out.push({ type: 'abmMissed', side: icp.side, missile: target.id });
      log(match, icp.side, 'ABM missed its target!', 'bad');
    }
  }

  for (const p of match.players) if (p.emp.pulse > 0) p.emp.pulse--;
  match.tick++;
  return out;
}

function fireAbm(match: Match, m: Missile, out: GameEvent[]): void {
  const def = match.players[m.to]!;
  if (def.effects.offline > 0) return;
  const silo = def.silos.find((s) => s.missile === ABM && s.cooldown === 0 && def.power.stored >= COMBAT.launchCost[s.tier]!);
  if (!silo) return;
  def.power.stored -= COMBAT.launchCost[silo.tier]!;
  silo.missile = null;
  silo.cooldown = COMBAT.reloadTicks;
  m.engaged = true;
  match.interceptors.push({ id: match.nextId++, side: m.to, target: m.id, eta: COMBAT.abmFlightTicks });
  out.push({ type: 'abmFired', side: m.to, missile: m.id });
  log(match, m.to, 'Anti-ballistic missile away');
}

/** While an EMP pulse is up, a hostile missile inside the radius is destroyed. */
function pulseKills(match: Match, m: Missile, out: GameEvent[]): boolean {
  const def = match.players[m.to]!;
  if (def.emp.pulse <= 0 || m.dist - m.pos > COMBAT.empRadius * 1000) return false;
  match.missiles.splice(match.missiles.indexOf(m), 1);
  def.combat.intercepted++;
  out.push({ type: 'intercepted', side: m.to, missile: m.id, item: m.item, by: 'emp' });
  log(match, m.to, `⚡ EMP pulse destroyed ${name(m.item)}`, 'good');
  log(match, m.from, `Your ${name(m.item)} was fried by an EMP pulse`, 'bad');
  return true;
}

/** Damage the forcefield could absorb with the power stored right now. */
export function shieldHp(p: GameState): number {
  return p.shield.up ? Math.floor(p.power.stored / COMBAT.shieldJoulesPerHp) : 0;
}

const FLAMMABLE = (item: ItemId) => !!getItem(item).burnTicks;

function impact(match: Match, m: Missile, out: GameEvent[]): void {
  match.missiles.splice(match.missiles.indexOf(m), 1);
  const def = match.players[m.to]!;
  const atk = match.players[m.from]!;
  const wh = WARHEAD_BY_MISSILE.get(m.item)!;

  if (wh.effect === 'heal') {
    const before = def.base.hp;
    def.base.hp = Math.min(def.base.maxHp, def.base.hp + (wh.power ?? 0));
    out.push({ type: 'impact', side: m.to, missile: m.id, item: m.item, damage: before - def.base.hp, absorbed: 0, wrecked: [], effect: 'heal' });
    log(match, m.to, `💚 Rejuvenation repaired ${def.base.hp - before} HP`, 'good');
    return;
  }

  let damage = wh.damage;
  let absorbed = 0;
  let burnt = 0;
  if (damage > 0 && def.shield.up && !wh.breaching) {
    // The forcefield burns stored power first; whatever it can't pay for hits the base.
    absorbed = Math.min(damage, shieldHp(def));
    damage -= absorbed;
    burnt = absorbed > 0 && damage > 0 ? def.power.stored : absorbed * COMBAT.shieldJoulesPerHp;
    def.power.stored -= burnt;
  }
  const blocked = wh.damage > 0 && damage === 0;
  damage = Math.min(damage, def.base.hp); // no overkill in the stats
  def.base.hp -= damage;

  const wrecked: ItemId[] = [];
  if (wh.wreck && !blocked) {
    const [rolls, odds] = wh.wreck;
    for (let i = 0; i < rolls && def.machines.length > 0; i++) {
      if (!chance(def, odds)) continue;
      const idx = randInt(def, 0, def.machines.length - 1);
      wrecked.push(def.machines[idx]!.item);
      def.machines.splice(idx, 1);
    }
  }

  let effectText = '';
  if (!blocked || wh.effect === 'emp') effectText = applyEffect(match, def, atk, wh.effect, wh.power ?? 0);

  atk.combat.hits++;
  atk.combat.damageDealt += damage;
  out.push({ type: 'impact', side: m.to, missile: m.id, item: m.item, damage, absorbed, wrecked, effect: wh.effect ?? null });

  if (m.item === 'decoy_missile') {
    log(match, m.to, 'The missile was a decoy', 'good');
    log(match, m.from, 'Your Decoy Missile came down unharmed');
    return;
  }

  const parts = blocked ? [`the forcefield absorbed all ${absorbed}`] : [`−${damage} HP`];
  if (absorbed && !blocked) parts.push(`the forcefield took ${absorbed}`);
  if (wrecked.length) parts.push(`wrecked ${wrecked.map(name).join(', ')}`);
  if (effectText) parts.push(effectText);
  // Only the defender sees what it cost.
  const cost = burnt > 0 ? [`it burned ${num(burnt)} J${def.power.stored === 0 ? ', all your power' : ''}`] : [];
  log(match, m.to, `💥 Hit by ${name(m.item)}: ${[...parts, ...cost].join(' · ')}`, 'bad');
  log(match, m.from, `💥 Your ${name(m.item)} hit: ${parts.join(' · ')}`, 'good');

  if (def.base.hp <= 0 && match.winner === null) {
    match.winner = m.from;
    match.endedAt = match.tick;
    out.push({ type: 'gameOver', winner: m.from });
    log(match, m.from, '🏆 Enemy base destroyed. Victory!', 'good');
    log(match, 1 - m.from, '☠ Your base was destroyed.', 'bad');
  }
}

function applyEffect(match: Match, def: GameState, atk: GameState, effect: string | undefined, power: number): string {
  switch (effect) {
    case 'fire': {
      let burnt = 0;
      for (const [item, n] of Object.entries(def.inv)) {
        if (!n || !FLAMMABLE(item)) continue;
        const lose = Math.floor((n * power) / 1000);
        if (lose > 0 && take(def, item, lose)) burnt += lose;
      }
      return burnt ? `${num(burnt)} fuel and wood burnt` : '';
    }
    case 'sick':
      def.effects.sick = Math.max(def.effects.sick, power);
      return `sickness for ${secs(power)}`;
    case 'emp':
      def.power.stored = 0;
      def.emp.charge = 0;
      def.emp.pulse = 0;
      def.effects.offline = Math.max(def.effects.offline, COMBAT.empOfflineTicks);
      def.effects.offlineCause = 'EMP';
      return `power drained, electronics offline ${secs(COMBAT.empOfflineTicks)}`;
    case 'freeze':
      def.effects.offline = Math.max(def.effects.offline, COMBAT.freezeTicks);
      def.effects.offlineCause = 'Frozen';
      return `machines frozen ${secs(COMBAT.freezeTicks)}`;
    case 'steal': {
      const stacks = Object.entries(def.inv)
        .filter(([item, n]) => n > 0 && !getItem(item).tool)
        .sort(([a], [b]) => (a < b ? -1 : 1));
      if (!stacks.length) return '';
      const [item, n] = stacks[randInt(def, 0, stacks.length - 1)]!;
      const amt = Math.max(1, Math.floor((n * power) / 1000));
      take(def, item, amt);
      add(atk, item, amt);
      return `${amt} ${name(item)} pulled away`;
    }
    case 'disarm': {
      let hurt = 0;
      for (const slot of Object.values(def.equipped)) {
        if (!slot) continue;
        const dur = getItem(slot.item).tool?.durability ?? 0;
        slot.damage = Math.min(dur - 1, slot.damage + Math.floor((dur * power) / 1000));
        hurt++;
      }
      return hurt ? 'tools damaged' : '';
    }
    default:
      void match;
      return '';
  }
}

/** Missiles player `side` can see: their own, plus incoming ones their radar has spotted. */
export function visibleMissiles(match: Match, side: number): Missile[] {
  return match.missiles.filter((m) => m.from === side || (m.to === side && m.seen));
}
