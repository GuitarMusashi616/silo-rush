// Crafting and machine recipes.
// Grid shapes for ICBM and Mekanism were read from the mod jars in the Voltz
// Classic instance. ICBM's generic parts map as VoltzEngine defines them:
//   PRIMARY_METAL = steel ingot, SECONDARY_METAL = bronze ingot,
//   PRIMARY_PLATE = steel plate, CIRCUIT_T1/T2/T3 = basic/advanced/elite circuit,
//   WIRE = copper wire, MOTOR = motor, BATTERY = energy tablet.
// Values we could not read are marked source 'assumed'.
import type { CraftRecipe, InfuseType, ItemId, MachineRecipe, Source, Stack } from '../core/types';
import { EXPLOSIVES, MATERIALS } from './items';

const crafts: CraftRecipe[] = [];
const machines: MachineRecipe[] = [];

interface Opts {
  returns?: Stack[];
  tools?: ItemId[];
  note?: string;
  id?: string;
}

function shaped(
  out: ItemId,
  n: number,
  shape: string[],
  key: Record<string, ItemId>,
  source: Source,
  opts: Opts = {},
): void {
  crafts.push({ id: opts.id ?? `${out}${uniq(out)}`, out: { item: out, n }, shape, key, source, ...strip(opts) });
}

function shapeless(out: ItemId, n: number, items: ItemId[], source: Source, opts: Opts = {}): void {
  crafts.push({ id: opts.id ?? `${out}${uniq(out)}`, out: { item: out, n }, shapeless: items, source, ...strip(opts) });
}

function structure(out: ItemId, parts: Stack[], source: Source, opts: Opts = {}): void {
  crafts.push({ id: opts.id ?? `${out}${uniq(out)}`, out: { item: out, n: 1 }, structure: parts, source, ...strip(opts) });
}

function strip(opts: Opts): Omit<Opts, 'id'> {
  const { id: _id, ...rest } = opts;
  return rest;
}

const counts = new Map<string, number>();
function uniq(out: string): string {
  const c = counts.get(out) ?? 0;
  counts.set(out, c + 1);
  return c === 0 ? '' : `_${c + 1}`;
}

function proc(process: MachineRecipe['process'], inp: ItemId, out: ItemId, outN = 1, inN = 1, source: Source = 'mekanism'): void {
  machines.push({ id: `${process}:${inp}`, process, in: { item: inp, n: inN }, out: { item: out, n: outN }, source });
}

function infuse(type: InfuseType, inp: ItemId, out: ItemId): void {
  machines.push({
    id: `infusing:${inp}:${type}`,
    process: 'infusing',
    in: { item: inp, n: 1 },
    out: { item: out, n: 1 },
    infuse: { type, amount: 10 },
    source: 'mekanism',
  });
}

const BUCKET: Stack = { item: 'bucket', n: 1 };

// ── Vanilla basics ──────────────────────────────────────────────────────────
shapeless('planks', 4, ['log'], 'vanilla');
shaped('stick', 4, ['P', 'P'], { P: 'planks' }, 'vanilla');
shaped('crafting_table', 1, ['PP', 'PP'], { P: 'planks' }, 'vanilla');
shaped('furnace', 1, ['CCC', 'C C', 'CCC'], { C: 'cobblestone' }, 'vanilla');

