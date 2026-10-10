import { describe, expect, it } from 'vitest';
import { snapPoint, snapRect, type SnapInput } from '../../src/editor/snap';
import { freeScale, resizeCursor, HANDLES, type ScaleStart } from '../../src/editor/freeScale';
import { normRect, polyTouchesRect } from '../../src/editor/marquee';
import { apply, invert, type Mat } from '../../src/render/geometry';

const base: SnapInput = { frame: { w: 1920, h: 1080 }, others: [], guides: { x: [], y: [] }, grid: null };
const box = (x: number, y: number, w = 200, h = 100) => ({ x, y, w, h });

describe('magnet: snapRect', () => {
  it('snaps the center of the box to the center of the frame', () => {
    const r = snapRect(box(857, 300), base, { zoom: 1 }); // center (957, 491) vs (960, 540)
    expect(r.dx).toBeCloseTo(3);
    expect(r.dy).toBe(0); // 49 px away: too far
    expect(r.lines.some((l) => l.orient === 'v' && l.pos === 960 && l.kind === 'frame')).toBe(true);
  });

  it('snaps edges to the frame edges', () => {
    expect(snapRect(box(4, 500), base, { zoom: 1 }).dx).toBeCloseTo(-4);
    expect(snapRect(box(1920 - 200 - 5, 500), base, { zoom: 1 }).dx).toBeCloseTo(5);
    expect(snapRect(box(500, 1080 - 100 + 3), base, { zoom: 1 }).dy).toBeCloseTo(-3);
  });

  it('snaps to the edges and centers of other layers', () => {
    const input = { ...base, others: [box(600, 300, 100, 100)] };
    expect(snapRect(box(402, 700), input, { zoom: 1 }).dx).toBeCloseTo(-2); // right edge 602 -> the other's left edge 600
    // center to center: other's center x = 650
    expect(snapRect(box(551, 900), input, { zoom: 1 }).dx).toBeCloseTo(-1);
  });

  it('snaps to the user guides', () => {
    const input = { ...base, guides: { x: [300], y: [700] } };
    const r = snapRect(box(297, 698), input, { zoom: 1 });
    expect(r.dx).toBeCloseTo(3);
    expect(r.dy).toBeCloseTo(2);
    expect(r.lines.filter((l) => l.kind === 'guide')).toHaveLength(2);
  });

  it('snaps to the grid only when it is on, and objects win over the grid', () => {
    expect(snapRect(box(97, 203), base, { zoom: 1 }).dx).toBe(0);
    const g = snapRect(box(97, 203), { ...base, grid: 40 }, { zoom: 1 });
    expect(g.dx).toBeCloseTo(3); // the center (197) is 3 px from the 200 line
    expect(g.dy).toBeCloseTo(-3); // 203 -> 200
  });

  it('the threshold is measured in screen px: it shrinks in world px as the zoom grows', () => {
    const input = { ...base, guides: { x: [500], y: [] } };
    // 4 world px away
    expect(snapRect(box(496, 0), input, { zoom: 1 }).dx).toBeCloseTo(4); // 4 screen px < 6
    expect(snapRect(box(496, 0), input, { zoom: 2 }).dx).toBe(0); // 8 screen px at 200 %: no snap
  });

  it('Alt/Ctrl (enabled: false) turns it off', () => {
    const r = snapRect(box(957 - 100, 540 - 50 + 2), base, { zoom: 1, enabled: false });
    expect(r).toEqual({ dx: 0, dy: 0, lines: [] });
  });

  it('equal gaps: a third box lands one gap away from the second', () => {
    const input = { ...base, others: [box(100, 400, 100, 100), box(300, 400, 100, 100)] }; // gap 100
    const r = snapRect(box(502, 410, 100, 80), input, { zoom: 1 }); // would sit at 500 (400 + 100)
    expect(r.dx).toBeCloseTo(-2);
    expect(r.lines.some((l) => l.kind === 'gap')).toBe(true);
  });
});

describe('magnet: snapPoint (resize handles)', () => {
  it('snaps only the axes the handle controls', () => {
    const input = { ...base, guides: { x: [1000], y: [600] } };
    const r = snapPoint([997, 598], { x: true, y: false }, input, { zoom: 1 }, box(0, 0));
    expect(r.dx).toBeCloseTo(3);
    expect(r.dy).toBe(0);
  });
});

