// Machine definitions. Energy numbers (J/t) and storage come from the pack's
// config/Mekanism.cfg: machines use 50 J/t, the Heat Generator makes 150 J/t,
// Solar 50, Advanced Solar 300, Bio 350, Wind 60–480, Energy Cubes store
// 2M / 8M / 32M / 128M J. Mekanism machines take 200 ticks (10 s) per operation.
import type { MachineDef } from '../core/types';

const defs: MachineDef[] = [
  { item: 'furnace', kind: 'processor', process: 'smelting', slots: 1, ticksPerOp: 200, usage: 0, burnsFuel: true, source: 'vanilla' },
  { item: 'energized_smelter', kind: 'processor', process: 'smelting', slots: 1, ticksPerOp: 200, usage: 50, source: 'mekanism' },
  { item: 'enrichment_chamber', kind: 'processor', process: 'enriching', slots: 1, ticksPerOp: 200, usage: 50, source: 'mekanism' },
  { item: 'crusher', kind: 'processor', process: 'crushing', slots: 1, ticksPerOp: 200, usage: 50, source: 'mekanism' },
  { item: 'metallurgic_infuser', kind: 'processor', process: 'infusing', slots: 1, ticksPerOp: 200, usage: 50, source: 'mekanism' },
  { item: 'heat_generator', kind: 'generator', genKind: 'burn', generates: 150, capacity: 160_000, slots: 0, ticksPerOp: 0, usage: 0, source: 'mekanism' },
  { item: 'solar_generator', kind: 'generator', genKind: 'solar', generates: 50, capacity: 96_000, slots: 0, ticksPerOp: 0, usage: 0, source: 'mekanism' },
  { item: 'advanced_solar_generator', kind: 'generator', genKind: 'solar', generates: 300, capacity: 200_000, slots: 0, ticksPerOp: 0, usage: 0, source: 'mekanism' },
  { item: 'bio_generator', kind: 'generator', genKind: 'bio', generates: 350, capacity: 160_000, slots: 0, ticksPerOp: 0, usage: 0, source: 'mekanism' },
  { item: 'wind_generator', kind: 'generator', genKind: 'wind', generates: 480, capacity: 200_000, slots: 0, ticksPerOp: 0, usage: 0, source: 'mekanism' },
  { item: 'basic_energy_cube', kind: 'storage', capacity: 2_000_000, slots: 0, ticksPerOp: 0, usage: 0, tierName: 'Basic', source: 'mekanism' },
  { item: 'advanced_energy_cube', kind: 'storage', capacity: 8_000_000, slots: 0, ticksPerOp: 0, usage: 0, tierName: 'Advanced', source: 'mekanism' },
  { item: 'elite_energy_cube', kind: 'storage', capacity: 32_000_000, slots: 0, ticksPerOp: 0, usage: 0, tierName: 'Elite', source: 'mekanism' },
  { item: 'ultimate_energy_cube', kind: 'storage', capacity: 128_000_000, slots: 0, ticksPerOp: 0, usage: 0, tierName: 'Ultimate', source: 'mekanism' },
  { item: 'hopper', kind: 'hopper', slots: 0, ticksPerOp: 0, usage: 0, source: 'vanilla' },
  { item: 'crate', kind: 'crate', slots: 0, ticksPerOp: 0, usage: 0, source: 'vanilla' },
  { item: 'enchanting_table', kind: 'enchanter', slots: 0, ticksPerOp: 0, usage: 0, source: 'vanilla' },
  { item: 'anvil', kind: 'anvil', slots: 0, ticksPerOp: 0, usage: 0, source: 'vanilla' },
  { item: 'grindstone', kind: 'grindstone', slots: 0, ticksPerOp: 0, usage: 0, source: 'vanilla' },
  // Defenses. ICBM radar range 500 and EMP Tower radius 150 come from config/ICBM.cfg;
  // power draws are estimates. capacity = EMP charge (J) or fortron storage.
  // One of each works at a time (core/machines.ts); extras are spares.
  { item: 'radar_station', kind: 'defense', defense: 'radar', slots: 0, ticksPerOp: 0, usage: 100, source: 'assumed' },
  { item: 'emp_tower', kind: 'defense', defense: 'emp', slots: 0, ticksPerOp: 0, usage: 1000, capacity: 1_200_000, source: 'assumed' },
  { item: 'coercion_deriver', kind: 'defense', defense: 'deriver', slots: 0, ticksPerOp: 0, usage: 800, source: 'mffs' },
  { item: 'fortron_capacitor', kind: 'defense', defense: 'capacitor', slots: 0, ticksPerOp: 0, usage: 0, capacity: 100_000, source: 'mffs' },
  { item: 'forcefield_projector', kind: 'defense', defense: 'projector', slots: 0, ticksPerOp: 0, usage: 0, capacity: 50_000, source: 'mffs' },
];

// Factories: Basic / Advanced / Elite run 3 / 5 / 7 operations in parallel.
for (const proc of ['smelting', 'enriching', 'crushing'] as const) {
  for (const [tier, slots, name] of [
    ['basic', 3, 'Basic'],
    ['advanced', 5, 'Advanced'],
    ['elite', 7, 'Elite'],
  ] as const) {
    defs.push({
      item: `${tier}_${proc}_factory`,
      kind: 'processor',
      process: proc,
      slots,
      ticksPerOp: 200,
      usage: 50,
      tierName: name,
      source: 'mekanism',
    });
  }
}

export const MACHINES: ReadonlyMap<string, MachineDef> = new Map(defs.map((d) => [d.item, d]));

export function getMachine(item: string): MachineDef | undefined {
  return MACHINES.get(item);
}
