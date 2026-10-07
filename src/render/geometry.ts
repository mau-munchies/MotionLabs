import { easingFn } from '../model/easing';
import { onPathBox } from './textPath';
import { evaluatedLayer, resolveLayer, type EvalContext, type ResolvedTransform } from '../model/interpolate';
import type { CursorProps, Layer, Scene, TextProps } from '../model/schema';
import { fontCss } from './assets';
import { vectorBounds } from './vector';

export type Ctx = CanvasRenderingContext2D;
/** 2D affine matrix in canvas order: [a, b, c, d, e, f] */
export type Mat = [number, number, number, number, number, number];

export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

export function mul(m: Mat, n: Mat): Mat {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function invert(m: Mat): Mat {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-12;
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

export function apply(m: Mat, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

// ---------- Text measurement ----------
let measureCtx: Ctx | null = null;
export function getMeasureCtx(): Ctx {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  return measureCtx;
}

export interface TextLayout {
  lines: string[];
  widths: number[];
  width: number;
  height: number;
  lineHeightPx: number;
}

export function applyTextStyle(ctx: Ctx, p: TextProps) {
  ctx.font = fontCss(p.fontWeight, p.fontSize, p.fontFamily);
  (ctx as unknown as { letterSpacing: string }).letterSpacing = `${p.letterSpacing}px`;
}

export function layoutText(ctx: Ctx, p: TextProps): TextLayout {
  ctx.save();
  applyTextStyle(ctx, p);
  const lines = p.content.split('\n');
  const widths = lines.map((l) => ctx.measureText(l).width);
  ctx.restore();
  const lineHeightPx = p.fontSize * p.lineHeight;
  return {
    lines,
    widths,
    width: Math.max(1, ...widths),
    height: Math.max(1, lines.length * lineHeightPx),
    lineHeightPx,
  };
}

// ---------- Cursor path ----------
function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

const CURSOR_EASE = easingFn({ type: 'easeInOut' });

/** Cursor tip position at local time. Each segment eases in/out; smoothing curves the path. */
export function cursorPosition(c: CursorProps, localT: number, fallback: [number, number]): [number, number] {
  const pts = c.points;
  if (pts.length === 0) return fallback;
  if (localT <= pts[0].time || pts.length === 1) return [pts[0].x, pts[0].y];
  const last = pts[pts.length - 1];
  if (localT >= last.time) return [last.x, last.y];
  let i = 0;
  while (i < pts.length - 2 && localT >= pts[i + 1].time) i++;
  const a = pts[i];
  const b = pts[i + 1];
  const span = b.time - a.time;
  const e = CURSOR_EASE(span <= 0 ? 1 : (localT - a.time) / span);
  if (!c.smoothing || pts.length < 3) return [a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e];
  const p0 = pts[Math.max(0, i - 1)];
  const p3 = pts[Math.min(pts.length - 1, i + 2)];
  return [catmull(p0.x, a.x, b.x, p3.x, e), catmull(p0.y, a.y, b.y, p3.y, e)];
}

export const RIPPLE_DURATION = 0.5;
export const PRESS_DURATION = 0.2;

export function cursorPressScale(c: CursorProps, localT: number): number {
  let s = 1;
  for (const click of c.clicks) {
    const d = localT - click.time;
    if (d >= 0 && d < PRESS_DURATION) s = Math.min(s, 1 - 0.18 * Math.sin((Math.PI * d) / PRESS_DURATION));
  }
  return s;
}

// ---------- Layer box and transform ----------
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Content box in the layer's local (pre-transform) space. Pass the evaluated layer (animated props applied)
 * and, when anchors are animated, the resolved anchors.
 */
export function layerBox(layer: Layer, ctx: Ctx = getMeasureCtx(), anchor?: { anchorX: number; anchorY: number }, vectorTime?: number): Box {
  const ax = anchor?.anchorX ?? layer.anchorX;
  const ay = anchor?.anchorY ?? layer.anchorY;
  switch (layer.type) {
    case 'text': {
      if (layer.props.onPath && layer.props.onPath.path.vertices.length > 1) return onPathBox(layer.props);
      const t = layoutText(ctx, layer.props);
      return { x: -ax * t.width, y: -ay * t.height, w: t.width, h: t.height };
    }
    case 'shape':
    case 'image':
    case 'video': {
      const { width: w, height: h } = layer.props;
      return { x: -ax * w, y: -ay * h, w, h };
    }
    case 'cursor': {
      const s = layer.props.size;
      // the tip (arrow) or the center (dot) sits on the local origin
      return layer.props.style === 'arrow' ? { x: 0, y: 0, w: s * 0.68, h: s } : { x: -s / 2, y: -s / 2, w: s, h: s };
    }
    case 'null': {
      const s = layer.props.size;
      return { x: -s / 2, y: -s / 2, w: s, h: s };
    }
    case 'camera':
      return { x: -60, y: -40, w: 120, h: 80 };
    case 'comp':
    case 'procedural':
    case 'component': {
      const { width: w, height: h } = layer.props;
      return { x: -ax * w, y: -ay * h, w, h };
    }
    case 'vector': {
      // the box is what the layer paints right now (anchor is not used: (0,0) is the layer position)
      const b = vectorBounds(layer.props.items, vectorTime ?? 0);
      return b ? { x: b.x, y: b.y, w: Math.max(1, b.width), h: Math.max(1, b.height) } : { x: -5, y: -5, w: 10, h: 10 };
    }
  }
}

export interface LayerPose {
  r: ResolvedTransform;
  /** local → world (project pixels), including every parent's transform */
  matrix: Mat;
}

/** Local transform only (no parent). */
function ownMatrix(layer: Layer, localT: number, r: ResolvedTransform): Mat {
  let x = r.x;
  let y = r.y;
  let scale = r.scale;
  if (layer.type === 'cursor') {
    [x, y] = cursorPosition(layer.props, localT, [r.x, r.y]);
    scale *= cursorPressScale(layer.props, localT);
  }
  const rad = (r.rotation * Math.PI) / 180;
  const sx = scale * r.scaleX;
  const sy = scale * r.scaleY;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // rotate · scale(sx, sy)
  return [cos * sx, sin * sx, -sin * sy, cos * sy, x, y];
}

/**
 * World pose of a layer at `localT`. With `ctx.scene`, parents are applied (AE parenting:
 * position/rotation/scale inherited, opacity not) and `link` expressions can read other layers.
 */
export function layerPose(layer: Layer, localT: number, ctx: EvalContext = {}): LayerPose {
  const r = resolveLayer(layer, localT, ctx);
  let matrix = ownMatrix(layer, localT, r);
  const depth = ctx.depth ?? 0;
  if (layer.parent && ctx.scene && depth < 16) {
    const parent = ctx.scene.layers.find((l) => l.id === layer.parent);
    if (parent && parent.id !== layer.id) {
      const parentT = localT + layer.start - parent.start;
      matrix = mul(layerPose(parent, parentT, { ...ctx, depth: depth + 1 }).matrix, matrix);
    }
  }
  // the camera applies once, on the outermost pose (parents are already inside it)
  if (depth === 0) {
    const view = cameraView(layer, localT, ctx);
    if (view) matrix = mul(view, matrix);
  }
  return { r, matrix };
}

/** The active camera of the scene at the layer's time, if any. */
export function activeCamera(scene: Scene | undefined, sceneT: number): { cam: Extract<Layer, { type: 'camera' }>; localT: number } | null {
  if (!scene) return null;
  for (const l of scene.layers) {
    if (l.type !== 'camera' || !l.visible) continue;
    const lt = sceneT - l.start;
    if (lt >= 0 && lt < l.duration) return { cam: l, localT: lt };
  }
  return null;
}

/**
 * World → screen transform of the scene camera for a layer, scaled by its parallax:
 * T(center) · S(zoom^p) · R(−roll·p) · T(−(center + (pos − center)·p)).
 */
export function cameraView(layer: Layer, localT: number, ctx: EvalContext): Mat | null {
  if (layer.type === 'camera') return null;
  const p = layer.parallax ?? 1;
  if (p === 0) return null;
  const hit = activeCamera(ctx.scene, layer.start + localT);
  if (!hit) return null;
  const { cam } = hit;
  const r = resolveLayer(cam, hit.localT, { ...ctx, depth: 1 });
  const cx = cam.props.centerX;
  const cy = cam.props.centerY;
  const s = Math.pow(Math.max(1e-4, r.scale), p);
  const a = (-r.rotation * p * Math.PI) / 180;
  const px = cx + (r.x - cx) * p;
  const py = cy + (r.y - cy) * p;
  if (s === 1 && a === 0 && px === cx && py === cy) return null;
  const cos = Math.cos(a) * s;
  const sin = Math.sin(a) * s;
  // T(c) · [s·R] · T(−pos)
  return [cos, sin, -sin, cos, cx - (cos * px - sin * py), cy - (sin * px + cos * py)];
}

/** World-space corners of the layer box (TL, TR, BR, BL). */
export function layerCorners(layer: Layer, localT: number, ctx: EvalContext = {}): [number, number][] {
  const { matrix, r } = layerPose(layer, localT, ctx);
  const b = layerBox(evaluatedLayer(layer, localT, ctx), getMeasureCtx(), r, localT);
  return [
    apply(matrix, b.x, b.y),
    apply(matrix, b.x + b.w, b.y),
    apply(matrix, b.x + b.w, b.y + b.h),
    apply(matrix, b.x, b.y + b.h),
  ];
}

export function hitTest(layer: Layer, localT: number, wx: number, wy: number, pad = 0, ctx: EvalContext = {}): boolean {
  const { matrix, r } = layerPose(layer, localT, ctx);
  const [lx, ly] = apply(invert(matrix), wx, wy);
  const b = layerBox(evaluatedLayer(layer, localT, ctx), getMeasureCtx(), r, localT);
  return lx >= b.x - pad && lx <= b.x + b.w + pad && ly >= b.y - pad && ly <= b.y + b.h + pad;
}

/** Matrix of the layer's parent chain (identity when it has no parent) — converts local deltas to world. */
export function parentMatrix(layer: Layer, localT: number, ctx: EvalContext = {}): Mat {
  // what the layer's own transform sits inside: its parent chain and the camera (as seen by this layer)
  const view = cameraView(layer, localT, ctx);
  if (!layer.parent || !ctx.scene) return view ?? IDENTITY;
  const parent = ctx.scene.layers.find((l) => l.id === layer.parent);
  if (!parent || parent.id === layer.id) return view ?? IDENTITY;
  const chain = layerPose(parent, localT + layer.start - parent.start, { ...ctx, depth: 1 }).matrix;
  return view ? mul(view, chain) : chain;
}
