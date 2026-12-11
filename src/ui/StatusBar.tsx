import { BALANCE } from '../data/balance';
import { isDay } from '../core/machines';
import type { GameState } from '../core/state';
import { Bar } from './common';
import { fmt } from './format';

export function StatusBar({ state }: { state: GameState }) {
  const p = state.power;
  const net = p.generated - p.used;
  let eta = '';
  if (net < 0 && p.stored > 0) {
    const secs = Math.floor(p.stored / -net / BALANCE.ticksPerSecond);
    eta = `empty in ${Math.floor(secs / 60)}m ${secs % 60}s`;
  } else if (net > 0 && p.capacity > 0 && p.stored < p.capacity) {
    eta = 'charging';
  } else if (p.capacity > 0 && p.stored >= p.capacity) {
    eta = 'full';
  }
  const brownout = p.ratio < 1000;
  return (
    <footer class={`statusbar ${brownout ? 'brownout' : ''}`}>
      <div class="power">
        <span class="pw-label" aria-hidden="true">⚡</span>
        <span class="pw-gen" title="Generated per tick">+{fmt(p.generated)}</span>
        <span class="pw-use" title="Used per tick">−{fmt(p.used)} J/t</span>
        {brownout && <span class="status bad">Brownout: machines at {Math.round(p.ratio / 10)}%</span>}
      </div>
      <div class="battery">
        <span aria-hidden="true">🔋</span>
        <Bar value={p.stored} max={p.capacity || 1} kind="energy" label={`${fmt(p.stored)} / ${fmt(p.capacity)} J`} />
        <span class="muted small">{eta}</span>
      </div>
      {state.effects.offline > 0 && <span class="status bad">{state.effects.offlineCause || 'Offline'}</span>}
      {state.effects.sick > 0 && <span class="status warn">Sick</span>}
      <div class="daynight muted small">{isDay(state.tick) ? '☀ Day' : '☾ Night'}</div>
      <div class="muted small">
        {fmt(state.stats.clicks)} clicks · {fmt(state.stats.crafts)} crafts · {fmt(state.stats.smelted)} smelted
      </div>
    </footer>
  );
}
