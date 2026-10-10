/**
 * Free scale of a layer from a handle of its box (pure). The model keeps non-uniform scale in `scaleX`/`scaleY`
 * (multipliers on top of `scale`; world size = scale·scaleX × scale·scaleY, see geometry.ts ownMatrix), so:
 *  - an edge handle changes only `scaleX` (left/right) or only `scaleY` (top/bottom);
 *  - a corner changes both; with Shift (proportional) it changes `scale` alone, keeping the shape;
 *  - the opposite edge/corner (or the center, with Alt) stays where it is, so x/y change too.
 * All values are the layer's own (parent-space) properties, so each one can be keyframed like the other handles.
 */
import { apply, type Mat } from '../render/geometry';

export interface Box { x: number; y: number; w: number; h: number }
export type HandleDir = { hx: -1 | 0 | 1; hy: -1 | 0 | 1 };

/** the eight handles in the order they are drawn: corners TL TR BR BL, then edges top right bottom left */
export const HANDLES: HandleDir[] = [
  { hx: -1, hy: -1 }, { hx: 1, hy: -1 }, { hx: 1, hy: 1 }, { hx: -1, hy: 1 },
  { hx: 0, hy: -1 }, { hx: 1, hy: 0 }, { hx: 0, hy: 1 }, { hx: -1, hy: 0 },
];

export interface ScaleStart {
  /** the layer's content box in its own space (anchor at the origin) */
  box: Box;
  /** own transform at the start of the gesture */
  x: number; y: number; rotation: number; scale: number; scaleX: number; scaleY: number;
  /** inverse of the full local -> world matrix at the start (parents and camera included) */
  inv: Mat;
}

export interface ScaleResult {
  /** only the properties that change */
  scale?: number; scaleX?: number; scaleY?: number;
  x: number; y: number;
  /** the factors applied to the world width / height */
  fx: number; fy: number;
}

const MIN = 0.01;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** linear part of rotate·scale(sx, sy) applied to a local point */
function lin(rotation: number, sx: number, sy: number, p: [number, number]): [number, number] {
  const rad = (rotation * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  return [c * sx * p[0] - s * sy * p[1], s * sx * p[0] + c * sy * p[1]];
}

export function freeScale(st: ScaleStart, dir: HandleDir, pointerWorld: [number, number], o: { proportional?: boolean; fromCenter?: boolean }): ScaleResult {
  const { box: b } = st;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const hxL = dir.hx === 0 ? cx : b.x + ((dir.hx + 1) / 2) * b.w;
  const hyL = dir.hy === 0 ? cy : b.y + ((dir.hy + 1) / 2) * b.h;
  const px = o.fromCenter || dir.hx === 0 ? cx : b.x + ((1 - dir.hx) / 2) * b.w;
  const py = o.fromCenter || dir.hy === 0 ? cy : b.y + ((1 - dir.hy) / 2) * b.h;
  const q = apply(st.inv, pointerWorld[0], pointerWorld[1]);
  const factor = (qv: number, pv: number, hv: number) => (Math.abs(hv - pv) < 1e-6 ? 1 : Math.max(MIN, (qv - pv) / (hv - pv)));
  let fx = dir.hx === 0 ? 1 : factor(q[0], px, hxL);
  let fy = dir.hy === 0 ? 1 : factor(q[1], py, hyL);
  const uniform = !!o.proportional;
  if (uniform) {
    const f = dir.hx !== 0 && dir.hy !== 0 ? (Math.abs(fx - 1) >= Math.abs(fy - 1) ? fx : fy) : dir.hx !== 0 ? fx : fy;
    fx = f;
    fy = f;
  }
  const out: ScaleResult = { x: st.x, y: st.y, fx, fy };
  const sx0 = st.scale * st.scaleX, sy0 = st.scale * st.scaleY;
  if (uniform) out.scale = r3(st.scale * fx);
  else {
    if (dir.hx !== 0) out.scaleX = r3(st.scaleX * fx);
    if (dir.hy !== 0) out.scaleY = r3(st.scaleY * fy);
  }
  const sx1 = (out.scale ?? st.scale) * (out.scaleX ?? st.scaleX), sy1 = (out.scale ?? st.scale) * (out.scaleY ?? st.scaleY);
  // keep the pivot where it was: A·P + t must not change
  const a0 = lin(st.rotation, sx0, sy0, [px, py]);
  const a1 = lin(st.rotation, sx1, sy1, [px, py]);
  out.x = r2(st.x + a0[0] - a1[0]);
  out.y = r2(st.y + a0[1] - a1[1]);
  return out;
}

/** which resize cursor fits a handle once the layer (and the screen view) is rotated by `deg` */
export function resizeCursor(dir: HandleDir, deg: number): string {
  // direction of the handle from the center, in screen space (y down), then rotated
  const base = Math.atan2(dir.hy, dir.hx);
  const a = (((base + (deg * Math.PI) / 180) * 180) / Math.PI + 360) % 180; // an axis, not a direction
  const names = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
  return names[Math.round(a / 45) % 4];
}
