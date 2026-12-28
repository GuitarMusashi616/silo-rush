import { useState } from 'preact/hooks';
import { dragged, dropped } from './drag';
import { ABM, COMBAT, isLaunchable, WARHEAD_BY_MISSILE } from '../data/combat';
import { getItem } from '../data/items';
import { MACHINES } from '../data/machines';
import { isLauncherUpgrade, LAUNCHER, launcherUpgrade, launcherUpgradeError } from '../core/launchers';
import { hasRadar, pulseReady } from '../core/machines';
import { shieldHp, visibleMissiles, type Match, type Missile } from '../core/match';
import type { GameState, Silo } from '../core/state';
import { Bar, Icon, Panel, UpgradeArrow } from './common';
import { fmt, fmtTime } from './format';
import type { GameStore } from './store';
import { Explosion, GROUND, MissileSprite, pathXY, useExplosions, XL, XR } from './MissileArt';

function missileXY(m: Missile, me: number): { x: number; y: number } {
  return pathXY(m, m.from === me, Math.min(1, m.pos / m.dist));
}

/** Last drawn spot of each missile, so a shot-down one explodes where it was. */
const lastPos = new Map<number, { x: number; y: number }>();

const eta = (m: Missile) => Math.ceil((m.dist - m.pos) / m.speed);

