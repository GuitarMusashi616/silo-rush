// What the recipe book's ⓘ panel says about an item: stats worked out from the
// game data, plus a short plain-language note for mod items that need one.
import { abmOdds, COMBAT, WARHEAD_BY_MISSILE, ABM } from '../data/combat';
import { getItem } from '../data/items';
import { MACHINES } from '../data/machines';
import { SURVIVAL } from '../data/survival';
import type { ItemDef } from '../core/types';
import { maxUses } from '../core/survival';
import { MACHINE_UPGRADES, upgradedFrom } from '../core/upgrades';
import { TIER_NAMES } from './common';
import { fmt } from './format';

export interface InfoRow {
  label: string;
  value: string;
  tone?: 'good' | 'bad' | 'warn';
}

export interface ItemInfo {
  about: string | null;
  rows: InfoRow[];
}

const EFFECT_NAMES: Record<string, string> = {
  fire: 'Fire: burns fuel and wood in storage',
  sick: 'Sickness: the enemy clicks at half power',
  emp: 'EMP: drains all power, electronics and forcefield offline',
  freeze: 'Freeze: every machine stops',
  steal: 'Attraction: pulls part of a stack to you',
  disarm: 'Repulsion: damages equipped tools',
  heal: 'Repairs your own base',
};

/** Hand-written notes for items whose job isn't obvious from the name (mostly Mekanism, ICBM and MFFS). */
const ABOUT: Record<string, string> = {
  metallurgic_infuser:
    'Mekanism’s first machine. Load an infuse material (carbon from coal, redstone, diamond, tin, obsidian) and an input; it fuses them into alloys, circuits, steel and bronze.',
  enrichment_chamber: 'Doubles ores into dust (2 dust per ore, so 2 ingots), compresses carbon, redstone and diamond, and turns gravel into flint.',
  crusher: 'Grinds ingots back into dust and breaks rock down a step. Also turns crops into bio fuel.',
  energized_smelter: 'An electric furnace: smelts anything a furnace can, on grid power instead of coal, and takes speed upgrades. Press the ⇧ on a furnace to turn it into one.',
  hopper: 'Holds one stack and pushes it, an item at a time, into the machine on the side you pick.',
  crate: 'Holds 32 stacks of one item. A machine whose input faces the crate pulls from it.',
  heat_generator: 'Burns fuel (coal, logs, planks, lava) for power. Mekanism’s starter generator.',
  solar_generator: 'Free power by day, nothing at night.',
  advanced_solar_generator: 'Much more solar power. Still nothing at night: pair it with an energy cube.',
  bio_generator: 'Burns bio fuel from the crusher.',
  wind_generator: 'Steady power that rises and falls with the wind, day and night.',
  basic_energy_cube: 'Stores power so machines keep running when generators dip. Cubes also let powered tools recharge.',
  advanced_energy_cube: 'A bigger battery for the grid.',
  elite_energy_cube: 'A much bigger battery for the grid.',
  ultimate_energy_cube: 'The biggest battery Mekanism makes.',
  steel_casing: 'The frame every Mekanism machine is built on.',
  basic_circuit: 'Osmium infused with redstone: the brain of basic machines.',
  advanced_circuit: 'For advanced factories and Mekanism tools.',
  elite_circuit: 'For elite factories.',
  ultimate_circuit: 'For the best Mekanism gear.',
  enriched_alloy: 'Iron infused with redstone. Used in nearly every Mekanism machine.',
  reinforced_alloy: 'Enriched alloy infused with diamond.',
  atomic_alloy: 'Reinforced alloy infused with obsidian: top-tier crafting material.',
  energy_tablet: 'A portable battery used to build powered gear and energy cubes.',
  speed_upgrade: 'Each one makes a machine a third faster, up to 10× with 8, but power use climbs faster still: ×1.8 each, 100× with 8. Pair them with Energy Upgrades: 8 of both is 10× the speed at 10× the power. Right-click it on the machine to take it out.',
  energy_upgrade: 'Each one cuts a machine’s power use by a quarter, up to 10× less with 8. Right-click it on the machine to take it out.',
  basic_factory_upgrade: 'Mekanism’s Basic Tier Installer. Drag it onto an Energized Smelter, Enrichment Chamber, Crusher or Metallurgic Infuser (or press the ⇧ there) to turn it into a Basic Factory: 3 at once.',
  advanced_factory_upgrade: 'Turns a Basic Factory into an Advanced one: 5 at once.',
  elite_factory_upgrade: 'Turns an Advanced Factory into an Elite one: 7 at once.',
  refined_obsidian_ingot: 'Mekanism’s strongest material: obsidian dust infused with diamond, pressed with osmium. Makes the best tools and armor.',
  glowstone_ingot: 'Glowstone pressed with osmium: fast, light tools that enchant well.',
  atomic_disassembler: 'Mekanism’s power tool: a pickaxe, axe and shovel in one, fast at everything. It runs on power and recharges from your energy cubes instead of breaking.',
  free_runners: 'Powered boots. They give armor while charged and recharge from your energy cubes.',
  electric_bow: 'A powered bow: you hunt from range, so mobs land half as many hits. Recharges from your energy cubes.',
  launcher_t1: 'Fires missiles. Place it in the War Room; a base holds four.',
  launcher_t2_upgrade: 'Turns a Tier 1 launcher into Tier 2. Drag it onto the launcher in the War Room, or press the ⇧ there.',
  launcher_t3_upgrade: 'Turns a Tier 2 launcher into Tier 3. Drag it onto the launcher in the War Room, or press the ⇧ there.',
  radar_station: 'Spots incoming missiles, though not what kind they are. Anti-ballistic missiles need it, and it tells you when to trigger the EMP Tower.',
  emp_tower: `Charges for a minute; then you trigger its pulse from the War Room. For ${COMBAT.empPulseTicks / 20} s it destroys every missile within ${COMBAT.empRadius} blocks. Towers share one charge, so extra ones are only spares.`,
  forcefield_projector: 'MFFS: projects a forcefield over your base. Each hit burns your stored power before it hurts the base, and it takes a lot: expect to be left without power. Breaching missiles go straight through.',
  focus_matrix: 'MFFS part that shapes the forcefield.',
  anti_ballistic_missile: 'Shoots down an incoming missile. Needs a radar to see it coming.',
  compass: 'Keep one in storage: new biomes turn up twice as often while you gather.',
  map: 'Keep one in storage: new biomes turn up four times as often while you gather.',
  emerald: 'Village money: trade it with villagers.',
  enchanting_table: 'Spend experience levels to enchant your equipped gear. Put up to 15 bookshelves around it for level-30 enchantments.',
  bookshelf: 'Add up to 15 to an Enchanting Table to raise the levels it offers.',
  wither_altar: 'Soul sand and wither skulls: summons the Wither in the Nether. It drops a Nether Star.',
  nether_portal: 'Opens the Nether tab: quartz, glowstone, soul sand, blazes and wither skeletons.',
  hammer: 'Voltz crafting tool: flattens ingots into plates and rods. It wears out as you use it.',
  flint_and_steel: 'Lights the Nether Portal. A crafting tool: it wears out as you use it.',
};

