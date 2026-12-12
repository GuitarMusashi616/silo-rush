import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Fragment } from 'preact';
import { itemInfo } from './info';
import { GOALS } from '../data/goals';
import { getItem, ITEMS } from '../data/items';
import { CRAFT_RECIPES, MACHINE_RECIPES } from '../data/recipes';
import { checkCraft, gridPattern, ingredients, matchGrid, needsTable, PROCESSES_FOR, RECIPE_BY_ID, RECIPES_FOR } from '../core/crafting';
import { completion, machinesFor, nextStep, requirementTree, sourcesFor, type ReqNode } from '../core/planner';
import type { GameState } from '../core/state';
import type { CraftRecipe, ItemId, MachineRecipe } from '../core/types';
import { Icon, infuseFrom, Panel, toolNeed } from './common';
import { fmt, fmtTime } from './format';
import type { GameStore } from './store';
import { toggleBookmark, useBookmarks } from './bookmarks';
import { dragged, dropped } from './drag';
import { EMPTY_GRID, setCell, setWorkbench, swapCells, useWorkbench } from './workbench';

export interface LastCraft {
  recipe: string;
  times: number;
  nonce: number;
}

const PROCESS_VERB: Record<string, string> = {
  smelting: 'Smelt',
  enriching: 'Enrich',
  crushing: 'Crush',
  infusing: 'Infuse',
};

// ── Goals ───────────────────────────────────────────────────────────────────

export function GoalsPanel({ store, state, pinned, setPinned, onSelect }: {
  store: GameStore;
  state: GameState;
  pinned: string | null;
  setPinned: (id: string | null) => void;
  onSelect: (item: string) => void;
}) {
  const current = GOALS.find((g) => g.id === pinned) ?? GOALS.find((g) => state.splits[g.id] === undefined) ?? GOALS[GOALS.length - 1]!;
  const tree = useMemo(() => requirementTree(state, current.item, current.n), [state, current, store.version]);
  const step = nextStep(tree);
  const pct = Math.round(completion(tree) * 100);
  const done = GOALS.filter((g) => state.splits[g.id] !== undefined).length;

  return (
    <Panel title="Goals" class="goals" extra={<span class="muted small">{done}/{GOALS.length} · {current.age}</span>}>
      <div class="goal-strip" role="list">
        {GOALS.map((g) => {
          const reached = state.splits[g.id] !== undefined;
          return (
            <button
              key={g.id}
              role="listitem"
              class={`goal-pill ${reached ? 'done' : ''} ${g.id === current.id ? 'active' : ''}`}
              title={`${getItem(g.item).name}${reached ? ` ✓ ${fmtTime(state.splits[g.id]!)}` : ''}\n${g.blurb}`}
              onClick={() => setPinned(g.id === pinned ? null : g.id)}
            >
              <Icon item={g.item} size={22} />
            </button>
          );
        })}
      </div>
      <div class="goal-current">
        <Icon item={current.item} size={36} />
        <div>
          <div class="goal-title">
            {getItem(current.item).name}
            {current.n > 1 ? ` ×${current.n}` : ''} {pinned ? <span class="pin">📌</span> : null}
          </div>
          <div class="muted small">{current.blurb}</div>
        </div>
        <div class="goal-pct">{pct}%</div>
      </div>
      {step && step !== tree && <NextStep node={step} state={state} store={store} />}
      {tree.missing <= 0 && <p class="ok-text">✓ You have it. Pick the next goal above.</p>}
      <ul class="tree">
        <TreeNode node={tree} state={state} store={store} depth={0} onSelect={onSelect} />
      </ul>
    </Panel>
  );
}

function viaText(node: ReqNode): string {
  switch (node.via.kind) {
    case 'craft':
      return 'craft';
    case 'process':
      return `${PROCESS_VERB[node.via.recipe.process]} ${getItem(node.via.recipe.in.item).name}`;
    case 'gather': {
      const s = node.via.sources[0]!;
      return `${s.zoneName}: ${s.targetName}`;
    }
    default:
      return 'not available yet';
  }
}

