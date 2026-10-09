import { addLinear } from './fxLight';
import type { Ctx } from './geometry';

/** Average complete projected layers in premultiplied float, then blend once over the scene.
 * Full-frame buffers deliberately include every projected sample, even when a plane crosses the frame edge.
 * Allocations are local so nested compositions cannot overwrite an outer layer's samples.
 */
export function compositeSamples(ctx: Ctx, t: number, span: number, count: number,
  draw: (target: Ctx, at: number) => void, blend: GlobalCompositeOperation | 'add') {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const sample = canvas.getContext('2d', { willReadFrequently: true })!;
  const base = ctx.getTransform();
  const n = span ? Math.max(2, Math.round(count)) : 1;
  const sum = new Float32Array(w * h * 4);
  for (let i = 0; i < n; i++) {
    sample.setTransform(1, 0, 0, 1, 0, 0);
    sample.clearRect(0, 0, w, h);
    sample.save();
    sample.setTransform(base);
    try { draw(sample, t + ((i + 0.5) / n - 0.5) * span); }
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
    const below = ctx.getImageData(0, 0, w, h);
    addLinear(below.data, out.data);
    ctx.putImageData(below, 0, 0);
  } else {
    sample.putImageData(out, 0, 0);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = blend;
    ctx.drawImage(canvas, 0, 0);
    ctx.restore();
  }
}
