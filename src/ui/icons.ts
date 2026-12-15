// Original, generated item icons: one SVG shape per item category, tinted with
// the item's colours. Returned as strings so animations can clone them cheaply.
import { ITEMS } from '../data/items';
import type { ItemDef } from '../core/types';
import { itemArt } from './itemArt';

const cache = new Map<string, string>();

export function iconSvg(itemId: string, size = 32): string {
  const key = `${itemId}@${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const def = ITEMS.get(itemId);
  const body = def ? (itemArt(itemId) ?? shape(def)) : `<rect x="4" y="4" width="24" height="24" fill="#f0f" />`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
  cache.set(key, svg);
  return svg;
}

export function targetSvg(color: string, accent: string | undefined, size: number, crack: number): string {
  const specks = accent ? speckles(accent) : '';
  const cracks = crackLines(crack);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">
    <rect x="1" y="1" width="30" height="30" rx="3" fill="${color}" stroke="${shade(color, -40)}" stroke-width="1.5"/>
    <rect x="3" y="3" width="26" height="4" fill="${shade(color, 25)}" opacity="0.5"/>
    ${specks}${cracks}</svg>`;
}

function crackLines(level: number): string {
  if (level <= 0) return '';
  const paths = [
    'M16 16 L11 9 L8 10',
    'M16 16 L22 12 L25 6',
    'M16 16 L20 22 L19 28',
    'M16 16 L9 20 L4 19',
    'M11 9 L12 4',
    'M20 22 L26 25',
    'M9 20 L8 26',
    'M22 12 L28 14',
  ];
  return paths
    .slice(0, Math.min(paths.length, level))
    .map((d) => `<path d="${d}" stroke="#111" stroke-width="1.4" fill="none" opacity="0.85"/>`)
    .join('');
}

function speckles(accent: string): string {
  const pts = [
    [8, 9],
    [20, 7],
    [13, 17],
    [23, 19],
    [7, 23],
    [17, 25],
  ];
  return pts.map(([x, y]) => `<rect x="${x}" y="${y}" width="4" height="4" rx="1" fill="${accent}" stroke="${shade(accent, -50)}" stroke-width="0.6"/>`).join('');
}

