// Vector layer evaluation and drawing (AE-style shape layer on Canvas 2D).
import { easingFn } from '../model/easing';
import type { Gradient, PathKey, VectorItem } from '../model/schema';
import {
  bbox,
  compose,
  ellipse as ellipsePath,
  identity,
  multiply,
  polystar as polystarPath,
  prepareMorph,
  morphAt,
  puckerBloat,
  rect as rectPath,
  repeatPaths,
  repeater,
  rotation as rotationM,
  roundCorners,
  scaling,
  toPath2DCommands,
  transformPaths,
  translation,
  trimPaths,
  twist,
  wigglePaths,
  zigZag,
  type BezierPath,
  type Bounds,
  type Mat2D,
  type MorphPair,
} from '../vector';
import type { Ctx } from './geometry';

type Paint = Extract<VectorItem, { type: 'fill' | 'stroke' }>;

/** One paint operation: paths in local space, drawn with `matrix` (so strokes scale like in AE). */
export interface VectorDraw {
  paths: BezierPath[];
  matrix: Mat2D;
  opacity: number;
  paint: Paint;
}

interface GroupResult {
  /** geometry produced by the group, in the parent's space (for operators/paints after it) */
  paths: BezierPath[];
  /** paint operations, back to front, in the parent's space */
  draws: VectorDraw[];
}

// ---------- morph cache ----------
const morphCache = new Map<string, MorphPair[]>();
function signature(paths: BezierPath[]): string {
  let s = 0;
  let n = 0;
  for (const p of paths)
    for (const v of p.vertices) {
      s += v[0] * 0.7 + v[1] * 1.3;
      n++;
    }
  return `${n}:${s.toFixed(3)}`;
}

/** Shape of a path item at `t` (seconds from the layer start), morphing between keys when present. */
export function pathItemAt(item: Extract<VectorItem, { type: 'path' }>, t: number): BezierPath[] {
  return pathAt(item.paths, item.keys, item.morph, t);
}

/** Static `paths`, or the morph between `keys` at `t` (shared by vector path items and path masks). */
export function pathAt(paths: BezierPath[], keys: PathKey[] | undefined, morph: 'auto' | 'index' | undefined, t: number): BezierPath[] {
  if (!keys || keys.length === 0) return paths;
  const sorted = [...keys].sort((a, b) => a.time - b.time);
  if (t <= sorted[0].time) return sorted[0].paths;
  const last = sorted[sorted.length - 1];
  if (t >= last.time) return last.paths;
  let i = 0;
  while (i < sorted.length - 2 && t >= sorted[i + 1].time) i++;
  const a: PathKey = sorted[i];
  const b: PathKey = sorted[i + 1];
  const span = b.time - a.time;
  const e = easingFn(a.easing ?? { type: 'easeInOut' })(span <= 0 ? 1 : (t - a.time) / span);
  const mode = morph ?? 'auto';
  const key = `${mode}|${a.id}|${b.id}|${signature(a.paths)}|${signature(b.paths)}`;
  let pairs = morphCache.get(key);
  if (!pairs) {
    if (morphCache.size > 256) morphCache.clear();
    pairs = prepareMorph(a.paths, b.paths, { mode });
    morphCache.set(key, pairs);
  }
  return morphAt(pairs, e);
}

export function groupMatrix(g: Extract<VectorItem, { type: 'group' }>): Mat2D {
  return compose(
    translation(g.x ?? 0, g.y ?? 0),
    rotationM(g.rotation ?? 0),
    scaling((g.scale ?? 1) * (g.scaleX ?? 1), (g.scale ?? 1) * (g.scaleY ?? 1)),
    translation(-(g.anchorX ?? 0), -(g.anchorY ?? 0)),
  );
}

