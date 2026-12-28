import { createPortal } from 'preact/compat';
import { BALANCE } from '../data/balance';
import { getItem } from '../data/items';
import { getMachine, MACHINES } from '../data/machines';
import { MACHINE_RECIPE_BY_ID, PROCESS_BY_INPUT } from '../core/crafting';
import { MACHINE_RECIPES } from '../data/recipes';
import { COMBAT } from '../data/combat';
import type { Action } from '../core/game';
import { findRecipe, fits, infuseSources, isDay, opTime, portCap, slotFor, slotUsage, type Port } from '../core/machines';
import { shieldHp } from '../core/match';
import { FACTORY_UPGRADES, factoryUpgradeError, MACHINE_UPGRADES } from '../core/upgrades';
import type { GameState, MachineInstance, PortId, Side } from '../core/state';
import type { MachineDef } from '../core/types';
import { useLayoutEffect, useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Bar, Icon, Panel } from './common';
import { dragged, dropped, endDrag, MACHINE_TYPE, startDrag, startMove } from './drag';
import { fmt } from './format';
import type { GameStore } from './store';
import { AnvilBody, EnchanterBody, GrindstoneBody } from './Tables';

/** Blocks with no running status to show. */
const QUIET = new Set<MachineDef['kind']>(['storage', 'hopper', 'crate', 'enchanter', 'anvil', 'grindstone']);
const COLS = BALANCE.baseCols;

const PROCESS_RECIPE = (id: string) => MACHINE_RECIPE_BY_ID.get(id);

const ORE_BONUS: Record<string, number> = { iron_ore: 60, osmium_ore: 60, copper_ore: 50, tin_ore: 50, gold_ore: 30 };
const FUEL_SCORE: Record<string, number> = { coal: 500, charcoal: 480, planks: 150, log: 140, stick: 60, sapling: 20 };

/** Port colours, like Mekanism's side configuration: each port's slot and the sides it faces share a colour. */
export const PORT_COLOR: Record<string, string> = { in: '#e04848', inf: '#e0c040', fuel: '#e0862a', store: '#a070e0', out: '#3a8ae0' };
const colorOf = (port: PortId) => PORT_COLOR[port.replace(/\d+$/, '')]!;
/** The lane of an input (in2) or an infuse tank (inf2). */
const laneOf = (port: PortId) => Number(port.replace(/^\D+/, ''));

const SIDE_ARROW: Record<Side, string> = { up: '↑', right: '→', down: '↓', left: '←' };
const SIDE_ORDER: Side[] = ['up', 'right', 'down', 'left'];

const PORTS: Port[] = ['input', 'infuse', 'fuel', 'store'];

/** How worth suggesting an item is for a machine's port. Below 100 = junk, only in the slot menus. */
function loadScore(m: MachineInstance, def: MachineDef, id: string, slot: Port, focus: Set<string>, inv: GameState['inv']): number {
  const item = getItem(id);
  if (slot === 'fuel') return def.genKind === 'bio' ? 500 : (FUEL_SCORE[id] ?? 40);
  if (slot === 'store') return 300;
  if (slot === 'infuse') {
    const type = item.infuse?.type;
    const loaded = m.lanes.map((l, i) => l.queue?.item ?? l.item ?? m.feeds[`in${i}`]);
    const uses = MACHINE_RECIPES.filter((r) => r.process === def.process && r.infuse?.type === type);
    let score = 300;
    if (uses.some((r) => (inv[r.in.item] ?? 0) > 0)) score += 200;
    if (uses.some((r) => focus.has(r.out.item))) score += 250;
    if (uses.some((r) => loaded.includes(r.in.item))) score += 500;
    return score + (id === 'coal' ? 1 : 0); // before charcoal
  }
  const recipes = PROCESS_BY_INPUT.get(`${def.process}:${id}`) ?? [];
  let score = recipes.some((r) => focus.has(r.out.item)) ? 1000 : 0;
  if (recipes.some((r) => r.infuse && m.lanes.some((l) => l.infuse?.type === r.infuse!.type))) score += 1500; // works with what's in a tank
  if (item.category === 'ore') score += 600 + (ORE_BONUS[id] ?? 20);
  else if (item.category === 'dust') score += 400;
  else if (def.process !== 'smelting') score += 300; // every Mekanism recipe input has a purpose
  else score += 50; // cobblestone, sand, logs...: fine to smelt, not worth a button
  return score;
}

