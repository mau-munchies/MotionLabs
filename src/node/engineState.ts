/**
 * Light state shared with the render engine, WITHOUT loading it: engine.ts pulls Playwright, Express and the server
 * (and Vite in dev), which costs seconds per process. The CLI and `motionlabs/node` check this instead of importing
 * the engine, so commands and scripts that never render never pay for it.
 */

/** Engine work in progress (renders, stills): `motionlabs run` waits for it before shutting the engine down. */
export const engineWork = { inflight: 0, lastEnded: 0 };

/**
 * Counts `work` as engine work from its very first moment — before the engine module is even imported — so
 * `motionlabs run` never mistakes a render that is still loading the engine for no work at all.
 */
export async function engineCall<T>(work: () => Promise<T>): Promise<T> {
  engineWork.inflight++;
  try {
    return await work();
  } finally {
    engineWork.inflight--;
    engineWork.lastEnded = Date.now();
  }
}

/** set by engine.ts when it is first imported */
export const engineState = { loaded: false };

/** Stops the engine only if something loaded it (no import otherwise). */
export async function stopEngineIfLoaded(): Promise<void> {
  if (!engineState.loaded) return;
  const { stopEngine } = await import('./engine');
  await stopEngine();
}

/** Stills/contact-sheet options (shared by the engine and its lazy wrappers). */
export interface StillsOptions {
  /** explicit times in seconds */
  times?: number[];
  /** or: one frame every N seconds (default 0.5) */
  every?: number;
  /** columns of the contact sheet (default: 6) */
  columns?: number;
  /** width of each thumbnail in px (default 270) */
  thumbWidth?: number;
  /** a strip around each cut: −0,3 s to +0,5 s every 0,1 s of every scene start after 0 (ignores `every` and `times`) */
  cuts?: boolean;
}

/**
 * Times of a contact sheet: explicit times (clamped to the video), a strip around each cut (`cuts`, from `sceneStarts`)
 * or one every N s (default 0.5), at most 200.
 */
export function stillTimes(durationSec: number, fps: number, opts: StillsOptions, sceneStarts: number[] = []): number[] {
  const last = durationSec - 1 / fps;
  if (opts.cuts) {
    const seen = new Set<number>();
    const out: number[] = [];
    for (const start of sceneStarts) {
      if (!(start > 1e-9)) continue;
      for (let k = -3; k <= 5; k++) {
        const frame = Math.round(Math.min(Math.max(0, start + k * 0.1), last) * fps);
        if (seen.has(frame)) continue;
        seen.add(frame);
        out.push(frame / fps);
      }
    }
    if (out.length) return out.slice(0, 200);
  }
  if (opts.times?.length) return opts.times.map((t) => Math.min(Math.max(0, t), last));
  const every = opts.every && opts.every > 0 ? opts.every : 0.5;
  const out: number[] = [];
  for (let t = 0; t < durationSec - 1e-9; t += every) out.push(Math.round(t * fps) / fps);
  return out.slice(0, 200);
}

/** The warning lines for the thumbnails of a sheet that came out one flat colour (one line per colour). */
export function uniformNotes(uniform: { time: number; color: string }[]): string[] {
  const byColor = new Map<string, number[]>();
  for (const u of uniform) byColor.set(u.color, [...(byColor.get(u.color) ?? []), u.time]);
  return [...byColor].map(
    ([color, ts]) => `Quadro quase uniforme (${color}) em ${ts.map((t) => t.toFixed(2)).join(', ')} s: buraco ou pico de cobertura? Confira; se for buraco, traga conteúdo para esse instante.`,
  );
}