/** Evaluates a list of items (one group level). `t` is the layer-local time, used by wiggle and morphs. */
function evaluateItems(items: VectorItem[], t: number): GroupResult {
  let paths: BezierPath[] = [];
  let draws: VectorDraw[] = [];
  for (const it of items) {
    if (it.hidden) continue;
    switch (it.type) {
      case 'rect':
        paths.push(rectPath(it.width, it.height, it.roundness ?? 0, [it.x ?? 0, it.y ?? 0]));
        break;
      case 'ellipse':
        paths.push(ellipsePath(it.width, it.height, [it.x ?? 0, it.y ?? 0]));
        break;
      case 'polystar':
        paths.push(
          polystarPath({
            type: it.star ? 'star' : 'polygon',
            points: it.points,
            outerRadius: it.outerRadius,
            innerRadius: it.innerRadius,
            outerRoundness: it.outerRoundness,
            innerRoundness: it.innerRoundness,
            rotation: it.rotation,
            center: [it.x ?? 0, it.y ?? 0],
          }),
        );
        break;
      case 'path':
        paths.push(...pathItemAt(it, t));
        break;
      case 'group': {
        const inner = evaluateItems(it.items, t);
        const m = groupMatrix(it);
        const op = it.opacity ?? 1;
        paths.push(...transformPaths(inner.paths, m));
        for (const d of inner.draws) draws.push({ ...d, matrix: multiply(m, d.matrix), opacity: d.opacity * op });
        break;
      }
      case 'fill':
      case 'stroke':
        if (paths.length) draws.push({ paths: [...paths], matrix: identity(), opacity: 1, paint: it });
        break;
      case 'trim':
        paths = trimPaths(paths, { start: it.start, end: it.end, offset: it.offset, mode: it.mode });
        break;
      case 'roundCorners':
        paths = roundCorners(paths, it.radius);
        break;
      case 'puckerBloat':
        paths = puckerBloat(paths, it.amount);
        break;
      case 'twist':
        paths = twist(paths, { angle: it.angle, center: [it.cx ?? 0, it.cy ?? 0] });
        break;
      case 'zigZag':
        paths = zigZag(paths, { size: it.size, ridges: it.ridges, points: it.smooth ? 'smooth' : 'corner' });
        break;
      case 'wiggle':
        paths = wigglePaths(paths, {
          size: it.size, time: t, speed: it.speed, detail: it.detail, correlation: it.correlation, seed: it.seed,
          points: it.smooth ? 'smooth' : 'corner',
        });
        break;
      case 'repeater': {
        // nested repeaters multiply: cap copies so the total stays drawable (a huge count would hang the page)
        const room = Math.max(1, Math.floor(MAX_DRAWS / Math.max(1, draws.length, paths.length)));
        const opts = {
          copies: Math.min(it.copies, MAX_REPEATER_COPIES, room), offset: it.offset,
          transform: { anchor: [it.anchorX ?? 0, it.anchorY ?? 0] as [number, number], position: [it.x ?? 0, it.y ?? 0] as [number, number], scale: it.scale ?? 1, rotation: it.rotation ?? 0 },
          startOpacity: it.startOpacity, endOpacity: it.endOpacity, composite: it.composite,
        };
        // copies of everything painted so far, back to front, each with its cumulative matrix
        const copies = repeater([], opts);
        const next: VectorDraw[] = [];
        for (const c of copies) for (const d of draws) next.push({ ...d, matrix: multiply(c.matrix, d.matrix), opacity: d.opacity * c.opacity });
        draws = next;
        paths = repeatPaths(paths, opts);
        break;
      }
    }
  }
  return { paths, draws };
}

export function evaluateVector(items: VectorItem[], t: number): GroupResult {
  return evaluateItems(items, t);
}

function toPath2D(paths: BezierPath[]): Path2D {
  const p = new Path2D();
  for (const c of toPath2DCommands(paths)) {
    if (c[0] === 'M') p.moveTo(c[1], c[2]);
    else if (c[0] === 'L') p.lineTo(c[1], c[2]);
    else if (c[0] === 'C') p.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
    else p.closePath();
  }
  return p;
}

