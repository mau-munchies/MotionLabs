import { easingFn } from './easing';
import { mulberry32 } from './project';
import { rand } from './ml';
import type { Easing, TextAnimator, TextAnimPhase, TextSelector } from './schema';

export interface UnitState {
  dx: number;
  dy: number;
  scale: number;
  rotation: number;
  opacity: number;
  /** em */
  blur: number;
  /** fraction of the unit's distance to the line center */
  spread: number;
  /** tint toward `color` by `colorAmount` (0..1) */
  color: string | null;
  colorAmount: number;
}

const REST: UnitState = { dx: 0, dy: 0, scale: 1, rotation: 0, opacity: 1, blur: 0, spread: 0, color: null, colorAmount: 0 };

/** Adds two unit offsets (opacity/scale multiply; the stronger tint wins). */
function combine(a: UnitState, b: UnitState): UnitState {
  const tint = b.colorAmount > a.colorAmount ? b : a;
  return {
    dx: a.dx + b.dx,
    dy: a.dy + b.dy,
    scale: a.scale * b.scale,
    rotation: a.rotation + b.rotation,
    opacity: a.opacity * b.opacity,
    blur: a.blur + b.blur,
    spread: a.spread + b.spread,
    color: tint.color,
    colorAmount: tint.colorAmount,
  };
}

/**
 * Rank of each unit in the animation order (0 animates first).
 * `center` starts from the middle outwards, `edges` from both ends inwards.
 */
export function unitRanks(n: number, order: TextAnimator['order'], seed: number): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  switch (order) {
    case 'forward':
      return idx;
    case 'reverse':
      return idx.map((i) => n - 1 - i);
    case 'center': {
      const mid = (n - 1) / 2;
      return idx.map((i) => Math.floor(Math.abs(i - mid)));
    }
    case 'edges': {
      const mid = (n - 1) / 2;
      const maxD = Math.floor(mid);
      return idx.map((i) => maxD - Math.floor(Math.abs(i - mid)));
    }
    case 'random': {
      const rnd = mulberry32(seed);
      const order = [...idx];
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      const ranks = new Array<number>(n);
      order.forEach((unit, rank) => (ranks[unit] = rank));
      return ranks;
    }
  }
}

/** Number of distinct steps in the order (center/edges pair units, so they have fewer steps). */
export function rankCount(ranks: number[]): number {
  return ranks.length ? Math.max(...ranks) + 1 : 0;
}

function progress(t: number, start: number, duration: number, easing: Easing): number {
  const p = (t - start) / duration;
  // snap float noise at the edges so units rest exactly at their final pose
  if (p <= 1e-9) return 0;
  if (p >= 1 - 1e-9) return 1;
  return easingFn(easing)(p);
}

function mix(phase: TextAnimPhase | TextSelector, amount: number, jitter?: (k: number) => number): UnitState {
  // amount 1 = fully offset by the phase values, 0 = at rest
  const a01 = Math.min(1, Math.max(0, amount));
  // per-unit random offsets (in phases only): a stable value in [-1, 1] per unit and channel
  const sc = 'scatter' in phase && phase.scatter && jitter ? phase.scatter : null;
  const j = (k: number, amp: number | undefined) => (sc && amp ? amp * jitter!(k) : 0);
  return {
    dx: (phase.x + j(0, sc?.x)) * amount,
    dy: (phase.y + j(1, sc?.y)) * amount,
    scale: 1 + (phase.scale + j(3, sc?.scale) - 1) * amount,
    rotation: (phase.rotation + j(2, sc?.rotation)) * amount,
    opacity: Math.min(1, Math.max(0, 1 + (phase.opacity - 1) * a01)),
    blur: Math.max(0, (phase.blur ?? 0) * amount),
    spread: (phase.spread ?? 0) * amount,
    color: phase.color ?? null,
    colorAmount: phase.color ? a01 : 0,
  };
}

/**
 * Strength (0..1) of a range selector for unit `index` of `count`, by the unit's center position in %.
 * Square uses the unit's coverage by the window, so letters switch on smoothly as the edge crosses them.
 */
export function selectorAmount(sel: TextSelector, index: number, count: number): number {
  if (count <= 0) return 0;
  const lo = Math.min(sel.start, sel.end) + sel.offset;
  const hi = Math.max(sel.start, sel.end) + sel.offset;
  const u0 = (index / count) * 100;
  const u1 = ((index + 1) / count) * 100;
  const c = (u0 + u1) / 2;
  let s: number;
  if (sel.shape === 'square') {
    s = Math.max(0, Math.min(u1, hi) - Math.max(u0, lo)) / (u1 - u0);
  } else {
    const span = Math.max(1e-6, hi - lo);
    const u = (c - lo) / span; // 0..1 inside the window
    switch (sel.shape) {
      case 'rampUp':
        s = Math.min(1, Math.max(0, u));
        break;
      case 'rampDown':
        s = 1 - Math.min(1, Math.max(0, u));
        break;
      default: {
        if (u < 0 || u > 1) {
          s = 0;
          break;
        }
        const d = Math.abs(u * 2 - 1); // 0 at the middle, 1 at the edges
        s = sel.shape === 'triangle' ? 1 - d : sel.shape === 'round' ? Math.sqrt(Math.max(0, 1 - d * d)) : 0.5 * (1 + Math.cos(Math.PI * d));
      }
    }
  }
  return s * sel.amount;
}

