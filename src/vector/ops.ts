/**
 * Path operators in the After Effects sense: each takes the list of paths produced by
 * everything above it in a shape group and returns a new list (order matters, as in AE).
 * All pure and deterministic — wiggle uses seeded noise from src/model/ml.ts.
 */
import { noise1, rand } from '../model/ml';
import { compose, identity, invert, multiply, rotation, scaling, translation, type Mat2D, type Vec2 } from './matrix';
import {
  add,
  clonePath,
  cubicPoint,
  cubicTangent,
  dist,
  emptyPath,
  isZero,
  measurePath,
  mul,
  normalize,
  pathFromCubics,
  segmentTAt,
  sub,
  subCubic,
  subdividePath,
  transformPaths,
  vertexCentroid,
  type BezierPath,
  type Cubic,
  type PathMeasure,
} from './path';

const EPS = 1e-9;

// ───────────────────────── Trim Paths ─────────────────────────

export interface TrimOptions {
  /** Percent 0–100 (default 0). */
  start?: number;
  /** Percent 0–100 (default 100). */
  end?: number;
  /** Degrees; 360 = one full length (default 0). */
  offset?: number;
  /** simultaneous: each path trimmed on its own; individual: all paths as one continuous length. */
  mode?: 'simultaneous' | 'individual';
}

/** Exact piece of a measured path between two distances (no wrap), as an open path. */
export function extractRange(m: PathMeasure, d0: number, d1: number): BezierPath | null {
  const cubics = rangeCubics(m, d0, d1);
  return cubics.length ? pathFromCubics(cubics, false) : null;
}

function rangeCubics(m: PathMeasure, d0: number, d1: number): Cubic[] {
  const out: Cubic[] = [];
  if (d1 - d0 <= EPS) return out;
  m.segments.forEach((seg, i) => {
    const o = m.offsets[i];
    const e = o + seg.length;
    if (seg.length <= 0 || e <= d0 || o >= d1) return;
    const t0 = d0 > o ? segmentTAt(seg, d0 - o) : 0;
    const t1 = d1 < e ? segmentTAt(seg, d1 - o) : 1;
    if (t1 - t0 > 1e-12) out.push(subCubic(seg.cubic, t0, t1));
  });
  return out;
}

/** Trims one path to sorted local ranges; on closed paths a piece touching the end joins the one at the start. */
function trimOne(p: BezierPath, m: PathMeasure, ranges: [number, number][]): BezierPath[] {
  const L = m.length;
  if (ranges.length === 1 && ranges[0][0] <= EPS && ranges[0][1] >= L - EPS * Math.max(1, L)) return [clonePath(p)];
  const pieces = ranges.map(([a, b]) => ({ a, b, cubics: rangeCubics(m, a, b) })).filter((r) => r.cubics.length);
  if (p.closed && pieces.length > 1) {
    const first = pieces[0];
    const last = pieces[pieces.length - 1];
    if (first.a <= EPS && last.b >= L - 1e-7 * Math.max(1, L)) {
      last.cubics.push(...first.cubics);
      pieces.shift();
    }
  }
  return pieces.map((r) => pathFromCubics(r.cubics, false));
}

export function trimPaths(paths: BezierPath[], o: TrimOptions = {}): BezierPath[] {
  let s = Math.max(0, Math.min(1, (o.start ?? 0) / 100));
  let e = Math.max(0, Math.min(1, (o.end ?? 100) / 100));
  if (s > e) [s, e] = [e, s];
  const span = e - s;
  if (span <= EPS) return [];
  if (span >= 1 - EPS) return paths.map(clonePath);
  let a = s + (o.offset ?? 0) / 360;
  a -= Math.floor(a);
  const b = a + span;
  const unit: [number, number][] = b <= 1 ? [[a, b]] : [[0, b - 1], [a, 1]];

  const measures = paths.map(measurePath);
  const out: BezierPath[] = [];
  if ((o.mode ?? 'simultaneous') === 'simultaneous') {
    paths.forEach((p, i) => {
      const L = measures[i].length;
      out.push(...trimOne(p, measures[i], unit.map(([x, y]) => [x * L, y * L] as [number, number])));
    });
    return out;
  }
  const total = measures.reduce((acc, m) => acc + m.length, 0);
  let cum = 0;
  paths.forEach((p, i) => {
    const L = measures[i].length;
    const local: [number, number][] = [];
    for (const [x, y] of unit) {
      const lo = Math.max(x * total, cum) - cum;
      const hi = Math.min(y * total, cum + L) - cum;
      if (hi - lo > EPS) local.push([lo, hi]);
    }
    if (local.length) out.push(...trimOne(p, measures[i], local));
    cum += L;
  });
  return out;
}

