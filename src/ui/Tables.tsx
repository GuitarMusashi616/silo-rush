// The Enchanting Table, Anvil and Grindstone cards in the base.
import { useState } from 'preact/hooks';
import { getItem } from '../data/items';
import { enchantLabel, MAX_SHELVES, parseBook } from '../data/enchants';
import type { GameState, MachineInstance, ToolSlot } from '../core/state';
import { FRESH, peekPiece, pieces } from '../core/inventory';
import {
  ARMOR_SLOTS,
  bookQuote,
  combineQuote,
  mergeQuote,
  enchantOffers,
  grindRefund,
  levelInfo,
  maxUses,
  repairQuote,
  shelvesAt,
  TOO_EXPENSIVE,
  type EnchantTarget,
} from '../core/survival';
import { Icon } from './common';
import { fmt } from './format';
import type { GameStore } from './store';

interface Choice {
  key: string;
  item: string;
  target: EnchantTarget;
  slot?: ToolSlot;
}

/** Everything you're wearing or holding. */
function worn(state: GameState): Choice[] {
  const out: Choice[] = [];
  for (const [k, slot] of Object.entries(state.equipped)) {
    if (slot) out.push({ key: `tool:${k}`, item: slot.item, target: { kind: 'tool', slot: k } as EnchantTarget, slot });
  }
  for (const k of ARMOR_SLOTS) {
    const slot = state.armor[k];
    if (slot) out.push({ key: `armor:${k}`, item: slot.item, target: { kind: 'armor', slot: k }, slot });
  }
  return out;
}

const isEnchanted = (slot?: ToolSlot) => !!slot?.ench && Object.keys(slot.ench).length > 0;

function Picker({ choices, value, onPick, label }: { choices: Choice[]; value: Choice | undefined; onPick: (k: string) => void; label: string }) {
  return (
    <div class="ench-gear" role="radiogroup" aria-label={label}>
      {choices.map((c) => (
        <button
          key={c.key}
          role="radio"
          aria-checked={c === value}
          class={`slot small ${c === value ? 'active' : ''} ${isEnchanted(c.slot) || parseBook(c.item) ? 'enchanted' : ''}`}
          title={describe(c)}
          onClick={() => onPick(c.key)}
        >
          <Icon item={c.item} size={22} title="" />
        </button>
      ))}
    </div>
  );
}

function describe(c: Choice): string {
  const def = getItem(c.item);
  const bits = [def.name];
  if (c.slot) {
    const max = maxUses(def);
    if (!def.powered) bits.push(`${max - c.slot.damage}/${max} durability`);
    for (const [id, l] of Object.entries(c.slot.ench ?? {})) bits.push(enchantLabel(id, l));
  }
  return bits.join(' · ');
}

function usePick(choices: Choice[]): [Choice | undefined, (k: string) => void] {
  const [key, setKey] = useState<string | null>(null);
  return [choices.find((c) => c.key === key) ?? choices[0], setKey];
}

function Level({ state }: { state: GameState }) {
  return (
    <div class="small">
      Level <b class="xp-level">{levelInfo(state.player.xp).level}</b>
    </div>
  );
}

function EnchList({ ench }: { ench: Record<string, number> }) {
  return (
    <>
      {Object.entries(ench).map(([id, l]) => (
        <span key={id} class="ench-tag">
          {enchantLabel(id, l)}
        </span>
      ))}
    </>
  );
}

// Made-up runes for offers you can't read yet, like the table's own script.
const RUNES = ['ka', 'zor', 'eth', 'ul', 'vy', 'mir', 'tal', 'osk', 'ren', 'qua', 'dra', 'nim', 'ix', 'sol', 'gar', 'phe', 'lun', 'yth'];
function runes(seed: number): string {
  let s = seed >>> 0;
  const next = () => (s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0);
  const words = 2 + (next() % 2);
  return Array.from({ length: words }, () => {
    const n = 1 + (next() % 3);
    return Array.from({ length: n }, () => RUNES[next() % RUNES.length]).join('');
  }).join(' ');
}

