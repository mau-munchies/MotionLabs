/**
 * Light effects in linear light, on the CPU (deterministic, no GPU): `bloom`, `edgeGlow`, `sheen` and the linear `add`
 * blend. Pure functions over 8-bit RGBA (unpremultiplied, as getImageData gives it) → a float buffer of premultiplied
 * linear light → back. Light is ADDED in float, channel by channel with a soft shoulder (a little light adds as is, a
 * lot approaches 1 without a hard clip), and only then brought back to 8 bits: a bright orange glows instead of
 * clipping to flat white, and a white glyph under colored light stays white.
 * Every size is in buffer pixels (the compositor converts from layer units).
 */

/** premultiplied linear light, one plane per channel */
export interface LightBuf {
  w: number;
  h: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  a: Float32Array;
}

const TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
/** linear 0..1 → sRGB 0..255 through a 4096-step table (fast and the same on every run) */
const STEPS = 4096;
const TO_SRGB = new Uint8Array(STEPS + 1);
for (let i = 0; i <= STEPS; i++) {
  const c = i / STEPS;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  TO_SRGB[i] = Math.round(Math.min(1, Math.max(0, s)) * 255);
}
export const linear = (v8: number) => TO_LINEAR[v8];
const srgb8 = (lin: number) => TO_SRGB[Math.round(Math.min(1, Math.max(0, lin)) * STEPS)];

/** a #rgb/#rrggbb (or "rgb(a)(r, g, b…)", what a canvas fillStyle reads back) color as linear [r, g, b] */
export function linearColor(hex: string): [number, number, number] {
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(hex.trim());
  if (m) return [1, 2, 3].map((i) => TO_LINEAR[Math.max(0, Math.min(255, Math.round(Number(m[i]))))]) as [number, number, number];
  let h = hex.trim().replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.split('').slice(0, 3).map((c) => c + c).join('');
  const v = (i: number) => TO_LINEAR[parseInt(h.slice(i, i + 2), 16) || 0];
  return [v(0), v(2), v(4)];
}

export function toLight(d: Uint8ClampedArray, w: number, h: number): LightBuf {
  const n = w * h;
  const buf: LightBuf = { w, h, r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n), a: new Float32Array(n) };
  for (let i = 0, k = 0; i < n; i++, k += 4) {
    const a = d[k + 3] / 255;
    if (!a) continue;
    buf.a[i] = a;
    buf.r[i] = TO_LINEAR[d[k]] * a;
    buf.g[i] = TO_LINEAR[d[k + 1]] * a;
    buf.b[i] = TO_LINEAR[d[k + 2]] * a;
  }
  return buf;
}

/** back to 8-bit RGBA (unpremultiplied); light over 1 keeps its hue (scaled by the brightest channel) */
export function fromLight(buf: LightBuf, out: Uint8ClampedArray) {
  const n = buf.w * buf.h;
  for (let i = 0, k = 0; i < n; i++, k += 4) {
    const a = Math.min(1, buf.a[i]);
    if (a <= 0) {
      out[k] = out[k + 1] = out[k + 2] = out[k + 3] = 0;
      continue;
    }
    let r = buf.r[i] / a;
    let g = buf.g[i] / a;
    let b = buf.b[i] / a;
    const m = Math.max(r, g, b);
    if (m > 1) {
      r /= m;
      g /= m;
      b /= m;
    }
    out[k] = srgb8(r);
    out[k + 1] = srgb8(g);
    out[k + 2] = srgb8(b);
    out[k + 3] = Math.round(a * 255);
  }
}

// ---------- blur ----------
/** one box pass of radius r along rows (dir 0) or columns (dir 1); outside the buffer is transparent (0) */
function boxPass(src: Float32Array, dst: Float32Array, w: number, h: number, r: number, dir: 0 | 1) {
  const len = dir === 0 ? w : h;
  const lines = dir === 0 ? h : w;
  const step = dir === 0 ? 1 : w;
  const inv = 1 / (2 * r + 1);
  for (let line = 0; line < lines; line++) {
    const o = dir === 0 ? line * w : line;
    let sum = 0;
    for (let i = 0; i <= Math.min(r, len - 1); i++) sum += src[o + i * step];
    for (let i = 0; i < len; i++) {
      dst[o + i * step] = sum * inv;
      const add = i + r + 1;
      const sub = i - r;
      if (add < len) sum += src[o + add * step];
      if (sub >= 0) sum -= src[o + sub * step];
    }
  }
}