function shape(d: ItemDef): string {
  const c = d.color;
  const a = d.accent ?? shade(c, 40);
  const dark = shade(c, -45);
  const light = shade(c, 35);
  switch (d.category) {
    case 'ore':
      return `<rect x="3" y="3" width="26" height="26" rx="3" fill="${c}" stroke="${dark}"/>${speckles(a)}`;
    case 'ingot':
      return `<path d="M6 22 L10 11 L26 11 L28 22 Z" fill="${c}" stroke="${dark}" stroke-width="1.2"/><path d="M10 11 L26 11 L24 14 L11 14 Z" fill="${light}"/>`;
    case 'dust':
      return `<path d="M4 25 Q16 6 28 25 Z" fill="${c}" stroke="${dark}" stroke-width="1.2"/><circle cx="13" cy="19" r="1.4" fill="${light}"/><circle cx="19" cy="16" r="1.2" fill="${light}"/>`;
    case 'gem':
      return `<path d="M16 4 L27 13 L16 28 L5 13 Z" fill="${c}" stroke="${dark}" stroke-width="1.2"/><path d="M16 4 L21 13 L16 28 L11 13 Z" fill="${light}" opacity="0.55"/>`;
    case 'block':
    case 'raw':
      return `<rect x="4" y="4" width="24" height="24" rx="3" fill="${c}" stroke="${dark}" stroke-width="1.2"/><rect x="6" y="6" width="20" height="4" rx="1" fill="${light}" opacity="0.6"/>${d.accent ? `<rect x="6" y="18" width="20" height="5" fill="${a}" opacity="0.8"/>` : ''}`;
    case 'food':
      return `<circle cx="16" cy="17" r="10" fill="${c}" stroke="${dark}" stroke-width="1.2"/><ellipse cx="12" cy="13" rx="3" ry="2" fill="${light}" opacity="0.7"/>`;
    case 'component':
      return `<rect x="5" y="7" width="22" height="18" rx="2" fill="${c}" stroke="${dark}" stroke-width="1.2"/><path d="M9 12 H23 M9 16 H19 M9 20 H23" stroke="${light}" stroke-width="1.4"/><rect x="2" y="11" width="3" height="2" fill="#c8a030"/><rect x="27" y="19" width="3" height="2" fill="#c8a030"/>`;
    case 'tool':
      return toolShape(d, c, dark);
    case 'book':
      return `<rect x="6" y="4" width="20" height="24" rx="2" fill="${c}" stroke="${dark}"/><rect x="8" y="6" width="16" height="20" fill="${light}" opacity="0.4"/>`;
    case 'armor':
      return armorShape(d.armor?.slot ?? 'chest', c, dark, light);
    case 'machine':
    case 'generator':
    case 'storage':
      return `<rect x="3" y="4" width="26" height="24" rx="2" fill="${c}" stroke="${dark}" stroke-width="1.2"/><rect x="7" y="8" width="18" height="10" rx="1" fill="#111" stroke="${a}" stroke-width="1.2"/><rect x="9" y="11" width="${d.category === 'storage' ? 10 : 14}" height="4" fill="${a}"/><rect x="6" y="21" width="20" height="3" fill="${light}" opacity="0.5"/>`;
    case 'explosive':
      return `<rect x="4" y="4" width="24" height="24" rx="2" fill="${c}" stroke="${dark}" stroke-width="1.2"/><rect x="4" y="12" width="24" height="8" fill="${a}"/><text x="16" y="19" text-anchor="middle" font-size="7" font-family="monospace" font-weight="bold" fill="${c}">T${d.tier ?? ''}</text>`;
    case 'missile':
      return `<path d="M16 2 Q21 7 20 13 L20 24 L12 24 L12 13 Q11 7 16 2 Z" fill="${c}" stroke="${shade(c, -60)}" stroke-width="1.1"/><path d="M16 2 Q19 5 19.5 9 L12.5 9 Q13 5 16 2 Z" fill="${a}"/><path d="M12 19 L7 26 L12 24 Z M20 19 L25 26 L20 24 Z" fill="${a}"/><rect x="13" y="24" width="6" height="3" fill="#555"/><path d="M14 27 L16 31 L18 27 Z" fill="#f08a2a"/>`;
    case 'launcher':
      return `<rect x="4" y="22" width="24" height="6" fill="${c}" stroke="${dark}"/><path d="M9 22 L9 6 M23 22 L23 6 M9 10 L23 10 M9 16 L23 16" stroke="${light}" stroke-width="2"/><text x="16" y="28" text-anchor="middle" font-size="6" font-family="monospace" fill="#fff">T${d.tier ?? ''}</text>`;
    case 'defense':
      return `<rect x="10" y="14" width="12" height="15" fill="${c}" stroke="${dark}"/><path d="M6 12 Q16 0 26 12" fill="none" stroke="${a}" stroke-width="2.5"/><circle cx="16" cy="10" r="2.5" fill="${a}"/>`;
    case 'structure':
      return `<rect x="5" y="3" width="22" height="26" fill="#1e1430" stroke="#4a2f7a" stroke-width="2"/><rect x="9" y="7" width="14" height="18" fill="${c}" opacity="0.85"/><path d="M11 10 Q16 16 12 22 M18 9 Q21 15 19 23" stroke="#c9a0ff" stroke-width="1" fill="none"/>`;
  }
}