// ───────────────────────── Round Corners ─────────────────────────

/** Lottie's handle factor for rounded corners. */
const ROUND_K = 0.5519;

/** Rounds sharp vertices (both tangents zero) with the given radius, like AE's Round Corners. */
export function roundCorners(paths: BezierPath[], radius: number): BezierPath[] {
  if (radius <= 0) return paths.map(clonePath);
  return paths.map((p) => {
    const n = p.vertices.length;
    const out = emptyPath(p.closed);
    const push = (v: Vec2, i: Vec2, o: Vec2) => {
      out.vertices.push(v);
      out.inTangents.push(i);
      out.outTangents.push(o);
    };
    for (let i = 0; i < n; i++) {
      const v = p.vertices[i];
      const sharp = isZero(p.inTangents[i]) && isZero(p.outTangents[i]);
      const endpoint = !p.closed && (i === 0 || i === n - 1);
      if (!sharp || endpoint || n < 3) {
        push([v[0], v[1]], [...p.inTangents[i]], [...p.outTangents[i]]);
        continue;
      }
      const prev = p.vertices[(i + n - 1) % n];
      const next = p.vertices[(i + 1) % n];
      const dp = dist(v, prev);
      const dn = dist(v, next);
      const a: Vec2 = dp > EPS ? add(v, mul(sub(prev, v), Math.min(dp / 2, radius) / dp)) : [v[0], v[1]];
      const b: Vec2 = dn > EPS ? add(v, mul(sub(next, v), Math.min(dn / 2, radius) / dn)) : [v[0], v[1]];
      push(a, [0, 0], mul(sub(v, a), ROUND_K));
      push(b, mul(sub(v, b), ROUND_K), [0, 0]);
    }
    return out;
  });
}

// ───────────────────────── Pucker & Bloat ─────────────────────────

/**
 * amount in percent: > 0 bloats (vertices pulled to the center, curves bulge out),
 * < 0 puckers (vertices pushed out, curves pulled in → spiky). Lottie semantics.
 */
export function puckerBloat(paths: BezierPath[], amount: number): BezierPath[] {
  const a = amount / 100;
  return paths.map((p) => {
    const c = vertexCentroid(p);
    const out = emptyPath(p.closed);
    p.vertices.forEach((v, i) => {
      const nv = add(v, mul(sub(c, v), a));
      const o = add(v, p.outTangents[i]);
      const n = add(v, p.inTangents[i]);
      const no = add(o, mul(sub(c, o), -a));
      const ni = add(n, mul(sub(c, n), -a));
      out.vertices.push(nv);
      out.outTangents.push(sub(no, nv));
      out.inTangents.push(sub(ni, nv));
    });
    return out;
  });
}

// ───────────────────────── Twist ─────────────────────────

export interface TwistOptions {
  /** Degrees at the center; falls off linearly to 0 at the farthest vertex. */
  angle: number;
  center?: Vec2;
  /** Cubics per original segment before twisting (default 8) — more = smoother. */
  detail?: number;
}

/** AE Twist: rotates more sharply at the center than at the edges. */
export function twist(paths: BezierPath[], o: TwistOptions): BezierPath[] {
  const c = o.center ?? [0, 0];
  if (Math.abs(o.angle) < EPS) return paths.map(clonePath);
  const dense = paths.map((p) => subdividePath(p, o.detail ?? 8));
  let R = 0;
  for (const p of dense) for (const v of p.vertices) R = Math.max(R, dist(v, c));
  if (R < EPS) return dense;
  const rot = (q: Vec2): Vec2 => {
    const w = Math.max(0, 1 - dist(q, c) / R);
    const ang = ((o.angle * w) * Math.PI) / 180;
    const cs = Math.cos(ang);
    const sn = Math.sin(ang);
    const dx = q[0] - c[0];
    const dy = q[1] - c[1];
    return [c[0] + dx * cs - dy * sn, c[1] + dx * sn + dy * cs];
  };
  return dense.map((p) => {
    const out = emptyPath(p.closed);
    p.vertices.forEach((v, i) => {
      const nv = rot(v);
      out.vertices.push(nv);
      out.inTangents.push(sub(rot(add(v, p.inTangents[i])), nv));
      out.outTangents.push(sub(rot(add(v, p.outTangents[i])), nv));
    });
    return out;
  });
}