export function WarRoom({ store, state }: { store: GameStore; state: GameState }) {
  const match = store.match;
  const me = store.me;
  const rival = match.players[1 - me]!;
  const foe = store.rivalName;
  const missiles = visibleMissiles(match, me);
  const incoming = missiles.filter((m) => m.to === me && m.from !== me);
  const outgoing = missiles.filter((m) => m.from === me);
  const log = match.log.filter((l) => l.side === me || l.side === -1).slice(-7).reverse();

  return (
    <Panel
      title="War Room"
      class="warroom"
      extra={
        <span class="muted small">
          {foe ? `vs ${foe}` : 'Sandbox'} · {fmt(match.distance)} blocks apart
        </span>
      }
    >
      <div class="hp-row">
        <BaseHp label="Your base" p={state} you />
        <BaseHp label={foe ?? 'Rival'} p={rival} />
      </div>
      <BattleMap store={store} match={match} state={state} />
      <Effects state={state} />
      {incoming.length > 0 && (
        <ul class="flights incoming" aria-label="Incoming missiles">
          {incoming.map((m) => (
            <li key={m.id}>
              <span class="status bad">Incoming</span>
              Unknown missile
              <span class="eta">{fmtTime(eta(m))}</span>
              {m.dist - m.pos <= COMBAT.empRadius * 1000 && <span class="status warn">In EMP range</span>}
              {m.engaged && <span class="muted tiny">ABM in flight</span>}
            </li>
          ))}
        </ul>
      )}
      <EmpButton store={store} state={state} />
      {outgoing.length > 0 && (
        <ul class="flights" aria-label="Your missiles in flight">
          {outgoing.map((m) => (
            <li key={m.id}>
              <span class="status ok">{m.to === me ? 'Self' : 'Outbound'}</span>
              <Icon item={m.item} size={18} /> {getItem(m.item).name}
              <span class="eta">{fmtTime(eta(m))}</span>
            </li>
          ))}
        </ul>
      )}
      <Launchers store={store} state={state} match={match} />
      {log.length > 0 && (
        <ol class="war-log" aria-label="Combat log">
          {log.map((l, i) => (
            <li key={`${l.tick}-${i}`} class={`tone-${l.tone}`}>
              <span class="muted tiny">{fmtTime(l.tick)}</span> {l.text}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function EmpButton({ store, state }: { store: GameStore; state: GameState }) {
  const tower = state.machines.some((m) => m.item === 'emp_tower');
  if (!tower) return null;
  const { charge, pulse } = state.emp;
  const pct = Math.floor((charge / MACHINES.get('emp_tower')!.capacity!) * 100);
  const label = pulse > 0 ? 'Pulse active' : state.effects.offline > 0 ? 'EMP offline' : pulseReady(state) ? 'Trigger EMP pulse' : `EMP charging ${pct}%`;
  return (
    <button
      class="btn emp"
      disabled={!pulseReady(state)}
      title={`Destroys every incoming missile within ${COMBAT.empRadius} blocks for ${COMBAT.empPulseTicks / 20} s, then recharges`}
      onClick={() => store.dispatch({ t: 'pulse' })}
    >
      ⚡ {label}
    </button>
  );
}

const hasForcefield = (p: GameState) => p.machines.some((m) => m.item === 'forcefield_projector');

function BaseHp({ label, p, you = false }: { label: string; p: GameState; you?: boolean }) {
  const pct = p.base.hp / p.base.maxHp;
  return (
    <div class={`base-hp ${you ? 'you' : 'them'}`}>
      <div class="base-hp-head">
        <b>{label}</b>
        <span class={pct < 0.3 ? 'bad-text' : ''}>
          {p.base.hp} / {p.base.maxHp} HP
        </span>
      </div>
      <Bar value={p.base.hp} max={p.base.maxHp} kind={pct < 0.3 ? 'hp-low' : 'hp'} />
      {hasForcefield(p) && (
        <div class="shield-row" title={`Forcefield: burns ${fmt(COMBAT.shieldJoulesPerHp)} J of stored power per HP it absorbs`}>
          <span class="tiny">🛡 {p.shield.up ? 'Forcefield up' : 'Forcefield down'}</span>
          <Bar value={p.power.stored} max={p.power.capacity || 1} kind="shield" label={`${fmt(shieldHp(p))} HP`} />
        </div>
      )}
    </div>
  );
}

function BattleMap({ store, match, state }: { store: GameStore; match: Match; state: GameState }) {
  const booms = useExplosions(store, lastPos);
  const now = performance.now();
  const span = XR - XL;
  const radar = hasRadar(state);
  const radarW = Math.min(span, (COMBAT.radarRange / match.distance) * span);
  const empW = Math.min(span, (COMBAT.empRadius / match.distance) * span);
  const hasEmp = state.machines.some((m) => m.item === 'emp_tower');
  const empReady = pulseReady(state);
  const me = store.me;
  const missiles = visibleMissiles(match, me);
  const rival = match.players[1 - me]!;
  return (
    <svg class="battlemap" viewBox="0 -32 600 164" role="img" aria-label="Battle map: your base on the left, the rival on the right">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#081228" />
          <stop offset="1" stop-color="#524568" />
        </linearGradient>
      </defs>
      <rect x="0" y="-32" width="600" height="164" fill="url(#sky)" rx="6" />
      {Array.from({length: 52}, (_,i) => <circle key={i} cx={i * 139 % 600} cy={i * 71 % 90 - 29} r={i % 3 ? .65 : 1.1} fill="#c5dcff" opacity=".65" />)}
      <circle cx="398" cy="7" r="13" fill="#ffdba3" opacity=".9" />
      <path d="M0 81L90 36 163 80 218 53 257 70 348 30 438 76 520 45 600 76V94H0Z" fill="#2c3051"/>
      <path d="M0 86L136 63 230 88 302 64 397 84 460 58 600 86V95H0Z" fill="#151f35"/>
      {radar && <rect x={XL} y="4" width={radarW} height={GROUND - 4} fill="#3ad86a" opacity="0.07" />}
      {radar && <line x1={XL + radarW} y1="6" x2={XL + radarW} y2={GROUND} stroke="#3ad86a" stroke-dasharray="3 3" opacity="0.5" />}
      {hasEmp && <rect x={XL} y="4" width={empW} height={GROUND - 4} fill={empReady ? '#3ad8f0' : '#3a6a7a'} opacity={empReady ? 0.16 : 0.08} />}
      {state.emp.pulse > 0 && <rect x={XL} y="4" width={empW} height={GROUND - 4} fill="#bff6ff" opacity="0.45" />}
      {match.players[1 - store.me]!.emp.pulse > 0 && <rect x={XR - empW} y="4" width={empW} height={GROUND - 4} fill="#bff6ff" opacity="0.45" />}
      <rect x="0" y={GROUND} width="600" height={132 - GROUND} fill="#101827" stroke="#46536a" />
      <Base x={XL} p={state} color="#f0a020" />
      <Base x={XR} p={rival} color="#d8402a" enemy />
      {radar && (
        <text x={XL + radarW - 3} y="14" text-anchor="end" font-size="8" fill="#3ad86a">
          radar {COMBAT.radarRange}
        </text>
      )}
      <text x="300" y="116" text-anchor="middle" font-size="12" fill="#a4b9d8">
        {fmt(match.distance)} blocks
      </text>
      {missiles.map((m) => {
        lastPos.set(m.id, missileXY(m, me));
        return <MissileSprite key={m.id} m={m} mine={m.from === me} now={now} />;
      })}
      {lastPos.size > 64 && pruneLastPos(missiles)}
      {match.interceptors
        .filter((i) => i.side === me)
        .map((i) => {
          const t = match.missiles.find((m) => m.id === i.target);
          if (!t) return null;
          const { x, y } = missileXY(t, me);
          const f = 1 - i.eta / COMBAT.abmFlightTicks;
          const ax = XL + (x - XL) * f;
          const ay = GROUND - 4 + (y - GROUND + 4) * f;
          return (
            <g key={i.id}>
              <line x1={XL} y1={GROUND - 4} x2={ax} y2={ay} stroke="#5ac8ff" stroke-width="1" opacity="0.35" stroke-dasharray="2 3" />
              <circle cx={ax} cy={ay} r="2.5" fill="#5ac8ff" />
            </g>
          );
        })}
      {booms.map((b) => (
        <Explosion key={b.id} b={b} now={now} />
      ))}
    </svg>
  );
}

function Gantry({ s }: { s: Silo }) {
  const trim = ['','#ffad4b','#5edcff','#d193ff'][s.tier];
  const ammo = s.missile && getItem(s.missile);
  const accent = ammo ? ammo.accent ?? ammo.color : '#8995a5';
  return <g>
    <path d="M-26 0V-7H26V0Z M-19 -7V-43H-13V-7Z" fill="#42516b" stroke="#a2b2c6"/>
    <path d="M-16 -40H-6M-16 -25H-6M-24 -4H24" stroke={trim} stroke-width="3"/>
    {s.tier >= 2 && <path d="M14 -7V-51H20V-7M-22 -7L-16 -52H-10" stroke={trim} stroke-width="3" fill="none"/>}
    {s.tier === 3 && <path d="M-28 -8V-35L-18 -58H-10M28 -8V-35L18 -58H10" fill="none" stroke={trim} stroke-width="5"/>}
    {ammo && <g class="round" key={s.missile}>
      <title>{ammo.name}</title>
      <path d="M-6 -9V-39L0 -52L6 -39V-9Z" fill="#dae6ef"/>
      <path d="M-6 -39L0 -52L6 -39Z M-6 -24L-12 -9H-6ZM6 -24L12 -9H6ZM-6 -37H6V-32H-6Z" fill={accent}/>
      <text x="0" y="-22" font-size="8" font-weight="900" text-anchor="middle" fill="#172031">{ammo.name.slice(0,2).toUpperCase()}</text>
      <rect x="-6" y="-18" width="12" height="5" fill={accent}/>
    </g>}
  </g>;
}

function Base({ x, p, color, enemy = false }: { x: number; p: GameState; color: string; enemy?: boolean }) {
  // What the enemy has loaded stays secret.
  const silo = enemy ? p.silos[0] && { ...p.silos[0], missile: null } : (p.silos.find((s) => s.missile) ?? p.silos[0]);
  const dir = x === XL ? 1 : -1;
  const has = (id: string) => p.machines.some(m => m.item === id);
  const stock = [...new Set(p.machines.map(m => m.item))].sort((a,b) => Number(b.includes('cube')) - Number(a.includes('cube')));
  return <g transform={`translate(${x} ${GROUND})`}>
    <g transform={`scale(${dir} 1)`}>
      <path d="M-67 0V-19H-58V-30H-31V-16H-20V0Z" fill="#26374b" stroke="#8595ab"/>
      <path d="M-62 -12H-26M-55 -24H-36" stroke={color} stroke-width="4" stroke-dasharray="6 3"/>
      {has('radar_station') && <g stroke={hasRadar(p) ? '#68ffa9' : '#8995aa'} stroke-width="2" fill="none">
        <path d="M-47 -30V-42M-61 -48Q-50 -31 -35 -54ZM-48 -44L-43 -57"/>
        <path d="M-35 -64Q-25 -60 -26 -51M-36 -58Q-31 -56 -32 -52"/>
      </g>}
      {has('emp_tower') && <g stroke="#79eaff" fill="none" stroke-width="2">
        <path d="M28 0L35 -45L42 0M27 -30H43M29 -36H41"/>
        <circle cx="35" cy="-46" r="5" fill="#cffaff"/>
      </g>}
      {hasForcefield(p) && <path d="M-76 0A76 76 0 0 1 76 0" fill="#54dbff" fill-opacity={p.shield.up ? .14 : 0} stroke={p.shield.up ? '#69edff' : '#677a90'} stroke-width="2" stroke-dasharray={p.shield.up ? 'none' : '4 5'}/>}
    </g>
    {silo && <g transform="scale(.78)"><Gantry s={silo}/></g>}
    {stock.slice(0,7).map((id,i) => <foreignObject key={id} x={dir * (i*26-57)-12} y="6" width="25" height="26"><Icon item={id} size={24}/></foreignObject>)}
    {stock.length > 7 && <text x={dir*128} y="24" fill="#ddd" text-anchor="middle">+{stock.length-7}</text>}
  </g>;
}

function Effects({ state }: { state: GameState }) {
  const fx = state.effects;
  if (!fx.sick && !fx.offline) return null;
  return (
    <div class="effects">
      {fx.sick > 0 && <span class="status warn">☣ Sick: half click power {fmtTime(fx.sick)}</span>}
      {fx.offline > 0 && (
        <span class="status bad">
          ⚡ {fx.offlineCause || 'Offline'}: machines and defenses down {fmtTime(fx.offline)}
        </span>
      )}
    </div>
  );
}

function Launchers({ store, state, match }: { store: GameStore; state: GameState; match: Match }) {
  const full = state.silos.length >= COMBAT.maxLaunchers;
  const crafted = state.inv[LAUNCHER] ?? 0;
  const tier = tierNeeded(match);
  return (
    <div class="launchers">
      <div class="sub">
        Launchers {state.silos.length}/{COMBAT.maxLaunchers}
      </div>
      {crafted > 0 && (
        <button class="btn small primary place" disabled={full} title={full ? 'Dismantle a launcher first' : undefined} onClick={() => store.dispatch({ t: 'assemble' })}>
          <Icon item={LAUNCHER} size={18} /> Place {getItem(LAUNCHER).name} {crafted > 1 ? `×${crafted}` : ''}
        </button>
      )}
      {state.silos.length === 0 && crafted === 0 && (
        <p class="muted small">
          Craft a {getItem(LAUNCHER).name} to get started. {tier > 1 ? `Upgrade it to Tier ${tier} to reach the rival.` : 'It reaches the rival.'}
        </p>
      )}
      <div class="silo-grid">
        {state.silos.map((s) => (
          <SiloCard key={s.uid} store={store} state={state} match={match} s={s} />
        ))}
      </div>
    </div>
  );
}

function tierNeeded(match: Match): number {
  return COMBAT.launcherRange.findIndex((r, t) => t > 0 && r >= match.distance);
}

function fireBlocker(state: GameState, match: Match, s: Silo): string | null {
  if (s.cooldown > 0) return `Reloading ${Math.ceil(s.cooldown / 20)}s`;
  if (!s.missile) return 'Load a missile';
  if (state.effects.offline > 0) return 'Controls offline';
  const wh = WARHEAD_BY_MISSILE.get(s.missile);
  if (s.missile !== ABM && !wh?.self && COMBAT.launcherRange[s.tier]! < match.distance) return `Out of range (${fmt(COMBAT.launcherRange[s.tier]!)})`;
  const cost = COMBAT.launchCost[s.tier]!;
  if (state.power.stored < cost) return `Needs ${fmt(cost)} J stored`;
  return null;
}

function SiloCard({ store, state, match, s }: { store: GameStore; state: GameState; match: Match; s: Silo }) {
  const range = COMBAT.launcherRange[s.tier]!;
  const next = launcherUpgrade(s.tier);
  const reaches = range >= match.distance;
  const blocker = fireBlocker(state, match, s);
  const [drop, setDrop] = useState<'' | 'ok' | 'bad'>('');
  const ammo = Object.entries(state.inv)
    .filter(([id, n]) => n > 0 && isLaunchable(id) && id !== s.missile)
    .sort(([a], [b]) => (WARHEAD_BY_MISSILE.get(b)?.damage ?? -1) - (WARHEAD_BY_MISSILE.get(a)?.damage ?? -1));
  const wh = s.missile ? WARHEAD_BY_MISSILE.get(s.missile) : undefined;
  const isAbm = s.missile === ABM;
  return (
    <article
      class={`silo ${drop ? `drop-${drop}` : ''}`}
      data-silo={s.uid}
      onDragOver={(e) => {
        const item = dragged(e);
        if (!item) return;
        e.preventDefault();
        setDrop(isLaunchable(item) || (isLauncherUpgrade(item) && !launcherUpgradeError(s.tier, item)) ? 'ok' : 'bad');
      }}
      onDragLeave={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDrop('');
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrop('');
        const item = dropped(e);
        if (item) store.dispatch(isLauncherUpgrade(item) ? { t: 'upgradeLauncher', uid: s.uid, using: item } : { t: 'arm', uid: s.uid, item });
      }}
    >
      <header class="machine-head">
        <Icon item={s.tier > 1 ? launcherUpgrade(s.tier - 1)! : LAUNCHER} size={22} />
        <span class="machine-name">Tier {s.tier} launcher</span>
        {next && <UpgradeArrow state={state} to={`Tier ${s.tier + 1} launcher`} needs={[{ item: next, n: 1 }]} onClick={() => store.dispatch({ t: 'upgradeLauncher', uid: s.uid })} />}
        <span class={`status ${reaches ? 'ok' : 'warn'}`} title={`Range ${fmt(range)} blocks; the rival is ${fmt(match.distance)} away`}>
          {reaches ? `range ${fmt(range)}` : 'too short'}
        </span>
        <button class="x" disabled={s.cooldown > 0} title={s.cooldown > 0 ? 'Reloading: can’t be dismantled yet' : 'Dismantle (returns the launcher, its upgrades and missile)'} onClick={() => store.dispatch({ t: 'dismantle', uid: s.uid })}>
          ✕
        </button>
      </header>
      <div class="silo-body">
        {s.missile ? (
          <button
            class="silo-slot armed unloadable"
            title={`Unload ${getItem(s.missile).name} back to storage`}
            onClick={() => store.dispatch({ t: 'disarm', uid: s.uid })}
          >
            <svg viewBox="-32 -64 64 68"><Gantry s={s}/></svg>
            <span class="unload-hint" aria-hidden="true">⏏</span>
          </button>
        ) : (
          <div class="silo-slot">
            <svg viewBox="-32 -64 64 68"><Gantry s={s}/></svg>
          </div>
        )}
        <div class="silo-info">
          {s.missile ? <b class="small">{getItem(s.missile).name}</b> : <span class="muted small">No missile loaded</span>}
          {wh && (
            <span class="muted tiny">
              {wh.damage > 0 ? `${wh.damage} dmg · ` : ''}
              {wh.blurb}
            </span>
          )}
          {isAbm && (
            <span class="tiny">
              Defensive: fires by itself at incoming missiles your radar sees, for {fmt(COMBAT.launchCost[s.tier]!)} J a shot.
              {blocker && <b class="bad-text"> {blocker}</b>}
              {!hasRadar(state) && <span class="bad-text"> No working radar!</span>}
            </span>
          )}
          {!isAbm && (
            <button
              class="btn fire"
              disabled={!!blocker}
              title={blocker ?? `Fire! Uses ${fmt(COMBAT.launchCost[s.tier]!)} J`}
              onClick={() => store.dispatch({ t: 'fire', uid: s.uid })}
            >
              🚀 {blocker ?? `Fire (${fmt(COMBAT.launchCost[s.tier]!)} J)`}
            </button>
          )}
        </div>
      </div>
      {ammo.length > 0 && (
        <div class="load-row">
          <span class="muted small">Load:</span>
          {ammo.map(([id, n]) => (
            <button key={id} class="load-btn" title={`Load ${getItem(id).name}`} onClick={() => store.dispatch({ t: 'arm', uid: s.uid, item: id })}>
              <Icon item={id} size={22} />
              <span class="count">{n}</span>
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function pruneLastPos(alive: readonly Missile[]): null {
  const ids = new Set(alive.map((m) => m.id));
  for (const id of [...lastPos.keys()].slice(0, -16)) if (!ids.has(id)) lastPos.delete(id);
  return null;
}
