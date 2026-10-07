import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  bbox,
  ellipse,
  flatten,
  fromPoints,
  interpolatePaths,
  matchPaths,
  morphAt,
  prepareMorph,
  measurePath,
  parsePathData,
  parseSvg,
  parseTransform,
  pathLength,
  pathsLength,
  pointAt,
  polystar,
  puckerBloat,
  rect,
  repeater,
  roundCorners,
  segmentCount,
  segmentLengths,
  tangentAt,
  toPath2DCommands,
  trimPaths,
  twist,
  wigglePaths,
  zigZag,
  applyPoint,
  type BezierPath,
  type Vec2,
} from '../../src/vector';

const close = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);
const closePt = (a: Vec2, b: Vec2, tol = 1e-6) => {
  close(a[0], b[0], tol);
  close(a[1], b[1], tol);
};
/** Geometric fingerprint: points evenly spaced by arc length. */
const samples = (p: BezierPath, n = 32) => {
  const m = measurePath(p);
  return Array.from({ length: n }, (_, i) => pointAt(m, (m.length * i) / n));
};

describe('path primitives and measurement', () => {
  it('circle length ≈ 2πr and quarter segments', () => {
    const c = ellipse(200, 200);
    close(pathLength(c), 2 * Math.PI * 100, 2 * Math.PI * 100 * 3e-4);
    const segs = segmentLengths(c);
    expect(segs).toHaveLength(4);
    for (const s of segs) close(s, segs[0], 1e-9);
  });

  it('rect perimeter, rounded rect perimeter and AE vertex order', () => {
    const r = rect(100, 60);
    close(pathLength(r), 320, 1e-9);
    expect(r.vertices[0]).toEqual([50, -30]); // top-right, clockwise
    expect(r.vertices[1]).toEqual([50, 30]);
    const rr = rect(100, 60, 10);
    expect(rr.vertices).toHaveLength(8);
    close(pathLength(rr), 2 * (80 + 40) + 2 * Math.PI * 10, 0.02);
    expect(rect(100, 60, 999).vertices[0]).toEqual([50, 0]); // radius clamps to h/2
  });

  it('polystar star and polygon', () => {
    const s = polystar({ type: 'star', points: 5, outerRadius: 100, innerRadius: 40 });
    expect(s.vertices).toHaveLength(10);
    closePt(s.vertices[0], [0, -100]); // first point straight up
    close(Math.hypot(...s.vertices[1]), 40);
    const hex = polystar({ type: 'polygon', points: 6, outerRadius: 50, rotation: 30 });
    expect(hex.vertices).toHaveLength(6);
    close(pathLength(hex), 300, 1e-9); // side = radius for a hexagon
    const round = polystar({ type: 'polygon', points: 4, outerRadius: 50, outerRoundness: 100 });
    expect(round.outTangents[0][0]).toBeGreaterThan(0);
  });

  it('pointAt/tangentAt by length', () => {
    const line = fromPoints([[0, 0], [100, 0], [100, 50]]);
    closePt(pointAt(line, 120), [100, 20], 1e-9);
    closePt(tangentAt(line, 120), [0, 1]);
    const c = ellipse(200, 200);
    const L = pathLength(c);
    closePt(pointAt(c, 0), [0, -100]);
    closePt(pointAt(c, L / 4), [100, 0], 1e-6);
    closePt(pointAt(c, L / 2), [0, 100], 1e-6);
    closePt(pointAt(c, L / 8), [100 * Math.SQRT1_2, -100 * Math.SQRT1_2], 0.05);
    closePt(tangentAt(c, 0), [1, 0]);
    closePt(pointAt(c, L + L / 4), [100, 0], 1e-6); // closed paths wrap
  });

  it('bbox is exact for curves', () => {
    const b = bbox(ellipse(200, 100, [10, 20]))!;
    close(b.x, -90);
    close(b.y, -30);
    close(b.width, 200);
    close(b.height, 100);
    expect(bbox([])).toBeNull();
  });

  it('flatten and Path2D commands', () => {
    const r = rect(10, 10);
    expect(flatten(r)).toHaveLength(4);
    const cmds = toPath2DCommands([r, ellipse(10, 10)]);
    expect(cmds[0]).toEqual(['M', 5, -5]);
    expect(cmds.filter((c) => c[0] === 'Z')).toHaveLength(2);
    expect(cmds.filter((c) => c[0] === 'C')).toHaveLength(4);
    expect(cmds.filter((c) => c[0] === 'L')).toHaveLength(4);
  });
});

