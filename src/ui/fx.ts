// Visual feedback layer: items fly between the gather target, inventory,
// machines and the workbench so the player always sees what was used and made.
// Pure DOM + Web Animations, driven by simulation events.
import { GOALS } from '../data/goals';
import { getItem } from '../data/items';
import { getContext } from '../data/gathering';
import type { ContextId } from '../core/types';
import { enchantLabel } from '../data/enchants';
import type { GameEvent } from '../core/events';
import { fmtTime } from './format';
import { iconSvg } from './icons';
import type { GameStore } from './store';

let layer: HTMLDivElement | null = null;
let toastBox: HTMLDivElement | null = null;
const lastMachineFx = new Map<number, number>();
let craftBusyUntil = 0;

const UNLOCK_TEXT: Record<string, string> = {
  table: '3×3 crafting unlocked',
  nether: 'The Nether is open!',
};

export function initFx(store: GameStore): () => void {
  layer = document.createElement('div');
  layer.className = 'fx-layer';
  document.body.appendChild(layer);
  toastBox = document.createElement('div');
  toastBox.className = 'toasts';
  document.body.appendChild(toastBox);
  const off = store.onEvents((events) => handle(events, store.me));
  return () => {
    off();
    layer?.remove();
    toastBox?.remove();
  };
}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function el(selector: string): Element | null {
  return document.querySelector(selector);
}

function invRect(item: string): DOMRect | null {
  return (el(`[data-inv="${CSS.escape(item)}"]`) ?? el('[data-inv-panel]'))?.getBoundingClientRect() ?? null;
}

/** Run after Preact has re-rendered (the store notifies on the next frame). */
function afterRender(fn: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}

