// Hand-drawn (original) SVG art for items that should look like what they are,
// rather than their category's generic shape. 32×32 viewBox; the body only.
import { parseBook } from '../data/enchants';

const OL = 'stroke="#1a1410" stroke-width="1"';

/** A cube in a slight three-quarter view, for blocks. */
function cube(top: string, left: string, right: string, extra = ''): string {
  return `<path d="M16 3 L29 9 L16 15 L3 9 Z" fill="${top}" ${OL}/><path d="M3 9 L16 15 L16 29 L3 23 Z" fill="${left}" ${OL}/><path d="M29 9 L16 15 L16 29 L29 23 Z" fill="${right}" ${OL}/>${extra}`;
}

function lump(fill: string, hi: string): string {
  return `<path d="M7 20 Q5 12 12 9 Q17 5 23 9 Q29 13 26 21 Q23 27 15 26 Q8 26 7 20 Z" fill="${fill}" ${OL}/><path d="M11 13 Q14 10 18 11" stroke="${hi}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
}

function meat(fill: string, fat: string, bone = true): string {
  return `${bone ? `<path d="M22 22 L28 28" stroke="#efe8d8" stroke-width="3.5" stroke-linecap="round"/><circle cx="28.5" cy="27" r="2" fill="#efe8d8"/><circle cx="27" cy="29" r="2" fill="#efe8d8"/>` : ''}<path d="M5 14 Q6 5 15 5 Q25 6 25 15 Q24 24 15 25 Q6 24 5 14 Z" fill="${fill}" ${OL}/><path d="M9 11 Q15 8 21 12 M8 17 Q14 15 20 19" stroke="${fat}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
}

function drumstick(fill: string, hi: string): string {
  return `<path d="M20 20 L27 27" stroke="#efe8d8" stroke-width="3" stroke-linecap="round"/><circle cx="28" cy="26" r="1.8" fill="#efe8d8"/><circle cx="26" cy="28.5" r="1.8" fill="#efe8d8"/><path d="M6 12 Q6 4 14 4 Q22 5 22 13 Q22 19 17 22 Q10 24 7 19 Q5 16 6 12 Z" fill="${fill}" ${OL}/><ellipse cx="11" cy="10" rx="3" ry="2" fill="${hi}" opacity="0.7"/>`;
}

function fish(fill: string, belly: string): string {
  return `<path d="M3 16 Q10 7 20 10 Q24 12 25 16 Q24 20 20 22 Q10 25 3 16 Z" fill="${fill}" ${OL}/><path d="M24 16 L30 10 L29 16 L30 22 Z" fill="${fill}" ${OL}/><path d="M7 18 Q14 22 21 19" stroke="${belly}" stroke-width="2" fill="none"/><circle cx="8" cy="14" r="1.3" fill="#111"/>`;
}

function bucket(contents?: string): string {
  return `<path d="M6 10 L26 10 L23 28 L9 28 Z" fill="#b8bcc4" ${OL}/><path d="M6 10 Q16 2 26 10" stroke="#8a8e96" stroke-width="1.5" fill="none"/>${contents ? `<ellipse cx="16" cy="11" rx="9" ry="2.5" fill="${contents}"/>` : '<ellipse cx="16" cy="11" rx="9" ry="2.5" fill="#3a3c40"/>'}<path d="M9 14 L11 26" stroke="#e0e4ea" stroke-width="1.4"/>`;
}

/** Mekanism's Tier Installers: a wooden core in a coloured frame, with an up arrow. */
function installer(frame: string): string {
  return `<rect x="4" y="4" width="24" height="24" rx="4" fill="${frame}" ${OL}/><rect x="8" y="8" width="16" height="16" rx="2" fill="#c49a64" ${OL}/><path d="M16 9.5 L22 16 L18.5 16 L18.5 22 L13.5 22 L13.5 16 L10 16 Z" fill="#f4f4ee" ${OL}/>`;
}

function enchantedBook(cover: string, glint: string): string {
  return `<path d="M7 5 L24 5 L26 7 L26 28 L9 28 L7 26 Z" fill="${cover}" ${OL}/><path d="M24 5 L24 26 L7 26" stroke="#efe6cc" stroke-width="1.6" fill="none"/><rect x="11" y="9" width="10" height="5" rx="1" fill="#e8d8a0" opacity="0.85"/><path d="M8 20 L14 8 M13 26 L22 8 M19 27 L25 15" stroke="${glint}" stroke-width="1.6" opacity="0.65" stroke-linecap="round"/>`;
}