function NextStep({ node, state, store }: { node: ReqNode; state: GameState; store: GameStore }) {
  let text = '';
  let action: { label: string; run: () => void } | null = null;
  const name = getItem(node.item).name;
  if (node.via.kind === 'gather') {
    const s = [...node.via.sources].sort((a, b) => a.minTier - b.minTier)[0]!;
    text = `Gather ${node.missing} ${name}: ${s.zoneName} → ${s.targetName}${s.minTier >= 0 ? ` (needs ${toolNeed(ctxTool(s.ctx), s.minTier)})` : ''}`;
  } else if (node.via.kind === 'process') {
    const machines = node.via.machines.map((m) => getItem(m).name);
    const have = state.machines.some((m) => node.via.kind === 'process' && node.via.machines.includes(m.item));
    text = `${PROCESS_VERB[node.via.recipe.process]} ${getItem(node.via.recipe.in.item).name} → ${name} in a ${machines[0]}${have ? '' : ' (build one first)'}`;
  } else if (node.via.kind === 'craft') {
    const recipe = node.via.recipe;
    const check = checkCraft(state, recipe);
    text = check.max > 0 ? `Craft ${name}` : `Craft ${name}: ${check.blocker}`;
    if (check.max > 0) action = { label: 'Craft', run: () => store.dispatch({ t: 'craft', recipe: recipe.id, times: 1 }) };
  } else {
    text = `${name} is not obtainable in this version yet`;
  }
  return (
    <div class="next-step">
      <span class="next-label">Next</span>
      <Icon item={node.item} size={20} />
      <span>{text}</span>
      {action && (
        <button class="btn small primary" onClick={action.run}>
          {action.label}
        </button>
      )}
    </div>
  );
}

function ctxTool(ctx: string): string {
  return { mining: 'pickaxe', woodcutting: 'axe', hunting: 'sword', fishing: 'rod', nether: 'pickaxe' }[ctx] ?? 'tool';
}

function TreeNode({ node, state, store, depth, onSelect }: { node: ReqNode; state: GameState; store: GameStore; depth: number; onSelect: (i: string) => void }) {
  const [open, setOpen] = useState(depth < 2);
  const done = node.missing <= 0;
  const recipe = node.via.kind === 'craft' ? node.via.recipe : null;
  const check = recipe ? checkCraft(state, recipe) : null;
  return (
    <li class={done ? 'done' : ''}>
      <div class="tree-row">
        {node.children.length > 0 && !done ? (
          <button class="caret" aria-label={open ? 'Collapse' : 'Expand'} onClick={() => setOpen(!open)}>
            {open ? '▾' : '▸'}
          </button>
        ) : (
          <span class="caret" />
        )}
        <button class="link" onClick={() => onSelect(node.item)}>
          <Icon item={node.item} size={18} /> {getItem(node.item).name}
        </button>
        <span class={`have ${done ? 'ok' : ''}`}>
          {fmt(node.have)}/{fmt(node.need)}
        </span>
        {!done && <span class={`via via-${node.via.kind}`}>{viaText(node)}</span>}
        {!done && recipe && check && check.max > 0 && (
          <button class="btn tiny primary" onClick={() => store.dispatch({ t: 'craft', recipe: recipe.id, times: Math.min(check.max, Math.ceil(node.missing / recipe.out.n)) })}>
            Craft
          </button>
        )}
      </div>
      {open && !done && node.children.length > 0 && (
        <ul>
          {node.children.map((c, i) => (
            <TreeNode key={`${c.item}-${i}`} node={c} state={state} store={store} depth={depth + 1} onSelect={onSelect} />
          ))}
        </ul>
      )}
    </li>
  );
}

// ── Workbench (the crafting animation stage) ────────────────────────────────

const CELL_TYPE = 'application/x-silo-cell';