// ───────────────────────── Zig Zag ─────────────────────────

export interface ZigZagOptions {
  /** Peak offset from the path, in units. */
  size: number;
  /** Ridges per segment (AE "Ridges per segment"). */
  ridges: number;
  points?: 'corner' | 'smooth';
}

export function zigZag(paths: BezierPath[], o: ZigZagOptions): BezierPath[] {
  const ridges = Math.max(0, Math.floor(o.ridges));
  const smooth = o.points === 'smooth';
  const div = ridges + 1;
  return paths.map((p) => {
    const m = measurePath(p);
    const segs = m.segments;
    if (segs.length === 0) return clonePath(p);
    const out = emptyPath(p.closed);
    let k = 0;
    const emit = (pos: Vec2, dir: Vec2, hIn: number, hOut: number) => {
      const nrm: Vec2 = [-dir[1], dir[0]];
      const sign = k % 2 === 0 ? 1 : -1;
      k++;
      out.vertices.push(add(pos, mul(nrm, o.size * sign)));
      out.inTangents.push(smooth ? mul(dir, -hIn) : [0, 0]);
      out.outTangents.push(smooth ? mul(dir, hOut) : [0, 0]);
    };
    const step = (i: number) => segs[i].length / div;
    const HANDLE = 0.36; // ≈ cubic sine approximation between a peak and a trough
    segs.forEach((seg, i) => {
      // vertex at the start of this segment: averaged direction across the joint
      const prevIdx = i > 0 ? i - 1 : p.closed ? segs.length - 1 : -1;
      const outDir = cubicTangent(seg.cubic, 0);
      const inDir = prevIdx >= 0 ? cubicTangent(segs[prevIdx].cubic, 1) : outDir;
      let dir = normalize(add(inDir, outDir));
      if (isZero(dir)) dir = outDir;
      emit(seg.cubic[0], dir, prevIdx >= 0 ? step(prevIdx) * HANDLE : 0, step(i) * HANDLE);
      if (seg.length <= EPS) return;
      for (let j = 1; j < div; j++) {
        const t = segmentTAt(seg, (seg.length * j) / div);
        emit(cubicPoint(seg.cubic, t), cubicTangent(seg.cubic, t), step(i) * HANDLE, step(i) * HANDLE);
      }
    });
    if (!p.closed) {
      const last = segs[segs.length - 1];
      emit(last.cubic[3], cubicTangent(last.cubic, 1), step(segs.length - 1) * HANDLE, 0);
    }
    return out;
  });
}

// ───────────────────────── Wiggle Paths ─────────────────────────

export interface WiggleOptions {
  /** Max displacement in units. */
  size: number;
  /** Extra subdivisions per segment (AE "Detail", default 3). */
  detail?: number;
  seed?: number;
  /** Seconds. */
  time: number;
  /** Wiggles per second (default 2). */
  speed?: number;
  /** Percent 0–100: how much neighbouring vertices move together (default 50). */
  correlation?: number;
  points?: 'corner' | 'smooth';
}

const subSeed = (seed: number, i: number) => Math.floor(rand(seed | 0, i) * 2147483647);

