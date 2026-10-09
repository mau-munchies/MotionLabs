// Offscreen compositing for layers that need it: effects, masks, track mattes, echo and motion blur.
// Layers without any of these never come here, so their pixels are exactly what direct drawing produces.
import { evaluatedLayer, hexToRgb } from '../model/interpolate';
import { rand } from '../model/ml';
import { applyGrade, type Lut3D } from '../model/lut';
import type { Effect, Layer, Mask, Project, Scene } from '../model/schema';
import { toPath2DCommands } from '../vector';
import { layerCorners, layerPose, type Ctx } from './geometry';
import { pathAt } from './vector';
import { addLinear, bloom, edgeGlow, fromLight, linearColor, sheen, toLight, type LightBuf } from './fxLight';
import { shutterTime } from './motionBlur';
import type { EvalContext } from '../model/interpolate';

export interface RenderEnv {
  project: Project;
  depth: number;
  /** parsed `.cube` LUT of an asset (null while loading / missing) — the `lut` effect */
  lut?: (assetId: string) => Lut3D | null;
}

/** draws one layer (no blend) at local time t into ctx, which already has the base transform */
export type DrawFn = (ctx: Ctx, layer: Layer, localT: number) => void;

// ---------- buffer pool ----------
const pool: HTMLCanvasElement[] = [];
function acquire(w: number, h: number, base: DOMMatrix): Ctx {
  const c = pool.pop() ?? document.createElement('canvas');
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  // CPU raster, like the export canvas: GPU canvases antialias differently and Chrome may switch them to CPU
  // mid-run (after a readback), which made frames differ between pages and runs
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  // full clear: direct draws (a feathered mask, a matte source) may have painted outside the last dirty rect
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(base);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}
function release(...ctxs: Ctx[]) {
  for (const c of ctxs) pool.push(c.canvas);
}

/**
 * Dirty rect of the layer being composited, in device pixels: everything it can paint (all sample times, effect
 * spread) lies inside, and the buffers are transparent outside — so limiting clears and copies to it changes no
 * pixel and saves most of the work (full-frame copies were ~45% of render time). null = the whole buffer.
 */
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
let region: Rect | null = null;
function area(c: Ctx): Rect {
  return region ?? { x: 0, y: 0, w: c.canvas.width, h: c.canvas.height };
}
/** clear (or fill) only the dirty rect, in pixel space */
function clearArea(c: Ctx) {
  const r = area(c);
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(r.x, r.y, r.w, r.h);
  c.restore();
}

