import { useState } from 'preact/hooks';
import { getItem, ITEMS } from '../data/items';
import { canUndoTrash, FRESH, freshCount, pieces } from '../core/inventory';
import { dragged, draggedPiece, dropped, endDrag, startDrag } from './drag';
import { MACHINES } from '../data/machines';
import { LAUNCHER } from '../core/launchers';
import type { GameState, ToolSlot } from '../core/state';
import type { ArmorSlot, ItemCategory, ToolKind } from '../core/types';
import { maxUses } from '../core/survival';
import { enchantLabel } from '../data/enchants';
import { Icon, Panel } from './common';
import { fmt } from './format';
import type { GameStore } from './store';

const ORDER: ItemCategory[] = [
  'tool',
  'armor',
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

/** Storage filter tabs. */
const FILTERS: Array<{ id: string; icon: string; name: string; has: (id: string) => boolean }> = [
  { id: 'all', icon: '▦', name: 'Everything', has: () => true },
  { id: 'gear', icon: '⛏', name: 'Tools & armor', has: (id) => ['tool', 'armor'].includes(getItem(id).category) },
  { id: 'ores', icon: '◆', name: 'Ores, ingots & dust', has: (id) => ['ore', 'ingot', 'gem', 'dust'].includes(getItem(id).category) },
  { id: 'fuel', icon: '🔥', name: 'Fuel', has: (id) => (getItem(id).burnTicks ?? 0) > 0 },
  { id: 'food', icon: '🍖', name: 'Food', has: (id) => !!getItem(id).food },
  { id: 'blocks', icon: '▣', name: 'Blocks & mob drops', has: (id) => ['raw', 'block'].includes(getItem(id).category) && !getItem(id).food },
  { id: 'parts', icon: '⚙', name: 'Parts & books', has: (id) => ['component', 'structure', 'book'].includes(getItem(id).category) },
  {
    id: 'machines',
    icon: '🏭',
    name: 'Machines',
    has: (id) => ['machine', 'generator', 'storage', 'defense', 'launcher'].includes(getItem(id).category),
  },
  { id: 'war', icon: '🚀', name: 'Missiles & explosives', has: (id) => ['missile', 'explosive'].includes(getItem(id).category) },
];
let lastFilter = 'all';

/** Tools you hold and armor you wear (not crafting tools like the hammer). */
function wearable(item: string): boolean {
  const d = ITEMS.get(item);
  if (d?.armor) return true;
  return !!d?.tool && d.tool.kind !== 'hammer' && d.tool.kind !== 'igniter';
}

/** "Sharpness III, Looting II" */
function enchants(slot?: ToolSlot | null): string {
  return Object.entries(slot?.ench ?? {}).map(([id, l]) => enchantLabel(id, l)).join(', ');
}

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
  const [filter, setFilterState] = useState(lastFilter);
  const setFilter = (f: string) => setFilterState((lastFilter = f));
  // Our own name label: shows at once and, unlike the browser's tooltip, stays up while keys are held.
  const [hover, setHover] = useState<{ item: string; piece?: number; x: number; y: number } | null>(null);
  const showName = (item: string, el: HTMLElement, piece?: number) => {
    const r = el.getBoundingClientRect();
    setHover({ item, piece, x: r.left + r.width / 2, y: r.top });
  };
  const stocked = Object.entries(state.inv).filter(([, n]) => n > 0);
  // A tab whose last item ran out falls back to everything.
  const chosen = FILTERS.find((f) => f.id === filter);
  const tab = chosen && stocked.some(([id]) => chosen.has(id)) ? chosen : FILTERS[0]!;
  const items = stocked
    .filter(([id]) => tab.has(id))
    .sort(([a], [b]) => {
      const ca = ORDER.indexOf(getItem(a).category);
      const cb = ORDER.indexOf(getItem(b).category);
      return ca - cb || getItem(a).name.localeCompare(getItem(b).name);
    })
    // New gear stacks; every used or enchanted piece gets a slot of its own.
    .flatMap(([item, n]): Array<{ item: string; n: number; piece?: number; slot?: ToolSlot }> => {
      const used = pieces(state, item);
      if (used.length === 0) return [{ item, n, piece: wearable(item) ? FRESH : undefined }];
      const fresh = freshCount(state, item);
      return [...(fresh > 0 ? [{ item, n: fresh, piece: FRESH }] : []), ...used.map((slot, piece) => ({ item, n: 1, piece, slot }))];
    });
  const hovered = hover && (hover.piece === undefined || hover.piece === FRESH ? null : pieces(state, hover.item)[hover.piece]);

  function activate(item: string, piece?: number) {
    const def = ITEMS.get(item)!;
    if (wearable(item)) store.dispatch({ t: 'equip', item, piece });
    else if (def.food) store.dispatch({ t: 'food', item: state.player.eat === item ? null : item });
    else if (MACHINES.has(item)) store.dispatch({ t: 'place', item });
    else if (item === LAUNCHER) store.dispatch({ t: 'assemble' });
    else onSelect(item);
  }

  const equipped = [
    ...Object.entries(state.equipped).map(([slot, t]) => ({ gear: 'tool' as const, slot, t })),
    ...Object.entries(state.armor).map(([slot, t]) => ({ gear: 'armor' as const, slot, t })),
  ].filter((e): e is typeof e & { t: ToolSlot } => !!e.t);

  return (
    <Panel title="Storage" class="inventory" extra={<span class="muted small">{stocked.length} kinds</span>}>
      <div class="inv-tabs" role="tablist" aria-label="Filter storage">
        {FILTERS.map((f) => {
          const n = f.id === 'all' ? stocked.length : stocked.filter(([id]) => f.has(id)).length;
          if (n === 0 && f.id !== 'all') return null;
          return (
            <button key={f.id} role="tab" aria-selected={f === tab} class={`inv-tab ${f === tab ? 'active' : ''}`} title={`${f.name} (${n})`} onClick={() => setFilter(f.id)}>
              {f.icon}
            </button>
          );
        })}
      </div>
      {equipped.length > 0 && (
        <div class="equipped-row">
          <span class="muted tiny">Equipped:</span>
          {equipped.map(({ gear, slot, t }) => {
            const def = getItem(t.item);
            const max = maxUses(def);
            const left = max - t.damage;
            const ench = Object.entries(t.ench ?? {}).map(([id, l]) => enchantLabel(id, l));
            return (
              <button
                key={`${gear}:${slot}`}
                class={`slot equipped ${ench.length ? 'enchanted' : ''}`}
                title={`${def.name} · ${def.powered ? `charge ${left}/${max} uses` : `${left}/${max} uses left`}${ench.length ? ` · ${ench.join(', ')}` : ''} · click to put it back in storage`}
                onClick={() => store.dispatch(gear === 'armor' ? { t: 'unequip', gear, slot: slot as ArmorSlot } : { t: 'unequip', gear, slot: slot as ToolKind })}
              >
                <Icon item={t.item} size={26} title="" />
                <Durability max={max} damage={t.damage} />
              </button>
            );
          })}
        </div>
      )}
      <div class="inv-grid" data-inv-panel>
        {stocked.length === 0 && <p class="muted">Empty</p>}
        {items.map(({ item, n, piece, slot }) => {
          const def = getItem(item);
          const action = wearable(item) ? 'Equip' : def.food ? 'Eat automatically' : MACHINES.has(item) || item === LAUNCHER ? 'Place' : 'Recipes';
          const ench = enchants(slot);
          return (
            <button
              key={slot ? `${item}:${piece}` : item}
              class={`slot cat-${def.category} ${state.player.eat === item ? 'eating' : ''} ${ench ? 'enchanted' : ''}`}
              data-inv={item}
              aria-label={`${def.name}${ench ? ` (${ench})` : ''} ×${n}. Click: ${action}. Right-click: uses. Drag onto a machine to load it (Shift for half), or to the bin to throw away.`}
              onMouseEnter={(e) => showName(item, e.currentTarget, piece)}
              onMouseLeave={() => setHover(null)}
              onFocus={(e) => showName(item, e.currentTarget, piece)}
              onBlur={() => setHover(null)}
              draggable
              onDragStart={(e) => startDrag(e, item, piece)}
              onDragEnd={endDrag}
              onClick={() => activate(item, piece)}
              onContextMenu={(e) => {
                e.preventDefault();
                onUses(item);
              }}
            >
              <Icon item={item} size={30} title="" />
              <span class="count">{fmt(n)}</span>
              {(def.tool || def.armor) && <Durability max={maxUses(def)} damage={slot?.damage ?? 0} />}
              {ench && <span class="ench-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {hover && (state.inv[hover.item] ?? 0) > 0 && (
        <div class="hover-name" style={{ left: `${hover.x}px`, top: `${hover.y}px` }} role="tooltip">
          <b>{getItem(hover.item).name}</b> <span class="muted">×{fmt(hovered ? 1 : hover.piece === FRESH ? freshCount(state, hover.item) : (state.inv[hover.item] ?? 0))}</span>
          {enchants(hovered) && <div class="tiny">{enchants(hovered)}</div>}
          <div class="muted tiny">
            {(() => {
              const d = getItem(hover.item);
              if (wearable(hover.item)) return d.armor ? `Click to wear · ${d.armor.points} armor` : 'Click to equip';
              if (d.food)
                return state.player.eat === hover.item
                  ? 'Eaten automatically when hungry · click to stop'
                  : `Click to eat it automatically · +${d.food.hunger} food`;
              if (hover.item === LAUNCHER) return 'Click to place in the War Room';
              if (MACHINES.has(hover.item)) return 'Click or drag to the base to place';
              return 'Click: recipes · right-click: uses';
            })()}
          </div>
        </div>
      )}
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
            const n = item ? (state.inv[item] ?? 0) : 0;
            if (item) store.dispatch({ t: 'trash', item, n, piece: draggedPiece() });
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
    </Panel>
  );
}

/** Minecraft-style wear bar: green when fresh, through yellow to red. */
function Durability({ max, damage }: { max: number; damage: number }) {
  const left = Math.max(0, max - damage);
  const frac = max > 0 ? left / max : 0;
  const hue = Math.round(frac * 120);
  return (
    <span class="dura" title={`Durability ${left}/${max}`} aria-label={`Durability ${left} of ${max}`}>
      <span class="dura-fill" style={{ width: `${Math.max(4, frac * 100)}%`, background: `hsl(${hue} 80% 50%)` }} />
    </span>
  );
}