describe('trim paths', () => {
  const circle = ellipse(200, 200);

  it('0–50% of a circle is half its length, starting at the top', () => {
    const out = trimPaths([circle], { start: 0, end: 50 });
    expect(out).toHaveLength(1);
    expect(out[0].closed).toBe(false);
    close(pathLength(out[0]), pathLength(circle) / 2, 1e-6);
    closePt(out[0].vertices[0], [0, -100], 1e-9);
    closePt(out[0].vertices[out[0].vertices.length - 1], [0, 100], 1e-6);
  });

  it('cuts mid-segment exactly (points stay on the curve)', () => {
    const [p] = trimPaths([circle], { start: 10, end: 37 });
    close(pathLength(p), pathLength(circle) * 0.27, 1e-6);
    for (const q of samples(p, 16)) close(Math.hypot(q[0], q[1]), 100, 0.03);
  });

  it('offset wraps across the start of a closed path into one piece', () => {
    const out = trimPaths([circle], { start: 0, end: 50, offset: 270 }); // 75% → 125%
    expect(out).toHaveLength(1);
    close(pathLength(out[0]), pathLength(circle) / 2, 1e-6);
    closePt(out[0].vertices[0], [-100, 0], 1e-6);
  });

  it('open paths wrap into two pieces', () => {
    const line = fromPoints([[0, 0], [100, 0]]);
    const out = trimPaths([line], { start: 0, end: 50, offset: 270 });
    expect(out).toHaveLength(2);
    close(pathsLength(out), 50, 1e-9);
  });

  it('start > end swaps, full range keeps the closed path, empty range removes it', () => {
    close(pathLength(trimPaths([circle], { start: 75, end: 25 })[0]), pathLength(circle) / 2, 1e-6);
    const full = trimPaths([circle], { start: 0, end: 100, offset: 45 });
    expect(full[0].closed).toBe(true);
    expect(trimPaths([circle], { start: 30, end: 30 })).toEqual([]);
  });

  it('individual vs simultaneous', () => {
    const a = fromPoints([[0, 0], [100, 0]]);
    const b = fromPoints([[0, 10], [300, 10]]);
    const sim = trimPaths([a, b], { end: 50 });
    expect(sim).toHaveLength(2);
    close(pathLength(sim[0]), 50);
    close(pathLength(sim[1]), 150);
    const seq = trimPaths([a, b], { end: 50, mode: 'individual' }); // 200 of 400 total
    expect(seq).toHaveLength(2);
    close(pathLength(seq[0]), 100);
    close(pathLength(seq[1]), 100);
    const tail = trimPaths([a, b], { start: 50, mode: 'individual' });
    expect(tail).toHaveLength(1);
    close(pathLength(tail[0]), 200);
    closePt(tail[0].vertices[0], [100, 10]);
  });
});

