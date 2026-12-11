import { BALANCE } from '../data/balance';
import { COMBAT } from '../data/combat';
import { getItem } from '../data/items';
import { getMachine, MACHINES } from '../data/machines';
import { MACHINE_RECIPE_BY_ID } from '../core/crafting';
import { findRecipe, isDay, opTime, slotFor, slotUsage } from '../core/machines';
import type { GameState, MachineInstance } from '../core/state';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Bar, Icon, Panel } from './common';
import { dragged, dropped } from './drag';
import { fmt } from './format';
import type { GameStore } from './store';

const PROCESS_RECIPE = (id: string) => MACHINE_RECIPE_BY_ID.get(id);

const SLOT_ORDER: Record<'input' | 'fuel' | 'infuse', number> = { input: 0, infuse: 1, fuel: 2 };
const SLOT_LABEL: Record<'input' | 'fuel' | 'infuse', string> = { input: 'Process', infuse: 'Infuse', fuel: 'Fuel' };

/** Every item in storage that fits the machine, grouped by slot, with search. */
function LoadPicker({
  m,
  options,
  onPick,
  onOne,
  onClose,
}: {
  m: MachineInstance;
  options: Array<[string, number]>;
  onPick: (id: string) => void;
  onOne: (id: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input, button')?.focus();
  }, []);
  const s = q.trim().toLowerCase();
  const list = s ? options.filter(([id]) => getItem(id).name.toLowerCase().includes(s)) : options;
  const groups = (['input', 'infuse', 'fuel'] as const)
    .map((slot) => [slot, list.filter(([id]) => slotFor(m, id) === slot)] as const)
    .filter(([, items]) => items.length > 0);
  return (
    <div class="load-picker" ref={ref} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      {options.length > 8 && (
        <input class="search" type="search" placeholder="Find an item…" value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Find an item to load" />
      )}
      {groups.map(([slot, items]) => (
        <div key={slot} class="pick-group">
          <div class="muted tiny">{SLOT_LABEL[slot]}</div>
          {items.map(([id, n]) => (
            <div key={id} class="pick-row">
              <button class="pick" title={`Load as many ${getItem(id).name} as fit`} onClick={() => onPick(id)}>
                <Icon item={id} size={18} />
                <span class="pick-name">{getItem(id).name}</span>
                <span class="muted tiny">{fmt(n)}</span>
              </button>
              <button class="btn tiny one" title={`Load just 1 ${getItem(id).name}`} aria-label={`Load 1 ${getItem(id).name}`} onClick={() => onOne(id)}>
                +1
              </button>
            </div>
          ))}
        </div>
      ))}
      {groups.length === 0 && <p class="muted tiny">No match.</p>}
    </div>
  );
}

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

export function MachinesPanel({ store, state }: { store: GameStore; state: GameState }) {
  const placeable = Object.entries(state.inv).filter(([id, n]) => n > 0 && MACHINES.has(id));
  return (
    <Panel title="Base" class="machines">
      {placeable.length > 0 && (
        <div class="place-row">
          <span class="muted small">Ready to place:</span>
          {placeable.map(([id, n]) => (
            <button key={id} class="btn small place" onClick={() => store.dispatch({ t: 'place', item: id })}>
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
            <MachineCard key={m.uid} store={store} state={state} m={m} />
          ))}
        </div>
      )}
    </Panel>
  );
}

