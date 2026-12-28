// @vitest-environment happy-dom
// The War Room keeps incoming missiles a mystery and triggers the EMP Tower.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it } from 'vitest';
import type { Action } from '../core/game';
import { createMatch, matchApply, matchStep } from '../core/match';
import type { GameStore } from './store';
import { WarRoom } from './WarRoom';

let root: HTMLElement | null = null;
afterEach(() => {
  if (root) act(() => render(null, root!));
  document.body.innerHTML = '';
  root = null;
});

it('never shows what is coming or loaded, and the EMP button destroys it', () => {
  const match = createMatch(7, { distance: 800, difficulty: 'recruit' });
  match.rival = null;
  const [me, foe] = match.players as [(typeof match.players)[0], (typeof match.players)[0]];
  for (const [side, item] of [[0, 'basic_energy_cube'], [1, 'basic_energy_cube'], [0, 'radar_station'], [0, 'emp_tower']] as const) {
    match.players[side]!.inv[item] = 1;
    matchApply(match, side, { t: 'place', item });
  }
  matchStep(match);
  me.power.stored = foe.power.stored = 1_000_000;
  me.emp.charge = 1_200_000;
  foe.silos.push({ uid: 900, tier: 2, missile: 'nuclear_missile', cooldown: 0 }, { uid: 901, tier: 2, missile: 'nuclear_missile', cooldown: 0 });

  root = document.body.appendChild(document.createElement('div'));
  const store = {
    match,
    me: 0,
    rivalName: 'Foe',
    onEvents: () => () => {},
    dispatch: (a: Action) => matchApply(match, 0, a),
  } as unknown as GameStore;
  const draw = () => act(() => render(<WarRoom store={store} state={me} />, root!));

  matchApply(match, 1, { t: 'fire', uid: 900 });
  while (match.missiles[0]!.dist - match.missiles[0]!.pos > 140_000) matchStep(match);
  draw();
  expect(root.textContent).toContain('Unknown missile');
  expect(root.textContent).toContain('In EMP range');
  expect(root.innerHTML).not.toMatch(/nuclear|s-nuke/i);

  act(() => root!.querySelector<HTMLElement>('.btn.emp')!.click());
  matchStep(match);
  draw();
  expect(match.missiles).toHaveLength(0);
  expect(root.textContent).toContain('EMP pulse destroyed Nuclear Missile');
  expect(root.textContent).toContain('Pulse active');
});