/** ≈ gaussian blur of standard deviation `sigma` px: three box passes each way */
export function blurPlane(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  if (sigma < 0.3) return src.slice();
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  const a = src.slice();
  const b = new Float32Array(src.length);
  for (let k = 0; k < 3; k++) {
    boxPass(a, b, w, h, r, 0);
    boxPass(b, a, w, h, r, 1);
  }
  return a;
}

/** f×f average (premultiplied planes): a smaller copy for the wide blur levels */
function downsample(src: Float32Array, w: number, h: number, f: number): { p: Float32Array; w: number; h: number } {
  const dw = Math.ceil(w / f);
  const dh = Math.ceil(h / f);
  const p = new Float32Array(dw * dh);
  const inv = 1 / (f * f);
  for (let y = 0; y < h; y++) {
    const row = Math.floor(y / f) * dw;
    for (let x = 0; x < w; x++) p[row + Math.floor(x / f)] += src[y * w + x] * inv;
  }
  return { p, w: dw, h: dh };
}

/** bilinear read of a downsampled plane at full-resolution pixel (x, y), accumulated into `acc` × k */
function upsampleAdd(acc: Float32Array, w: number, h: number, small: { p: Float32Array; w: number; h: number }, f: number, k: number) {
  const { p, w: sw, h: sh } = small;
  for (let y = 0; y < h; y++) {
    const sy = (y + 0.5) / f - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)));
    const y1 = Math.min(sh - 1, y0 + 1);
    const ty = Math.max(0, Math.min(1, sy - y0));
    for (let x = 0; x < w; x++) {
      const sx = (x + 0.5) / f - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const tx = Math.max(0, Math.min(1, sx - x0));
      const top = p[y0 * sw + x0] * (1 - tx) + p[y0 * sw + x1] * tx;
      const bot = p[y1 * sw + x0] * (1 - tx) + p[y1 * sw + x1] * tx;
      acc[y * w + x] += (top * (1 - ty) + bot * ty) * k;
    }
  }
}

/** a plane blurred with `sigma`, computed at a reduced size when wide (same look, a fraction of the work) */
function wideBlurAdd(acc: Float32Array, src: Float32Array, w: number, h: number, sigma: number, k: number) {
  let f = 1;
  while (f < 16 && sigma / (f * 2) >= 2.5) f *= 2;
  if (f === 1) {
    const b = blurPlane(src, w, h, sigma);
    for (let i = 0; i < acc.length; i++) acc[i] += b[i] * k;
    return;
  }
  const small = downsample(src, w, h, f);
  small.p = blurPlane(small.p, small.w, small.h, sigma / f);
  upsampleAdd(acc, w, h, small, f, k);
}

/**
 * adds premultiplied light (r, g, b) to pixel i, channel by channel with a soft shoulder: a little light adds as is,
 * a lot approaches the channel's ceiling without a hard clip (no flat white blow-out; a saturated channel — white —
 * takes no more). Alpha grows by the light's brightest channel (a halo over transparency).
 */
function addAt(buf: LightBuf, i: number, r: number, g: number, b: number, growAlpha: boolean) {
  // the ceiling: full light (1) where the light may spread over transparency, the layer's own alpha where it is cut by it
  const top = growAlpha ? 1 : buf.a[i];
  buf.r[i] += soft(top - buf.r[i], r);
  buf.g[i] += soft(top - buf.g[i], g);
  buf.b[i] += soft(top - buf.b[i], b);
  // the coverage grows to hold the light (a halo over transparency)
  if (growAlpha) buf.a[i] = Math.min(1, Math.max(buf.a[i], buf.r[i], buf.g[i], buf.b[i]));
}
/** the part of `add` that fits in `room`: ≈ add when small, → room when large (1 − e^(−add/room)) */
function soft(room: number, add: number): number {
  if (add <= 0 || room <= 1e-6) return 0;
  return room * (1 - Math.exp(-add / room));
}

