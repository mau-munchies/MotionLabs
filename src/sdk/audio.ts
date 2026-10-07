/**
 * Soundtrack and beat grid helpers.
 *
 *   const grid = { bpm: 124, offset: 0.3, beatsPerBar: 4 };            // from `motionlabs audio analyze --set-beat`
 *   project({ …, audio: [audioTrack(song, { fadeOut: 1 })], beat: grid })
 *   layer.text('DROP', { keys: beatPulse(grid, { to: 8, every: 1 }) })  // pops on every beat
 *   kf(beat(16, grid), 1)                                               // the 16th beat, in seconds
 *
 * Times: beats are in PROJECT seconds. Keyframes are relative to the layer start, so pass `layerStart`
 * (scene start + layer start) when the layer does not start at 0.
 */
import { uid } from '../model/project';
import type { Asset, AudioClip, Easing, Keyframe } from '../model/schema';

export interface BeatGrid {
  bpm: number;
  /** seconds of beat 0 */
  offset?: number;
  beatsPerBar?: number;
}

const seconds = (g: BeatGrid) => 60 / g.bpm;

/** Time (s) of beat `n` (fractions allowed: 0.5 = the off-beat). */
export function beat(n: number, grid: BeatGrid): number {
  return (grid.offset ?? 0) + n * seconds(grid);
}

/** Time (s) of the first beat of bar `n` (bar 0 = beat 0). */
export function bar(n: number, grid: BeatGrid): number {
  return beat(n * (grid.beatsPerBar ?? 4), grid);
}

/** Nearest beat time to `t` (s) — snap anything to the grid. `division` 2 = eighths, 4 = sixteenths. */
export function snapToBeat(t: number, grid: BeatGrid, division = 1): number {
  const step = seconds(grid) / division;
  const off = grid.offset ?? 0;
  return off + Math.round((t - off) / step) * step;
}

export interface OnBeatsOptions {
  /** project seconds (default 0) */
  from?: number;
  /** project seconds (required) */
  to: number;
  /** every N beats (default 1; 0.5 = eighths; beatsPerBar = once per bar) */
  every?: number;
  /** only these beats inside the bar, 0-based (e.g. [0, 2] = beats 1 and 3) */
  only?: number[];
  /** seconds added to every time (negative = anticipate, a classic "hit a frame early") */
  nudge?: number;
  /** subtract the layer start so the times can be used as keyframe times */
  layerStart?: number;
}

/** Beat times between `from` and `to`, ready for keyframes. */
export function onBeats(grid: BeatGrid, o: OnBeatsOptions): number[] {
  const every = o.every && o.every > 0 ? o.every : 1;
  const per = grid.beatsPerBar ?? 4;
  const from = o.from ?? 0;
  const off = grid.offset ?? 0;
  const first = Math.ceil((from - off) / seconds(grid) / every - 1e-9) * every;
  const out: number[] = [];
  for (let n = first; ; n += every) {
    const t = beat(n, grid);
    if (t > o.to + 1e-9 || out.length > 10000) break;
    if (t < from - 1e-9) continue;
    if (o.only && !o.only.includes(((Math.round(n) % per) + per) % per)) continue;
    out.push(Math.round((t + (o.nudge ?? 0) - (o.layerStart ?? 0)) * 1e6) / 1e6);
  }
  return out;
}

export interface BeatPulseOptions extends OnBeatsOptions {
  /** resting value (default 1 — e.g. scale) */
  base?: number;
  /** value on the beat (default 1.12) */
  peak?: number;
  /** seconds to fall back to `base` (default 40% of a beat) */
  decay?: number;
  /** property path the keys are for (default "scale") */
  prop?: string;
}

/** Keyframes that hit `peak` on each beat and fall back to `base` (pulse, bounce, flash on opacity…). */
export function beatPulse(grid: BeatGrid, o: BeatPulseOptions): Record<string, Keyframe[]> {
  const base = o.base ?? 1;
  const peak = o.peak ?? 1.12;
  const decay = o.decay ?? seconds(grid) * (o.every ?? 1) * 0.4;
  const out: Easing = { type: 'cubicBezier', x1: 0.16, y1: 1, x2: 0.3, y2: 1 };
  const keys: Keyframe[] = [];
  for (const t of onBeats(grid, o)) {
    if (t < 0) continue;
    keys.push({ id: uid('kf'), time: Math.max(0, t - 1 / 60), value: base, easing: { type: 'hold' } });
    keys.push({ id: uid('kf'), time: t, value: peak, easing: out });
    keys.push({ id: uid('kf'), time: t + decay, value: base, easing: { type: 'linear' } });
  }
  // hold → the value jumps to `peak` exactly on the beat, then eases back
  return { [o.prop ?? 'scale']: keys.sort((a, b) => a.time - b.time) };
}

export interface AudioTrackOptions {
  /** project second where it starts (default 0) */
  start?: number;
  /** trim: seconds skipped at the beginning of the file */
  offset?: number;
  /** seconds to play (default: until the file or the project ends) */
  duration?: number;
  /** linear gain (1 = original) */
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** for the mix: "music" (default) ducks under "voice" and "sfx" when project({ audioMix: { ducking: {} } }) */
  role?: 'music' | 'voice' | 'sfx';
  /**
   * animated volume, in seconds of the clip (0 = when it starts playing): `keys: { volume: [kf(0, 0.2), kf(3, 1)] }`
   * — same keyframes/easing as layers; replaces `volume`
   */
  keys?: { volume?: Keyframe[] };
  /** sfx: play it so its loudest moment lands exactly on `start` (a whoosh/hit on the cut) */
  alignPeak?: boolean;
}

/** A soundtrack clip for `project({ audio: [...] })`. */
export function audioTrack(asset: Asset | string, o: AudioTrackOptions = {}): AudioClip {
  const id = typeof asset === 'string' ? asset : asset.id;
  if (typeof asset !== 'string' && asset.type !== 'audio') throw new Error(`audioTrack: o asset ${asset.id} não é de áudio (é ${asset.type})`);
  return {
    id: uid('au'),
    assetId: id,
    start: o.start ?? 0,
    offset: o.offset ?? 0,
    ...(o.duration !== undefined ? { duration: o.duration } : {}),
    volume: o.volume ?? 1,
    fadeIn: o.fadeIn ?? 0,
    fadeOut: o.fadeOut ?? 0,
    ...(o.role ? { role: o.role } : {}),
    ...(o.keys?.volume?.length ? { keyframes: { volume: [...o.keys.volume].sort((a, b) => a.time - b.time) } } : {}),
    ...(o.alignPeak ? { alignPeak: true } : {}),
  };
}

/**
 * Loudness values for the `audio.waveform` procedural (its `values` param), cut from an analysis envelope:
 * the window [from, from + duration) of the audio, resampled to `rate` values per second.
 */
export function envelopeValues(analysis: { envelope: { rate: number; values: number[] } }, o: { from?: number; duration: number; rate?: number }): number[] {
  const src = analysis.envelope;
  const rate = o.rate ?? 30;
  const n = Math.max(2, Math.round(o.duration * rate));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = (o.from ?? 0) + (i / (n - 1)) * o.duration;
    const x = t * src.rate;
    const k = Math.floor(x);
    const a = src.values[k] ?? 0;
    const b = src.values[k + 1] ?? a;
    out.push(Math.round((a + (b - a) * (x - k)) * 1000) / 1000);
  }
  return out;
}
