/**
 * Tiny deterministic beat synth (pure): kick on every beat (accent on the bar), hats on the off-beats, a bass line
 * and a soft pad. Used for demos and tests so audio features can be exercised without shipping a music file.
 */
import { rand } from '../model/ml';

export interface BeatSynthOptions {
  bpm?: number;
  seconds?: number;
  /** first beat (s) */
  offset?: number;
  sampleRate?: number;
  beatsPerBar?: number;
  seed?: number;
}

export function synthBeat(o: BeatSynthOptions = {}): { samples: Float32Array; sampleRate: number } {
  const bpm = o.bpm ?? 120;
  const seconds = o.seconds ?? 8;
  const offset = o.offset ?? 0;
  const sr = o.sampleRate ?? 44100;
  const bar = o.beatsPerBar ?? 4;
  const seed = o.seed ?? 3;
  const out = new Float32Array(Math.round(seconds * sr));
  const period = 60 / bpm;
  const bassNotes = [55, 55, 65.41, 49];
  const padChords = [[220, 277.18, 329.63], [174.61, 220, 261.63], [196, 246.94, 293.66], [164.81, 207.65, 246.94]];
  // pad: one chord per bar, slow attack
  for (let i = 0; i < out.length; i++) {
    const t = i / sr - offset;
    if (t < 0) continue;
    const barIdx = Math.floor(t / (period * bar));
    const inBar = t - barIdx * period * bar;
    const chord = padChords[barIdx % padChords.length];
    const env = Math.min(1, inBar / 0.4) * 0.05;
    let v = 0;
    for (const f of chord) v += Math.sin(2 * Math.PI * f * t);
    out[i] += env * v;
  }
  for (let b = 0; offset + b * period < seconds; b++) {
    const accent = b % bar === 0;
    const kick = Math.round((offset + b * period) * sr);
    for (let k = 0; k < sr * 0.18 && kick + k < out.length; k++) {
      const f = 140 * Math.exp(-k / (sr * 0.025)) + 48;
      out[kick + k] += (accent ? 0.85 : 0.7) * Math.exp(-k / (sr * 0.06)) * Math.sin((2 * Math.PI * f * k) / sr);
    }
    const hat = Math.round((offset + (b + 0.5) * period) * sr);
    for (let k = 0; k < sr * 0.03 && hat + k < out.length; k++) out[hat + k] += 0.18 * Math.exp(-k / (sr * 0.005)) * (rand(seed, hat + k) * 2 - 1);
    // bass: eighth notes following the bar
    const note = bassNotes[Math.floor(b / bar) % bassNotes.length];
    for (const half of [0, 0.5]) {
      const st = Math.round((offset + (b + half) * period) * sr);
      for (let k = 0; k < sr * period * 0.45 && st + k < out.length; k++) out[st + k] += 0.12 * Math.exp(-k / (sr * 0.12)) * Math.sin((2 * Math.PI * note * k) / sr);
    }
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0.95) for (let i = 0; i < out.length; i++) out[i] *= 0.95 / peak;
  return { samples: out, sampleRate: sr };
}