/** Everything in storage that fits a port, best first. */
function loadOptions(m: MachineInstance, def: MachineDef, slot: Port, focus: Set<string>, inv: GameState['inv']) {
  return Object.entries(inv)
    .filter(([id, n]) => n > 0 && fits(m, id, slot))
    .map(([id, n]) => ({ id, n, slot, score: loadScore(m, def, id, slot, focus, inv) }))
    .sort((a, b) => b.score - a.score || getItem(a.id).name.localeCompare(getItem(b.id).name));
}

const NO_FOCUS = new Set<string>();

/**
 * A machine port you click to fill: a menu of everything in storage that fits
 * it (click a row: load all; ½: load half of what's left; 1: load one),
 * auto-feed, and taking out what's there. It closes as soon as you pick, except
 * after loading one. Right-clicking the port itself adds one item.
 */
function SlotMenu({
  store,
  state,
  m,
  port,
  filled,
  class: cls,
  children,
}: {
  store: GameStore;
  state: GameState;
  m: MachineInstance;
  port: PortId;
  filled: boolean;
  class?: string;
  children: ComponentChildren;
}) {
  const def = getMachine(m.item)!;
  const kind: Port = /^inf\d+$/.test(port) ? 'infuse' : /^in\d+$/.test(port) ? 'input' : (port as Port);
  const lane = (kind === 'input' || kind === 'infuse') && m.lanes.length > 0 ? laneOf(port) : undefined;
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      const anchor = ref.current!.getBoundingClientRect();
      const menu = popup.current!;
      const left = Math.min(anchor.left, innerWidth - menu.offsetWidth - 8);
      const below = anchor.bottom + 4;
      const top = below + menu.offsetHeight < innerHeight ? below : anchor.top - menu.offsetHeight - 4;
      menu.style.left = Math.max(8, left) + 'px';
      menu.style.top = Math.max(8, top) + 'px';
    };
    position();
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!popup.current?.contains(e.target as Node) && !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const feed = m.feeds[port] ?? null;
  const options = loadOptions(m, def, kind, NO_FOCUS, state.inv);
  const all = kind === 'infuse' ? 64 : portCap(def);
  const held = holding(m, port);
  const load = (item: string, n: number, close = true) => {
    store.dispatch({ t: 'load', uid: m.uid, item, n, slot: kind, lane });
    if (armed || feed) store.dispatch({ t: 'feed', uid: m.uid, port, item });
    if (close) setOpen(false);
    setArmed(false);
  };
  /** One more of what the port holds; into an empty port, the best thing in storage. */
  const loadOne = () => {
    const type = kind === 'infuse' && m.lanes[lane!]?.infuse?.type;
    const pick = options.find((o) => o.id === held) ?? options.find((o) => (type ? getItem(o.id).infuse?.type === type : !held));
    if (pick) load(pick.id, 1, false);
  };
  const canFeed = def.kind !== 'enchanter' && def.kind !== 'crate';
  return (
    <span class={`slot-menu ${cls ?? ''}`} ref={ref} style={{ '--port': colorOf(port) }}>
      <button class={`slot-btn ${open ? 'active' : ''} ${feed ? 'fed' : ''}`} aria-haspopup="menu" aria-expanded={open}
        title="Click: choose what goes in · right-click: add one"
        onClick={() => setOpen(!open)}
        onContextMenu={(e) => {
          e.preventDefault();
          loadOne();
        }}
      >
        {children}
      </button>
      {open && createPortal(
        <div ref={popup} style={{ "--port": colorOf(port) }} class="slot-pop" role="menu">
          {canFeed && (
            <label class="feed-toggle">
              <input
                type="checkbox"
                checked={!!feed || armed}
                onChange={(e) => {
                  const on = e.currentTarget.checked;
                  if (!on) {
                    setArmed(false);
                    store.dispatch({ t: 'feed', uid: m.uid, port, item: null });
                  } else if (held) store.dispatch({ t: 'feed', uid: m.uid, port, item: held });
                  else setArmed(true);
                }}
              />
              Auto-feed
            </label>
          )}
          {options.map(({ id, n }) => (
            <div key={id} class={`pick-row ${feed === id ? 'chosen' : ''}`}>
              <button class="pick" role="menuitem" onClick={() => load(id, all)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  load(id, 1, false);
                }}
              >
                <Icon item={id} size={18} title="" />
                <span class="pick-name">{getItem(id).name}</span>
                <span class="muted tiny">{fmt(n)}</span>
              </button>
              <button class="btn tiny one" role="menuitem" aria-label={`Load half the ${getItem(id).name}`} onClick={() => load(id, Math.max(1, Math.floor(n / 2)))}>
                ½
              </button>
              <button class="btn tiny one" role="menuitem" aria-label={`Load one ${getItem(id).name}`} onClick={() => load(id, 1, false)}>
                1
              </button>
            </div>
          ))}
          {options.length === 0 && !filled && <p class="muted tiny">Nothing in storage fits.</p>}
          {(filled || feed) && (
            <button
              class="pick take-out"
              role="menuitem"
              onClick={() => {
                store.dispatch({ t: 'unload', uid: m.uid, slot: kind, lane });
                setOpen(false);
              }}
            >
              ⏏ Take out
            </button>
          )}
        </div>, document.body
      )}
    </span>
  );
}

