import { addLinear } from './fxLight';
import type { Ctx } from './geometry';

/**
 * Time of shutter sample i of n around layer time t. Centred on t, except in the first half shutter of the layer: there
 * the shutter opens at 0 instead — before it the scene camera and the keyframes are not defined, and the samples that
 * looked there drew a second, sharp copy (QA v1.1 R-6). Elsewhere the exact old formula (pixel regression).
 */
export function shutterTime(t: number, span: number, i: number, n: number): number {
  return t >= 0 && t < span / 2 ? ((i + 0.5) / n) * span : t + ((i + 0.5) / n - 0.5) * span;
}

/** Device-pixel rectangle of the target canvas. */
export interface DeviceRect { x: number; y: number; w: number; h: number }

/** Average complete projected layers in premultiplied float, then blend once over the scene.
 * Only `region` (device pixels: everything every sample can paint — the caller passes the union of the projected
 * plane over the shutter) is allocated, read and blended; without it, the whole canvas.
 * Allocations are local so nested compositions cannot overwrite an outer layer's samples.
 */
export function compositeSamples(ctx: Ctx, t: number, span: number, count: number,
  draw: (target: Ctx, at: number) => void, blend: GlobalCompositeOperation | 'add', region?: DeviceRect) {
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  const rx = Math.max(0, Math.floor(region?.x ?? 0)), ry = Math.max(0, Math.floor(region?.y ?? 0));
  const w = Math.min(cw, Math.ceil(region ? region.x + region.w : cw)) - rx;
  const h = Math.min(ch, Math.ceil(region ? region.y + region.h : ch)) - ry;
  if (w <= 0 || h <= 0) return;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const sample = canvas.getContext('2d', { willReadFrequently: true })!;
  const T = ctx.getTransform();
  const base = new DOMMatrix([T.a, T.b, T.c, T.d, T.e - rx, T.f - ry]);
  const n = span ? Math.max(2, Math.round(count)) : 1;
  const sum = new Float32Array(w * h * 4);
  for (let i = 0; i < n; i++) {
    sample.setTransform(1, 0, 0, 1, 0, 0);
    sample.clearRect(0, 0, w, h);
    sample.save();
    sample.setTransform(base);
    try { draw(sample, shutterTime(t, span, i, n)); }
    finally { sample.restore(); }
    const pixels = sample.getImageData(0, 0, w, h).data;
    for (let k = 0; k < pixels.length; k += 4) {
      const alpha = pixels[k + 3];
      sum[k] += pixels[k] * alpha;
      sum[k + 1] += pixels[k + 1] * alpha;
      sum[k + 2] += pixels[k + 2] * alpha;
      sum[k + 3] += alpha;
    }
  }
  const out = sample.createImageData(w, h);
  for (let k = 0; k < out.data.length; k += 4) {
    const alpha = sum[k + 3];
    if (!alpha) continue;
    out.data[k] = Math.round(sum[k] / alpha);
    out.data[k + 1] = Math.round(sum[k + 1] / alpha);
    out.data[k + 2] = Math.round(sum[k + 2] / alpha);
    out.data[k + 3] = Math.round(alpha / n);
  }
  if (blend === 'add') {
    const below = ctx.getImageData(rx, ry, w, h);
    addLinear(below.data, out.data);
    ctx.putImageData(below, rx, ry);
  } else {
    sample.putImageData(out, 0, 0);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = blend;
    ctx.drawImage(canvas, rx, ry);
    ctx.restore();
  }
}
