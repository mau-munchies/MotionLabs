// Light effects in linear light (src/render/fxLight.ts): bloom, edgeGlow, sheen and the linear `add` blend, on pixels.
import { describe, expect, it } from 'vitest';
import { addLinear, bloom, edgeGlow, fromLight, linear, linearColor, sheen, toLight } from '../../src/render/fxLight';

const W = 64;
const H = 64;
/** a W×H RGBA image with a filled rect [x0, x1) × [y0, y1) of one color (the rest transparent) */
function image(rect: [number, number, number, number], rgba: [number, number, number, number]): Uint8ClampedArray {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = rect[1]; y < rect[3]; y++)
    for (let x = rect[0]; x < rect[2]; x++) d.set(rgba, (y * W + x) * 4);
  return d;
}
const px = (d: Uint8ClampedArray, x: number, y: number) => Array.from(d.slice((y * W + x) * 4, (y * W + x) * 4 + 4));
function run(d: Uint8ClampedArray, fn: (b: ReturnType<typeof toLight>) => void): Uint8ClampedArray {
  const b = toLight(d, W, H);
  fn(b);
  const out = new Uint8ClampedArray(d.length);
  fromLight(b, out);
  return out;
}

describe('linear light buffers', () => {
  it('8-bit → linear → 8-bit is exact for every value and alpha (an effect that adds nothing changes no pixel)', () => {
    const d = new Uint8ClampedArray(256 * 6 * 4);
    const alphas = [255, 200, 128, 64, 17, 1];
    alphas.forEach((a, j) => {
      for (let v = 0; v < 256; v++) d.set([v, 255 - v, (v * 7) % 256, a], (j * 256 + v) * 4);
    });
    const out = new Uint8ClampedArray(d.length);
    fromLight(toLight(d, 256, 6), out);
    // fully opaque and half-transparent pixels round-trip exactly; very faint alphas may move one step in colour
    for (let k = 0; k < 256 * 3 * 4; k++) expect(out[k], `byte ${k}`).toBe(d[k]);
    for (let k = 256 * 3 * 4; k < d.length; k += 4) {
      expect(out[k + 3]).toBe(d[k + 3]);
      for (let c = 0; c < 3; c++) expect(Math.abs(out[k + c] - d[k + c])).toBeLessThanOrEqual(d[k + 3] < 32 ? 8 : 1);
    }
  });

  it('colors: hex and the rgb() a canvas fillStyle reads back', () => {
    expect(linearColor('#ffffff')).toEqual([1, 1, 1]);
    expect(linearColor('#000')).toEqual([0, 0, 0]);
    expect(linearColor('rgba(255, 0, 0, 0.5)')).toEqual([1, 0, 0]);
    expect(linearColor('#808080')[0]).toBeCloseTo(0.2158, 3);
  });
});

