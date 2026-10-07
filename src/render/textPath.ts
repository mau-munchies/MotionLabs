/**
 * Text on a path (After Effects "Path Options"): each letter sits on the curve with its baseline on the path,
 * rotated to the tangent. `offset` (px along the path, animatable as "props.onPath.offset") slides the text along it.
 * Closed paths wrap around; on open paths letters past either end are not drawn.
 */
import type { TextAnimator, TextProps } from '../model/schema';
import { rankCount, splitUnits, unitRanks, unitState } from '../model/textAnimator';
import { lerpColor } from '../model/interpolate';
import { measurePath, pointAt, tangentAt, type BezierPath } from '../vector/path';
import type { Ctx } from './geometry';

export interface PathGlyph {
  ch: string;
  /** center of the glyph on the path, its rotation (radians) and advance width */
  x: number;
  y: number;
  angle: number;
  width: number;
  /** index among drawable letters (for animators) */
  index: number;
}

/** Where each letter goes. Pure apart from ctx.measureText (font already applied). */
export function layoutOnPath(ctx: Ctx, p: TextProps): PathGlyph[] {
  const op = p.onPath;
  if (!op) return [];
  const text = p.content.replace(/\s*\n\s*/g, ' ');
  const chars = [...text];
  // advances from prefix widths: keeps the font's kerning, and letterSpacing (already set on ctx) counted once
  const starts: number[] = [];
  let prefix = '';
  for (const c of chars) {
    starts.push(ctx.measureText(prefix).width);
    prefix += c;
  }
  const total = ctx.measureText(prefix).width;
  const widths = chars.map((_, i) => (i + 1 < chars.length ? starts[i + 1] : total) - starts[i]);
  const m = measurePath(op.path as BezierPath);
  if (m.length <= 0) return [];
  // offset is measured from the alignment point: path start, path middle or path end
  const anchor = op.align === 'center' ? m.length / 2 : op.align === 'end' ? m.length : 0;
  let d = anchor + op.offset - (op.align === 'center' ? total / 2 : op.align === 'end' ? total : 0);
  const out: PathGlyph[] = [];
  let index = 0;
  chars.forEach((ch, i) => {
    const w = widths[i];
    const mid = d + w / 2;
    d += w;
    if (!ch.trim()) return;
    const at = op.path.closed ? ((mid % m.length) + m.length) % m.length : mid;
    if (!op.path.closed && (at < 0 || at > m.length)) {
      index++;
      return;
    }
    const [x, y] = pointAt(m, at);
    const [tx, ty] = tangentAt(m, at);
    out.push({ ch, x, y, angle: Math.atan2(ty, tx), width: w, index: index++ });
  });
  return out;
}

/** Draws text along its path (ctx already in the layer's local space, style applied). */
export function drawTextOnPath(ctx: Ctx, p: TextProps, color: string, localT: number, layerDuration: number) {
  const op = p.onPath!;
  const glyphs = layoutOnPath(ctx, p);
  // letter animators work on path text too (always per letter here)
  const anim: TextAnimator | null = p.animator && (p.animator.in || p.animator.out || p.animator.selector) ? p.animator : null;
  const count = anim ? splitUnits([p.content.replace(/\s*\n\s*/g, ' ')], 'letter').length : 0;
  const ranks = anim ? unitRanks(count, anim.order, anim.seed) : [];
  const steps = anim ? rankCount(ranks) : 0;
  const lh = p.fontSize * p.lineHeight;
  const base = ctx.globalAlpha;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  for (const g of glyphs) {
    const st = anim ? unitState(anim, ranks[g.index] ?? 0, steps, localT, layerDuration, g.index, count) : null;
    if (st && (st.opacity <= 0 || st.scale === 0)) continue;
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle);
    ctx.translate(0, -op.baselineShift);
    if (anim?.clip) {
      // "rise from a mask" along the curve: each letter shows only inside a band on its own baseline
      ctx.beginPath();
      ctx.rect(-g.width, -p.fontSize * 1.05, g.width * 2, p.fontSize * 1.3);
      ctx.clip();
    }
    if (st) {
      ctx.globalAlpha = base * st.opacity;
      // offsets in the letter's own frame: x along the path, y across it
      ctx.translate(st.dx * lh, st.dy * lh);
      if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);
      if (st.scale !== 1) ctx.scale(st.scale, st.scale);
      if (st.colorAmount > 0 && st.color) ctx.fillStyle = lerpColor(color, st.color, st.colorAmount);
    }
    ctx.fillText(g.ch, 0, 0);
    ctx.restore();
  }
}

/** Local bounds of a path text: the path's control box grown by the font size (for selection and hit tests). */
export function onPathBox(p: TextProps): { x: number; y: number; w: number; h: number } {
  const path = p.onPath!.path;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  path.vertices.forEach(([x, y], i) => {
    for (const [dx, dy] of [[0, 0], path.inTangents[i] ?? [0, 0], path.outTangents[i] ?? [0, 0]]) {
      x0 = Math.min(x0, x + dx); y0 = Math.min(y0, y + dy); x1 = Math.max(x1, x + dx); y1 = Math.max(y1, y + dy);
    }
  });
  if (!Number.isFinite(x0)) return { x: -10, y: -10, w: 20, h: 20 };
  const pad = p.fontSize * 1.1 + Math.abs(p.onPath!.baselineShift);
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}
