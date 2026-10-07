/**
 * Procedural runtime: code that draws (canvas) or generates (vector items) as a pure function of
 * (time, params, seed). Built-ins live in ./library; agents add their own to project.procedurals.
 *
 * Determinism guard (not a security boundary — project code runs with the trust of the project file):
 * the code sees no clock, timers, DOM, network or Math.random; randomness comes from the seeded `api`.
 */
import { cubicBezier, type EaseFn } from '../model/easing';
import { clamp, fbm1, lerp, noise1, noise2, rand, wave } from '../model/ml';
import { VectorItemSchema, type ParamSpec, type Project, type VectorItem } from '../model/schema';
import { z } from 'zod';
import { BUILTIN_PROCEDURALS } from './library';
import { injectLoopGuards, loopGuard, withBudget } from './guard';

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface ProceduralApi {
  /** procedural time in seconds */
  t: number;
  /** layer duration in seconds */
  duration: number;
  /** t / duration, clamped to [0, 1] */
  progress: number;
  fps: number;
  /** current frame index (t × fps, rounded) */
  frame: number;
  /** drawing area */
  w: number;
  h: number;
  seed: number;
  /** resolved params (defaults merged with the layer's values) */
  params: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** stateless random in [0, 1) for an index (and optional second index) — same inputs, same value, any frame */
  rand(i: number, j?: number): number;
  /** stateless random in [min, max) */
  range(i: number, min: number, max: number): number;
  /** smooth seeded noise in about [-1, 1]; 1D or 2D */
  noise(x: number, y?: number): number;
  /** fractal 1D noise in about [-1, 1] */
  fbm(x: number, octaves?: number): number;
  wave: typeof wave;
  clamp: typeof clamp;
  lerp: typeof lerp;
  /** maps v from [a, b] to [c, d] (clamped) */
  map(v: number, a: number, b: number, c: number, d: number): number;
  /** progress of element i in a staggered sequence: starts at i × each, lasts `dur`, eased if `ease` given */
  stagger(i: number, each: number, dur: number, ease?: EaseFn, delay?: number): number;
  ease: Record<'linear' | 'in' | 'out' | 'inOut' | 'outBack' | 'outElastic' | 'expoOut' | 'expoInOut', EaseFn> & {
    bezier(x1: number, y1: number, x2: number, y2: number): EaseFn;
  };
  /** color helpers: mix two hex colors, apply alpha */
  mix(a: string, b: string, t: number): string;
  alpha(color: string, a: number): string;
  TAU: number;
}

export interface ProceduralModule {
  description?: string;
  tags?: string[];
  params?: Record<string, ParamSpec>;
  draw?(ctx: Ctx, api: ProceduralApi): void;
  generate?(api: ProceduralApi): VectorItem[];
}

// ---------- api ----------

const EASE: ProceduralApi['ease'] = {
  linear: (p) => p,
  in: (p) => p * p * p,
  out: (p) => 1 - (1 - p) ** 3,
  inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2),
  outBack: (p) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
  outElastic: (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  expoOut: cubicBezier(0.16, 1, 0.3, 1),
  expoInOut: cubicBezier(0.87, 0, 0.13, 1),
  bezier: cubicBezier,
};

function parseHex(c: string): [number, number, number, number] {
  let h = c.replace('#', '');
  if (h.length <= 4) h = [...h].map((x) => x + x).join('');
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return [n(0), n(2), n(4), h.length >= 8 ? n(6) / 255 : 1];
}
const hex2 = (v: number) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
function toHex(r: number, g: number, b: number, a: number) {
  return `#${hex2(r)}${hex2(g)}${hex2(b)}${a < 1 ? hex2(a * 255) : ''}`;
}