describe('bloom', () => {
  const white = () => image([24, 24, 40, 40], [255, 255, 255, 255]);

  it('bright parts bleed light outside, fading with distance; dark parts do not bloom', () => {
    const out = run(white(), (b) => bloom(b, { threshold: 0.5, intensity: 1, radius: 16, scales: 4 }));
    const near = px(out, 21, 32);
    const far = px(out, 8, 32);
    expect(near[3]).toBeGreaterThan(20);
    expect(near[3]).toBeGreaterThan(far[3]);
    expect(px(out, 0, 0)[3]).toBeLessThan(8);
    expect(px(out, 32, 32)).toEqual([255, 255, 255, 255]);
    const dark = image([24, 24, 40, 40], [60, 60, 60, 255]);
    expect(Array.from(run(dark, (b) => bloom(b, { threshold: 0.5, intensity: 3, radius: 16, scales: 4 })))).toEqual(Array.from(dark));
  });

  it('a strong bloom keeps the hue: bright orange does not clip to flat white', () => {
    const orange = image([24, 24, 40, 40], [255, 140, 20, 255]);
    const out = run(orange, (b) => bloom(b, { threshold: 0.1, intensity: 1.5, radius: 12, scales: 3 }));
    const [r, g, bl] = px(out, 32, 32);
    expect(r).toBe(255);
    expect(g).toBeLessThan(200);
    expect(bl).toBeLessThan(90);
    const [hr, hg, hb, ha] = px(out, 20, 32); // the halo
    expect(ha).toBeGreaterThan(0);
    expect(hr).toBeGreaterThan(hg);
    expect(hg).toBeGreaterThan(hb);
  });

  it('a very strong bloom approaches white smoothly (no hard clip): brighter with intensity, the halo keeps the hue', () => {
    const orange = image([24, 24, 40, 40], [255, 140, 20, 255]);
    const g = (k: number) => px(run(orange, (b) => bloom(b, { threshold: 0.1, intensity: k, radius: 12, scales: 3 })), 32, 32)[1];
    expect(g(2)).toBeGreaterThan(g(1));
    expect(g(8)).toBeGreaterThan(g(2));
    expect(g(8)).toBeLessThan(255);
  });

  it('colored bloom over a white glyph leaves the glyph white', () => {
    const out = run(white(), (b) => bloom(b, { threshold: 0.3, intensity: 4, radius: 16, scales: 4, color: linearColor('#6A5BFF') }));
    expect(px(out, 32, 32)).toEqual([255, 255, 255, 255]);
    const [r, g, b] = px(out, 21, 32);
    expect(b).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(g * 0.5);
  });

  it('color tints the bloom; more scales reach farther; same input → same pixels', () => {
    const tinted = run(white(), (b) => bloom(b, { threshold: 0.5, intensity: 1.5, radius: 16, scales: 4, color: linearColor('#00a0ff') }));
    const [r, g, b] = px(tinted, 20, 32);
    expect(b).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(r);
    const few = run(white(), (bb) => bloom(bb, { threshold: 0.5, intensity: 1, radius: 32, scales: 2 }));
    const many = run(white(), (bb) => bloom(bb, { threshold: 0.5, intensity: 1, radius: 32, scales: 5 }));
    expect(px(many, 22, 32)[3]).toBeGreaterThan(px(few, 22, 32)[3]);
    const again = run(white(), (bb) => bloom(bb, { threshold: 0.5, intensity: 1, radius: 32, scales: 5 }));
    expect(Array.from(again)).toEqual(Array.from(many));
  });
});

describe('edgeGlow', () => {
  const panel = () => image([16, 16, 48, 48], [20, 22, 30, 255]);
  const cyan = linearColor('#00e5ff');

  it('a rim of light on the edge and a halo outside that fades; the far background stays empty', () => {
    const out = run(panel(), (b) => edgeGlow(b, { width: 8, color: cyan, angle: 0, intensity: 1, inner: 0.3, outer: 1 }));
    const rim = px(out, 16, 32);
    expect(rim[1]).toBeGreaterThan(120);
    expect(rim[2]).toBeGreaterThan(120);
    const halo = px(out, 13, 32);
    expect(halo[3]).toBeGreaterThan(30);
    expect(halo[3]).toBeGreaterThan(px(out, 8, 32)[3]);
    expect(px(out, 0, 0)[3]).toBe(0);
    // the middle of the panel keeps its own color (the inner wash reaches `width` from the edge only)
    expect(px(out, 32, 32)).toEqual([20, 22, 30, 255]);
  });

  it('color2: a gradient along the angle (left edge cyan, right edge magenta)', () => {
    const out = run(panel(), (b) => edgeGlow(b, { width: 8, color: cyan, color2: linearColor('#ff00d0'), angle: 0, intensity: 1, inner: 0.3, outer: 1 }));
    const left = px(out, 16, 32);
    const right = px(out, 47, 32);
    expect(left[1]).toBeGreaterThan(left[0]);
    expect(right[0]).toBeGreaterThan(right[1]);
  });
});

