import { CONTEXTS, getContext } from '../data/gathering';
import { getItem } from '../data/items';
import { activeTool, bestToolInInventory, biomeChance, biomeKnown, canEnterZone, currentTarget, isContextUnlocked, toolPower, toolTier, zoneOf } from '../core/gather';
import type { GameState } from '../core/state';
import { armorPoints, levelInfo, maxUses } from '../core/survival';
import { isDay } from '../core/machines';
import { enchantLabel } from '../data/enchants';
import { ITEMS } from '../data/items';
import { SURVIVAL } from '../data/survival';
import type { ContextId, GatherTarget } from '../core/types';
import { Bar, Icon, Panel, TIER_NAMES, toolNeed } from './common';
import { TRADES, VILLAGERS } from '../data/trades';
import { useEffect, useRef, useState } from 'preact/hooks';
import { dragged, dropped } from './drag';
import { targetSvg } from './icons';
import type { GameStore } from './store';

const CONTEXT_ICONS: Record<ContextId, string> = {
  mining: '⛏',
  woodcutting: '🌲',
  hunting: '⚔',
  fishing: '🎣',
  nether: '🔥',
};

export function GatherPanel({ mobile, store, state, ctx, setCtx }: { mobile: boolean; store: GameStore; state: GameState; ctx: ContextId; setCtx: (c: ContextId) => void }) {
  const hold = useRef(0);
  const release = () => {
    clearInterval(hold.current);
    hold.current = 0;
  };
  useEffect(() => {
    window.addEventListener('blur', release);
    return () => {
      release();
      window.removeEventListener('blur', release);
    };
  }, [ctx]);
  const context = getContext(ctx);
  const zone = zoneOf(state, ctx);
  const g = state.gather[ctx];
  const target = currentTarget(state, ctx);
  // The tool that matters is the one for what's in front of you (a shovel for sand, a sword for a blaze).
  const toolKind = target?.tool ?? context.tool;
  const slot = activeTool(state, toolKind, target);
  const toolDef = slot ? getItem(slot.item) : null;
  const best = bestToolInInventory(state, toolKind);
  const bestBetter =
    best && (!toolDef || (getItem(best).tool!.tier * 100 + getItem(best).tool!.power > toolDef.tool!.tier * 100 + toolDef.tool!.power));
  const unlocked = isContextUnlocked(state, ctx);
  const crack = target ? Math.floor((g.progress / target.hardness) * 8) : 0;
  const fight = state.fight?.ctx === ctx && target?.hostile ? state.fight : null;

  return (
    <Panel title="Gather" class="gather">
      <SurvivalHud store={store} state={state} />
      <div class="tabs" role="tablist">
        {CONTEXTS.map((c, i) => {
          const open = isContextUnlocked(state, c.id);
          return (
            <button
              key={c.id}
              role="tab"
              aria-selected={c.id === ctx}
              class={`tab ${c.id === ctx ? 'active' : ''} ${open ? '' : 'locked'}`}
              title={open ? `${c.name} (key ${i + 1})` : c.lockedHint}
              onClick={() => setCtx(c.id)}
            >
              <span aria-hidden="true">{!open ? '🔒' : c.id === 'mining' ? <Icon item="stone_pickaxe" size={16}/> : CONTEXT_ICONS[c.id]}</span> {c.name}
              {state.finds?.[c.id] && <span class="find-dot" aria-label="discovery" />}
            </button>
          );
        })}
      </div>

      {!unlocked ? (
        <div class="locked-box">
          <div class="lock-big" aria-hidden="true">🔒</div>
          <p>{context.lockedHint}</p>
          <p class="muted">Obsidian comes from the Deep Layers with a diamond pickaxe, or from a lava bucket plus a water bucket.</p>
        </div>
      ) : (
        <>
          <div class="zones">
            {context.zones.map((z) => {
              if (z.temporary && state.finds?.[ctx]?.zone !== z.id) return null;
              if (!biomeKnown(state, ctx, z)) {
                return (
                  <span key={z.id} class="chip unknown" title={`Undiscovered biome · ${(biomeChance(state) / 10).toFixed(1)}% a find${state.inv['map'] ? ' (Map)' : state.inv['compass'] ? ' (Compass)' : ''}`}>
                    ?
                  </span>
                );
              }
              const ok = canEnterZone(state, ctx, z);
              const left = z.temporary ? state.finds?.[ctx]?.left.length : 0;
              return (
                <button
                  key={z.id}
                  class={`chip ${z.id === zone.id ? 'active' : ''} ${z.temporary ? 'discovery' : ''}`}
                  style={z.temporary ? { borderColor: z.color } : undefined}
                  disabled={!ok}
                  title={ok ? z.name : z.needs && !(state.inv[z.needs] ?? 0) ? z.needsHint : `Needs a ${toolNeed(context.tool, z.minTier)}`}
                  onClick={() => store.dispatch({ t: 'zone', ctx, zone: z.id })}
                >
                  {ok ? '' : '🔒 '}
                  {z.temporary ? '✦ ' : ''}
                  {z.name}
                  {left ? <span class="muted tiny"> {left} left</span> : null}
                </button>
              );
            })}
          </div>

          <button
            class={`target ${state.player.dead ? 'dead' : ''}`}
            data-gather-target
            onPointerDown={e => {
              if (!mobile || !e.isPrimary) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              release();
              hold.current = window.setInterval(() => store.dispatch({ t: 'click', ctx }), 100);
            }}
            onLostPointerCapture={release}
            onPointerCancel={release}
            onContextMenu={e => { if (mobile) e.preventDefault(); }}
            onClick={() => store.dispatch({ t: 'click', ctx })}
            aria-label={`Gather ${target?.name ?? ''}`}
          >
            {fight && <FightBar state={state} />}
            {state.player.dead > 0 && (
              <span class="dead-cover">
                You died
                <small>Respawning in {Math.ceil(state.player.dead / 20)} s</small>
              </span>
            )}
            <span
              class="target-art"
              dangerouslySetInnerHTML={{ __html: target ? targetSvg(target.color, target.accent, 120, crack) : targetSvg('#3a3a44', undefined, 120, 0) }}
            />
            <span class="target-name">{target ? target.name : 'Click to start'}</span>
            {target && <Bar value={g.progress} max={target.hardness} kind="hit" label={`${g.progress}/${target.hardness}`} />}
          </button>
          <p class="hint muted">
            {mobile ? 'Touch and hold to gather' : 'Hold Space to keep clicking'} · power {toolPower(state, toolKind, target)} per click
            {target?.hostile && (
              <span class="danger">
                {' '}
                · fights back: {target.hostile.damage / 2} ♥ per hit
              </span>
            )}
          </p>

          <div class="tool-slot">
            {slot && toolDef ? (
              <>
                <Icon item={slot.item} size={32} />
                <div class="tool-info">
                  <div>
                    {toolDef.name} <span class="muted">· {TIER_NAMES[toolDef.tool!.tier]} tier</span>
                    {Object.entries(slot.ench ?? {}).map(([id, l]) => (
                      <span key={id} class="ench-tag">
                        {enchantLabel(id, l)}
                      </span>
                    ))}
                  </div>
                  <Bar
                    value={maxUses(toolDef) - slot.damage}
                    max={maxUses(toolDef)}
                    kind={toolDef.powered ? 'energy' : 'durability'}
                    label={toolDef.powered ? `⚡ ${maxUses(toolDef) - slot.damage}/${maxUses(toolDef)} uses` : `${maxUses(toolDef) - slot.damage}/${maxUses(toolDef)}`}
                  />
                </div>
              </>
            ) : (
              <div class="tool-info">
                <div>Bare hands</div>
                <div class="muted">{toolKind === context.tool ? 'Slow, and only the softest targets.' : `A ${toolKind} would be faster here.`}</div>
              </div>
            )}
            {bestBetter && best && (
              <button class="btn small" onClick={() => store.dispatch({ t: 'equip', item: best })}>
                Equip {getItem(best).name}
              </button>
            )}
          </div>

          {zone.id === 'village' && ctx === 'woodcutting' && <Trades store={store} state={state} />}

          <h3 class="sub">Possible finds</h3>
          <ul class="finds">
            {(zone.temporary ? zone.targets.filter((t) => state.finds?.[ctx]?.left.includes(t.id)) : zone.targets).map((t) => (
              <FindRow key={t.id} state={state} ctx={ctx} t={t} />
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

/** Villager trades: click to trade once, shift-click to trade as many times as you can. */
function Trades({ store, state }: { store: GameStore; state: GameState }) {
  const [who, setWho] = useState<string>(VILLAGERS[0]!);
  return (
    <div class="trades">
      <div class="tabs small" role="tablist">
        {VILLAGERS.map((v) => (
          <button key={v} role="tab" aria-selected={v === who} class={`tab ${v === who ? 'active' : ''}`} onClick={() => setWho(v)}>
            {v}
          </button>
        ))}
      </div>
      <ul class="trade-list">
        {TRADES.filter((t) => t.villager === who).map((t) => {
          const can = t.give.every((g) => (state.inv[g.item] ?? 0) >= g.n);
          return (
            <li key={t.id}>
              <button
                class="trade"
                disabled={!can}
                title="Shift-click: trade as many as you can"
                onClick={(e) => store.dispatch({ t: 'trade', id: t.id, times: (e as MouseEvent).shiftKey ? 999 : 1 })}
              >
                {t.give.map((g) => (
                  <span key={g.item} class="trade-stack">
                    <Icon item={g.item} size={20} />
                    <span class="count">{g.n}</span>
                  </span>
                ))}
                <span class="arrow" aria-hidden="true">
                  →
                </span>
                <span class="trade-stack">
                  <Icon item={t.get.item} size={20} title={t.get.item === 'enchanted_book' ? 'A random enchanted book' : undefined} />
                  {t.get.n > 1 && <span class="count">{t.get.n}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FindRow({ state, ctx, t }: { state: GameState; ctx: ContextId; t: GatherTarget }) {
  const kind = t.tool ?? getContext(ctx).tool;
  const tierOk = toolTier(state, kind) >= t.minTier;
  const consumeOk = !t.consumes || (state.inv[t.consumes.item] ?? 0) >= t.consumes.n;
  const timeOk = !t.time || (t.time === 'day') === isDay(state.tick);
  const ok = tierOk && consumeOk && timeOk;
  return (
    <li class={ok ? '' : 'locked'}>
      <span class="find-art" dangerouslySetInnerHTML={{ __html: targetSvg(t.color, t.accent, 18, 0) }} />
      <span class="find-name">
        {t.name}
        {t.tool === 'shovel' && <span class="muted tiny"> · shovel</span>}
        {t.time === 'night' && <span class="muted tiny" title="Night only"> ☾</span>}
        {t.hostile && <span class="danger tiny"> · {t.hostile.explode ? 'explodes' : 'hits'} {t.hostile.damage / 2}♥</span>}
      </span>
      <span class="find-drops">
        {t.drops.map((d) => (
          <Icon key={d.item} item={d.item} size={16} />
        ))}
      </span>
      {!tierOk && <span class="need">needs {toolNeed(kind, t.minTier)}</span>}
      {tierOk && !consumeOk && t.consumes && <span class="need">needs {getItem(t.consumes.item).name}</span>}
    </li>
  );
}

/** Ten icons, each worth two points: full, half or empty. */
function Pips({ value, max, kind, label }: { value: number; max: number; kind: 'heart' | 'food' | 'armor'; label: string }) {
  const glyph = kind === 'heart' ? '♥' : kind === 'food' ? '🍗' : '◆';
  return (
    <span class={`pips ${kind}`} role="img" aria-label={label} title={label}>
      {Array.from({ length: max / 2 }, (_, i) => {
        const fill = Math.max(0, Math.min(2, value - i * 2));
        return (
          <span key={i} class={`pip f${fill}`}>
            {glyph}
          </span>
        );
      })}
    </span>
  );
}

function SurvivalHud({ store, state }: { store: GameStore; state: GameState }) {
  const p = state.player;
  const lv = levelInfo(p.xp);
  const armor = armorPoints(state);
  return (
    <div class={`survival ${p.hp <= 6 && !p.dead ? 'low' : ''} ${p.hunger ? 'fx-hunger' : ''} ${p.poison ? 'fx-poison' : ''}`}>
      <div class="pip-rows">
        <Pips value={p.food} max={SURVIVAL.maxFood} kind="food" label={`Food ${p.food}/20 (saturation ${Math.round(p.saturation / 10)})`} />
        {armor > 0 && <Pips value={armor} max={20} kind="armor" label={`Armor ${armor} (−${armor * 4}% damage)`} />}
        <Pips value={Math.max(0, p.hp)} max={SURVIVAL.maxHp} kind="heart" label={`Health ${p.hp}/20`} />
      </div>
      <span class="daytime" title={isDay(state.tick) ? 'Day: animals only on the plains' : 'Night: monsters are out'}>
        {isDay(state.tick) ? '☀' : '☾'}
      </span>
      <div class="xp" title={`${lv.into}/${lv.need} experience to level ${lv.level + 1}. Spend levels at an Enchanting Table.`}>
        <span class="xp-level">{lv.level}</span>
        <span class="xp-bar">
          <span style={{ width: `${(lv.into / lv.need) * 100}%` }} />
        </span>
      </div>
      <FoodSlot store={store} state={state} />
    </div>
  );
}

/**
 * What you eat when hungry: the food's icon with how many are left and how
 * much each one fills. Click to choose another (or none), or drop a food on it.
 */
function FoodSlot({ store, state }: { store: GameStore; state: GameState }) {
  const p = state.player;
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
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
  const foods = Object.entries(state.inv)
    .filter(([id, n]) => n > 0 && ITEMS.get(id)?.food)
    .sort((a, b) => ITEMS.get(b[0])!.food!.hunger - ITEMS.get(a[0])!.food!.hunger || getItem(a[0]).name.localeCompare(getItem(b[0]).name));
  const left = p.eat ? (state.inv[p.eat] ?? 0) : 0;
  const food = p.eat ? ITEMS.get(p.eat)?.food : undefined;
  const pick = (item: string | null) => {
    store.dispatch({ t: 'food', item });
    setOpen(false);
  };
  const isFood = (item: string | null) => !!item && !!ITEMS.get(item)?.food;
  const label = p.eat
    ? `Eating ${getItem(p.eat).name} when hungry: ${left} left, each fills ${(food?.hunger ?? 0) / 2} 🍗`
    : 'Not eating anything: pick a food';
  return (
    <div class="food-wrap" ref={ref}>
      <button
        class={`food-slot ${p.eat ? '' : 'none'} ${p.eat && left === 0 ? 'out' : ''} ${over ? 'over' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen(!open)}
        onDragOver={(e) => {
          if (!isFood(dragged(e))) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false);
          const item = dropped(e);
          if (!isFood(item)) return;
          e.preventDefault();
          pick(item);
        }}
      >
        {p.eat ? (
          <>
            <Icon item={p.eat} size={24} title="" />
            <span class="food-count">{left}</span>
            <span class="food-gain">+{(food?.hunger ?? 0) / 2}</span>
          </>
        ) : (
          <span class="food-none" aria-hidden="true">
            🍽
          </span>
        )}
      </button>
      {open && (
        <div class="food-pop" role="menu">
          {foods.map(([id, n]) => {
            const f = ITEMS.get(id)!.food!;
            return (
              <button
                key={id}
                role="menuitem"
                class={`food-opt ${id === p.eat ? 'chosen' : ''}`}
                aria-label={`${getItem(id).name} ×${n}, fills ${f.hunger / 2}`}
                title={`${getItem(id).name}: fills ${f.hunger / 2} 🍗${f.effect ? ' (may make you sick)' : ''}`}
                onClick={() => pick(id)}
              >
                <Icon item={id} size={24} title="" />
                <span class="food-count">{n}</span>
                <span class="food-gain">+{f.hunger / 2}</span>
              </button>
            );
          })}
          {foods.length === 0 && <span class="muted tiny">No food in storage.</span>}
          {p.eat && (
            <button role="menuitem" class="food-opt off" aria-label="Eat nothing" title="Stop eating automatically" onClick={() => pick(null)}>
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** How long until the mob you're fighting hits you again (a creeper: until it blows). */
function FightBar({ state }: { state: GameState }) {
  const f = state.fight!;
  const t = currentTarget(state, f.ctx);
  if (!t?.hostile) return null;
  const frac = 1 - f.timer / t.hostile.every;
  return (
    <span class={`fight-bar ${t.hostile.explode ? 'fuse' : ''}`} title={t.hostile.explode ? 'About to explode!' : `${t.name} attacks`}>
      <span style={{ width: `${Math.round(frac * 100)}%` }} />
    </span>
  );
}
