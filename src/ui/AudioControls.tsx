import { useEffect, useState } from 'preact/hooks';
import { audio, SONGS } from './audio';

/** Mute, song picker and skip, in the top bar. */
export function AudioControls() {
  const [, redraw] = useState(0);
  useEffect(() => audio.onChange(() => redraw((n) => n + 1)), []);
  const { muted, song } = audio.settings;
  return (
    <span class="audio-controls">
      <button
        class="btn small icon-btn"
        aria-pressed={muted}
        aria-label={muted ? 'Unmute' : 'Mute'}
        title={muted ? 'Unmute' : 'Mute'}
        onClick={() => audio.setMuted(!muted)}
      >
        {muted ? '🔇' : '🔊'}
      </button>
      <label class="song-pick">
        <span aria-hidden="true">♪</span>
        <select aria-label="Music" value={song} disabled={muted} onChange={(e) => audio.setSong(Number(e.currentTarget.value))}>
          <option value={-1}>Music off</option>
          {SONGS.map((s, i) => (
            <option key={s.name} value={i}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <button class="btn small icon-btn" aria-label="Next song" title="Next song" disabled={muted || song < 0} onClick={() => audio.skip()}>
        ⏭
      </button>
    </span>
  );
}