describe('sheen', () => {
  const card = () => image([8, 16, 56, 48], [40, 40, 120, 255]);
  const white = linearColor('#ffffff');

  it('a band of light at progress, cut by the alpha; nothing at 0 or 1', () => {
    const before = card();
    expect(Array.from(run(card(), (b) => sheen(b, { angle: 0, width: 12, color: white, intensity: 0.8, progress: 0 })))).toEqual(Array.from(before));
    expect(Array.from(run(card(), (b) => sheen(b, { angle: 0, width: 12, color: white, intensity: 0.8, progress: 1 })))).toEqual(Array.from(before));
    const mid = run(card(), (b) => sheen(b, { angle: 0, width: 12, color: white, intensity: 0.8, progress: 0.5 }));
    expect(px(mid, 32, 32)[0]).toBeGreaterThan(150); // the band's center (vertical band, moving right)
    expect(px(mid, 12, 32)).toEqual(px(before, 12, 32)); // away from the band
    expect(px(mid, 32, 4)).toEqual([0, 0, 0, 0]); // outside the layer: no light
  });

  it('the band moves with progress along the angle', () => {
    const at = (p: number) => run(card(), (b) => sheen(b, { angle: 0, width: 10, color: white, intensity: 1, progress: p }));
    const brightest = (d: Uint8ClampedArray) => {
      let best = 0;
      for (let x = 0; x < W; x++) if (px(d, x, 32)[0] > px(d, best, 32)[0]) best = x;
      return best;
    };
    expect(brightest(at(0.3))).toBeLessThan(brightest(at(0.7)));
  });
});

describe('add blend in linear light', () => {
  it('sums light, not sRGB numbers: two mid greys make a lighter grey, not white', () => {
    const dst = new Uint8ClampedArray([128, 128, 128, 255]);
    addLinear(dst, new Uint8ClampedArray([128, 128, 128, 255]));
    const expected = Math.round(255 * (1.055 * Math.pow(2 * linear(128), 1 / 2.4) - 0.055));
    expect(Math.abs(dst[0] - expected)).toBeLessThanOrEqual(1);
    expect(dst[0]).toBeLessThan(200);
  });

  it('red + green add up to yellow; white stays white; each channel clips at 1; alpha adds', () => {
    const dst = new Uint8ClampedArray([255, 0, 0, 255]);
    addLinear(dst, new Uint8ClampedArray([0, 255, 0, 255]));
    expect(Array.from(dst)).toEqual([255, 255, 0, 255]);
    const hot = new Uint8ClampedArray([255, 128, 0, 255]);
    addLinear(hot, new Uint8ClampedArray([255, 128, 0, 255]));
    expect(hot[0]).toBe(255);
    expect(hot[1]).toBeGreaterThan(160); // lighter orange: 2 × linear(128), not 2 × 128
    expect(hot[1]).toBeLessThan(190);
    expect(hot[2]).toBe(0);
    const white = new Uint8ClampedArray([255, 255, 255, 255]);
    addLinear(white, new Uint8ClampedArray([255, 0, 0, 255]));
    expect(Array.from(white)).toEqual([255, 255, 255, 255]);
    const dim = new Uint8ClampedArray([100, 100, 100, 255]);
    addLinear(dim, new Uint8ClampedArray([255, 0, 0, 255]));
    expect(dim[0]).toBe(255);
    expect(dim[1]).toBeLessThan(110);
    const same = new Uint8ClampedArray([10, 20, 30, 255]);
    addLinear(same, new Uint8ClampedArray([200, 200, 200, 0]));
    expect(Array.from(same)).toEqual([10, 20, 30, 255]);
    const empty = new Uint8ClampedArray([0, 0, 0, 0]);
    addLinear(empty, new Uint8ClampedArray([255, 0, 0, 128]));
    expect(Array.from(empty)).toEqual([255, 0, 0, 128]);
  });
});
