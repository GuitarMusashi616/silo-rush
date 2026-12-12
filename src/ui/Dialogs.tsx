import { useEffect, useRef, useState } from 'preact/hooks';
import { DISTANCES } from '../data/combat';
import type { Match, MatchOptions } from '../core/match';
import { getRival, RIVALS, type Difficulty } from '../core/rival';
import { fmt, fmtTime } from './format';

function Modal({ children, onClose, label }: { children: preact.ComponentChildren; onClose?: () => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('button.primary, button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Keys still held from the game (Space was clicking) must not press a button
  // the moment the dialog opens: ignore Space and Enter until they are released
  // and pressed again, and for at least a second.
  useEffect(() => {
    const opened = performance.now();
    let fresh = false;
    const guard = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== 'Enter') return;
      if (e.type === 'keydown' && !e.repeat && performance.now() - opened > 1000) fresh = true;
      // preventDefault only: the game's own key handlers still need the keyup.
      if (!fresh) e.preventDefault();
      if (e.type === 'keyup') fresh = false;
    };
    window.addEventListener('keydown', guard, true);
    window.addEventListener('keyup', guard, true);
    return () => {
      window.removeEventListener('keydown', guard, true);
      window.removeEventListener('keyup', guard, true);
    };
  }, []);
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div class="modal" role="dialog" aria-modal="true" aria-label={label} ref={ref}>
        {children}
      </div>
    </div>
  );
}

export function NewGameDialog({ initial, onStart, onClose }: { initial: MatchOptions; onStart: (o: MatchOptions) => void; onClose?: () => void }) {
  const [difficulty, setDifficulty] = useState<Difficulty>(initial.difficulty);
  const [distance, setDistance] = useState(initial.distance);
  return (
    <Modal label="New match" onClose={onClose}>
      <h2>New match</h2>
      <p class="muted small">Race to missiles and flatten the rival's base before it flattens yours. Bases have 1,000 HP.</p>
      <div class="sub">Rival</div>
      <div class="choice-grid">
        {RIVALS.map((r) => (
          <button key={r.id} class={`choice ${difficulty === r.id ? 'active' : ''}`} aria-pressed={difficulty === r.id} onClick={() => setDifficulty(r.id)}>
            <b>{r.name}</b>
            <span class="muted tiny">{r.blurb}</span>
          </button>
        ))}
      </div>
      <div class="sub">Distance</div>
      <div class="choice-grid">
        {DISTANCES.map((d) => (
          <button key={d.id} class={`choice ${distance === d.blocks ? 'active' : ''}`} aria-pressed={distance === d.blocks} onClick={() => setDistance(d.blocks)}>
            <b>
              {d.name} · {fmt(d.blocks)}
            </b>
            <span class="muted tiny">{d.blurb}</span>
          </button>
        ))}
      </div>
      <p class="muted tiny">This rival follows a fixed timetable. A real AI opponent that gathers and crafts comes next.</p>
      <div class="modal-actions">
        {onClose && (
          <button class="btn" onClick={onClose}>
            Cancel
          </button>
        )}
        <button class="btn primary" onClick={() => onStart({ difficulty, distance })}>
          Start match
        </button>
      </div>
    </Modal>
  );
}

export function GameOverDialog({ match, onAgain }: { match: Match; onAgain: () => void }) {
  const won = match.winner === 0;
  const you = match.players[0]!;
  const them = match.players[1]!;
  const plan = match.rival ? getRival(match.rival.difficulty) : null;
  return (
    <Modal label={won ? 'Victory' : 'Defeat'}>
      <h2 class={won ? 'victory' : 'defeat'}>{won ? '🏆 Victory' : '☠ Defeat'}</h2>
      <p>
        {won ? `You destroyed the ${plan?.name ?? 'rival'}'s base` : `The ${plan?.name ?? 'rival'} destroyed your base`} at{' '}
        <b>{fmtTime(match.endedAt ?? match.tick)}</b>.
      </p>
      <table class="stats">
        <thead>
          <tr>
            <th />
            <th>You</th>
            <th>{plan?.name ?? 'Rival'}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Missiles fired</td>
            <td>{you.combat.fired}</td>
            <td>{them.combat.fired}</td>
          </tr>
          <tr>
            <td>Hits</td>
            <td>{you.combat.hits}</td>
            <td>{them.combat.hits}</td>
          </tr>
          <tr>
            <td>Shot down</td>
            <td>{you.combat.intercepted}</td>
            <td>{them.combat.intercepted}</td>
          </tr>
          <tr>
            <td>Damage dealt</td>
            <td>{you.combat.damageDealt}</td>
            <td>{them.combat.damageDealt}</td>
          </tr>
          <tr>
            <td>Base HP left</td>
            <td>{you.base.hp}</td>
            <td>{them.base.hp}</td>
          </tr>
        </tbody>
      </table>
      <div class="modal-actions">
        <button class="btn primary" onClick={onAgain}>
          New match
        </button>
      </div>
    </Modal>
  );
}
