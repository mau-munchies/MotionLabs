// SVG → editable vector layer items (one group per shape: path + fill/stroke).
import fs from 'node:fs';
import path from 'node:path';
import type { Gradient, VectorItem } from '../model/schema';
import { ease, kf, layer, v, type DrawOptions, type LayerOptions, type LayerSpec } from '../sdk';
import {
  applyPoint,
  applyVector,
  bbox,
  compose,
  determinant,
  multiply,
  normalizeColor,
  parseSvg,
  scaling,
  transformPaths,
  translation,
  viewBoxMatrix,
  type Mat2D,
  type SvgGradient,
} from '../vector';

export interface SvgImportOptions {
  /** scale uniformly so the SVG frame fits inside this box (px) */
  fit?: { width: number; height: number };
  /** put the center of the SVG frame at (0,0), so the layer position is the center (default true) */
  center?: boolean;
  /**
   * "Draws itself": an outline traced with an individual trim (all shapes as one line, in document
   * order), then the original paints fade in and the outline fades out.
   * Defaults: at 0, duration 1.6 s, easing easeInOut, width 3 px, color = first fill, fillDuration 0.5 s.
   */
  draw?: DrawOptions & { width?: number; color?: string; fillDuration?: number };
}

/** CSS paint → #rrggbb[aa]; currentColor falls back to black; url()/unknown → null. */
function solid(raw: string): string | null {
  if (raw.trim().toLowerCase() === 'currentcolor') return '#000000';
  return normalizeColor(raw);
}

/** rotation + uniform scale (+ translation): a gradient stays exact when its points are simply transformed */
function isSimilarity(m: Mat2D): boolean {
  const s1 = Math.hypot(m[0], m[1]);
  const s2 = Math.hypot(m[2], m[3]);
  const tol = 1e-6 * Math.max(1, s1, s2);
  return Math.abs(s1 - s2) <= tol && Math.abs(m[0] * m[2] + m[1] * m[3]) <= tol * Math.max(1, s1 * s2);
}

function gradientPaint(g: SvgGradient, m: Mat2D): string | Gradient {
  const stops = g.stops.map((s) => ({ offset: s.offset, color: normalizeColor(s.color, s.opacity) ?? '#000000' }));
  if (stops.length === 1) return stops[0].color;
  const full = multiply(m, g.matrix);
  // linear: baking is exact when the matrix keeps the isolines perpendicular to the mapped vector
  const v: [number, number] = [g.own.x2 - g.own.x1, g.own.y2 - g.own.y1];
  const mv = applyVector(full, v);
  const mp = applyVector(full, [-v[1], v[0]]);
  const keepsPerpendicular = g.kind === 'linear' && Math.abs(mv[0] * mp[0] + mv[1] * mp[1]) <= 1e-9 * Math.max(1, Math.hypot(...mv) * Math.hypot(...mp));
  if (keepsPerpendicular || isSimilarity(full)) {
    // easy to edit/animate: points in local coordinates
    const p1 = applyPoint(full, [g.own.x1, g.own.y1]);
    const p2 = applyPoint(full, [g.own.x2, g.own.y2]);
    return { kind: g.kind, x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], r: g.own.r * Math.sqrt(Math.abs(determinant(full))), stops };
  }
  // elliptical / skewed: the gradient keeps its own coordinates and carries the matrix
  return { kind: g.kind, ...g.own, stops, transform: [full[0], full[1], full[2], full[3], full[4], full[5]] };
}

/** Readable item name from an SVG id (no dots or spaces), unique among `taken`. */
function uniqueName(base: string, taken: Set<string>): string {
  const clean = base.trim().replace(/[.\s]+/g, '_') || 'shape';
  let n = clean;
  for (let k = 2; taken.has(n); k++) n = `${clean}_${k}`;
  taken.add(n);
  return n;
}

/**
 * Converts an SVG document to vector items: one group per visible shape (document order =
 * paint order) holding `path` + `fill`/`stroke`. Colors become #rrggbb / #rrggbbaa, linear and
 * radial gradients from <defs> are resolved, the viewBox is applied (1 unit = 1 px of the SVG's
 * width/height) and, by default, the frame center lands on (0,0).
 */
