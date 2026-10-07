/**
 * Deterministic toolkit for expressions, procedural layers and the SDK.
 * Everything here is a pure function of its inputs — no Math.random, no clocks.
 */

/** 32-bit hash of a string (FNV-1a) — turns ids/paths into seeds. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Stateless random in [0, 1) for (seed, index). Same inputs → same output, any order. */
export function rand(seed: number, i = 0): number {
  let x = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul((i | 0) + 0x632be5ab, 0x85ebca6b)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  // `^=` yields a signed int32: back to unsigned so the result stays in [0, 1)
  return (x >>> 0) / 4294967296;
}

/** Seeded generator for sequential use: `const r = rng(42); r(); r();` */
export function rng(seed: number): () => number {
  let i = 0;
  return () => rand(seed, i++);
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** 1D gradient noise in [-1, 1], smooth, seeded. */
export function noise1(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const g0 = rand(seed, i) * 2 - 1;
  const g1 = rand(seed, i + 1) * 2 - 1;
  // gradients scaled so the result stays within [-1, 1]
  return 2 * (g0 * f + (g1 * (f - 1) - g0 * f) * fade(f));
}

/** 2D gradient noise in about [-1, 1], seeded. */
export function noise2(seed: number, x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const grad = (ix: number, iy: number, dx: number, dy: number) => {
    const a = rand(seed, ix * 73856093 ^ iy * 19349663) * Math.PI * 2;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const u = fade(xf);
  const v = fade(yf);
  const n00 = grad(xi, yi, xf, yf);
  const n10 = grad(xi + 1, yi, xf - 1, yf);
  const n01 = grad(xi, yi + 1, xf, yf - 1);
  const n11 = grad(xi + 1, yi + 1, xf - 1, yf - 1);
  const nx0 = n00 + u * (n10 - n00);
  const nx1 = n01 + u * (n11 - n01);
  return Math.SQRT2 * (nx0 + v * (nx1 - nx0));
}

/** Fractal (multi-octave) 1D noise, normalized to about [-1, 1]. */
export function fbm1(seed: number, x: number, octaves = 1): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise1(seed + o * 1013, x * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/** Periodic waves, phase in cycles. Output in [-1, 1]. */
export function wave(kind: 'sine' | 'triangle' | 'square' | 'saw', cycles: number): number {
  const p = cycles - Math.floor(cycles);
  switch (kind) {
    case 'sine':
      return Math.sin(p * Math.PI * 2);
    case 'triangle':
      return 1 - 4 * Math.abs(p - 0.5);
    case 'square':
      return p < 0.5 ? 1 : -1;
    case 'saw':
      return p * 2 - 1;
  }
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