function MachineCard({ store, state, m }: { store: GameStore; state: GameState; m: MachineInstance }) {
  const def = getMachine(m.item)!;
  const [label, tone] = STATUS[m.status];
  const [picking, setPicking] = useState(false);
  const [drop, setDrop] = useState<'' | 'ok' | 'bad'>('');
  // Everything in storage that fits this machine: its current input first, then
  // inputs before infuse and fuel, then bigger stacks.
  const options = Object.entries(state.inv)
    .filter(([id, n]) => n > 0 && slotFor(m, id) !== null)
    .sort(
      ([a, na], [b, nb]) =>
        Number(b === m.feedItem) - Number(a === m.feedItem) || SLOT_ORDER[slotFor(m, a)!] - SLOT_ORDER[slotFor(m, b)!] || nb - na,
    );
  const quick = options.slice(0, 5);
  const loadAll = (item: string) => store.dispatch({ t: 'load', uid: m.uid, item, n: BALANCE.queuePerSlot * Math.max(1, def.slots) });
  const loadOne = (item: string) => store.dispatch({ t: 'load', uid: m.uid, item, n: 1 });

  return (
    <article
      class={`machine kind-${def.kind} ${drop ? `drop-${drop}` : ''}`}
      data-machine={m.uid}
      onDragOver={(e) => {
        const item = dragged(e);
        if (!item) return;
        e.preventDefault();
        setDrop(slotFor(m, item) ? 'ok' : 'bad');
      }}
      onDragLeave={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDrop('');
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrop('');
        const item = dropped(e);
        if (item) loadAll(item);
      }}
    >
      <header class="machine-head">
        <Icon item={m.item} size={26} />
        <span class="machine-name">{getItem(m.item).name}</span>
        {def.kind !== 'storage' && def.kind !== 'logistics' && <span class={`status ${tone}`}>{label}</span>}
        <button class="x" title="Pick up (returns items to storage)" onClick={() => store.dispatch({ t: 'pickup', uid: m.uid })}>
          ✕
        </button>
      </header>

      {def.kind === 'processor' && <ProcessorBody store={store} state={state} m={m} />}
      {def.kind === 'generator' && <GeneratorBody store={store} state={state} m={m} />}
      {def.kind === 'defense' && <DefenseBody state={state} m={m} />}
      {def.kind === 'storage' && <p class="small">Stores {fmt(def.capacity ?? 0)} J for the grid.</p>}
      {def.kind === 'logistics' && <p class="small">Auto-feed is on for the base: machines pull their inputs from storage.</p>}

      {options.length > 0 && (
        <div class="load-row">
          <span class="muted small">Load:</span>
          {quick.map(([id, n]) => (
            <button
              key={id}
              class="load-btn"
              title={`${getItem(id).name} (${slotFor(m, id)}) · click: load a stack · right-click or Shift-click: load 1`}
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
          <button
            class={`load-btn more ${picking ? 'active' : ''}`}
            aria-expanded={picking}
            title={`Choose from everything that fits (${options.length})`}
            onClick={() => setPicking(!picking)}
          >
            ＋{options.length > quick.length ? <span class="count">{options.length}</span> : null}
          </button>
        </div>
      )}
      {picking && options.length > 0 && (
        <LoadPicker
          m={m}
          options={options}
          onPick={(id) => {
            loadAll(id);
            setPicking(false);
          }}
          onOne={loadOne}
          onClose={() => setPicking(false)}
        />
      )}
      {options.length === 0 && (def.kind === 'processor' || def.burnsFuel || def.genKind === 'burn' || def.genKind === 'bio') && (
        <p class="muted tiny">Nothing in storage fits. Drag items here from Storage to load them.</p>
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
  const shown = m.input?.item ?? m.slots.find((s) => s.item)?.item ?? m.feedItem;
  const running = m.slots.find((s) => s.recipe)?.recipe;
  const recipe = (running ? PROCESS_RECIPE(running) : undefined) ?? (shown ? findRecipe(def, shown, m.infuse?.type) : undefined);
  const working = m.slots.filter((s) => s.item).length;
  const secs = opTime(def, m) / 1000 / BALANCE.ticksPerSecond;
  return (
    <>
      <div class="flow">
        {m.input || working > 0 ? (
          <button
            class="flow-in unloadable"
            title={`Unload ${getItem(m.input?.item ?? m.slots.find((s) => s.item)!.item!).name} back to storage (cancels the current operation)`}
            onClick={() => store.dispatch({ t: 'unload', uid: m.uid, slot: 'input' })}
          >
            <Icon item={m.input?.item ?? m.slots.find((s) => s.item)!.item!} size={24} />
            <span class="count">{(m.input?.n ?? 0) + working}</span>
            <span class="unload-hint" aria-hidden="true">⏏</span>
          </button>
        ) : (
          <div class="flow-in">
            <span class="muted small">empty</span>
          </div>
        )}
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
          <FuelStack store={store} m={m} empty="no fuel" />
        </div>
      )}
      {def.process === 'infusing' && (
        <div class="sub-row">
          <span class="small">{m.infuse ? m.infuse.type : 'infuse'}</span>
          <Bar value={m.infuse?.amount ?? 0} max={BALANCE.infuseCapacity} kind={`infuse-${m.infuse?.type ?? 'none'}`} label={`${m.infuse?.amount ?? 0}`} />
        </div>
      )}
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
          <FuelStack store={store} m={m} empty={def.genKind === 'bio' ? 'needs bio fuel' : 'needs fuel'} />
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

function FuelStack({ store, m, empty }: { store: GameStore; m: MachineInstance; empty: string }) {
  if (!m.fuel) {
    return m.burnLeft > 0 ? (
      <span class="muted small" title="The last piece of fuel is burning; it can't be taken back out">
        last piece burning
      </span>
    ) : (
      <span class="muted small">{empty}</span>
    );
  }
  const name = getItem(m.fuel.item).name;
  return (
    <span class="fuel-slot">
      <span class="fuel-count" title={`${m.fuel.n} ${name} waiting to burn`}>
        <Icon item={m.fuel.item} size={16} /> {m.fuel.n}
      </span>
      <button
        class="btn tiny eject"
        title={`Take the ${m.fuel.n} ${name} back to storage (the piece already burning stays lit)`}
        onClick={() => store.dispatch({ t: 'unload', uid: m.uid, slot: 'fuel' })}
      >
        ⏏ Eject
      </button>
    </span>
  );
}
