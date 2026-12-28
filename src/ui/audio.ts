// Sound effects and music, all synthesized with Web Audio: no sound files.
// The songs are original: each is a chord progression, bass line, arpeggio,
// drums and a melody written out from a fixed seed, so a song always plays
// the same way. Audio starts on the first click or key press (browsers block
// it before that), and the settings are remembered.
import type { GameEvent } from '../core/events';
import type { GameStore } from './store';

const KEY = 'silo-rush-audio';

export interface AudioSettings {
  muted: boolean;
  /** Index into SONGS, or -1 for no music. */
  song: number;
  sfx: number;
  music: number;
}

const DEFAULTS: AudioSettings = { muted: false, song: 0, sfx: 0.6, music: 0.35 };

// ── Songs ───────────────────────────────────────────────────────────────────

interface Song {
  name: string;
  bpm: number;
  /** MIDI note of the key's root. */
  root: number;
  /** Scale steps in semitones. */
  scale: number[];
  /** Chords as scale degrees (0-based), one per bar. */
  chords: number[];
  /** Instruments and feel. */
  lead: OscillatorType;
  arp: OscillatorType;
  bass: OscillatorType;
  drums: 'none' | 'soft' | 'drive';
  /** 16 steps: 1 = play an arpeggio note on this sixteenth. */
  arpPattern: number[];
  /** 16 steps: bass hits (number = scale steps above the chord root, -1 = rest). */
  bassPattern: number[];
  /** How busy the melody is, 0–1. */
  density: number;
  /** A plucked mallet lead on the beat, instead of a held tone. */
  pluck?: boolean;
  seed: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];

export const SONGS: Song[] = [
  {
    name: 'First Light Over the Quarry',
    bpm: 84,
    root: 60,
    scale: MAJOR,
    chords: [0, 5, 3, 4, 0, 5, 1, 4],
    lead: 'triangle',
    arp: 'sine',
    bass: 'triangle',
    drums: 'soft',
    pluck: true,
    arpPattern: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    bassPattern: [0, -1, -1, -1, -1, -1, -1, -1, 4, -1, -1, -1, -1, -1, -1, -1],
    density: 0.45,
    seed: 11,
  },
  {
    name: 'Osmium Lines',
    bpm: 112,
    root: 57,
    scale: DORIAN,
    chords: [0, 6, 5, 6, 0, 6, 3, 4],
    lead: 'square',
    arp: 'square',
    bass: 'sawtooth',
    drums: 'drive',
    pluck: true,
    arpPattern: [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0],
    bassPattern: [0, -1, 0, -1, -1, 0, -1, 4, 0, -1, 0, -1, -1, 0, 7, -1],
    density: 0.6,
    seed: 23,
  },
  {
    name: 'Fortron Hum',
    bpm: 66,
    root: 50,
    scale: MINOR,
    chords: [0, 5, 2, 6, 0, 5, 3, 4],
    lead: 'sine',
    arp: 'triangle',
    bass: 'sine',
    drums: 'none',
    arpPattern: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0],
    bassPattern: [0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
    density: 0.3,
    seed: 37,
  },
  {
    name: 'Silo Countdown',
    bpm: 132,
    root: 52,
    scale: MINOR,
    chords: [0, 5, 6, 0, 0, 3, 6, 4],
    lead: 'sawtooth',
    arp: 'square',
    bass: 'sawtooth',
    drums: 'drive',
    arpPattern: [1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1],
    bassPattern: [0, 0, -1, 0, 0, -1, 0, 0, 0, 0, -1, 0, 7, -1, 4, -1],
    density: 0.7,
    seed: 53,
  },
];

/** A little seeded RNG so each song's melody is always the same. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10000) / 10000;
  };
}

interface Note {
  step: number;
  len: number;
  midi: number;
}

/** One-bar rhythms on the eighth-note grid, for the plucked lead. */
const RHYTHMS = [
  [0, 4, 8, 12],
  [0, 2, 4, 8, 12],
  [0, 4, 6, 8, 12],
  [0, 4, 8, 10, 12],
  [0, 6, 8, 12],
  [0, 8, 12],
  [0, 4, 8],
];

