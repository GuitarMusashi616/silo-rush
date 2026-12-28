import type { ComponentChildren } from 'preact';
import { getItem } from '../data/items';
import { iconSvg } from './icons';
import { infuseSources } from '../core/machines';
import type { GameState } from '../core/state';
import type { Stack } from '../core/types';

export function Icon({ item, size = 28, title }: { item: string; size?: number; title?: string }) {
  return (
    <span
      class="icon"
      style={{ width: `${size}px`, height: `${size}px` }}
      title={title ?? getItem(item).name}
      dangerouslySetInnerHTML={{ __html: iconSvg(item, size) }}
    />
  );
}

/** A quiet arrow next to a machine's or launcher's name: turns it into the next one up. Hovering lists what that takes. */
export function UpgradeArrow({ state, to, needs, onClick }: { state: GameState; to: string; needs: readonly Stack[]; onClick: () => void }) {
  const ready = needs.every((s) => (state.inv[s.item] ?? 0) >= s.n);
  const list = needs.map((s) => `${Math.min(state.inv[s.item] ?? 0, s.n)}/${s.n} ${getItem(s.item).name}`).join('\n');
  return (
    <button class={`x up ${ready ? 'ready' : ''}`} aria-label={`Upgrade to ${to}`} title={`Upgrade to ${to}\n${list}`} onClick={onClick}>
      ⇧
    </button>
  );
}

export function Bar({ value, max, kind = 'progress', label }: { value: number; max: number; kind?: string; label?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div class={`bar bar-${kind}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div class="bar-fill" style={{ width: `${pct}%` }} />
      {label && <span class="bar-label">{label}</span>}
    </div>
  );
}

export function Panel({ title, children, class: cls, extra }: { title: string; children: ComponentChildren; class?: string; extra?: ComponentChildren }) {
  return (
    <section class={`panel ${cls ?? ''}`}>
      <header class="panel-head">
        <h2>{title}</h2>
        {extra}
      </header>
      <div class="panel-body">{children}</div>
    </section>
  );
}

export const TIER_NAMES: Record<number, string> = { [-1]: 'Hands', 0: 'Wood', 1: 'Stone', 2: 'Iron', 3: 'Diamond' };

export function toolNeed(kind: string, tier: number): string {
  const k = kind === 'rod' ? 'fishing rod' : kind;
  return tier <= -1 ? 'bare hands' : `${TIER_NAMES[tier] ?? `tier ${tier}`} ${k}`;
}

/** "Coal or Charcoal": the plain items that give an infuse type, for hints. */
export function infuseFrom(type: string): string {
  const names = infuseSources(type)
    .slice(0, 2)
    .map((s) => getItem(s.item).name);
  return names.join(' or ') || type;
}