/**
 * State of one unit at `localT` (seconds from the layer start). Pure: depends only on its inputs.
 * In: each unit goes from the phase offsets to rest. Out: from rest to the phase offsets, timed so the
 * last unit finishes `delay` seconds before the layer ends.
 */
export function unitState(
  anim: TextAnimator,
  rank: number,
  steps: number,
  localT: number,
  layerDuration: number,
  /** text-order position of the unit, for the range selector */
  index = 0,
  count = 0,
): UnitState {
  let state = REST;
  const jitter = (k: number) => rand(anim.seed, index * 8 + k) * 2 - 1;
  if (anim.selector) {
    const s = selectorAmount(anim.selector, index, count);
    if (s > 0) state = mix(anim.selector, s);
  }
  if (anim.in) {
    const ph = anim.in;
    const e = progress(localT, ph.delay + rank * ph.stagger, ph.duration, ph.easing);
    if (e < 1) state = combine(state, mix(ph, 1 - e, jitter));
  }
  if (anim.out) {
    const ph = anim.out;
    const total = ph.duration + Math.max(0, steps - 1) * ph.stagger;
    const start = layerDuration - ph.delay - total + rank * ph.stagger;
    const e = progress(localT, start, ph.duration, ph.easing);
    if (e > 0) state = combine(state, mix(ph, e, jitter));
  }
  return state;
}

export interface Unit {
  text: string;
  /** index of the line this unit belongs to */
  line: number;
  /** character offset inside the line */
  start: number;
}

/** Splits text into animation units. Spaces are never units (they keep their width). */
export function splitUnits(lines: string[], unit: TextAnimator['unit']): Unit[] {
  const units: Unit[] = [];
  lines.forEach((line, li) => {
    if (unit === 'line') {
      if (line.trim()) units.push({ text: line, line: li, start: 0 });
      return;
    }
    if (unit === 'word') {
      const re = /\S+/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(line))) units.push({ text: m[0], line: li, start: m.index });
      return;
    }
    // letters: iterate by code point so accents and emoji stay whole
    let i = 0;
    for (const ch of line) {
      if (ch.trim()) units.push({ text: ch, line: li, start: i });
      i += ch.length;
    }
  });
  return units;
}

export const ANIMATOR_PRESETS: Record<string, { label: string; animator: TextAnimator }> = {
  rise: {
    label: 'Subir letra a letra (com máscara)',
    animator: {
      unit: 'letter', order: 'forward', seed: 1, clip: true,
      in: { delay: 0, duration: 0.55, stagger: 0.035, easing: { type: 'cubicBezier', x1: 0.16, y1: 1, x2: 0.3, y2: 1 }, x: 0, y: 1.1, scale: 1, rotation: 0, opacity: 1 },
      out: null,
    },
  },
  pop: {
    label: 'Pop com mola',
    animator: {
      unit: 'letter', order: 'forward', seed: 1, clip: false,
      in: { delay: 0, duration: 0.6, stagger: 0.04, easing: { type: 'spring', stiffness: 220, damping: 12, mass: 1 }, x: 0, y: 0, scale: 0, rotation: -25, opacity: 0 },
      out: null,
    },
  },
  drop: {
    label: 'Cair do alto girando',
    animator: {
      unit: 'letter', order: 'random', seed: 7, clip: false,
      in: { delay: 0, duration: 0.7, stagger: 0.05, easing: { type: 'spring', stiffness: 170, damping: 14, mass: 1 }, x: 0, y: -1.6, scale: 1, rotation: 40, opacity: 0 },
      out: null,
    },
  },
  words: {
    label: 'Palavra por palavra (slide)',
    animator: {
      unit: 'word', order: 'forward', seed: 1, clip: true,
      in: { delay: 0, duration: 0.5, stagger: 0.09, easing: { type: 'cubicBezier', x1: 0.16, y1: 1, x2: 0.3, y2: 1 }, x: 0, y: 1.1, scale: 1, rotation: 0, opacity: 1 },
      out: null,
    },
  },
  typewriter: {
    label: 'Máquina de escrever',
    animator: {
      unit: 'letter', order: 'forward', seed: 1, clip: false,
      in: { delay: 0, duration: 0.01, stagger: 0.045, easing: { type: 'linear' }, x: 0, y: 0, scale: 1, rotation: 0, opacity: 0 },
      out: null,
    },
  },
  center: {
    label: 'Abrir do centro',
    animator: {
      unit: 'letter', order: 'center', seed: 1, clip: false,
      in: { delay: 0, duration: 0.5, stagger: 0.04, easing: { type: 'spring', stiffness: 200, damping: 16, mass: 1 }, x: 0, y: 0, scale: 0.2, rotation: 0, opacity: 0 },
      out: null,
    },
  },
};

/** Out phase that mirrors a typical exit: units leave upward through the mask. */
export const DEFAULT_OUT: TextAnimPhase = {
  delay: 0, duration: 0.4, stagger: 0.025, easing: { type: 'cubicBezier', x1: 0.7, y1: 0, x2: 0.84, y2: 0 },
  x: 0, y: -1.1, scale: 1, rotation: 0, opacity: 1,
};
