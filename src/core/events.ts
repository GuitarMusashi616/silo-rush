import type { ContextId, ItemId, Stack } from './types';

/** Things that happened, emitted by the simulation so the UI can animate them. */
export type GameEvent =
  | { type: 'hit'; ctx: ContextId; target: string; progress: number; hardness: number }
  | { type: 'gathered'; ctx: ContextId; target: string; drops: Stack[] }
  | { type: 'blocked'; ctx: ContextId; reason: string }
  | { type: 'toolBroke'; item: ItemId; replacedWith: ItemId | null }
  | { type: 'crafted'; recipe: string; times: number; consumed: Stack[]; produced: Stack[]; toolsUsed: ItemId[] }
  | { type: 'craftFailed'; recipe: string; reason: string }
  | { type: 'machineOutput'; uid: number; produced: Stack; consumed: Stack }
  | { type: 'placed'; uid: number; item: ItemId }
  | { type: 'pickedUp'; uid: number; item: ItemId }
  | { type: 'upgraded'; uid: number; item: ItemId }
  | { type: 'loaded'; uid: number; stack: Stack; slot: 'input' | 'fuel' | 'infuse' }
  | { type: 'unloaded'; uid: number; stack: Stack }
  | { type: 'trashed'; item: ItemId; n: number }
  | { type: 'untrashed'; item: ItemId; n: number }
  | { type: 'unlock'; key: string }
  | { type: 'split'; key: string; tick: number }
  | { type: 'error'; message: string }
  // Survival
  | { type: 'hurt'; damage: number; source: string }
  | { type: 'died'; source: string; levels: number }
  | { type: 'respawned' }
  | { type: 'exploded'; ctx: ContextId; target: string }
  | { type: 'discovered'; ctx: ContextId; zone: string }
  | { type: 'biomeFound'; ctx: ContextId; zone: string }
  | { type: 'traded'; id: string; times: number }
  | { type: 'findCleared'; ctx: ContextId; zone: string }
  | { type: 'ate'; item: ItemId }
  | { type: 'levelUp'; level: number }
  | { type: 'enchanted'; item: ItemId; ench: Record<string, number> }
  | { type: 'repaired'; item: ItemId }
  | { type: 'ground'; item: ItemId }
  // Combat. `side` is the player index the event is about (the store's `me` is the local player).
  | { type: 'assembled'; side: number; uid: number; tier: number }
  | { type: 'launcherUpgraded'; uid: number; tier: number }
  | { type: 'armed'; side: number; uid: number; item: ItemId }
  | { type: 'disarmed'; side: number; uid: number; item: ItemId }
  | { type: 'launched'; side: number; uid: number; missile: number; item: ItemId; eta: number }
  // Until a missile hits or is shot down, its target isn't told what it is: no `item` here.
  | { type: 'detected'; side: number; missile: number; eta: number }
  | { type: 'abmFired'; side: number; missile: number }
  | { type: 'empFired'; side: number }
  | { type: 'intercepted'; side: number; missile: number; item: ItemId; by: 'abm' | 'emp' }
  | { type: 'abmMissed'; side: number; missile: number }
  | {
      type: 'impact';
      side: number;
      missile: number;
      item: ItemId;
      damage: number;
      absorbed: number;
      wrecked: ItemId[];
      effect: string | null;
    }
  | { type: 'gameOver'; winner: number };
