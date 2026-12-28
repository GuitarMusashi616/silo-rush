// The goal ladder shown in the Goals panel. Each "age" is a milestone the
// player races through; finishing a goal records a speedrun split.
import type { Goal } from '../core/types';

export const GOALS: readonly Goal[] = [
  { id: 'table', item: 'crafting_table', n: 1, age: 'Stone Age', blurb: 'Chop wood, make planks, unlock 3×3 crafting.' },
  { id: 'wood_pick', item: 'wooden_pickaxe', n: 1, age: 'Stone Age', blurb: 'Your first pickaxe: mine stone and coal.' },
  { id: 'furnace', item: 'furnace', n: 1, age: 'Stone Age', blurb: 'Smelt your first ores.' },
  { id: 'stone_pick', item: 'stone_pickaxe', n: 1, age: 'Stone Age', blurb: 'Upgrade your pickaxe to mine iron ore.' },
  { id: 'enchanting', item: 'enchanting_table', n: 1, age: 'Industrial', blurb: 'Diamonds, obsidian and a book: spend experience on enchanted gear.' },
  { id: 'heat_gen', item: 'heat_generator', n: 1, age: 'Industrial', blurb: 'Burns coal for 150 J/t. Every Mekanism machine runs on power, so build this first.' },
  { id: 'infuser', item: 'metallurgic_infuser', n: 1, age: 'Industrial', blurb: 'The heart of Mekanism: steel, circuits, alloys.' },
  { id: 'circuit', item: 'basic_circuit', n: 1, age: 'Mekanism', blurb: 'Osmium + redstone in the Infuser.' },
  { id: 'steel', item: 'steel_ingot', n: 4, age: 'Mekanism', blurb: 'Iron → enriched iron → steel dust → steel.' },
  { id: 'enrich', item: 'enrichment_chamber', n: 1, age: 'Mekanism', blurb: 'Doubles every ore.' },
  { id: 'cube', item: 'basic_energy_cube', n: 1, age: 'Mekanism', blurb: 'Store 2,000,000 J for later.' },
  { id: 'smelter', item: 'energized_smelter', n: 1, age: 'Mekanism', blurb: 'A furnace that runs on power. Craft it, or press the ⇧ on a furnace to turn it into one.' },
  {
    id: 'factory_upgrade',
    item: 'basic_factory_upgrade',
    n: 1,
    age: 'Mekanism',
    blurb: 'Drag it onto an Energized Smelter, Enrichment Chamber, Crusher or Metallurgic Infuser (or press the ⇧ there) to turn it into a factory that does three at once.',
  },
  { id: 'platform', item: 'launcher_platform_t1', n: 1, age: 'Missile Age', blurb: 'Holds your first missile.' },
  { id: 'panel', item: 'launcher_panel_t1', n: 1, age: 'Missile Age', blurb: 'Fires missiles from the platform.' },
  { id: 'frame', item: 'launcher_frame_t1', n: 1, age: 'Missile Age', blurb: 'Steadies the missile for launch.' },
  { id: 'missile', item: 'condensed_missile', n: 1, age: 'Missile Age', blurb: 'Your first conventional missile.' },
  { id: 'radar', item: 'radar_station', n: 1, age: 'Missile Age', blurb: 'See what is coming for you.' },
  { id: 'abm', item: 'anti_ballistic_missile', n: 1, age: 'Missile Age', blurb: 'Arm a launcher with it: shoots down what radar sees.' },
  { id: 'launcher_t2', item: 'launcher_platform_t2', n: 1, age: 'Cold War', blurb: 'Range 3,000 blocks.' },
  { id: 'emp_tower', item: 'emp_tower', n: 1, age: 'Cold War', blurb: 'Trigger its pulse to wipe out every missile within 150 blocks.' },
  { id: 'forcefield', item: 'forcefield_projector', n: 1, age: 'Cold War', blurb: 'Burns your stored power to soften each blast before it reaches your base. Expect a blackout after a hit.' },
  { id: 'portal', item: 'nether_portal', n: 1, age: 'Nether', blurb: '10 obsidian and a spark.' },
  { id: 'thermobaric', item: 'thermobaric_explosive', n: 1, age: 'Nuclear', blurb: 'Chemical, incendiary and repulsive in one.' },
  { id: 'nuke', item: 'nuclear_missile', n: 1, age: 'Nuclear', blurb: 'Thermobaric core wrapped in uranium.' },
  { id: 'antimatter', item: 'antimatter_missile', n: 1, age: 'Antimatter', blurb: 'Matter + antimatter = no matter.' },
];
