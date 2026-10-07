/**
 * Bezier path model with Lottie semantics: each vertex has an in/out tangent stored
 * RELATIVE to the vertex. Segment i runs from vertex i to vertex i+1 (and last → first
 * when closed) as the cubic (v[i], v[i]+out[i], v[i+1]+in[i+1], v[i+1]).
 *
 * Pure and DOM-free (no Path2D) so it runs in Node: the renderer turns
 * `toPath2DCommands` into a Path2D. Coordinates are screen-space (y down), so
 * "clockwise" means clockwise as seen on screen.
 */
import { applyPoint, applyVector, type Mat2D, type Vec2 } from './matrix';

export type { Mat2D, Vec2 } from './matrix';

export interface BezierPath {
  vertices: Vec2[];
  inTangents: Vec2[];
  outTangents: Vec2[];
  closed: boolean;
}

/** Absolute cubic: [p0, c1, c2, p3]. */
export type Cubic = [Vec2, Vec2, Vec2, Vec2];

export type PathCommand =
  | ['M', number, number]
  | ['L', number, number]
  | ['C', number, number, number, number, number, number]
  | ['Z'];

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Handle length for a quarter circle: 4/3·(√2−1). */
export const KAPPA = 0.5522847498307936;

const EPS = 1e-9;

// ───────────────────────── small vector helpers ─────────────────────────

export const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: Vec2, k: number): Vec2 => [a[0] * k, a[1] * k];
export const lerp2 = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const isZero = (v: Vec2): boolean => Math.abs(v[0]) < EPS && Math.abs(v[1]) < EPS;

export function normalize(v: Vec2): Vec2 {
  const l = Math.hypot(v[0], v[1]);
  return l < EPS ? [0, 0] : [v[0] / l, v[1] / l];
}

// ───────────────────────── construction ─────────────────────────

export function emptyPath(closed = false): BezierPath {
  return { vertices: [], inTangents: [], outTangents: [], closed };
}

export function clonePath(p: BezierPath): BezierPath {
  return {
    vertices: p.vertices.map((v) => [v[0], v[1]]),
    inTangents: p.inTangents.map((v) => [v[0], v[1]]),
    outTangents: p.outTangents.map((v) => [v[0], v[1]]),
    closed: p.closed,
  };
}

function pushVertex(p: BezierPath, v: Vec2, inT: Vec2 = [0, 0], outT: Vec2 = [0, 0]) {
  p.vertices.push(v);
  p.inTangents.push(inT);
  p.outTangents.push(outT);
}

/**
 * Rectangle centered on `center`, AE/Lottie vertex order: starts at the top-right corner
 * and runs clockwise. `roundness` is the corner radius, clamped to half the smaller side.
 */
export function rect(w: number, h: number, roundness = 0, center: Vec2 = [0, 0]): BezierPath {
  const r = Math.max(0, Math.min(roundness, Math.abs(w) / 2, Math.abs(h) / 2));
  return roundedRect(center[0] - w / 2, center[1] - h / 2, w, h, r, r);
}

/** Rectangle from its top-left corner with elliptical corners (rx, ry) — SVG `<rect>` semantics. */
export function roundedRect(x: number, y: number, w: number, h: number, rx = 0, ry = rx): BezierPath {
  const p = emptyPath(true);
  const l = x;
  const t = y;
  const r = x + w;
  const b = y + h;
  rx = Math.max(0, Math.min(rx, Math.abs(w) / 2));
  ry = Math.max(0, Math.min(ry, Math.abs(h) / 2));
  if (rx < EPS || ry < EPS) {
    pushVertex(p, [r, t]);
    pushVertex(p, [r, b]);
    pushVertex(p, [l, b]);
    pushVertex(p, [l, t]);
    return p;
  }
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  pushVertex(p, [r, t + ry], [0, -ky], [0, 0]);
  pushVertex(p, [r, b - ry], [0, 0], [0, ky]);
  pushVertex(p, [r - rx, b], [kx, 0], [0, 0]);
  pushVertex(p, [l + rx, b], [0, 0], [-kx, 0]);
  pushVertex(p, [l, b - ry], [0, ky], [0, 0]);
  pushVertex(p, [l, t + ry], [0, 0], [0, -ky]);
  pushVertex(p, [l + rx, t], [-kx, 0], [0, 0]);
  pushVertex(p, [r - rx, t], [0, 0], [kx, 0]);
  return p;
}