/** AE Wiggle Paths — deterministic for (paths, options). */
export function wigglePaths(paths: BezierPath[], o: WiggleOptions): BezierPath[] {
  const seed = o.seed ?? 0;
  const x = o.time * (o.speed ?? 2);
  const corr = Math.max(0, Math.min(1, (o.correlation ?? 50) / 100));
  const smooth = (o.points ?? 'smooth') === 'smooth';
  const pieces = Math.max(0, Math.floor(o.detail ?? 3)) + 1;
  return paths.map((src, pi) => {
    const p = subdividePath(src, pieces);
    const n = p.vertices.length;
    const ps = subSeed(seed, pi);
    const shared = (axis: number) => {
      const s = subSeed(ps, 1_000_003 + axis);
      return noise1(s, x + rand(s, 7));
    };
    const sx = shared(0);
    const sy = shared(1);
    const moved: Vec2[] = p.vertices.map((v, k) => {
      const s0 = subSeed(ps, k * 2);
      const s1 = subSeed(ps, k * 2 + 1);
      const ox = noise1(s0, x + rand(s0, 7));
      const oy = noise1(s1, x + rand(s1, 7));
      return [v[0] + o.size * (corr * sx + (1 - corr) * ox), v[1] + o.size * (corr * sy + (1 - corr) * oy)];
    });
    const out = emptyPath(p.closed);
    for (let k = 0; k < n; k++) {
      out.vertices.push(moved[k]);
      const sharp = isZero(p.inTangents[k]) && isZero(p.outTangents[k]);
      if (!smooth) {
        out.inTangents.push([0, 0]);
        out.outTangents.push([0, 0]);
      } else if (sharp && n >= 3) {
        // polyline input: Catmull-Rom handles through the displaced neighbours
        const prev = moved[k > 0 ? k - 1 : p.closed ? n - 1 : k];
        const next = moved[k < n - 1 ? k + 1 : p.closed ? 0 : k];
        const d = mul(sub(next, prev), 1 / 6);
        out.inTangents.push([-d[0], -d[1]]);
        out.outTangents.push(d);
      } else {
        out.inTangents.push([...p.inTangents[k]]);
        out.outTangents.push([...p.outTangents[k]]);
      }
    }
    return out;
  });
}

// ───────────────────────── Repeater ─────────────────────────

export interface RepeaterTransform {
  anchor?: Vec2;
  position?: Vec2;
  /** Factor (1 = 100%), uniform or per axis. */
  scale?: number | Vec2;
  /** Degrees, clockwise. */
  rotation?: number;
}

export interface RepeaterOptions {
  copies: number;
  /** Shifts which transform step the first copy gets (can be fractional or negative). */
  offset?: number;
  transform?: RepeaterTransform;
  /** 0–1 (default 1). */
  startOpacity?: number;
  /** 0–1 (default 1). */
  endOpacity?: number;
  /** AE "Composite": below (default) = each copy under the previous one. */
  composite?: 'below' | 'above';
}

export interface RepeaterCopy {
  /** Copy number (0 = original position). */
  index: number;
  /** Cumulative transform of this copy — draw the source with ctx.transform(...matrix) to also scale strokes like AE. */
  matrix: Mat2D;
  opacity: number;
  /** Source paths with `matrix` baked in (for operators placed below the repeater). */
  paths: BezierPath[];
}

/** One repeater step scaled by `f` (position·f, rotation·f, scale^f) around the anchor. */
function repeaterStep(tr: RepeaterTransform, f: number): Mat2D {
  const [ax, ay] = tr.anchor ?? [0, 0];
  const [px, py] = tr.position ?? [0, 0];
  const s = tr.scale ?? 1;
  const [sx, sy] = typeof s === 'number' ? [s, s] : s;
  const pow = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), f);
  return compose(
    translation(px * f, py * f),
    translation(ax, ay),
    rotation((tr.rotation ?? 0) * f),
    scaling(pow(sx), pow(sy)),
    translation(-ax, -ay),
  );
}

function repeaterMatrix(tr: RepeaterTransform, k: number): Mat2D {
  const n = Math.floor(k);
  const frac = k - n;
  const step = repeaterStep(tr, 1);
  const unit = n >= 0 ? step : invert(step);
  let m = identity();
  for (let i = 0; i < Math.abs(n); i++) m = multiply(m, unit);
  return frac > EPS ? multiply(m, repeaterStep(tr, frac)) : m;
}

/** Returns the copies in DRAW order (back to front), honouring `composite`. */
export function repeater(paths: BezierPath[], o: RepeaterOptions): RepeaterCopy[] {
  const copies = Math.max(0, Math.floor(o.copies));
  const tr = o.transform ?? {};
  const so = o.startOpacity ?? 1;
  const eo = o.endOpacity ?? 1;
  const list: RepeaterCopy[] = [];
  for (let i = 0; i < copies; i++) {
    const matrix = repeaterMatrix(tr, i + (o.offset ?? 0));
    const opacity = copies === 1 ? so : so + ((eo - so) * i) / (copies - 1);
    list.push({ index: i, matrix, opacity, paths: transformPaths(paths, matrix) });
  }
  return (o.composite ?? 'below') === 'below' ? list.reverse() : list;
}

/** Flattens repeater output into a plain path list (geometry only). */
export function repeatPaths(paths: BezierPath[], o: RepeaterOptions): BezierPath[] {
  return repeater(paths, o).flatMap((c) => c.paths);
}

