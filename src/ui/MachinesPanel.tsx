import { BALANCE } from '../data/balance';
import { COMBAT } from '../data/combat';
import { getItem } from '../data/items';
import { getMachine, MACHINES } from '../data/machines';
import { MACHINE_RECIPE_BY_ID } from '../core/crafting';
import { findRecipe, infuseSources, isDay, opTime, slotFor, slotUsage } from '../core/machines';
import type { GameState, MachineInstance } from '../core/state';
import type { MachineDef, MachineRecipe } from '../core/types';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Bar, Icon, infuseFrom, Panel } from './common';
import { dragged, dropped, endDrag, MACHINE_TYPE, startDrag, startMove } from './drag';
import { AnvilBody, EnchanterBody, GrindstoneBody } from './Tables';

/** Blocks with no running status to show. */
const QUIET = new Set<MachineDef['kind']>(['storage', 'logistics', 'enchanter', 'anvil', 'grindstone']);
import { fmt } from './format';
import type { GameStore } from './store';

const PROCESS_RECIPE = (id: string) => MACHINE_RECIPE_BY_ID.get(id);

const ORE_BONUS: Record<string, number> = { iron_ore: 60, osmium_ore: 60, copper_ore: 50, tin_ore: 50, gold_ore: 30 };
const FUEL_SCORE: Record<string, number> = { coal: 500, charcoal: 480, planks: 150, log: 140, stick: 60, sapling: 20 };

/** How worth suggesting an item is for a machine. Below 100 = junk, only in the full list. */
function loadScore(m: MachineInstance, def: MachineDef, id: string, focus: Set<string>): number {
  const slot = slotFor(m, id);
  const item = getItem(id);
  if (slot === 'fuel') return def.genKind === 'bio' ? 500 : (FUEL_SCORE[id] ?? 40);
  if (slot === 'infuse') {
    const feed = m.input?.item ?? m.feedItem;
    const wanted = feed ? findRecipe(def, feed)?.infuse?.type : undefined;
    return item.infuse?.type === wanted ? 800 : 300;
  }
  const recipe = findRecipe(def, id, m.infuse?.type);
  let score = recipe && focus.has(recipe.out.item) ? 1000 : 0;
  if (item.category === 'ore') score += 600 + (ORE_BONUS[id] ?? 20);
  else if (item.category === 'dust') score += 400;
  else if (def.process !== 'smelting') score += 300; // every Mekanism recipe input has a purpose
  else score += 50; // cobblestone, sand, logs...: fine to smelt, not worth a button
  return score;
}
type SlotName = 'input' | 'fuel' | 'infuse';

/**
 * A machine slot you click to fill: a menu of everything in storage that fits
 * it (click a row: load all; ½: load half of what's left), plus taking out
 * what's there. It closes as soon as you pick.
 */
