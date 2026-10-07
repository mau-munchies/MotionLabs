import type { Easing } from './schema';

export type EaseFn = (p: number) => number;

/** Cubic-bezier timing function (same definition as CSS). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EaseFn {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  const solveT = (x: number) => {
    // Newton-Raphson, then bisection fallback
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-7) return t;
      const d = sampleDX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 60; i++) {
      const v = sampleX(t);
      if (Math.abs(v - x) < 1e-7) return t;
      if (x > v) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  };

  return (p: number) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    return sampleY(solveT(p));
  };
}

/** Position of a damped spring going from 0 to 1, released at rest, after `t` seconds. */
export function springPosition(t: number, stiffness: number, damping: number, mass: number): number {
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  }
  if (zeta === 1) {
    return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  }
  const s = Math.sqrt(zeta * zeta - 1);
  const r1 = -w0 * (zeta - s);
  const r2 = -w0 * (zeta + s);
  return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}

const settleCache = new Map<string, number>();

/** Time (seconds) after which the spring stays within `threshold` of its target. */
export function springSettleTime(stiffness: number, damping: number, mass: number, threshold = 0.001): number {
  const key = `${stiffness}|${damping}|${mass}`;
  const cached = settleCache.get(key);
  if (cached !== undefined) return cached;
  const dt = 1 / 600;
  const maxT = 20;
  let last = 0;
  for (let t = 0; t <= maxT; t += dt) {
    if (Math.abs(springPosition(t, stiffness, damping, mass) - 1) > threshold) last = t;
  }
  const settle = Math.max(last + dt, dt);
  settleCache.set(key, settle);
  return settle;
}

/**
 * Spring easing stretched to fit the segment: p=0 → start, p=1 → spring has settled.
 * Overshoot is preserved, so a bouncy spring goes past the target and comes back.
 */
export function springEase(stiffness: number, damping: number, mass: number): EaseFn {
  const settle = springSettleTime(stiffness, damping, mass);
  return (p: number) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    return springPosition(p * settle, stiffness, damping, mass);
  };
}

const EASE_IN = cubicBezier(0.42, 0, 1, 1);
const EASE_OUT = cubicBezier(0, 0, 0.58, 1);
const EASE_IN_OUT = cubicBezier(0.42, 0, 0.58, 1);
const fnCache = new Map<string, EaseFn>();

export function easingFn(e: Easing): EaseFn {
  switch (e.type) {
    case 'linear':
      return (p) => Math.min(1, Math.max(0, p));
    case 'easeIn':
      return EASE_IN;
    case 'easeOut':
      return EASE_OUT;
    case 'easeInOut':
      return EASE_IN_OUT;
    case 'cubicBezier': {
      const key = `cb|${e.x1}|${e.y1}|${e.x2}|${e.y2}`;
      let fn = fnCache.get(key);
      if (!fn) fnCache.set(key, (fn = cubicBezier(e.x1, e.y1, e.x2, e.y2)));
      return fn;
    }
    case 'spring': {
      const key = `sp|${e.stiffness}|${e.damping}|${e.mass}`;
      let fn = fnCache.get(key);
      if (!fn) fnCache.set(key, (fn = springEase(e.stiffness, e.damping, e.mass)));
      return fn;
    }
    case 'hold':
      return HOLD;
  }
}

const HOLD: EaseFn = (p) => (p >= 1 ? 1 : 0);

export const EASING_LABELS: Record<Easing['type'], string> = {
  linear: 'Linear (velocidade constante)',
  easeIn: 'Ease in (começa devagar)',
  easeOut: 'Ease out (termina devagar)',
  easeInOut: 'Ease in-out (suave nas pontas)',
  cubicBezier: 'Curva bezier personalizada',
  hold: 'Segurar (salta no próximo keyframe)',
  spring: 'Mola (spring)',
};

export function defaultEasing(type: Easing['type']): Easing {
  switch (type) {
    case 'cubicBezier':
      return { type, x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 };
    case 'spring':
      return { type, stiffness: 180, damping: 22, mass: 1 };
    default:
      return { type } as Easing;
  }
}
