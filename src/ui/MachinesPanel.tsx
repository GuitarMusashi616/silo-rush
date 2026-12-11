import { BALANCE } from '../data/balance';
import { COMBAT } from '../data/combat';
import { getItem } from '../data/items';
import { getMachine, MACHINES } from '../data/machines';
import { findRecipe, isDay, opTime, slotFor, slotUsage } from '../core/machines';
import type { GameState, MachineInstance } from '../core/state';
import { Bar, Icon, Panel } from './common';
import { fmt } from './format';
import type { GameStore } from './store';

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
  const options = Object.entries(state.inv)
    .filter(([id, n]) => n > 0 && slotFor(m, id) !== null)
    .sort(([a, na], [b, nb]) => Number(b === m.feedItem) - Number(a === m.feedItem) || nb - na)
    .slice(0, 6);

  return (
    <article class={`machine kind-${def.kind}`} data-machine={m.uid}>
      <header class="machine-head">
        <Icon item={m.item} size={26} />
        <span class="machine-name">{getItem(m.item).name}</span>
        {def.kind !== 'storage' && def.kind !== 'logistics' && <span class={`status ${tone}`}>{label}</span>}
        <button class="x" title="Pick up (returns items to storage)" onClick={() => store.dispatch({ t: 'pickup', uid: m.uid })}>
          ✕
        </button>
      </header>

      {def.kind === 'processor' && <ProcessorBody state={state} m={m} />}
      {def.kind === 'generator' && <GeneratorBody state={state} m={m} />}
      {def.kind === 'defense' && <DefenseBody state={state} m={m} />}
      {def.kind === 'storage' && <p class="small">Stores {fmt(def.capacity ?? 0)} J for the grid.</p>}
      {def.kind === 'logistics' && <p class="small">Auto-feed is on for the base: machines pull their inputs from storage.</p>}

      {options.length > 0 && (
        <div class="load-row">
          <span class="muted small">Load:</span>
          {options.map(([id, n]) => (
            <button
              key={id}
              class="load-btn"
              title={`Load ${getItem(id).name} (${slotFor(m, id)})`}
              onClick={() => store.dispatch({ t: 'load', uid: m.uid, item: id, n: BALANCE.queuePerSlot * Math.max(1, def.slots) })}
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

function ProcessorBody({ state, m }: { state: GameState; m: MachineInstance }) {
  const def = getMachine(m.item)!;
  const shown = m.input?.item ?? m.slots.find((s) => s.item)?.item ?? m.feedItem;
  const recipe = shown ? findRecipe(def, shown) : undefined;
  const working = m.slots.filter((s) => s.item).length;
  const secs = opTime(def, m) / 1000 / BALANCE.ticksPerSecond;
  return (
    <>
      <div class="flow">
        <div class="flow-in">
          {m.input ? (
            <>
              <Icon item={m.input.item} size={24} />
              <span class="count">{m.input.n}</span>
            </>
          ) : (
            <span class="muted small">empty</span>
          )}
        </div>
        <div class="flow-slots">
          {m.slots.map((s, i) => (
            <Bar key={i} value={s.progress} max={s.required || 1} kind={s.item ? 'work' : 'empty'} />
          ))}
          <span class="muted tiny">
            {secs.toFixed(1)}s/op{def.slots > 1 ? ` ×${def.slots}` : ''}
          </span>
        </div>
        <div class="flow-out">
          {recipe ? (
            <>
              <Icon item={recipe.out.item} size={24} />
              <span class="count">×{recipe.out.n}</span>
            </>
          ) : (
            <span class="muted small">—</span>
          )}
        </div>
      </div>
      {def.burnsFuel && (
        <div class="sub-row">
          <span title="Fuel" aria-hidden="true">🔥</span>
          <Bar value={m.burnLeft} max={m.burnTotal || 1} kind="fuel" />
          {m.fuel ? (
            <span class="small">
              <Icon item={m.fuel.item} size={16} /> {m.fuel.n}
            </span>
          ) : (
            <span class="muted small">no fuel</span>
          )}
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

function GeneratorBody({ state, m }: { state: GameState; m: MachineInstance }) {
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
          {m.fuel ? (
            <span class="small">
              <Icon item={m.fuel.item} size={16} /> {m.fuel.n}
            </span>
          ) : (
            <span class="muted small">{def.genKind === 'bio' ? 'needs bio fuel' : 'needs fuel'}</span>
          )}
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
