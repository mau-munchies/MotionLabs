/**
 * DSP building blocks for the built-in music and sound effects (pure, deterministic): a seeded noise source,
 * band-limited oscillators, RBJ biquads, envelopes, a stereo reverb and helpers to write into stereo buffers.
 * Nothing here reads the clock or Math.random: the same inputs give the same samples.
 */

export const SR = 48000;

/** stereo buffer pair */
export interface Stereo {
  l: Float32Array;
  r: Float32Array;
}

export const stereo = (n: number): Stereo => ({ l: new Float32Array(n), r: new Float32Array(n) });

/** seeded uniform noise in [-1, 1) (xorshift32 on a mixed seed) */
export function noise(seed: number): () => number {
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x632be5ab) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 2147483648 - 1;
  };
}

/** seeded uniform in [0, 1) by index (stateless; for choices) */
export function pick(seed: number, i: number): number {
  let x = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul((i | 0) + 0x632be5ab, 0x85ebca6b)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  // `^` yields a signed int: back to unsigned, or the result can be negative
  return (x >>> 0) / 4294967296;
}

export const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
export const dbGain = (db: number) => 10 ** (db / 20);

/** PolyBLEP residual (removes most aliasing from saw/square edges) */
function blep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

export type Wave = 'sine' | 'saw' | 'square' | 'triangle';

/** band-limited oscillator; `next(freq)` returns one sample */
export class Osc {
  private phase: number;
  private tri = 0;
  constructor(private wave: Wave, phase = 0) {
    this.phase = phase - Math.floor(phase);
  }
  next(freq: number): number {
    const dt = freq / SR;
    const p = this.phase;
    let v: number;
    if (this.wave === 'sine') v = Math.sin(2 * Math.PI * p);
    else if (this.wave === 'saw') v = 2 * p - 1 - blep(p, dt);
    else {
      let sq = p < 0.5 ? 1 : -1;
      sq += blep(p, dt);
      sq -= blep((p + 0.5) % 1, dt);
      if (this.wave === 'square') v = sq;
      else {
        // leaky-integrated square = band-limited triangle
        this.tri = dt * sq * 4 + (1 - dt) * this.tri;
        v = this.tri;
      }
    }
    this.phase += dt;
    if (this.phase >= 1) this.phase -= Math.floor(this.phase);
    return v;
  }
}

export type BiquadType = 'lowpass' | 'highpass' | 'bandpass' | 'peak' | 'lowshelf' | 'highshelf';