/** adds premultiplied light planes to buf (see addAt) */
function addLight(buf: LightBuf, rl: Float32Array, gl: Float32Array, bl: Float32Array) {
  for (let i = 0; i < buf.a.length; i++) {
    const r = rl[i];
    const g = gl[i];
    const b = bl[i];
    if (r <= 0 && g <= 0 && b <= 0) continue;
    addAt(buf, i, r, g, b, true);
  }
}

// ---------- bloom ----------
export interface BloomOptions {
  /** brightness (linear luminance, 0..1) where light starts to bloom */
  threshold: number;
  intensity: number;
  /** spread of the widest level, px (σ = radius/2, like blur) */
  radius: number;
  /** blur levels, each half the spread of the next (2–5) */
  scales: number;
  /** tints the bloom (linear rgb), keeping its brightness */
  color?: [number, number, number] | null;
}

/** what is brighter than the threshold (soft knee), as premultiplied light planes */
function brightPass(buf: LightBuf, threshold: number) {
  const n = buf.a.length;
  const r = new Float32Array(n);
  const g = new Float32Array(n);
  const b = new Float32Array(n);
  const knee = Math.max(0.02, threshold * 0.25);
  for (let i = 0; i < n; i++) {
    const a = buf.a[i];
    if (a <= 0) continue;
    const lum = (0.2126 * buf.r[i] + 0.7152 * buf.g[i] + 0.0722 * buf.b[i]) / a;
    // soft knee: 0 below threshold − knee, quadratic through the knee, linear above
    const x = lum - threshold + knee;
    const soft = x <= 0 ? 0 : x < 2 * knee ? (x * x) / (4 * knee) : lum - threshold;
    if (soft <= 0) continue;
    const w = soft / Math.max(lum, 1e-6);
    r[i] = buf.r[i] * w;
    g[i] = buf.g[i] * w;
    b[i] = buf.b[i] * w;
  }
  return { r, g, b };
}

export function bloom(buf: LightBuf, o: BloomOptions) {
  if (o.intensity <= 0 || o.radius <= 0) return;
  const { w, h } = buf;
  const bright = brightPass(buf, Math.max(0, Math.min(1, o.threshold)));
  if (o.color) {
    // the tint keeps the light's luminance
    const [cr, cg, cb] = o.color;
    const cl = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb || 1;
    for (let i = 0; i < bright.r.length; i++) {
      const l = (0.2126 * bright.r[i] + 0.7152 * bright.g[i] + 0.0722 * bright.b[i]) / cl;
      bright.r[i] = cr * l;
      bright.g[i] = cg * l;
      bright.b[i] = cb * l;
    }
  }
  const scales = Math.max(1, Math.min(5, Math.round(o.scales)));
  const out = { r: new Float32Array(w * h), g: new Float32Array(w * h), b: new Float32Array(w * h) };
  const k = o.intensity / scales;
  for (let s = 0; s < scales; s++) {
    const sigma = o.radius / 2 / Math.pow(2, scales - 1 - s);
    wideBlurAdd(out.r, bright.r, w, h, sigma, k);
    wideBlurAdd(out.g, bright.g, w, h, sigma, k);
    wideBlurAdd(out.b, bright.b, w, h, sigma, k);
  }
  addLight(buf, out.r, out.g, out.b);
}

// ---------- edge glow ----------
export interface EdgeGlowOptions {
  /** how far the light reaches from the edge, px */
  width: number;
  color: [number, number, number];
  /** second color: the light goes from `color` to `color2` across the layer along `angle` */
  color2?: [number, number, number] | null;
  angle: number;
  intensity: number;
  /** light inside / outside the shape (0 = none, 1 = full) */
  inner: number;
  outer: number;
}

/** bounding box of what is drawn (alpha > ~0), or null */
function alphaBox(buf: LightBuf): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let y = 0; y < buf.h; y++)
    for (let x = 0; x < buf.w; x++)
      if (buf.a[y * buf.w + x] > 0.002) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return Number.isFinite(x0) ? { x0, y0, x1: x1 + 1, y1: y1 + 1 } : null;
}