// Tools and armor for every material (vanilla shapes; MekanismTools uses the same ones).
for (const m of MATERIALS) {
  const X = m.mat;
  const kinds = m.tools ?? ['pickaxe', 'axe', 'shovel', 'sword'];
  if (kinds.includes('pickaxe')) shaped(`${m.prefix}_pickaxe`, 1, ['XXX', ' T ', ' T '], { X, T: 'stick' }, m.source);
  if (kinds.includes('axe')) shaped(`${m.prefix}_axe`, 1, ['XX', 'XT', ' T'], { X, T: 'stick' }, m.source);
  if (kinds.includes('shovel')) shaped(`${m.prefix}_shovel`, 1, ['X', 'T', 'T'], { X, T: 'stick' }, m.source);
  if (kinds.includes('sword')) shaped(`${m.prefix}_sword`, 1, ['X', 'X', 'T'], { X, T: 'stick' }, m.source);
  if (m.paxel) {
    shaped(`${m.prefix}_paxel`, 1, ['AYZ', ' T ', ' T '], { A: `${m.prefix}_axe`, Y: `${m.prefix}_pickaxe`, Z: `${m.prefix}_shovel`, T: 'stick' }, m.source);
  }
  if (m.armor) {
    shaped(`${m.prefix}_helmet`, 1, ['XXX', 'X X'], { X }, m.source);
    shaped(`${m.prefix}_chestplate`, 1, ['X X', 'XXX', 'XXX'], { X }, m.source);
    shaped(`${m.prefix}_leggings`, 1, ['XXX', 'X X', 'X X'], { X }, m.source);
    shaped(`${m.prefix}_boots`, 1, ['X X', 'X X'], { X }, m.source);
  }
}
// Mekanism's powered gear.
shaped('atomic_disassembler', 1, ['AEA', 'ACA', ' O '], { A: 'enriched_alloy', E: 'energy_tablet', C: 'advanced_circuit', O: 'refined_obsidian_ingot' }, 'assumed', {
  note: 'Layout from Mekanism; the middle part is a guess.',
});
shaped('free_runners', 1, ['C C', 'AEA', 'A A'], { C: 'basic_circuit', A: 'enriched_alloy', E: 'energy_tablet' }, 'mekanism');
shaped('electric_bow', 1, [' AB', 'E B', ' AB'], { A: 'enriched_alloy', B: 'string', E: 'energy_tablet' }, 'mekanism');
// Mekanism makes these two in an Osmium Compressor fed with osmium; here the osmium goes in directly.
shapeless('glowstone_ingot', 1, ['glowstone_dust', 'osmium_ingot'], 'assumed', { note: 'Mekanism uses an Osmium Compressor.' });
shapeless('refined_obsidian_ingot', 1, ['refined_obsidian_dust', 'osmium_ingot'], 'assumed', { note: 'Mekanism uses an Osmium Compressor.' });
// Food, books and enchanting.
shaped('bread', 1, ['WWW'], { W: 'wheat' }, 'vanilla');
shapeless('book', 1, ['paper', 'paper', 'paper', 'leather'], 'vanilla');
shaped('bookshelf', 1, ['PPP', 'BBB', 'PPP'], { P: 'planks', B: 'book' }, 'vanilla');
shaped('enchanting_table', 1, [' B ', 'DOD', 'OOO'], { B: 'book', D: 'diamond', O: 'obsidian' }, 'vanilla');
shaped('grindstone', 1, ['SCS', 'P P'], { S: 'stick', C: 'stone', P: 'planks' }, 'vanilla', { note: 'Vanilla uses a stone slab; plain stone here.' });
shaped('compass', 1, [' I ', 'IRI', ' I '], { I: 'iron_ingot', R: 'redstone' }, 'vanilla');
shaped('map', 1, ['PPP', 'PCP', 'PPP'], { P: 'paper', C: 'compass' }, 'vanilla');
shaped('hopper', 1, ['I I', 'IPI', ' I '], { I: 'iron_ingot', P: 'planks' }, 'vanilla');
shaped('crate', 1, ['PSP', 'S S', 'PSP'], { P: 'planks', S: 'stick' }, 'vanilla');
shaped('fishing_rod', 1, ['  S', ' ST', 'S T'], { S: 'stick', T: 'string' }, 'vanilla');
shaped('bucket', 1, ['I I', ' I '], { I: 'iron_ingot' }, 'vanilla');
shapeless('water_bucket', 1, ['bucket'], 'game', { note: 'Fill a bucket from a water source.' });
shapeless('flint_and_steel', 1, ['iron_ingot', 'flint'], 'vanilla');
shaped('glass_pane', 16, ['GGG', 'GGG'], { G: 'glass' }, 'vanilla');
shaped('paper', 3, ['SSS'], { S: 'sugar_cane' }, 'vanilla');
shaped('piston', 1, ['PPP', 'CIC', 'CRC'], { P: 'planks', C: 'cobblestone', I: 'iron_ingot', R: 'redstone' }, 'vanilla');
shapeless('stone_button', 1, ['stone'], 'vanilla');
shaped('note_block', 1, ['PPP', 'PRP', 'PPP'], { P: 'planks', R: 'redstone' }, 'vanilla');
shaped('iron_block', 1, ['III', 'III', 'III'], { I: 'iron_ingot' }, 'vanilla');
shaped('gold_block', 1, ['III', 'III', 'III'], { I: 'gold_ingot' }, 'vanilla');
shaped('diamond_block', 1, ['III', 'III', 'III'], { I: 'diamond' }, 'vanilla');
shaped('redstone_block', 1, ['III', 'III', 'III'], { I: 'redstone' }, 'vanilla');
shaped('anvil', 1, ['BBB', ' I ', 'III'], { B: 'iron_block', I: 'iron_ingot' }, 'vanilla');
shaped('clock', 1, [' G ', 'GRG', ' G '], { G: 'gold_ingot', R: 'redstone' }, 'vanilla');
shaped('arrow', 4, ['F', 'S', 'E'], { F: 'flint', S: 'stick', E: 'feather' }, 'vanilla');
shaped('snow_block', 1, ['SS', 'SS'], { S: 'snowball' }, 'vanilla');
shaped('tnt', 1, ['GSG', 'SGS', 'GSG'], { G: 'gunpowder', S: 'sand' }, 'vanilla');
shaped('tnt', 1, ['@@@', '@R@', '@@@'], { '@': 'gunpowder', R: 'redstone' }, 'icbm');
shapeless('blaze_powder', 2, ['blaze_rod'], 'vanilla');
shapeless('eye_of_ender', 1, ['ender_pearl', 'blaze_powder'], 'vanilla');
shapeless('obsidian', 1, ['lava_bucket', 'water_bucket'], 'game', {
  returns: [BUCKET, { item: 'water_bucket', n: 1 }],
  note: 'Pour water over a lava source. The water bucket refills itself.',
});
shaped('wither_altar', 1, ['KKK', 'SSS', ' S '], { K: 'wither_skull', S: 'soul_sand' }, 'vanilla');
structure('nether_portal', [{ item: 'obsidian', n: 10 }], 'game', {
  tools: ['flint_and_steel'],
  note: 'Build an obsidian frame and light it with flint and steel.',
});