export function Workbench({ store, state, last }: { store: GameStore; state: GameState; last: LastCraft | null }) {
  const cells = useWorkbench();
  const [sel, setSel] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  // A craft from anywhere plays its animation here for a moment.
  const seen = useRef({ nonce: 0, at: 0 });
  if (last && last.nonce !== seen.current.nonce) seen.current = { nonce: last.nonce, at: performance.now() };
  const pending = !!last && performance.now() - seen.current.at < 1400;
  const lastRecipe = last ? RECIPE_BY_ID.get(last.recipe) : undefined;

  if (pending && lastRecipe?.structure) {
    return (
      <Panel title="Workbench" class="workbench">
        <div class="wb" key={last!.nonce}>
          <RecipeGrid recipe={lastRecipe} animate />
          <span class="wb-arrow" aria-hidden="true">➜</span>
          <div class="wb-out pending" data-wb-out>
            <Icon item={lastRecipe.out.item} size={40} />
          </div>
        </div>
      </Panel>
    );
  }

  const recipe = matchGrid(cells);
  const check = recipe ? checkCraft(state, recipe) : null;
  const empty = cells.every((c) => !c);
  const need = new Map<string, number>();
  for (const c of cells) if (c) need.set(c, (need.get(c) ?? 0) + 1);
  const short = (item: string) => (state.inv[item] ?? 0) < (need.get(item) ?? 0);
  const times = pending && last ? last.times : 1;

  const status = empty
    ? 'Drag items from Storage into the grid, or press ⇩ Workbench on a recipe in the recipe book.'
    : !recipe
      ? 'No recipe matches this layout.'
      : check!.max > 0
        ? `Makes ${recipe.out.n} ${getItem(recipe.out.item).name}${check!.max > 1 ? ` · Shift-click Craft for all ${check!.max}` : ''}`
        : (check!.blocker ?? 'Cannot craft');

  const dropOn = (i: number, e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const from = e.dataTransfer?.getData(CELL_TYPE);
    if (from) swapCells(Number(from), i);
    else {
      const item = dropped(e);
      if (item) setCell(i, item);
    }
  };

  return (
    <Panel
      title="Workbench"
      class="workbench"
      extra={<span class="muted small">{state.inv['crafting_table'] ? '3×3' : '2×2 recipes only (no table)'}</span>}
    >
      <div class="wb">
        <div class="grid3 manual" role="group" aria-label="Crafting grid">
          {cells.map((item, i) => (
            <button
              key={i}
              class={`cell ${item && pending ? 'pending' : ''} ${sel === i ? 'sel' : ''} ${over === i ? 'over' : ''} ${item && short(item) ? 'short' : ''}`}
              data-wb-cell={item ? String(i) : undefined}
              data-wb-item={item ?? undefined}
              title={
                item
                  ? `${getItem(item).name}${short(item) ? ' (not enough in storage)' : ''} · drag or click to move · right-click to clear`
                  : sel !== null
                    ? 'Move here'
                    : 'Drag an item here from Storage'
              }
              draggable={!!item}
              onDragStart={(e) => {
                e.dataTransfer?.setData(CELL_TYPE, String(i));
                setSel(null);
              }}
              onDragOver={(e) => {
                if (!dragged(e) && !e.dataTransfer?.types.includes(CELL_TYPE)) return;
                e.preventDefault();
                setOver(i);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => dropOn(i, e)}
              onClick={() => {
                if (sel === null) {
                  if (item) setSel(i);
                } else {
                  swapCells(sel, i);
                  setSel(null);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setCell(i, null);
                setSel(null);
              }}
            >
              {item && <Icon item={item} size={26} />}
            </button>
          ))}
        </div>
        <span class="wb-arrow" aria-hidden="true">➜</span>
        <div class={`wb-out ${pending ? 'pending' : ''} ${recipe ? '' : 'none'}`} data-wb-out>
          {recipe && (
            <>
              <Icon item={recipe.out.item} size={40} />
              <span class="count">×{recipe.out.n * times}</span>
            </>
          )}
        </div>
        <div class="wb-actions">
          <button
            class="btn primary"
            disabled={!recipe || !check || check.max <= 0}
            onClick={(e) => recipe && check && store.dispatch({ t: 'craft', recipe: recipe.id, times: (e as MouseEvent).shiftKey ? check.max : 1 })}
          >
            Craft
          </button>
          <button
            class="btn small"
            disabled={empty}
            onClick={() => {
              setWorkbench(EMPTY_GRID);
              setSel(null);
            }}
          >
            Clear
          </button>
        </div>
      </div>
      {recipe?.tools && recipe.tools.length > 0 && (
        <p class="muted tiny">
          Also uses{' '}
          {recipe.tools.map((t) => (
            <Icon key={t} item={t} size={14} />
          ))}{' '}
          from storage (it loses durability).
        </p>
      )}
      <p class={`small ${recipe && check && check.max <= 0 ? 'need' : 'muted'}`}>{status}</p>
    </Panel>
  );
}

/** A 3×3 grid laid out exactly like the recipe. */
export function RecipeGrid({ recipe, animate = false, onPick }: { recipe: CraftRecipe; animate?: boolean; onPick?: (item: string) => void }) {
  const cells: Array<string | null> = Array(9).fill(null);
  if (recipe.shape && recipe.key) {
    recipe.shape.forEach((row, r) => [...row].forEach((ch, c) => (cells[r * 3 + c] = ch === ' ' ? null : recipe.key![ch]!)));
  } else if (recipe.shapeless) {
    recipe.shapeless.forEach((item, i) => (cells[i] = item));
  }
  if (recipe.structure) {
    return (
      <div class="structure-grid">
        {recipe.structure.map((s) => (
          <div key={s.item} class={`cell ${animate ? 'pending' : ''}`} data-wb-cell={animate ? '0' : undefined} data-wb-item={animate ? s.item : undefined}>
            <Icon item={s.item} size={26} />
            <span class="count">×{s.n}</span>
          </div>
        ))}
        {(recipe.tools ?? []).map((t) => (
          <div key={t} class={`cell tool-cell ${animate ? 'pending' : ''}`} data-wb-cell={animate ? '1' : undefined} data-wb-item={animate ? t : undefined}>
            <Icon item={t} size={26} />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div class="grid3">
      {cells.map((item, i) => (
        item && onPick ? (
          <button key={i} class="cell pickable" title={`${getItem(item).name}: show its recipe`} onClick={() => onPick(item)}>
            <Icon item={item} size={26} />
          </button>
        ) : (
          <div
            key={i}
            class={`cell ${item && animate ? 'pending' : ''}`}
            data-wb-cell={animate && item ? String(i) : undefined}
            data-wb-item={animate && item ? item : undefined}
          >
            {item && <Icon item={item} size={26} />}
          </div>
        )
      ))}
      {(recipe.tools ?? []).length > 0 && (
        <div class="tools-used">
          uses{' '}
          {recipe.tools!.map((t) => (
            <Icon key={t} item={t} size={16} />
          ))}
        </div>
      )}
    </div>
  );
}

const CAT_RANK: Record<string, number> = { launcher: 0, missile: 1, explosive: 2, defense: 3, machine: 4, generator: 5, storage: 6, tool: 7, armor: 7, component: 8 };
function rank(r: CraftRecipe): number {
  return CAT_RANK[getItem(r.out.item).category] ?? 20;
}

// ── Recipe book ─────────────────────────────────────────────────────────────

type BookEntry =
  | { key: string; out: ItemId; kind: 'craft'; recipe: CraftRecipe; inputs: ItemId[] }
  | { key: string; out: ItemId; kind: 'proc'; recipe: MachineRecipe; inputs: ItemId[] };

const ENTRIES: readonly BookEntry[] = [
  ...CRAFT_RECIPES.map((r): BookEntry => ({ key: `c:${r.id}`, out: r.out.item, kind: 'craft', recipe: r, inputs: [...ingredients(r).map((i) => i.item), ...(r.tools ?? [])] })),
  ...MACHINE_RECIPES.map((r): BookEntry => ({ key: `p:${r.id}`, out: r.out.item, kind: 'proc', recipe: r, inputs: [r.in.item] })),
];

interface BookTab {
  id: string;
  label: string;
  test: (e: BookEntry) => boolean;
}

const cat = (e: BookEntry) => getItem(e.out).category;
const GEAR = new Set(['tool', 'armor']);
const src = (e: BookEntry) => getItem(e.out).source;

const SPECIFIC_TABS: BookTab[] = [
  { id: 'vanilla', label: 'Vanilla', test: (e) => e.kind === 'craft' && src(e) === 'vanilla' && !GEAR.has(cat(e)) },
  { id: 'tools', label: 'Tools & armor', test: (e) => GEAR.has(cat(e)) },
  { id: 'mekanism', label: 'Mekanism', test: (e) => e.kind === 'craft' && src(e) === 'mekanism' && !GEAR.has(cat(e)) },
  { id: 'processing', label: 'Machine processing', test: (e) => e.kind === 'proc' },
  { id: 'missiles', label: 'Missiles & explosives', test: (e) => cat(e) === 'missile' || cat(e) === 'explosive' },
  { id: 'defense', label: 'Launchers & defense', test: (e) => e.kind === 'craft' && (cat(e) === 'launcher' || cat(e) === 'defense' || e.out === 'radar_gun' || src(e) === 'mffs') },
];

const BOOK_TABS: BookTab[] = [
  { id: 'all', label: 'All', test: () => true },
  ...SPECIFIC_TABS,
  { id: 'other', label: 'Parts & other', test: (e) => !SPECIFIC_TABS.some((t) => t.test(e)) },
];

const PAGE = 40;

export function RecipeBook({
  store,
  state,
  selected,
  onSelect,
  usesOf,
  setUsesOf,
  focus,
}: {
  store: GameStore;
  state: GameState;
  selected: string | null;
  onSelect: (i: string | null) => void;
  /** When set, the list shows only recipes that use this item. */
  usesOf: string | null;
  setUsesOf: (i: string | null) => void;
  /** Items the current goal still needs: listed first among craftable recipes. */
  focus: Set<string>;
}) {
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [onlyCraftable, setOnlyCraftable] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const marks = useBookmarks();
  // Following an ingredient keeps a trail so you can jump back.
  const [history, setHistory] = useState<string[]>([]);
  const internal = useRef(false);
  useEffect(() => {
    if (!internal.current) setHistory([]);
    internal.current = false;
  }, [selected]);
  const go = (item: string) => {
    if (!selected || item === selected) return;
    internal.current = true;
    setHistory((h) => [...h, selected]);
    onSelect(item);
  };
  const back = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    internal.current = true;
    setHistory((h) => h.slice(0, -1));
    onSelect(prev);
  };
  const tabs: BookTab[] = useMemo(
    () => [BOOK_TABS[0]!, { id: 'bookmarks', label: '★ Bookmarked', test: (e: BookEntry) => marks.has(e.key) }, ...BOOK_TABS.slice(1)],
    [marks],
  );

  // Each new "uses of" lookup starts on the All tab so nothing is hidden.
  useEffect(() => {
    if (usesOf) {
      setTab('all');
      setOnlyCraftable(false);
      setLimit(PAGE);
    }
  }, [usesOf]);
  const tabEntries = useMemo(() => {
    const base = usesOf ? ENTRIES.filter((e) => e.inputs.includes(usesOf)) : ENTRIES;
    return new Map(tabs.map((t) => [t.id, base.filter(t.test)]));
  }, [usesOf, tabs]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = tabEntries.get(tab) ?? [];
    if (!s) return list;
    return list.filter((e) => getItem(e.out).name.toLowerCase().includes(s) || e.inputs.some((i) => getItem(i).name.toLowerCase().includes(s)));
  }, [tab, q, tabEntries]);
  const shown = onlyCraftable
    ? filtered
        .filter((e) => e.kind === 'craft' && checkCraft(state, e.recipe).max > 0)
        .sort((a, b) => Number(focus.has(b.out)) - Number(focus.has(a.out)) || (a.kind === 'craft' && b.kind === 'craft' ? rank(a.recipe) - rank(b.recipe) : 0))
    : filtered;

  const pickTab = (id: string) => {
    setTab(id);
    setLimit(PAGE);
  };

  return (
    <Panel title="Recipe book" class="book" extra={<span class="muted small">{ENTRIES.length} recipes</span>}>
      <div class="book-tabs" role="tablist" aria-label="Recipe groups">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} class={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => pickTab(t.id)}>
            {t.label} <span class="muted tiny">{tabEntries.get(t.id)!.length}</span>
          </button>
        ))}
      </div>
      <div class="book-filters">
        <input
          class="search"
          type="search"
          placeholder="Search by result or ingredient…"
          value={q}
          onInput={(e) => {
            setQ(e.currentTarget.value);
            setLimit(PAGE);
          }}
          aria-label="Search recipes"
        />
        <label class="toggle">
          <input type="checkbox" checked={onlyCraftable} onChange={(e) => setOnlyCraftable(e.currentTarget.checked)} />
          Craftable now
        </label>
        {onlyCraftable && <span class="muted tiny">Shift-click Craft = max</span>}
      </div>
      {selected && ITEMS.has(selected) && (
        <ItemDetail
          store={store}
          state={state}
          id={selected}
          onSelect={onSelect}
          onGo={go}
          backTo={history[history.length - 1] ?? null}
          onBack={back}
          onUses={setUsesOf}
        />
      )}
      {usesOf && (
        <div class="uses-banner">
          <span>
            Recipes that use <Icon item={usesOf} size={18} /> <b>{getItem(usesOf).name}</b> ({tabEntries.get('all')!.length})
          </span>
          <button class="btn tiny" onClick={() => setUsesOf(null)}>
            Show all recipes
          </button>
        </div>
      )}
      <ul class="book-list">
        {shown.slice(0, limit).map((e) => (
          <BookRow key={e.key} e={e} store={store} state={state} active={e.out === selected} onSelect={onSelect} marked={marks.has(e.key)} />
        ))}
      </ul>
      {shown.length === 0 && onlyCraftable && (
        <p class="muted small">
          Nothing {tab === 'all' && !q && !usesOf ? '' : 'here '}can be crafted from what's in storage.{' '}
          <button class="link" onClick={() => setOnlyCraftable(false)}>
            Show all recipes
          </button>
        </p>
      )}
      {shown.length === 0 && !onlyCraftable && tab === 'bookmarks' && !usesOf && !q && (
        <p class="muted small">No bookmarks yet. Click ☆ on any recipe to keep it here.</p>
      )}
      {shown.length === 0 && !onlyCraftable && (tab !== 'bookmarks' || usesOf || q) && <p class="muted small">{usesOf ? `Nothing uses ${getItem(usesOf).name}${tab !== 'all' ? ' in this tab' : ''}.` : 'No recipes match.'}</p>}
      {shown.length > limit && (
        <button class="btn tiny" onClick={() => setLimit(limit + PAGE * 2)}>
          Show more ({shown.length - limit} left)
        </button>
      )}
    </Panel>
  );
}

