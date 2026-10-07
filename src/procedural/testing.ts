/**
 * Determinism test for procedurals that runs anywhere (no canvas needed): a recording context logs every
 * call and property write; the same (t, params, seed) must produce the same log no matter what was rendered
 * before. Pixel-level checks run in the render page (src/node/procedural.ts).
 */
import type { ProceduralModule } from './runtime';
import { FRAME_BUDGET_MS, makeApi, normalizeGenerated, resolveParams } from './runtime';
import { withBudget } from './guard';

/** A fake 2D context that records what is drawn. Getters return the last value written. */
export function recordingCtx(): { ctx: CanvasRenderingContext2D; log: string[] } {
  const log: string[] = [];
  const state: Record<string, unknown> = {};
  const fmt = (v: unknown): string =>
    typeof v === 'number' ? (Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : String(v))
    : Array.isArray(v) ? `[${v.map(fmt).join(',')}]`
    : v && typeof v === 'object' ? (v as { __id?: string }).__id ?? '{obj}'
    : String(v);
  let objects = 0;
  const handle = (kind: string) => {
    const id = `${kind}#${objects++}`;
    return new Proxy({ __id: id } as Record<string, unknown>, {
      get: (t, k) => (k in t ? t[k as string] : (...args: unknown[]) => void log.push(`${id}.${String(k)}(${args.map(fmt).join(',')})`)),
    });
  };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k) {
      const key = String(k);
      if (key in state) return state[key];
      if (key === 'canvas') return { width: 1000, height: 1000 };
      if (key === 'measureText') return (s: string) => ({ width: String(s).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (key === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
      if (/^create/.test(key)) return (...args: unknown[]) => {
        log.push(`${key}(${args.map(fmt).join(',')})`);
        return handle(key);
      };
      return (...args: unknown[]) => void log.push(`${key}(${args.map(fmt).join(',')})`);
    },
    set(_t, k, v) {
      state[String(k)] = v;
      log.push(`${String(k)}=${fmt(v)}`);
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

export interface DeterminismReport {
  ok: boolean;
  /** first problem found, in Portuguese for agents */
  problem?: string;
  /** average ms per frame (recording context — a rough cost, not real pixels) */
  msPerFrame: number;
  /** total draw operations at the busiest sampled frame */
  maxOps: number;
}

/** Runs the module at shuffled times, twice, and compares the output of each time. */
export function checkDeterminism(
  mod: ProceduralModule,
  opts: { params?: Record<string, unknown>; seed?: number; w?: number; h?: number; duration?: number; fps?: number; samples?: number } = {},
): DeterminismReport {
  const duration = opts.duration ?? 3;
  const fps = opts.fps ?? 30;
  const n = opts.samples ?? 12;
  const times = Array.from({ length: n }, (_, i) => (i / (n - 1)) * duration);
  // out of order: reversed and interleaved
  const order = [...times.filter((_, i) => i % 2), ...times.filter((_, i) => !(i % 2)).reverse()];
  const params = resolveParams(mod.params, opts.params ?? {});
  const run = (t: number): { out: string; ops: number } => {
    const api = makeApi({ t, duration, fps, w: opts.w ?? 1000, h: opts.h ?? 1000, seed: opts.seed ?? 1, params: structuredClone(params) });
    // generate and/or draw (a module may have both: items, then draw on top)
    const items = mod.generate ? JSON.stringify(withBudget(FRAME_BUDGET_MS, () => normalizeGenerated(mod.generate!(api)))) : '';
    if (!mod.draw) return { out: items, ops: items.length / 40 };
    const { ctx, log } = recordingCtx();
    withBudget(FRAME_BUDGET_MS, () => mod.draw!(ctx, api));
    return { out: `${items}|${log.join(';')}`, ops: items.length / 40 + log.length };
  };
  const first = new Map<number, string>();
  let maxOps = 0;
  const start = Date.now();
  try {
    for (const t of order) {
      const r = run(t);
      first.set(t, r.out);
      maxOps = Math.max(maxOps, r.ops);
    }
    for (const t of times) {
      if (run(t).out !== first.get(t)) {
        return { ok: false, problem: `resultado diferente em t=${t.toFixed(2)}s dependendo do que foi desenhado antes (estado guardado fora da função?)`, msPerFrame: 0, maxOps };
      }
    }
  } catch (e) {
    return { ok: false, problem: (e as Error).message, msPerFrame: 0, maxOps };
  }
  return { ok: true, msPerFrame: (Date.now() - start) / (2 * n), maxOps: Math.round(maxOps) };
}
