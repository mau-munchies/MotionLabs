/**
 * Audio analysis on mono PCM samples (pure and deterministic — no I/O): loudness envelope, onset strength,
 * tempo (BPM) and beat phase. Decoding lives in ./decode.ts (ffmpeg).
 *
 * Tempo: autocorrelation of the onset envelope gives a coarse period; a comb search over a fine BPM grid and
 * every phase then refines it, which is what makes ±0.5 BPM possible with a 5 ms hop.
 */

export interface AudioAnalysis {
  version: 1;
  /** seconds */
  duration: number;
  sampleRate: number;
  bpm: number;
  /** seconds of the first beat (0 ≤ offset < 60/bpm) */
  offset: number;
  beatsPerBar: number;
  /** 0..1: share of the onsets that sit on the grid × share of the grid's beats that have an onset */
  confidence: number;
  /** false = no detectable beat (silence, drones, too short…): bpm/offset are only a guess — never use them as a grid */
  hasBeat: boolean;
  /** loudness (RMS) envelope normalized to 0..1, sampled `rate` times per second */
  envelope: { rate: number; values: number[] };
  /** peak sample amplitude (0..1) */
  peak: number;
}

export interface AnalyzeOptions {
  /** envelope samples per second (default 60) */
  envelopeRate?: number;
  /** tempo search range (default 60–200) */
  minBpm?: number;
  maxBpm?: number;
  beatsPerBar?: number;
}

/** RMS per window of `1/rate` s, normalized so the loudest window is 1 (silence stays 0). */
export function rmsEnvelope(samples: Float32Array, sampleRate: number, rate = 60): number[] {
  const hop = Math.max(1, Math.round(sampleRate / rate));
  const n = Math.ceil(samples.length / hop);
  const out = new Array<number>(n);
  let max = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    const a = i * hop;
    const b = Math.min(samples.length, a + hop);
    for (let k = a; k < b; k++) s += samples[k] * samples[k];
    const v = Math.sqrt(s / Math.max(1, b - a));
    out[i] = v;
    if (v > max) max = v;
  }
  if (max > 0) for (let i = 0; i < n; i++) out[i] = Math.round((out[i] / max) * 1000) / 1000;
  return out;
}

/** Points of a waveform for a file `duration` seconds long: 50 per second, at most 2000 (at least 1). */
export function waveformPointCount(duration: number): number {
  return Math.min(2000, Math.max(1, Math.ceil(duration * 50)));
}

/** Waveform peaks: the largest |sample| of each of `count` equal slices, normalized so the loudest is 1 (3 decimals). */
export function waveformPeaks(samples: Float32Array, count: number): number[] {
  const n = Math.max(1, Math.min(count, samples.length));
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < samples.length; i++) {
    const b = Math.floor((i * n) / samples.length);
    const v = Math.abs(samples[i]);
    if (v > out[b]) out[b] = v;
  }
  return normalizePeaks(out);
}

function normalizePeaks(out: number[]): number[] {
  let max = 0;
  for (const v of out) if (v > max) max = v;
  return max > 0 ? out.map((v) => Math.round((v / max) * 1000) / 1000) : out;
}

/**
 * waveformPeaks without keeping the whole track: samples arrive in chunks and at most `cap` block maxima are kept (the
 * block doubles in size whenever they fill up), so an hour of audio costs the same memory as a minute. While the track
 * has at most `cap` samples the result is identical to waveformPeaks; past that a block that straddles two slices counts
 * for the first one.
 */
export class PeakAccumulator {
  private readonly maxes: Float32Array;
  private used = 0;
  private block = 1;
  /** samples already in the open (last) block */
  private fill = 0;
  /** samples seen */
  total = 0;
  constructor(private readonly cap = 1 << 20) {
    if (cap < 2 || cap % 2) throw new Error('cap must be even and at least 2');
    this.maxes = new Float32Array(cap);
  }
  /** block maxima kept right now (≤ cap) */
  get blocks(): number {
    return this.used;
  }
  push(samples: Float32Array): void {
    const m = this.maxes;
    for (let i = 0; i < samples.length; i++) {
      const v = Math.abs(samples[i]);
      if (this.fill === 0) {
        if (this.used === this.cap) {
          // every block is full here: merge pairs, the block doubles
          const half = this.cap / 2;
          for (let j = 0; j < half; j++) m[j] = Math.max(m[2 * j], m[2 * j + 1]);
          this.used = half;
          this.block *= 2;
        }
        m[this.used++] = v;
      } else if (v > m[this.used - 1]) m[this.used - 1] = v;
      this.total++;
      if (++this.fill === this.block) this.fill = 0;
    }
  }
  peaks(count: number): number[] {
    const n = Math.max(1, Math.min(count, this.total));
    const out = new Array<number>(n).fill(0);
    for (let j = 0; j < this.used; j++) {
      const b = Math.floor((j * this.block * n) / this.total);
      if (this.maxes[j] > out[b]) out[b] = this.maxes[j];
    }
    return normalizePeaks(out);
  }
}