function gradientStyle(ctx: Ctx, g: Gradient): CanvasGradient {
  const grad = g.kind === 'radial' ? ctx.createRadialGradient(g.x1, g.y1, 0, g.x1, g.y1, Math.max(1e-3, g.r)) : ctx.createLinearGradient(g.x1, g.y1, g.x2, g.y2);
  for (const s of g.stops) grad.addColorStop(Math.min(1, Math.max(0, s.offset)), s.color);
  return grad;
}

/** Same cap as the schema; also guards projects that skipped validation. */
export const MAX_REPEATER_COPIES = 1000;
/** Upper bound of paints/paths a layer can expand to through repeaters. */
const MAX_DRAWS = 20000;

/** Draws a vector layer's items into ctx (already transformed to the layer's local space). */
export function drawVector(ctx: Ctx, items: VectorItem[], t: number) {
  const { draws } = evaluateItems(items, t);
  const base = ctx.globalAlpha;
  for (const d of draws) {
    const paint = d.paint;
    const alpha = base * d.opacity * (paint.opacity ?? 1);
    if (alpha <= 0) continue;
    ctx.save();
    ctx.transform(d.matrix[0], d.matrix[1], d.matrix[2], d.matrix[3], d.matrix[4], d.matrix[5]);
    ctx.globalAlpha = alpha;
    let path = toPath2D(d.paths);
    // gradient with its own matrix: paint in gradient space and bring the path there with the inverse matrix
    // (exact for fills; strokes only get the width compensated by √|det|)
    let widthK = 1;
    const gt = paint.gradient?.transform;
    if (gt) {
      const det = gt[0] * gt[3] - gt[1] * gt[2];
      if (Math.abs(det) > 1e-12) {
        ctx.transform(gt[0], gt[1], gt[2], gt[3], gt[4], gt[5]);
        const inGradientSpace = new Path2D();
        inGradientSpace.addPath(path, new DOMMatrix([gt[0], gt[1], gt[2], gt[3], gt[4], gt[5]]).inverse());
        path = inGradientSpace;
        widthK = 1 / Math.sqrt(Math.abs(det));
      }
    }
    if (paint.type === 'fill') {
      ctx.fillStyle = paint.gradient ? gradientStyle(ctx, paint.gradient) : paint.color;
      ctx.fill(path, paint.rule ?? 'nonzero');
    } else if (paint.width > 0) {
      ctx.strokeStyle = paint.gradient ? gradientStyle(ctx, paint.gradient) : paint.color;
      ctx.lineWidth = paint.width * widthK;
      ctx.lineCap = paint.cap ?? 'round';
      ctx.lineJoin = paint.join ?? 'round';
      ctx.miterLimit = paint.miterLimit ?? 4;
      ctx.setLineDash((paint.dash ?? []).map((x) => x * widthK));
      ctx.lineDashOffset = (paint.dashOffset ?? 0) * widthK;
      ctx.stroke(path);
    }
    ctx.restore();
  }
}

/** Bounds of everything a vector layer paints at `t` (strokes included), in its local space. */
export function vectorBounds(items: VectorItem[], t: number): Bounds | null {
  const { draws } = evaluateItems(items, t);
  let out: Bounds | null = null;
  for (const d of draws) {
    const b = bbox(transformPaths(d.paths, d.matrix));
    if (!b) continue;
    const pad = d.paint.type === 'stroke' ? d.paint.width / 2 : 0;
    const x0 = b.x - pad, y0 = b.y - pad, x1 = b.x + b.width + pad, y1 = b.y + b.height + pad;
    if (!out) out = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } as Bounds;
    else {
      const nx = Math.min(out.x, x0), ny = Math.min(out.y, y0);
      out = { x: nx, y: ny, width: Math.max(out.x + out.width, x1) - nx, height: Math.max(out.y + out.height, y1) - ny } as Bounds;
    }
  }
  return out;
}
