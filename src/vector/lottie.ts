/**
 * Pure helpers for reading Lottie (bodymovin) JSON: animated properties, keyframe easing,
 * bezier shapes, colors and gradient stops. No knowledge of the project schema beyond Easing.
 */
import type { Easing } from '../model/schema';
import type { BezierPath, Vec2 } from './path';
import { toHex } from './color';

/** Lottie animatable property: `{a: 0, k: value}` or `{a: 1, k: keyframes}` (some exporters omit `a`). */
export interface LottieProp {
  a?: number;
  k: unknown;
  /** expression source (unsupported) */
  x?: string;
  /** split position (px/py) */
  s?: boolean;
}

export interface LottieKey {
  t: number;
  s?: unknown;
  /** old format: end value of the segment */
  e?: unknown;
  i?: { x: number | number[]; y: number | number[] };
  o?: { x: number | number[]; y: number | number[] };
  h?: number;
  /** spatial tangents (position) */
  to?: number[];
  ti?: number[];
}

/** One keyframe with its value as a flat number list (or a raw shape for paths). */
export interface NormKey<T = number[]> {
  t: number;
  v: T;
  /** easing per dimension for the segment towards the next key */
  ease: (dim: number) => Easing;
  to?: number[];
  ti?: number[];
}

const isKeyList = (k: unknown): k is LottieKey[] =>
  Array.isArray(k) && k.length > 0 && typeof k[0] === 'object' && k[0] !== null && 't' in (k[0] as object);

export function lottieIsAnimated(p: LottieProp | undefined): boolean {
  return !!p && isKeyList(p.k) && (p.k as LottieKey[]).length > 1;
}

const LINEAR: Easing = { type: 'linear' };
const pick = (v: number | number[] | undefined, d: number, fallback: number) =>
  v === undefined ? fallback : Array.isArray(v) ? (v[d] ?? v[0] ?? fallback) : v;

/** Lottie out/in tangents of a segment → our cubicBezier (hold when h=1; linear when the curve is a straight line). */
export function lottieEasing(k: LottieKey, d = 0): Easing {
  if (k.h === 1) return { type: 'hold' };
  if (!k.o || !k.i) return LINEAR;
  const x1 = Math.max(0, Math.min(1, pick(k.o.x, d, 0)));
  const y1 = pick(k.o.y, d, 0);
  const x2 = Math.max(0, Math.min(1, pick(k.i.x, d, 1)));
  const y2 = pick(k.i.y, d, 1);
  if (Math.abs(x1 - y1) < 1e-6 && Math.abs(x2 - y2) < 1e-6) return LINEAR;
  return { type: 'cubicBezier', x1, y1, x2, y2 };
}

const asList = (v: unknown): number[] => (Array.isArray(v) ? (v as number[]) : typeof v === 'number' ? [v] : []);

/** Static value (or the first keyframe's) as a number list. */
export function lottieFirst(p: LottieProp | undefined, fallback: number[] = [0]): number[] {
  if (!p) return fallback;
  if (isKeyList(p.k)) {
    const k0 = (p.k as LottieKey[])[0];
    const v = asList(k0.s ?? k0.e);
    return v.length ? v : fallback;
  }
  const v = asList(p.k);
  return v.length ? v : fallback;
}

/** Keyframes with resolved values (handles the old `e` format where the last key has no `s`). */
export function lottieKeys(p: LottieProp): NormKey[] {
  const ks = p.k as LottieKey[];
  const out: NormKey[] = [];
  ks.forEach((k, i) => {
    let v = asList(k.s);
    if (!v.length && i > 0) v = asList(ks[i - 1].e);
    if (!v.length) return;
    out.push({ t: k.t, v, ease: (d) => lottieEasing(k, d), to: k.to, ti: k.ti });
  });
  return out;
}

// ---------- shapes ----------
export interface LottieShape {
  i: number[][];
  o: number[][];
  v: number[][];
  c: boolean;
}

