// Movement of the Studio that CSS cannot do alone (spec §4): the durations and curves of the tokens in styles.css, read
// from JS, and a tween for the few things that animate a number (timeline zoom, scroll). With prefers-reduced-motion
// every duration is 0 and a tween jumps to its end.

export type DurToken =
  | 'tip' | 'press' | 'hover' | 'open' | 'close' | 'expand' | 'pop' | 'dialog' | 'dialog-out' | 'toast'
  | 'grid' | 'fold' | 'zoom' | 'clip' | 'bar' | 'rise' | 'glide' | 'leave' | 'stagger';

export function reducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** a CSS time ("160ms", "0.2s") in milliseconds; anything else is 0 */
export function parseDur(v: string): number {
  const m = /^\s*(\d*\.?\d+)\s*(ms|s)\s*$/.exec(v);
  return m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : 0;
}

/** the duration of a token in ms: --dur-<t> (or --stagger) of :root; 0 under reduced motion */
export function durMs(t: DurToken): number {
  if (reducedMotion() || typeof document === 'undefined') return 0;
  return parseDur(getComputedStyle(document.documentElement).getPropertyValue(t === 'stagger' ? '--stagger' : `--dur-${t}`));
}

/** CSS cubic-bezier(x1, y1, x2, y2) as t → progress: x solved by Newton–Raphson, bisection when the slope is flat */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const x = (s: number) => ((ax * s + bx) * s + cx) * s;
  const y = (s: number) => ((ay * s + by) * s + cy) * s;
  const dx = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let s = t;
    for (let i = 0; i < 8; i++) {
      const err = x(s) - t;
      if (Math.abs(err) < 1e-6) return y(s);
      const d = dx(s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0, hi = 1;
    s = t;
    for (let i = 0; i < 40; i++) {
      const err = x(s) - t;
      if (Math.abs(err) < 1e-6) break;
      if (err > 0) hi = s;
      else lo = s;
      s = (lo + hi) / 2;
    }
    return y(s);
  };
}

/** the six curves of spec §2 (the same numbers as --ease-*) */
export const EASE: Record<'out' | 'expo' | 'drawer' | 'io' | 'in' | 'cubic', (t: number) => number> = {
  out: cubicBezier(0.22, 1, 0.36, 1),
  expo: cubicBezier(0.23, 1, 0.32, 1),
  drawer: cubicBezier(0.32, 0.72, 0, 1),
  io: cubicBezier(0.4, 0, 0.2, 1),
  in: cubicBezier(0.4, 0, 1, 1),
  cubic: cubicBezier(0.33, 1, 0.68, 1),
};

/** interpolation by ratio (a·(b/a)^t): a zoom that feels even at every scale. Falls back to linear when a or b is not positive */
export function geometricLerp(a: number, b: number, t: number): number {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return a > 0 && b > 0 ? a * (b / a) ** t : a + (b - a) * t;
}

/** animates a number from → to; returns the canceller (no onDone after it). ms ≤ 0, NaN or reduced motion: ends at once, without rAF */
export function tween(o: {
  from: number; to: number; ms: number; ease: (t: number) => number; geometric?: boolean;
  onFrame: (v: number) => void; onDone?: () => void;
}): () => void {
  if (!(o.ms > 0) || reducedMotion()) {
    o.onFrame(o.to);
    o.onDone?.();
    return () => {};
  }
  const start = performance.now();
  let raf = 0;
  const step = (now: number) => {
    const p = Math.min(1, Math.max(0, (now - start) / o.ms));
    if (p >= 1) {
      o.onFrame(o.to);
      o.onDone?.();
      return;
    }
    const e = o.ease(p);
    o.onFrame(o.geometric ? geometricLerp(o.from, o.to, e) : o.from + (o.to - o.from) * e);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