// ── ICBM basics ─────────────────────────────────────────────────────────────
shapeless('gunpowder', 2, ['sulfur', 'saltpeter', 'coal'], 'icbm');
shapeless('gunpowder', 2, ['sulfur', 'saltpeter', 'charcoal'], 'icbm');
shapeless('poison_powder', 3, ['spider_eye', 'rotten_flesh'], 'icbm');
shaped('reinforced_glass', 8, ['IGI', 'GIG', 'IGI'], { G: 'glass', I: 'iron_ingot' }, 'icbm');

// ── VoltzEngine parts (exact recipes use hammer/chisel tool crafting) ───────
shaped('hammer', 1, ['III', ' I ', ' S '], { I: 'steel_ingot', S: 'stick' }, 'voltz');
shapeless('steel_plate', 1, ['steel_ingot', 'steel_ingot'], 'assumed', {
  tools: ['hammer'],
  note: 'VoltzEngine flattens ingots with a hammer; the ingot count is a guess.',
});
shapeless('copper_wire', 6, ['copper_ingot'], 'assumed', { tools: ['hammer'] });
shapeless('iron_rod', 1, ['iron_ingot'], 'assumed', { tools: ['hammer'] });
shaped('copper_coil', 1, ['WPW', 'WSW', 'WPW'], { W: 'copper_wire', P: 'paper', S: 'stick' }, 'voltz');
shaped('motor', 1, ['WCI', 'CRC', 'WCI'], { W: 'copper_wire', C: 'copper_coil', I: 'iron_ingot', R: 'iron_rod' }, 'voltz');

// ── Mekanism components ─────────────────────────────────────────────────────
shaped('metallurgic_infuser', 1, ['IFI', 'ROR', 'IFI'], { I: 'iron_ingot', F: 'furnace', R: 'redstone', O: 'osmium_ingot' }, 'mekanism');
shaped('steel_casing', 1, ['SGS', 'GOG', 'SGS'], { S: 'steel_ingot', G: 'glass', O: 'osmium_ingot' }, 'mekanism');
shaped('advanced_circuit', 1, ['ECE'], { E: 'enriched_alloy', C: 'basic_circuit' }, 'mekanism');
shaped('elite_circuit', 1, ['RCR'], { R: 'reinforced_alloy', C: 'advanced_circuit' }, 'mekanism');
shaped('ultimate_circuit', 1, ['ACA'], { A: 'atomic_alloy', C: 'elite_circuit' }, 'mekanism');
shaped('energy_tablet', 1, ['RCR', 'ECE', 'RCR'], { R: 'redstone', C: 'gold_ingot', E: 'enriched_alloy' }, 'mekanism');
shaped('speed_upgrade', 1, [' G ', 'ADA', ' G '], { G: 'glass', A: 'enriched_alloy', D: 'osmium_dust' }, 'mekanism');
shaped('energy_upgrade', 1, [' G ', 'ADA', ' G '], { G: 'glass', A: 'enriched_alloy', D: 'gold_dust' }, 'mekanism');
shaped('solar_panel', 1, ['GGG', 'RAR', 'PPP'], { G: 'glass_pane', R: 'redstone', A: 'enriched_alloy', P: 'osmium_ingot' }, 'mekanism');