/** The item a port holds right now (or is set to auto-feed). */
function holding(m: MachineInstance, port: PortId): string | null {
  if (/^in\d+$/.test(port) && m.lanes.length) {
    const l = m.lanes[laneOf(port)];
    return l?.queue?.item ?? l?.item ?? m.feeds[port] ?? null;
  }
  if (port === 'fuel') return m.fuel?.item ?? m.feeds.fuel ?? null;
  if (port === 'store') return m.input?.item ?? m.feeds.store ?? null;
  if (/^inf\d+$/.test(port)) {
    const tank = m.lanes[laneOf(port)]?.infuse;
    return m.feeds[port] ?? (tank ? (infuseSources(tank.type)[0]?.item ?? null) : null);
  }
  return null;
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
  blocked: ['Output full', 'warn'],
  standby: ['Grid full', 'idle'],
  spare: ['Spare', 'idle'],
};

export function MachinesPanel({ mobile, store, state, focus }: { mobile: boolean; store: GameStore; state: GameState; focus: Set<string> }) {
  const placeable = Object.entries(state.inv).filter(([id, n]) => n > 0 && MACHINES.has(id));
  const [over, setOver] = useState(false);
  // Dropping a machine (from Storage) anywhere else in the base puts it in the first free cell.
  const accepts = (e: DragEvent) => {
    const item = dragged(e);
    return item && MACHINES.has(item);
  };
  const byPos = new Map(state.machines.map((m) => [m.pos, m]));
  const last = Math.max(-1, ...state.machines.map((m) => m.pos));
  const cells = (Math.floor(last / COLS) + 2) * COLS;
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
          const item = dropped(e);
          if (item && MACHINES.has(item)) {
            e.preventDefault();
            store.dispatch({ t: 'place', item });
          }
        }}
      >
        {placeable.length > 0 && (
          <div class="place-row">
            {placeable.map(([id, n]) => (
              <button
                key={id}
                class="btn small place"
                title={`Place ${getItem(id).name}`}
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
        <div class="machine-grid" style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))` }}>
          {Array.from({ length: cells }, (_, pos) => {
            const m = byPos.get(pos);
            if (mobile && !m) return null;
            return m ? <MachineCard positions={mobile ? cells : 0} key={m.uid} store={store} state={state} m={m} focus={focus} /> : <EmptyCell key={`e${pos}`} store={store} pos={pos} />;
          })}
        </div>
      </div>
    </Panel>
  );
}

/** An empty spot in the base: drop a machine here to place or move it. */
function EmptyCell({ store, pos }: { store: GameStore; pos: number }) {
  const [over, setOver] = useState(false);
  return (
    <div
      class={`cell-empty ${over ? 'over' : ''}`}
      onDragOver={(e) => {
        const item = dragged(e);
        if (!e.dataTransfer?.types.includes(MACHINE_TYPE) && !(item && MACHINES.has(item))) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        const moving = e.dataTransfer?.getData(MACHINE_TYPE);
        if (moving) {
          store.dispatch({ t: 'move', uid: Number(moving), at: pos });
          return;
        }
        const item = dropped(e);
        if (item && MACHINES.has(item)) store.dispatch({ t: 'place', item, at: pos });
      }}
    />
  );
}

/** The ports a machine has, in order, for its side configuration. */
function portsOf(m: MachineInstance, def: MachineDef): Array<[PortId, string]> {
  const list: Array<[PortId, string]> = [];
  if (def.kind === 'processor') {
    m.lanes.forEach((_, i) => list.push([`in${i}`, m.lanes.length > 1 ? `Input ${i + 1}` : 'Input']));
    if (def.process === 'infusing') m.lanes.forEach((_, i) => list.push([`inf${i}`, m.lanes.length > 1 ? `Infuse ${i + 1}` : 'Infuse']));
    if (def.burnsFuel) list.push(['fuel', 'Fuel']);
    list.push(['out', 'Output']);
  } else if (def.kind === 'generator' && (def.genKind === 'burn' || def.genKind === 'bio')) {
    list.push(['fuel', 'Fuel']);
  } else if (def.kind === 'hopper') {
    list.push(['store', 'Takes from']);
    list.push(['out', 'Pushes to']);
  }
  return list;
}

/** Pick a side (or none) for each port. */
function SideConfig({ store, m, ports }: { store: GameStore; m: MachineInstance; ports: Array<[PortId, string]> }) {
  return (
    <div class="side-config">
      {ports.map(([port, label]) => (
        <div key={port} class="side-row">
          <span class="port-dot" style={{ background: colorOf(port) }} />
          <span class="side-label">{label}</span>
          <span class="side-btns" role="radiogroup" aria-label={`${label} side`}>
            <button
              role="radio"
              aria-checked={!m.sides[port]}
              class={!m.sides[port] ? 'on' : ''}
              title="No side"
              onClick={() => store.dispatch({ t: 'side', uid: m.uid, port, side: null })}
            >
              ·
            </button>
            {SIDE_ORDER.map((side) => (
              <button
                key={side}
                role="radio"
                aria-checked={m.sides[port] === side}
                class={m.sides[port] === side ? 'on' : ''}
                style={m.sides[port] === side ? { background: colorOf(port) } : undefined}
                title={side[0]!.toUpperCase() + side.slice(1)}
                onClick={() => store.dispatch({ t: 'side', uid: m.uid, port, side })}
              >
                {SIDE_ARROW[side]}
              </button>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Coloured tabs on the edges of a card for the sides its ports face. */
function SideTabs({ m }: { m: MachineInstance }) {
  const by: Record<Side, string[]> = { up: [], right: [], down: [], left: [] };
  for (const [port, side] of Object.entries(m.sides) as Array<[PortId, Side]>) by[side].push(colorOf(port));
  return (
    <>
      {SIDE_ORDER.map((side) =>
        by[side].length ? (
          <span key={side} class={`side-tab side-${side}`} aria-hidden="true">
            {by[side].map((c, i) => (
              <span key={i} style={{ background: c }} />
            ))}
          </span>
        ) : null,
      )}
    </>
  );
}

function MachineCard({ positions, store, state, m, focus }: { positions: number; store: GameStore; state: GameState; m: MachineInstance; focus: Set<string> }) {
  const def = getMachine(m.item)!;
  const [label, tone] = STATUS[m.status];
  const [drop, setDrop] = useState<'' | 'ok' | 'half' | 'bad' | 'before'>('');
  const powered = def.kind === 'processor' && def.usage > 0;
  /** What dropping an upgrade on this machine does, if the item is one. */
  const upgradeAction = (item: string): Action | null =>
    FACTORY_UPGRADES.includes(item) && def.kind !== 'crate' && def.kind !== 'hopper'
      ? { t: 'upgradeMachine', uid: m.uid, using: item }
      : powered && (item === 'speed_upgrade' || item === 'energy_upgrade')
        ? { t: 'upgrade', uid: m.uid, kind: item === 'speed_upgrade' ? 'speed' : 'energy' }
        : null;
  const [config, setConfig] = useState(false);
  const ports = portsOf(m, def);
  // Suggestions: the best few inputs plus the best fuel/infuse, skipping junk.
  const options = PORTS.flatMap((slot) => loadOptions(m, def, slot, focus, state.inv));
  const burns = def.burnsFuel || def.genKind === 'burn' || def.genKind === 'bio';
  const useful = def.kind === 'processor' || def.kind === 'generator' ? options.filter((o) => o.score >= 100) : [];
  const quick = [...useful.filter((o) => o.slot === 'input').slice(0, burns ? 3 : 5), ...useful.filter((o) => o.slot === 'fuel').slice(0, 2)];
  // One button per infuse type, so Coal and Charcoal can't crowd out Tin Dust.
  const types = new Set<string>();
  for (const o of useful) {
    const type = o.slot === 'infuse' && getItem(o.id).infuse?.type;
    if (!type || types.has(type)) continue;
    types.add(type);
    quick.push(o);
  }
  const loadAll = (item: string, slot?: Port) => store.dispatch({ t: 'load', uid: m.uid, item, n: portCap(def), slot });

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
        const up = upgradeAction(item);
        if (up) {
          setDrop(up.t === 'upgradeMachine' ? (factoryUpgradeError(m.item, item) ? 'bad' : 'ok') : up.t === 'upgrade' && m[up.kind] < BALANCE.maxUpgrades ? 'ok' : 'bad');
          return;
        }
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
          // Dropped on another machine: they swap places.
          store.dispatch({ t: 'move', uid: Number(moving), at: m.pos });
          return;
        }
        const item = dropped(e);
        if (!item) return;
        const up = upgradeAction(item);
        if (up) {
          store.dispatch(up);
          return;
        }
        if (!slotFor(m, item) && MACHINES.has(item)) {
          store.dispatch({ t: 'place', item });
          return;
        }
        // Shift while dropping = half the stack (at least 1).
        if (e.shiftKey) store.dispatch({ t: 'load', uid: m.uid, item, n: Math.max(1, Math.floor((state.inv[item] ?? 0) / 2)) });
        else loadAll(item);
      }}
    >
      <SideTabs m={m} />
      {positions > 0 && <label class="small">Position <select aria-label={`Move ${getItem(m.item).name}`} value={m.pos}
        onChange={e => store.dispatch({ t: 'move', uid: m.uid, at: Number(e.currentTarget.value) })}>
        {Array.from({ length: positions }, (_, pos) => {
          const other = state.machines.find(machine => machine.pos === pos && machine !== m);
          return <option key={pos} value={pos}>Row {1 + Math.floor(pos / COLS)} · Col {1 + pos % COLS}{other ? ' · swap ' + getItem(other.item).name : ''}</option>;
        })}
      </select></label>}
      <header class="machine-head">
        <span
          class="grip"
          draggable
          role="img"
          aria-label={`Drag to move the ${getItem(m.item).name}`}
          title="Move"
          onDragStart={(e) => {
            startMove(e, m.uid);
            (e.currentTarget.closest('.machine') as HTMLElement | null)?.classList.add('moving');
          }}
          onDragEnd={(e) => (e.currentTarget.closest('.machine') as HTMLElement | null)?.classList.remove('moving')}
        >
          ⠿
        </span>
        <Icon item={m.item} size={22} />
        <span class="machine-name" title={getItem(m.item).name}>
          {getItem(m.item).name}
        </span>
        <UpgradeButton store={store} state={state} m={m} />
        {ports.length > 0 && (
          <button class={`x cfg ${config ? 'on' : ''}`} aria-pressed={config} title="Sides" onClick={() => setConfig(!config)}>
            ⇄
          </button>
        )}
        <button class="x" title="Pick up" onClick={() => store.dispatch({ t: 'pickup', uid: m.uid })}>
          ✕
        </button>
      </header>
      {!QUIET.has(def.kind) && (
        <div class="status-row">
          <span class={`status ${tone}`}>{label}</span>
          <ActivityBar m={m} def={def} />
        </div>
      )}
      {config && <SideConfig store={store} m={m} ports={ports} />}

      {def.kind === 'processor' && <ProcessorBody store={store} state={state} m={m} />}
      {def.kind === 'generator' && <GeneratorBody store={store} state={state} m={m} />}
      {def.kind === 'defense' && <DefenseBody state={state} m={m} />}
      {def.kind === 'storage' && <Bar value={state.power.stored} max={state.power.capacity || 1} kind="energy" label={`${fmt(state.power.stored)} J`} />}
      {def.kind === 'hopper' && <StoreBody store={store} state={state} m={m} />}
      {def.kind === 'crate' && <StoreBody store={store} state={state} m={m} />}
      {def.kind === 'enchanter' && <EnchanterBody store={store} state={state} m={m} />}
      {def.kind === 'anvil' && <AnvilBody store={store} state={state} />}
      {def.kind === 'grindstone' && <GrindstoneBody store={store} state={state} />}

      {quick.length > 0 && (
        <div class="load-row">
          {quick.map(({ id, n, slot }) => (
            <button
              key={`${slot}:${id}`}
              class="load-btn"
              data-load={`${slot}:${id}`}
              style={{ borderColor: slot === 'input' ? undefined : PORT_COLOR[slot === 'infuse' ? 'inf' : slot] }}
              title={`${getItem(id).name} (${slot}) · right-click: load one`}
              onClick={() => loadAll(id, slot)}
              onContextMenu={(e) => {
                e.preventDefault();
                store.dispatch({ t: 'load', uid: m.uid, item: id, n: 1, slot });
              }}
            >
              <Icon item={id} size={18} title="" />
              <span class="count">{fmt(n)}</span>
            </button>
          ))}
        </div>
      )}

      {powered && (state.inv['speed_upgrade'] || state.inv['energy_upgrade'] || m.speed || m.energy) ? (
        <footer class="machine-foot">
          <UpgradeCount store={store} state={state} m={m} def={def} kind="speed" touch={positions > 0} />
          <UpgradeCount store={store} state={state} m={m} def={def} kind="energy" touch={positions > 0} />
        </footer>
      ) : null}
    </article>
  );
}

/** A quiet arrow next to the name: turns the machine into the next one up. */
function UpgradeButton({ store, state, m }: { store: GameStore; state: GameState; m: MachineInstance }) {
  const up = MACHINE_UPGRADES.get(m.item);
  if (!up) return null;
  const ready = up.needs.every((s) => (state.inv[s.item] ?? 0) >= s.n);
  const list = up.needs.map((s) => `${Math.min(state.inv[s.item] ?? 0, s.n)}/${s.n} ${getItem(s.item).name}`).join('\n');
  return (
    <button
      class={`x up ${ready ? 'ready' : ''}`}
      aria-label={`Upgrade to ${getItem(up.to).name}`}
      title={`Upgrade to ${getItem(up.to).name}\n${list}`}
      onClick={() => store.dispatch({ t: 'upgradeMachine', uid: m.uid })}
    >
      ⇧
    </button>
  );
}

/** Speed or energy upgrades in a machine: click to add one, right-click to take one out (on a phone: the − button). */
function UpgradeCount({ store, state, m, def, kind, touch }: { store: GameStore; state: GameState; m: MachineInstance; def: MachineDef; kind: 'speed' | 'energy'; touch: boolean }) {
  const n = m[kind];
  const canAdd = !!state.inv[`${kind}_upgrade`] && n < BALANCE.maxUpgrades;
  const remove = () => store.dispatch({ t: 'removeUpgrade', uid: m.uid, kind });
  const faster = 1000 / BALANCE.speedTimeTable[m.speed]!;
  const each = m.lanes.length > 1 ? ' per lane' : '';
  return (
    <>
      {/* Not `disabled`: a disabled button gets no right-click. */}
      <button
        class={`btn tiny ${canAdd ? '' : 'off'}`}
        aria-disabled={!canAdd}
        data-upgrade={kind}
        title={`${kind === 'speed' ? 'Speed' : 'Energy'} upgrades · click: add one · right-click: take one out\nNow ×${faster.toFixed(1)} speed (${(opTime(def, m) / 1000 / BALANCE.ticksPerSecond).toFixed(1)} s an item) at ${fmt(slotUsage(def, m))} J/t${each}`}
        onClick={() => canAdd && store.dispatch({ t: 'upgrade', uid: m.uid, kind })}
        onContextMenu={(e) => {
          e.preventDefault();
          remove();
        }}
      >
        {kind === 'speed' ? '⏩' : '🔋'} {n}/{BALANCE.maxUpgrades}
      </button>
      {touch && n > 0 && (
        <button class="btn tiny one" aria-label={`Take out one ${kind} upgrade`} onClick={remove}>
          −
        </button>
      )}
    </>
  );
}

/** One input slot: what it holds (or is set to auto-feed, even at 0). */
function SlotFace({ item, n, fed }: { item: string | null; n: number; fed: boolean }) {
  if (!item) return <span class="muted tiny">empty</span>;
  return (
    <>
      <Icon item={item} size={20} title="" />
      <span class="count">{n}</span>
      {fed && <span class="fed-mark" aria-label="auto-feed" />}
    </>
  );
}

function ProcessorBody({ store, state, m }: { store: GameStore; state: GameState; m: MachineInstance }) {
  const def = getMachine(m.item)!;
  const infusing = def.process === 'infusing';
  // One lane gets a full-width tank below it; a factory has a tank slot in every lane.
  const tanks = infusing && m.lanes.length > 1;
  const secs = m.lanes[0]?.required ? m.lanes[0].required / 1000 / BALANCE.ticksPerSecond : 0;
  return (
    <>
      <div class="lanes">
        {m.lanes.map((l, i) => {
          const port: PortId = `in${i}`;
          const fed = m.feeds[port] ?? null;
          const shown = l.queue?.item ?? l.item ?? fed;
          const n = (l.queue?.n ?? 0) + (l.item ? 1 : 0);
          const recipe = (l.recipe ? PROCESS_RECIPE(l.recipe) : undefined) ?? (shown ? findRecipe(def, shown, l.infuse?.type) : undefined);
          return (
            <div key={i} class={`lane ${tanks ? 'with-tank' : ''}`}>
              {tanks && <TankSlot store={store} state={state} m={m} lane={i} />}
              <SlotMenu store={store} state={state} m={m} port={port} filled={n > 0} class="lane-in">
                <SlotFace item={shown} n={n} fed={!!fed} />
              </SlotMenu>
              <span class="lane-bar" title={secs ? `${secs.toFixed(1)} s` : undefined}>
                <Bar value={l.progress} max={l.required || 1} kind={l.item ? 'work' : 'empty'} />
              </span>
              <span class="lane-out">{recipe ? <Icon item={recipe.out.item} size={20} title={getItem(recipe.out.item).name} /> : null}</span>
            </div>
          );
        })}
      </div>
      {m.out.length > 0 && <OutBuffer store={store} m={m} />}
      {def.burnsFuel && (
        <div class="sub-row">
          <span aria-hidden="true">🔥</span>
          <Bar value={m.burnLeft} max={m.burnTotal || 1} kind="fuel" />
          <FuelStack store={store} state={state} m={m} />
        </div>
      )}
      {infusing && !tanks && <InfuseRow store={store} state={state} m={m} />}
    </>
  );
}

/** Finished items waiting for a neighbour. Click to send them to storage. */
function OutBuffer({ store, m }: { store: GameStore; m: MachineInstance }) {
  return (
    <button class="out-buffer" style={{ '--port': PORT_COLOR['out'] }} title="Send to storage" onClick={() => store.dispatch({ t: 'unload', uid: m.uid, slot: 'out' })}>
      {m.out.map((o) => (
        <span key={o.item} class="out-stack">
          <Icon item={o.item} size={18} title="" />
          <span class="count">{o.n}</span>
        </span>
      ))}
    </button>
  );
}

/** A Hopper's or Crate's contents. */
function StoreBody({ store, state, m }: { store: GameStore; state: GameState; m: MachineInstance }) {
  const def = getMachine(m.item)!;
  const cap = def.kind === 'hopper' ? BALANCE.hopperCapacity : portCap(def);
  const shown = m.input?.item ?? m.feeds.store ?? null;
  return (
    <div class="sub-row">
      <SlotMenu store={store} state={state} m={m} port="store" filled={!!m.input} class="lane-in">
        <SlotFace item={shown} n={m.input?.n ?? 0} fed={!!m.feeds.store} />
      </SlotMenu>
      <Bar value={m.input?.n ?? 0} max={cap} kind="work" />
    </div>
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
        <span class="big">
          {def.genKind === 'wind' ? '≈' : ''}
          {fmt(now)}
        </span>{' '}
        J/t
      </div>
      {(def.genKind === 'burn' || def.genKind === 'bio') && (
        <div class="sub-row">
          <span aria-hidden="true">🔥</span>
          <Bar value={m.burnLeft} max={m.burnTotal || 1} kind="fuel" />
          <FuelStack store={store} state={state} m={m} />
        </div>
      )}
    </>
  );
}

function DefenseBody({ state, m }: { state: GameState; m: MachineInstance }) {
  const def = getMachine(m.item)!;
  if (m.status === 'spare') return <span class="muted tiny">Only one works at a time. This one takes over if the other is lost.</span>;
  if (def.defense === 'emp') return <Bar value={m.charge} max={def.capacity ?? 1} kind="energy" label={`${fmt(m.charge)} J`} />;
  if (def.defense === 'projector') {
    return (
      <div title={`Burns ${fmt(COMBAT.shieldJoulesPerHp)} J of stored power per HP it absorbs`}>
        <Bar value={state.power.stored} max={state.power.capacity || 1} kind="shield" label={`absorbs ${fmt(shieldHp(state))} HP`} />
      </div>
    );
  }
  return null;
}

function FuelStack({ store, state, m }: { store: GameStore; state: GameState; m: MachineInstance }) {
  const shown = m.fuel?.item ?? m.feeds.fuel ?? null;
  return (
    <SlotMenu store={store} state={state} m={m} port="fuel" filled={!!m.fuel} class="fuel-slot">
      <SlotFace item={shown} n={m.fuel?.n ?? 0} fed={!!m.feeds.fuel} />
    </SlotMenu>
  );
}

/** A lane's infuse tank as a slot: click to choose what goes in, right-click to add one. */
function TankSlot({ store, state, m, lane, amount = true }: { store: GameStore; state: GameState; m: MachineInstance; lane: number; amount?: boolean }) {
  const port: PortId = `inf${lane}`;
  const holds = m.lanes[lane]?.infuse ?? null;
  const fed = m.feeds[port] ?? null;
  const icon = holding(m, port);
  return (
    <SlotMenu store={store} state={state} m={m} port={port} filled={!!holds} class="fuel-slot">
      {icon ? (
        <>
          <Icon item={icon} size={16} title={holds?.type ?? ''} />
          {amount && <span class="count">{holds?.amount ?? 0}</span>}
          {fed && <span class="fed-mark" aria-label="auto-feed" />}
        </>
      ) : (
        <span class="muted tiny">infuse</span>
      )}
    </SlotMenu>
  );
}

/** The Metallurgic Infuser's tank, with a bar. */
function InfuseRow({ store, state, m }: { store: GameStore; state: GameState; m: MachineInstance }) {
  const holds = m.lanes[0]?.infuse ?? null;
  return (
    <div class="sub-row">
      <TankSlot store={store} state={state} m={m} lane={0} amount={false} />
      <Bar value={holds?.amount ?? 0} max={BALANCE.infuseCapacity} kind={`infuse-${holds?.type ?? 'none'}`} label={`${holds?.amount ?? 0}`} />
    </div>
  );
}

/** A strip next to the status: moving green while it works, red or grey when it has stopped. */
function ActivityBar({ m, def }: { m: MachineInstance; def: MachineDef }) {
  const [label, tone] = STATUS[m.status];
  const on = m.status === 'running' || m.status === 'charging' || m.status === 'ready';
  let frac = 1;
  if (def.kind === 'processor') frac = Math.max(0, ...m.lanes.map((s) => (s.required ? s.progress / s.required : 0)));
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
    >
      <div class="activity-fill" style={{ width: on ? `${Math.max(pct, 4)}%` : '100%' }} />
    </div>
  );
}