/** Ellipse of size w×h as 4 cubics, starting at the top and running clockwise (AE/Lottie). */
export function ellipse(w: number, h: number, center: Vec2 = [0, 0]): BezierPath {
  const [cx, cy] = center;
  const rx = w / 2;
  const ry = h / 2;
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  const p = emptyPath(true);
  pushVertex(p, [cx, cy - ry], [-kx, 0], [kx, 0]);
  pushVertex(p, [cx + rx, cy], [0, -ky], [0, ky]);
  pushVertex(p, [cx, cy + ry], [kx, 0], [-kx, 0]);
  pushVertex(p, [cx - rx, cy], [0, ky], [0, -ky]);
  return p;
}

export interface PolystarOptions {
  type: 'star' | 'polygon';
  points: number;
  outerRadius: number;
  /** Star only. */
  innerRadius?: number;
  /** Percent (0–100), like AE. */
  outerRoundness?: number;
  /** Percent (0–100), star only. */
  innerRoundness?: number;
  /** Degrees, clockwise. 0 puts the first point straight up. */
  rotation?: number;
  center?: Vec2;
}

/** AE Polystar (same math as Lottie's star/polygon shape). */
export function polystar(o: PolystarOptions): BezierPath {
  const star = o.type === 'star';
  const pts = Math.max(star ? 2 : 3, Math.floor(o.points));
  const n = star ? pts * 2 : pts;
  const step = (Math.PI * 2) / n;
  const [cx, cy] = o.center ?? [0, 0];
  const outerR = o.outerRadius;
  const innerR = o.innerRadius ?? outerR / 2;
  // Lottie: star handles use perimeter/(n·2), polygon perimeter/(n·4)
  const div = star ? n * 2 : n * 4;
  let a = -Math.PI / 2 + ((o.rotation ?? 0) * Math.PI) / 180;
  const p = emptyPath(true);
  for (let i = 0; i < n; i++) {
    const outer = !star || i % 2 === 0;
    const rad = outer ? outerR : innerR;
    const roundness = ((outer ? o.outerRoundness : o.innerRoundness) ?? 0) / 100;
    const seg = (2 * Math.PI * rad) / div;
    const x = rad * Math.cos(a);
    const y = rad * Math.sin(a);
    const len = Math.hypot(x, y);
    // unit tangent pointing along the clockwise direction
    const tx = len < EPS ? 0 : -y / len;
    const ty = len < EPS ? 0 : x / len;
    const h = seg * roundness;
    pushVertex(p, [cx + x, cy + y], [-tx * h, -ty * h], [tx * h, ty * h]);
    a += step;
  }
  return p;
}

export interface FromPointsOptions {
  closed?: boolean;
  /** 0 = straight polyline, 1 = Catmull-Rom smooth curve through the points. */
  smooth?: number;
}

export function fromPoints(points: Vec2[], opts: FromPointsOptions = {}): BezierPath {
  const closed = opts.closed ?? false;
  const s = Math.max(0, opts.smooth ?? 0);
  const p = emptyPath(closed);
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const v: Vec2 = [points[i][0], points[i][1]];
    if (s === 0 || n < 3) {
      pushVertex(p, v);
      continue;
    }
    const prev = i > 0 ? points[i - 1] : closed ? points[n - 1] : points[i];
    const next = i < n - 1 ? points[i + 1] : closed ? points[0] : points[i];
    const d = mul(sub(next, prev), s / 6);
    pushVertex(p, v, [-d[0], -d[1]], d);
  }
  return p;
}

// ───────────────────────── segments & cubic math ─────────────────────────