// ── Mekanism machines ───────────────────────────────────────────────────────
shaped('enrichment_chamber', 1, ['RCR', 'iIi', 'RCR'], { R: 'redstone', C: 'basic_circuit', i: 'iron_ingot', I: 'steel_casing' }, 'mekanism');
shaped('crusher', 1, ['RCR', 'LIL', 'RCR'], { R: 'redstone', C: 'basic_circuit', L: 'lava_bucket', I: 'steel_casing' }, 'mekanism', {
  returns: [{ item: 'bucket', n: 2 }],
});
shaped('energized_smelter', 1, ['RCR', 'GIG', 'RCR'], { R: 'redstone', C: 'basic_circuit', G: 'glass', I: 'steel_casing' }, 'mekanism');

const factoryBase: Record<string, ItemId> = {
  smelting: 'energized_smelter',
  enriching: 'enrichment_chamber',
  crushing: 'crusher',
};
for (const [p, base] of Object.entries(factoryBase)) {
  shaped(`basic_${p}_factory`, 1, ['RCR', 'iOi', 'RCR'], { R: 'redstone', C: 'basic_circuit', i: 'iron_ingot', O: base }, 'mekanism');
  shaped(`advanced_${p}_factory`, 1, ['ECE', 'oOo', 'ECE'], { E: 'enriched_alloy', C: 'advanced_circuit', o: 'osmium_ingot', O: `basic_${p}_factory` }, 'mekanism');
  shaped(`elite_${p}_factory`, 1, ['RCR', 'gOg', 'RCR'], { R: 'reinforced_alloy', C: 'elite_circuit', g: 'gold_ingot', O: `advanced_${p}_factory` }, 'mekanism');
}

shaped('heat_generator', 1, ['III', 'WOW', 'CFC'], { I: 'iron_ingot', W: 'planks', O: 'osmium_ingot', C: 'copper_ingot', F: 'furnace' }, 'mekanism');
shaped('solar_generator', 1, ['SSS', 'AIA', 'PEP'], { S: 'solar_panel', A: 'enriched_alloy', I: 'iron_ingot', P: 'osmium_dust', E: 'energy_tablet' }, 'mekanism');
shaped('advanced_solar_generator', 1, ['SES', 'SES', 'III'], { S: 'solar_generator', E: 'enriched_alloy', I: 'iron_ingot' }, 'mekanism');
shaped('bio_generator', 1, ['RER', 'BCB', 'NEN'], { R: 'redstone', E: 'enriched_alloy', B: 'bio_fuel', C: 'basic_circuit', N: 'iron_ingot' }, 'mekanism');
shaped('wind_generator', 1, [' O ', 'OAO', 'ECE'], { O: 'osmium_ingot', A: 'enriched_alloy', E: 'energy_tablet', C: 'basic_circuit' }, 'mekanism');
shaped('basic_energy_cube', 1, ['RTR', 'iIi', 'RTR'], { R: 'redstone', T: 'energy_tablet', i: 'iron_ingot', I: 'steel_casing' }, 'mekanism');
shaped('advanced_energy_cube', 1, ['ETE', 'oBo', 'ETE'], { E: 'enriched_alloy', T: 'energy_tablet', o: 'osmium_ingot', B: 'basic_energy_cube' }, 'mekanism');
shaped('elite_energy_cube', 1, ['RTR', 'gAg', 'RTR'], { R: 'reinforced_alloy', T: 'energy_tablet', g: 'gold_ingot', A: 'advanced_energy_cube' }, 'mekanism');
shaped('ultimate_energy_cube', 1, ['ATA', 'dEd', 'ATA'], { A: 'atomic_alloy', T: 'energy_tablet', d: 'diamond', E: 'elite_energy_cube' }, 'mekanism');

