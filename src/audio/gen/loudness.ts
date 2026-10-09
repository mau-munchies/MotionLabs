/**
 * Loudness and peak control for generated audio (pure): ITU-R BS.1770-4 integrated loudness (K-weighting, 400 ms
 * blocks, absolute −70 LUFS and relative −10 LU gates), true peak by 4× oversampling, a look-ahead peak limiter and
 * the master step that lands a mix on a LUFS target with a true-peak ceiling.
 */
import { SR, type Stereo } from './dsp';

/** K-weighting (pre-filter shelf + RLB high-pass) coefficients for any sample rate (libebur128's formulas) */
function kWeighting(sr: number): [number[], number[]][] {
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / sr);
  const Vh = 10 ** (G / 20);
  const Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const pre: [number[], number[]] = [
    [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0],
    [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0],
  ];
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / sr);
  a0 = 1 + K / Q + K * K;
  const rlb: [number[], number[]] = [
    [1, -2, 1],
    [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0],
  ];
  return [pre, rlb];
}

function filterK(x: Float32Array, sr: number): Float64Array {
  const out = new Float64Array(x.length);
  out.set(x);
  for (const [b, a] of kWeighting(sr)) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < out.length; i++) {
      const xi = out[i];
      const y = b[0] * xi + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
      x2 = x1; x1 = xi; y2 = y1; y1 = y;
      out[i] = y;
    }
  }
  return out;
}

/** integrated loudness (LUFS) of a stereo (or mono: pass the same buffer twice) signal; −Infinity for silence */
export function integratedLoudness(buf: Stereo, sr = SR): number {
  const chans = [filterK(buf.l, sr), filterK(buf.r, sr)];
  const block = Math.round(0.4 * sr);
  const step = Math.round(0.1 * sr);
  const z: number[] = [];
  for (let s = 0; s + block <= buf.l.length; s += step) {
    let sum = 0;
    for (const c of chans) {
      let acc = 0;
      for (let i = s; i < s + block; i++) acc += c[i] * c[i];
      sum += acc / block;
    }
    z.push(sum);
  }
  const lk = (v: number) => -0.691 + 10 * Math.log10(v);
  const abs = z.filter((v) => v > 0 && lk(v) > -70);
  if (!abs.length) return -Infinity;
  const rel = lk(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const gated = abs.filter((v) => lk(v) > rel);
  return lk(gated.reduce((a, b) => a + b, 0) / gated.length);
}

/** 4× oversampled true peak (linear) via a windowed-sinc interpolator */
export function truePeak(buf: Stereo): number {
  const taps = 12; // per side
  const phases = [0.25, 0.5, 0.75].map((f) => {
    const h: number[] = [];
    for (let k = -taps + 1; k <= taps; k++) {
      const x = k - f;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const w = 0.5 + 0.5 * Math.cos((Math.PI * x) / taps);
      h.push(sinc * w);
    }
    return h;
  });
  let peak = 0;
  for (const a of [buf.l, buf.r]) {
    for (let i = 0; i < a.length; i++) {
      const v = Math.abs(a[i]);
      if (v > peak) peak = v;
      // only interpolate around loud samples (cheap and exact enough)
      if (v < peak * 0.7) continue;
      for (const h of phases) {
        let s = 0;
        for (let k = 0; k < h.length; k++) {
          const j = i + (k - taps + 1);
          if (j >= 0 && j < a.length) s += a[j] * h[k];
        }
        if (Math.abs(s) > peak) peak = Math.abs(s);
      }
    }
  }
  return peak;
}

export const samplePeak = (buf: Stereo) => {
  let p = 0;
  for (const a of [buf.l, buf.r]) for (let i = 0; i < a.length; i++) p = Math.max(p, Math.abs(a[i]));
  return p;
};

/** look-ahead stereo-linked peak limiter (in place); returns the deepest gain reduction in dB */
export function limit(buf: Stereo, ceiling: number, lookahead = 0.005, release = 0.08): number {
  const n = buf.l.length;
  const la = Math.max(1, Math.round(lookahead * SR));
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(buf.l[i]), Math.abs(buf.r[i]));
    need[i] = p > ceiling ? ceiling / p : 1;
  }
  // minimum of the needed gain over the look-ahead window (monotonic deque)
  const win = new Float32Array(n);
  const dq: number[] = [];
  let head = 0;
  for (let i = 0; i < n + la; i++) {
    if (i < n) {
      while (dq.length > head && need[dq[dq.length - 1]] >= need[i]) dq.pop();
      dq.push(i);
    }
    const out = i - la;
    if (out >= 0) {
      while (dq[head] < out) head++;
      win[out] = need[dq[head]];
    }
  }
  const relC = Math.exp(-1 / (release * SR));
  const attC = Math.exp(-1 / (lookahead * SR * 0.5));
  let g = 1;
  let deepest = 1;
  const delayL = new Float32Array(la);
  const delayR = new Float32Array(la);
  let di = 0;
  for (let i = 0; i < n + la; i++) {
    const target = i < n ? win[i] : 1;
    g = target < g ? target + (g - target) * attC : target + (g - target) * relC;
    // the audio is delayed by the look-ahead so the gain is already down when the peak arrives
    const l = delayL[di];
    const r = delayR[di];
    delayL[di] = i < n ? buf.l[i] : 0;
    delayR[di] = i < n ? buf.r[i] : 0;
    di = (di + 1) % la;
    const o = i - la;
    if (o >= 0) {
      const gg = Math.min(g, win[o]);
      buf.l[o] = l * gg;
      buf.r[o] = r * gg;
      if (gg < deepest) deepest = gg;
    }
  }
  return 20 * Math.log10(deepest);
}

export interface MasterReport {
  lufs: number;
  truePeakDb: number;
  gainReductionDb: number;
}

/**
 * Brings a mix to `lufs` (default −14) with true peak ≤ `ceilingDb` (default −1 dBTP): gain to the target, limiter,
 * re-measure and correct (the limiter lowers loudness a little), twice. Then a final safety trim if needed.
 */
export function master(buf: Stereo, lufs = -14, ceilingDb = -1): MasterReport {
  const ceiling = 10 ** ((ceilingDb - 0.3) / 20); // sample ceiling a hair under, for inter-sample peaks
  let reduction = 0;
  for (let pass = 0; pass < 3; pass++) {
    const now = integratedLoudness(buf);
    if (!Number.isFinite(now)) break;
    const gain = 10 ** ((lufs - now) / 20);
    if (Math.abs(lufs - now) < 0.05 && samplePeak(buf) <= ceiling) break;
    for (let i = 0; i < buf.l.length; i++) {
      buf.l[i] *= gain;
      buf.r[i] *= gain;
    }
    reduction = Math.min(reduction, limit(buf, ceiling));
  }
  let tp = truePeak(buf);
  const max = 10 ** (ceilingDb / 20);
  if (tp > max) {
    const t = max / tp;
    for (let i = 0; i < buf.l.length; i++) {
      buf.l[i] *= t;
      buf.r[i] *= t;
    }
    tp = max;
  }
  return { lufs: integratedLoudness(buf), truePeakDb: 20 * Math.log10(tp || 1e-9), gainReductionDb: reduction };
}
