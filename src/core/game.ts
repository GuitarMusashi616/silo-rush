// The single entry point for changing game state. Every player, AI and (later)
// remote peer goes through applyAction(), so matches can be replayed and
// verified from an action log.
import { craft } from './crafting';
import type { GameEvent } from './events';
import { click, equip, setZone, stepFight, trade, unequip } from './gather';
import { ITEMS } from '../data/items';
import { anvilBook, anvilCombine, anvilMerge, anvilRepair, eat, enchant, grind, moveShelf, setFood, stepSurvival, takeOffArmor, wearArmor, type EnchantTarget } from './survival';
import { trash, undoTrash } from './inventory';
import { armSilo, assembleLauncher, disarmSilo, dismantleLauncher, upgradeLauncher } from './launchers';
import { firePulse, installUpgrade, loadMachine, moveMachine, pickUpMachine, placeMachine, refreshUnlocks, removeUpgrade, setFeed, setSide, stepMachines, unloadMachine, upgradeMachine, type Port } from './machines';
import type { GameState, PortId, Side } from './state';
import type { ArmorSlot, ContextId, ItemId, ToolKind } from './types';

export type Action =
  | { t: 'click'; ctx: ContextId }
  | { t: 'zone'; ctx: ContextId; zone: string }
  /** `piece`: which stored piece of it (inventory.ts), -1 for a new one. Left out: the best. */
  | { t: 'equip'; item: ItemId; piece?: number }
  | { t: 'unequip'; gear: 'tool'; slot: ToolKind }
  | { t: 'unequip'; gear: 'armor'; slot: ArmorSlot }
  | { t: 'eat'; item: ItemId }
  /** Pick the food eaten automatically when hungry (null for none). */
  | { t: 'food'; item: ItemId | null }
  | { t: 'enchant'; uid: number; target: EnchantTarget; option: number }
  | { t: 'shelf'; uid: number; delta: 1 | -1 }
  | { t: 'repair'; target: EnchantTarget }
  | { t: 'applyBook'; target: EnchantTarget; book: ItemId }
  | { t: 'mergeBooks'; book: ItemId }
  /** Use up a stored piece of the same item to repair and enchant the target. */
  | { t: 'combine'; target: EnchantTarget; piece: number }
  | { t: 'grind'; target: EnchantTarget }
  | { t: 'craft'; recipe: string; times: number }
  /** Place a machine, at a cell of the base grid if one is given. */
  | { t: 'place'; item: ItemId; at?: number | null }
  | { t: 'move'; uid: number; at: number }
  | { t: 'pickup'; uid: number }
  | { t: 'load'; uid: number; item: ItemId; n: number; slot?: Port; lane?: number }
  | { t: 'unload'; uid: number; slot: Port | 'out'; lane?: number }
  | { t: 'side'; uid: number; port: PortId; side: Side | null }
  | { t: 'feed'; uid: number; port: PortId; item: ItemId | null }
  | { t: 'trade'; id: string; times: number }
  | { t: 'upgrade'; uid: number; kind: 'speed' | 'energy' }
  | { t: 'removeUpgrade'; uid: number; kind: 'speed' | 'energy' }
  /** Turn a machine into the next one up, in place. `using`: the factory upgrade dropped on it. */
  | { t: 'upgradeMachine'; uid: number; using?: ItemId }
  | { t: 'trash'; item: ItemId; n: number; piece?: number }
  | { t: 'untrash' }
  /** Set up a crafted launcher. */
  | { t: 'assemble' }
  /** Raise a launcher one tier. `using`: the upgrade dropped on it. */
  | { t: 'upgradeLauncher'; uid: number; using?: ItemId }
  | { t: 'dismantle'; uid: number }
  | { t: 'arm'; uid: number; item: ItemId }
  | { t: 'disarm'; uid: number }
  /** Trigger the EMP Tower. */
  | { t: 'pulse' }
  /** Needs a match (two bases): handled by matchApply(). */
  | { t: 'fire'; uid: number };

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
      if (ITEMS.get(a.item)?.armor) wearArmor(state, a.item, events, a.piece);
      else equip(state, a.item, events, a.piece);
      break;
    case 'unequip':
      if (a.gear === 'armor') takeOffArmor(state, a.slot);
      else unequip(state, a.slot);
      break;
    case 'eat':
      if (state.player.food >= 20) events.push({ type: 'error', message: "You're full" });
      else eat(state, a.item, events);
      break;
    case 'food':
      setFood(state, a.item, events);
      break;
    case 'enchant':
      enchant(state, a.uid, a.target, a.option, events);
      break;
    case 'shelf':
      moveShelf(state, a.uid, a.delta);
      break;
    case 'repair':
      anvilRepair(state, a.target, events);
      break;
    case 'applyBook':
      anvilBook(state, a.target, a.book, events);
      break;
    case 'mergeBooks':
      anvilMerge(state, a.book, events);
      break;
    case 'combine':
      anvilCombine(state, a.target, a.piece, events);
      break;
    case 'grind':
      grind(state, a.target, events);
      break;
    case 'craft':
      craft(state, a.recipe, a.times, events);
      break;
    case 'place':
      placeMachine(state, a.item, events, a.at ?? null);
      break;
    case 'move':
      moveMachine(state, a.uid, a.at);
      break;
    case 'pickup':
      pickUpMachine(state, a.uid, events);
      break;
    case 'load':
      loadMachine(state, a.uid, a.item, a.n, events, a.slot, a.lane);
      break;
    case 'unload':
      unloadMachine(state, a.uid, a.slot, events, a.lane);
      break;
    case 'side':
      setSide(state, a.uid, a.port, a.side);
      break;
    case 'feed':
      setFeed(state, a.uid, a.port, a.item, events);
      break;
    case 'trade':
      trade(state, a.id, a.times, events);
      break;
    case 'upgrade':
      installUpgrade(state, a.uid, a.kind, events);
      break;
    case 'removeUpgrade':
      removeUpgrade(state, a.uid, a.kind, events);
      break;
    case 'upgradeMachine':
      upgradeMachine(state, a.uid, events, a.using);
      break;
    case 'trash':
      trash(state, a.item, a.n, events, a.piece);
      break;
    case 'untrash':
      undoTrash(state, events);
      break;
    case 'assemble':
      assembleLauncher(state, events);
      break;
    case 'upgradeLauncher':
      upgradeLauncher(state, a.uid, events, a.using);
      break;
    case 'dismantle':
      dismantleLauncher(state, a.uid, events);
      break;
    case 'arm':
      armSilo(state, a.uid, a.item, events);
      break;
    case 'disarm':
      disarmSilo(state, a.uid, events);
      break;
    case 'pulse':
      firePulse(state, events);
      break;
    case 'fire':
      events.push({ type: 'error', message: 'Launching needs a match' });
      break;
  }
  refreshUnlocks(state, events);
  return events;
}

/** Advance the world by one tick (1/20 s). */
export function step(state: GameState): GameEvent[] {
  const events: GameEvent[] = [];
  stepMachines(state, events);
  stepSurvival(state, events);
  stepFight(state, events);
  for (const s of state.silos) if (s.cooldown > 0) s.cooldown--;
  const fx = state.effects;
  if (fx.sick > 0) fx.sick--;
  if (fx.offline > 0 && --fx.offline === 0) fx.offlineCause = '';
  state.tick++;
  return events;
}