export function lottieShapeToPath(s: LottieShape): BezierPath {
  const v2 = (a: number[] | undefined): Vec2 => [a?.[0] ?? 0, a?.[1] ?? 0];
  return {
    vertices: s.v.map(v2),
    inTangents: s.v.map((_, i) => v2(s.i?.[i])),
    outTangents: s.v.map((_, i) => v2(s.o?.[i])),
    closed: !!s.c,
  };
}

/** Shape value of a `sh` keyframe/static (`[shape]` in new files, `shape` in some). */
export function lottieShapeValue(v: unknown): LottieShape | null {
  const s = Array.isArray(v) ? v[0] : v;
  return s && typeof s === 'object' && Array.isArray((s as LottieShape).v) ? (s as LottieShape) : null;
}

/** Path keyframes (morph) of a `sh` property. */
export function lottieShapeKeys(p: LottieProp): NormKey<BezierPath>[] {
  const ks = p.k as LottieKey[];
  const out: NormKey<BezierPath>[] = [];
  ks.forEach((k, i) => {
    const s = lottieShapeValue(k.s) ?? (i > 0 ? lottieShapeValue(ks[i - 1].e) : null);
    if (s) out.push({ t: k.t, v: lottieShapeToPath(s), ease: () => lottieEasing(k, 0) });
  });
  return out;
}

// ---------- colors & gradients ----------
/** Lottie color [r,g,b(,a)] in 0–1 (very old files use 0–255) → #rrggbb[aa]. */
/**
 * Text placement shared by the Lottie export and import. Lottie puts the baseline of line 0 at y = 0 and the
 * justification point at x = 0; we draw line i with its middle at box.y + (i + ½)·lineHeight (box anchored by
 * anchorX/anchorY). The baseline sits ≈ 0.3 em under that middle. Without a font to measure, a line is ≈ 0.55 em per
 * character wide (only left/right-aligned text depends on it).
 */
export const TEXT_BASELINE_EM = 0.3;
export function estimateTextWidth(lines: string[], fontSize: number): number {
  return Math.max(1, ...lines.map((l) => [...l].length * fontSize * 0.55));
}

export function lottieColor(c: number[], opacity = 1): string {
  const scale = c.slice(0, 3).some((x) => x > 1) ? 1 : 255;
  return toHex({ r: (c[0] ?? 0) * scale, g: (c[1] ?? 0) * scale, b: (c[2] ?? 0) * scale, a: c.length > 3 ? Math.max(0, Math.min(1, c[3])) : 1 }, opacity);
}

/**
 * Gradient stops from the flat Lottie array: `count` × [offset, r, g, b], then optional
 * [offset, alpha] pairs (alpha interpolated onto each color stop).
 */
export function lottieGradientStops(flat: number[], count: number): { offset: number; color: string }[] {
  const n = Math.max(0, Math.min(count, Math.floor(flat.length / 4)));
  const colors = Array.from({ length: n }, (_, i) => flat.slice(i * 4, i * 4 + 4));
  const alphaFlat = flat.slice(n * 4);
  const alphas: [number, number][] = [];
  for (let i = 0; i + 1 < alphaFlat.length; i += 2) alphas.push([alphaFlat[i], alphaFlat[i + 1]]);
  const alphaAt = (x: number) => {
    if (!alphas.length) return 1;
    if (x <= alphas[0][0]) return alphas[0][1];
    for (let i = 1; i < alphas.length; i++) {
      const [x0, a0] = alphas[i - 1];
      const [x1, a1] = alphas[i];
      if (x <= x1) return x1 > x0 ? a0 + ((a1 - a0) * (x - x0)) / (x1 - x0) : a1;
    }
    return alphas[alphas.length - 1][1];
  };
  return colors.map(([o, r, g, b]) => ({ offset: Math.max(0, Math.min(1, o)), color: lottieColor([r, g, b, alphaAt(o)]) }));
}