function Star({ entryKey, marked, name }: { entryKey: string; marked: boolean; name: string }) {
  return (
    <button
      class={`star ${marked ? 'on' : ''}`}
      aria-pressed={marked}
      aria-label={`${marked ? 'Remove bookmark from' : 'Bookmark'} ${name} recipe`}
      title={marked ? 'Remove bookmark' : 'Bookmark this recipe'}
      onClick={() => toggleBookmark(entryKey)}
    >
      {marked ? '★' : '☆'}
    </button>
  );
}

function BookRow({ e, store, state, active, onSelect, marked }: { e: BookEntry; store: GameStore; state: GameState; active: boolean; onSelect: (i: string) => void; marked: boolean }) {
  if (e.kind === 'proc') {
    const r = e.recipe;
    return (
      <li class={`book-row proc ${active ? 'active' : ''}`}>
        <button class="book-row-main" onClick={() => onSelect(r.out.item)} title={`${PROCESS_VERB[r.process]} in ${machinesFor(r.process).map((m) => getItem(m).name).slice(0, 2).join(' / ')}`}>
          <span class="ing">
            <Icon item={r.in.item} size={18} />
            {r.in.n > 1 && <span class="tiny">×{r.in.n}</span>}
          </span>
          {r.infuse && (
            <span class={`infuse-chip infuse-${r.infuse.type}`} title={`${r.infuse.amount} ${r.infuse.type}: load ${infuseFrom(r.infuse.type)} into the infuser`}>
              +{r.infuse.type} ({infuseFrom(r.infuse.type)})
            </span>
          )}
          <span class="proc-verb">{PROCESS_VERB[r.process]} ➜</span>
          <Icon item={r.out.item} size={20} />
          <span class="book-row-name">
            {getItem(r.out.item).name}
            {r.out.n > 1 ? ` ×${r.out.n}` : ''}
          </span>
        </button>
        <Star entryKey={e.key} marked={marked} name={getItem(r.out.item).name} />
      </li>
    );
  }
  const r = e.recipe;
  const check = checkCraft(state, r);
  const ings = ingredients(r);
  return (
    <li class={`book-row ${active ? 'active' : ''} ${check.max > 0 ? 'can' : ''}`}>
      <button class="book-row-main" onClick={() => onSelect(r.out.item)} title={check.max > 0 ? `Can craft ${check.max}` : (check.blocker ?? '')}>
        <Icon item={r.out.item} size={22} />
        <span class="book-row-name">
          {getItem(r.out.item).name}
          {r.out.n > 1 ? ` ×${r.out.n}` : ''}
          {r.source === 'assumed' && <span class="muted tiny" title={r.note ?? 'Guessed recipe'}> ⚠</span>}
        </span>
        <span class="ings">
          {ings.slice(0, 5).map((i) => (
            <span key={i.item} class={`ing ${(state.inv[i.item] ?? 0) >= i.n ? 'have' : ''}`} title={`${i.n} ${getItem(i.item).name}`}>
              <Icon item={i.item} size={16} />
              <span class="tiny">{i.n}</span>
            </span>
          ))}
          {ings.length > 5 && <span class="muted tiny">+{ings.length - 5}</span>}
        </span>
      </button>
      {check.max > 0 && (
        <button class="btn tiny primary" onClick={(ev) => store.dispatch({ t: 'craft', recipe: r.id, times: (ev as MouseEvent).shiftKey ? check.max : 1 })}>
          Craft
        </button>
      )}
      <Star entryKey={e.key} marked={marked} name={getItem(r.out.item).name} />
    </li>
  );
}