// ── MFFS forcefield (shapes from the MFFS 4.0.0 jar; BATTERY = Energy Tablet) ──
shaped('focus_matrix', 1, ['RMR', 'MDM', 'RMR'], { R: 'redstone', M: 'steel_ingot', D: 'diamond' }, 'assumed', {
  note: 'Focus Matrix recipe is not in the decodable jar code; this is the classic MFFS one.',
});
shaped('coercion_deriver', 1, ['S S', 'SFS', 'SBS'], { S: 'steel_ingot', F: 'focus_matrix', B: 'energy_tablet' }, 'mffs');
shaped('fortron_capacitor', 1, ['SFS', 'FBF', 'SFS'], { S: 'steel_ingot', F: 'focus_matrix', B: 'energy_tablet' }, 'mffs');
shaped('forcefield_projector', 1, [' D ', 'SSS', 'FBF'], { D: 'diamond', S: 'steel_ingot', F: 'focus_matrix', B: 'energy_tablet' }, 'mffs');

// ── ICBM launchers, defenses ────────────────────────────────────────────────
shaped('launcher_platform_t1', 1, ['! !', '!C!', '!!!'], { '!': 'bronze_ingot', C: 'basic_circuit' }, 'icbm');
shaped('launcher_platform_t2', 1, ['! !', '!C!', '!@!'], { '!': 'steel_ingot', C: 'advanced_circuit', '@': 'launcher_platform_t1' }, 'icbm');
shaped('launcher_platform_t3', 1, ['! !', '!C!', '!@!'], { '!': 'steel_plate', C: 'elite_circuit', '@': 'launcher_platform_t2' }, 'icbm');
shaped('launcher_frame_t1', 1, ['! !', '!!!', '! !'], { '!': 'bronze_ingot' }, 'icbm');
shaped('launcher_frame_t2', 1, ['! !', '!@!', '! !'], { '!': 'steel_ingot', '@': 'launcher_frame_t1' }, 'icbm');
shaped('launcher_frame_t3', 1, ['! !', '!@!', '! !'], { '!': 'steel_plate', '@': 'launcher_frame_t2' }, 'icbm');
shaped('launcher_panel_t1', 1, ['!!!', '!#!', '!?!'], { '!': 'glass', '#': 'basic_circuit', '?': 'copper_wire' }, 'icbm');
shaped('launcher_panel_t2', 1, ['!$!', '!#!', '!?!'], { '!': 'steel_ingot', '#': 'advanced_circuit', '?': 'copper_wire', $: 'launcher_panel_t1' }, 'icbm');
shaped('launcher_panel_t3', 1, ['!$!', '!#!', '!?!'], { '!': 'gold_ingot', '#': 'elite_circuit', '?': 'copper_wire', $: 'launcher_panel_t2' }, 'icbm');
shaped('radar_gun', 1, ['@#!', ' $!', '  !'], { '@': 'glass', '!': 'steel_ingot', '#': 'basic_circuit', $: 'stone_button' }, 'icbm');
shaped('radar_station', 1, ['?@?', ' ! ', '!#!'], { '?': 'gold_ingot', '@': 'radar_gun', '!': 'steel_plate', '#': 'basic_circuit' }, 'icbm');
shaped('emp_tower', 1, ['?W?', '@!@', '?#?'], { '?': 'steel_plate', W: 'copper_wire', '@': 'energy_tablet', '!': 'elite_circuit', '#': 'motor' }, 'icbm');
shaped('emp_tower', 1, ['?W?', '@!@', '?#?'], { '?': 'steel_plate', W: 'copper_wire', '@': 'emp_explosive', '!': 'elite_circuit', '#': 'motor' }, 'icbm');