/** A melody locked to the beat: chord tones on beats, steps between them, phrases ending on the root. */
function onBeat(song: Song, r: () => number, bar: number, bars: number): Note[] {
  const deg = song.chords[bar % bars]!;
  const end = bar % 4 === 3;
  const steps = end ? [0, 8] : RHYTHMS[Math.floor(r() * RHYTHMS.length)]!;
  let last = deg + 7 + [0, 2, 4][Math.floor(r() * 3)]!;
  return steps.map((step, i) => {
    if (i > 0) {
      const strong = step % 4 === 0;
      last = strong ? deg + 7 + [0, 2, 4][Math.floor(r() * 3)]! : last + (r() < 0.5 ? -1 : 1);
    }
    if (end && i === steps.length - 1) last = deg + 7;
    const len = (steps[i + 1] ?? 16) - step;
    return { step, len, midi: degree(song, Math.max(deg + 4, Math.min(deg + 12, last))) };
  });
}

/** Write a song's melody: an A section, a variation, a B section, then A again. */
function compose(song: Song): Note[] {
  const r = rng(song.seed);
  const bars = song.chords.length;
  const motif = (bar: number): Note[] => {
    if (song.pluck) return onBeat(song, r, bar, bars);
    const deg = song.chords[bar % bars]!;
    const notes: Note[] = [];
    let step = 0;
    let last = deg + 7;
    while (step < 16) {
      const len = r() < 0.5 ? 2 : r() < 0.6 ? 4 : r() < 0.5 ? 1 : 6;
      if (r() < song.density) {
        // Lean on chord tones on strong beats, move by step otherwise.
        const strong = step % 4 === 0;
        const target = strong ? deg + 7 + [0, 2, 4][Math.floor(r() * 3)]! : last + [-1, 1, -2, 2, 0][Math.floor(r() * 5)]!;
        last = Math.max(deg + 3, Math.min(deg + 13, target));
        notes.push({ step, len: Math.min(len, 16 - step), midi: degree(song, last) });
      }
      step += len;
    }
    return notes;
  };
  const a = Array.from({ length: bars }, (_, b) => motif(b));
  const b = Array.from({ length: bars }, (_, i) => motif(i + 3));
  const out: Note[] = [];
  const sections = [a, a.map((bar, i) => (i % 2 ? b[i]! : bar)), b, a];
  sections.forEach((sec, si) => sec.forEach((bar, bi) => bar.forEach((n) => out.push({ ...n, step: n.step + (si * bars + bi) * 16 }))));
  return out;
}

/** MIDI note of a scale degree (degrees past 7 go up an octave). */
function degree(song: Song, d: number): number {
  const n = song.scale.length;
  const oct = Math.floor(d / n);
  return song.root + oct * 12 + song.scale[((d % n) + n) % n]!;
}

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

// ── The engine ──────────────────────────────────────────────────────────────

class AudioEngine {
  settings: AudioSettings = load();
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private listeners = new Set<() => void>();
  private last = new Map<string, number>();
  // Music playback
  private timer = 0;
  private nextTime = 0;
  private step = 0;
  private melody: Note[] = [];
  private playing = -1;

