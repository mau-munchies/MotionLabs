/**
 * Magnet ("Ímã") of the stage: pure geometry, no React. While a layer is moved or resized its edges and center snap to
 * the frame, to the other layers, to the user's guides and (grid on) to the grid, within a threshold measured in SCREEN
 * px (so it feels the same at any zoom). Equal gaps between three objects snap too.
 * Everything here is in project px; the caller converts the pointer and draws `lines` in accent color.
 */
export interface Rect { x: number; y: number; w: number; h: number }

/** a snap line to draw: orient 'v' = vertical line at x=pos spanning y lo..hi; 'h' = horizontal line at y=pos spanning x lo..hi */
export interface SnapLine { orient: 'v' | 'h'; pos: number; lo: number; hi: number; kind: 'edge' | 'center' | 'frame' | 'guide' | 'grid' | 'gap' }

export interface SnapInput {
  frame: { w: number; h: number };
  /** the other layers' bounds (visible now; never the ones being moved) */
  others: Rect[];
  guides: { x: number[]; y: number[] };
  /** grid spacing in project px, or null when the grid is off */
  grid: number | null;
}

export interface SnapOpts {
  /** screen px per project px */
  zoom: number;
  /** threshold in screen px (default 6) */
  threshold?: number;
  /** false (Alt/Ctrl held, or the magnet off) = nothing snaps */
  enabled?: boolean;
}

export interface SnapResult { dx: number; dy: number; lines: SnapLine[] }

export const SNAP_PX = 6;

type Axis = 'x' | 'y';
interface Target { pos: number; lo: number; hi: number; kind: SnapLine['kind']; prio: number }
interface Cand { d: number; prio: number; lines: (rect: Rect) => SnapLine[] }

const lo = (r: Rect, a: Axis) => (a === 'x' ? r.x : r.y);
const len = (r: Rect, a: Axis) => (a === 'x' ? r.w : r.h);
const clo = (r: Rect, a: Axis) => (a === 'x' ? r.y : r.x);
const clen = (r: Rect, a: Axis) => (a === 'x' ? r.h : r.w);
const mk = (a: Axis, pos: number, from: number, to: number, kind: SnapLine['kind']): SnapLine => ({ orient: a === 'x' ? 'v' : 'h', pos, lo: from, hi: to, kind });

/** the lines (positions along `a`) other things offer to snap to */
function targetsOf(a: Axis, input: SnapInput): Target[] {
  const out: Target[] = [];
  const size = a === 'x' ? input.frame.w : input.frame.h;
  const cross = a === 'x' ? input.frame.h : input.frame.w;
  for (const p of [0, size / 2, size]) out.push({ pos: p, lo: 0, hi: cross, kind: 'frame', prio: 0 });
  for (const g of input.guides[a]) out.push({ pos: g, lo: 0, hi: cross, kind: 'guide', prio: 0 });
  for (const r of input.others) {
    const from = clo(r, a), to = clo(r, a) + clen(r, a);
    out.push({ pos: lo(r, a), lo: from, hi: to, kind: 'edge', prio: 0 });
    out.push({ pos: lo(r, a) + len(r, a) / 2, lo: from, hi: to, kind: 'center', prio: 0 });
    out.push({ pos: lo(r, a) + len(r, a), lo: from, hi: to, kind: 'edge', prio: 0 });
  }
  return out;
}

/** equal-gap candidates along axis `a` for the moving rect `m` (others that overlap it on the cross axis) */
function gapCands(a: Axis, m: Rect, input: SnapInput): Cand[] {
  const c0 = clo(m, a), c1 = c0 + clen(m, a);
  const row = input.others.filter((o) => clo(o, a) < c1 && clo(o, a) + clen(o, a) > c0).sort((p, q) => lo(p, a) - lo(q, a));
  const out: Cand[] = [];
  const m0 = lo(m, a), m1 = m0 + len(m, a);
  const crossMid = (c0 + c1) / 2;
  const seg = (from: number, to: number) => mk(a, crossMid, from, to, 'gap');
  const end = (r: Rect) => lo(r, a) + len(r, a);
  // two to the left of the mover: A B m  -> m.lo = B.hi + gap(A,B)
  for (let i = 0; i + 1 < row.length; i++) {
    const A = row[i], B = row[i + 1];
    const gap = lo(B, a) - end(A);
    if (gap <= 0) continue;
    if (end(B) <= m0) { // B is left of the mover
      const t = end(B) + gap;
      out.push({ d: t - m0, prio: 1, lines: () => [seg(end(A), lo(B, a)), seg(end(B), t)] });
    }
    if (lo(A, a) >= m1) { // A is right of the mover: m A B -> m.hi = A.lo - gap
      const t = lo(A, a) - gap;
      out.push({ d: t - m1, prio: 1, lines: () => [seg(t, lo(A, a)), seg(end(A), lo(B, a))] });
    }
  }
  // between two: A m B -> equal gaps
  const left = row.filter((o) => end(o) <= m0).pop();
  const right = row.find((o) => lo(o, a) >= m1);
  if (left && right && left !== right && end(left) <= lo(right, a)) {
    const t = (end(left) + lo(right, a) - len(m, a)) / 2;
    out.push({ d: t - m0, prio: 1, lines: () => [seg(end(left), t), seg(t + len(m, a), lo(right, a))] });
  }
  return out;
}