describe('operators', () => {
  it('round corners turns a 4-vertex square into 8 vertices with arcs', () => {
    const [r] = roundCorners([rect(100, 100)], 10);
    expect(r.vertices).toHaveLength(8);
    close(pathLength(r), 4 * 80 + 2 * Math.PI * 10, 0.05);
    // smooth curves are untouched
    expect(roundCorners([ellipse(10, 10)], 5)[0].vertices).toHaveLength(4);
  });

  it('pucker & bloat moves vertices toward/away from the centroid', () => {
    const sq = rect(100, 100);
    const [b] = puckerBloat([sq], 50);
    closePt(b.vertices[0], [25, -25]);
    expect(Math.hypot(...b.outTangents[0])).toBeGreaterThan(0);
    const [pk] = puckerBloat([sq], -50);
    closePt(pk.vertices[0], [75, -75]);
  });

  it('twist keeps the outermost points and rotates inner ones', () => {
    const star = polystar({ type: 'star', points: 5, outerRadius: 100, innerRadius: 40 });
    const [t] = twist([star], { angle: 90, detail: 1 });
    closePt(t.vertices[0], star.vertices[0], 1e-9);
    const inner = t.vertices[1];
    close(Math.hypot(...inner), 40, 1e-9);
    expect(dist2(inner, star.vertices[1])).toBeGreaterThan(1);
  });

  it('zig zag adds ridges per segment, alternating sides', () => {
    const line = fromPoints([[0, 0], [100, 0]]);
    const [z] = zigZag([line], { size: 10, ridges: 4 });
    expect(z.vertices).toHaveLength(6);
    expect(z.vertices.map((v) => Math.round(v[1]))).toEqual([10, -10, 10, -10, 10, -10]);
    expect(z.vertices.map((v) => Math.round(v[0]))).toEqual([0, 20, 40, 60, 80, 100]);
    const [zs] = zigZag([line], { size: 10, ridges: 4, points: 'smooth' });
    expect(zs.outTangents[1][0]).toBeGreaterThan(0);
    const [zc] = zigZag([ellipse(100, 100)], { size: 5, ridges: 3 });
    expect(zc.vertices).toHaveLength(16);
    expect(zc.closed).toBe(true);
  });

  it('wiggle paths is deterministic, seeded and animated', () => {
    const base = [ellipse(200, 200)];
    const o = { size: 20, detail: 2, seed: 7, time: 1.3, speed: 2 };
    const a = wigglePaths(base, o);
    expect(wigglePaths(base, o)).toEqual(a);
    expect(a[0].vertices).toHaveLength(12);
    expect(wigglePaths(base, { ...o, seed: 8 })).not.toEqual(a);
    expect(wigglePaths(base, { ...o, time: 1.4 })).not.toEqual(a);
    const moved = a[0].vertices.map((v, i) => dist2(v, wigglePaths(base, { ...o, size: 0 })[0].vertices[i]));
    expect(Math.max(...moved)).toBeGreaterThan(0.1);
    expect(Math.max(...moved)).toBeLessThanOrEqual(20 * Math.SQRT2 + 1e-9);
    // correlation 100% → all vertices move by the same vector
    const c = wigglePaths(base, { ...o, correlation: 100 })[0];
    const s = wigglePaths(base, { ...o, size: 0 })[0];
    const d0 = [c.vertices[0][0] - s.vertices[0][0], c.vertices[0][1] - s.vertices[0][1]];
    c.vertices.forEach((v, i) => closePt([v[0] - s.vertices[i][0], v[1] - s.vertices[i][1]], d0 as Vec2, 1e-9));
  });

  it('repeater builds cumulative matrices and interpolated opacity', () => {
    const src = [rect(10, 10)];
    const copies = repeater(src, {
      copies: 3,
      transform: { position: [100, 0], rotation: 90, scale: 0.5 },
      startOpacity: 1,
      endOpacity: 0,
      composite: 'above',
    });
    expect(copies.map((c) => c.index)).toEqual([0, 1, 2]);
    expect(copies.map((c) => c.opacity)).toEqual([1, 0.5, 0]);
    expect(copies[0].matrix).toEqual([1, 0, 0, 1, 0, 0]);
    // copy 1: scale .5, rotate 90°, then translate (100,0)
    closePt(applyPoint(copies[1].matrix, [10, 0]), [100, 5]);
    // copy 2 = step∘step: (10,0) → (100,5) → rotate+scale → (-2.5, 50) → +(100,0)
    closePt(applyPoint(copies[2].matrix, [10, 0]), [97.5, 50]);
    closePt(copies[2].paths[0].vertices[0], applyPoint(copies[2].matrix, src[0].vertices[0]));
    // default composite "below": drawn back to front, original last (on top)
    const below = repeater(src, { copies: 3 });
    expect(below.map((c) => c.index)).toEqual([2, 1, 0]);
    // fractional offset shifts every copy by part of a step
    const off = repeater(src, { copies: 1, offset: 0.5, transform: { position: [100, 0] } });
    closePt(applyPoint(off[0].matrix, [0, 0]), [50, 0]);
    // anchor: rotation around (10,0)
    const anc = repeater(src, { copies: 2, composite: 'above', transform: { anchor: [10, 0], rotation: 180 } });
    closePt(applyPoint(anc[1].matrix, [0, 0]), [20, 0]);
  });
});