// ── ICBM explosives (tier 1 → 4) ────────────────────────────────────────────
// Shapes are ICBM's, but several recipes make more than one: at one each, the
// nested ones cost far more than their damage is worth (a nuke took 27 condensed).
const X = (id: string): ItemId => `${id}_explosive`;
shaped(X('condensed'), 1, ['@?@', '?@?', '@?@'], { '@': 'tnt', '?': 'redstone' }, 'icbm');
shaped(X('repulsive'), 1, ['Y', 'Y', 'Y'], { Y: X('condensed') }, 'icbm');
shaped(X('attractive'), 1, ['YY'], { Y: X('condensed') }, 'icbm');
shaped(X('shrapnel'), 2, ['???', '?@?', '???'], { '@': X('repulsive'), '?': 'arrow' }, 'icbm');
shaped(X('anvil'), 8, ['SSS', 'SAS', 'SSS'], { A: 'anvil', S: X('shrapnel') }, 'icbm');
shaped(X('incendiary'), 2, ['@@@', '@?@', '@!@'], { '@': 'sulfur', '?': X('repulsive'), '!': 'lava_bucket' }, 'icbm', { returns: [BUCKET] });
shaped(X('debilitation'), 2, ['SSS', 'WRW', 'SSS'], { S: 'sulfur', W: 'water_bucket', R: X('repulsive') }, 'icbm', {
  returns: [{ item: 'bucket', n: 2 }],
});
shaped(X('chemical'), 2, ['@@@', '@?@', '@@@'], { '@': 'poison_powder', '?': X('debilitation') }, 'icbm');
shaped(X('contagious'), 4, [' @ ', '@?@', ' @ '], { '?': 'rotten_flesh', '@': X('chemical') }, 'icbm');
shaped(X('fragmentation'), 3, [' @ ', '@?@', ' @ '], { '?': X('incendiary'), '@': X('shrapnel') }, 'icbm');
shaped(X('sonic'), 1, ['@?@', '?R?', '@?@'], { R: X('repulsive'), '?': 'note_block', '@': 'bronze_ingot' }, 'icbm');
shaped(X('hypersonic'), 2, [' S ', 'S S', ' S '], { S: X('sonic') }, 'icbm');
shaped(X('breaching'), 1, ['GCG', 'GCG', 'GCG'], { C: X('condensed'), G: 'gunpowder' }, 'icbm');
shaped(X('rejuvenation'), 1, ['ICI', 'CDC', 'ICI'], { D: 'diamond_block', C: 'clock', I: 'iron_block' }, 'icbm');
shaped(X('thermobaric'), 3, ['CIC', 'IRI', 'CIC'], { R: X('repulsive'), C: X('chemical'), I: X('incendiary') }, 'icbm');
shaped(X('s_mine'), 2, ['S', 'L', 'R'], { S: X('fragmentation'), L: X('attractive'), R: X('repulsive') }, 'icbm');
shaped(X('nuclear'), 1, ['UUU', 'UEU', 'UUU'], { E: X('thermobaric'), U: 'uranium_ingot' }, 'icbm');
shaped(X('nuclear'), 1, ['EEE', 'EEE', 'EEE'], { E: X('thermobaric') }, 'icbm');
shaped(X('emp'), 1, ['RBR', 'BTB', 'RBR'], { T: X('repulsive'), R: 'redstone_block', B: 'energy_tablet' }, 'icbm');
shaped(X('emp'), 1, ['RBR', 'BTB', 'RBR'], { T: X('repulsive'), R: 'redstone_block', B: 'emerald' }, 'icbm');
shaped(X('exothermic'), 4, ['!!!', '!@!', '!!!'], { '@': 'glass', '!': X('incendiary') }, 'icbm');
shaped(X('endothermic'), 1, ['?!?', '!@!', '?!?'], { '@': X('attractive'), '?': 'ice', '!': 'snow_block' }, 'icbm');
shaped(X('anti_gravitational'), 1, ['EEE', 'ETE', 'EEE'], { T: X('repulsive'), E: 'eye_of_ender' }, 'icbm');
shaped(X('ender'), 1, ['SPS', 'PTP', 'SPS'], { P: 'eye_of_ender', S: 'end_stone', T: X('attractive') }, 'icbm');
shaped(X('antimatter'), 1, ['AAA', 'AEA', 'AAA'], { E: X('nuclear'), A: 'nether_star' }, 'icbm', {
  note: 'Atomic Science antimatter also works; nether stars are the fallback.',
});
shaped(X('red_matter'), 1, ['AAA', 'AEA', 'AAA'], { E: X('antimatter'), A: 'nether_star' }, 'icbm', {
  note: 'Atomic Science strange matter also works; nether stars are the fallback.',
});

