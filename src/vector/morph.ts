/**
 * Shape morphing between arbitrary bezier paths.
 * Matching (t-independent, cacheable via `prepareMorph`): same closedness, same direction,
 * then both paths are split (geometry unchanged) so that each has a vertex at every
 * arc-length fraction where the other has one — vertex k of one corresponds to vertex k of
 * the other by arc length. For closed paths the start point of the second path is searched
 * (at its vertices and at evenly spaced fractions) to minimise travel. Interpolation is then
 * a plain lerp of vertices and tangents.
 */
import type { Vec2 } from './matrix';
import {
  bbox,
  clonePath,
  dist,
  emptyPath,
  lerp2,
  measureCubic,
  pathFromCubics,
  reversePath,
  segmentTAt,
  segments,
  signedArea,
  splitCubic,
  subCubic,
  vertexCentroid,
  type BezierPath,
  type Cubic,
  type SegmentMeasure,
} from './path';

export interface MorphPair {
  from: BezierPath;
  to: BezierPath;
}

export interface MorphOptions {
  /**
   * auto (default): arc-length matching with the best start point (smooth, minimal travel).
   * index: vertex i → vertex i when both paths have the same vertex count and closedness — the
   * After Effects/Lottie behaviour (the author's "first vertex" controls the motion); falls back to auto otherwise.
   */
  mode?: 'auto' | 'index';
}

const FRAC_EPS = 1e-7;
/** Extra evenly spaced start fractions tried for closed paths. */
const START_SAMPLES = 48;

/** A path with `count` vertices all sitting on `at` (used to grow/shrink unmatched shapes). */
function pointPath(at: Vec2, count: number, closed: boolean): BezierPath {
  const p = emptyPath(closed);
  for (let i = 0; i < count; i++) {
    p.vertices.push([at[0], at[1]]);
    p.inTangents.push([0, 0]);
    p.outTangents.push([0, 0]);
  }
  return p;
}

/** Closed → open with the start vertex duplicated at the end (same geometry). */
function openUp(p: BezierPath): BezierPath {
  if (!p.closed || p.vertices.length === 0) return clonePath(p);
  const q = clonePath(p);
  q.vertices.push([p.vertices[0][0], p.vertices[0][1]]);
  q.inTangents.push([...p.inTangents[0]]);
  q.outTangents.push([0, 0]);
  q.inTangents[0] = [0, 0];
  q.closed = false;
  return q;
}

interface Measured {
  cubics: Cubic[];
  measures: SegmentMeasure[];
  total: number;
  /** Arc-length fraction of each vertex (closed: n in [0,1); open: n, last = 1). */
  u: number[];
  closed: boolean;
}

function measured(cubics: Cubic[], closed: boolean): Measured {
  const measures = cubics.map(measureCubic);
  const total = measures.reduce((s, m) => s + m.length, 0);
  const u = [0];
  let acc = 0;
  const count = closed ? cubics.length - 1 : cubics.length;
  for (let i = 0; i < count; i++) {
    acc += measures[i].length;
    u.push(total > 0 ? acc / total : (i + 1) / cubics.length);
  }
  return { cubics, measures, total, u, closed };
}

/** Closed path re-started at arc fraction s (split there unless a vertex is already close). */
function restartAt(m: Measured, s: number): Measured {
  const n = m.cubics.length;
  let k = 0;
  while (k + 1 < n && m.u[k + 1] <= s) k++;
  if (Math.abs(m.u[k] - s) < FRAC_EPS) return measured(m.cubics.map((_, i) => m.cubics[(i + k) % n]), true);
  const next = k + 1 < n ? m.u[k + 1] : 1;
  if (Math.abs(next - s) < FRAC_EPS) return measured(m.cubics.map((_, i) => m.cubics[(i + k + 1) % n]), true);
  const t = segmentTAt(m.measures[k], (s - m.u[k]) * m.total);
  const [a, b] = splitCubic(m.cubics[k], t);
  const order: Cubic[] = [b];
  for (let i = 1; i < n; i++) order.push(m.cubics[(k + i) % n]);
  order.push(a);
  return measured(order, true);
}

/** Splits each segment at the given fractions (sorted, strictly inside their segment). */
function splitAt(m: Measured, cuts: number[][]): Cubic[] {
  const out: Cubic[] = [];
  m.cubics.forEach((c, k) => {
    let t0 = 0;
    for (const f of cuts[k]) {
      const t = segmentTAt(m.measures[k], (f - m.u[k]) * m.total);
      out.push(subCubic(c, t0, t));
      t0 = t;
    }
    out.push(subCubic(c, t0, 1));
  });
  return out;
}

/** Refines both paths on the union of their vertex fractions → equal vertex counts, paired by arc length. */
function unify(a: Measured, b: Measured): [BezierPath, BezierPath] {
  const cutsA: number[][] = a.cubics.map(() => []);
  const cutsB: number[][] = b.cubics.map(() => []);
  let i = 0;
  let j = 0;
  const na = a.u.length;
  const nb = b.u.length;
  while (i < na || j < nb) {
    if (i < na && j < nb && Math.abs(a.u[i] - b.u[j]) < FRAC_EPS) {
      i++;
      j++;
    } else if (j >= nb || (i < na && a.u[i] < b.u[j])) {
      cutsB[j - 1].push(a.u[i]); // lies inside b's segment j-1
      i++;
    } else {
      cutsA[i - 1].push(b.u[j]);
      j++;
    }
  }
  return [pathFromCubics(splitAt(a, cutsA), a.closed), pathFromCubics(splitAt(b, cutsB), b.closed)];
}

