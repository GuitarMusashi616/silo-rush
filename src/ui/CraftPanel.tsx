import { useMemo, useState } from 'preact/hooks';
import { GOALS } from '../data/goals';
import { getItem, ITEMS } from '../data/items';
import { CRAFT_RECIPES, MACHINE_RECIPES } from '../data/recipes';
import { checkCraft, ingredients, needsTable, PROCESSES_FOR, RECIPE_BY_ID, RECIPES_FOR } from '../core/crafting';
import { completion, machinesFor, nextStep, requirementTree, sourcesFor, type ReqNode } from '../core/planner';
import type { GameState } from '../core/state';
import type { CraftRecipe } from '../core/types';
import { Icon, Panel, toolNeed } from './common';
import { fmt, fmtTime } from './format';
import type { GameStore } from './store';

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

export function Workbench({ last, state }: { last: LastCraft | null; state: GameState }) {
  const recipe = last ? RECIPE_BY_ID.get(last.recipe) : undefined;
  return (
    <Panel title="Workbench" class="workbench" extra={<span class="muted small">{state.inv['crafting_table'] ? '3×3' : '2×2 (no table)'}</span>}>
      {recipe ? (
        <div class="wb" key={last!.nonce}>
          <RecipeGrid recipe={recipe} animate />
          <span class="wb-arrow" aria-hidden="true">➜</span>
          <div class="wb-out pending" data-wb-out>
            <Icon item={recipe.out.item} size={40} />
            <span class="count">×{recipe.out.n * last!.times}</span>
          </div>
        </div>
      ) : (
        <p class="muted">Craft anything and watch the ingredients come out of storage and into the grid.</p>
      )}
    </Panel>
  );
}

/** A 3×3 grid laid out exactly like the recipe. */
export function RecipeGrid({ recipe, animate = false }: { recipe: CraftRecipe; animate?: boolean }) {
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
        <div
          key={i}
          class={`cell ${item && animate ? 'pending' : ''}`}
          data-wb-cell={animate && item ? String(i) : undefined}
          data-wb-item={animate && item ? item : undefined}
        >
          {item && <Icon item={item} size={26} />}
        </div>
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

// ── Craftable now ───────────────────────────────────────────────────────────

export function CraftableList({ store, state, focus }: { store: GameStore; state: GameState; focus: Set<string> }) {
  const [showAll, setShowAll] = useState(false);
  const list = CRAFT_RECIPES.map((r) => ({ r, check: checkCraft(state, r) }))
    .filter((x) => x.check.max > 0)
    .sort((a, b) => Number(focus.has(b.r.out.item)) - Number(focus.has(a.r.out.item)) || rank(a.r) - rank(b.r));
  const shown = showAll ? list : list.slice(0, 14);
  return (
    <Panel title="Craft now" class="craftable" extra={<span class="muted small">{list.length} recipes · Shift = max</span>}>
      {list.length === 0 && <p class="muted">Nothing craftable yet. Gather logs in Harvesting.</p>}
      <ul class="craft-list">
        {shown.map(({ r, check }) => (
          <li key={r.id} class={focus.has(r.out.item) ? 'focus' : ''}>
            <Icon item={r.out.item} size={22} />
            <span class="craft-name" title={ingredients(r).map((i) => `${i.n} ${getItem(i.item).name}`).join(', ')}>
              {getItem(r.out.item).name}
              {r.out.n > 1 ? ` ×${r.out.n}` : ''}
            </span>
            <span class="muted tiny">max {check.max}</span>
            <button
              class="btn small"
              onClick={(e) => store.dispatch({ t: 'craft', recipe: r.id, times: (e as MouseEvent).shiftKey ? check.max : 1 })}
            >
              Craft
            </button>
          </li>
        ))}
      </ul>
      {list.length > 14 && (
        <button class="btn tiny" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
    </Panel>
  );
}

const CAT_RANK: Record<string, number> = { launcher: 0, missile: 1, explosive: 2, defense: 3, machine: 4, generator: 5, storage: 6, tool: 7, component: 8 };
function rank(r: CraftRecipe): number {
  return CAT_RANK[getItem(r.out.item).category] ?? 20;
}

// ── Recipe book ─────────────────────────────────────────────────────────────

export function RecipeBook({ store, state, selected, onSelect }: { store: GameStore; state: GameState; selected: string | null; onSelect: (i: string) => void }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return [...ITEMS.values()].filter((i) => i.name.toLowerCase().includes(s)).slice(0, 24);
  }, [q]);
  const item = selected ? ITEMS.get(selected) : undefined;
  const makes = selected ? RECIPES_FOR.get(selected) ?? [] : [];
  const procs = selected ? PROCESSES_FOR.get(selected) ?? [] : [];
  const sources = selected ? sourcesFor(selected) : [];
  const usedIn = selected
    ? [...new Set([...CRAFT_RECIPES.filter((r) => ingredients(r).some((i) => i.item === selected)).map((r) => r.out.item), ...MACHINE_RECIPES.filter((r) => r.in.item === selected).map((r) => r.out.item)])]
    : [];

  return (
    <Panel title="Recipe book" class="book">
      <input class="search" type="search" placeholder="Search items…" value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search items" />
      {results.length > 0 && (
        <div class="results">
          {results.map((r) => (
            <button key={r.id} class={`slot ${r.id === selected ? 'active' : ''}`} title={r.name} onClick={() => onSelect(r.id)}>
              <Icon item={r.id} size={24} />
            </button>
          ))}
        </div>
      )}
      {item && (
        <div class="book-item">
          <div class="book-title">
            <Icon item={item.id} size={36} />
            <div>
              <div>{item.name}</div>
              <div class="muted tiny">
                {item.category} · from {item.source}
                {item.tool ? ` · ${item.tool.durability} uses, power ${item.tool.power}` : ''} · have {fmt(state.inv[item.id] ?? 0)}
              </div>
            </div>
          </div>
          {item.description && <p class="small">{item.description}</p>}
          {makes.map((r) => {
            const check = checkCraft(state, r);
            return (
              <div key={r.id} class="book-recipe">
                <RecipeGrid recipe={r} />
                <span class="wb-arrow" aria-hidden="true">➜</span>
                <div class="book-out">
                  <Icon item={r.out.item} size={30} />
                  <span>×{r.out.n}</span>
                  <button class="btn small primary" disabled={check.max <= 0} title={check.blocker ?? ''} onClick={() => store.dispatch({ t: 'craft', recipe: r.id, times: 1 })}>
                    Craft
                  </button>
                  {!check.max && <span class="need small">{check.blocker}</span>}
                  {needsTable(r) && <span class="muted tiny">3×3</span>}
                  {r.source === 'assumed' && <span class="muted tiny" title={r.note}>⚠ guessed recipe</span>}
                  {r.note && r.source !== 'assumed' && <span class="muted tiny">{r.note}</span>}
                </div>
              </div>
            );
          })}
          {procs.map((p) => (
            <div key={p.id} class="book-proc">
              <Icon item={p.in.item} size={24} /> ×{p.in.n}
              {p.infuse && <span class="muted small"> + {p.infuse.amount} {p.infuse.type}</span>}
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
                <button key={u} class="slot mini" onClick={() => onSelect(u)} title={getItem(u).name}>
                  <Icon item={u} size={20} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {!item && results.length === 0 && <p class="muted small">Search, or right-click anything in Storage or the goal tree.</p>}
    </Panel>
  );
}