const ART: Record<string, string | (() => string)> = {
  // ── Raw materials ─────────────────────────────────────────────────────────
  dirt: cube('#6aa83a', '#7a5534', '#5e4128', '<path d="M3 9 L16 15 L29 9 L29 11 L16 17 L3 11 Z" fill="#5a9030"/><rect x="7" y="18" width="2" height="2" fill="#4a3220"/><rect x="21" y="20" width="2" height="2" fill="#3e2a1a"/>'),
  cobblestone: cube('#9a9a9a', '#7d7d7d', '#666', '<path d="M7 13 Q10 11 12 14 M6 19 Q9 17 12 20 M19 18 Q22 15 26 17 M20 23 Q23 21 26 23 M12 7 Q16 5 19 8" stroke="#4a4a4a" stroke-width="1" fill="none"/>'),
  stone: cube('#9a9a9a', '#808080', '#6a6a6a'),
  gravel: `<circle cx="10" cy="20" r="5" fill="#8a8480" ${OL}/><circle cx="20" cy="22" r="5.5" fill="#6e6864" ${OL}/><circle cx="16" cy="13" r="5" fill="#9a948f" ${OL}/><circle cx="24" cy="14" r="3.5" fill="#7e7874" ${OL}/>`,
  sand: cube('#e8e0b0', '#dbd3a0', '#c4bc8a', '<circle cx="8" cy="17" r="0.8" fill="#b0a878"/><circle cx="12" cy="22" r="0.8" fill="#b0a878"/><circle cx="21" cy="19" r="0.8" fill="#a8a070"/><circle cx="25" cy="15" r="0.8" fill="#a8a070"/>'),
  flint: `<path d="M9 27 L6 15 L13 5 L22 7 L27 17 L20 27 Z" fill="#3a3a3a" ${OL}/><path d="M13 5 L16 15 L6 15 M16 15 L22 7 M16 15 L20 27" stroke="#5a5a5a" stroke-width="1" fill="none"/>`,
  log: `<rect x="5" y="9" width="22" height="19" fill="#6b5030" ${OL}/><path d="M9 9 L9 28 M15 9 L15 28 M21 9 L21 28" stroke="#4e3a22" stroke-width="1"/><ellipse cx="16" cy="9" rx="11" ry="4.5" fill="#c49a64" ${OL}/><ellipse cx="16" cy="9" rx="6.5" ry="2.6" fill="none" stroke="#9a7444" stroke-width="1"/><ellipse cx="16" cy="9" rx="2.5" ry="1" fill="#9a7444"/>`,
  sapling: `<path d="M16 29 L16 14" stroke="#6b4a2a" stroke-width="2.2"/><path d="M16 18 Q7 18 6 9 Q14 9 16 18 Z M16 15 Q24 15 26 6 Q18 6 16 15 Z M16 13 Q14 5 16 3 Q19 7 16 13 Z" fill="#4f8f2f" ${OL}/>`,
  seeds: `<ellipse cx="10" cy="14" rx="3" ry="4.5" transform="rotate(-30 10 14)" fill="#6fae3a" ${OL}/><ellipse cx="20" cy="11" rx="3" ry="4.5" transform="rotate(25 20 11)" fill="#5f9a30" ${OL}/><ellipse cx="15" cy="22" rx="3" ry="4.5" transform="rotate(10 15 22)" fill="#7ab845" ${OL}/><ellipse cx="24" cy="22" rx="2.5" ry="4" transform="rotate(-20 24 22)" fill="#6fae3a" ${OL}/>`,
  wheat: `<path d="M10 29 L14 12 M16 29 L16 10 M22 29 L18 12" stroke="#b89a3a" stroke-width="1.6"/><path d="M14 12 Q10 7 12 2 Q16 6 14 12 Z M16 10 Q14 4 17 1 Q20 5 16 10 Z M18 12 Q20 6 24 4 Q23 10 18 12 Z" fill="#e0c860" ${OL}/><path d="M9 22 L23 22" stroke="#8a6a2a" stroke-width="2"/>`,
  sugar_cane: `<path d="M9 30 L10 4 M16 30 L16 2 M23 30 L21 6" stroke="#8fd06a" stroke-width="3.5"/><path d="M8 12 L12 12 M8 21 L12 21 M14 9 L18 9 M14 18 L18 18 M14 26 L18 26 M20 14 L24 14 M20 23 L24 23" stroke="#5a9a3a" stroke-width="1.5"/><path d="M16 6 Q22 2 27 5 M10 9 Q5 6 3 9" stroke="#6ab84a" stroke-width="1.5" fill="none"/>`,
  snowball: `<circle cx="16" cy="17" r="10" fill="#f4f8ff" ${OL}/><path d="M10 13 Q13 9 18 10" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/><circle cx="20" cy="22" r="1.5" fill="#d0dcec"/><circle cx="12" cy="21" r="1" fill="#d0dcec"/>`,
  leather: `<path d="M8 5 Q16 8 24 5 L27 11 Q24 16 27 22 L23 28 Q16 25 9 28 L5 22 Q8 16 5 11 Z" fill="#9a5b30" ${OL}/><path d="M10 10 Q16 12 22 10 M10 21 Q16 19 22 22" stroke="#b87a48" stroke-width="1.3" fill="none"/>`,
  feather: `<path d="M6 28 L23 6" stroke="#bbb" stroke-width="1.4"/><path d="M23 6 Q29 4 27 11 Q22 20 11 24 Q14 16 23 6 Z" fill="#f0f0f0" ${OL}/><path d="M18 14 L24 13 M15 18 L21 18 M12 21 L17 22" stroke="#ccc" stroke-width="0.9"/>`,
  string: `<path d="M6 24 Q4 14 12 12 Q20 10 18 18 Q16 24 22 22 Q28 18 25 8" stroke="#e8e8e8" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M6 24 Q4 14 12 12 Q20 10 18 18 Q16 24 22 22 Q28 18 25 8" stroke="#888" stroke-width="0.6" fill="none" stroke-dasharray="1.5 2"/>`,
  bone: `<path d="M9 23 L23 9" stroke="#e6e2cf" stroke-width="4.5" stroke-linecap="round"/><circle cx="7" cy="22" r="3" fill="#e6e2cf" ${OL}/><circle cx="10" cy="25" r="3" fill="#e6e2cf" ${OL}/><circle cx="22" cy="7" r="3" fill="#e6e2cf" ${OL}/><circle cx="25" cy="10" r="3" fill="#e6e2cf" ${OL}/><path d="M9 23 L23 9" stroke="#e6e2cf" stroke-width="3.5"/>`,
  gunpowder: `<path d="M4 26 Q8 14 16 12 Q24 14 28 26 Z" fill="#5a5a5a" ${OL}/><circle cx="12" cy="20" r="1.2" fill="#8a8a8a"/><circle cx="19" cy="18" r="1" fill="#9a9a9a"/><circle cx="22" cy="23" r="1.2" fill="#3a3a3a"/><circle cx="9" cy="24" r="1" fill="#3a3a3a"/><circle cx="16" cy="9" r="1" fill="#6a6a6a"/>`,
  ender_pearl: `<circle cx="16" cy="16" r="11" fill="#1f6f5f" ${OL}/><circle cx="16" cy="16" r="6" fill="#2fa88a"/><circle cx="16" cy="16" r="2.5" fill="#0a2a24"/><ellipse cx="11" cy="10" rx="3" ry="2" fill="#7fe8cf" opacity="0.6"/>`,
  clay_ball: lump('#a8b0c0', '#d0d6e0'),
  cactus: `<rect x="11" y="4" width="10" height="25" rx="3" fill="#3a8a3a" ${OL}/><rect x="4" y="11" width="6" height="9" rx="2" fill="#3a8a3a" ${OL}/><rect x="22" y="8" width="6" height="8" rx="2" fill="#3a8a3a" ${OL}/><path d="M14 6 L14 27 M18 6 L18 27" stroke="#2a6a2a" stroke-width="1"/><path d="M11 9 L9 8 M21 13 L23 12 M11 22 L9 23 M21 24 L23 25 M16 3 L16 1" stroke="#e8e0a0" stroke-width="0.9"/>`,
  coal: lump('#262626', '#5a5a5a'),
  charcoal: lump('#3b3024', '#6a5a48'),
  netherrack: cube('#8a3030', '#7a2a2a', '#5e2020', '<path d="M6 14 L10 16 L8 20 M21 17 L25 15 L24 21" stroke="#4a1414" stroke-width="1" fill="none"/>'),
  soul_sand: cube('#665040', '#544034', '#423228', '<circle cx="8" cy="16" r="1.2" fill="#2a1e16"/><circle cx="11" cy="16.5" r="1.2" fill="#2a1e16"/><path d="M8 20 Q9.5 19 11 20" stroke="#2a1e16" stroke-width="1" fill="none"/><circle cx="21" cy="17" r="1.2" fill="#22180f"/><circle cx="24" cy="16" r="1.2" fill="#22180f"/>'),
  blaze_rod: `<path d="M8 27 L24 5" stroke="#c87a10" stroke-width="5" stroke-linecap="round"/><path d="M8 27 L24 5" stroke="#f8d040" stroke-width="2.5" stroke-linecap="round"/><circle cx="24" cy="5" r="2" fill="#fff4b0"/>`,
  wither_skull: `<path d="M6 16 Q6 4 16 4 Q26 4 26 16 L26 21 L22 24 L22 28 L10 28 L10 24 L6 21 Z" fill="#2a2a2a" ${OL}/><rect x="9" y="13" width="5" height="5" fill="#0a0a0a"/><rect x="18" y="13" width="5" height="5" fill="#0a0a0a"/><path d="M15 20 L16 22 L17 20 Z" fill="#0a0a0a"/><path d="M12 25 L12 28 M16 25 L16 28 M20 25 L20 28" stroke="#555" stroke-width="1"/>`,
  bio_fuel: `<circle cx="10" cy="20" r="4" fill="#5a8a2a" ${OL}/><circle cx="19" cy="22" r="4" fill="#4a7a22" ${OL}/><circle cx="15" cy="13" r="4" fill="#6a9a34" ${OL}/><circle cx="23" cy="14" r="3" fill="#5a8a2a" ${OL}/>`,

  // ── Food ──────────────────────────────────────────────────────────────────
  apple: `<path d="M16 9 Q8 5 5 13 Q4 22 10 27 Q13 29 16 27 Q19 29 22 27 Q28 22 27 13 Q24 5 16 9 Z" fill="#d83030" ${OL}/><path d="M16 9 L17 3" stroke="#6b4a2a" stroke-width="1.6"/><path d="M17 5 Q22 2 24 6 Q20 8 17 5 Z" fill="#4f9a2f"/><ellipse cx="10" cy="14" rx="2" ry="3" fill="#ff8a7a" opacity="0.7"/>`,
  rotten_flesh: `<path d="M5 12 Q8 5 16 7 Q24 4 27 12 Q29 20 22 25 Q14 29 8 24 Q3 19 5 12 Z" fill="#8a6a3a" ${OL}/><path d="M9 12 Q13 10 15 14 Q12 18 9 16 Z M18 17 Q22 15 24 19 Q21 22 18 20 Z" fill="#6a8a3a"/><circle cx="20" cy="10" r="1.5" fill="#4a3a20"/><circle cx="11" cy="21" r="1.2" fill="#4a3a20"/>`,
  spider_eye: `<path d="M16 5 Q27 5 27 16 Q27 27 16 27 Q5 27 5 16 Q5 5 16 5 Z" fill="#a82a3a" ${OL}/><circle cx="12" cy="13" r="3" fill="#f04050"/><circle cx="20" cy="12" r="2" fill="#f04050"/><circle cx="18" cy="20" r="3.5" fill="#f04050"/><circle cx="12" cy="13" r="1.2" fill="#2a0a10"/><circle cx="18" cy="20" r="1.5" fill="#2a0a10"/>`,
  raw_beef: meat('#d84848', '#f8c8c0'),
  steak: meat('#7a4422', '#a8703a'),
  raw_porkchop: meat('#f0a0a0', '#ffe0dc', false),
  cooked_porkchop: meat('#c88a5a', '#e8c090', false),
  raw_chicken: drumstick('#f4c8b0', '#fff0e8'),
  cooked_chicken: drumstick('#c8843a', '#f0c070'),
  melon_slice: `<path d="M3 10 L29 10 Q27 27 16 27 Q5 27 3 10 Z" fill="#e83a4a" ${OL}/><path d="M3 10 L29 10 L28.5 13 L3.5 13 Z" fill="#f0f0d0"/><path d="M3 10 L29 10" stroke="#3a8a2a" stroke-width="2.5"/><circle cx="11" cy="17" r="1" fill="#1a1010"/><circle cx="16" cy="21" r="1" fill="#1a1010"/><circle cx="21" cy="17" r="1" fill="#1a1010"/>`,
  bread: `<path d="M4 20 Q3 11 12 9 Q16 8 20 9 Q29 11 28 20 Q28 25 16 25 Q4 25 4 20 Z" fill="#c8903a" ${OL}/><path d="M9 14 L12 18 M15 12 L17 17 M21 13 L22 18" stroke="#8a5a1a" stroke-width="1.6" stroke-linecap="round"/><path d="M6 21 Q16 24 26 21" stroke="#e8b860" stroke-width="1.4" fill="none"/>`,
  fish: fish('#6a8aa8', '#c8d8e8'),
  cooked_fish: fish('#b8844a', '#e8c088'),

  // ── Blocks ────────────────────────────────────────────────────────────────
  planks: cube('#c49a64', '#a88454', '#8a6a40', '<path d="M3 14 L16 20 M3 19 L16 25 M29 14 L16 20 M29 19 L16 25" stroke="#6b5030" stroke-width="0.9"/>'),
  bookshelf: cube(
    '#c49a64',
    '#8a6a40',
    '#7a5a34',
    '<rect x="5" y="12" width="2" height="5" fill="#c83a3a"/><rect x="7.5" y="13" width="2" height="5" fill="#3a6ac8"/><rect x="10" y="14" width="2" height="5" fill="#3a9a4a"/><rect x="12.5" y="15" width="2" height="5" fill="#d8b040"/><rect x="18" y="15" width="2" height="5" fill="#8a3ac8"/><rect x="20.5" y="14" width="2" height="5" fill="#c83a3a"/><rect x="23" y="13" width="2" height="5" fill="#3a6ac8"/><rect x="25.5" y="12" width="2" height="5" fill="#d8b040"/>',
  ),
  glass: cube('#d8f0f8', '#b8e0f0', '#a0d0e4', '<path d="M6 13 L10 15 M20 20 L25 17" stroke="#fff" stroke-width="1.4"/>').replace(/fill="#(d8f0f8|b8e0f0|a0d0e4)"/g, 'fill="#$1" fill-opacity="0.55"'),
  reinforced_glass: cube('#b8d8e8', '#98c0d8', '#88b0c8', '<path d="M3 16 L16 22 L29 16 M9.5 12 L9.5 26 M22.5 12 L22.5 26" stroke="#5a6a7a" stroke-width="1.2" fill="none"/>'),
  glass_pane: `<rect x="13" y="3" width="6" height="26" fill="#b8e0f0" fill-opacity="0.6" ${OL}/><path d="M15 6 L15 12" stroke="#fff" stroke-width="1.2"/>`,
  crafting_table: cube('#c49a64', '#8a6a40', '#7a5a34', '<path d="M9.5 6 L22.5 12 M22.5 6 L9.5 12" stroke="#5a4020" stroke-width="1"/><rect x="5" y="16" width="3" height="5" fill="#9a9a9a"/><rect x="21" y="16" width="5" height="2" fill="#9a9a9a"/><path d="M23 18 L23 23" stroke="#7a5230" stroke-width="1.5"/>'),
  note_block: cube('#8a6a40', '#6b5030', '#5a4228', '<path d="M8 22 L8 15 L12 14 L12 21" stroke="#1a1410" stroke-width="1.2" fill="none"/><circle cx="7" cy="22" r="1.4" fill="#1a1410"/><circle cx="11" cy="21" r="1.4" fill="#1a1410"/>'),
  snow_block: cube('#ffffff', '#eef2f8', '#d8e0ec'),
  ice: cube('#b8d8ff', '#9ac4f8', '#80b0ec', '<path d="M6 14 L11 18 M20 22 L26 16" stroke="#e8f4ff" stroke-width="1.2"/>'),
  obsidian: cube('#2a1e3a', '#1e1430', '#140c22', '<path d="M6 15 L9 19 M21 18 L24 21" stroke="#6a4aa8" stroke-width="1"/>'),
  end_stone: cube('#f0f0c0', '#dcdca8', '#c4c490', '<circle cx="8" cy="18" r="1" fill="#b0b080"/><circle cx="23" cy="19" r="1" fill="#a8a878"/>'),
  iron_block: cube('#e8e8e8', '#cfcfcf', '#b0b0b0', '<path d="M3 13 L16 19 L29 13" stroke="#999" stroke-width="0.8" fill="none"/>'),
  gold_block: cube('#ffe870', '#f0d040', '#d0b030', '<path d="M3 13 L16 19 L29 13" stroke="#b09020" stroke-width="0.8" fill="none"/>'),
  diamond_block: cube('#a0f8f0', '#6ae0d8', '#4ac8c0', '<path d="M3 13 L16 19 L29 13" stroke="#2a9890" stroke-width="0.8" fill="none"/>'),
  redstone_block: cube('#e83a2a', '#c82a1a', '#a01e12', '<path d="M3 13 L16 19 L29 13" stroke="#701008" stroke-width="0.8" fill="none"/>'),

  // ── Everyday items ────────────────────────────────────────────────────────
  stick: `<path d="M8 27 L24 5" stroke="#5a3a1a" stroke-width="4" stroke-linecap="round"/><path d="M8 27 L24 5" stroke="#8a6034" stroke-width="2.2" stroke-linecap="round"/>`,
  paper: `<path d="M7 5 L22 5 L26 9 L26 28 L7 28 Z" fill="#f4f0e4" ${OL}/><path d="M22 5 L22 9 L26 9" fill="#d8d2c0" ${OL}/><path d="M10 13 L23 13 M10 17 L23 17 M10 21 L19 21" stroke="#c8c0aa" stroke-width="1"/>`,
  book: `<path d="M7 5 L24 5 L26 7 L26 28 L9 28 L7 26 Z" fill="#8a4a2a" ${OL}/><path d="M24 5 L24 26 L7 26" stroke="#efe6cc" stroke-width="1.6" fill="none"/><rect x="11" y="9" width="10" height="5" rx="1" fill="#d8c8a0" opacity="0.7"/>`,
  enchanted_book: enchantedBook('#5a2a8a', '#e0a0ff'),
  compass: `<circle cx="16" cy="16" r="12" fill="#9a9a9a" ${OL}/><circle cx="16" cy="16" r="9" fill="#e8e4d8" ${OL}/><path d="M16 8 L19 16 L16 24 L13 16 Z" fill="#d83030"/><path d="M16 24 L19 16 L13 16 Z" fill="#5a5a5a"/><circle cx="16" cy="16" r="1.3" fill="#333"/>`,
  clock: `<circle cx="16" cy="16" r="12" fill="#e0b030" ${OL}/><circle cx="16" cy="16" r="9" fill="#2a3a6a" ${OL}/><path d="M7 16 A9 9 0 0 1 25 16 Z" fill="#7ab8f0"/><circle cx="16" cy="12" r="2.5" fill="#f8e060"/><path d="M16 16 L16 9 M16 16 L21 18" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>`,
  eye_of_ender: `<circle cx="16" cy="16" r="11" fill="#2a8a5a" ${OL}/><ellipse cx="16" cy="16" rx="8" ry="5" fill="#c8f0a0"/><ellipse cx="16" cy="16" rx="2.5" ry="4.5" fill="#0a2a1a"/><ellipse cx="11" cy="10" rx="2.5" ry="1.5" fill="#9ae8c0" opacity="0.6"/>`,
  bucket: bucket(),
  water_bucket: bucket('#3a6ae8'),
  lava_bucket: bucket('#f07a1a'),
  piston: cube('#c49a64', '#7d7d7d', '#666', '<rect x="12" y="7" width="8" height="4" fill="#d8b070"/><path d="M16 15 L16 26" stroke="#c8a040" stroke-width="2.5"/>'),
  stone_button: `<rect x="8" y="11" width="16" height="10" rx="1.5" fill="#8a8a8a" ${OL}/><rect x="10" y="12.5" width="12" height="3" fill="#aaa"/>`,
  arrow: `<path d="M6 26 L24 8" stroke="#8a6034" stroke-width="2.2"/><path d="M24 8 L27 5 L28 11 Z M24 8 L21 4 L27 5 Z" fill="#c0c0c8" ${OL}/><path d="M6 26 L3 25 L7 22 Z M6 26 L7 29 L10 25 Z" fill="#f0f0f0" ${OL}/>`,
  brick: `<path d="M4 20 L8 12 L28 12 L28 20 L24 26 L4 26 Z" fill="#b04a30" ${OL}/><path d="M4 20 L24 20 L28 12 M24 20 L24 26" stroke="#1a1410" stroke-width="1" fill="none"/><path d="M8 13.5 L26 13.5" stroke="#d87a5a" stroke-width="1.4"/>`,
  nether_star: `<path d="M16 2 L19 12 L30 12 L21 18 L25 29 L16 22 L7 29 L11 18 L2 12 L13 12 Z" fill="#f4f4ff" ${OL}/><path d="M16 8 L18 14 L16 18 L14 14 Z" fill="#c8d8ff"/>`,

  basic_factory_upgrade: installer('#3a8a3a'),
  advanced_factory_upgrade: installer('#c4302a'),
  elite_factory_upgrade: installer('#2ab8c4'),

  // ── Workstations ──────────────────────────────────────────────────────────
  anvil: `<path d="M3 7 L27 7 Q30 7 29 10 L22 12 L22 15 L19 17 L19 22 L25 24 L25 28 L7 28 L7 24 L13 22 L13 17 L10 15 L10 12 L5 11 Q2 10 3 7 Z" fill="#4a4a4e" ${OL}/><path d="M4 8 L27 8" stroke="#7a7a80" stroke-width="1.6"/><rect x="8" y="25" width="16" height="2" fill="#3a3a3e"/>`,
  grindstone: `<rect x="5" y="22" width="22" height="6" fill="#8a6034" ${OL}/><path d="M8 22 L8 14 M24 22 L24 14" stroke="#6b4a2a" stroke-width="3"/><circle cx="16" cy="13" r="9" fill="#9a9a9a" ${OL}/><circle cx="16" cy="13" r="5" fill="none" stroke="#7a7a7a" stroke-width="1"/><circle cx="16" cy="13" r="1.8" fill="#5a5a5a"/><path d="M10 7 L13 9" stroke="#c8c8c8" stroke-width="1.4"/>`,
  enchanting_table: `<path d="M3 16 L29 16 L29 28 L3 28 Z" fill="#2a1e3a" ${OL}/><path d="M3 16 L29 16 L29 19 L3 19 Z" fill="#a83a3a"/><path d="M5 22 L8 22 M12 24 L15 24 M19 22 L23 22" stroke="#6a4aa8" stroke-width="1.2"/><path d="M8 13 L16 10 L24 13 L16 15 Z" fill="#f0e8d0" ${OL}/><path d="M16 10 L16 15" stroke="#8a4a2a" stroke-width="1"/><circle cx="7" cy="7" r="0.9" fill="#c8a0ff"/><circle cx="24" cy="5" r="0.9" fill="#c8a0ff"/><circle cx="15" cy="4" r="0.7" fill="#c8a0ff"/>`,
  furnace: cube('#8a8a8a', '#7d7d7d', '#666', '<path d="M6 17 L13 20.5 L13 26 L6 22.5 Z" fill="#1a1410"/><path d="M7 21 Q9 18 11 22.5" fill="#f08a2a"/>'),
};

/** Custom art for an item, if it has some. */
export function itemArt(id: string): string | null {
  const b = parseBook(id);
  if (b) return enchantedBook(BOOK_COVER[b.ench] ?? '#5a2a8a', '#e0a0ff');
  const a = ART[id];
  return a === undefined ? null : typeof a === 'string' ? a : a();
}

/** Each enchantment's book gets its own cover so they're told apart at a glance. */
const BOOK_COVER: Record<string, string> = {
  efficiency: '#2a6a8a',
  unbreaking: '#4a4a6a',
  fortune: '#2a7a3a',
  sharpness: '#8a2a2a',
  looting: '#7a6a1a',
  fire_aspect: '#a84a10',
  protection: '#2a4a8a',
  lure: '#1a6a7a',
};