function gridCands(a: Axis, values: number[], m: Rect, input: SnapInput): Cand[] {
  const g = input.grid;
  if (!g || g <= 0) return [];
  return values.map((v) => {
    const t = Math.round(v / g) * g;
    return { d: t - v, prio: 2, lines: (r: Rect) => [mk(a, t, clo(r, a), clo(r, a) + clen(r, a), 'grid')] };
  });
}

/** best candidate within `thr` (world px) and every line that agrees with it */
function pick(cands: Cand[], thr: number): { d: number; cands: Cand[] } | null {
  const near = cands.filter((c) => Math.abs(c.d) <= thr);
  if (!near.length) return null;
  const pool = near.some((c) => c.prio < 2) ? near.filter((c) => c.prio < 2) : near;
  const best = pool.reduce((b, c) => (Math.abs(c.d) < Math.abs(b.d) - 1e-9 ? c : b));
  return { d: best.d, cands: pool.filter((c) => Math.abs(c.d - best.d) < 0.01) };
}

function edgeCands(a: Axis, values: number[], input: SnapInput, spanOf: (v: number) => [number, number]): Cand[] {
  const ts = targetsOf(a, input);
  const out: Cand[] = [];
  for (const v of values) {
    for (const t of ts) {
      out.push({
        d: t.pos - v,
        prio: t.prio,
        lines: (r) => {
          if (t.kind === 'frame' || t.kind === 'guide') return [mk(a, t.pos, Math.min(t.lo, clo(r, a)), Math.max(t.hi, clo(r, a) + clen(r, a)), t.kind)];
          const [from, to] = spanOf(v);
          return [mk(a, t.pos, Math.min(t.lo, from), Math.max(t.hi, to), t.kind)];
        },
      });
    }
  }
  return out;
}

/** snaps a moving rectangle: returns the offset to add to it (0 on an axis that found nothing) and the lines to draw */
export function snapRect(m: Rect, input: SnapInput, opts: SnapOpts): SnapResult {
  if (opts.enabled === false) return { dx: 0, dy: 0, lines: [] };
  const thr = (opts.threshold ?? SNAP_PX) / Math.max(1e-6, opts.zoom);
  const res: { d: number; cands: Cand[] }[] = [];
  for (const a of ['x', 'y'] as const) {
    const vals = [lo(m, a), lo(m, a) + len(m, a) / 2, lo(m, a) + len(m, a)];
    const cands = [
      ...edgeCands(a, vals, input, () => [clo(m, a), clo(m, a) + clen(m, a)]),
      ...gapCands(a, m, input),
      ...gridCands(a, vals, m, input),
    ];
    res.push(pick(cands, thr) ?? { d: 0, cands: [] });
  }
  const out: Rect = { x: m.x + res[0].d, y: m.y + res[1].d, w: m.w, h: m.h };
  const lines = [...res[0].cands, ...res[1].cands].flatMap((c) => c.lines(out));
  return { dx: res[0].d, dy: res[1].d, lines };
}

/**
 * Snaps a dragged POINT (a resize handle) on the axes it controls; `axes.x`/`axes.y` say which coordinates the handle moves.
 * Returns the offset to add to the point.
 */
export function snapPoint(p: [number, number], axes: { x: boolean; y: boolean }, input: SnapInput, opts: SnapOpts, span: Rect): SnapResult {
  if (opts.enabled === false) return { dx: 0, dy: 0, lines: [] };
  const thr = (opts.threshold ?? SNAP_PX) / Math.max(1e-6, opts.zoom);
  const res: { d: number; cands: Cand[] }[] = [];
  for (const a of ['x', 'y'] as const) {
    if (!axes[a]) { res.push({ d: 0, cands: [] }); continue; }
    const v = a === 'x' ? p[0] : p[1];
    const cands = [...edgeCands(a, [v], input, () => [clo(span, a), clo(span, a) + clen(span, a)]), ...gridCands(a, [v], span, input)];
    res.push(pick(cands, thr) ?? { d: 0, cands: [] });
  }
  const out: Rect = { x: span.x + (axes.x ? res[0].d : 0), y: span.y + (axes.y ? res[1].d : 0), w: span.w, h: span.h };
  return { dx: res[0].d, dy: res[1].d, lines: [...res[0].cands, ...res[1].cands].flatMap((c) => c.lines(out)) };
}
