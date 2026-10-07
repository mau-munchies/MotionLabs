// Tiny vector-item builders for `generate` procedurals (complete items, so no schema defaults are needed).
import type { BezierPathData, Gradient, VectorItem } from '../../model/schema';
import type { BezierPath, Vec2 } from '../../vector';

type Item<T extends VectorItem['type']> = Extract<VectorItem, { type: T }>;

export const group = (name: string, items: VectorItem[], o: Partial<Omit<Item<'group'>, 'type' | 'name' | 'items'>> = {}): Item<'group'> => ({
  type: 'group', name, x: 0, y: 0, anchorX: 0, anchorY: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, ...o, items,
});

export const ellipse = (name: string, x: number, y: number, w: number, h = w): Item<'ellipse'> => ({ type: 'ellipse', name, x, y, width: Math.max(0, w), height: Math.max(0, h) });

export const rect = (name: string, x: number, y: number, w: number, h: number, roundness = 0): Item<'rect'> => ({
  type: 'rect', name, x, y, width: Math.max(0, w), height: Math.max(0, h), roundness: Math.max(0, Math.min(roundness, w / 2, h / 2)),
});

export const path = (name: string, paths: BezierPath[]): Item<'path'> => ({
  type: 'path', name,
  paths: paths.map((p): BezierPathData => ({
    vertices: p.vertices.map((q): Vec2 => [q[0], q[1]]),
    inTangents: p.inTangents.map((q): Vec2 => [q[0], q[1]]),
    outTangents: p.outTangents.map((q): Vec2 => [q[0], q[1]]),
    closed: p.closed,
  })),
});

export const fill = (name: string, color: string, opacity = 1, gradient?: Gradient): Item<'fill'> => ({
  type: 'fill', name, color, opacity: Math.max(0, Math.min(1, opacity)), rule: 'nonzero', ...(gradient ? { gradient } : {}),
});

export const stroke = (
  name: string,
  color: string,
  width: number,
  o: { opacity?: number; cap?: 'butt' | 'round' | 'square'; dash?: number[]; dashOffset?: number; gradient?: Gradient } = {},
): Item<'stroke'> => ({
  type: 'stroke', name, color, opacity: Math.max(0, Math.min(1, o.opacity ?? 1)), width: Math.max(0, width), cap: o.cap ?? 'round', join: 'round',
  miterLimit: 4, dash: o.dash ?? [], dashOffset: o.dashOffset ?? 0, ...(o.gradient ? { gradient: o.gradient } : {}),
});

export const trim = (name: string, start: number, end: number, offset = 0, mode: 'simultaneous' | 'individual' = 'simultaneous'): Item<'trim'> => ({
  type: 'trim', name, start: Math.max(0, Math.min(100, start)), end: Math.max(0, Math.min(100, end)), offset, mode,
});

/** Circular arc from a0 to a1 (radians, 0 = right, clockwise on screen) as cubics; optionally a pie wedge. */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number, wedge = false): BezierPath {
  const span = a1 - a0;
  const n = Math.max(1, Math.ceil(Math.abs(span) / (Math.PI / 2) - 1e-9));
  const d = span / n;
  const k = (4 / 3) * Math.tan(d / 4) * r;
  const v: Vec2[] = [];
  const iT: Vec2[] = [];
  const oT: Vec2[] = [];
  if (wedge) {
    v.push([cx, cy]);
    iT.push([0, 0]);
    oT.push([0, 0]);
  }
  for (let i = 0; i <= n; i++) {
    const t = a0 + d * i;
    const c = Math.cos(t);
    const s = Math.sin(t);
    v.push([cx + r * c, cy + r * s]);
    iT.push(i === 0 ? [0, 0] : [k * s, -k * c]);
    oT.push(i === n ? [0, 0] : [-k * s, k * c]);
  }
  return { vertices: v, inTangents: iT, outTangents: oT, closed: wedge };
}
