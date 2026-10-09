import { parentLocalTime } from '../model/parenting';
import { easingFn } from '../model/easing';
import { onPathBox } from './textPath';
import { evaluatedLayer, resolveLayer, type EvalContext, type ResolvedTransform } from '../model/interpolate';
import type { CursorProps, Layer, Scene, TextProps, TextSpan } from '../model/schema';
import { activeSpans, spanLines } from '../model/textAnimatorLive';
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

/** A style run of rich text inside one line: characters [start, end) of the line. */
export interface TextRun {
  start: number;
  end: number;
  /** CSS font of the run (weight / italic of its span) */
  font: string;
  color: string | null;
  width: number;
}

export interface TextLayout {
  lines: string[];
  widths: number[];
  width: number;
  height: number;
  lineHeightPx: number;
  /** rich text (props.spans): the runs of each line; absent for plain text */
  runs?: TextRun[][];
  /** box: 'ink' — the painted glyphs' bounds in the line box's space ((0,0) = its top-left corner) */
  ink?: Box;
}

export function applyTextStyle(ctx: Ctx, p: TextProps) {
  ctx.font = fontCss(p.fontWeight, p.fontSize, p.fontFamily);
  (ctx as unknown as { letterSpacing: string }).letterSpacing = `${p.letterSpacing}px`;
}

/** CSS font of a span: its weight and italic over the layer's family and size */
export function spanFont(p: TextProps, s: Pick<TextSpan, 'weight' | 'italic'>): string {
  return `${s.italic ? 'italic ' : ''}${fontCss(s.weight ?? p.fontWeight, p.fontSize, p.fontFamily)}`;
}

export function layoutText(ctx: Ctx, p: TextProps): TextLayout {
  ctx.save();
  applyTextStyle(ctx, p);
  const spans = activeSpans(p);
  let lines: string[];
  let widths: number[];
  let runs: TextRun[][] | undefined;
  if (spans) {
    // rich text: each run measured with its own font; a line's width is the sum (letter spacing follows every glyph)
    const segs = spanLines(spans);
    lines = segs.map((l) => l.map((s) => s.text).join(''));
    runs = segs.map((l) => {
      let at = 0;
      return l.map((s) => {
        const font = spanFont(p, s);
        ctx.font = font;
        const r = { start: at, end: at + s.text.length, font, color: s.color ?? null, width: ctx.measureText(s.text).width };
        at = r.end;
        return r;
      });
    });
    widths = runs.map((rs) => rs.reduce((w, r) => w + r.width, 0));
  } else {
    lines = p.content.split('\n');
    widths = lines.map((l) => ctx.measureText(l).width);
  }
  const lineHeightPx = p.fontSize * p.lineHeight;
  const t: TextLayout = {
    lines,
    widths,
    width: Math.max(1, ...widths),
    height: Math.max(1, lines.length * lineHeightPx),
    lineHeightPx,
    ...(runs ? { runs } : {}),
  };
  if (p.box === 'ink') {
    applyTextStyle(ctx, p);
    t.ink = inkBounds(ctx, t, p.align);
  }
  ctx.restore();
  return t;
}

/** x of line `i` inside the line box (alignment) */
export function lineOffset(t: TextLayout, i: number, align: TextProps['align']): number {
  const lw = t.widths[i];
  return align === 'left' ? 0 : align === 'right' ? t.width - lw : (t.width - lw) / 2;
}