/** position 0..1 of each pixel across a box along `angle` (0° = left → right, 90° = top → bottom) */
function across(box: { x0: number; y0: number; x1: number; y1: number }, angle: number) {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const ps = [[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]].map(([x, y]) => x * dx + y * dy);
  const lo = Math.min(...ps);
  const hi = Math.max(...ps);
  return { dx, dy, lo, hi };
}

export function edgeGlow(buf: LightBuf, o: EdgeGlowOptions) {
  if (o.intensity <= 0 || o.width <= 0) return;
  const { w, h } = buf;
  const box = alphaBox(buf);
  if (!box) return;
  const A = buf.a.map((v) => Math.min(1, v));
  const wide = blurPlane(A, w, h, o.width / 2);
  const rimB = blurPlane(A, w, h, Math.max(0.8, o.width * 0.1));
  const g2 = o.color2 ?? o.color;
  const dir = across(box, o.angle);
  const span = dir.hi - dir.lo || 1;
  const rl = new Float32Array(w * h);
  const gl = new Float32Array(w * h);
  const bl = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const a = A[i];
      const B = wide[i];
      if (B <= 0.0005 && a <= 0) continue;
      // a crisp rim on the edge, a soft halo outside, a soft wash inside
      const rim = Math.min(1, 4 * rimB[i] * (1 - rimB[i]));
      const out = Math.min(1, 2 * B * (1 - a));
      const inn = Math.min(1, 2 * (1 - B) * a);
      const k = o.intensity * (0.85 * rim + o.outer * out + o.inner * inn);
      if (k <= 0) continue;
      const t = Math.max(0, Math.min(1, (x * dir.dx + y * dir.dy - dir.lo) / span));
      rl[i] = (o.color[0] + (g2[0] - o.color[0]) * t) * k;
      gl[i] = (o.color[1] + (g2[1] - o.color[1]) * t) * k;
      bl[i] = (o.color[2] + (g2[2] - o.color[2]) * t) * k;
    }
  addLight(buf, rl, gl, bl);
}

// ---------- sheen ----------
export interface SheenOptions {
  /** direction the band travels, degrees (0 = to the right, 90 = down); the band is perpendicular to it */
  angle: number;
  /** band width, px */
  width: number;
  color: [number, number, number];
  intensity: number;
  /** 0 = band just before the layer, 1 = just past it */
  progress: number;
}

/** a band of light across the layer, cut by its alpha (adds light, never alpha) */
export function sheen(buf: LightBuf, o: SheenOptions) {
  if (o.intensity <= 0 || o.width <= 0 || o.progress <= 0 || o.progress >= 1) return;
  const box = alphaBox(buf);
  if (!box) return;
  const dir = across(box, o.angle);
  const half = o.width / 2;
  const c = dir.lo - half + o.progress * (dir.hi - dir.lo + o.width);
  const { w, h } = buf;
  for (let y = box.y0; y < box.y1; y++)
    for (let x = box.x0; x < box.x1; x++) {
      const i = y * w + x;
      const a = buf.a[i];
      if (a <= 0) continue;
      const d = (x + 0.5) * dir.dx + (y + 0.5) * dir.dy - c;
      if (d <= -half || d >= half) continue;
      const p = Math.cos((d / o.width) * Math.PI);
      const k = o.intensity * p * p * Math.min(1, a);
      addAt(buf, i, o.color[0] * k, o.color[1] * k, o.color[2] * k, false);
    }
  void h;
}

// ---------- blend ----------
/**
 * `add` blend in linear light: dst += src (premultiplied linear, each channel clipped at 1), in place on 8-bit RGBA —
 * red + green is yellow, white + anything stays white, and mid tones add like light (not like sRGB numbers).
 */
export function addLinear(dst: Uint8ClampedArray, src: Uint8ClampedArray) {
  for (let k = 0; k < dst.length; k += 4) {
    const sa = src[k + 3] / 255;
    if (!sa) continue;
    const da = dst[k + 3] / 255;
    const a = Math.min(1, sa + da);
    for (let c = 0; c < 3; c++) dst[k + c] = srgb8(Math.min(a, TO_LINEAR[dst[k + c]] * da + TO_LINEAR[src[k + c]] * sa) / a);
    dst[k + 3] = Math.round(a * 255);
  }
}
