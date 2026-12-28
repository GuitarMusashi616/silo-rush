import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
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
import type { Online } from './online';
import { ChatDock, ConnectionBanner, OnlineDialog, OnlineResultDialog, RoomDialog } from './OnlineUi';

const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const views = ['Gather', 'Storage', 'Base', 'War', 'Book'] as const;
const HOLD_CLICKS_PER_SECOND = 10;

export function App({ store, online }: { store: GameStore; online: Online }) {
  const state = useStore(store);
  const [ctx, setCtx] = useState<ContextId>('woodcutting');
  const [pinned, setPinned] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [usesOf, setUsesOf] = useState<string | null>(null);
  const [view, setView] = useState<typeof views[number]>('Gather');
  const [goals, setGoals] = useState(false);
  const [settings, setSettings] = useState(false);
  const openBook = () => {
    setGoals(false);
    if (mobile) setView('Book');
    requestAnimationFrame(() => document.querySelector('.book')?.scrollIntoView({ block: 'start' }));
  };
  const showUses = (item: string) => {
    openBook();
    setSelected(item);
    setUsesOf(item);
  };
  const showRecipes = (item: string | null) => {
    openBook();
    setSelected(item);
    setUsesOf(null);
  };
  const [lastCraft, setLastCraft] = useState<LastCraft | null>(null);
  const [setup, setSetup] = useState(store.match.tick === 0);
  const [lobby, setLobby] = useState(!!online.invite || !!online.error);
  const room = store.room;
  const inMatch = store.online;
  /** An online dialog covers the game. */
  const covered = lobby || (!!room && (!inMatch || room.result !== null));
  const closeLobby = () => {
    setLobby(false);
    online.stopBrowsing();
  };
  const duel = inMatch ? room!.duel : null;
  useEffect(() => {
    if (!duel) return;
    setSettings(false);
    setLobby(false);
    setPinned(null);
    setLastCraft(null);
    setView('Gather');
  }, [duel]);

  useEffect(() => initFx(store), [store]);
  useEffect(() => initAudio(store), [store]);

  useLayoutEffect(() => {
    store.paused = setup || settings || lobby;
  }, [store, setup, settings, lobby]);

  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.repeat && !covered && (inMatch || !setup) && store.match.winner === null && !document.querySelector('.slot-pop')) setSettings(v => !v);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [setup, store, covered, inMatch]);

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
    <div class={mobile ? "app mobile" : "app"} data-view={view}>
      <header class="topbar">
        <h1>
          SILO<span>RUSH</span>
        </h1>
        <span class="age">{age}</span>
        <span class="clock" title="Match time">
          ⏱ {fmtTime(state.tick)}
        </span>
        <span class="spacer" />
        {inMatch ? (
          <span class={`net-state ${room!.connected ? '' : 'lost'}`} title={room!.isDirect ? 'Connected directly' : 'Connected through the relay'}>
            <i aria-hidden="true" /> vs {store.rivalName}
          </span>
        ) : (
          <button class="btn small" onClick={() => setLobby(true)}>🌐 Online</button>
        )}
        <button class="btn small" onClick={() => setSettings(true)}>⚙ Menu</button>
      </header>
      <main class="columns">
        <div class="col col-left">
          <GatherPanel mobile={mobile} store={store} state={state} ctx={ctx} setCtx={setCtx} />
          <Inventory store={store} state={state} onSelect={showRecipes} onUses={showUses} />
        </div>
        <div class="col col-mid">
          <WarRoom store={store} state={state} />
          <MachinesPanel mobile={mobile} store={store} state={state} focus={focus} />
          {!mobile && <Workbench store={store} state={state} last={lastCraft} />}
        </div>
        <div class="col col-right">
          <nav class="book-switch">
            <button class={goals ? 'tab' : 'tab active'} onClick={() => setGoals(false)}>Recipes</button>
            <button class={goals ? 'tab active' : 'tab'} onClick={() => setGoals(true)}>Goals · {GOALS.filter(g => state.splits[g.id] !== undefined).length}/{GOALS.length}</button>
          </nav>
          {goals && <GoalsPanel store={store} state={state} pinned={pinned} setPinned={setPinned} onSelect={showRecipes} />}
          <div hidden={goals}>
            <RecipeBook store={store} state={state} selected={selected} onSelect={setSelected} usesOf={usesOf} setUsesOf={setUsesOf} focus={focus} />
            {mobile && <Workbench store={store} state={state} last={lastCraft} />}
          </div>
        </div>
      </main>
      <StatusBar state={state} />
      {mobile && <nav class="view-nav" aria-label="Game views">
        {views.map(v => <button key={v} aria-pressed={v === view} onClick={() => { setView(v); document.querySelector(".columns")?.scrollTo(0, 0); }}>{v}</button>)}
      </nav>}
      {settings && <div class="modal-backdrop">
        <div class="modal settings" role="dialog" aria-modal="true" aria-label="Settings">
          <h2>{inMatch ? 'Menu' : 'Paused'}</h2>
          {inMatch && <p class="muted small">The match keeps running.</p>}
          <h3>Sound & music</h3>
          <AudioControls />
          <div class="modal-actions">
            {inMatch
              ? <button class="btn" onClick={() => { if (confirm('Give up this match?')) { setSettings(false); room!.surrender(); } }}>Surrender</button>
              : <button class="btn" onClick={() => { setSettings(false); setSetup(true); }}>New game</button>}
            <button class="btn primary" autoFocus onClick={() => setSettings(false)}>Resume</button>
          </div>
        </div>
      </div>}
      {inMatch && <ConnectionBanner room={room!} />}
      {inMatch && room!.result === null && <ChatDock key={room!.code} room={room!} />}
      {room && inMatch && room.result && <OnlineResultDialog store={store} room={room} onLeave={() => online.leave()} />}
      {room && !inMatch && <RoomDialog online={online} room={room} onLeave={() => { online.leave(); setLobby(true); }} />}
      {lobby && !room && <OnlineDialog online={online} onClose={closeLobby} />}
      {setup && !covered && !inMatch && (
        <NewGameDialog
          initial={store.options()}
          onOnline={() => setLobby(true)}
          onClose={store.match.tick > 0 && store.match.winner === null ? () => setSetup(false) : undefined}
          onStart={(o) => {
            if (store.match.tick > 0 && store.match.winner === null && !confirm('Abandon the current match?')) return;
            store.newGame(o);
            setView('Gather');
            setPinned(null);
            setLastCraft(null);
            setSetup(false);
          }}
        />
      )}
      {!setup && !room && !lobby && store.match.winner !== null && <GameOverDialog match={store.match} onAgain={() => setSetup(true)} />}
    </div>
  );
}