export function segmentCount(p: BezierPath): number {
  const n = p.vertices.length;
  if (n < 2) return 0;
  return p.closed ? n : n - 1;
}

export function segmentAt(p: BezierPath, i: number): Cubic {
  const n = p.vertices.length;
  const j = (i + 1) % n;
  const a = p.vertices[i];
  const b = p.vertices[j];
  return [a, add(a, p.outTangents[i]), add(b, p.inTangents[j]), b];
}

export function segments(p: BezierPath): Cubic[] {
  const out: Cubic[] = [];
  const count = segmentCount(p);
  for (let i = 0; i < count; i++) out.push(segmentAt(p, i));
  return out;
}

/** Builds a path from consecutive cubics. When closed, the last cubic must end at the first's start. */
export function pathFromCubics(cubics: Cubic[], closed = false): BezierPath {
  const p = emptyPath(closed);
  if (cubics.length === 0) return p;
  if (closed) {
    const n = cubics.length;
    for (let i = 0; i < n; i++) {
      const c = cubics[i];
      const prev = cubics[(i + n - 1) % n];
      pushVertex(p, [c[0][0], c[0][1]], sub(prev[2], prev[3]), sub(c[1], c[0]));
    }
    return p;
  }
  const first = cubics[0];
  pushVertex(p, [first[0][0], first[0][1]], [0, 0], sub(first[1], first[0]));
  for (let i = 0; i < cubics.length; i++) {
    const c = cubics[i];
    const next = cubics[i + 1];
    pushVertex(p, [c[3][0], c[3][1]], sub(c[2], c[3]), next ? sub(next[1], next[0]) : [0, 0]);
  }
  return p;
}

export function isLineCubic(c: Cubic): boolean {
  return isZero(sub(c[1], c[0])) && isZero(sub(c[2], c[3]));
}

export function cubicPoint(c: Cubic, t: number): Vec2 {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const d = 3 * u * t * t;
  const e = t * t * t;
  return [
    a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0],
    a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1],
  ];
}

export function cubicDerivative(c: Cubic, t: number): Vec2 {
  const u = 1 - t;
  const a = 3 * u * u;
  const b = 6 * u * t;
  const d = 3 * t * t;
  return [
    a * (c[1][0] - c[0][0]) + b * (c[2][0] - c[1][0]) + d * (c[3][0] - c[2][0]),
    a * (c[1][1] - c[0][1]) + b * (c[2][1] - c[1][1]) + d * (c[3][1] - c[2][1]),
  ];
}

/** Unit tangent; falls back to the limit direction where the derivative vanishes (zero handles). */
export function cubicTangent(c: Cubic, t: number): Vec2 {
  const d = cubicDerivative(c, t);
  if (Math.hypot(d[0], d[1]) > 1e-9) return normalize(d);
  const alt = t < 0.5 ? sub(c[2], c[0]) : sub(c[3], c[1]);
  if (!isZero(alt)) return normalize(alt);
  return normalize(sub(c[3], c[0]));
}

/** De Casteljau split at t. */
export function splitCubic(c: Cubic, t: number): [Cubic, Cubic] {
  const p01 = lerp2(c[0], c[1], t);
  const p12 = lerp2(c[1], c[2], t);
  const p23 = lerp2(c[2], c[3], t);
  const p012 = lerp2(p01, p12, t);
  const p123 = lerp2(p12, p23, t);
  const m = lerp2(p012, p123, t);
  return [
    [c[0], p01, p012, m],
    [m, p123, p23, c[3]],
  ];
}

/** Exact piece of a cubic between t0 and t1. */
export function subCubic(c: Cubic, t0: number, t1: number): Cubic {
  if (t0 <= 0 && t1 >= 1) return c;
  if (isLineCubic(c)) {
    // straight pieces stay true lines (zero handles)
    const a = cubicPoint(c, t0);
    const b = cubicPoint(c, t1);
    return [a, a, b, b];
  }
  let piece = c;
  if (t1 < 1) piece = splitCubic(piece, t1)[0];
  if (t0 > 0) piece = splitCubic(piece, t1 > 0 ? t0 / t1 : 0)[1];
  return piece;
}