export function makeApi(o: { t: number; duration: number; fps: number; w: number; h: number; seed: number; params: Record<string, unknown> }): ProceduralApi {
  const seed = o.seed | 0;
  return {
    t: o.t,
    duration: o.duration,
    progress: o.duration > 0 ? clamp(o.t / o.duration, 0, 1) : 1,
    fps: o.fps,
    frame: Math.round(o.t * o.fps),
    w: o.w,
    h: o.h,
    seed,
    params: o.params,
    rand: (i, j = 0) => rand(seed, (i | 0) * 7919 + (j | 0)),
    range: (i, min, max) => min + rand(seed, i | 0) * (max - min),
    noise: (x, y) => (y === undefined ? noise1(seed, x) : noise2(seed, x, y)),
    fbm: (x, oct = 3) => fbm1(seed, x, oct),
    wave,
    clamp,
    lerp,
    map: (v, a, b, c, d) => c + (d - c) * clamp((v - a) / (b - a || 1), 0, 1),
    stagger: (i, each, dur, ease, delay = 0) => {
      const p = clamp((o.t - delay - i * each) / (dur || 1e-6), 0, 1);
      return ease ? ease(p) : p;
    },
    ease: EASE,
    mix: (a, b, t) => {
      const ca = parseHex(a);
      const cb = parseHex(b);
      return toHex(lerp(ca[0], cb[0], t), lerp(ca[1], cb[1], t), lerp(ca[2], cb[2], t), lerp(ca[3], cb[3], t));
    },
    alpha: (c, a) => {
      const [r, g, b, a0] = parseHex(c);
      return toHex(r, g, b, a0 * clamp(a, 0, 1));
    },
    TAU: Math.PI * 2,
  };
}

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Params with defaults applied (values of the wrong type — or a color that is not hex — fall back to the default). */
export function resolveParams(spec: Record<string, ParamSpec> | undefined, values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...values };
  for (const [k, s] of Object.entries(spec ?? {})) {
    const v = values[k];
    const ok =
      s.type === 'number' ? typeof v === 'number' && Number.isFinite(v)
      : s.type === 'boolean' ? typeof v === 'boolean'
      : s.type === 'enum' ? typeof v === 'string' && s.options.includes(v)
      : s.type === 'numbers' ? Array.isArray(v) && v.every((x) => typeof x === 'number')
      : s.type === 'colors' ? Array.isArray(v) && v.every((x) => typeof x === 'string' && HEX.test(x))
      : s.type === 'color' ? typeof v === 'string' && HEX.test(v)
      : typeof v === 'string';
    let val = ok ? v : s.default;
    if (s.type === 'number' && typeof val === 'number') val = clamp(val, s.min ?? -Infinity, s.max ?? Infinity);
    out[k] = val;
  }
  return out;
}

// ---------- sandboxed compile ----------

const BLOCKED = [
  'window', 'self', 'globalThis', 'document', 'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'importScripts',
  'setTimeout', 'setInterval', 'requestAnimationFrame', 'queueMicrotask', 'Date', 'performance', 'crypto',
  'localStorage', 'sessionStorage', 'indexedDB', 'navigator', 'location', 'Function', 'process', 'require',
  // (`eval` cannot be a parameter name in strict mode)
];

const HINT: Record<string, string> = {
  Date: 'use api.t / api.frame', performance: 'use api.t', setTimeout: 'o tempo vem em api.t', setInterval: 'o tempo vem em api.t',
  requestAnimationFrame: 'o tempo vem em api.t', crypto: 'use api.rand(i)', fetch: 'procedurais não acessam a rede',
  XMLHttpRequest: 'procedurais não acessam a rede', WebSocket: 'procedurais não acessam a rede', document: 'desenhe no ctx recebido',
  window: 'desenhe no ctx recebido', globalThis: 'desenhe no ctx recebido', self: 'desenhe no ctx recebido',
};
/** Stand-in for a blocked global: any use throws a message that says what to do instead. */
function blockedGlobal(name: string): unknown {
  const fail = () => {
    throw new Error(`${name} não é permitido em procedurais${HINT[name] ? ` (${HINT[name]})` : ''}`);
  };
  return new Proxy(function () {}, { get: fail, apply: fail, construct: fail, set: fail, has: fail });
}

const SAFE_MATH: Math = (() => {
  const m: Record<string, unknown> = {};
  for (const k of Object.getOwnPropertyNames(Math)) m[k] = (Math as unknown as Record<string, unknown>)[k];
  m.random = () => {
    throw new Error('Math.random não é permitido em procedurais: use api.rand(i) (determinístico)');
  };
  return Object.freeze(m) as unknown as Math;
})();

const compiled = new Map<string, ProceduralModule | Error>();
const GUARD = '__ml_guard';
/** Per-frame time budget for project code (built-ins are trusted and not guarded). */
export const FRAME_BUDGET_MS = 1000;

/** Compiles agent code into a module. Throws with a readable message on syntax errors or a bad shape. */
export function compileProcedural(code: string): ProceduralModule {
  const hit = compiled.get(code);
  if (hit instanceof Error) throw hit;
  if (hit) return hit;
  try {
    const expr = code.trim().replace(/^export\s+default\s+/, '').replace(/;\s*$/, '');
    const wrap = (e: string) => `"use strict";\nconst defineProcedural = (d) => d;\nreturn (\n${e}\n);`;
    // syntax errors are reported against the agent's own code
    new Function(...BLOCKED, 'Math', GUARD, wrap(expr));
    let factory: (...args: unknown[]) => unknown;
    try {
      factory = new Function(...BLOCKED, 'Math', GUARD, wrap(injectLoopGuards(expr, GUARD))) as typeof factory;
    } catch (e) {
      // fail closed: never run unguarded code that could freeze the page
      throw new Error(`não consegui proteger os loops deste código (${(e as Error).message}); simplifique a sintaxe dos while/for`);
    }
    // module-level code (an IIFE, a helper table) runs here: give it the same budget as a frame
    const mod = withBudget(FRAME_BUDGET_MS, () => factory(...BLOCKED.map(blockedGlobal), SAFE_MATH, loopGuard)) as ProceduralModule;
    if (!mod || typeof mod !== 'object' || (typeof mod.draw !== 'function' && typeof mod.generate !== 'function')) {
      throw new Error('o código precisa resultar em { draw(ctx, api) {…} } ou { generate(api) { return [...] } }');
    }
    compiled.set(code, mod);
    return mod;
  } catch (e) {
    const err = new Error(`procedural inválido: ${(e as Error).message}`);
    compiled.set(code, err);
    throw err;
  }
}