/** Tight bounds of the painted glyphs (canvas actualBoundingBox), drawn as renderFrame draws them (baseline middle). */
function inkBounds(ctx: Ctx, t: TextLayout, align: TextProps['align']): Box {
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const base = ctx.font;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  t.lines.forEach((line, i) => {
    const cy = (i + 0.5) * t.lineHeightPx;
    const pieces = t.runs ? t.runs[i].map((r) => ({ s: line.slice(r.start, r.end), font: r.font, at: r.start })) : [{ s: line, font: base, at: 0 }];
    for (const pc of pieces) {
      if (!pc.s.trim()) continue;
      const x = lineOffset(t, i, align) + prefixWidth(ctx, t, i, pc.at);
      ctx.font = pc.font;
      const m = ctx.measureText(pc.s);
      ctx.font = base;
      x0 = Math.min(x0, x - m.actualBoundingBoxLeft);
      x1 = Math.max(x1, x + m.actualBoundingBoxRight);
      y0 = Math.min(y0, cy - m.actualBoundingBoxAscent);
      y1 = Math.max(y1, cy + m.actualBoundingBoxDescent);
    }
  });
  if (!Number.isFinite(x0) || !Number.isFinite(y0)) return { x: 0, y: 0, w: t.width, h: t.height };
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

/** Top-left of the line box inside the layer box (they differ with box: 'ink'). */
export function textOrigin(t: TextLayout, box: Box): Box {
  return t.ink ? { x: box.x - t.ink.x, y: box.y - t.ink.y, w: t.width, h: t.height } : box;
}

/** Width of the first `k` characters of line `li` (rich text: run by run). The context font must be the layer's. */
export function prefixWidth(ctx: Ctx, t: TextLayout, li: number, k: number): number {
  const line = t.lines[li];
  const runs = t.runs?.[li];
  if (!runs) return ctx.measureText(line.slice(0, k)).width;
  const base = ctx.font;
  let w = 0;
  for (const r of runs) {
    if (k >= r.end) {
      w += r.width;
      continue;
    }
    if (k > r.start) {
      ctx.font = r.font;
      w += ctx.measureText(line.slice(r.start, k)).width;
    }
    break;
  }
  ctx.font = base;
  return w;
}

/** The run that character `k` of line `li` belongs to (rich text), else undefined. */
export function runAt(t: TextLayout, li: number, k: number): TextRun | undefined {
  return t.runs?.[li]?.find((r) => k >= r.start && k < r.end);
}

/**
 * Draws characters [a, b) of line `li` starting at x (baseline/alignment already set on the context). Rich text: each
 * run with its font, and its color through `fill` (default: the run's color, else the current fill).
 */
export function fillLineRange(ctx: Ctx, t: TextLayout, li: number, a: number, b: number, x: number, y: number, fill?: (runColor: string | null) => string) {
  const line = t.lines[li];
  const runs = t.runs?.[li];
  if (!runs) {
    ctx.fillText(a === 0 && b >= line.length ? line : line.slice(a, b), x, y);
    return;
  }
  const font = ctx.font;
  const style = ctx.fillStyle;
  let cx = x;
  for (const r of runs) {
    const s = Math.max(a, r.start);
    const e = Math.min(b, r.end);
    if (e <= s) continue;
    ctx.font = r.font;
    ctx.fillStyle = fill ? fill(r.color) : (r.color ?? style);
    const piece = line.slice(s, e);
    ctx.fillText(piece, cx, y);
    cx += s === r.start && e === r.end ? r.width : ctx.measureText(piece).width;
  }
  ctx.font = font;
  ctx.fillStyle = style;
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

/** Local raster margin for perspective planes, including the full cursor click wave. */
export function planePadding(layer: Layer, box: Box): number {
  return Math.max(48, 0.2 * Math.max(box.w, box.h), layer.type === 'cursor' ? 1.4 * layer.props.size : 0);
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
      // box: 'ink' — the anchors measure the painted glyphs
      const w = t.ink ? t.ink.w : t.width;
      const h = t.ink ? t.ink.h : t.height;
      return { x: -ax * w, y: -ay * h, w, h };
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
    case 'component':
    case 'html':
    case 'model': {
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
      const parentT = parentLocalTime(layer, parent, localT);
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
  if (cam.props.mode === '3d') return null; // perspective is applied by space3d, once, before projection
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
  const chain = layerPose(parent, parentLocalTime(layer, parent, localT), { ...ctx, depth: 1 }).matrix;
  return view ? mul(view, chain) : chain;
}