// ───────────────────────── arc length ─────────────────────────

// 5-point Gauss–Legendre on [0,1]
const GL_X = [0.04691007703066802, 0.23076534494715845, 0.5, 0.7692346550528415, 0.953089922969332];
const GL_W = [0.11846344252809454, 0.23931433524968324, 0.28444444444444444, 0.23931433524968324, 0.11846344252809454];

function arcLength(c: Cubic, t0: number, t1: number): number {
  let s = 0;
  const h = t1 - t0;
  for (let k = 0; k < 5; k++) {
    const d = cubicDerivative(c, t0 + h * GL_X[k]);
    s += GL_W[k] * Math.hypot(d[0], d[1]);
  }
  return s * h;
}

export interface SegmentMeasure {
  cubic: Cubic;
  length: number;
  /** lut[k] = arc length from t=0 to t=k/(lut.length-1). */
  lut: number[];
}

export interface PathMeasure {
  path: BezierPath;
  segments: SegmentMeasure[];
  /** offsets[i] = distance along the path where segment i starts. */
  offsets: number[];
  length: number;
}

export function measureCubic(c: Cubic): SegmentMeasure {
  if (isLineCubic(c)) {
    const l = dist(c[0], c[3]);
    return { cubic: c, length: l, lut: [0, l] };
  }
  const poly = dist(c[0], c[1]) + dist(c[1], c[2]) + dist(c[2], c[3]);
  const steps = Math.max(16, Math.min(128, Math.ceil(poly / 8)));
  const lut = [0];
  let acc = 0;
  for (let k = 0; k < steps; k++) {
    acc += arcLength(c, k / steps, (k + 1) / steps);
    lut.push(acc);
  }
  return { cubic: c, length: acc, lut };
}

export function measurePath(p: BezierPath): PathMeasure {
  const segs = segments(p).map(measureCubic);
  const offsets: number[] = [];
  let acc = 0;
  for (const s of segs) {
    offsets.push(acc);
    acc += s.length;
  }
  return { path: p, segments: segs, offsets, length: acc };
}

/** Parameter t on a measured segment where the arc length from t=0 equals `d`. */
export function segmentTAt(seg: SegmentMeasure, d: number): number {
  if (d <= 0) return 0;
  if (d >= seg.length) return 1;
  const lut = seg.lut;
  const steps = lut.length - 1;
  // straight line with zero handles: B(t) = p0 + (p3 − p0)(3t² − 2t³) → invert the smoothstep
  if (steps === 1) return 0.5 - Math.sin(Math.asin(1 - (2 * d) / seg.length) / 3);
  let lo = 0;
  let hi = steps;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lut[mid] < d) lo = mid;
    else hi = mid;
  }
  const span = lut[hi] - lut[lo];
  let t = (lo + (span > 0 ? (d - lut[lo]) / span : 0)) / steps;
  // one Newton step for precision
  const err = lut[lo] + arcLength(seg.cubic, lo / steps, t) - d;
  const dv = cubicDerivative(seg.cubic, t);
  const speed = Math.hypot(dv[0], dv[1]);
  if (speed > 1e-9) t = Math.min(hi / steps, Math.max(lo / steps, t - err / speed));
  return t;
}

export interface PathLocation {
  segment: number;
  t: number;
}

/** Finds (segment, t) at distance `d`. Closed paths wrap; open paths clamp. */
export function locate(m: PathMeasure, d: number): PathLocation | null {
  const n = m.segments.length;
  if (n === 0) return null;
  if (m.path.closed && m.length > 0) d = ((d % m.length) + m.length) % m.length;
  d = Math.max(0, Math.min(m.length, d));
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (m.offsets[mid] <= d) lo = mid;
    else hi = mid - 1;
  }
  // skip zero-length segments at the end of the range
  while (lo > 0 && m.segments[lo].length === 0 && m.offsets[lo] >= d) lo--;
  return { segment: lo, t: segmentTAt(m.segments[lo], d - m.offsets[lo]) };
}

