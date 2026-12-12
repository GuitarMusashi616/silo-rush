import { useState } from 'preact/hooks';
import { getItem, ITEMS } from '../data/items';
import { canUndoTrash } from '../core/inventory';
import { dragged, dropped, endDrag, startDrag } from './drag';
import { MACHINES } from '../data/machines';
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

/** Tools you hold and armor you wear (not crafting tools like the hammer). */
function wearable(item: string): boolean {
  const d = ITEMS.get(item);
  if (d?.armor) return true;
  return !!d?.tool && d.tool.kind !== 'hammer' && d.tool.kind !== 'igniter';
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
  // Our own name label: shows at once and, unlike the browser's tooltip, stays up while keys are held.
  const [hover, setHover] = useState<{ item: string; x: number; y: number } | null>(null);
  const showName = (item: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setHover({ item, x: r.left + r.width / 2, y: r.top });
  };
  const items = Object.entries(state.inv)
    .filter(([, n]) => n > 0)
    .sort(([a], [b]) => {
      const ca = ORDER.indexOf(getItem(a).category);
      const cb = ORDER.indexOf(getItem(b).category);
      return ca - cb || getItem(a).name.localeCompare(getItem(b).name);
    });

  function activate(item: string) {
    const def = ITEMS.get(item)!;
    if (wearable(item)) store.dispatch({ t: 'equip', item });
    else if (def.food) store.dispatch({ t: 'food', item: state.player.eat === item ? null : item });
    else if (MACHINES.has(item)) store.dispatch({ t: 'place', item });
    else onSelect(item);
  }

  const equipped = [
    ...Object.entries(state.equipped).map(([slot, t]) => ({ gear: 'tool' as const, slot, t })),
    ...Object.entries(state.armor).map(([slot, t]) => ({ gear: 'armor' as const, slot, t })),
  ].filter((e): e is typeof e & { t: ToolSlot } => !!e.t);

  return (
    <Panel title="Storage" class="inventory" extra={<span class="muted small">{items.length} kinds</span>}>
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
        {items.length === 0 && <p class="muted">Empty. Start clicking!</p>}
        {items.map(([item, n]) => {
          const def = getItem(item);
          const action = wearable(item) ? 'Equip' : def.food ? 'Eat automatically' : MACHINES.has(item) ? 'Place' : 'Recipes';
          return (
            <button
              key={item}
              class={`slot cat-${def.category} ${state.player.eat === item ? 'eating' : ''}`}
              data-inv={item}
              aria-label={`${def.name} ×${n}. Click: ${action}. Right-click: uses. Drag onto a machine to load it (Shift for half), or to the bin to throw away.`}
              onMouseEnter={(e) => showName(item, e.currentTarget)}
              onMouseLeave={() => setHover(null)}
              onFocus={(e) => showName(item, e.currentTarget)}
              onBlur={() => setHover(null)}
              draggable
              onDragStart={(e) => startDrag(e, item)}
              onDragEnd={endDrag}
              onClick={() => activate(item)}
              onContextMenu={(e) => {
                e.preventDefault();
                onUses(item);
              }}
            >
              <Icon item={item} size={30} title="" />
              <span class="count">{fmt(n)}</span>
              {(def.tool || def.armor) && <Durability max={maxUses(def)} damage={state.wear[`equipped:${item}`] ?? 0} />}
              {state.enchStash[`equipped:${item}`] && <span class="ench-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {hover && (state.inv[hover.item] ?? 0) > 0 && (
        <div class="hover-name" style={{ left: `${hover.x}px`, top: `${hover.y}px` }} role="tooltip">
          <b>{getItem(hover.item).name}</b> <span class="muted">×{fmt(state.inv[hover.item] ?? 0)}</span>
          <div class="muted tiny">
            {(() => {
              const d = getItem(hover.item);
              if (wearable(hover.item)) return d.armor ? `Click to wear · ${d.armor.points} armor` : 'Click to equip';
              if (d.food)
                return state.player.eat === hover.item
                  ? 'Eaten automatically when hungry · click to stop'
                  : `Click to eat it automatically · +${d.food.hunger} food`;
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