/** copy `src` into `dst` in pixel space, optionally through a filter/composite (only the dirty rect) */
function blit(dst: Ctx, src: Ctx, opts: { filter?: string; op?: GlobalCompositeOperation; alpha?: number } = {}) {
  const r = area(dst);
  if (r.w <= 0 || r.h <= 0) return;
  dst.save();
  dst.setTransform(1, 0, 0, 1, 0, 0);
  if (opts.filter) dst.filter = opts.filter;
  if (opts.op) dst.globalCompositeOperation = opts.op;
  if (opts.alpha !== undefined) dst.globalAlpha = opts.alpha;
  dst.drawImage(src.canvas, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
  dst.restore();
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b, a] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a * alpha})`;
}

/** pixel scale of the base transform (to convert px-in-project to px-in-buffer for filters) */
function pixelScale(base: DOMMatrix): number {
  return Math.hypot(base.a, base.b) || 1;
}

// ---------- masks ----------
function maskPath(m: Mask, t: number): Path2D {
  const p = new Path2D();
  if (m.shape === 'path' && (m.path || m.keys?.length)) {
    for (const c of toPath2DCommands(pathAt(m.path ? [m.path] : [], m.keys, m.morph, t))) {
      if (c[0] === 'M') p.moveTo(c[1], c[2]);
      else if (c[0] === 'L') p.lineTo(c[1], c[2]);
      else if (c[0] === 'C') p.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
      else p.closePath();
    }
  } else if (m.shape === 'ellipse') {
    p.ellipse(m.x, m.y, Math.max(0, m.width / 2), Math.max(0, m.height / 2), 0, 0, Math.PI * 2);
  } else {
    p.roundRect(m.x - m.width / 2, m.y - m.height / 2, Math.max(0, m.width), Math.max(0, m.height), Math.min(m.roundness, m.width / 2, m.height / 2));
  }
  return p;
}

/** Builds the combined mask alpha for a layer (pixel space) and applies it to `content`. */
function applyMasks(content: Ctx, masks: Mask[], layerMatrix: number[], base: DOMMatrix, t: number) {
  const active = masks.filter((m) => !m.hidden);
  if (!active.length) return;
  const W = content.canvas.width;
  const H = content.canvas.height;
  const acc = acquire(W, H, base);
  const one = acquire(W, H, base);
  const s = pixelScale(base);
  // a first subtract/intersect starts from "everything visible", like After Effects
  if (active[0].mode !== 'add') {
    acc.save();
    acc.setTransform(1, 0, 0, 1, 0, 0);
    acc.fillStyle = '#fff';
    { const r = area(acc); acc.fillRect(r.x, r.y, r.w, r.h); }
    acc.restore();
  }
  for (const m of active) {
    one.save();
    one.setTransform(1, 0, 0, 1, 0, 0);
    { const r = area(one); one.clearRect(r.x, r.y, r.w, r.h); }
    one.restore();
    one.save();
    one.transform(layerMatrix[0], layerMatrix[1], layerMatrix[2], layerMatrix[3], layerMatrix[4], layerMatrix[5]);
    // feather is in layer units too
    if (m.feather > 0) one.filter = `blur(${(m.feather * s * Math.sqrt(Math.abs(layerMatrix[0] * layerMatrix[3] - layerMatrix[1] * layerMatrix[2]))) / 2}px)`;
    one.globalAlpha = m.opacity;
    one.fillStyle = '#fff';
    if (m.inverted) {
      // everything except the shape
      one.save();
      one.setTransform(1, 0, 0, 1, 0, 0);
      { const r = area(one); one.fillRect(r.x, r.y, r.w, r.h); }
      one.restore();
      one.globalCompositeOperation = 'destination-out';
      one.globalAlpha = 1;
    }
    one.fill(maskPath(m, t));
    one.restore();
    blit(acc, one, { op: m.mode === 'add' ? 'source-over' : m.mode === 'subtract' ? 'destination-out' : 'destination-in' });
  }
  blit(content, acc, { op: 'destination-in' });
  release(acc, one);
}

// ---------- track matte ----------
function applyMatte(content: Ctx, matteSrc: Ctx, mode: 'alpha' | 'alphaInverted' | 'luma' | 'lumaInverted') {
  const W = content.canvas.width;
  const H = content.canvas.height;
  if (mode === 'luma' || mode === 'lumaInverted') {
    // luminance → alpha (premultiplied by the source alpha)
    const rr = area(matteSrc);
    const img = matteSrc.getImageData(rr.x, rr.y, Math.max(1, rr.w), Math.max(1, rr.h));
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      d[i + 3] = Math.round(lum * d[i + 3]);
      d[i] = d[i + 1] = d[i + 2] = 255;
    }
    matteSrc.putImageData(img, rr.x, rr.y);
  }
  const inverted = mode === 'alphaInverted' || mode === 'lumaInverted';
  blit(content, matteSrc, { op: inverted ? 'destination-out' : 'destination-in' });
}

// ---------- effects ----------
/** 0..1 strength of a glitch at time t (inside a hit: sharp attack, decay) and the hit index (for its pattern). */
export function glitchHit(fx: Extract<Effect, { type: 'glitch' }>, t: number): { k: number; hit: number } {
  const times = fx.times.length ? fx.times : fx.every > 0 && t >= fx.start ? [fx.start + Math.floor((t - fx.start) / fx.every) * fx.every] : [];
  for (let i = times.length - 1; i >= 0; i--) {
    const dt = t - times[i];
    if (dt >= 0 && dt < fx.duration) return { k: 1 - dt / fx.duration, hit: fx.times.length ? i : Math.round((times[i] - fx.start) / Math.max(fx.every, 1e-6)) };
  }
  // constant chromatic aberration when no hits are configured
  return fx.times.length || fx.every > 0 ? { k: 0, hit: -1 } : { k: 0.35, hit: 0 };
}

/** RGB split + displaced slices on the layer's pixels (inside the dirty rect), deterministic per hit and frame. */
function applyGlitch(content: Ctx, fx: Extract<Effect, { type: 'glitch' }>, t: number, s: number) {
  const { k, hit } = glitchHit(fx, t);
  if (k <= 0) return;
  const r = area(content);
  if (r.w <= 0 || r.h <= 0) return;
  const src = content.getImageData(r.x, r.y, r.w, r.h);
  const out = content.createImageData(r.w, r.h);
  const W = r.w;
  const H = r.h;
  const split = Math.round(fx.rgbSplit * s * k);
  // bands: per hit and per frame (a new pattern every frame while the hit lasts)
  const frame = Math.floor(t * 60);
  const shift = new Int32Array(H);
  const n = fx.times.length || fx.every > 0 ? fx.slices : 0;
  for (let b = 0; b < n; b++) {
    const y0 = Math.floor(rand(fx.seed + hit * 131, frame * 97 + b * 3) * H);
    const hgt = Math.max(2, Math.floor((0.01 + rand(fx.seed + hit * 131, frame * 97 + b * 3 + 1) * 0.06) * H));
    const dx = Math.round((rand(fx.seed + hit * 131, frame * 97 + b * 3 + 2) * 2 - 1) * fx.amount * W * k);
    for (let y = y0; y < Math.min(H, y0 + hgt); y++) shift[y] = dx;
  }
  const d = src.data;
  const o = out.data;
  const at = (x: number, y: number) => (x < 0 || x >= W ? -1 : (y * W + x) * 4);
  for (let y = 0; y < H; y++) {
    const sh = shift[y];
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const ir = at(x - sh + split, y);
      const ig = at(x - sh, y);
      const ib = at(x - sh - split, y);
      const ar = ir < 0 ? 0 : d[ir + 3];
      const ag = ig < 0 ? 0 : d[ig + 3];
      const ab = ib < 0 ? 0 : d[ib + 3];
      o[i] = ir < 0 ? 0 : d[ir];
      o[i + 1] = ig < 0 ? 0 : d[ig + 1];
      o[i + 2] = ib < 0 ? 0 : d[ib + 2];
      o[i + 3] = Math.max(ar, ag, ab);
    }
  }
  content.putImageData(out, r.x, r.y);
}

/** a CSS color as linear rgb, through the canvas parser (any CSS color the schema accepts) */
function cssLinear(c: Ctx, color: string): [number, number, number] {
  c.save();
  c.fillStyle = '#000000';
  c.fillStyle = color;
  const v = String(c.fillStyle);
  c.restore();
  return linearColor(v);
}

/** runs a linear-light effect on the layer's pixels inside the dirty rect */
function inLight(content: Ctx, run: (buf: LightBuf) => void) {
  const r = area(content);
  if (r.w <= 0 || r.h <= 0) return;
  const img = content.getImageData(r.x, r.y, r.w, r.h);
  const buf = toLight(img.data, r.w, r.h);
  run(buf);
  fromLight(buf, img.data);
  content.putImageData(img, r.x, r.y);
}

function applyEffect(content: Ctx, fx: Effect, base: DOMMatrix, layerScale = 1, t = 0, env?: RenderEnv) {
  if (fx.hidden) return;
  const W = content.canvas.width;
  const H = content.canvas.height;
  // effect sizes are in the layer's own units: they grow with its scale, parents and the camera (like AE)
  const s = pixelScale(base) * layerScale;
  switch (fx.type) {
    case 'blur': {
      if (fx.radius <= 0) return;
      const tmp = acquire(W, H, base);
      blit(tmp, content, { filter: `blur(${(fx.radius * s) / 2}px)` });
      content.save();
      content.setTransform(1, 0, 0, 1, 0, 0);
      { const r = area(content); content.clearRect(r.x, r.y, r.w, r.h); }
      content.restore();
      blit(content, tmp);
      release(tmp);
      return;
    }
    case 'dropShadow': {
      const rad = (fx.angle * Math.PI) / 180;
      // After Effects convention: 0° = up, clockwise (135° = down-right)
      const dx = Math.sin(rad) * fx.distance * s;
      const dy = -Math.cos(rad) * fx.distance * s;
      const tmp = acquire(W, H, base);
      blit(tmp, content, { filter: `drop-shadow(${dx}px ${dy}px ${(fx.softness * s) / 2}px ${rgba(fx.color, fx.opacity)})` });
      content.save();
      content.setTransform(1, 0, 0, 1, 0, 0);
      { const r = area(content); content.clearRect(r.x, r.y, r.w, r.h); }
      content.restore();
      blit(content, tmp);
      release(tmp);
      return;
    }
    case 'glow': {
      if (fx.radius <= 0 || fx.intensity <= 0) return;
      const glow = acquire(W, H, base);
      blit(glow, content, { filter: `blur(${(fx.radius * s) / 2}px)` });
      if (fx.color) {
        glow.save();
        glow.setTransform(1, 0, 0, 1, 0, 0);
        glow.globalCompositeOperation = 'source-in';
        glow.fillStyle = fx.color;
        { const r = area(glow); glow.fillRect(r.x, r.y, r.w, r.h); }
        glow.restore();
      }
      let left = fx.intensity;
      while (left > 0) {
        blit(content, glow, { op: 'lighter', alpha: Math.min(1, left) });
        left -= 1;
      }
      release(glow);
      return;
    }
    case 'colorAdjust': {
      const tmp = acquire(W, H, base);
      blit(tmp, content, { filter: `brightness(${fx.brightness}) contrast(${fx.contrast}) saturate(${fx.saturation}) hue-rotate(${fx.hue}deg)` });
      content.save();
      content.setTransform(1, 0, 0, 1, 0, 0);
      { const r = area(content); content.clearRect(r.x, r.y, r.w, r.h); }
      content.restore();
      blit(content, tmp);
      release(tmp);
      return;
    }
    case 'tint': {
      if (fx.amount <= 0) return;
      content.save();
      content.setTransform(1, 0, 0, 1, 0, 0);
      content.globalCompositeOperation = 'source-atop';
      content.globalAlpha = fx.amount;
      content.fillStyle = fx.color;
      { const r = area(content); content.fillRect(r.x, r.y, r.w, r.h); }
      content.restore();
      return;
    }
    case 'echo':
      return; // handled while drawing (needs earlier times)
    case 'glitch':
      applyGlitch(content, fx, t, s);
      return;
    case 'bloom':
      if (fx.intensity <= 0 || fx.radius <= 0) return;
      inLight(content, (buf) => bloom(buf, { threshold: fx.threshold, intensity: fx.intensity, radius: fx.radius * s, scales: fx.scales,
        color: fx.color ? cssLinear(content, fx.color) : null }));
      return;
    case 'edgeGlow':
      if (fx.intensity <= 0 || fx.width <= 0) return;
      inLight(content, (buf) => edgeGlow(buf, { width: fx.width * s, color: cssLinear(content, fx.color), color2: fx.color2 ? cssLinear(content, fx.color2) : null,
        angle: fx.angle, intensity: fx.intensity, inner: fx.inner, outer: fx.outer }));
      return;
    case 'sheen':
      if (fx.intensity <= 0 || fx.width <= 0 || fx.progress <= 0 || fx.progress >= 1) return;
      inLight(content, (buf) => sheen(buf, { angle: fx.angle, width: fx.width * s, color: cssLinear(content, fx.color), intensity: fx.intensity, progress: fx.progress }));
      return;
    case 'lut': {
      // the layer's own pixels through a .cube LUT (inside the dirty rect); missing/loading LUT = no change
      const lut = fx.assetId && env?.lut ? env.lut(fx.assetId) : null;
      if (!lut || fx.amount <= 0) return;
      const r = area(content);
      if (r.w <= 0 || r.h <= 0) return;
      const img = content.getImageData(r.x, r.y, r.w, r.h);
      applyGrade(img.data, { lut, lutAmount: fx.amount });
      content.putImageData(img, r.x, r.y);
      return;
    }
  }
}

/** Does this layer need offscreen compositing? */
export function needsCompositing(l: Layer): boolean {
  // the `add` blend sums in linear light: done here, over the pixels below (a canvas 'lighter' sums sRGB values)
  return !!((l.effects && l.effects.some((e) => !e.hidden)) || (l.masks && l.masks.some((m) => !m.hidden)) || l.matte || l.motionBlur || l.blendMode === 'add');
}

/**
 * Draws `layer` through an offscreen buffer: content (with echo and motion blur), masks, matte, effects,
 * then composites it onto ctx with the layer's blend mode.
 */
export function drawComposited(
  ctx: Ctx,
  layer: Layer,
  evaluated: Layer,
  localT: number,
  scene: Scene,
  env: RenderEnv,
  draw: DrawFn,
  blend: GlobalCompositeOperation | null,
) {
  const base = ctx.getTransform();
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const { fps, shutterAngle, motionBlurSamples } = env.project.settings;
  const outer = region;
  region = dirtyRect(layer, evaluated, localT, scene, base, W, H, fps, shutterAngle ?? 180, motionBlurSamples ?? 8);
  if (region && (region.w <= 0 || region.h <= 0)) {
    region = outer;
    return; // nothing of it is on screen
  }
  const content = acquire(W, H, base);

  const drawAt = (target: Ctx, t: number, alpha: number) => {
    target.save();
    target.globalAlpha = alpha;
    draw(target, layer, t);
    target.restore();
  };
  /** content at time t, motion-blurred if enabled */
  const drawContent = (target: Ctx, t: number, alpha: number) => {
    if (!layer.motionBlur) return drawAt(target, t, alpha);
    const n = Math.max(2, motionBlurSamples ?? 8);
    const span = ((shutterAngle ?? 180) / 360) / fps;
    // nothing moves during the shutter: every sample is the same picture, so one draw is the exact result
    if (stillDuringShutter(layer, t, span, scene)) return drawAt(target, t, alpha);
    const tmp = acquire(W, H, base);
    const acc = acquire(W, H, base);
    const r = area(acc);
    if (r.w > 0 && r.h > 0) {
      // average of the premultiplied samples in float, rounded ONCE: blending each sample at 1/n into an 8-bit
      // canvas rounded every step and turned soft shadows/glows into rings (banding)
      const sum = new Float32Array(r.w * r.h * 4);
      for (let i = 0; i < n; i++) {
        clearArea(tmp);
        drawAt(tmp, shutterTime(t, span, i, n), 1);
        const d = tmp.getImageData(r.x, r.y, r.w, r.h).data;
        for (let k = 0; k < d.length; k += 4) {
          const a8 = d[k + 3];
          if (!a8) continue;
          sum[k] += d[k] * a8;
          sum[k + 1] += d[k + 1] * a8;
          sum[k + 2] += d[k + 2] * a8;
          sum[k + 3] += a8;
        }
      }
      const out = acc.createImageData(r.w, r.h);
      const o = out.data;
      for (let k = 0; k < o.length; k += 4) {
        const aSum = sum[k + 3];
        if (!aSum) continue;
        // unpremultiply: colour = Σ(c·a) / Σa, alpha = Σa / n
        o[k] = Math.round(sum[k] / aSum);
        o[k + 1] = Math.round(sum[k + 1] / aSum);
        o[k + 2] = Math.round(sum[k + 2] / aSum);
        o[k + 3] = Math.round(aSum / n);
      }
      acc.putImageData(out, r.x, r.y);
    }
    blit(target, acc, { alpha });
    release(tmp, acc);
  };

  // echo: earlier copies, fading, behind the current frame
  const echo = evaluated.effects?.find((e) => e.type === 'echo' && !e.hidden);
  if (echo && echo.type === 'echo') {
    for (let k = echo.count; k >= 1; k--) drawContent(content, localT - k * echo.delay, Math.pow(echo.decay, k));
  }
  drawContent(content, localT, 1);

  const ectx: EvalContext = { scene };
  const pose = layerPose(layer, localT, ectx).matrix;
  /** on-screen scale of the layer (√|det|): sizes of effects follow it */
  const layerScale = Math.sqrt(Math.abs(pose[0] * pose[3] - pose[1] * pose[2])) || 1;
  if (evaluated.masks?.length) applyMasks(content, evaluated.masks, pose, base, localT);

  if (layer.matte) {
    const src = scene.layers.find((l) => l.id === layer.matte!.layer);
    if (src && src.id !== layer.id) {
      const matte = acquire(W, H, base);
      // the matte source is rendered even when hidden (that is the usual setup)
      draw(matte, { ...src, visible: true } as Layer, localT + layer.start - src.start);
      applyMatte(content, matte, layer.matte.mode);
      release(matte);
    }
  }

  for (const fx of evaluated.effects ?? []) applyEffect(content, fx, base, layerScale, localT, env);

  const r = area(content);
  if (layer.blendMode === 'add') {
    if (r.w > 0 && r.h > 0) {
      const below = ctx.getImageData(r.x, r.y, r.w, r.h);
      addLinear(below.data, content.getImageData(r.x, r.y, r.w, r.h).data);
      ctx.putImageData(below, r.x, r.y);
    }
  } else {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (blend) ctx.globalCompositeOperation = blend;
    ctx.drawImage(content.canvas, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    ctx.restore();
  }
  release(content);
  region = outer;
}

/**
 * Device-pixel rect that contains everything `layer` can paint in this composite, or null when that can't be
 * bounded reliably (then the whole buffer is used). Union of its corners at every time sampled (motion blur, echo),
 * grown by effect spread and text-animator travel, plus a safety margin.
 */
function dirtyRect(
  layer: Layer, evaluated: Layer, localT: number, scene: Scene, base: DOMMatrix, W: number, H: number,
  fps: number, shutterAngle: number, samples: number,
): Rect | null {
  if ((globalThis as { __mlNoDirty?: boolean }).__mlNoDirty) return null; // debug: compare against full-buffer compositing
  // content not bounded by its box: drawing code, cursors with ripples
  if (layer.type === 'procedural' && !layer.props.clip) return null;
  if (layer.type === 'cursor') return null;
  // a 3D model paints its projected mesh, not its box
  if (layer.type === 'model') return null;
  // a matte source is drawn into its own buffer: it must fit the same rect
  if (layer.matte) {
    const src = scene.layers.find((l) => l.id === layer.matte!.layer);
    if (!src || (src.type === 'procedural' && !src.props.clip) || src.type === 'cursor') return null;
  }
  const times = [localT];
  if (layer.motionBlur) {
    const n = Math.max(2, samples);
    const span = shutterAngle / 360 / fps;
    for (let i = 0; i < n; i++) times.push(shutterTime(localT, span, i, n));
  }
  const echo = evaluated.effects?.find((e) => e.type === 'echo' && !e.hidden);
  if (echo && echo.type === 'echo') for (let k = 1; k <= echo.count; k++) times.push(localT - k * echo.delay);
  const ectx = { scene };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (l: Layer, t: number) => {
    for (const [x, y] of layerCorners(l, t, ectx)) {
      const px = base.a * x + base.c * y + base.e;
      const py = base.b * x + base.d * y + base.f;
      x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
    }
  };
  for (const t of times) add(layer, t);
  if (layer.matte) {
    const src = scene.layers.find((l) => l.id === layer.matte!.layer)!;
    for (const t of times) add(src, t + layer.start - src.start);
  }
  if (!Number.isFinite(x0)) return null;
  const pose = layerPose(layer, localT, ectx).matrix;
  const s = pixelScale(base) * (Math.sqrt(Math.abs(pose[0] * pose[3] - pose[1] * pose[2])) || 1);
  let pad = 4;
  for (const fx of evaluated.effects ?? []) {
    if (fx.hidden) continue;
    if (fx.type === 'blur' || fx.type === 'glow' || fx.type === 'bloom') pad += 1.6 * fx.radius * s;
    else if (fx.type === 'edgeGlow') pad += 1.6 * fx.width * s;
    else if (fx.type === 'dropShadow') pad += (Math.abs(fx.distance) + 1.6 * fx.softness) * s;
    else if (fx.type === 'glitch') pad += fx.amount * (x1 - x0) + fx.rgbSplit * s;
  }
  // text animators move units off the layout box (offsets in line heights, scatter, spread, blur)
  if (layer.type === 'text' && layer.props.animator) {
    const a = layer.props.animator;
    const lh = layer.props.fontSize * layer.props.lineHeight;
    let reach = 1.5;
    for (const ph of [a.in, a.out, a.selector]) {
      if (!ph) continue;
      reach += Math.abs(ph.x) + Math.abs(ph.y) + Math.max(0, ph.scale - 1) * 2 + (ph.blur ?? 0) * 3;
      if ('scatter' in ph && ph.scatter) reach += Math.abs(ph.scatter.x ?? 0) + Math.abs(ph.scatter.y ?? 0) + Math.abs(ph.scatter.scale ?? 0) * 2;
      if (ph.spread) reach += Math.abs(ph.spread) * Math.max(1, (x1 - x0) / (lh * s));
    }
    pad += reach * lh * s;
  }
  const x = Math.max(0, Math.floor(x0 - pad));
  const y = Math.max(0, Math.floor(y0 - pad));
  return { x, y, w: Math.min(W, Math.ceil(x1 + pad)) - x, h: Math.min(H, Math.ceil(y1 + pad)) - y };
}

/**
 * True when the layer looks the same over [t − span/2, t + span/2]: same pose (incl. parents and camera) and same
 * evaluated props/effects/masks at both ends and the middle. Layers whose picture depends on time beyond their
 * props (text animators, drawing code, compositions, morphing/wiggling vectors, cursors) are never treated as still.
 */
function stillDuringShutter(layer: Layer, t: number, span: number, scene: Scene): boolean {
  if ((globalThis as { __mlNoDirty?: boolean }).__mlNoDirty) return false;
  if (layer.type === 'procedural' || layer.type === 'comp' || layer.type === 'component' || layer.type === 'cursor') return false;
  if (layer.type === 'text' && layer.props.animator) return false;
  if (layer.type === 'vector' && JSON.stringify(layer.props.items).match(/"keys"|"type":"wiggle"/)) return false;
  const ectx = { scene };
  const sig = (u: number) => {
    const e = evaluatedLayer(layer, u, ectx);
    return JSON.stringify([layerPose(layer, u, ectx).matrix, e.props, e.effects ?? null, e.masks ?? null]);
  };
  const a = sig(t - span / 2);
  return a === sig(t) && a === sig(t + span / 2);
}