/** Onset strength: positive change of log energy per hop (half-wave rectified flux), lightly smoothed. */
export function onsetEnvelope(samples: Float32Array, sampleRate: number, hopSec = 0.005): { values: Float64Array; hop: number; lag: number } {
  const hop = Math.max(1, Math.round(sampleRate * hopSec));
  const win = hop * 4;
  const n = Math.max(0, Math.floor((samples.length - win) / hop) + 1);
  const energy = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const a = i * hop;
    for (let k = a; k < a + win; k++) s += samples[k] * samples[k];
    energy[i] = Math.log(1e-9 + s / win);
  }
  const flux = new Float64Array(n);
  for (let i = 1; i < n; i++) flux[i] = Math.max(0, energy[i] - energy[i - 1]);
  // subtract a local mean so sustained loud parts do not count as onsets
  const radius = Math.round(0.1 / (hop / sampleRate));
  const out = new Float64Array(n);
  let acc = 0;
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + flux[i];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - radius);
    const b = Math.min(n, i + radius + 1);
    acc = (pre[b] - pre[a]) / (b - a);
    out[i] = Math.max(0, flux[i] - acc);
  }
  // index i looks at the window [i·hop, i·hop + win): an attack shows up when the window end reaches it
  return { values: out, hop: hop / sampleRate, lag: (win - hop / 2) / sampleRate };
}

/** Below this confidence there is no usable beat grid (the CLI says so and `--set-beat` writes nothing). */
export const MIN_BEAT_CONFIDENCE = 0.3;
/** Onset-strength floor (log-energy rise per hop): tonal ripple and dither stay below it, any real attack is above. */
const ONSET_FLOOR = 0.15;

/** Onsets: local maxima (±40 ms) of the onset envelope that stand clearly above its noise floor. */
export function onsetPeaks(env: Float64Array, hop: number): { index: number; strength: number }[] {
  let mean = 0;
  for (const v of env) mean += v;
  mean /= Math.max(1, env.length);
  let sq = 0;
  for (const v of env) sq += (v - mean) ** 2;
  const thr = Math.max(ONSET_FLOOR, mean + 2 * Math.sqrt(sq / Math.max(1, env.length)));
  const r = Math.max(1, Math.round(0.04 / hop));
  const out: { index: number; strength: number }[] = [];
  for (let i = 0; i < env.length; i++) {
    const v = env[i];
    if (v < thr) continue;
    let isMax = true;
    for (let k = Math.max(0, i - r); k <= Math.min(env.length - 1, i + r) && isMax; k++) if (env[k] > v || (env[k] === v && k < i)) isMax = false;
    if (isMax) out.push({ index: i, strength: v });
  }
  return out;
}

/**
 * How much the evidence supports the grid (bpm, phase): (strength-weighted share of onsets on a beat or half-beat)
 * × (share of beats between the first and last onset that have an onset) × (amount of evidence: ramps up to ~13 beats).
 * 0 with fewer than 4 onsets or 4 beats.
 */
function gridConfidence(peaks: { index: number; strength: number }[], length: number, hop: number, bpm: number, phase: number): number {
  const period = 60 / bpm;
  if (peaks.length < 4 || (length * hop) / period < 4) return 0;
  const tol = Math.min(0.035, 0.12 * period);
  const dist = (t: number, p: number) => {
    const d = (((t - phase) % p) + p) % p;
    return Math.min(d, p - d);
  };
  let on = 0;
  let all = 0;
  for (const p of peaks) {
    all += p.strength;
    if (dist(p.index * hop, period / 2) <= tol) on += p.strength;
  }
  const times = peaks.map((p) => p.index * hop);
  let lines = 0;
  let covered = 0;
  let j = 0;
  for (let t = phase + Math.ceil((times[0] - tol - phase) / period) * period; t <= times[times.length - 1] + tol; t += period) {
    lines++;
    while (j < times.length && times[j] < t - tol) j++;
    if (j < times.length && Math.abs(times[j] - t) <= tol) covered++;
  }
  if (lines < 4) return 0;
  // a handful of beats is weak evidence: full confidence needs ~3 bars
  return (on / Math.max(1e-9, all)) * (covered / lines) * Math.min(1, (lines - 1) / 12);
}

/** Linear interpolation of an envelope at a fractional index. */
const at = (v: Float64Array, x: number) => {
  if (x < 0 || x >= v.length - 1) return 0;
  const i = Math.floor(x);
  const f = x - i;
  return v[i] * (1 - f) + v[i + 1] * f;
};

/** Mean onset strength on the beat grid (bpm, phase) — the score the tempo search maximizes. */
function combScore(env: Float64Array, hop: number, bpm: number, phase: number): number {
  const period = 60 / bpm / hop;
  let s = 0;
  let k = 0;
  for (let x = phase / hop; x < env.length - 1; x += period, k++) {
    // a small window around the beat tolerates a few ms of jitter
    s += Math.max(at(env, x - 1), at(env, x), at(env, x + 1));
  }
  return k ? s / k : 0;
}

