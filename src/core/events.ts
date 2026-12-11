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
  | { type: 'loaded'; uid: number; stack: Stack; slot: 'input' | 'fuel' | 'infuse' }
  | { type: 'unlock'; key: string }
  | { type: 'split'; key: string; tick: number }
  | { type: 'error'; message: string };