const asMeasure = (p: BezierPath | PathMeasure): PathMeasure => ('segments' in p ? p : measurePath(p));

export function pathLength(p: BezierPath): number {
  return measurePath(p).length;
}

export function pathsLength(paths: BezierPath[]): number {
  return paths.reduce((s, p) => s + pathLength(p), 0);
}

/** Segment lengths, in segment order. */
export function segmentLengths(p: BezierPath): number[] {
  return measurePath(p).segments.map((s) => s.length);
}

export function pointAt(p: BezierPath | PathMeasure, distance: number): Vec2 {
  const m = asMeasure(p);
  const loc = locate(m, distance);
  if (!loc) {
    const v = m.path.vertices[0];
    return v ? [v[0], v[1]] : [0, 0];
  }
  return cubicPoint(m.segments[loc.segment].cubic, loc.t);
}

/** Unit tangent (direction of travel) at a distance along the path. */
export function tangentAt(p: BezierPath | PathMeasure, distance: number): Vec2 {
  const m = asMeasure(p);
  const loc = locate(m, distance);
  if (!loc) return [1, 0];
  return cubicTangent(m.segments[loc.segment].cubic, loc.t);
}

/** `count` points evenly spaced by arc length (open: both ends included; closed: no repeat). */
export function sampleByLength(p: BezierPath | PathMeasure, count: number): Vec2[] {
  const m = asMeasure(p);
  const out: Vec2[] = [];
  if (count <= 0) return out;
  const div = m.path.closed ? count : Math.max(1, count - 1);
  for (let i = 0; i < count; i++) out.push(pointAt(m, (m.length * i) / div));
  return out;
}

export interface FlattenOptions {
  /** Maximum distance between consecutive samples on curved segments (default 4 units). */
  maxStep?: number;
}

/** Polyline approximation. Straight segments contribute only their end point; closed paths don't repeat the start. */
export function flatten(p: BezierPath, opts: FlattenOptions = {}): Vec2[] {
  const maxStep = Math.max(0.01, opts.maxStep ?? 4);
  const out: Vec2[] = [];
  if (p.vertices.length === 0) return out;
  out.push([p.vertices[0][0], p.vertices[0][1]]);
  const segs = segments(p);
  segs.forEach((c, i) => {
    const last = p.closed && i === segs.length - 1;
    if (isLineCubic(c)) {
      if (!last) out.push([c[3][0], c[3][1]]);
      return;
    }
    const m = measureCubic(c);
    const steps = Math.max(2, Math.min(1024, Math.ceil(m.length / maxStep)));
    const end = last ? steps - 1 : steps;
    for (let k = 1; k <= end; k++) out.push(cubicPoint(c, segmentTAt(m, (m.length * k) / steps)));
  });
  return out;
}

/** Shoelace area of the flattened path; > 0 means clockwise on screen (y down). */
export function signedArea(p: BezierPath): number {
  const pts = flatten(p, { maxStep: 2 });
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

// ───────────────────────── bounds ─────────────────────────

function axisExtrema(p0: number, p1: number, p2: number, p3: number): number[] {
  // derivative coefficients: a t² + b t + c
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const ts: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) ts.push(-c / b);
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      ts.push((-b + sq) / (2 * a), (-b - sq) / (2 * a));
    }
  }
  return ts.filter((t) => t > 0 && t < 1);
}