/** Coarse tempo by autocorrelation, with a mild preference for 120 BPM to avoid octave errors. */
function coarseTempo(env: Float64Array, hop: number, minBpm: number, maxBpm: number): number {
  const minLag = Math.floor(60 / maxBpm / hop);
  const maxLag = Math.ceil(60 / minBpm / hop);
  let mean = 0;
  for (const v of env) mean += v;
  mean /= Math.max(1, env.length);
  let best = 0;
  let bestLag = minLag;
  for (let lag = minLag; lag <= maxLag && lag < env.length; lag++) {
    let s = 0;
    for (let i = 0; i + lag < env.length; i++) s += (env[i] - mean) * (env[i + lag] - mean);
    s /= env.length - lag;
    const bpm = 60 / (lag * hop);
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    const score = s * prior;
    if (score > best) {
      best = score;
      bestLag = lag;
    }
  }
  return 60 / (bestLag * hop);
}

/** Tempo + phase from an onset envelope (exported for tests). */
export function detectBeat(env: Float64Array, hop: number, o: { minBpm?: number; maxBpm?: number } = {}): { bpm: number; offset: number; confidence: number } {
  const minBpm = o.minBpm ?? 60;
  const maxBpm = o.maxBpm ?? 200;
  const peaks = onsetPeaks(env, hop);
  // silence, a drone, a single hit: nothing to lock a grid to
  if (env.length < 10 || peaks.length < 4) return { bpm: 120, offset: 0, confidence: 0 };
  const coarse = coarseTempo(env, hop, minBpm, maxBpm);
  let best = { bpm: coarse, phase: 0, score: -1 };
  const search = (lo: number, hi: number, step: number) => {
    for (let bpm = lo; bpm <= hi + 1e-9; bpm += step) {
      const period = 60 / bpm;
      for (let ph = 0; ph < period; ph += hop) {
        const s = combScore(env, hop, bpm, ph);
        if (s > best.score) best = { bpm, phase: ph, score: s };
      }
    }
  };
  search(Math.max(minBpm, coarse * 0.97), Math.min(maxBpm, coarse * 1.03), 0.05);
  search(best.bpm - 0.06, best.bpm + 0.06, 0.005);
  // phase refinement below the hop
  const period = 60 / best.bpm;
  for (let ph = Math.max(0, best.phase - hop); ph <= best.phase + hop; ph += hop / 8) {
    const s = combScore(env, hop, best.bpm, ph % period);
    if (s > best.score) best = { ...best, phase: ph % period, score: s };
  }
  const confidence = gridConfidence(peaks, env.length, hop, best.bpm, best.phase);
  return { bpm: Math.round(best.bpm * 100) / 100, offset: Math.round(best.phase * 1000) / 1000, confidence: Math.round(confidence * 100) / 100 };
}

export function analyzeSamples(samples: Float32Array, sampleRate: number, o: AnalyzeOptions = {}): AudioAnalysis {
  let peak = 0;
  for (const s of samples) {
    const a = Math.abs(s);
    if (a > peak) peak = a;
  }
  const { values, hop, lag } = onsetEnvelope(samples, sampleRate);
  const beat = detectBeat(values, hop, o);
  const period = 60 / beat.bpm;
  if (beat.confidence > 0) beat.offset = Math.round((((beat.offset + lag) % period) + period) % period * 1000) / 1000;
  // a first beat a hair before 0 wraps to almost a whole period: prefer the earliest phase (the audio's start)
  if (period - beat.offset < 0.02) beat.offset = 0;
  const rate = o.envelopeRate ?? 60;
  return {
    version: 1,
    duration: Math.round((samples.length / sampleRate) * 1000) / 1000,
    sampleRate,
    bpm: beat.bpm,
    offset: beat.offset,
    beatsPerBar: o.beatsPerBar ?? 4,
    confidence: beat.confidence,
    hasBeat: beat.confidence >= MIN_BEAT_CONFIDENCE,
    envelope: { rate, values: rmsEnvelope(samples, sampleRate, rate) },
    peak: Math.round(peak * 1000) / 1000,
  };
}

/** 16-bit PCM stereo WAV bytes from two channels in [-1, 1] (generated music and sound effects). */
export function encodeWavStereo(left: Float32Array, right: Float32Array, sampleRate: number): Uint8Array {
  const n = Math.min(left.length, right.length);
  const buf = new ArrayBuffer(44 + n * 4);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 4, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 4, true);
  const q = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 32767);
  for (let i = 0; i < n; i++) {
    v.setInt16(44 + i * 4, q(left[i]), true);
    v.setInt16(46 + i * 4, q(right[i]), true);
  }
  return new Uint8Array(buf);
}

/** 16-bit PCM WAV bytes from mono samples in [-1, 1] (for tests, demos and generated sounds). */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return new Uint8Array(buf);
}