/** The launcher tier that can fire a missile of this tier (a launcher takes up to one tier above its own). */
export function launcherTierFor(missileTier: number): number {
  return Math.max(1, missileTier - 1);
}

export function itemInfo(id: string): ItemInfo {
  const def = getItem(id);
  const rows: InfoRow[] = [];
  const about = ABOUT[id] ?? def.description ?? null;

  const warhead = WARHEAD_BY_MISSILE.get(id);
  if (warhead) {
    const lt = launcherTierFor(warhead.tier);
    rows.push({ label: 'Damage', value: warhead.damage ? `${warhead.damage} HP (bases have ${COMBAT.baseHp})` : 'none', tone: warhead.damage >= 300 ? 'bad' : undefined });
    rows.push({ label: 'Missile tier', value: `T${warhead.tier}` });
    rows.push({ label: 'Needs launcher', value: `Tier ${lt} or better · range ${fmt(COMBAT.launcherRange[lt] ?? 0)} blocks` });
    rows.push({ label: 'Speed', value: `${warhead.speed} blocks/s${warhead.speed >= 100 ? ' (hypersonic)' : ''}` });
    if (warhead.wreck) rows.push({ label: 'Wrecks', value: `up to ${warhead.wreck[0]} machine${warhead.wreck[0] > 1 ? 's' : ''}, ${warhead.wreck[1] / 10}% each` });
    if (warhead.effect) {
      let v = EFFECT_NAMES[warhead.effect] ?? warhead.effect;
      if (warhead.effect === 'sick' && warhead.power) v += ` for ${Math.round(warhead.power / 20)} s`;
      if (warhead.effect === 'fire' && warhead.power) v += ` (${warhead.power / 10}%)`;
      if (warhead.effect === 'heal' && warhead.power) v = `Repairs ${warhead.power} HP of your own base`;
      if (warhead.effect === 'steal' && warhead.power) v += ` (${warhead.power / 10}%)`;
      if (warhead.effect === 'disarm' && warhead.power) v += ` (−${warhead.power / 10}% durability)`;
      if (warhead.effect === 'emp') v += ` for ${COMBAT.empOfflineTicks / 20} s`;
      if (warhead.effect === 'freeze') v += ` for ${COMBAT.freezeTicks / 20} s`;
      rows.push({ label: 'Effect', value: v, tone: 'warn' });
    }
    if (warhead.breaching) rows.push({ label: 'Forcefield', value: 'Goes straight through shields', tone: 'bad' });
    if (!warhead.self) rows.push({ label: 'ABMs hit it', value: `${abmOdds(id) / 10}% of the time` });
    if (warhead.self) rows.push({ label: 'Target', value: 'Your own base' });
    return { about: about ? `${about} ${about === warhead.blurb ? '' : warhead.blurb}`.trim() : warhead.blurb, rows };
  }
  if (id === ABM) {
    rows.push({ label: 'Hit chance', value: `${COMBAT.abmHitChance.slice(1).map((c, i) => `T${i + 1} ${c / 10}%`).join(' · ')}` });
    rows.push({ label: 'Launch', value: `${fmt(COMBAT.launchCost[1]!)} J from a Tier 1 launcher, then ${COMBAT.reloadTicks / 20} s to reload` });
    rows.push({ label: 'Needs', value: 'A Radar Station to see missiles, and a launcher to fire from' });
  }

  if (def.tool) toolRows(def, rows);
  if (def.armor) {
    rows.push({ label: 'Armor', value: `${def.armor.points} points (−${def.armor.points * 4}% damage) · ${def.armor.slot}` });
    if (!def.powered) rows.push({ label: 'Durability', value: `${def.armor.durability} hits` });
  }
  if (def.powered) {
    rows.push({ label: 'Power', value: `${fmt(def.powered.capacity)} J · ${fmt(def.powered.perUse)} J per use (${maxUses(def)} uses a charge)` });
    rows.push({ label: 'Recharges', value: `from your base’s energy cubes, ${fmt(SURVIVAL.rechargePerTick * 20)} J/s` });
  }
  if (def.enchantability) rows.push({ label: 'Enchantability', value: `${def.enchantability}${def.enchantability >= 20 ? ' (great)' : def.enchantability <= 8 ? ' (poor)' : ''}` });
  if (def.food) {
    rows.push({ label: 'Food', value: `+${def.food.hunger} (${def.food.hunger / 2} 🍗) · saturation +${def.food.saturation / 10}` });
  }
  if (def.burnTicks) rows.push({ label: 'Fuel', value: `burns ${def.burnTicks / 20} s · smelts ${def.burnTicks / 200} items` });
  if (def.infuse) rows.push({ label: 'Infuse', value: `${def.infuse.amount} ${def.infuse.type} in a Metallurgic Infuser` });
  if (def.category === 'explosive' && def.tier) rows.push({ label: 'Explosive tier', value: `T${def.tier}: makes the ${def.name.replace(/ Explosive$/, '')} missile` });

  const m = MACHINES.get(id);
  if (m) {
    if (m.kind === 'processor') {
      if (m.ticksPerOp) rows.push({ label: 'Speed', value: `${m.ticksPerOp / 20} s per item${m.slots > 1 ? ` · ${m.slots} at once` : ''}` });
      rows.push({ label: 'Power', value: m.usage ? `${fmt(m.usage)} J/t while working` : m.burnsFuel ? 'burns fuel' : 'none' });
    }
    if (m.kind === 'generator' && m.generates) rows.push({ label: 'Makes', value: `${fmt(m.generates)} J/t${m.genKind === 'solar' ? ' by day' : m.genKind === 'wind' ? ' at full wind' : ''}` });
    if (m.capacity) rows.push({ label: 'Stores', value: `${fmt(m.capacity)} J` });
    if (m.defense === 'projector') rows.push({ label: 'Absorbs', value: `1 HP per ${fmt(COMBAT.shieldJoulesPerHp)} J of stored power` });
    const from = upgradedFrom(id);
    const up = MACHINE_UPGRADES.get(id);
    if (from) rows.push({ label: 'Made from', value: `${getItem(from).name}, upgraded in place` });
    if (up) rows.push({ label: 'Upgrades to', value: `${getItem(up.to).name} (${up.needs.map((x) => `${x.n} ${getItem(x.item).name}`).join(', ')})` });
    if (m.kind === 'defense' && m.usage) rows.push({ label: 'Power', value: `${fmt(m.usage)} J/t` });
  }
  if (def.category === 'launcher' && def.tier) {
    rows.push({ label: 'Launcher tier', value: `T${def.tier}: fires up to T${def.tier + 1} missiles, range ${fmt(COMBAT.launcherRange[def.tier] ?? 0)} blocks` });
  }
  return { about, rows };
}

function toolRows(def: ItemDef, rows: InfoRow[]): void {
  const t = def.tool!;
  const kind = t.kind === 'paxel' ? 'pickaxe + axe + shovel' : t.kind === 'rod' ? 'fishing rod' : t.kind;
  if (t.kind === 'hammer' || t.kind === 'igniter') {
    rows.push({ label: 'Crafting tool', value: `${t.durability} uses` });
    return;
  }
  rows.push({ label: 'Type', value: `${kind} · ${TIER_NAMES[t.tier] ?? `tier ${t.tier}`} tier` });
  rows.push({ label: t.kind === 'sword' ? 'Damage' : 'Power', value: `${t.power} per click` });
  if (!def.powered) rows.push({ label: 'Durability', value: `${t.durability} uses` });
}