function boxCenter(p: BezierPath): Vec2 {
  const b = bbox(p);
  return b ? [b.x + b.width / 2, b.y + b.height / 2] : vertexCentroid(p);
}

/** Makes two paths structurally compatible for lerping. */
export function matchPaths(a: BezierPath, b: BezierPath, opts: MorphOptions = {}): MorphPair {
  const na = a.vertices.length;
  const nb = b.vertices.length;
  if (opts.mode === 'index' && na === nb && a.closed === b.closed) return { from: clonePath(a), to: clonePath(b) };
  if (na === 0 && nb === 0) return { from: clonePath(a), to: clonePath(b) };
  if (na === 0) return { from: pointPath(vertexCentroid(b), nb, b.closed), to: clonePath(b) };
  if (nb === 0) return { from: clonePath(a), to: pointPath(vertexCentroid(a), na, a.closed) };

  let A = a;
  let B = b;
  if (A.closed !== B.closed) {
    A = openUp(A);
    B = openUp(B);
  }
  // single-vertex paths have no length to split: expand them to a point path
  if (A.vertices.length < 2) A = pointPath(A.vertices[0], Math.max(2, B.vertices.length), A.closed);
  if (B.vertices.length < 2) B = pointPath(B.vertices[0], Math.max(2, A.vertices.length), B.closed);

  // direction
  if (A.closed) {
    if (signedArea(A) * signedArea(B) < 0) B = reversePath(B);
  } else {
    const a0 = A.vertices[0];
    const a1 = A.vertices[A.vertices.length - 1];
    const b0 = B.vertices[0];
    const b1 = B.vertices[B.vertices.length - 1];
    if (dist(a0, b1) + dist(a1, b0) < dist(a0, b0) + dist(a1, b1) - 1e-9) B = reversePath(B);
  }

  const mA = measured(segments(A), A.closed);
  const mB = measured(segments(B), B.closed);
  if (!A.closed) {
    const [fa, fb] = unify(mA, mB);
    return { from: fa, to: fb };
  }

  // closed: search B's start point (its vertices + evenly spaced fractions)
  const ca = boxCenter(A);
  const cb = boxCenter(B);
  const starts = new Set<number>(mB.u);
  for (let k = 0; k < START_SAMPLES; k++) starts.add(k / START_SAMPLES);
  let best: [BezierPath, BezierPath] | null = null;
  let bestCost = Infinity;
  for (const s of [...starts].sort((x, y) => x - y)) {
    const pair = unify(mA, restartAt(mB, s));
    const [pa, pb] = pair;
    if (pa.vertices.length !== pb.vertices.length) continue;
    let cost = 0;
    pa.vertices.forEach((v, i) => {
      const w = pb.vertices[i];
      cost += (v[0] - ca[0] - (w[0] - cb[0])) ** 2 + (v[1] - ca[1] - (w[1] - cb[1])) ** 2;
    });
    cost /= pa.vertices.length;
    if (cost < bestCost - 1e-9) {
      bestCost = cost;
      best = pair;
    }
  }
  if (!best) best = unify(mA, mB);
  return { from: best[0], to: best[1] };
}

/** Pairs paths by index; unmatched ones grow from / shrink to their own centroid. */
export function prepareMorph(a: BezierPath[], b: BezierPath[], opts: MorphOptions = {}): MorphPair[] {
  const pairs: MorphPair[] = [];
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const pa = a[i];
    const pb = b[i];
    if (pa && pb) pairs.push(matchPaths(pa, pb, opts));
    else if (pa) pairs.push({ from: clonePath(pa), to: pointPath(vertexCentroid(pa), pa.vertices.length, pa.closed) });
    else if (pb) pairs.push({ from: pointPath(vertexCentroid(pb), pb.vertices.length, pb.closed), to: clonePath(pb) });
  }
  return pairs;
}

/** Lerp of structurally matched paths (same vertex count/closedness). */
export function lerpPath(a: BezierPath, b: BezierPath, t: number): BezierPath {
  return {
    vertices: a.vertices.map((v, i) => lerp2(v, b.vertices[i], t)),
    inTangents: a.inTangents.map((v, i) => lerp2(v, b.inTangents[i], t)),
    outTangents: a.outTangents.map((v, i) => lerp2(v, b.outTangents[i], t)),
    closed: t < 1 ? a.closed : b.closed,
  };
}

/** Evaluates prepared pairs at t (cache `prepareMorph` per keyframe pair and call this per frame). */
export function morphAt(pairs: MorphPair[], t: number): BezierPath[] {
  return pairs.map((p) => lerpPath(p.from, p.to, t));
}

export function interpolatePaths(a: BezierPath, b: BezierPath, t: number): BezierPath;
export function interpolatePaths(a: BezierPath[], b: BezierPath[], t: number): BezierPath[];
export function interpolatePaths(
  a: BezierPath | BezierPath[],
  b: BezierPath | BezierPath[],
  t: number,
): BezierPath | BezierPath[] {
  const single = !Array.isArray(a);
  const la = Array.isArray(a) ? a : [a];
  const lb = Array.isArray(b) ? b : [b];
  let out: BezierPath[];
  if (t <= 0) out = la.map(clonePath);
  else if (t >= 1) out = lb.map(clonePath);
  else out = morphAt(prepareMorph(la, lb), t);
  return single ? (out[0] ?? emptyPath()) : out;
}