  /** Create the audio graph (only after a user gesture). */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.settings.muted) void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.apply();
    if (this.settings.song >= 0) this.playSong(this.settings.song);
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      // Not saved: fine.
    }
    this.apply();
    for (const l of this.listeners) l();
  }

  private apply(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.muted ? 0 : 1, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx, t, 0.03);
    this.musicBus.gain.setTargetAtTime(this.settings.music, t, 0.05);
    if (this.settings.muted) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.settings.muted = muted;
    this.unlock();
    this.changed();
  }

  /** Play a song (-1 for none). */
  setSong(i: number): void {
    this.settings.song = i;
    this.changed();
    if (this.ctx) this.playSong(i);
  }

  skip(): void {
    this.setSong((Math.max(0, this.settings.song) + 1) % SONGS.length);
  }

  get current(): number {
    return this.settings.song;
  }

  // ── Music scheduling ─────────────────────────────────────────────────────

  private playSong(i: number): void {
    window.clearInterval(this.timer);
    this.playing = i;
    if (i < 0 || !this.ctx) return;
    const song = SONGS[i]!;
    this.melody = compose(song);
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    // A short look-ahead keeps timing tight; hidden tabs tick slowly, so look further ahead there.
    this.timer = window.setInterval(() => this.schedule(), 50);
    this.schedule();
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || this.playing < 0 || this.settings.muted) return;
    const song = SONGS[this.playing]!;
    const sixteenth = 60 / song.bpm / 4;
    const total = song.chords.length * 16 * 4; // four sections
    const ahead = document.hidden ? 1.5 : 0.25;
    if (this.nextTime < ctx.currentTime - 1) this.nextTime = ctx.currentTime + 0.05; // fell far behind: rejoin
    while (this.nextTime < ctx.currentTime + ahead) {
      this.playStep(song, this.step % total, this.nextTime, sixteenth);
      this.nextTime += sixteenth;
      this.step++;
      // Each song plays through twice, then the next one starts.
      if (this.step >= total * 2) {
        const next = (this.playing + 1) % SONGS.length;
        this.settings.song = next;
        this.changed();
        this.playSong(next);
        return;
      }
    }
  }

  private playStep(song: Song, step: number, t: number, sixteenth: number): void {
    const bars = song.chords.length;
    const bar = Math.floor(step / 16) % bars;
    const s = step % 16;
    const chord = song.chords[bar]!;
    // Pad: the chord, held for the bar.
    if (s === 0) {
      for (const d of [0, 2, 4]) this.voice(hz(degree(song, chord + d) - 12), t, sixteenth * 16, 'triangle', 0.035, 0.4, 0.6, this.musicBus, 900);
    }
    // Arpeggio up and down the chord.
    if (song.arpPattern[s]) {
      const tones = [0, 2, 4, 7, 4, 2];
      const d = chord + tones[(step >> 0) % tones.length]!;
      this.voice(hz(degree(song, d)), t, sixteenth * 0.9, song.arp, 0.035, 0.005, 0.08, this.musicBus, 2400);
    }
    // Bass.
    const b = song.bassPattern[s]!;
    if (b >= 0) this.voice(hz(degree(song, chord) - 24 + b), t, sixteenth * 1.8, song.bass, 0.09, 0.005, 0.1, this.musicBus, 600);
    // Drums.
    if (song.drums !== 'none') {
      if (s % 8 === 0) this.kick(t, song.drums === 'drive' ? 0.5 : 0.3);
      if (s === 4 || s === 12) this.snare(t, song.drums === 'drive' ? 0.18 : 0.08);
      if (song.drums === 'drive' ? s % 2 === 0 : s % 4 === 2) this.hat(t, 0.05);
    }
    // Melody.
    for (const n of this.melody) {
      if (n.step !== step) continue;
      if (song.pluck) this.pluck(hz(n.midi), t);
      else this.voice(hz(n.midi), t, sixteenth * n.len * 0.95, song.lead, song.lead === 'sine' ? 0.09 : 0.05, 0.01, 0.15, this.musicBus, 3000);
    }
  }

  // ── Building blocks ──────────────────────────────────────────────────────

  private voice(
    freq: number,
    t: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    attack: number,
    release: number,
    bus: GainNode,
    cutoff = 8000,
    slideTo?: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + Math.max(attack, dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
    osc.connect(f).connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + dur + release + 0.05);
  }

  private burst(t: number, dur: number, gain: number, type: BiquadFilterType, freq: number, bus: GainNode, sweepTo?: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  /** A soft mallet: instant attack, a quick decay, and a filter that closes as it rings. */
  private pluck(freq: number, t: number): void {
    const ctx = this.ctx!;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3200, t);
    f.frequency.exponentialRampToValueAtTime(700, t + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    f.connect(g).connect(this.musicBus);
    for (const [mult, type, level] of [
      [1, 'triangle', 1],
      [2, 'sine', 0.35],
      [4, 'sine', 0.08],
    ] as const) {
      const osc = ctx.createOscillator();
      const lv = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq * mult;
      lv.gain.value = level;
      osc.connect(lv).connect(f);
      osc.start(t);
      osc.stop(t + 0.6);
    }
  }

  private kick(t: number, gain: number): void {
    this.voice(110, t, 0.12, 'sine', gain, 0.002, 0.08, this.musicBus, 8000, 38);
  }
  private snare(t: number, gain: number): void {
    this.burst(t, 0.14, gain, 'highpass', 1800, this.musicBus);
    this.voice(190, t, 0.05, 'triangle', gain * 0.5, 0.001, 0.05, this.musicBus);
  }
  private hat(t: number, gain: number): void {
    this.burst(t, 0.04, gain, 'highpass', 7000, this.musicBus);
  }

  // ── Sound effects ────────────────────────────────────────────────────────

  /** Play a sound effect, at most once per `gap` ms for the same key. */
  play(name: Sfx, gap = 40): void {
    const ctx = this.ctx;
    if (!ctx || this.settings.muted) return;
    const now = performance.now();
    if (now - (this.last.get(name) ?? 0) < gap) return;
    this.last.set(name, now);
    const t = ctx.currentTime + 0.005;
    const v = (f: number, d: number, type: OscillatorType, g: number, slide?: number, a = 0.003, r = 0.06) =>
      this.voice(f, t, d, type, g, a, r, this.sfxBus, 8000, slide);
    const n = (d: number, g: number, type: BiquadFilterType, f: number, sweep?: number, at = 0) => this.burst(t + at, d, g, type, f, this.sfxBus, sweep);
    const seq = (notes: number[], d: number, type: OscillatorType, g: number) =>
      notes.forEach((m, i) => this.voice(hz(m), t + i * d, d * 0.9, type, g, 0.003, 0.08, this.sfxBus));
    const jitter = 1 + (Math.random() - 0.5) * 0.12;
    switch (name) {
      case 'mine':
        n(0.05, 0.35, 'bandpass', 2600 * jitter);
        v(420 * jitter, 0.03, 'square', 0.05);
        break;
      case 'chop':
        v(150 * jitter, 0.06, 'triangle', 0.3, 90);
        n(0.05, 0.2, 'lowpass', 900);
        break;
      case 'swing':
        n(0.09, 0.25, 'bandpass', 1400 * jitter, 500);
        break;
      case 'splash':
        n(0.18, 0.2, 'lowpass', 1800, 400);
        break;
      case 'pop':
        v(660 * jitter, 0.05, 'sine', 0.18, 990);
        break;
      case 'craft':
        seq([72, 79], 0.07, 'triangle', 0.16);
        break;
      case 'error':
        v(140, 0.12, 'square', 0.08, 110);
        break;
      case 'place':
        v(90, 0.1, 'sine', 0.4, 50);
        n(0.06, 0.15, 'lowpass', 600);
        break;
      case 'pickup':
        v(70, 0.08, 'sine', 0.3, 120);
        break;
      case 'click':
        v(1200, 0.015, 'square', 0.05);
        break;
      case 'machine':
        v(880, 0.03, 'sine', 0.05);
        break;
      case 'hurt':
        v(220, 0.14, 'square', 0.14, 110);
        break;
      case 'die':
        seq([64, 60, 57, 52], 0.14, 'square', 0.12);
        break;
      case 'boom':
        n(0.9, 0.9, 'lowpass', 1200, 60);
        v(70, 0.5, 'sine', 0.6, 30);
        break;
      case 'launch':
        n(1.2, 0.35, 'bandpass', 300, 3000);
        v(60, 1, 'sawtooth', 0.08, 180);
        break;
      case 'level':
        seq([72, 76, 79, 84], 0.06, 'triangle', 0.16);
        break;
      case 'enchant':
        seq([84, 88, 91, 96, 91], 0.05, 'sine', 0.1);
        break;
      case 'anvil':
        for (const f of [880, 1320, 2093]) v(f, 0.35, 'sine', 0.08, undefined, 0.001, 0.3);
        n(0.04, 0.3, 'highpass', 3000);
        break;
      case 'grind':
        n(0.35, 0.18, 'bandpass', 900, 1800);
        break;
      case 'eat':
        for (let i = 0; i < 3; i++) n(0.05, 0.25, 'bandpass', 1500, undefined, i * 0.11);
        break;
      case 'find':
        seq([67, 71, 74, 79], 0.09, 'triangle', 0.16);
        break;
      case 'coin':
        seq([88, 93], 0.06, 'square', 0.07);
        break;
      case 'break':
        n(0.15, 0.3, 'highpass', 2500);
        v(300, 0.1, 'square', 0.08, 120);
        break;
      case 'ping':
        seq([93, 93], 0.12, 'sine', 0.1);
        break;
      case 'win':
        seq([60, 64, 67, 72, 76, 79, 84], 0.09, 'triangle', 0.16);
        break;
    }
  }
}

