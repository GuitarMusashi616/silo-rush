import { getItem, ITEMS } from '../data/items';
import { MACHINES } from '../data/machines';
import type { GameState } from '../core/state';
import type { ItemCategory } from '../core/types';
import { Icon, Panel } from './common';
import { fmt } from './format';
import type { GameStore } from './store';

const ORDER: ItemCategory[] = [
  'tool',
  'machine',
  'generator',
  'storage',
  'launcher',
  'defense',
  'missile',
  'explosive',
  'structure',
  'component',
  'ingot',
  'gem',
  'dust',
  'ore',
  'raw',
  'block',
  'food',
];

export function Inventory({ store, state, onSelect }: { store: GameStore; state: GameState; onSelect: (item: string) => void }) {
  const items = Object.entries(state.inv)
    .filter(([, n]) => n > 0)
    .sort(([a], [b]) => {
      const ca = ORDER.indexOf(getItem(a).category);
      const cb = ORDER.indexOf(getItem(b).category);
      return ca - cb || getItem(a).name.localeCompare(getItem(b).name);
    });

  function activate(item: string) {
    const def = ITEMS.get(item)!;
    if (def.tool && def.tool.kind !== 'hammer' && def.tool.kind !== 'igniter') store.dispatch({ t: 'equip', item });
    else if (MACHINES.has(item)) store.dispatch({ t: 'place', item });
    else onSelect(item);
  }

  return (
    <Panel title="Storage" class="inventory" extra={<span class="muted small">{items.length} kinds</span>}>
      <div class="inv-grid" data-inv-panel>
        {items.length === 0 && <p class="muted">Empty. Start clicking!</p>}
        {items.map(([item, n]) => {
          const def = getItem(item);
          const action = def.tool && def.tool.kind !== 'hammer' && def.tool.kind !== 'igniter' ? 'Equip' : MACHINES.has(item) ? 'Place' : 'Recipes';
          return (
            <button
              key={item}
              class={`slot cat-${def.category}`}
              data-inv={item}
              title={`${def.name} ×${n} · click: ${action}`}
              onClick={() => activate(item)}
              onContextMenu={(e) => {
                e.preventDefault();
                onSelect(item);
              }}
            >
              <Icon item={item} size={30} />
              <span class="count">{fmt(n)}</span>
            </button>
          );
        })}
      </div>
      <p class="muted small">Click a tool to equip, a machine to place it, anything else for its recipes. Right-click: recipes.</p>
    </Panel>
  );
}