function toolShape(d: ItemDef, head: string, dark: string): string {
  const handle = `<path d="M4 29L25 5" stroke="#412918" stroke-width="5"/><path d="M4 29L25 5" stroke="#bd8547" stroke-width="2.8"/>`;
  switch (d.tool?.kind) {
    case 'pickaxe':
    case 'paxel':
      return `${handle}<path d="M3 4Q15 0 24 8Q31 15 29 28L22 16L15 10Z" fill="${head}" stroke="${dark}" stroke-width="1.5"/><path d="M7 4Q23 3 28 20" fill="none" stroke="#fff" opacity=".55"/>`;
    case 'axe':
      return `${handle}<path d="M6 3Q13 6 19 4L28 12L23 17L17 13L11 19Q4 14 6 3Z" fill="${head}" stroke="${dark}" stroke-width="1.5"/><path d="M7 5Q6 13 12 17" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/>`;
    case 'shovel':
      return `<path d="M7 27 L19 13" stroke="#7a5230" stroke-width="3" stroke-linecap="round"/><path d="M17 11 Q21 3 28 4 Q29 11 21 15 Z" fill="${head}" stroke="${dark}" stroke-width="1"/>`;
    case 'sword':
      return `<path d="M25 4 L28 4 L28 7 L13 22 L10 19 Z" fill="${head}" stroke="${dark}" stroke-width="1"/><path d="M8 18 L14 24" stroke="#5a3a20" stroke-width="3"/><path d="M5 27 L10 22" stroke="#7a5230" stroke-width="3" stroke-linecap="round"/>`;
    case 'rod':
      return `<path d="M6 28 L26 5" stroke="#7a5230" stroke-width="2.5" stroke-linecap="round"/><path d="M26 5 Q29 16 24 24" stroke="#ddd" stroke-width="1" fill="none"/><circle cx="24" cy="25" r="1.6" fill="#d83a3a"/>`;
    case 'hammer':
      return `${handle}<rect x="15" y="4" width="13" height="8" rx="1" transform="rotate(40 21 8)" fill="${head}" stroke="${dark}"/>`;
    case 'igniter':
      return `<rect x="6" y="14" width="10" height="12" rx="2" fill="#8a8a8a" stroke="#333"/><path d="M16 14 L24 6" stroke="#3a3a3a" stroke-width="4" stroke-linecap="round"/><path d="M22 4 L25 1 M26 7 L30 6 M24 3 L28 2" stroke="#f0a020" stroke-width="1.4"/>`;
    default:
      return handle;
  }
}

/** Lighten (+) or darken (-) a hex colour by an amount 0..255. */
export function shade(hex: string, amt: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const v = parseInt(m[1]!, 16);
  const ch = (shift: number) => Math.max(0, Math.min(255, ((v >> shift) & 255) + amt));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

function armorShape(slot: string, c: string, dark: string, light: string): string {
  switch (slot) {
    case 'head':
      return `<path d="M6 20 L6 12 Q6 5 16 5 Q26 5 26 12 L26 20 L21 20 L21 15 L11 15 L11 20 Z" fill="${c}" stroke="${dark}" stroke-width="1.2"/><path d="M9 9 Q16 6 23 9" stroke="${light}" stroke-width="1.5" fill="none"/>`;
    case 'legs':
      return `<path d="M8 5 L24 5 L25 28 L19 28 L16 13 L13 28 L7 28 Z" fill="${c}" stroke="${dark}" stroke-width="1.2"/><rect x="8" y="5" width="16" height="3" fill="${light}" opacity="0.6"/>`;
    case 'feet':
      return `<path d="M5 12 L12 12 L12 24 L4 24 Z M20 12 L27 12 L28 24 L20 24 Z" fill="${c}" stroke="${dark}" stroke-width="1.2"/><path d="M5 14 H11 M21 14 H27" stroke="${light}" stroke-width="1.4"/>`;
    default:
      return `<path d="M4 9 L10 4 L13 7 Q16 9 19 7 L22 4 L28 9 L25 14 L23 13 L23 28 L9 28 L9 13 L7 14 Z" fill="${c}" stroke="${dark}" stroke-width="1.2"/><path d="M12 12 L20 12" stroke="${light}" stroke-width="1.5"/>`;
  }
}