/** RBJ cookbook biquad (direct form I); `set` may be called per sample for sweeps */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  constructor(private type: BiquadType, freq: number, q = 0.707, gainDb = 0) {
    this.set(freq, q, gainDb);
  }
  set(freq: number, q = 0.707, gainDb = 0): this {
    const f = Math.min(Math.max(freq, 10), SR * 0.45);
    const w = (2 * Math.PI * f) / SR;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const A = 10 ** (gainDb / 40);
    let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
    switch (this.type) {
      case 'lowpass':
        b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
        break;
      case 'highpass':
        b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
        break;
      case 'bandpass':
        b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
        break;
      case 'peak':
        b0 = 1 + alpha * A; b1 = -2 * cos; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cos; a2 = 1 - alpha / A;
        break;
      case 'lowshelf': {
        const s = 2 * Math.sqrt(A) * alpha;
        b0 = A * (A + 1 - (A - 1) * cos + s); b1 = 2 * A * (A - 1 - (A + 1) * cos); b2 = A * (A + 1 - (A - 1) * cos - s);
        a0 = A + 1 + (A - 1) * cos + s; a1 = -2 * (A - 1 + (A + 1) * cos); a2 = A + 1 + (A - 1) * cos - s;
        break;
      }
      default: {
        const s = 2 * Math.sqrt(A) * alpha;
        b0 = A * (A + 1 + (A - 1) * cos + s); b1 = -2 * A * (A - 1 + (A + 1) * cos); b2 = A * (A + 1 + (A - 1) * cos - s);
        a0 = A + 1 - (A - 1) * cos + s; a1 = 2 * (A - 1 - (A + 1) * cos); a2 = A + 1 - (A - 1) * cos - s;
      }
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }
  process(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** attack / decay to sustain / release (seconds) envelope value at time t of a note held `hold` s */
export function adsr(t: number, hold: number, a: number, d: number, s: number, r: number): number {
  if (t < 0) return 0;
  // no inner closures: this runs once per sample (a closure per call cost seconds per track)
  const x = t < hold ? t : hold;
  const lvl = x < a ? (a > 0 ? x / a : 1) : x < a + d ? 1 - (1 - s) * ((x - a) / (d > 1e-6 ? d : 1e-6)) : s;
  if (t < hold) return lvl;
  return r > 0 ? Math.max(0, lvl * (1 - (t - hold) / r)) : 0;
}

/** equal-power pan (−1 left … 1 right) */
export function panGains(pan: number): [number, number] {
  const p = (Math.max(-1, Math.min(1, pan)) + 1) * (Math.PI / 4);
  return [Math.cos(p), Math.sin(p)];
}

/** adds a mono signal into a stereo buffer at sample `i0` */
export function addMono(dst: Stereo, i0: number, src: Float32Array, gain = 1, pan = 0): void {
  const [gl, gr] = panGains(pan);
  const n = Math.min(src.length, dst.l.length - i0);
  for (let k = Math.max(0, -i0); k < n; k++) {
    dst.l[i0 + k] += src[k] * gain * gl;
    dst.r[i0 + k] += src[k] * gain * gr;
  }
}

export function addStereo(dst: Stereo, src: Stereo, gain = 1, i0 = 0): void {
  const n = Math.min(src.l.length, dst.l.length - i0);
  for (let k = Math.max(0, -i0); k < n; k++) {
    dst.l[i0 + k] += src.l[k] * gain;
    dst.r[i0 + k] += src.r[k] * gain;
  }
}

/** soft saturation (tanh) with `drive`, gain-compensated so small signals keep their level */
export const saturate = (x: number, drive: number) => (drive <= 0 ? x : Math.tanh(x * (1 + drive)) / (1 + drive * 0.5));

/** Freeverb-style stereo reverb (8 combs + 4 allpasses per side), tuned for 48 kHz */
export function reverb(input: Stereo, o: { room?: number; damp?: number; wet?: number; width?: number } = {}): Stereo {
  const room = o.room ?? 0.82;
  const damp = o.damp ?? 0.35;
  const scale = SR / 44100;
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const allp = [556, 441, 341, 225];
  const n = input.l.length;
  const out = stereo(n);
  for (const [ch, spread] of [['l', 0], ['r', 23]] as const) {
    const src = input[ch];
    const acc = new Float32Array(n);
    for (const c of combs) {
      const len = Math.round((c + spread) * scale);
      const buf = new Float32Array(len);
      let idx = 0;
      let store = 0;
      for (let i = 0; i < n; i++) {
        const y = buf[idx];
        store = y * (1 - damp) + store * damp;
        buf[idx] = src[i] * 0.015 + store * room;
        acc[i] += y;
        if (++idx >= len) idx = 0;
      }
    }
    for (const a of allp) {
      const len = Math.round((a + spread) * scale);
      const buf = new Float32Array(len);
      let idx = 0;
      for (let i = 0; i < n; i++) {
        const b = buf[idx];
        const y = -acc[i] + b;
        buf[idx] = acc[i] + b * 0.5;
        acc[i] = y;
        if (++idx >= len) idx = 0;
      }
    }
    out[ch].set(acc);
  }
  // width: mix the two wet channels (1 = full stereo)
  const w = o.width ?? 1;
  const wet = o.wet ?? 1;
  for (let i = 0; i < n; i++) {
    const l = out.l[i];
    const r = out.r[i];
    out.l[i] = wet * (l * (0.5 + w / 2) + r * (0.5 - w / 2));
    out.r[i] = wet * (r * (0.5 + w / 2) + l * (0.5 - w / 2));
  }
  return out;
}

/** tempo-synced stereo ping-pong delay (returns only the echoes) */
export function pingPong(input: Stereo, delaySec: number, feedback = 0.35, tone = 3500): Stereo {
  const n = input.l.length;
  const d = Math.max(1, Math.round(delaySec * SR));
  const out = stereo(n);
  const lp = [new Biquad('lowpass', tone), new Biquad('lowpass', tone)];
  for (let i = d; i < n; i++) {
    // left echo comes from the mono input + the right echo (ping-pong)
    out.l[i] = lp[0].process((input.l[i - d] + input.r[i - d]) * 0.5 + out.r[i - d] * feedback);
    out.r[i] = lp[1].process(out.l[i - d] * feedback);
  }
  return out;
}

/** gain reduction curve (0..1) that ducks on every trigger time, shaped like a sidechain pump */
export function pumpEnvelope(n: number, triggers: number[], depth: number, release: number): Float32Array {
  const g = new Float32Array(n).fill(1);
  const rel = Math.max(1, Math.round(release * SR));
  for (const t of triggers) {
    const i0 = Math.round(t * SR);
    for (let k = 0; k < rel && i0 + k < n; k++) {
      if (i0 + k < 0) continue;
      const x = k / rel;
      // fast dip, smooth curve back up
      const v = 1 - depth * (1 - x) ** 2;
      if (v < g[i0 + k]) g[i0 + k] = v;
    }
  }
  return g;
}

export function applyGain(buf: Stereo, g: Float32Array): void {
  for (let i = 0; i < buf.l.length; i++) {
    buf.l[i] *= g[i];
    buf.r[i] *= g[i];
  }
}

/** one-pole high-pass on a stereo buffer (removes DC and sub rumble below `freq`) */
export function highpass(buf: Stereo, freq: number): void {
  for (const ch of ['l', 'r'] as const) {
    const f = new Biquad('highpass', freq, 0.707);
    const a = buf[ch];
    for (let i = 0; i < a.length; i++) a[i] = f.process(a[i]);
  }
}

export function filterStereo(buf: Stereo, type: BiquadType, freq: number, q = 0.707, gainDb = 0): void {
  for (const ch of ['l', 'r'] as const) {
    const f = new Biquad(type, freq, q, gainDb);
    const a = buf[ch];
    for (let i = 0; i < a.length; i++) a[i] = f.process(a[i]);
  }
}