function center(r: DOMRect): { x: number; y: number } {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

interface FlyOpts {
  delay?: number;
  duration?: number;
  size?: number;
  onArrive?: () => void;
}

export function fly(item: string, from: DOMRect, to: DOMRect, opts: FlyOpts = {}): void {
  if (!layer) return;
  if (reduceMotion()) {
    opts.onArrive?.();
    return;
  }
  const size = opts.size ?? 26;
  const node = document.createElement('div');
  node.className = 'fx-item';
  node.innerHTML = iconSvg(item, size);
  const a = center(from);
  const b = center(to);
  node.style.left = `${a.x - size / 2}px`;
  node.style.top = `${a.y - size / 2}px`;
  layer.appendChild(node);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lift = Math.min(80, Math.abs(dx) * 0.25 + 20);
  const anim = node.animate(
    [
      { transform: 'translate(0,0) scale(0.6)', opacity: 0 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - lift}px) scale(1.15)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.85)`, opacity: 1 },
    ],
    { duration: opts.duration ?? 520, delay: opts.delay ?? 0, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'both' },
  );
  anim.onfinish = () => {
    node.remove();
    opts.onArrive?.();
  };
}

export function floatText(text: string, at: DOMRect, kind: 'plus' | 'minus' | 'info' = 'plus', delay = 0): void {
  if (!layer) return;
  const node = document.createElement('div');
  node.className = `fx-text fx-${kind}`;
  node.textContent = text;
  const c = center(at);
  node.style.left = `${c.x}px`;
  node.style.top = `${c.y - 10}px`;
  layer.appendChild(node);
  const anim = node.animate(
    [
      { transform: 'translate(-50%, 0)', opacity: 0 },
      { transform: 'translate(-50%, -8px)', opacity: 1, offset: 0.15 },
      { transform: 'translate(-50%, -34px)', opacity: 0 },
    ],
    { duration: 1100, delay, easing: 'ease-out', fill: 'both' },
  );
  anim.onfinish = () => node.remove();
}

let lastToast = { text: '', at: 0 };

export function toast(text: string, kind: 'good' | 'bad' | 'split' = 'good'): void {
  if (!toastBox) return;
  // Mashing a blocked action shouldn't stack identical warnings.
  const now = performance.now();
  if (text === lastToast.text && now - lastToast.at < 1500) return;
  lastToast = { text, at: now };
  const node = document.createElement('div');
  node.className = `toast toast-${kind}`;
  node.textContent = text;
  toastBox.appendChild(node);
  while (toastBox.children.length > 4) toastBox.firstChild?.remove();
  setTimeout(() => node.classList.add('toast-out'), kind === 'bad' ? 1800 : 3200);
  setTimeout(() => node.remove(), kind === 'bad' ? 2300 : 3700);
}

function pulse(selector: string, cls: string): void {
  const node = el(selector) as HTMLElement | null;
  if (!node) return;
  node.classList.remove(cls);
  void node.offsetWidth; // restart the CSS animation
  node.classList.add(cls);
}

function handle(events: GameEvent[], me: number): void {
  let gatherFx = 0;
  for (const e of events) {
    switch (e.type) {
      case 'hit':
        pulse('[data-gather-target]', 'hit');
        break;
      case 'gathered': {
        pulse('[data-gather-target]', 'break');
        const from = el('[data-gather-target]')?.getBoundingClientRect();
        if (!from || gatherFx++ > 2) break;
        afterRender(() => {
          e.drops.forEach((d, i) => {
            const to = invRect(d.item);
            if (!to) return;
            fly(d.item, from, to, { delay: i * 70, onArrive: () => floatText(`+${d.n}`, to, 'plus') });
          });
        });
        break;
      }
      case 'crafted':
        animateCraft(e);
        break;
      case 'machineOutput': {
        const now = performance.now();
        if (now - (lastMachineFx.get(e.uid) ?? 0) < 250) break;
        lastMachineFx.set(e.uid, now);
        const from = el(`[data-machine="${e.uid}"]`)?.getBoundingClientRect();
        if (!from) break;
        afterRender(() => {
          const to = invRect(e.produced.item);
          if (to) fly(e.produced.item, from, to, { size: 22, onArrive: () => floatText(`+${e.produced.n}`, to, 'plus') });
        });
        break;
      }
      case 'loaded': {
        const from = invRect(e.stack.item);
        if (!from) break;
        afterRender(() => {
          const to = el(`[data-machine="${e.uid}"]`)?.getBoundingClientRect();
          if (to) {
            fly(e.stack.item, from, to, { size: 22 });
            floatText(`-${e.stack.n}`, from, 'minus');
          }
        });
        break;
      }
      case 'unloaded':
      case 'disarmed': {
        const uid = e.uid;
        const item = e.type === 'unloaded' ? e.stack.item : e.item;
        const n = e.type === 'unloaded' ? e.stack.n : 1;
        const from = el(`[data-machine="${uid}"], [data-silo="${uid}"]`)?.getBoundingClientRect();
        if (!from) break;
        afterRender(() => {
          const to = invRect(item);
          if (to) fly(item, from, to, { size: 22, onArrive: () => floatText(`+${n}`, to, 'plus') });
        });
        break;
      }
      case 'trashed': {
        const from = invRect(e.item);
        if (!from) break;
        afterRender(() => {
          const to = el('[data-trash]')?.getBoundingClientRect();
          if (to) fly(e.item, from, to, { size: 24, onArrive: () => pulse('[data-trash]', 'gulp') });
          floatText(`-${e.n}`, from, 'minus');
        });
        break;
      }
      case 'untrashed': {
        const from = el('[data-trash]')?.getBoundingClientRect();
        if (!from) break;
        afterRender(() => {
          const to = invRect(e.item);
          if (to) fly(e.item, from, to, { size: 24, onArrive: () => floatText(`+${e.n}`, to, 'plus') });
        });
        break;
      }
      case 'upgraded':
        toast(`⇧ Upgraded to ${getItem(e.item).name}`, 'good');
        afterRender(() => pulse(`[data-machine="${e.uid}"]`, 'pop'));
        break;
      case 'launcherUpgraded':
        toast(`⇧ Launcher upgraded to Tier ${e.tier}`, 'good');
        afterRender(() => pulse(`[data-silo="${e.uid}"]`, 'pop'));
        break;
      case 'hurt':
        pulse('.survival', 'flash-hurt');
        if (e.source === 'starving') break;
        pulse('[data-gather-target]', 'flash-hurt');
        break;
      case 'died':
        toast(`You were killed by ${e.source === 'starving' ? 'hunger' : e.source}${e.levels ? ` and lost ${e.levels} levels` : ''}.`, 'bad');
        break;
      case 'discovered':
        toast(`✦ You found a ${zoneName(e.ctx, e.zone)}!`, 'split');
        break;
      case 'biomeFound':
        toast(`🧭 New biome: ${zoneName(e.ctx, e.zone)}! It stays on the map.`, 'split');
        break;
      case 'ate':
        pulse('.food-slot', 'fx-ate');
        break;
      case 'findCleared':
        toast(`${zoneName(e.ctx, e.zone)} cleared out.`, 'good');
        break;
      case 'exploded':
        shake();
        break;
      case 'levelUp':
        if (e.level % 5 === 0) toast(`Level ${e.level}!`, 'split');
        break;
      case 'enchanted':
        toast(
          `${getItem(e.item).name}: ${Object.entries(e.ench)
            .map(([id, l]) => enchantLabel(id, l))
            .join(', ')}`,
          'split',
        );
        break;
      case 'toolBroke':
        toast(
          e.replacedWith
            ? `${getItem(e.item).name} broke. Switched to ${getItem(e.replacedWith).name}.`
            : `${getItem(e.item).name} broke!`,
          'bad',
        );
        break;
      case 'unlock':
        toast(UNLOCK_TEXT[e.key] ?? `Unlocked ${e.key}`, 'good');
        break;
      case 'split': {
        const g = GOALS.find((x) => x.id === e.key);
        if (g) toast(`✓ ${getItem(g.item).name} at ${fmtTime(e.tick)}`, 'split');
        break;
      }
      case 'blocked':
      case 'craftFailed':
        toast(e.reason, 'bad');
        break;
      case 'error':
        toast(e.message, 'bad');
        break;
      case 'launched':
        if (e.side === me) {
          pulse(`[data-silo="${e.uid}"]`, 'pop');
          toast(`🚀 ${getItem(e.item).name} away: impact in ${Math.ceil(e.eta / 20)}s`, 'good');
        }
        break;
      case 'detected':
        if (e.side === me) toast(`📡 Unknown missile incoming: ${Math.ceil(e.eta / 20)}s`, 'bad');
        break;
      case 'intercepted':
        toast(
          e.side === me
            ? `🎯 ${e.by === 'emp' ? 'EMP pulse' : 'ABM'} destroyed an incoming ${getItem(e.item).name}`
            : `Your ${getItem(e.item).name} was shot down`,
          e.side === me ? 'good' : 'bad',
        );
        break;
      case 'abmMissed':
        if (e.side === me) toast('ABM missed its target!', 'bad');
        break;
      case 'empFired':
        if (e.side === me) toast('⚡ EMP pulse!', 'good');
        break;
      case 'impact': {
        if (e.effect === 'heal') {
          toast(`💚 Base repaired +${-e.damage || 0} HP`, 'good');
          break;
        }
        if (e.item === 'decoy_missile') {
          toast(e.side === me ? 'The missile was a decoy' : 'Your Decoy Missile came down', 'good');
          break;
        }
        const bits = [`−${e.damage} HP`];
        if (e.absorbed) bits.push(`shield −${e.absorbed}`);
        if (e.wrecked.length) bits.push(`wrecked ${e.wrecked.map((w) => getItem(w).name).join(', ')}`);
        if (e.side === me) {
          toast(`💥 Hit by ${getItem(e.item).name}: ${bits.join(' · ')}`, 'bad');
          shake();
        } else toast(`💥 Your ${getItem(e.item).name} hit: ${bits.join(' · ')}`, 'split');
        break;
      }
    }
  }
}

/**
 * Crafting animation: each ingredient flies from its inventory slot into its
 * cell on the Workbench grid, then the result pops out and flies to storage.
 */
function animateCraft(e: Extract<GameEvent, { type: 'crafted' }>): void {
  // Measure sources now, before the inventory re-renders (slots may vanish).
  const sources = new Map<string, DOMRect>();
  for (const s of e.consumed) {
    const r = invRect(s.item);
    if (r) sources.set(s.item, r);
  }
  for (const t of e.toolsUsed) {
    const r = invRect(t);
    if (r) sources.set(t, r);
  }
  const fast = performance.now() < craftBusyUntil;
  const step = fast ? 25 : 55;
  const duration = fast ? 300 : 480;
  afterRender(() => {
    const cells = [...document.querySelectorAll<HTMLElement>('[data-wb-cell]')];
    let last = 0;
    cells.forEach((cell, i) => {
      const item = cell.dataset.wbItem;
      if (!item) return;
      const from = sources.get(item);
      const delay = i * step;
      last = Math.max(last, delay + duration);
      if (!from) {
        cell.classList.remove('pending');
        return;
      }
      fly(item, from, cell.getBoundingClientRect(), {
        delay,
        duration,
        size: 24,
        onArrive: () => cell.classList.remove('pending'),
      });
    });
    for (const s of e.consumed) {
      const from = sources.get(s.item);
      if (from) floatText(`-${s.n}`, from, 'minus');
    }
    const out = document.querySelector<HTMLElement>('[data-wb-out]');
    craftBusyUntil = performance.now() + last + 300;
    window.setTimeout(() => {
      if (!out) return;
      out.classList.remove('pending');
      pulse('[data-wb-out]', 'pop');
      const outRect = out.getBoundingClientRect();
      e.produced.forEach((p, i) => {
        const to = invRect(p.item);
        if (to) fly(p.item, outRect, to, { delay: 120 + i * 80, onArrive: () => floatText(`+${p.n}`, to, 'plus') });
      });
    }, last);
  });
}

function shake(): void {
  if (reduceMotion()) return;
  const app = document.querySelector('.app');
  app?.animate(
    [
      { transform: 'translate(0,0)' },
      { transform: 'translate(-6px,3px)' },
      { transform: 'translate(5px,-4px)' },
      { transform: 'translate(-3px,2px)' },
      { transform: 'translate(0,0)' },
    ],
    { duration: 380 },
  );
  const flash = document.createElement('div');
  flash.className = 'fx-flash';
  layer?.appendChild(flash);
  flash.animate([{ opacity: 0.55 }, { opacity: 0 }], { duration: 600 }).onfinish = () => flash.remove();
}

function zoneName(ctx: ContextId, zone: string): string {
  return getContext(ctx).zones.find((z) => z.id === zone)?.name ?? zone;
}