export function svgToVectorItems(svg: string, o: SvgImportOptions = {}): VectorItem[] {
  const doc = parseSvg(svg);
  if (!doc.found) throw new Error('arquivo não é um SVG válido (não encontrei a tag <svg>)');
  const vb = viewBoxMatrix(doc);
  // the frame the designer exported (falls back to the content bounds)
  let frame: { x: number; y: number; width: number; height: number } | null = null;
  if (doc.viewBox) frame = { x: 0, y: 0, width: doc.width ?? doc.viewBox[2], height: doc.height ?? doc.viewBox[3] };
  else if (doc.width && doc.height) frame = { x: 0, y: 0, width: doc.width, height: doc.height };
  frame ??= bbox(doc.shapes.flatMap((s) => transformPaths(s.paths, vb)));
  if (!frame) return [];

  const k = o.fit && frame.width > 0 && frame.height > 0 ? Math.min(o.fit.width / frame.width, o.fit.height / frame.height) : 1;
  const m: Mat2D = (o.center ?? true)
    ? compose(scaling(k), translation(-(frame.x + frame.width / 2), -(frame.y + frame.height / 2)), vb)
    : multiply(scaling(k), vb);
  const ks = Math.sqrt(Math.abs(determinant(m)));

  const taken = new Set<string>(o.draw ? ['outline'] : []);
  const items: VectorItem[] = [];
  const geometry: ReturnType<typeof transformPaths> = [];
  let firstColor: string | null = null;
  doc.shapes.forEach((s, i) => {
    const fill = s.fillGradient ? gradientPaint(s.fillGradient, m) : s.fill ? solid(s.fill) : null;
    const stroke = s.strokeWidth > 0 ? (s.strokeGradient ? gradientPaint(s.strokeGradient, m) : s.stroke ? solid(s.stroke) : null) : null;
    if (!fill && !stroke) return;
    const paths = transformPaths(s.paths, m);
    geometry.push(...paths);
    if (!firstColor && typeof fill === 'string') firstColor = fill;
    const children: VectorItem[] = [v.path(paths, { name: 'path' })];
    if (fill) children.push(v.fill(fill, { name: 'fill', opacity: s.fillOpacity, rule: s.fillRule }));
    if (stroke)
      children.push(
        // widths/dashes are in viewBox units already: scale by the import transform
        v.stroke(stroke, s.strokeWidth * ks, {
          name: 'stroke', opacity: s.strokeOpacity, cap: s.lineCap, join: s.lineJoin, miterLimit: s.miterLimit,
          dash: s.dash ? s.dash.map((d) => d * ks) : [], dashOffset: s.dashOffset * ks,
        }),
      );
    items.push(v.group(uniqueName(s.id ?? `${s.tag}${i + 1}`, taken), children, { opacity: s.opacity }));
  });
  if (!o.draw || !geometry.length) return items;

  const d = o.draw;
  const at = d.at ?? 0;
  const dur = d.duration ?? 1.6;
  const fillAt = at + dur * 0.8;
  const fillEnd = fillAt + (d.fillDuration ?? 0.5);
  const outline = v.lineDraw(geometry, {
    name: 'outline', mode: 'individual', color: d.color ?? firstColor ?? '#ffffff', width: d.width ?? 3,
    at, duration: dur, easing: d.easing ?? ease.inOut, from: d.from, to: d.to,
  });
  v.animate(outline, { 'items.stroke.opacity': [kf(fillAt, 1, ease.inOut), kf(fillEnd, 0)] });
  for (const g of items)
    for (const paint of (g as Extract<VectorItem, { type: 'group' }>).items)
      if (paint.type === 'fill' || paint.type === 'stroke') v.animate(paint, { opacity: [kf(fillAt, 0, ease.out), kf(fillEnd, paint.opacity)] });
  return [outline, ...items];
}

/**
 * A ready vector layer from an SVG file path or SVG text. Import options (`fit`, `center`, `draw`) and
 * layer options (x, y, keys, …) go in the same object; the name defaults to the file name.
 */
export function vectorLayerFromSvg(fileOrText: string, o: SvgImportOptions & LayerOptions = {}): LayerSpec {
  const isText = fileOrText.trimStart().startsWith('<');
  const text = isText ? fileOrText : fs.readFileSync(fileOrText, 'utf8');
  const { fit, center, draw, ...layerOpts } = o;
  const name = layerOpts.name ?? (isText ? 'SVG' : path.basename(fileOrText).replace(/\.svg$/i, ''));
  return layer.vector(svgToVectorItems(text, { fit, center, draw }), { ...layerOpts, name });
}