describe('free scale', () => {
  const identity = (x: number, y: number, rot = 0, sx = 1, sy = 1): { m: Mat; st: ScaleStart } => {
    const rad = (rot * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
    const m: Mat = [c * sx, s * sx, -s * sy, c * sy, x, y];
    return { m, st: { box: { x: -50, y: -25, w: 100, h: 50 }, x, y, rotation: rot, scale: 1, scaleX: sx, scaleY: sy, inv: invert(m) } };
  };

  it('the right-edge handle changes only scaleX and keeps the left edge in place', () => {
    const { st } = identity(200, 100);
    const r = freeScale(st, { hx: 1, hy: 0 }, [350, 100], {}); // left edge at 150, new right edge at 350 -> width 200
    expect(r.scaleX).toBe(2);
    expect(r.scaleY).toBeUndefined();
    expect(r.scale).toBeUndefined();
    expect(r.x).toBeCloseTo(250); // 150 + 200 * 0.5
    expect(r.y).toBe(100);
  });

  it('a top-edge handle changes only scaleY', () => {
    const { st } = identity(200, 100);
    const r = freeScale(st, { hx: 0, hy: -1 }, [200, 50], {}); // bottom at 125, top 50 -> height 75
    expect(r.scaleY).toBe(1.5);
    expect(r.scaleX).toBeUndefined();
    expect(r.y).toBeCloseTo(87.5);
  });

  it('a corner is free (both factors) and Shift keeps the proportion through `scale`', () => {
    const { st } = identity(200, 100);
    const free = freeScale(st, { hx: 1, hy: 1 }, [350, 125 + 25], {});
    expect(free.scaleX).toBe(2);
    expect(free.scaleY).toBe(1.5);
    const prop = freeScale(st, { hx: 1, hy: 1 }, [350, 125 + 25], { proportional: true });
    expect(prop.scale).toBe(2);
    expect(prop.scaleX).toBeUndefined();
    expect(prop.fx).toBe(prop.fy);
  });

  it('Alt scales from the center (position stays)', () => {
    const { st } = identity(200, 100);
    const r = freeScale(st, { hx: 1, hy: 0 }, [300, 100], { fromCenter: true }); // half width 50 -> 100
    expect(r.scaleX).toBe(2);
    expect(r.x).toBeCloseTo(200);
  });

  it('with rotation the opposite edge stays put in the world', () => {
    const { m, st } = identity(300, 200, 30);
    const left = (mm: Mat) => apply(mm, -50, 0);
    const before = left(m);
    const target = apply(m, 150, 0); // drag the right handle to local x = 150 -> width 200
    const r = freeScale(st, { hx: 1, hy: 0 }, target, {});
    expect(r.scaleX).toBeCloseTo(2, 3);
    const rad = (30 * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
    const m2: Mat = [c * (r.scaleX ?? 1), s * (r.scaleX ?? 1), -s, c, r.x, r.y];
    const after = left(m2);
    expect(after[0]).toBeCloseTo(before[0], 1);
    expect(after[1]).toBeCloseTo(before[1], 1);
  });

  it('cursors follow the handle direction and the rotation', () => {
    expect(resizeCursor(HANDLES[5], 0)).toBe('ew-resize'); // right
    expect(resizeCursor(HANDLES[5], 90)).toBe('ns-resize');
    expect(resizeCursor(HANDLES[2], 0)).toBe('nwse-resize'); // bottom-right
    expect(resizeCursor(HANDLES[2], 90)).toBe('nesw-resize');
    expect(resizeCursor(HANDLES[4], 45)).toBe('nesw-resize'); // top at 45 deg
  });
});

describe('marquee', () => {
  const quad: [number, number][] = [[100, 100], [200, 100], [200, 200], [100, 200]];
  it('selects what the rectangle touches, not what is merely nearby', () => {
    expect(polyTouchesRect(quad, normRect([150, 150], [400, 400]))).toBe(true);
    expect(polyTouchesRect(quad, normRect([0, 0], [300, 300]))).toBe(true); // contains it
    expect(polyTouchesRect(quad, normRect([120, 120], [130, 130]))).toBe(true); // inside it
    expect(polyTouchesRect(quad, normRect([201, 0], [300, 300]))).toBe(false);
  });
  it('uses the real outline of a rotated layer, not its bounding box', () => {
    const diamond: [number, number][] = [[150, 100], [200, 150], [150, 200], [100, 150]];
    expect(polyTouchesRect(diamond, normRect([100, 100], [115, 115]))).toBe(false); // corner of the bbox, empty
    expect(polyTouchesRect(diamond, normRect([100, 100], [140, 140]))).toBe(true);
  });
});