export type Sfx =
  | 'mine' | 'chop' | 'swing' | 'splash' | 'pop' | 'craft' | 'error' | 'place' | 'pickup' | 'click' | 'machine'
  | 'hurt' | 'die' | 'boom' | 'launch' | 'level' | 'enchant' | 'anvil' | 'grind' | 'eat' | 'find' | 'coin'
  | 'break' | 'ping' | 'win';

function load(): AudioSettings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AudioSettings>) };
  } catch {
    return { ...DEFAULTS };
  }
}

export const audio = new AudioEngine();

const HIT: Record<string, Sfx> = { mining: 'mine', woodcutting: 'chop', hunting: 'swing', fishing: 'splash', nether: 'mine' };

function soundFor(e: GameEvent): [Sfx, number] | null {
  switch (e.type) {
    case 'hit':
      return [HIT[e.ctx] ?? 'mine', 35];
    case 'gathered':
      return ['pop', 60];
    case 'crafted':
      return ['craft', 60];
    case 'craftFailed':
    case 'error':
      return ['error', 150];
    case 'placed':
    case 'upgraded':
    case 'launcherUpgraded':
      return ['place', 60];
    case 'pickedUp':
      return ['pickup', 60];
    case 'loaded':
    case 'unloaded':
    case 'trashed':
    case 'untrashed':
      return ['click', 50];
    case 'machineOutput':
      return ['machine', 500];
    case 'hurt':
      return ['hurt', 120];
    case 'died':
      return ['die', 500];
    case 'exploded':
    case 'impact':
      return ['boom', 200];
    case 'launched':
    case 'abmFired':
      return ['launch', 200];
    case 'levelUp':
      return ['level', 200];
    case 'enchanted':
      return ['enchant', 150];
    case 'repaired':
      return ['anvil', 150];
    case 'ground':
      return ['grind', 150];
    case 'ate':
      return ['eat', 200];
    case 'discovered':
    case 'biomeFound':
    case 'unlock':
      return ['find', 300];
    case 'traded':
      return ['coin', 60];
    case 'toolBroke':
      return ['break', 150];
    case 'empFired':
      return ['enchant', 150];
    case 'detected':
      return ['ping', 400];
    case 'intercepted':
      return ['pop', 100];
    case 'gameOver':
      return ['win', 1000];
    default:
      return null;
  }
}

/** Hook sounds to game events, and start audio on the first gesture. */
export function initAudio(store: GameStore): () => void {
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  const off = store.onEvents((events) => {
    for (const e of events) {
      const s = soundFor(e);
      if (s) audio.play(s[0], s[1]);
    }
  });
  return () => {
    off();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
}
