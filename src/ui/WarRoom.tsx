import { useState } from 'preact/hooks';
import { dragged, dropped } from './drag';
import { ABM, COMBAT, isLaunchable, WARHEAD_BY_MISSILE } from '../data/combat';
import { getItem } from '../data/items';
import { canAssemble } from '../core/launchers';
import { hasRadar } from '../core/machines';
import { visibleMissiles, type Match, type Missile } from '../core/match';
import { getRival } from '../core/rival';
import type { GameState, Silo } from '../core/state';
import { Bar, Icon, Panel } from './common';
import { fmt, fmtTime } from './format';
import type { GameStore } from './store';
import { Explosion, GROUND, MissileSprite, pathXY, useExplosions, XL, XR } from './MissileArt';

function missileXY(m: Missile): { x: number; y: number } {
  return pathXY(m, Math.min(1, m.pos / m.dist));
}

/** Last drawn spot of each missile, so a shot-down one explodes where it was. */
const lastPos = new Map<number, { x: number; y: number }>();

const eta = (m: Missile) => Math.ceil((m.dist - m.pos) / m.speed);

export function WarRoom({ store, state }: { store: GameStore; state: GameState }) {
  const match = store.match;
  const rival = match.players[1]!;
  const plan = match.rival ? getRival(match.rival.difficulty) : null;
  const missiles = visibleMissiles(match, 0);
  const incoming = missiles.filter((m) => m.to === 0 && m.from !== 0);
  const outgoing = missiles.filter((m) => m.from === 0);
  const log = match.log.filter((l) => l.side === 0 || l.side === -1).slice(-7).reverse();

  return (
    <Panel
      title="War Room"
      class="warroom"
      extra={
        <span class="muted small">
          {plan ? `vs ${plan.name}` : 'Sandbox'} · {fmt(match.distance)} blocks apart
        </span>
      }
    >
      <div class="hp-row">
        <BaseHp label="Your base" p={state} you />
        <BaseHp label={plan?.name ?? 'Rival'} p={rival} />
      </div>
      <BattleMap store={store} match={match} state={state} />
      <Effects state={state} />
      {incoming.length > 0 && (
        <ul class="flights incoming" aria-label="Incoming missiles">
          {incoming.map((m) => (
            <li key={m.id}>
              <span class="status bad">Incoming</span>
              <Icon item={m.item} size={18} /> {getItem(m.item).name}
              <span class="eta">{fmtTime(eta(m))}</span>
              {m.engaged && <span class="muted tiny">ABM in flight</span>}
            </li>
          ))}
        </ul>
      )}
      {outgoing.length > 0 && (
        <ul class="flights" aria-label="Your missiles in flight">
          {outgoing.map((m) => (
            <li key={m.id}>
              <span class="status ok">{m.to === 0 ? 'Self' : 'Outbound'}</span>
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
      {p.shield.capacity > 0 && (
        <div class="shield-row" title="Forcefield: fortron absorbs 1 HP of damage per 250">
          <span class="tiny">🛡 {p.shield.up ? 'Shield up' : 'Shield down'}</span>
          <Bar value={p.shield.fortron} max={p.shield.capacity} kind="shield" label={`${fmt(Math.floor(p.shield.fortron / COMBAT.fortronPerHp))} HP`} />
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
  const empReady = state.machines.some((m) => m.item === 'emp_tower' && m.status === 'ready');
  const missiles = visibleMissiles(match, 0);
  const rival = match.players[1]!;
  return (
    <svg class="battlemap" viewBox="0 0 600 110" role="img" aria-label="Battle map: your base on the left, the rival on the right">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#0d1220" />
          <stop offset="1" stop-color="#1b2232" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="600" height="110" fill="url(#sky)" rx="6" />
      {radar && <rect x={XL} y="4" width={radarW} height={GROUND - 4} fill="#3ad86a" opacity="0.07" />}
      {radar && <line x1={XL + radarW} y1="6" x2={XL + radarW} y2={GROUND} stroke="#3ad86a" stroke-dasharray="3 3" opacity="0.5" />}
      {hasEmp && <rect x={XL} y="4" width={empW} height={GROUND - 4} fill={empReady ? '#3ad8f0' : '#3a6a7a'} opacity={empReady ? 0.16 : 0.08} />}
      <rect x="0" y={GROUND} width="600" height={110 - GROUND} fill="#2a2418" />
      <Base x={XL} p={state} color="#f0a020" />
      <Base x={XR} p={rival} color="#d8402a" />
      {radar && (
        <text x={XL + radarW - 3} y="14" text-anchor="end" font-size="8" fill="#3ad86a">
          radar {COMBAT.radarRange}
        </text>
      )}
      <text x="300" y="106" text-anchor="middle" font-size="8" fill="#8d94a3">
        {fmt(match.distance)} blocks
      </text>
      {missiles.map((m) => {
        lastPos.set(m.id, missileXY(m));
        return <MissileSprite key={m.id} m={m} mine={m.from === 0} now={now} />;
      })}
      {lastPos.size > 64 && pruneLastPos(missiles)}
      {match.interceptors
        .filter((i) => i.side === 0)
        .map((i) => {
          const t = match.missiles.find((m) => m.id === i.target);
          if (!t) return null;
          const { x, y } = missileXY(t);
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

function Base({ x, p, color }: { x: number; p: GameState; color: string }) {
  return (
    <g>
      {p.shield.up && <path d={`M${x - 24} ${GROUND} A24 24 0 0 1 ${x + 24} ${GROUND}`} fill="#5ae0ff" opacity="0.18" stroke="#5ae0ff" />}
      <rect x={x - 12} y={GROUND - 14} width="24" height="14" fill="#3a3f4a" stroke={color} />
      <rect x={x - 3} y={GROUND - 24} width="6" height="10" fill={color} />
      {p.silos.length > 0 && <path d={`M${x + 14} ${GROUND} L${x + 14} ${GROUND - 18} L${x + 17} ${GROUND - 24} L${x + 20} ${GROUND - 18} L${x + 20} ${GROUND}`} fill="#ccc" />}
    </g>
  );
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
  const ready = [1, 2, 3].filter((t) => canAssemble(state, t));
  return (
    <div class="launchers">
      <div class="sub">Launchers</div>
      {ready.map((t) => (
        <button key={t} class="btn small primary place" onClick={() => store.dispatch({ t: 'assemble', tier: t })}>
          <Icon item={`launcher_platform_t${t}`} size={18} /> Assemble Tier {t} launcher
        </button>
      ))}
      {state.silos.length === 0 && ready.length === 0 && (
        <p class="muted small">
          Craft a Launcher Platform, Support Frame and Control Panel of the same tier to assemble a launcher. Tier {tierNeeded(match)} reaches the
          rival.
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
  if (!s.missile) return 'Load a missile';
  if (s.missile === ABM) return null;
  if (s.cooldown > 0) return `Reloading ${Math.ceil(s.cooldown / 20)}s`;
  if (state.effects.offline > 0) return 'Controls offline';
  const wh = WARHEAD_BY_MISSILE.get(s.missile);
  if (!wh?.self && COMBAT.launcherRange[s.tier]! < match.distance) return `Out of range (${fmt(COMBAT.launcherRange[s.tier]!)})`;
  const cost = COMBAT.launchCost[s.tier]!;
  if (state.power.stored < cost) return `Needs ${fmt(cost)} J stored`;
  return null;
}

function SiloCard({ store, state, match, s }: { store: GameStore; state: GameState; match: Match; s: Silo }) {
  const range = COMBAT.launcherRange[s.tier]!;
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
        setDrop(isLaunchable(item) ? 'ok' : 'bad');
      }}
      onDragLeave={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDrop('');
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrop('');
        const item = dropped(e);
        if (item) store.dispatch({ t: 'arm', uid: s.uid, item });
      }}
    >
      <header class="machine-head">
        <Icon item={`launcher_platform_t${s.tier}`} size={22} />
        <span class="machine-name">Tier {s.tier} launcher</span>
        <span class={`status ${reaches ? 'ok' : 'warn'}`} title={`Range ${fmt(range)} blocks; the rival is ${fmt(match.distance)} away`}>
          {reaches ? `range ${fmt(range)}` : 'too short'}
        </span>
        <button class="x" title="Dismantle (returns parts and missile)" onClick={() => store.dispatch({ t: 'dismantle', uid: s.uid })}>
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
            <Icon item={s.missile} size={34} />
            <span class="unload-hint" aria-hidden="true">⏏</span>
          </button>
        ) : (
          <div class="silo-slot">
            <span class="muted tiny">empty</span>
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
              Defensive: fires by itself at incoming missiles your radar sees.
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
          {ammo.slice(0, 8).map(([id, n]) => (
            <button key={id} class="load-btn" title={`Load ${getItem(id).name}`} onClick={() => store.dispatch({ t: 'arm', uid: s.uid, item: id })}>
              <Icon item={id} size={18} />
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
