// Beat grid math shared by the editor (timeline lines, magnetic snap). Pure and browser-safe.
import type { Project } from '../model/schema';

type Grid = NonNullable<Project['settings']['beat']>;

/** Beat/bar line times inside [0, total]; beats are skipped when closer than `minPx` at `pps` px/s. */
export function beatLines(grid: Grid | undefined, total: number, pps: number, minPx = 6): { t: number; bar: boolean }[] {
  const out: { t: number; bar: boolean }[] = [];
  if (!grid || !(grid.bpm > 0)) return out;
  const period = 60 / grid.bpm;
  const per = grid.beatsPerBar ?? 4;
  const offset = grid.offset ?? 0;
  const showBeats = period * pps >= minPx;
  if (period * pps * per < 4) return out;
  for (let n = Math.ceil(-offset / period); offset + n * period <= total + 1e-6 && out.length < 4000; n++) {
    const bar = ((n % per) + per) % per === 0;
    if (bar || showBeats) out.push({ t: offset + n * period, bar });
  }
  return out;
}

/**
 * Snaps a time edited in the timeline. `t` is relative to `base` (absolute project time of its origin, e.g.
 * scene start + layer start for keyframes). With the beat magnet on and a grid, a beat within `magnetPx` wins;
 * otherwise the time snaps to the frame.
 */
export function snapTime(t: number, base: number, project: Pick<Project, 'settings'>, magnet: boolean, pps: number, magnetPx = 8): number {
  const grid = project.settings.beat;
  if (magnet && grid && grid.bpm > 0) {
    const period = 60 / grid.bpm;
    const offset = grid.offset ?? 0;
    const abs = base + t;
    const b = offset + Math.round((abs - offset) / period) * period;
    if (Math.abs(b - abs) * pps <= magnetPx) return b - base;
  }
  const fps = project.settings.fps;
  return Math.round(t * fps) / fps;
}
