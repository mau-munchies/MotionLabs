// Pixel-buffer helpers for the "finishing" procedurals (grain, paper, gradient backgrounds): the pixels are computed in
// plain arrays (deterministic: a stateless integer hash), then drawn with drawImage so the layer's transform, opacity
// and blend mode apply (putImageData would ignore them). Without a canvas (the determinism test in Node) the draw call
// carries a hash of the pixels instead, so the test still compares content.
import type { Ctx } from '../runtime';

export interface Pixels {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

/** Stateless 32-bit hash of (x, y, z, seed). Same inputs, same value, any frame, any order. */
export function hash32(x: number, y: number, z: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

/** hash32 as a number in [0, 1). */
export function hash01(x: number, y: number, z: number, seed: number): number {
  return hash32(x, y, z, seed) / 4294967296;
}

/** Buffer size for a w×h area at `cell` px per buffer pixel, capped (so a huge layer cannot stall a frame). */
export function bufferSize(w: number, h: number, cell: number, maxPixels = 1_400_000): { bw: number; bh: number } {
  let c = Math.max(0.5, cell);
  while ((w / c) * (h / c) > maxPixels) c *= 1.15;
  return { bw: Math.max(1, Math.ceil(w / c)), bh: Math.max(1, Math.ceil(h / c)) };
}

export function newPixels(w: number, h: number): Pixels {
  return { w, h, data: new Uint8ClampedArray(w * h * 4) };
}

function fnv(data: Uint8ClampedArray): string {
  let h = 2166136261;
  for (let i = 0; i < data.length; i += 7) h = Math.imul(h ^ data[i], 16777619);
  return (h >>> 0).toString(16);
}

type Surface = HTMLCanvasElement | OffscreenCanvas;
function surface(w: number, h: number): Surface | null {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

const surfaces = new Map<string, Surface>();

/**
 * Turns pixels into something drawImage takes (or, without a canvas, a stand-in that names their content).
 * `reuse`: a key whose surface is overwritten every call (animated textures: no new canvas per frame).
 */
export function toImage(px: Pixels, reuse?: string): Surface | { __id: string } {
  const key = reuse ? `${reuse}:${px.w}x${px.h}` : '';
  const s = (key && surfaces.get(key)) || surface(px.w, px.h);
  if (s && key) {
    surfaces.set(key, s);
    if (surfaces.size > 16) surfaces.delete(surfaces.keys().next().value!);
  }
  if (!s) return { __id: `pixels:${px.w}x${px.h}:${fnv(px.data)}` };
  // CPU raster like every render canvas: a GPU-backed buffer here changed how the export canvas rasterized large
  // glyphs, by ±1 between runs (tests/unit/cpu-canvas.test.ts)
  const c = s.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  c.putImageData(new ImageData(px.data as unknown as Uint8ClampedArray<ArrayBuffer>, px.w, px.h), 0, 0);
  return s;
}

/** Draws an image (from toImage) over the w×h area; `smooth` = bilinear scaling (soft textures), else crisp cells. */
export function paint(ctx: Ctx, img: ReturnType<typeof toImage>, w: number, h: number, smooth: boolean) {
  const c = ctx as CanvasRenderingContext2D;
  c.imageSmoothingEnabled = smooth;
  c.drawImage(img as CanvasImageSource, 0, 0, w, h);
}

/** Small LRU for static textures (same size/params/seed → computed once). */
export function memo<T>(size = 8) {
  const m = new Map<string, T>();
  return (key: string, make: () => T): T => {
    const hit = m.get(key);
    if (hit !== undefined) {
      m.delete(key);
      m.set(key, hit);
      return hit;
    }
    const v = make();
    m.set(key, v);
    if (m.size > size) m.delete(m.keys().next().value!);
    return v;
  };
}

/** #rrggbb → [r, g, b] */
export function rgb(hex: string): [number, number, number] {
  let h = String(hex).replace('#', '');
  if (h.length <= 4) h = [...h].map((x) => x + x).join('');
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
}
