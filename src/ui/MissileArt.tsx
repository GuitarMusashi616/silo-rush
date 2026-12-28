// Battle-map art for missiles in flight: each warhead gets its own look and
// trail, launches puff smoke, and hits blow up in proportion to their damage.
import { useEffect, useState } from 'preact/hooks';
import { WARHEAD_BY_MISSILE } from '../data/combat';
import { getItem } from '../data/items';
import type { Missile } from '../core/match';
import type { GameStore } from './store';

export const XL = 80;
export const XR = 520;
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

/** Where a missile is along its arc at fraction f, with your own homing missile's weave. */
/** The map always shows your own base on the left. */
export function pathXY(m: Missile, mine: boolean, f: number): { x: number; y: number } {
  if (m.from === m.to) return { x: mine ? XL : XR, y: GROUND - 10 - 34 * Math.sin(Math.PI * f) };
  const x = mine ? XL + f * (XR - XL) : XR - f * (XR - XL);
  let y = GROUND - 6 - 25 * (1 - f) - 80 * Math.sin(Math.PI * f);
  if (mine && styleOf(m.item) === 'homing') y += 4 * Math.sin(f * 40);
  return { x, y };
}

function heading(m: Missile, mine: boolean, f: number): number {
  const a = pathXY(m, mine, Math.max(0, f - 0.01));
  const b = pathXY(m, mine, Math.min(1, f + 0.01));
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

export function MissileSprite({ m, mine, now }: { m: Missile; mine: boolean; now: number }) {
  const f = Math.min(1, m.pos / m.dist);
  const { x, y } = pathXY(m, mine, f);
  // An enemy missile is a mystery until it lands: they all look alike.
  const style = mine ? styleOf(m.item) : 'plain';
  const def = getItem(m.item);
  const body = mine ? (def.accent ?? def.color) : '#d8402a';
  const trail = TRAIL[style];
  const angle = heading(m, mine, f);
  // Smoke: points back along the path, fading out.
  const len = style === 'hyper' ? 0.3 : style === 'gas' ? 0.18 : 0.12;
  const n = style === 'hyper' ? 2 : 9;
  const puffs = Array.from({ length: n }, (_, i) => {
    const k = (i + 1) / n;
    return { ...pathXY(m, mine, Math.max(0, f - len * k)), k };
  });
  const pulse = 0.5 + 0.5 * Math.sin(now / 120 + m.id);
  const split = style === 'cluster' && f > 0.6;
  return (
    <g class={`missile s-${style}`}>
      {/* Launch smoke at the pad for the first part of the climb. */}
      {f < 0.08 && <LaunchPuff x={mine ? XL : XR} f={f / 0.08} />}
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
          <Body color={body} mine={mine} scale={style === 'antimatter' || style === 'nuke' ? 2 : 1.65} />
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
  item?: string;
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
            add.push({ id: nextBoom++, x: e.side === store.me ? XL : XR, y: GROUND - 6, r, item: e.item, style: styleOf(e.item), at: now });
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
  const [core, tint] = BOOM_COLORS[b.style] ?? ['#fff2b0', '#ff6a1a'];
  const edge = b.item ? getItem(b.item).accent ?? tint : tint;
  const grow = 1 - Math.pow(1 - t, 3);
  const r = b.r * (0.3 + 0.7 * grow);
  return (
    <g opacity={1 - t}>
      <g transform={`translate(${b.x} ${b.y})`}>
        <circle r={r * 1.45} fill="none" stroke={edge} stroke-width={3 * (1 - t)}/>
        <circle r={r} fill={edge} opacity=".46"/>
        <circle r={r * .62} fill={b.style === 'antimatter' ? '#080412' : core}/>
        {b.style === 'nuke' && <g fill={core}>
          <ellipse cy={-r*.7} rx={r*.26} ry={r*.8}/>
          <ellipse cy={-r*1.45} rx={r} ry={r*.48}/>
        </g>}
        {Array.from({length: b.style === 'cluster' ? 5 : 11}, (_,i) => {
          const angle = i * 2.4;
          const d = r * (1.1 + i % 3 * .38);
          const x = Math.cos(angle)*d;
          const y = -Math.abs(Math.sin(angle))*d;
          // Individual signatures layered over the shared shockwave.
          switch (b.item) {
            case 'anvil_missile':
            case 'anti_gravitational_missile': {
              const fall = b.item === 'anvil_missile' ? 1 - t : t;
              return <rect key={i} x={x} y={y - 48 * fall} width="8" height="6" fill={edge} stroke={core}/>;
            }
            case 'sonic_missile':
              return i < 5 && <circle key={i} r={r * (i + 1) * .57} stroke={edge} fill="none" stroke-width="2"/>;
            case 'breaching_missile':
              return <path key={i} d={`M0 0L${x*.24} ${y-35*t}`} stroke={core} stroke-width="2"/>;
            case 'homing_missile':
              return i < 4 && <path key={i} transform={`rotate(${i*90+t*80})`} d={`M0 ${r}v12`} stroke={edge} stroke-width="3"/>;
            case 's_mine_missile':
              return <circle key={i} cx={x} cy={y*Math.abs(Math.sin(t*10))} r="3" fill={core}/>;
            case 'fragmentation_missile':
              return <rect key={i} x={x} y={y + 18*t*t} width="5" height="5" fill={core}/>;
            case 'exothermic_missile':
              return <path key={i} d={`M${x} ${y-55*(1-t)}l-3 14`} stroke="#ffaf32" stroke-width="4"/>;
            case 'thermobaric_missile':
              return <ellipse key={i} cx={x} cy={y*.5} rx={r*.6} ry={r*.22} fill={i%2 ? core : edge} opacity=".6"/>;
            case 'contagious_missile':
              return <circle key={i} cx={x} cy={y-20*t} r={2+6*t} stroke={edge} fill="none" stroke-width="3"/>;
            case 'debilitation_missile':
              return <path key={i} d={`M${x} ${y}q-8 -6 0 -12t0 -12`} stroke={edge} fill="none" stroke-width="3"/>;
            case 'nuclear_cluster_missile':
              return <ellipse key={i} cx={x} cy={y-r*.35} rx={r*.34} ry={r*.19} fill={i%2 ? core : edge}/>;
            case 'red_matter_missile':
              return <circle key={i} cx={x*(1-t)} cy={y*(1-t)} r={r*.16} fill="#120310" stroke={edge}/>;
          }
          switch (b.style) {
            case 'hyper':
              return <ellipse key={i} rx={d*1.6} ry={d*.18} stroke={core} fill="none"/>;
            case 'emp': case 'magnet':
              return i < 4 && <ellipse key={i} rx={d*(b.item === 'attractive_missile' ? 1-t : 1+t)} ry={d*(.3+i*.3)} stroke={core} fill="none" stroke-width="2"/>;
            case 'cluster': case 'gas': case 'fire':
              return <circle key={i} cx={x} cy={y-r*t} r={r*(b.style === 'gas' ? .6 : .32)*(.8+.2*Math.sin(i+t*25))} fill={i%2 ? edge : core} opacity=".75"/>;
            case 'ice': case 'shrapnel':
              return <path key={i} d={`M0 0L${x} ${y}l4 6Z`} fill={core}/>;
            case 'heal':
              return <path key={i} transform={`translate(${x} ${y-26*t})`} d="M-4 0H4M0 -4V4" stroke={core} stroke-width="2"/>;
            case 'antimatter': case 'ender':
              return <ellipse key={i} transform={`rotate(${i*32+t*120})`} rx={d*(1-t)} ry={r*.3} fill="none" stroke={edge}/>;
            default:
              return <path key={i} d={`M${x*.7} ${y*.7}L${x} ${y}`} stroke={core} stroke-width="2"/>;
          }
        })}
      </g>
    </g>
  );
}