function ItemDetail({
  store,
  state,
  id,
  onSelect,
  onGo,
  backTo,
  onBack,
  onUses,
}: {
  store: GameStore;
  state: GameState;
  id: string;
  onSelect: (i: string | null) => void;
  /** Open another item's recipe, remembering this one for Back. */
  onGo: (i: string) => void;
  backTo: string | null;
  onBack: () => void;
  onUses: (i: string) => void;
}) {
  const marks = useBookmarks();
  const item = getItem(id);
  const makes = RECIPES_FOR.get(id) ?? [];
  const procs = PROCESSES_FOR.get(id) ?? [];
  const sources = sourcesFor(id);
  const usedIn = [...new Set(ENTRIES.filter((e) => e.inputs.includes(id)).map((e) => e.out))];
  const [showInfo, setShowInfo] = useState(infoOpen);
  const info = itemInfo(id);
  const hasInfo = info.rows.length > 0 || !!info.about;
  return (
    <div class="book-item">
      {backTo && (
        <button class="btn tiny back" onClick={onBack} title="Go back to the recipe you were looking at">
          ← Back to <Icon item={backTo} size={14} /> {getItem(backTo).name}
        </button>
      )}
      <div class="book-title">
        <Icon item={item.id} size={36} />
        <div>
          <div>{item.name}</div>
          <div class="muted tiny">
            {item.category} · from {item.source}
            {item.tool ? ` · ${item.tool.durability} uses, power ${item.tool.power}` : ''} · have {fmt(state.inv[item.id] ?? 0)}
          </div>
        </div>
        {hasInfo && (
          <button
            class={`info-btn ${showInfo ? 'active' : ''}`}
            title={showInfo ? 'Hide details' : 'What it does: stats and notes'}
            aria-expanded={showInfo}
            onClick={() => {
              infoOpen = !showInfo;
              setShowInfo(!showInfo);
            }}
          >
            ⓘ
          </button>
        )}
        <button class="x" title="Close" aria-label="Close details" onClick={() => onSelect(null)}>
          ✕
        </button>
      </div>
      {showInfo && hasInfo && (
        <div class="info-box">
          {info.about && <p class="small">{info.about}</p>}
          {info.rows.length > 0 && (
            <dl class="info-rows">
              {info.rows.map((r) => (
                <Fragment key={r.label}>
                  <dt>{r.label}</dt>
                  <dd class={r.tone ? `tone-${r.tone}` : ''}>{r.value}</dd>
                </Fragment>
              ))}
            </dl>
          )}
        </div>
      )}
      {makes.map((r) => {
        const check = checkCraft(state, r);
        return (
          <div key={r.id} class="book-recipe">
            <Star entryKey={`c:${r.id}`} marked={marks.has(`c:${r.id}`)} name={item.name} />
            <RecipeGrid recipe={r} onPick={onGo} />
            <span class="wb-arrow" aria-hidden="true">➜</span>
            <div class="book-out">
              <Icon item={r.out.item} size={30} />
              <span>×{r.out.n}</span>
              <button class="btn small primary" disabled={check.max <= 0} title={check.blocker ?? ''} onClick={() => store.dispatch({ t: 'craft', recipe: r.id, times: 1 })}>
                Craft
              </button>
              {!check.max && <span class="need small">{check.blocker}</span>}
              {!check.max &&
                check.missing.map((m) => {
                  const sub = craftableNow(state, m.item);
                  if (!sub) return null;
                  const times = Math.min(sub.max, Math.ceil(m.n / sub.recipe.out.n));
                  return (
                    <button
                      key={m.item}
                      class="btn tiny craft-part"
                      title={`Craft ${times > 1 ? `${times}× ` : ''}${getItem(m.item).name} from what you have`}
                      onClick={() => store.dispatch({ t: 'craft', recipe: sub.recipe.id, times })}
                    >
                      ⚒ Craft {getItem(m.item).name}
                      {m.n > 1 ? ` ×${Math.min(m.n, times * sub.recipe.out.n)}` : ''}
                    </button>
                  );
                })}
              <button
                class="btn tiny"
                title="Lay this recipe out on the workbench"
                onClick={() => {
                  const g = gridPattern(r);
                  if (g) setWorkbench(g);
                  document.querySelector('.workbench')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                }}
              >
                ⇩ Workbench
              </button>
              {needsTable(r) && <span class="muted tiny">3×3</span>}
              {r.source === 'assumed' && <span class="muted tiny" title={r.note}>⚠ guessed recipe</span>}
              {r.note && r.source !== 'assumed' && <span class="muted tiny">{r.note}</span>}
            </div>
          </div>
        );
      })}
      {procs.map((p) => (
        <div key={p.id} class="book-proc">
          <Star entryKey={`p:${p.id}`} marked={marks.has(`p:${p.id}`)} name={item.name} />
          <button class="slot mini" title={`${getItem(p.in.item).name}: show its recipe`} onClick={() => onGo(p.in.item)}>
            <Icon item={p.in.item} size={24} />
          </button>{' '}
          ×{p.in.n}
          {p.infuse && (
            <span class="muted small" title={`Load ${infuseFrom(p.infuse.type)} into the infuser for ${p.infuse.type}`}>
              {' '}
              + {p.infuse.amount} {p.infuse.type} (from {infuseFrom(p.infuse.type)})
            </span>
          )}
          <span class="wb-arrow">➜</span>
          <span class="muted small">{machinesFor(p.process).map((m) => getItem(m).name).slice(0, 2).join(' / ')}</span>
          <span class="wb-arrow">➜</span>
          <Icon item={p.out.item} size={24} /> ×{p.out.n}
        </div>
      ))}
      {sources.length > 0 && (
        <div class="book-sources">
          <span class="muted small">Found in:</span>
          {sources.map((s) => (
            <span key={`${s.ctx}-${s.zone}-${s.target}`} class="chip static">
              {s.zoneName} · {s.targetName}
            </span>
          ))}
        </div>
      )}
      {usedIn.length > 0 && (
        <div class="book-used">
          <span class="muted small">Used in:</span>
          {usedIn.slice(0, 30).map((u) => (
            <button key={u} class="slot mini" onClick={() => onGo(u)} title={getItem(u).name}>
              <Icon item={u} size={20} />
            </button>
          ))}
          <button class="btn tiny" onClick={() => onUses(id)}>
            List all {usedIn.length}
          </button>
        </div>
      )}
    </div>
  );
}


/** Whether the ⓘ details are open; remembered while you move between items. */
let infoOpen = true;

/** The first recipe for an item you could craft right now, if any. */
function craftableNow(state: GameState, item: string): { recipe: CraftRecipe; max: number } | null {
  for (const r of RECIPES_FOR.get(item) ?? []) {
    const c = checkCraft(state, r);
    if (c.max > 0) return { recipe: r, max: c.max };
  }
  return null;
}