function SlotMenu({
  store,
  state,
  m,
  slot,
  filled,
  class: cls,
  children,
}: {
  store: GameStore;
  state: GameState;
  m: MachineInstance;
  slot: SlotName;
  filled: boolean;
  class?: string;
  children: ComponentChildren;
}) {
  const def = getMachine(m.item)!;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const options = Object.entries(state.inv)
    .filter(([id, n]) => n > 0 && slotFor(m, id) === slot)
    .sort((a, b) => loadScore(m, def, b[0], NO_FOCUS) - loadScore(m, def, a[0], NO_FOCUS) || getItem(a[0]).name.localeCompare(getItem(b[0]).name));
  const all = slot === 'infuse' ? 64 : BALANCE.queuePerSlot * Math.max(1, def.slots);
  const load = (item: string, n: number) => {
    store.dispatch({ t: 'load', uid: m.uid, item, n, slot });
    setOpen(false);
  };
  return (
    <span class={`slot-menu ${cls ?? ''}`} ref={ref}>
      <button class={`slot-btn ${open ? 'active' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {children}
      </button>
      {open && (
        <div class="slot-pop" role="menu">
          {options.map(([id, n]) => (
            <div key={id} class="pick-row">
              <button class="pick" role="menuitem" onClick={() => load(id, all)}>
                <Icon item={id} size={18} title="" />
                <span class="pick-name">{getItem(id).name}</span>
                <span class="muted tiny">{fmt(n)}</span>
              </button>
              <button class="btn tiny one" role="menuitem" aria-label={`Load half the ${getItem(id).name}`} onClick={() => load(id, Math.max(1, Math.floor(n / 2)))}>
                ½
              </button>
            </div>
          ))}
          {options.length === 0 && !filled && <p class="muted tiny">Nothing in storage fits.</p>}
          {filled && (
            <button
              class="pick take-out"
              role="menuitem"
              onClick={() => {
                store.dispatch({ t: 'unload', uid: m.uid, slot });
                setOpen(false);
              }}
            >
              ⏏ Take out
            </button>
          )}
        </div>
      )}
    </span>
  );
}
const NO_FOCUS = new Set<string>();

const STATUS: Record<MachineInstance['status'], [string, string]> = {
  idle: ['Idle', 'idle'],
  running: ['Running', 'ok'],
  'no-power': ['No power', 'bad'],
  'no-fuel': ['No fuel', 'bad'],
  'no-infuse': ['Needs infuse', 'warn'],
  'no-input': ['Empty', 'idle'],
  charging: ['Charging', 'warn'],
  ready: ['Ready', 'ok'],
  offline: ['Offline', 'bad'],
};

export function MachinesPanel({ store, state, focus }: { store: GameStore; state: GameState; focus: Set<string> }) {
  const placeable = Object.entries(state.inv).filter(([id, n]) => n > 0 && MACHINES.has(id));
  const [over, setOver] = useState(false);
  // Dropping a machine (from Storage) or a moved card anywhere else in the base puts it at the end.
  const accepts = (e: DragEvent) => {
    const item = dragged(e);
    return (item && MACHINES.has(item)) || e.dataTransfer?.types.includes(MACHINE_TYPE);
  };
  return (
    <Panel title="Base" class="machines">
      <div
        class={`base-drop ${over ? 'over' : ''}`}
        onDragOver={(e) => {
          if (!accepts(e)) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver(false);
        }}
        onDrop={(e) => {
          setOver(false);
          const moving = e.dataTransfer?.getData(MACHINE_TYPE);
          if (moving) {
            e.preventDefault();
            store.dispatch({ t: 'move', uid: Number(moving), before: null });
            return;
          }
          const item = dropped(e);
          if (item && MACHINES.has(item)) {
            e.preventDefault();
            store.dispatch({ t: 'place', item });
          }
        }}
      >
      {placeable.length > 0 && (
        <div class="place-row">
          <span class="muted small">Ready to place:</span>
          {placeable.map(([id, n]) => (
            <button
              key={id}
              class="btn small place"
              title="Click to place, or drag it to where you want it in the base"
              draggable
              onDragStart={(e) => startDrag(e, id)}
              onDragEnd={endDrag}
              onClick={() => store.dispatch({ t: 'place', item: id })}
            >
              <Icon item={id} size={18} /> {getItem(id).name} {n > 1 ? `×${n}` : ''}
            </button>
          ))}
        </div>
      )}
      {state.machines.length === 0 ? (
        <div class="empty-base">
          <p>No machines yet.</p>
          <p class="muted">
            Craft a <b>Furnace</b> (8 cobblestone, needs a Crafting Table) to start smelting. Later: Mekanism machines, generators and
            energy cubes.
          </p>
        </div>
      ) : (
        <div class="machine-grid">
          {state.machines.map((m) => (
            <MachineCard key={m.uid} store={store} state={state} m={m} focus={focus} />
          ))}
        </div>
      )}
      </div>
    </Panel>
  );
}

function MachineCard({ store, state, m, focus }: { store: GameStore; state: GameState; m: MachineInstance; focus: Set<string> }) {
  const def = getMachine(m.item)!;
  const [label, tone] = STATUS[m.status];
  const [drop, setDrop] = useState<'' | 'ok' | 'half' | 'bad' | 'before'>('');
  // Everything in storage that fits this machine, most useful first. The order
  // never depends on stack sizes or what was loaded last, so buttons don't jump.
  const options = Object.entries(state.inv)
    .filter(([id, n]) => n > 0 && slotFor(m, id) !== null)
    .map(([id, n]) => ({ id, n, slot: slotFor(m, id)!, score: loadScore(m, def, id, focus) }))
    .sort((a, b) => b.score - a.score || getItem(a.id).name.localeCompare(getItem(b.id).name))
    .map((o) => [o.id, o.n, o.slot, o.score] as const);
  // Suggestions: the best few inputs plus the best fuel/infuse, skipping junk.
  const burns = def.burnsFuel || def.genKind === 'burn' || def.genKind === 'bio' || def.process === 'infusing';
  const useful = options.filter(([, , , score]) => score >= 100);
  const quickInputs = useful.filter(([, , slot]) => slot === 'input').slice(0, burns ? 3 : 5);
  const quickExtra = useful.filter(([, , slot]) => slot !== 'input').slice(0, burns ? 2 : 0);
  const quick = [...quickInputs, ...quickExtra].map(([id, n]) => [id, n] as [string, number]);
  const loadAll = (item: string) => store.dispatch({ t: 'load', uid: m.uid, item, n: BALANCE.queuePerSlot * Math.max(1, def.slots) });
  const loadOne = (item: string) => store.dispatch({ t: 'load', uid: m.uid, item, n: 1 });

  return (
    <article
      class={`machine kind-${def.kind} tone-${QUIET.has(def.kind) ? 'none' : tone} ${drop ? `drop-${drop}` : ''}`}
      data-machine={m.uid}
      onDragOver={(e) => {
        if (e.dataTransfer?.types.includes(MACHINE_TYPE)) {
          e.preventDefault();
          e.stopPropagation();
          setDrop('before');
          return;
        }
        const item = dragged(e);
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        // A machine from Storage is placed in front of this one; anything else is loaded into it.
        setDrop(slotFor(m, item) ? (e.shiftKey ? 'half' : 'ok') : MACHINES.has(item) ? 'before' : 'bad');
      }}
      onDragLeave={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDrop('');
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDrop('');
        const moving = e.dataTransfer?.getData(MACHINE_TYPE);
        if (moving) {
          store.dispatch({ t: 'move', uid: Number(moving), before: m.uid });
          return;
        }
        const item = dropped(e);
        if (!item) return;
        if (!slotFor(m, item) && MACHINES.has(item)) {
          store.dispatch({ t: 'place', item, before: m.uid });
          return;
        }
        // Shift while dropping = half the stack (at least 1).
        if (e.shiftKey) store.dispatch({ t: 'load', uid: m.uid, item, n: Math.max(1, Math.floor((state.inv[item] ?? 0) / 2)) });
        else loadAll(item);
      }}
    >
      <header class="machine-head">
        <span
          class="grip"
          draggable
          role="img"
          aria-label={`Drag to move the ${getItem(m.item).name}`}
          title="Drag to move this machine"
          onDragStart={(e) => {
            startMove(e, m.uid);
            (e.currentTarget.closest('.machine') as HTMLElement | null)?.classList.add('moving');
          }}
          onDragEnd={(e) => (e.currentTarget.closest('.machine') as HTMLElement | null)?.classList.remove('moving')}
        >
          ⠿
        </span>
        <Icon item={m.item} size={26} />
        <span class="machine-name">{getItem(m.item).name}</span>
        {!QUIET.has(def.kind) && <span class={`status ${tone}`}>{label}</span>}
        <button class="x" title="Pick up (returns items to storage)" onClick={() => store.dispatch({ t: 'pickup', uid: m.uid })}>
          ✕
        </button>
      </header>
      <ActivityBar m={m} def={def} />

      {def.kind === 'processor' && <ProcessorBody store={store} state={state} m={m} />}
      {def.kind === 'generator' && <GeneratorBody store={store} state={state} m={m} />}
      {def.kind === 'defense' && <DefenseBody state={state} m={m} />}
      {def.kind === 'storage' && <p class="small">Stores {fmt(def.capacity ?? 0)} J for the grid.</p>}
      {def.kind === 'logistics' && <p class="small">Auto-feed is on for the base: machines pull their inputs from storage.</p>}
      {def.kind === 'enchanter' && <EnchanterBody store={store} state={state} m={m} />}
      {def.kind === 'anvil' && <AnvilBody store={store} state={state} />}
      {def.kind === 'grindstone' && <GrindstoneBody store={store} state={state} />}

      {quick.length > 0 && (
        <div class="load-row">
          <span class="muted small">Load:</span>
          {quick.map(([id, n]) => (
            <button
              key={id}
              class="load-btn"
              title={`${getItem(id).name} (${slotFor(m, id)})`}
              onClick={(e) => ((e as MouseEvent).shiftKey ? loadOne(id) : loadAll(id))}
              onContextMenu={(e) => {
                e.preventDefault();
                loadOne(id);
              }}
            >
              <Icon item={id} size={18} />
              <span class="count">{fmt(n)}</span>
            </button>
          ))}
        </div>
      )}

      {def.kind === 'processor' && (
        <footer class="machine-foot">
          {state.unlocks['autofeed'] && (
            <label class="toggle">
              <input type="checkbox" checked={m.autoFeed} onChange={(e) => store.dispatch({ t: 'autofeed', uid: m.uid, on: e.currentTarget.checked })} />
              Auto-feed
            </label>
          )}
          {def.usage > 0 && (
            <>
              <button
                class="btn tiny"
                disabled={!state.inv['speed_upgrade'] || m.speed >= BALANCE.maxUpgrades}
                title="Speed upgrade: faster, but uses more power"
                onClick={() => store.dispatch({ t: 'upgrade', uid: m.uid, kind: 'speed' })}
              >
                ⏩ {m.speed}/8
              </button>
              <button
                class="btn tiny"
                disabled={!state.inv['energy_upgrade'] || m.energy >= BALANCE.maxUpgrades}
                title="Energy upgrade: uses less power"
                onClick={() => store.dispatch({ t: 'upgrade', uid: m.uid, kind: 'energy' })}
              >
                🔋 {m.energy}/8
              </button>
            </>
          )}
        </footer>
      )}
    </article>
  );
}

function ProcessorBody({ store, state, m }: { store: GameStore; state: GameState; m: MachineInstance }) {
  const def = getMachine(m.item)!;
  // Only show an output while something is loaded: an empty machine has an empty output.
  const shown = m.input?.item ?? m.slots.find((s) => s.item)?.item;
  const running = m.slots.find((s) => s.recipe)?.recipe;
  const recipe = (running ? PROCESS_RECIPE(running) : undefined) ?? (shown ? findRecipe(def, shown, m.infuse?.type) : undefined);
  const working = m.slots.filter((s) => s.item).length;
  const secs = opTime(def, m) / 1000 / BALANCE.ticksPerSecond;
  return (
    <>
      <div class="flow">
        <SlotMenu store={store} state={state} m={m} slot="input" filled={!!m.input || working > 0} class="flow-in">
          {m.input || working > 0 ? (
            <>
              <Icon item={m.input?.item ?? m.slots.find((s) => s.item)!.item!} size={24} title="" />
              <span class="count">{(m.input?.n ?? 0) + working}</span>
            </>
          ) : (
            <span class="muted small">empty</span>
          )}
        </SlotMenu>
        <div class="flow-slots">
          {m.slots.map((s, i) => (
            <Bar key={i} value={s.progress} max={s.required || 1} kind={s.item ? 'work' : 'empty'} />
          ))}
          <span class="muted tiny">
            {secs.toFixed(1)}s/op{def.slots > 1 ? ` ×${def.slots}` : ''}
          </span>
        </div>
        <div class="flow-out" title="Finished items go straight to storage">
          {recipe ? (
            <>
              <Icon item={recipe.out.item} size={24} />
              <span class="count">×{recipe.out.n}</span>
            </>
          ) : (
            <span class="muted small">—</span>
          )}
          <span class="to-storage">to storage</span>
        </div>
      </div>
      {def.burnsFuel && (
        <div class="sub-row">
          <span title="Fuel" aria-hidden="true">🔥</span>
          <Bar value={m.burnLeft} max={m.burnTotal || 1} kind="fuel" />
          <FuelStack store={store} state={state} m={m} empty="no fuel" />
        </div>
      )}
      {def.process === 'infusing' && <InfuseRow store={store} state={state} m={m} />}
      {def.usage > 0 && (
        <div class="muted tiny">
          ⚡ {working > 0 ? `${fmt(working * slotUsage(def, m))} J/t` : `${fmt(slotUsage(def, m))} J/t per op`}
          {state.power.ratio < 1000 && working > 0 ? ` · brownout ${Math.round(state.power.ratio / 10)}%` : ''}
          {m.made > 0 ? ` · made ${fmt(m.made)}` : ''}
        </div>
      )}
      {def.usage === 0 && m.made > 0 && <div class="muted tiny">made {fmt(m.made)}</div>}
    </>
  );
}

function GeneratorBody({ store, state, m }: { store: GameStore; state: GameState; m: MachineInstance }) {
  const def = getMachine(m.item)!;
  let now = 0;
  if (m.status === 'running') {
    if (def.genKind === 'solar') now = isDay(state.tick) ? (def.generates ?? 0) : 0;
    else now = def.generates ?? 0;
  }
  return (
    <>
      <div class="gen-out">
        <span class="big">{def.genKind === 'wind' ? '≈' : ''}{fmt(now)}</span> J/t
        <span class="muted small"> (max {fmt(def.generates ?? 0)})</span>
      </div>
      {(def.genKind === 'burn' || def.genKind === 'bio') && (
        <div class="sub-row">
          <span aria-hidden="true">🔥</span>
          <Bar value={m.burnLeft} max={m.burnTotal || 1} kind="fuel" />
          <FuelStack store={store} state={state} m={m} empty={def.genKind === 'bio' ? 'needs bio fuel' : 'needs fuel'} />
        </div>
      )}
      {def.genKind === 'solar' && <div class="muted small">{isDay(state.tick) ? '☀ Daytime' : '☾ Night: no output'}</div>}
    </>
  );
}

function DefenseBody({ state, m }: { state: GameState; m: MachineInstance }) {
  const def = getMachine(m.item)!;
  switch (def.defense) {
    case 'radar':
      return (
        <p class="small">
          Spots incoming missiles {COMBAT.radarRange} blocks out and cues anti-ballistic missiles. Needs a steady {def.usage} J/t.
        </p>
      );
    case 'emp':
      return (
        <>
          <div class="sub-row">
            <span aria-hidden="true">⚡</span>
            <Bar value={m.charge} max={def.capacity ?? 1} kind="energy" label={`${fmt(m.charge)} / ${fmt(def.capacity ?? 0)} J`} />
          </div>
          <p class="muted tiny">
            When full, fires by itself and destroys every missile within {COMBAT.empRadius} blocks. Charges at up to {fmt(def.usage)} J/t.
          </p>
        </>
      );
    case 'deriver':
      return (
        <p class="small">
          Turns {fmt(def.usage)} J/t into {COMBAT.deriverOutput} fortron/t for the forcefield
          {state.machines.some((x) => x.item === 'forcefield_projector') ? '.' : '. Needs a Force Field Projector.'}
        </p>
      );
    default:
      return (
        <>
          <div class="sub-row">
            <span aria-hidden="true">🛡</span>
            <Bar value={state.shield.fortron} max={state.shield.capacity || 1} kind="shield" label={`${fmt(state.shield.fortron)} fortron`} />
          </div>
          <p class="muted tiny">
            {def.defense === 'projector'
              ? `Projects the shield: each ${COMBAT.fortronPerHp} fortron absorbs 1 HP of blast damage. Adds ${fmt(def.capacity ?? 0)} capacity.`
              : `Adds ${fmt(def.capacity ?? 0)} fortron capacity.`}
            {!state.machines.some((x) => x.item === 'coercion_deriver') && ' Needs a Coercion Deriver to fill it.'}
          </p>
        </>
      );
  }
}

function FuelStack({ store, state, m, empty }: { store: GameStore; state: GameState; m: MachineInstance; empty: string }) {
  return (
    <SlotMenu store={store} state={state} m={m} slot="fuel" filled={!!m.fuel} class="fuel-slot">
      {m.fuel ? (
        <span class="fuel-count">
          <Icon item={m.fuel.item} size={16} title="" /> {m.fuel.n}
        </span>
      ) : (
        <span class="muted small">{m.burnLeft > 0 ? 'last piece burning' : empty}</span>
      )}
    </SlotMenu>
  );
}

/** The infuser's infuse tank: what it holds, a Dump button, and what the current input needs. */
function InfuseRow({ store, state, m }: { store: GameStore; state: GameState; m: MachineInstance }) {
  const def = getMachine(m.item)!;
  const feed = m.input?.item ?? m.slots.find((s) => s.item)?.item ?? null;
  // What the loaded item could be infused with; the first is what the machine will pick.
  const options = feed ? [findRecipe(def, feed, m.infuse?.type), findRecipe(def, feed)].filter((r): r is MachineRecipe => !!r?.infuse) : [];
  const need = options[0]?.infuse;
  const holds = m.infuse && m.infuse.amount > 0 ? m.infuse : null;
  const short = need && (!holds || holds.type !== need.type || holds.amount < need.amount);
  const src = holds ? infuseSources(holds.type)[0] : undefined;
  const back = src && holds ? Math.floor(holds.amount / src.amount) : 0;
  const loadable = need ? infuseSources(need.type).filter((s) => (state.inv[s.item] ?? 0) > 0) : [];
  return (
    <>
      <div class="sub-row">
        <SlotMenu store={store} state={state} m={m} slot="infuse" filled={!!holds} class="infuse-slot">
          <span class="small" title={holds ? `${holds.type}, from ${infuseFrom(holds.type)}${back > 0 ? ` · taking out returns ${back} ${getItem(src!.item).name}` : ''}` : 'Infuse tank'}>
            {holds ? holds.type : 'infuse'}
          </span>
        </SlotMenu>
        <Bar value={holds?.amount ?? 0} max={BALANCE.infuseCapacity} kind={`infuse-${holds?.type ?? 'none'}`} label={`${holds?.amount ?? 0}`} />
      </div>
      {short && need && (
        <div class="infuse-need">
          <span class="need tiny">
            {getItem(feed!).name} needs {need.type}
            {holds && holds.type !== need.type ? ` (tank holds ${holds.type}: dump it first)` : ''}: load {infuseFrom(need.type)}
          </span>
          {(!holds || holds.type === need.type) &&
            loadable.slice(0, 2).map((s) => (
              <button
                key={s.item}
                class="load-btn"
                title={`Load ${getItem(s.item).name} as ${need.type}`}
                onClick={() => store.dispatch({ t: 'load', uid: m.uid, item: s.item, n: 16, slot: 'infuse' })}
              >
                <Icon item={s.item} size={18} />
                <span class="count">{fmt(state.inv[s.item] ?? 0)}</span>
              </button>
            ))}
        </div>
      )}
    </>
  );
}

/** A strip under the machine's name: moving green while it works, red or grey when it has stopped. */
function ActivityBar({ m, def }: { m: MachineInstance; def: MachineDef }) {
  if (QUIET.has(def.kind)) return null;
  const [label, tone] = STATUS[m.status];
  const on = m.status === 'running' || m.status === 'charging' || m.status === 'ready';
  let frac = 1;
  if (def.kind === 'processor') frac = Math.max(0, ...m.slots.map((s) => (s.required ? s.progress / s.required : 0)));
  else if (def.kind === 'generator' && (def.genKind === 'burn' || def.genKind === 'bio')) frac = m.burnTotal ? m.burnLeft / m.burnTotal : 0;
  else if (def.kind === 'defense' && def.capacity) frac = def.defense === 'emp' ? m.charge / def.capacity : 1;
  const pct = Math.round(Math.min(1, Math.max(0, frac)) * 100);
  return (
    <div
      class={`activity ${on ? 'on' : 'off'} tone-${tone}`}
      role="progressbar"
      aria-label={`${getItem(m.item).name}: ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={on ? pct : 0}
      title={on ? `${label} · ${pct}%` : `Stopped: ${label}`}
    >
      <div class="activity-fill" style={{ width: on ? `${Math.max(pct, 4)}%` : '100%' }} />
    </div>
  );
}