describe('morph', () => {
  const rr = rect(200, 200, 40);
  const circle = ellipse(160, 160, [5, 5]);
  const check = fromPoints([[-60, 0], [-20, 40], [70, -50]]);

  it('t=0 and t=1 return the source shapes', () => {
    expect(interpolatePaths(rr, circle, 0)).toEqual(rr);
    expect(interpolatePaths(rr, circle, 1)).toEqual(circle);
    expect(interpolatePaths([rr], [circle, check], 1)).toEqual([circle, check]);
  });

  it('matching preserves geometry, equalises vertex counts and aligns the start', () => {
    const { from, to } = matchPaths(rr, circle);
    expect(from.vertices).toHaveLength(to.vertices.length);
    expect(to.vertices).toHaveLength(12); // union of 8 + 4 arc-length positions
    close(pathLength(to), pathLength(circle), 1e-6);
    const ref = samples(circle, 16);
    for (const q of samples(to, 16)) expect(Math.min(...ref.map((r) => dist2(q, r)))).toBeLessThan(15);
    // start points face the same direction from each shape's center
    const angA = Math.atan2(from.vertices[0][1], from.vertices[0][0]);
    const angB = Math.atan2(to.vertices[0][1] - 5, to.vertices[0][0] - 5);
    expect(Math.abs(angA - angB)).toBeLessThan((3 * Math.PI) / 180);
  });

  it('symmetric shapes stay symmetric mid-morph', () => {
    const mid = interpolatePaths(rect(200, 200, 40), ellipse(160, 160), 0.5);
    const b = bbox(mid)!;
    close(b.width, b.height, 0.05);
    close(b.x + b.width / 2, 0, 0.05);
    close(b.y + b.height / 2, 0, 0.05);
    // mirror test: every sample has a mirrored counterpart
    const pts = samples(mid, 48);
    for (const q of pts) expect(Math.min(...pts.map((r) => dist2([-q[0], q[1]], r)))).toBeLessThan(2.5);
  });

  it('intermediate shapes are continuous and in between', () => {
    const near0 = interpolatePaths(rr, circle, 1e-6);
    const pts = samples(near0, 64);
    const ref = samples(rr, 64);
    for (const q of pts) expect(Math.min(...ref.map((r) => dist2(q, r)))).toBeLessThan(0.5 + 1e-3);
    const mid = interpolatePaths(rr, circle, 0.5);
    const b = bbox(mid)!;
    expect(b.width).toBeGreaterThan(160);
    expect(b.width).toBeLessThan(200);
  });

  it('index mode keeps vertex-to-vertex correspondence like After Effects', () => {
    const sq = fromPoints([[-50, -50], [50, -50], [50, 50], [-50, 50]], { closed: true });
    const diamond = fromPoints([[0, -70], [70, 0], [0, 70], [-70, 0]], { closed: true });
    const idx = morphAt(prepareMorph([sq], [diamond], { mode: 'index' }), 0.5)[0];
    expect(idx.vertices).toHaveLength(4);
    closePt(idx.vertices[0], [-25, -60]);
    // different vertex counts fall back to arc-length matching
    expect(prepareMorph([sq], [polystar({ type: 'star', points: 5, outerRadius: 50 })], { mode: 'index' })[0].from.vertices.length).toBeGreaterThan(4);
  });

  it('closed → open (circle → check) and unmatched paths shrink to their centroid', () => {
    const { from, to } = matchPaths(circle, check);
    expect(from.closed).toBe(false);
    expect(from.vertices).toHaveLength(to.vertices.length);
    const mid = interpolatePaths([circle, rr], [check], 0.999999);
    expect(mid).toHaveLength(2);
    expect(bbox(mid[1])!.width).toBeLessThan(0.01);
  });
});