/** Exact bounding box of the curves (handles excluded), or null for empty input. */
export function bbox(paths: BezierPath | BezierPath[]): Bounds | null {
  const list = Array.isArray(paths) ? paths : [paths];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const addPt = (q: Vec2) => {
    if (q[0] < minX) minX = q[0];
    if (q[1] < minY) minY = q[1];
    if (q[0] > maxX) maxX = q[0];
    if (q[1] > maxY) maxY = q[1];
  };
  for (const p of list) {
    for (const v of p.vertices) addPt(v);
    for (const c of segments(p)) {
      if (isLineCubic(c)) continue;
      const ts = [
        ...axisExtrema(c[0][0], c[1][0], c[2][0], c[3][0]),
        ...axisExtrema(c[0][1], c[1][1], c[2][1], c[3][1]),
      ];
      for (const t of ts) addPt(cubicPoint(c, t));
    }
  }
  if (minX === Infinity) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

// ───────────────────────── transforms & utilities ─────────────────────────

export function transformPath(p: BezierPath, m: Mat2D): BezierPath {
  return {
    vertices: p.vertices.map((v) => applyPoint(m, v)),
    inTangents: p.inTangents.map((v) => applyVector(m, v)),
    outTangents: p.outTangents.map((v) => applyVector(m, v)),
    closed: p.closed,
  };
}

export function transformPaths(paths: BezierPath[], m: Mat2D): BezierPath[] {
  return paths.map((p) => transformPath(p, m));
}

/** Reverses travel direction. Closed paths keep vertex 0 as the start. */
export function reversePath(p: BezierPath): BezierPath {
  const n = p.vertices.length;
  const order = p.closed ? [0, ...Array.from({ length: Math.max(0, n - 1) }, (_, k) => n - 1 - k)] : Array.from({ length: n }, (_, k) => n - 1 - k);
  return {
    vertices: order.map((i) => [p.vertices[i][0], p.vertices[i][1]] as Vec2),
    inTangents: order.map((i) => [p.outTangents[i][0], p.outTangents[i][1]] as Vec2),
    outTangents: order.map((i) => [p.inTangents[i][0], p.inTangents[i][1]] as Vec2),
    closed: p.closed,
  };
}

/** Average of the vertices (cheap "center" used by Pucker & Bloat and morph alignment). */
export function vertexCentroid(p: BezierPath): Vec2 {
  const n = p.vertices.length;
  if (n === 0) return [0, 0];
  let x = 0;
  let y = 0;
  for (const v of p.vertices) {
    x += v[0];
    y += v[1];
  }
  return [x / n, y / n];
}

/** Splits every segment into `pieces` equal-t cubics (geometry unchanged). */
export function subdividePath(p: BezierPath, pieces: number): BezierPath {
  const k = Math.max(1, Math.floor(pieces));
  if (k === 1 || segmentCount(p) === 0) return clonePath(p);
  const cubics: Cubic[] = [];
  for (const c of segments(p)) {
    let rest = c;
    for (let i = 0; i < k - 1; i++) {
      const [a, b] = splitCubic(rest, 1 / (k - i));
      cubics.push(a);
      rest = b;
    }
    cubics.push(rest);
  }
  return pathFromCubics(cubics, p.closed);
}

// ───────────────────────── output ─────────────────────────

/** Drawing commands for Canvas/Path2D: M x y · L x y · C c1x c1y c2x c2y x y · Z. */
export function toPath2DCommands(paths: BezierPath | BezierPath[]): PathCommand[] {
  const list = Array.isArray(paths) ? paths : [paths];
  const cmds: PathCommand[] = [];
  for (const p of list) {
    if (p.vertices.length === 0) continue;
    const v0 = p.vertices[0];
    cmds.push(['M', v0[0], v0[1]]);
    for (const c of segments(p)) {
      if (isLineCubic(c)) cmds.push(['L', c[3][0], c[3][1]]);
      else cmds.push(['C', c[1][0], c[1][1], c[2][0], c[2][1], c[3][0], c[3][1]]);
    }
    if (p.closed) cmds.push(['Z']);
  }
  return cmds;
}

const fmt = (n: number) => {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

/** SVG `d` string — handy for debugging and verification renders. */
export function toSvgPathData(paths: BezierPath | BezierPath[]): string {
  return toPath2DCommands(paths)
    .map((c) => c[0] + (c.length > 1 ? (c.slice(1) as number[]).map(fmt).join(' ') : ''))
    .join('');
}
