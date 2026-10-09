import { easingFn, springPositionV, springSettleTime } from './easing';
import { fbm1, hashString, wave } from './ml';
import { motionPathAt } from './motionPath';
import { canonicalPath, getPath, propKind, setPath } from './props';
import type { Expression, Keyframe, Layer, Scene } from './schema';
import { fittedFontSize } from './textFit';

export function hexToRgb(hex: string): [number, number, number, number] {
  let h = hex.trim().replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  const a = h.length >= 8 ? n(6) / 255 : 1;
  return [n(0) || 0, n(2) || 0, n(4) || 0, a];
}

export function rgbToHex(r: number, g: number, b: number, a = 1): string {
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}${a < 1 ? c(a * 255) : ''}`;
}

export function lerpColor(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex(
    ca[0] + (cb[0] - ca[0]) * t,
    ca[1] + (cb[1] - ca[1]) * t,
    ca[2] + (cb[2] - ca[2]) * t,
    ca[3] + (cb[3] - ca[3]) * t,
  );
}

/**
 * Speed (value per second) the curve has when passing a `continuous` keyframe: the slope between its neighbours
 * (Catmull-Rom), 0 where the value turns around (no overshoot past a peak) or at the first/last keyframe.
 */
export function continuousSlope(kfs: Keyframe[], i: number): number {
  const prev = kfs[i - 1], cur = kfs[i], next = kfs[i + 1];
  if (!prev || !next) return 0;
  const [vp, vc, vn] = [prev.value, cur.value, next.value];
  if (typeof vp !== 'number' || typeof vc !== 'number' || typeof vn !== 'number') return 0;
  if ((vc - vp) * (vn - vc) <= 0) return 0;
  const dt = next.time - prev.time;
  if (dt <= 0) return 0;
  // Catmull-Rom slope, limited to 3× each neighbouring secant (Fritsch–Carlson): with very uneven segments (a fast
  // move then a slow drift) the curve no longer runs past the next value
  const m = (vn - vp) / dt;
  const sl = cur.time > prev.time ? (vc - vp) / (cur.time - prev.time) : m;
  const sr = next.time > cur.time ? (vn - vc) / (next.time - cur.time) : m;
  const lim = 3 * Math.min(Math.abs(sl), Math.abs(sr));
  return Math.sign(m) * Math.min(Math.abs(m), lim);
}

/** slope (value/s) of segment i→i+1 at its start (end = false) or end, from its easing */
function easedSlope(kfs: Keyframe[], i: number, end: boolean): number {
  const a = kfs[i], b = kfs[i + 1];
  if (typeof a.value !== 'number' || typeof b.value !== 'number') return 0;
  const span = b.time - a.time;
  if (span <= 0) return 0;
  const f = easingFn(a.easing);
  const h = 1e-4;
  const d = end ? (f(1) - f(1 - h)) / h : (f(h) - f(0)) / h;
  return (d * (b.value - a.value)) / span;
}

/**
 * numeric segment with at least one continuous end: the segment's own eased curve, with its speed at each continuous
 * end corrected to the continuous slope by the Hermite tangent bases (value 0 at both ends, slope 1 at one end, 0 at
 * the other). With a linear easing this is exactly the cubic Hermite; a shaped easing (back, elastic, bounce) keeps
 * its overshoot and bounces.
 */
function hermiteSegment(kfs: Keyframe[], i: number, p: number): number {
  const a = kfs[i], b = kfs[i + 1];
  const va = a.value as number, dv = (b.value as number) - va;
  const span = b.time - a.time;
  const f = easingFn(a.easing);
  let v = va + dv * f(p);
  // shaped easings (overshoot, wobble, bounces): a short correction that fades fast, so it does not flatten the shape
  const shaped = a.easing.type === 'back' || a.easing.type === 'elastic' || a.easing.type === 'bounce';
  const q = 1 - p;
  const startBasis = shaped ? p * q ** 6 : p * q * q; // value 0 at both ends, slope 1 at p = 0, 0 at p = 1
  const endBasis = shaped ? -q * p ** 6 : -q * p * p; // value 0 at both ends, slope 0 at p = 0, 1 at p = 1
  if (a.continuous) v += (continuousSlope(kfs, i) - easedSlope(kfs, i, false)) * span * startBasis;
  if (b.continuous) v += (continuousSlope(kfs, i + 1) - easedSlope(kfs, i, true)) * span * endBasis;
  return v;
}

export function interpolateKeyframes(kfs: Keyframe[], t: number): number | string {
  if (kfs.length === 1 || t <= kfs[0].time) return kfs[0].value;
  const last = kfs[kfs.length - 1];
  if (t >= last.time) return last.value;
  let i = 0;
  while (i < kfs.length - 2 && t >= kfs[i + 1].time) i++;
  const a = kfs[i];
  const b = kfs[i + 1];
  const span = b.time - a.time;
  const p = span <= 0 ? 1 : (t - a.time) / span;
  if (typeof a.value === 'number' && typeof b.value === 'number' && span > 0 && (a.continuous || b.continuous)) {
    const dv = b.value - a.value;
    if (a.easing.type === 'spring' && dv !== 0) {
      // the spring leaves with the speed it arrived with (stretched like springEase: p=1 ↔ the rest spring has settled)
      if (!a.continuous) return a.value + dv * easingFn(a.easing)(p);
      const { stiffness: k, damping: c, mass: m } = a.easing;
      const settle = springSettleTime(k, c, m);
      const v0 = (continuousSlope(kfs, i) * span) / dv / settle;
      return p >= 1 ? b.value : a.value + dv * springPositionV(p * settle, k, c, m, v0);
    }
    if (a.easing.type !== 'hold' && a.easing.type !== 'spring') return hermiteSegment(kfs, i, p);
  }
  const e = easingFn(a.easing)(p);
  if (typeof a.value === 'number' && typeof b.value === 'number') return a.value + (b.value - a.value) * e;
  if (typeof a.value === 'string' && typeof b.value === 'string') return lerpColor(a.value, b.value, Math.min(1, Math.max(0, e)));
  return p < 1 ? a.value : b.value;
}

// ---------- property evaluation ----------
export interface EvalContext {
  /** scene the layer belongs to (needed for `link` expressions and parenting) */
  scene?: Scene;
  /** recursion guard for links/parents */
  depth?: number;
}

const REVERSE_ALIAS: Record<string, string> = { 'props.color': 'color' };

export function keyframesFor(layer: Layer, path: string): Keyframe[] | undefined {
  const c = canonicalPath(path);
  const list = layer.keyframes[path] ?? layer.keyframes[c] ?? layer.keyframes[REVERSE_ALIAS[c] ?? ''];
  return list && list.length ? list : undefined;
}

export function expressionsFor(layer: Layer, path: string): Expression[] {
  const map = layer.expressions;
  if (!map) return [];
  const c = canonicalPath(path);
  const e = map[path] ?? map[c] ?? map[REVERSE_ALIAS[c] ?? ''];
  return e ? (Array.isArray(e) ? e : [e]) : [];
}

export function baseValue(layer: Layer, prop: string): number | string {
  const v = getPath(layer, prop);
  if (typeof v === 'number' || typeof v === 'string') return v;
  const c = canonicalPath(prop);
  if (c === 'props.color') return '#000000';
  return c === 'opacity' || c.startsWith('scale') ? 1 : 0;
}

export function supportsProp(layer: Layer, prop: string): boolean {
  if (prop === 'color') return 'color' in layer.props;
  if (layer.type === 'cursor' && (prop === 'x' || prop === 'y')) return layer.props.points.length === 0;
  if ((prop === 'x' || prop === 'y') && layer.motionPath?.points.length) return false;
  return propKind(layer, prop) !== null;
}

function loopTime(kfs: Keyframe[], t: number, mode: 'cycle' | 'pingpong' | 'offset'): { t: number; cycles: number } {
  const first = kfs[0].time;
  const last = kfs[kfs.length - 1].time;
  const span = last - first;
  if (span <= 0 || t <= last) return { t, cycles: 0 };
  const k = Math.floor((t - first) / span);
  const r = t - first - k * span;
  if (mode === 'pingpong') return { t: k % 2 === 0 ? first + r : last - r, cycles: 0 };
  return { t: first + r, cycles: mode === 'offset' ? k : 0 };
}

/**
 * Value of a property path at `localT` (seconds from the layer start):
 * keyframes (or the static value), then expressions — posterize/loop change time, link replaces
 * the base value, wiggle/oscillate add on top. Pure: same inputs, same output.
 */
export function valueAt(layer: Layer, prop: string, localT: number, ctx: EvalContext = {}): number | string {
  const exprs = expressionsFor(layer, prop);
  let t = localT;
  for (const e of exprs) if (e.type === 'posterize') t = Math.floor(t * e.fps + 1e-9) / e.fps;

  const link = exprs.find((e) => e.type === 'link');
  let v: number | string;
  if (link && link.type === 'link' && ctx.scene && (ctx.depth ?? 0) < 8) {
    const other = ctx.scene.layers.find((l) => l.id === link.layer);
    if (other) {
      const sceneT = t + layer.start - link.delay;
      const ov = valueAt(other, link.prop, sceneT - other.start, { ...ctx, depth: (ctx.depth ?? 0) + 1 });
      v = typeof ov === 'number' ? ov * link.mult + link.add : ov;
    } else v = baseValue(layer, prop);
  } else if ((canonicalPath(prop) === 'x' || canonicalPath(prop) === 'y') && layer.motionPath?.points.length) {
    // the motion path drives position: links and expressions see the position on the curve
    const mp = motionPathAt(layer.motionPath, t);
    v = canonicalPath(prop) === 'x' ? mp.x : mp.y;
  } else {
    const kfs = keyframesFor(layer, prop);
    if (!kfs) v = baseValue(layer, prop);
    else {
      const loop = exprs.find((e) => e.type === 'loop');
      if (loop && loop.type === 'loop' && kfs.length >= 2) {
        const lt = loopTime(kfs, t, loop.mode);
        v = interpolateKeyframes(kfs, lt.t);
        const a = kfs[0].value;
        const b = kfs[kfs.length - 1].value;
        if (lt.cycles && typeof v === 'number' && typeof a === 'number' && typeof b === 'number') v += lt.cycles * (b - a);
      } else v = interpolateKeyframes(kfs, t);
    }
  }

  if (typeof v === 'number') {
    for (const e of exprs) {
      if (e.type === 'wiggle') {
        const seed = (hashString(`${layer.id}|${canonicalPath(prop)}`) ^ (e.seed * 2654435761)) >>> 0;
        v += e.amp * fbm1(seed, t * e.freq, e.octaves);
      } else if (e.type === 'oscillate') {
        v += e.amp * wave(e.wave, t * e.freq + e.phase);
      }
    }
  }
  return v;
}

export function numAt(layer: Layer, prop: string, localT: number, ctx?: EvalContext): number {
  const v = valueAt(layer, prop, localT, ctx);
  return typeof v === 'number' ? v : Number(v) || 0;
}

export interface ResolvedTransform {
  x: number;
  y: number;
  scale: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  opacity: number;
  anchorX: number;
  anchorY: number;
  color: string;
}

export function resolveLayer(layer: Layer, localT: number, ctx?: EvalContext): ResolvedTransform {
  const color = 'color' in layer.props ? valueAt(layer, 'color', localT, ctx) : '#000000';
  // with a motion path, x/y come from the curve (plus any x/y expressions, e.g. a handheld wiggle)
  const x = numAt(layer, 'x', localT, ctx);
  const y = numAt(layer, 'y', localT, ctx);
  let rotation = numAt(layer, 'rotation', localT, ctx);
  if (layer.motionPath?.points.length && layer.motionPath.autoOrient) rotation += motionPathAt(layer.motionPath, localT).angle;
  return {
    x,
    y,
    scale: numAt(layer, 'scale', localT, ctx),
    scaleX: numAt(layer, 'scaleX', localT, ctx),
    scaleY: numAt(layer, 'scaleY', localT, ctx),
    rotation,
    opacity: Math.min(1, Math.max(0, numAt(layer, 'opacity', localT, ctx))),
    anchorX: numAt(layer, 'anchorX', localT, ctx),
    anchorY: numAt(layer, 'anchorY', localT, ctx),
    color: typeof color === 'string' ? color : '#000000',
  };
}

const STRUCT_PREFIXES = ['props.', 'effects.', 'masks.'];

/** Animated paths inside props, effects or masks (keyframes or expressions). */
function animatedPropPaths(layer: Layer): string[] {
  const out = new Set<string>();
  for (const k of [...Object.keys(layer.keyframes), ...Object.keys(layer.expressions ?? {})]) {
    const c = canonicalPath(k);
    if (STRUCT_PREFIXES.some((p) => c.startsWith(p))) out.add(c);
  }
  return [...out];
}

/**
 * The layer as it should be drawn at `localT`: props, effects and masks with their animated values applied.
 * Returns the same object when nothing in props is animated.
 */
export function evaluatedLayer(layer: Layer, localT: number, ctx?: EvalContext): Layer {
  return fitText(evaluatedProps(layer, localT, ctx));
}

/** text with `props.fit`: the font size that fits (after the animated props, so an animated content/size refits) */
function fitText(layer: Layer): Layer {
  if (layer.type !== 'text' || !layer.props.fit) return layer;
  const size = fittedFontSize(layer.props);
  return size === layer.props.fontSize ? layer : ({ ...layer, props: { ...layer.props, fontSize: size } } as Layer);
}

function evaluatedProps(layer: Layer, localT: number, ctx?: EvalContext): Layer {
  const paths = animatedPropPaths(layer);
  if (!paths.length) return layer;
  const copy = {
    ...layer,
    props: structuredClone(layer.props),
    ...(layer.effects ? { effects: structuredClone(layer.effects) } : {}),
    ...(layer.masks ? { masks: structuredClone(layer.masks) } : {}),
  } as Layer;
  for (const p of paths) {
    if (propKind(layer, p) === null) continue;
    setPath(copy, p, valueAt(layer, p, localT, ctx));
  }
  return copy;
}