describe('svg', () => {
  it('parses absolute/relative commands and implicit repeats', () => {
    const [p] = parsePathData('M10 10 h20 v20 H10 z');
    expect(p.closed).toBe(true);
    expect(p.vertices).toEqual([[10, 10], [30, 10], [30, 30], [10, 30]]);
    const [q] = parsePathData('m10,10 20,0 0,20');
    expect(q.vertices).toEqual([[10, 10], [30, 10], [30, 30]]);
    const [r] = parsePathData('M0-1.5.5 1e1,2');
    expect(r.vertices).toEqual([[0, -1.5], [0.5, 10]]); // dangling ',2' stops parsing like a browser
  });

  it('cubic, smooth and quadratic commands', () => {
    const [p] = parsePathData('M0 0 C10 0 20 10 20 20 S30 40 40 40');
    expect(p.vertices).toEqual([[0, 0], [20, 20], [40, 40]]);
    expect(p.outTangents[0]).toEqual([10, 0]);
    expect(p.inTangents[1]).toEqual([0, -10]);
    expect(p.outTangents[1]).toEqual([0, 10]); // reflection of previous c2
    expect(p.inTangents[2]).toEqual([-10, 0]);
    const [q] = parsePathData('M0 0 Q 30 30 60 0 t 60 0');
    expect(q.vertices).toEqual([[0, 0], [60, 0], [120, 0]]);
    closePt(q.outTangents[0], [20, 20]);
    closePt(q.outTangents[1], [20, -20]); // reflected control (90,-30)
  });

  it('arcs become cubics on the true circle', () => {
    const [p] = parsePathData('M 0 0 a 50 50 0 0 1 100 0');
    const last = p.vertices[p.vertices.length - 1];
    closePt(last, [100, 0], 1e-9);
    close(pathLength(p), Math.PI * 50, Math.PI * 50 * 3e-4);
    for (const q of samples(p, 12)) close(Math.hypot(q[0] - 50, q[1]), 50, 0.05);
    // sweep 1 from (0,0) to (100,0) goes through negative y (clockwise on screen)
    expect(bbox(p)!.y).toBeLessThan(-49);
    // large arc + flags without separators
    const [f] = parsePathData('M0 0a50 50 0 1150 50');
    expect(pathLength(f)).toBeGreaterThan(Math.PI * 50);
    // radius too small is scaled up
    const [s] = parsePathData('M0 0 A1 1 0 0 1 100 0');
    close(pathLength(s), Math.PI * 50, 0.05);
  });

  it('closing on the start point folds the duplicate vertex', () => {
    const [p] = parsePathData('M0 0 C10 0 10 10 0 10 C-10 10 -10 0 0 0 Z');
    expect(p.vertices).toHaveLength(2);
    expect(segmentCount(p)).toBe(2);
    expect(p.inTangents[0]).toEqual([-10, 0]);
    const two = parsePathData('M0 0 L10 0 L10 10 Z M20 20 L30 20 L30 30 z m5 5 l1 1');
    expect(two).toHaveLength(3);
    expect(two[2].vertices[0]).toEqual([25, 25]); // relative after z starts from subpath start
  });

  it('transform lists compose left to right', () => {
    const m = parseTransform('translate(10 20) rotate(90) scale(2)');
    closePt(applyPoint(m, [1, 0]), [10, 22]);
    const r = parseTransform('rotate(180 5 5)');
    closePt(applyPoint(r, [0, 0]), [10, 10]);
  });

  it('reads shapes, styles and group transforms', () => {
    const doc = parseSvg(`<?xml version="1.0"?>
      <!-- comment -->
      <svg width="200" height="100" viewBox="0 0 100 50" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs>
        <g transform="translate(10,0)" opacity="0.5" fill="#f00">
          <rect id="r" x="0" y="0" width="20" height="10" rx="2" stroke="blue" stroke-width="2"/>
          <circle cx="50" cy="25" r="10" style="fill:#00ff00;fill-opacity:.5"/>
          <g transform="scale(2)"><polygon points="0,0 5,0 5,5" stroke="#000" opacity="0.5"/></g>
        </g>
        <line x1="0" y1="0" x2="10" y2="10" stroke="#333"/>
        <text>skip me</text>
      </svg>`);
    expect(doc.viewBox).toEqual([0, 0, 100, 50]);
    expect(doc.width).toBe(200);
    expect(doc.shapes.map((s) => s.tag)).toEqual(['rect', 'circle', 'polygon', 'line']);
    const [r, c, poly, line] = doc.shapes;
    expect(r.id).toBe('r');
    expect(r.fill).toBe('#f00');
    expect(r.stroke).toBe('blue');
    expect(r.opacity).toBe(0.5);
    expect(bbox(r.paths)!.x).toBe(10);
    expect(c.fill).toBe('#00ff00');
    expect(c.fillOpacity).toBe(0.5);
    closePt([bbox(c.paths)!.x, bbox(c.paths)!.y], [50, 15]);
    expect(poly.opacity).toBe(0.25);
    expect(poly.strokeWidth).toBe(2);
    expect(poly.paths[0].vertices[1]).toEqual([20, 0]);
    expect(line.fill).toBeNull();
    expect(line.stroke).toBe('#333');
    expect(doc.skipped).toEqual(['text']);
  });

  it('imports the Figma logo exports', () => {
    const dir = 'C:/Users/desen/AppData/Local/Temp/claude/d--Motionlabs/e3a88c54-d3e4-4801-8bed-fea0fe6af172/scratchpad/figma2';
    for (const [file, count] of [['logo-tree.svg', 7], ['logo-full.svg', 12]] as const) {
      const path = `${dir}/${file}`;
      if (!existsSync(path)) continue; // machine-local fixture
      const doc = parseSvg(readFileSync(path, 'utf8'));
      expect(doc.shapes).toHaveLength(count);
      const b = bbox(doc.shapes.flatMap((s) => s.paths))!;
      const [, , w, h] = doc.viewBox!;
      expect(b.x).toBeGreaterThan(-1);
      expect(b.y).toBeGreaterThan(-1);
      expect(b.x + b.width).toBeLessThan(w + 1);
      expect(b.y + b.height).toBeLessThan(h + 1);
      expect(b.width).toBeGreaterThan(w * 0.9);
      for (const s of doc.shapes) {
        expect(s.fill).toBe('#2F4C34');
        for (const p of s.paths) expect(p.closed).toBe(true);
      }
    }
  });
});

function dist2(a: Vec2, b: Vec2) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
