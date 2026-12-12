import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CONTEXTS } from '../data/gathering';
import { GOALS } from '../data/goals';
import { requirementTree, type ReqNode } from '../core/planner';
import type { ContextId } from '../core/types';
import { GoalsPanel, RecipeBook, Workbench, type LastCraft } from './CraftPanel';
import { fmtTime } from './format';
import { initFx } from './fx';
import { AudioControls } from './AudioControls';
import { initAudio } from './audio';
import { GatherPanel } from './GatherPanel';
import { Inventory } from './Inventory';
import { MachinesPanel } from './MachinesPanel';
import { gridPattern, matchGrid, RECIPE_BY_ID } from '../core/crafting';
import { getWorkbench, setWorkbench } from './workbench';
import { StatusBar } from './StatusBar';
import { useStore, type GameStore } from './store';
import { GameOverDialog, NewGameDialog } from './Dialogs';
import { WarRoom } from './WarRoom';

/** Clicks per second while Space is held: about as fast as quick tapping. */
const HOLD_CLICKS_PER_SECOND = 10;

export function App({ store }: { store: GameStore }) {
  const state = useStore(store);
  const [ctx, setCtx] = useState<ContextId>('woodcutting');
  const [pinned, setPinned] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [usesOf, setUsesOf] = useState<string | null>(null);
  const showUses = (item: string) => {
    setSelected(item);
    setUsesOf(item);
    requestAnimationFrame(() => document.querySelector('.book')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  const showRecipes = (item: string | null) => {
    setSelected(item);
    setUsesOf(null);
  };
  const [lastCraft, setLastCraft] = useState<LastCraft | null>(null);
  const [setup, setSetup] = useState(store.match.tick === 0);

  useEffect(() => initFx(store), [store]);
  useEffect(() => initAudio(store), [store]);

  // The clock stops while choosing a match.
  useEffect(() => {
    store.paused = setup;
  }, [store, setup]);

  useEffect(
    () =>
      store.onEvents((events) => {
        for (const e of events) {
          if (e.type !== 'crafted') continue;
          // Show what was just crafted on the workbench (unless it is already laid out there).
          const r = RECIPE_BY_ID.get(e.recipe);
          const pattern = r ? gridPattern(r) : null;
          if (pattern && matchGrid(getWorkbench())?.id !== e.recipe) setWorkbench(pattern);
          setLastCraft((prev) => ({ recipe: e.recipe, times: e.times, nonce: (prev?.nonce ?? 0) + 1 }));
        }
      }),
    [store],
  );

  // Keyboard: 1-5 switch gathering context. Space clicks; hold it to keep clicking.
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  useEffect(() => {
    let timer = 0;
    const stop = () => {
      window.clearInterval(timer);
      timer = 0;
    };
    const typing = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || !!document.querySelector('.modal');
    };
    const onDown = (e: KeyboardEvent) => {
      if (typing(e)) return;
      const n = Number(e.key);
      if (n >= 1 && n <= CONTEXTS.length) {
        setCtx(CONTEXTS[n - 1]!.id);
        return;
      }
      if (e.code !== 'Space') return;
      e.preventDefault();
      if (e.repeat || timer) return; // the interval does the clicking while held
      store.dispatch({ t: 'click', ctx: ctxRef.current });
      timer = window.setInterval(() => store.dispatch({ t: 'click', ctx: ctxRef.current }), 1000 / HOLD_CLICKS_PER_SECOND);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      // Stop the browser "pressing" a focused button on Space release, including
      // a dialog's button that appeared while Space was held (the victory screen).
      if (timer || !typing(e)) e.preventDefault();
      stop();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', stop);
    return () => {
      stop();
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', stop);
    };
  }, [store]);

  // Items in the current goal's tree float to the top of the craftable recipes.
  const goal = GOALS.find((g) => g.id === pinned) ?? GOALS.find((g) => state.splits[g.id] === undefined);
  const focus = useMemo(() => {
    const set = new Set<string>();
    if (!goal) return set;
    const walk = (n: ReqNode) => {
      if (n.missing > 0) set.add(n.item);
      n.children.forEach(walk);
    };
    walk(requirementTree(state, goal.item, goal.n));
    return set;
  }, [goal, store.version]);

  const age = goal?.age ?? 'Endgame';

  return (
    <div class="app">
      <header class="topbar">
        <h1>
          SILO<span>RUSH</span>
        </h1>
        <span class="age">{age}</span>
        <span class="clock" title="Match time">
          ⏱ {fmtTime(state.tick)}
        </span>
        <span class="spacer" />
        <AudioControls />
        <button
          class="btn small"
          onClick={() => setSetup(true)}
        >
          New game
        </button>
      </header>
      <main class="columns">
        <div class="col col-left">
          <GatherPanel store={store} state={state} ctx={ctx} setCtx={setCtx} />
          <Inventory store={store} state={state} onSelect={showRecipes} onUses={showUses} />
        </div>
        <div class="col col-mid">
          <WarRoom store={store} state={state} />
          <MachinesPanel store={store} state={state} focus={focus} />
          <Workbench store={store} state={state} last={lastCraft} />
        </div>
        <div class="col col-right">
          <GoalsPanel store={store} state={state} pinned={pinned} setPinned={setPinned} onSelect={showRecipes} />
          <RecipeBook store={store} state={state} selected={selected} onSelect={setSelected} usesOf={usesOf} setUsesOf={setUsesOf} focus={focus} />
        </div>
      </main>
      <StatusBar state={state} />
      {setup && (
        <NewGameDialog
          initial={store.options()}
          onClose={store.match.tick > 0 && store.match.winner === null ? () => setSetup(false) : undefined}
          onStart={(o) => {
            if (store.match.tick > 0 && store.match.winner === null && !confirm('Abandon the current match?')) return;
            store.newGame(o);
            setLastCraft(null);
            setSetup(false);
          }}
        />
      )}
      {!setup && store.match.winner !== null && <GameOverDialog match={store.match} onAgain={() => setSetup(true)} />}
    </div>
  );
}
