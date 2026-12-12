// Battle-map art for missiles in flight: each warhead gets its own look and
// trail, launches puff smoke, and hits blow up in proportion to their damage.
import { useEffect, useState } from 'preact/hooks';
import { WARHEAD_BY_MISSILE } from '../data/combat';
import { getItem } from '../data/items';
import type { Missile } from '../core/match';
import type { GameStore } from './store';

export const XL = 46;
export const XR = 554;
export const GROUND = 92;

type Style = 'plain' | 'fire' | 'gas' | 'nuke' | 'emp' | 'ice' | 'cluster' | 'hyper' | 'ender' | 'antimatter' | 'homing' | 'heal' | 'magnet' | 'shrapnel';

/** Which look a missile gets, from its warhead. */
export function styleOf(item: string): Style {
  const w = WARHEAD_BY_MISSILE.get(item);
  if (!w) return 'plain';
  if (item === 'hypersonic_missile') return 'hyper';
  if (item === 'ender_missile') return 'ender';
  if (item === 'antimatter_missile' || item === 'red_matter_missile') return 'antimatter';
  if (item === 'cluster_missile' || item === 'nuclear_cluster_missile') return 'cluster';
  if (item === 'nuclear_missile') return 'nuke';
  if (item === 'homing_missile') return 'homing';
  if (item === 'attractive_missile' || item === 'repulsive_missile') return 'magnet';
  if (item === 'shrapnel_missile' || item === 'fragmentation_missile' || item === 's_mine_missile') return 'shrapnel';
  switch (w.effect) {
    case 'fire':
      return 'fire';
    case 'sick':
      return 'gas';
    case 'emp':
      return 'emp';
    case 'freeze':
      return 'ice';
    case 'heal':
      return 'heal';
    default:
      return 'plain';
  }
}

const TRAIL: Record<Style, string> = {
  plain: '#b8b8b8',
  fire: '#ff7a1a',
  gas: '#6ad83a',
  nuke: '#d8f03a',
  emp: '#3ad8f0',
  ice: '#bfe8ff',
  cluster: '#f0c08a',
  hyper: '#ffffff',
  ender: '#c43ad8',
  antimatter: '#ff3af0',
  homing: '#f0d84a',
  heal: '#5af08a',
  magnet: '#5a8aff',
  shrapnel: '#d8a05a',
};

/** Where a missile is along its arc at fraction f, with a homing missile's weave. */
export function pathXY(m: Missile, f: number): { x: number; y: number } {
  if (m.from === m.to) return { x: m.from === 0 ? XL : XR, y: GROUND - 10 - 34 * Math.sin(Math.PI * f) };
  const x = m.from === 0 ? XL + f * (XR - XL) : XR - f * (XR - XL);
  let y = GROUND - 6 - 66 * Math.sin(Math.PI * f);
  if (styleOf(m.item) === 'homing') y += 4 * Math.sin(f * 40);
  return { x, y };
}