// ── ICBM missiles ───────────────────────────────────────────────────────────
shaped('missile_module', 1, [' @ ', '@#@', '@?@'], { '@': 'steel_ingot', '#': 'basic_circuit', '?': 'flint_and_steel' }, 'icbm');
for (const [id] of EXPLOSIVES) {
  shapeless(`${id}_missile`, 1, ['missile_module', X(id)], 'icbm');
}
shaped('homing_missile', 1, [' B ', ' C ', 'BMB'], { M: 'missile_module', C: 'basic_circuit', B: 'bronze_ingot' }, 'icbm');
shapeless('decoy_missile', 1, ['missile_module', 'paper'], 'game', { note: 'Not in ICBM: a shell with nothing in it.' });
shaped('anti_ballistic_missile', 1, ['!', '?', '@'], { '!': 'basic_circuit', '?': X('condensed'), '@': 'missile_module' }, 'icbm');
shaped('cluster_missile', 1, [' ! ', ' ? ', '!@!'], { '@': 'missile_module', '?': X('fragmentation'), '!': 'condensed_missile' }, 'icbm');
shaped('nuclear_cluster_missile', 1, [' N ', 'NCN'], { C: 'cluster_missile', N: X('nuclear') }, 'icbm');

// ── Machine processing ──────────────────────────────────────────────────────
// Smelting (furnace, energized smelter, smelting factories)
for (const [inp, out] of [
  ['iron_ore', 'iron_ingot'],
  ['gold_ore', 'gold_ingot'],
  ['copper_ore', 'copper_ingot'],
  ['tin_ore', 'tin_ingot'],
  ['osmium_ore', 'osmium_ingot'],
  ['uranium_ore', 'uranium_ingot'],
  ['iron_dust', 'iron_ingot'],
  ['gold_dust', 'gold_ingot'],
  ['copper_dust', 'copper_ingot'],
  ['tin_dust', 'tin_ingot'],
  ['osmium_dust', 'osmium_ingot'],
  ['steel_dust', 'steel_ingot'],
  ['sand', 'glass'],
  ['cobblestone', 'stone'],
  ['log', 'charcoal'],
  ['raw_beef', 'steak'],
  ['raw_chicken', 'cooked_chicken'],
  ['raw_porkchop', 'cooked_porkchop'],
  ['clay_ball', 'brick'],
  ['fish', 'cooked_fish'],
  ['netherrack', 'stone'],
] as const) {
  proc('smelting', inp, out, 1, 1, 'vanilla');
}

// Enrichment chamber: ore doubling and compression
for (const ore of ['iron', 'gold', 'copper', 'tin', 'osmium'] as const) {
  proc('enriching', `${ore}_ore`, `${ore}_dust`, 2);
}
proc('enriching', 'coal', 'compressed_carbon');
proc('enriching', 'charcoal', 'compressed_carbon');
proc('enriching', 'redstone', 'compressed_redstone');
proc('enriching', 'diamond', 'compressed_diamond');
machines.push({ id: 'enriching:obsidian', process: 'enriching', in: { item: 'obsidian', n: 1 }, out: { item: 'obsidian_dust', n: 4 }, source: 'assumed' });
proc('enriching', 'gravel', 'flint');

// Crusher: ingots back to dust, rock down a step, crops to bio fuel
for (const m of ['iron', 'gold', 'copper', 'tin', 'osmium', 'steel'] as const) {
  proc('crushing', `${m}_ingot`, `${m}_dust`);
}
proc('crushing', 'diamond', 'diamond_dust');
proc('crushing', 'cobblestone', 'gravel');
proc('crushing', 'gravel', 'sand');
for (const crop of ['seeds', 'sapling', 'wheat', 'sugar_cane', 'apple'] as const) {
  machines.push({ id: `crushing:${crop}`, process: 'crushing', in: { item: crop, n: 1 }, out: { item: 'bio_fuel', n: 2 }, source: 'assumed' });
}

// Metallurgic infuser (each operation uses 10 infuse units)
infuse('carbon', 'iron_ingot', 'enriched_iron');
infuse('carbon', 'enriched_iron', 'steel_dust');
infuse('redstone', 'iron_ingot', 'enriched_alloy');
infuse('redstone', 'osmium_ingot', 'basic_circuit');
infuse('diamond', 'enriched_alloy', 'reinforced_alloy');
infuse('obsidian', 'reinforced_alloy', 'atomic_alloy');
infuse('tin', 'copper_ingot', 'bronze_ingot');
infuse('diamond', 'obsidian_dust', 'refined_obsidian_dust');

export const CRAFT_RECIPES: readonly CraftRecipe[] = crafts;
export const MACHINE_RECIPES: readonly MachineRecipe[] = machines;
