/**
 * How a built-in procedural moves over time, for the lint's pacing (params already resolved with their defaults):
 * phases `[from, to, weight]` in procedural seconds, where `weight` is how much of the procedural's box changes
 * (1 = the whole thing animates; 0.15 = a thin line drawing across it). Outside every phase the drawing is still.
 * A chart that has finished drawing is a still picture, and its last accents (a trend line, a 6% pulse) are too small
 * to keep a frame alive (QA wave 4 — the blind evaluator saw holds the lint missed).
 * Procedurals not listed here animate fully for as long as they play. Keep each formula in step with its draw code.
 */
type Params = Record<string, unknown>;
export type Phase = [from: number, to: number, weight: number];
const n = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const count = (v: unknown) => (Array.isArray(v) && v.length ? v.length : 1);

/** the expoOut the counter counts with reaches 97% of the value at 49% of its duration: after that it barely changes */
const EXPO_OUT_97 = 0.493;

export const PROCEDURAL_PHASES: Record<string, (p: Params) => Phase[]> = {
  // charts.ts counter: counts over delay → delay + duration (expoOut), then an optional 0.35 s pulse of 6%
  'chart.counter': (p) => {
    const a = n(p.delay);
    const d = n(p.duration);
    const out: Phase[] = [[a, a + d * EXPO_OUT_97, 1], [a + d * EXPO_OUT_97, a + d, 0.1]];
    if (p.pop) out.push([a + d, a + d + 0.35, 0.12]);
    return out;
  },
  // charts.ts bars: staggered growth, then baseline (0.5 s; the trend starts 0.3 s in), trend (0.7 s), end pill (0.4 s)
  'chart.bars': (p) => {
    const bars = count(p.values);
    const barsEnd = n(p.delay) + Math.max(0, bars - 1) * n(p.stagger) + n(p.grow);
    const out: Phase[] = [[n(p.delay), barsEnd, 1]];
    let t = barsEnd;
    if (n(p.baseline)) {
      out.push([t, t + 0.5, 0.02]); // a dashed line across: a sliver of the box
      t += 0.3;
    }
    if (p.trend && bars > 1) {
      out.push([t, t + 0.7, 0.02]); // a thin line drawing across
      t += 0.7;
    }
    if (String(p.endLabel ?? '').trim()) out.push([t + 0.05, t + 0.4, 0.4]);
    return out;
  },
  // charts.ts line: drawn over delay → delay + draw (a line: part of the box)
  'chart.line': (p) => [[n(p.delay), n(p.delay) + n(p.draw), 0.6]],
  // charts.ts pie: slices grow one after the other
  'chart.pie': (p) => [[0, Math.max(0, count(p.values) - 1) * n(p.stagger) + n(p.grow), 1]],
};

/** when the procedural stops changing at all (the end of its last phase) */
export const PROCEDURAL_SETTLE: Record<string, (p: Params) => number> = Object.fromEntries(
  Object.entries(PROCEDURAL_PHASES).map(([fn, phases]) => [fn, (p: Params) => Math.max(0, ...phases(p).map((x) => x[1]))]),
);