function heading(m: Missile, f: number): number {
  const a = pathXY(m, Math.max(0, f - 0.01));
  const b = pathXY(m, Math.min(1, f + 0.01));
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

export function MissileSprite({ m, mine, now }: { m: Missile; mine: boolean; now: number }) {
  const f = Math.min(1, m.pos / m.dist);
  const { x, y } = pathXY(m, f);
  const style = styleOf(m.item);
  const def = getItem(m.item);
  const body = def.accent ?? def.color;
  const trail = TRAIL[style];
  const angle = heading(m, f);
  // Smoke: points back along the path, fading out.
  const len = style === 'hyper' ? 0.3 : style === 'gas' ? 0.18 : 0.12;
  const n = style === 'hyper' ? 2 : 9;
  const puffs = Array.from({ length: n }, (_, i) => {
    const k = (i + 1) / n;
    return { ...pathXY(m, Math.max(0, f - len * k)), k };
  });
  const pulse = 0.5 + 0.5 * Math.sin(now / 120 + m.id);
  const split = style === 'cluster' && f > 0.6;
  return (
    <g class={`missile s-${style}`}>
      {/* Launch smoke at the pad for the first part of the climb. */}
      {f < 0.08 && <LaunchPuff x={m.from === 0 ? XL + 17 : XR + 17} f={f / 0.08} />}
      {style === 'hyper' ? (
        <line x1={puffs[1]!.x} y1={puffs[1]!.y} x2={x} y2={y} stroke={trail} stroke-width="1.5" opacity="0.8" stroke-linecap="round" />
      ) : (
        puffs.map((p, i) => (
          <circle
            key={i}
            cx={p.x + (style === 'gas' ? Math.sin(now / 300 + i) * 2 : 0)}
            cy={p.y + (style === 'gas' ? Math.cos(now / 250 + i) * 2 : 0)}
            r={(style === 'gas' ? 2.5 + p.k * 5 : 1 + p.k * 2.5) * (style === 'fire' ? 1 + 0.3 * Math.sin(now / 60 + i) : 1)}
            fill={style === 'fire' && i < 3 ? '#ffd04a' : trail}
            opacity={(1 - p.k) * (style === 'gas' ? 0.35 : 0.55)}
          />
        ))
      )}
      {style === 'ender' &&
        [0, 1, 2, 3].map((i) => (
          <rect
            key={i}
            x={x + Math.sin(now / 200 + i * 1.6) * 8 - 1}
            y={y + Math.cos(now / 170 + i * 2.1) * 6 - 1}
            width="2"
            height="2"
            fill="#e07aff"
            opacity={0.5 + 0.5 * Math.sin(now / 90 + i)}
          />
        ))}
      {style === 'emp' && <circle cx={x} cy={y} r={6 + pulse * 6} fill="none" stroke="#7ae8ff" stroke-width="1" opacity={1 - pulse * 0.8} stroke-dasharray="2 2" />}
      {style === 'nuke' && <circle cx={x} cy={y} r={7 + pulse * 2} fill="#d8f03a" opacity={0.18 + 0.12 * pulse} />}
      {style === 'antimatter' && (
        <>
          <circle cx={x} cy={y} r={9 + pulse * 3} fill="none" stroke="#ff3af0" stroke-width="1.5" opacity="0.7" />
          <circle cx={x} cy={y} r="4" fill="#120018" />
        </>
      )}
      {style === 'heal' && <circle cx={x} cy={y} r={5 + pulse * 3} fill="#5af08a" opacity={0.2} />}
      {style === 'magnet' && (
        <circle cx={x} cy={y} r={5 + pulse * 4} fill="none" stroke={m.item === 'attractive_missile' ? '#5a8aff' : '#ff5a5a'} stroke-width="1" opacity="0.6" />
      )}
      {style === 'ice' && <circle cx={x} cy={y} r="6" fill="#bfe8ff" opacity={0.15 + 0.15 * pulse} />}
      {split ? (
        [-1, 0, 1].map((d) => {
          const spread = (f - 0.6) * 60;
          return (
            <g key={d} transform={`translate(${x} ${y + d * spread}) rotate(${angle})`}>
              <Body color={body} mine={mine} scale={0.7} />
            </g>
          );
        })
      ) : (
        <g transform={`translate(${x} ${y}) rotate(${angle})`}>
          <Body color={body} mine={mine} scale={style === 'antimatter' || style === 'nuke' ? 1.2 : 1} />
          {/* Exhaust flame flickers behind the body. */}
          <path d={`M-6 -1.2 L${-9 - 3 * pulse} 0 L-6 1.2 Z`} fill={style === 'hyper' ? '#bfe8ff' : '#ffb03a'} />
        </g>
      )}
      {!mine && (
        <text x={x} y={y - 10} text-anchor="middle" font-size="8" fill="#ff9a8a">
          {Math.ceil((m.dist - m.pos) / m.speed / 20)}s
        </text>
      )}
    </g>
  );
}

function Body({ color, mine, scale }: { color: string; mine: boolean; scale: number }) {
  return (
    <g transform={`scale(${scale})`}>
      <path d="M-6 -1.6 L3 -1.6 Q6.5 0 3 1.6 L-6 1.6 Z" fill={mine ? '#e8e8e8' : '#f0c8c0'} stroke="#222" stroke-width="0.4" />
      <path d="M3 -1.6 Q6.5 0 3 1.6 Z" fill={color} />
      <path d="M-6 -1.6 L-8 -3.5 L-4 -1.6 Z M-6 1.6 L-8 3.5 L-4 1.6 Z" fill={color} />
    </g>
  );
}

function LaunchPuff({ x, f }: { x: number; f: number }) {
  return (
    <g opacity={1 - f}>
      {[-1, 0, 1].map((d) => (
        <circle key={d} cx={x + d * (4 + f * 10)} cy={GROUND - 2 - f * 3} r={3 + f * 5} fill="#cfcfcf" opacity="0.5" />
      ))}
    </g>
  );
}

// ── Explosions ──────────────────────────────────────────────────────────────

interface Boom {
  id: number;
  x: number;
  y: number;
  r: number;
  style: Style;
  at: number;
  /** A missile shot down in the air (smaller, blue flash). */
  air?: boolean;
}

const LIFE = 1400;
let nextBoom = 1;

/** Blasts for impacts and interceptions, kept for a moment after the missile is gone. */
export function useExplosions(store: GameStore, lastPos: Map<number, { x: number; y: number }>): Boom[] {
  const [booms, setBooms] = useState<Boom[]>([]);
  useEffect(
    () =>
      store.onEvents((events) => {
        const add: Boom[] = [];
        const now = performance.now();
        for (const e of events) {
          if (e.type === 'impact') {
            const w = WARHEAD_BY_MISSILE.get(e.item);
            const dmg = w?.damage ?? e.damage;
            // Radius grows with damage: a condensed missile is a pop, antimatter fills the sky.
            const r = 8 + Math.sqrt(dmg) * 1.6;
            add.push({ id: nextBoom++, x: e.side === 0 ? XL : XR, y: GROUND - 6, r, style: styleOf(e.item), at: now });
          } else if (e.type === 'intercepted') {
            const p = lastPos.get(e.missile);
            if (p) add.push({ id: nextBoom++, x: p.x, y: p.y, r: 9, style: 'emp', at: now, air: true });
          }
        }
        if (add.length) setBooms((b) => [...b.filter((x) => now - x.at < LIFE), ...add]);
      }),
    [store, lastPos],
  );
  const now = performance.now();
  return booms.filter((b) => now - b.at < LIFE);
}

const BOOM_COLORS: Partial<Record<Style, [string, string]>> = {
  nuke: ['#fff6a0', '#d8f03a'],
  emp: ['#e0faff', '#3ad8f0'],
  gas: ['#c8ff8a', '#4ab82a'],
  ice: ['#ffffff', '#8ad0ff'],
  ender: ['#f0c0ff', '#9a2ab8'],
  antimatter: ['#ffffff', '#ff3af0'],
  heal: ['#d0ffe0', '#3ad86a'],
};

export function Explosion({ b, now }: { b: Boom; now: number }) {
  const t = Math.min(1, (now - b.at) / LIFE);
  const [core, edge] = BOOM_COLORS[b.style] ?? ['#fff2b0', '#ff6a1a'];
  const grow = 1 - Math.pow(1 - t, 3);
  const r = b.r * (0.3 + 0.7 * grow);
  return (
    <g opacity={1 - t}>
      {/* Shockwave ring, then the fireball, then a mushroom cap for big blasts. */}
      <circle cx={b.x} cy={b.y} r={b.r * 1.4 * grow} fill="none" stroke={edge} stroke-width={2 * (1 - t)} opacity="0.7" />
      <circle cx={b.x} cy={b.y} r={r} fill={edge} opacity="0.55" />
      <circle cx={b.x} cy={b.y} r={r * 0.55} fill={core} />
      {!b.air && b.r > 30 && <ellipse cx={b.x} cy={b.y - b.r * grow} rx={r * 0.9} ry={r * 0.45} fill={edge} opacity="0.45" />}
      {!b.air &&
        [0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i / 6) * Math.PI - Math.PI;
          const d = b.r * 1.2 * grow;
          return <circle key={i} cx={b.x + Math.cos(a) * d} cy={b.y + Math.sin(a) * d * 0.7} r={1.5 * (1 - t)} fill={core} />;
        })}
    </g>
  );
}
