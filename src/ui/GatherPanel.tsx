import { CONTEXTS, getContext } from '../data/gathering';
import { getItem } from '../data/items';
import { activeTool, bestToolInInventory, canEnterZone, currentTarget, isContextUnlocked, toolPower, toolTier, zoneOf } from '../core/gather';
import type { GameState } from '../core/state';
import type { ContextId, GatherTarget } from '../core/types';
import { Bar, Icon, Panel, TIER_NAMES, toolNeed } from './common';
import { targetSvg } from './icons';
import type { GameStore } from './store';

const CONTEXT_ICONS: Record<ContextId, string> = {
  mining: '⛏',
  woodcutting: '🌲',
  hunting: '⚔',
  fishing: '🎣',
  nether: '🔥',
};

export function GatherPanel({ store, state, ctx, setCtx }: { store: GameStore; state: GameState; ctx: ContextId; setCtx: (c: ContextId) => void }) {
  const context = getContext(ctx);
  const zone = zoneOf(state, ctx);
  const g = state.gather[ctx];
  const target = currentTarget(state, ctx);
  const toolKind = context.tool;
  const slot = activeTool(state, toolKind);
  const toolDef = slot ? getItem(slot.item) : null;
  const best = bestToolInInventory(state, toolKind);
  const bestBetter =
    best && (!toolDef || (getItem(best).tool!.tier * 100 + getItem(best).tool!.power > toolDef.tool!.tier * 100 + toolDef.tool!.power));
  const unlocked = isContextUnlocked(state, ctx);
  const crack = target ? Math.floor((g.progress / target.hardness) * 8) : 0;

  return (
    <Panel title="Gather" class="gather">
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
              <span aria-hidden="true">{open ? CONTEXT_ICONS[c.id] : '🔒'}</span> {c.name}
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
              const ok = canEnterZone(state, ctx, z);
              return (
                <button
                  key={z.id}
                  class={`chip ${z.id === zone.id ? 'active' : ''}`}
                  disabled={!ok}
                  title={ok ? z.name : `Needs a ${toolNeed(toolKind, z.minTier)}`}
                  onClick={() => store.dispatch({ t: 'zone', ctx, zone: z.id })}
                >
                  {ok ? '' : '🔒 '}
                  {z.name}
                </button>
              );
            })}
          </div>

          <button class="target" data-gather-target onClick={() => store.dispatch({ t: 'click', ctx })} aria-label={`Gather ${target?.name ?? ''}`}>
            <span
              class="target-art"
              dangerouslySetInnerHTML={{ __html: target ? targetSvg(target.color, target.accent, 120, crack) : targetSvg('#3a3a44', undefined, 120, 0) }}
            />
            <span class="target-name">{target ? target.name : 'Click to start'}</span>
            {target && <Bar value={g.progress} max={target.hardness} kind="hit" label={`${g.progress}/${target.hardness}`} />}
          </button>
          <p class="hint muted">Hold Space to keep clicking · power {toolPower(state, toolKind)} per click</p>

          <div class="tool-slot">
            {slot && toolDef ? (
              <>
                <Icon item={slot.item} size={32} />
                <div class="tool-info">
                  <div>
                    {toolDef.name} <span class="muted">· {TIER_NAMES[toolDef.tool!.tier]} tier</span>
                  </div>
                  <Bar
                    value={toolDef.tool!.durability - slot.damage}
                    max={toolDef.tool!.durability}
                    kind="durability"
                    label={`${toolDef.tool!.durability - slot.damage}/${toolDef.tool!.durability}`}
                  />
                </div>
              </>
            ) : (
              <div class="tool-info">
                <div>Bare hands</div>
                <div class="muted">Slow, and only the softest targets.</div>
              </div>
            )}
            {bestBetter && best && (
              <button class="btn small" onClick={() => store.dispatch({ t: 'equip', item: best })}>
                Equip {getItem(best).name}
              </button>
            )}
          </div>

          <h3 class="sub">Possible finds</h3>
          <ul class="finds">
            {zone.targets.map((t) => (
              <FindRow key={t.id} state={state} ctx={ctx} t={t} />
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

function FindRow({ state, ctx, t }: { state: GameState; ctx: ContextId; t: GatherTarget }) {
  const kind = t.tool ?? getContext(ctx).tool;
  const tierOk = toolTier(state, kind) >= t.minTier;
  const consumeOk = !t.consumes || (state.inv[t.consumes.item] ?? 0) >= t.consumes.n;
  const ok = tierOk && consumeOk;
  return (
    <li class={ok ? '' : 'locked'}>
      <span class="find-art" dangerouslySetInnerHTML={{ __html: targetSvg(t.color, t.accent, 18, 0) }} />
      <span class="find-name">{t.name}</span>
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
