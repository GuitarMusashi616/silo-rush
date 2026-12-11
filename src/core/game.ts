// The single entry point for changing game state. Every player, AI and (later)
// remote peer goes through applyAction(), so matches can be replayed and
// verified from an action log.
import { craft } from './crafting';
import type { GameEvent } from './events';
import { click, equip, setZone } from './gather';
import { installUpgrade, loadMachine, pickUpMachine, placeMachine, refreshUnlocks, setAutoFeed, stepMachines, unloadMachine } from './machines';
import type { GameState } from './state';
import type { ContextId, ItemId } from './types';

export type Action =
  | { t: 'click'; ctx: ContextId }
  | { t: 'zone'; ctx: ContextId; zone: string }
  | { t: 'equip'; item: ItemId }
  | { t: 'craft'; recipe: string; times: number }
  | { t: 'place'; item: ItemId }
  | { t: 'pickup'; uid: number }
  | { t: 'load'; uid: number; item: ItemId; n: number; slot?: 'input' | 'fuel' | 'infuse' }
  | { t: 'unload'; uid: number }
  | { t: 'autofeed'; uid: number; on: boolean }
  | { t: 'upgrade'; uid: number; kind: 'speed' | 'energy' };

export function applyAction(state: GameState, a: Action): GameEvent[] {
  const events: GameEvent[] = [];
  switch (a.t) {
    case 'click':
      click(state, a.ctx, events);
      break;
    case 'zone':
      setZone(state, a.ctx, a.zone, events);
      break;
    case 'equip':
      equip(state, a.item, events);
      break;
    case 'craft':
      craft(state, a.recipe, a.times, events);
      break;
    case 'place':
      placeMachine(state, a.item, events);
      break;
    case 'pickup':
      pickUpMachine(state, a.uid, events);
      break;
    case 'load':
      loadMachine(state, a.uid, a.item, a.n, events, a.slot);
      break;
    case 'unload':
      unloadMachine(state, a.uid);
      break;
    case 'autofeed':
      setAutoFeed(state, a.uid, a.on, events);
      break;
    case 'upgrade':
      installUpgrade(state, a.uid, a.kind, events);
      break;
  }
  refreshUnlocks(state, events);
  return events;
}

/** Advance the world by one tick (1/20 s). */
export function step(state: GameState): GameEvent[] {
  const events: GameEvent[] = [];
  stepMachines(state, events);
  state.tick++;
  return events;
}
