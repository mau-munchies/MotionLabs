import { easingFn } from './easing';
import type { MotionPath, MotionPoint } from './schema';

type Vec = [number, number];

function bez(p0: Vec, p1: Vec, p2: Vec, p3: Vec, t: number): Vec {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

function bezDeriv(p0: Vec, p1: Vec, p2: Vec, p3: Vec, t: number): Vec {
  const u = 1 - t;
  return [
    3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]),
    3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]),
  ];
}

const SAMPLES = 48;

function segment(a: MotionPoint, b: MotionPoint): [Vec, Vec, Vec, Vec] {
  return [
    [a.x, a.y],
    [a.x + (a.outX ?? 0), a.y + (a.outY ?? 0)],
    [b.x + (b.inX ?? 0), b.y + (b.inY ?? 0)],
    [b.x, b.y],
  ];
}

/** Bezier parameter at a fraction of the segment's arc length (constant speed along curves). */
function paramAtLength(seg: [Vec, Vec, Vec, Vec], fraction: number): number {
  const lens = [0];
  let prev = seg[0];
  for (let i = 1; i <= SAMPLES; i++) {
    const p = bez(...seg, i / SAMPLES);
    lens.push(lens[i - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1]));
    prev = p;
  }
  const total = lens[SAMPLES];
  if (total < 1e-9) return fraction;
  const target = fraction * total;
  let i = 1;
  while (i < SAMPLES && lens[i] < target) i++;
  const span = lens[i] - lens[i - 1] || 1;
  return (i - 1 + (target - lens[i - 1]) / span) / SAMPLES;
}

const angleOf = (v: Vec) => (Math.atan2(v[1], v[0]) * 180) / Math.PI;

/**
 * Position (and travel direction in degrees) along a motion path at `localT`.
 * Each segment moves at constant speed along the curve, shaped in time by the start point's easing.
 */
export function motionPathAt(mp: MotionPath, localT: number): { x: number; y: number; angle: number } {
  const pts = mp.points;
  if (pts.length === 1) return { x: pts[0].x, y: pts[0].y, angle: 0 };
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (localT <= first.time) {
    const seg = segment(first, pts[1]);
    return { x: first.x, y: first.y, angle: angleOf(bezDeriv(...seg, 0)) };
  }
  if (localT >= last.time) {
    const seg = segment(pts[pts.length - 2], last);
    return { x: last.x, y: last.y, angle: angleOf(bezDeriv(...seg, 1)) };
  }
  let i = 0;
  while (i < pts.length - 2 && localT >= pts[i + 1].time) i++;
  const a = pts[i];
  const b = pts[i + 1];
  const span = b.time - a.time;
  const p = span <= 0 ? 1 : (localT - a.time) / span;
  const e = easingFn(a.easing ?? { type: 'easeInOut' })(p);
  const seg = segment(a, b);
  const u = paramAtLength(seg, Math.min(1, Math.max(0, e)));
  const [x, y] = bez(...seg, u);
  return { x, y, angle: angleOf(bezDeriv(...seg, Math.min(1 - 1e-4, Math.max(1e-4, u)))) };
}

/** Sampled polyline of the whole path (for editor overlays). */
export function motionPathPolyline(mp: MotionPath, perSegment = 24): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < mp.points.length - 1; i++) {
    const seg = segment(mp.points[i], mp.points[i + 1]);
    for (let s = 0; s <= perSegment; s++) out.push(bez(...seg, s / perSegment));
  }
  if (mp.points.length === 1) out.push([mp.points[0].x, mp.points[0].y]);
  return out;
}
