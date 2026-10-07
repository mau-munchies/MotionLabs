/**
 * Gain of a soundtrack clip over time — animated volume (`keyframes.volume`) and ducking (music under voice/sfx) —
 * and the peak alignment of sfx. Pure and browser-safe: the export mix (src/audio/mix.ts) samples it into a gain
 * envelope for ffmpeg, the editor's preview reads it per frame, so both hear the same curve.
 */
import { interpolateKeyframes } from '../model/interpolate';
import type { AudioClip, Project } from '../model/schema';

/** envelope samples per second handed to ffmpeg (1 ms steps; resampled to 48 kHz there) */
export const ENVELOPE_RATE = 1000;

export interface Ducking {
  amount: number;
  attack: number;
  release: number;
}

export const DUCKING_DEFAULTS: Ducking = { amount: -10, attack: 0.08, release: 0.35 };

/** the project's ducking settings with defaults filled, or null when ducking is off */
export function duckingOf(project: Pick<Project, 'audioMix'>): Ducking | null {
  const d = project.audioMix?.ducking;
  return d ? { ...DUCKING_DEFAULTS, ...d } : null;
}

/** a clip that makes the music duck (voice or sfx) */
export const triggersDucking = (clip: Pick<AudioClip, 'role'>) => clip.role === 'voice' || clip.role === 'sfx';
/** a clip that ducks (music — also when `role` is absent) */
export const isMusic = (clip: Pick<AudioClip, 'role'>) => !clip.role || clip.role === 'music';

/** Static or keyframed volume at `u` seconds of the clip (0 = when it starts playing). */
export function clipVolumeAt(clip: Pick<AudioClip, 'volume' | 'keyframes'>, u: number): number {
  const keys = clip.keyframes?.volume;
  if (!keys?.length) return clip.volume;
  const v = interpolateKeyframes(keys, u);
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(4, Math.max(0, v)) : clip.volume;
}

/** project-time stretches where a voice/sfx clip plays */
export type Span = [number, number];

const smooth = (x: number) => x * x * (3 - 2 * x);

/**
 * Music gain from ducking at project time `t` (1 = untouched): down to `amount` dB while a trigger plays — reaching
 * it as the trigger starts (`attack` s earlier it begins to go down) and coming back over `release` s after it ends.
 */
export function duckGain(t: number, spans: Span[], d: Ducking): number {
  let depth = 0;
  for (const [a, b] of spans) {
    let x = 0;
    if (t >= a && t <= b) x = 1;
    else if (t < a && d.attack > 0 && t > a - d.attack) x = smooth(1 - (a - t) / d.attack);
    else if (t > b && d.release > 0 && t < b + d.release) x = smooth(1 - (t - b) / d.release);
    if (x > depth) depth = x;
    if (depth >= 1) break;
  }
  return 1 - depth * (1 - 10 ** (d.amount / 20));
}

/** does this clip need a sampled gain envelope (keyframed volume, or music ducking under something)? */
export function needsEnvelope(clip: AudioClip, start: number, dur: number, spans: Span[], ducking: Ducking | null): boolean {
  if (clip.keyframes?.volume?.length) return true;
  if (!ducking || !isMusic(clip)) return false;
  return spans.some(([a, b]) => a - ducking.attack < start + dur && b + ducking.release > start);
}

/** Gain of the clip, sampled every 1/rate s over its `dur` seconds (fades excluded — they stay afade filters). */
export function gainEnvelope(clip: AudioClip, start: number, dur: number, spans: Span[], ducking: Ducking | null, rate = ENVELOPE_RATE): Float32Array {
  const n = Math.max(2, Math.ceil(dur * rate) + 1);
  const out = new Float32Array(n);
  const duck = ducking && isMusic(clip);
  for (let i = 0; i < n; i++) {
    const u = i / rate;
    out[i] = clipVolumeAt(clip, u) * (duck ? duckGain(start + u, spans, ducking) : 1);
  }
  return out;
}

/**
 * Timing of a clip whose sound should peak exactly on `start` (alignPeak): it starts `peak − offset` seconds earlier;
 * what would fall before 0 s is trimmed from the file instead. `peak` is in seconds of the file.
 */
export function alignedTiming(clip: Pick<AudioClip, 'start' | 'offset'>, peak: number): { start: number; offset: number } {
  const lead = Math.max(0, peak - clip.offset);
  const start = clip.start - lead;
  return start >= 0 ? { start, offset: clip.offset } : { start: 0, offset: clip.offset - start };
}

/** the RMS level, relative to the file's loudest moment, above which a voice/sfx counts as sounding (−20 dB) */
export const ACTIVE_LEVEL = 0.1;

/**
 * Where a file actually sounds, in seconds of the file: from the first to the last envelope value at or above
 * `level` × its maximum (RMS envelope from the audio analysis). null for silence. Ducking uses it so a whoosh with a
 * long silent tail lowers the music only while it is heard.
 */
export function activeRegion(envelope: { rate: number; values: number[] }, level = ACTIVE_LEVEL): [number, number] | null {
  const max = Math.max(0, ...envelope.values);
  if (!(max > 0)) return null;
  const first = envelope.values.findIndex((v) => v >= level * max);
  let last = first;
  for (let i = envelope.values.length - 1; i > first; i--)
    if (envelope.values[i] >= level * max) {
      last = i;
      break;
    }
  return [first / envelope.rate, (last + 1) / envelope.rate];
}

/** a clip's ducking span in project time: where its file is active, inside what it plays; null = never heard */
export function triggerSpan(t: { start: number; offset: number; dur: number; rate?: number }, region: [number, number] | null | undefined): Span | null {
  const rate = t.rate ?? 1;
  if (region === undefined) return [t.start, t.start + t.dur];
  if (region === null) return null;
  const a = Math.max(t.start, t.start + (region[0] - t.offset) / rate);
  const b = Math.min(t.start + t.dur, t.start + (region[1] - t.offset) / rate);
  return b > a ? [a, b] : null;
}

/** Loudest moment (s of the file) at or after `from`, from an analysis envelope (RMS, `rate` values per second). */
export function peakTime(envelope: { rate: number; values: number[] }, from = 0): number | null {
  let best = -1;
  let at = -1;
  for (let i = Math.max(0, Math.floor(from * envelope.rate)); i < envelope.values.length; i++)
    if (envelope.values[i] > best) {
      best = envelope.values[i];
      at = i;
    }
  return at < 0 ? null : at / envelope.rate;
}
