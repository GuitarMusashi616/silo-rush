// Turning a placed machine into the next one up, keeping what's inside it.
import { getItem } from '../data/items';
import { getMachine } from '../data/machines';
import { ingredients, RECIPES_FOR } from './crafting';
import type { ItemId, Stack } from './types';

export interface MachineUpgrade {
  to: ItemId;
  needs: Stack[];
}

/** Mekanism's Tier Installers, lowest first. Each needs the tier before it. */
export const FACTORY_UPGRADES: readonly ItemId[] = ['basic_factory_upgrade', 'advanced_factory_upgrade', 'elite_factory_upgrade'];

const FACTORY_BASE: ReadonlyArray<readonly [ItemId, string]> = [
  ['energized_smelter', 'smelting'],
  ['enrichment_chamber', 'enriching'],
  ['crusher', 'crushing'],
  ['metallurgic_infuser', 'infusing'],
];

/** Upgrades that take the bigger machine's own ingredients (less the machine itself, if it's one of them). */
const BY_RECIPE: ReadonlyArray<readonly [ItemId, ItemId]> = [
  ['furnace', 'energized_smelter'],
  ['solar_generator', 'advanced_solar_generator'],
  ['basic_energy_cube', 'advanced_energy_cube'],
  ['advanced_energy_cube', 'elite_energy_cube'],
  ['elite_energy_cube', 'ultimate_energy_cube'],
];

/** What each machine can be turned into, and what that takes. */
export const MACHINE_UPGRADES: ReadonlyMap<ItemId, MachineUpgrade> = (() => {
  const map = new Map<ItemId, MachineUpgrade>();
  for (const [from, to] of BY_RECIPE) {
    const needs = ingredients(RECIPES_FOR.get(to)![0]!)
      .map((s) => ({ item: s.item, n: s.item === from ? s.n - 1 : s.n }))
      .filter((s) => s.n > 0);
    map.set(from, { to, needs });
  }
  for (const [base, process] of FACTORY_BASE) {
    let from = base;
    for (const item of FACTORY_UPGRADES) {
      const to = item.replace('factory_upgrade', `${process}_factory`);
      map.set(from, { to, needs: [{ item, n: 1 }] });
      from = to;
    }
  }
  return map;
})();

/** The machine an upgraded one is made from, e.g. Energized Smelter for the Basic Smelting Factory. */
export function upgradedFrom(item: ItemId): ItemId | null {
  for (const [from, up] of MACHINE_UPGRADES) if (up.to === item) return from;
  return null;
}

/** Why a factory upgrade can't go on a machine, or null if it can. */
export function factoryUpgradeError(machine: ItemId, upgrade: ItemId): string | null {
  const next = MACHINE_UPGRADES.get(machine)?.needs[0]?.item;
  if (next === upgrade) return null;
  const name = getItem(machine).name;
  const process = getMachine(machine)?.process;
  if (machine === 'furnace') return 'Turn the Furnace into an Energized Smelter first';
  if (!process) return `${name} can't become a factory`;
  if (!next || FACTORY_UPGRADES.indexOf(next) > FACTORY_UPGRADES.indexOf(upgrade)) return `${name} already has the ${getItem(upgrade).name}`;
  return `${name} needs the ${getItem(next).name} first`;
}
