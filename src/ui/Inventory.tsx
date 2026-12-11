import { useState } from 'preact/hooks';
import { getItem, ITEMS } from '../data/items';
import { canUndoTrash } from '../core/inventory';
import { dragged, dropped, endDrag, startDrag } from './drag';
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


export function Inventory({
  store,
  state,
  onSelect,
  onUses,
}: {
  store: GameStore;
  state: GameState;
  onSelect: (item: string) => void;
  onUses: (item: string) => void;
}) {
  const [over, setOver] = useState(false);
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
              title={`${def.name} ×${n} · click: ${action} · right-click: uses · drag onto a machine to load it, or to the bin to throw away`}
              draggable
              onDragStart={(e) => startDrag(e, item)}
              onDragEnd={endDrag}
              onClick={() => activate(item)}
              onContextMenu={(e) => {
                e.preventDefault();
                onUses(item);
              }}
            >
              <Icon item={item} size={30} />
              <span class="count">{fmt(n)}</span>
            </button>
          );
        })}
      </div>
      <div class="inv-foot">
        <div
          class={`trash ${over ? 'over' : ''}`}
          data-trash
          title="Drag a stack here to throw it away"
          onDragOver={(e) => {
            if (!dragged(e)) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const item = dropped(e);
            if (item) store.dispatch({ t: 'trash', item, n: state.inv[item] ?? 0 });
          }}
        >
          <span aria-hidden="true">🗑</span> {over ? 'Drop to throw away' : 'Drag here to throw away'}
        </div>
        {canUndoTrash(state) && state.lastTrash && (
          <button class="btn small" onClick={() => store.dispatch({ t: 'untrash' })}>
            ↶ Undo: {state.lastTrash.n} {getItem(state.lastTrash.item).name}
          </button>
        )}
      </div>
      <p class="muted small">Click a tool to equip, a machine to place it, anything else for its recipes. Right-click: what it's used in.</p>
    </Panel>
  );
}