/** Finds a procedural by name: the project's own first, then the built-in library. */
export function resolveProcedural(project: Pick<Project, 'procedurals'> | undefined, fn: string): ProceduralModule | null {
  const def = project?.procedurals?.find((p) => p.name === fn);
  if (def) {
    const mod = compileProcedural(def.code);
    return { ...mod, description: def.description ?? mod.description, params: { ...mod.params, ...def.params } };
  }
  return BUILTIN_PROCEDURALS[fn] ?? null;
}

/** Fills names agents usually omit, then validates/defaults generated items against the vector schema. */
const ItemsSchema = z.array(VectorItemSchema);
const MAX_GENERATED = 20000;
export function normalizeGenerated(items: unknown): VectorItem[] {
  if (!Array.isArray(items)) throw new Error('generate() precisa devolver um array de itens vetoriais');
  let n = 0;
  const name = (list: unknown[]) => {
    for (const it of list) {
      if (it && typeof it === 'object') {
        const o = it as { name?: string; items?: unknown[] };
        if (typeof o.name !== 'string') o.name = `g${n++}`;
        if (Array.isArray(o.items)) name(o.items);
      }
    }
  };
  name(items);
  if (n > MAX_GENERATED) throw new Error(`generate() devolveu ${n} itens; o limite é ${MAX_GENERATED} (agrupe formas num path, ou use draw)`);
  const r = ItemsSchema.safeParse(items);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new Error(`generate() devolveu item inválido em [${i.path.join('.')}]: ${i.message}`);
  }
  return r.data;
}

/**
 * The context handed to draw code: `globalAlpha` is relative to the layer's opacity (code writes 0..1 as usual,
 * the layer fades it). Everything else passes through.
 */
function scopedCtx(ctx: Ctx): Ctx {
  const base = ctx.globalAlpha;
  // the layer's transform: setTransform/resetTransform in code are relative to the drawing area, not the frame
  const m = ctx.getTransform();
  let depth = 0;
  const own: Record<string, (...a: number[]) => void> = {
    save: () => {
      depth++;
      ctx.save();
    },
    // an extra restore() would pop the renderer's own state (layer transform, opacity): ignore it
    restore: () => {
      if (depth > 0) {
        depth--;
        ctx.restore();
      }
    },
    setTransform: (...a: number[]) => {
      ctx.setTransform(m);
      if (a.length >= 6) ctx.transform(a[0], a[1], a[2], a[3], a[4], a[5]);
      else if (a.length === 1 && a[0] && typeof a[0] === 'object') {
        const d = a[0] as unknown as DOMMatrix2DInit;
        ctx.transform(d.a ?? 1, d.b ?? 0, d.c ?? 0, d.d ?? 1, d.e ?? 0, d.f ?? 0);
      }
    },
    resetTransform: () => ctx.setTransform(m),
  };
  return new Proxy(ctx, {
    get(target, key) {
      if (key === 'globalAlpha') return base > 0 ? target.globalAlpha / base : 0;
      if (typeof key === 'string' && key in own) return own[key];
      const v = Reflect.get(target, key, target);
      return typeof v === 'function' ? v.bind(target) : v;
    },
    set(target, key, value) {
      if (key === 'globalAlpha') target.globalAlpha = base * Math.min(1, Math.max(0, Number(value)));
      else Reflect.set(target, key, value, target);
      return true;
    },
  });
}

/** Runs a procedural for one frame in its 0..w × 0..h space (ctx already at the area's top-left). */
export function runProcedural(ctx: Ctx, mod: ProceduralModule, api: ProceduralApi, drawItems: (ctx: Ctx, items: VectorItem[]) => void) {
  ctx.save();
  try {
    withBudget(FRAME_BUDGET_MS, () => {
      // a module may have both: the vector items first, then draw() on top (labels, text)
      if (mod.generate) drawItems(ctx, normalizeGenerated(mod.generate(api)));
      if (mod.draw) mod.draw(scopedCtx(ctx), api);
    });
  } finally {
    ctx.restore();
  }
}