export function EnchanterBody({ store, state, m }: { store: GameStore; state: GameState; m: MachineInstance }) {
  const shelves = shelvesAt(state, m.uid);
  const level = levelInfo(state.player.xp).level;
  const choices = worn(state).filter((c) => (getItem(c.item).enchantability ?? 0) > 0);
  if ((state.inv['book'] ?? 0) > 0) choices.push({ key: 'book', item: 'book', target: { kind: 'book' } });
  const [chosen, pick] = usePick(choices);
  const offers = chosen ? enchantOffers(state, chosen.item, shelves) : [];
  const book = chosen?.target.kind === 'book';
  return (
    <div class="enchanter">
      <div class="shelves">
        <span class="small">
          📚 <b>{shelves}</b>/{MAX_SHELVES}
        </span>
        <button
          class="btn tiny"
          aria-label="Take a bookshelf away"
          disabled={shelves <= 0}
          onClick={() => store.dispatch({ t: 'shelf', uid: m.uid, delta: -1 })}
        >
          −
        </button>
        <button
          class="btn tiny"
          aria-label="Add a bookshelf"
          title={(state.inv['bookshelf'] ?? 0) > 0 ? `${state.inv['bookshelf']} in storage` : 'No bookshelves in storage'}
          disabled={shelves >= MAX_SHELVES || (state.inv['bookshelf'] ?? 0) <= 0}
          onClick={() => store.dispatch({ t: 'shelf', uid: m.uid, delta: 1 })}
        >
          +
        </button>
      </div>
      <Level state={state} />
      {choices.length > 0 && (
        <>
          <Picker choices={choices} value={chosen} onPick={pick} label="Item to enchant" />
          {chosen && isEnchanted(chosen.slot) ? (
            <p class="small">
              <EnchList ench={chosen.slot!.ench!} />
            </p>
          ) : (
            <div class="offers">
              {offers.map((o, i) => {
                const names = Object.entries(o.ench) as Array<[string, number]>;
                const first = names[0];
                const can = level >= o.cost && names.length > 0;
                return (
                  <button
                    key={i}
                    class="offer"
                    disabled={!can}
                    // Gear shows only a hint of what it will get; a book shows its one enchantment.
                    title={first && !book ? `${enchantLabel(first[0], first[1])} . . . ?` : undefined}
                    onClick={() => chosen && store.dispatch({ t: 'enchant', uid: m.uid, target: chosen.target, option: i })}
                  >
                    <span class={`offer-name ${book ? '' : 'runes'}`}>
                      {!first ? '—' : book ? enchantLabel(first[0], first[1]) : runes(state.enchantSeed + i * 977 + o.cost)}
                    </span>
                    <span class={`offer-cost ${level >= o.cost ? '' : 'short'}`}>{o.cost}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function AnvilBody({ store, state }: { store: GameStore; state: GameState }) {
  const level = levelInfo(state.player.xp).level;
  const choices = worn(state).filter((c) => !getItem(c.item).powered || (getItem(c.item).enchantability ?? 0) > 0);
  const [chosen, pick] = usePick(choices);
  const slot = chosen?.slot;
  const repair = slot ? repairQuote(state, slot) : null;
  const books = Object.entries(state.inv).filter(([id, n]) => n > 0 && parseBook(id));
  // The same item in storage: a new one, or a used or enchanted piece.
  const same = slot
    ? [FRESH, ...pieces(state, slot.item).keys()].flatMap((piece) => {
        const other = peekPiece(state, slot.item, piece);
        const q = other && combineQuote(slot, other);
        return q ? [{ piece, other, q }] : [];
      })
    : [];
  const cost = (c: number) => (c >= TOO_EXPENSIVE ? 'Too expensive!' : `${c}`);
  return (
    <div class="enchanter anvil">
      <Level state={state} />
      {choices.length > 0 && <Picker choices={choices} value={chosen} onPick={pick} label="Item to work on" />}
      {slot && (
        <div class="anvil-ops">
          {slot.ench && <p class="small">{<EnchList ench={slot.ench} />}</p>}
          {repair && (
            <button
              class="offer plain"
              disabled={repair.units <= 0 || repair.cost > level || repair.cost >= TOO_EXPENSIVE}
              onClick={() => store.dispatch({ t: 'repair', target: chosen!.target })}
            >
              <span class="offer-name">
                <Icon item={repair.material} size={16} /> Repair{repair.units > 0 ? ` ×${repair.units}` : ` (no ${getItem(repair.material).name})`}
              </span>
              {repair.units > 0 && <span class={`offer-cost ${repair.cost <= level ? '' : 'short'}`}>{cost(repair.cost)}</span>}
            </button>
          )}
          {same.map(({ piece, other, q }) => {
            const left = maxUses(getItem(other.item)) - other.damage;
            const result = Object.entries(q.ench).map(([id, l]) => enchantLabel(id, l)).join(', ');
            return (
              <button
                key={`same:${piece}`}
                class="offer plain"
                data-combine={piece}
                title={`Uses up the one in storage\nResult: ${maxUses(getItem(slot.item)) - q.damage}/${maxUses(getItem(slot.item))} durability${result ? ` · ${result}` : ''}`}
                disabled={q.cost > level || q.cost >= TOO_EXPENSIVE}
                onClick={() => store.dispatch({ t: 'combine', target: chosen!.target, piece })}
              >
                <span class="offer-name combine">
                  <Icon item={other.item} size={16} /> Combine with {piece === FRESH ? 'a new one' : `one at ${left}`} <EnchList ench={other.ench ?? {}} />
                </span>
                <span class={`offer-cost ${q.cost <= level ? '' : 'short'}`}>{cost(q.cost)}</span>
              </button>
            );
          })}
          {books.map(([id, n]) => {
            const q = bookQuote(slot, id);
            if (!q) return null;
            return (
              <button
                key={id}
                class="offer plain"
                disabled={q.cost > level || q.cost >= TOO_EXPENSIVE}
                onClick={() => store.dispatch({ t: 'applyBook', target: chosen!.target, book: id })}
              >
                <span class="offer-name">
                  <Icon item={id} size={16} /> {getItem(id).name.replace(/^Enchanted Book \((.*)\)$/, '$1')}
                  {n > 1 ? ` ×${fmt(n)}` : ''}
                </span>
                <span class={`offer-cost ${q.cost <= level ? '' : 'short'}`}>{cost(q.cost)}</span>
              </button>
            );
          })}
        </div>
      )}
      {books.some(([id, n]) => n >= 2 && mergeQuote(id)) && (
        <div class="anvil-ops">
          <span class="muted tiny">Combine books</span>
          {books.map(([id, n]) => {
            const q = n >= 2 ? mergeQuote(id) : null;
            if (!q) return null;
            return (
              <button key={id} class="offer plain" disabled={q.cost > level} onClick={() => store.dispatch({ t: 'mergeBooks', book: id })}>
                <span class="offer-name">
                  <Icon item={id} size={16} /> 2 × {bookLabel(id)} → {bookLabel(q.result)}
                </span>
                <span class={`offer-cost ${q.cost <= level ? '' : 'short'}`}>{q.cost}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const bookLabel = (id: string) => getItem(id).name.replace(/^Enchanted Book \((.*)\)$/, '$1');

export function GrindstoneBody({ store, state }: { store: GameStore; state: GameState }) {
  const choices: Choice[] = worn(state).filter((c) => isEnchanted(c.slot));
  for (const [id, n] of Object.entries(state.inv)) {
    if (n > 0 && parseBook(id)) choices.push({ key: id, item: id, target: { kind: 'item', item: id } });
  }
  const [chosen, pick] = usePick(choices);
  const ench = chosen?.slot?.ench ?? (chosen ? (() => {
    const b = parseBook(chosen.item);
    return b ? { [b.ench]: b.level } : {};
  })() : {});
  const [lo, hi] = grindRefund(ench);
  return (
    <div class="enchanter grindstone">
      {choices.length > 0 && (
        <>
          <Picker choices={choices} value={chosen} onPick={pick} label="Item to grind" />
          <p class="small">
            <EnchList ench={ench} />
          </p>
          <button class="offer plain" onClick={() => chosen && store.dispatch({ t: 'grind', target: chosen.target })}>
            <span class="offer-name">Remove enchantments</span>
            <span class="offer-cost">
              +{lo}–{hi} xp
            </span>
          </button>
        </>
      )}
    </div>
  );
}
