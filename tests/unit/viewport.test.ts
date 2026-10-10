import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM, MIN_ZOOM, backingScale, fitView, gridSpacing, panBy, rectView, resolveView, rulerSteps, rulerTicks, safeAreas,
  sanitizeGuides, screenToWorld, wheelFactor, worldToScreen, zoomAt, zoomTo, type View,
} from '../../src/editor/viewport';

const V: View = { zoom: 2, panX: -120.5, panY: 33, fit: false };

describe('viewport math', () => {
  it('screen <-> world round trip with any zoom and pan', () => {
    for (const v of [V, { zoom: 0.37, panX: 400, panY: -90, fit: false }, { zoom: 8, panX: -5000, panY: -9000, fit: false }]) {
      for (const p of [[0, 0], [540, 960], [-30, 1e4]] as [number, number][]) {
        const back = screenToWorld(v, worldToScreen(v, p));
        expect(back[0]).toBeCloseTo(p[0], 6);
        expect(back[1]).toBeCloseTo(p[1], 6);
      }
    }
  });

  it('zoomAt keeps the world point under the cursor fixed', () => {
    const cursor: [number, number] = [313, 207];
    const before = screenToWorld(V, cursor);
    for (const f of [1.25, 0.8, 3, 0.2]) {
      const z = zoomAt(V, cursor, f);
      const after = screenToWorld(z, cursor);
      expect(after[0]).toBeCloseTo(before[0], 6);
      expect(after[1]).toBeCloseTo(before[1], 6);
      expect(z.fit).toBe(false);
    }
  });

  it('zoom is limited to 10 %..800 % and the point stays fixed at the limit', () => {
    const cursor: [number, number] = [100, 50];
    const hi = zoomAt(V, cursor, 1000);
    expect(hi.zoom).toBe(MAX_ZOOM);
    const lo = zoomAt(V, cursor, 1e-6);
    expect(lo.zoom).toBe(MIN_ZOOM);
    const w = screenToWorld(V, cursor);
    expect(screenToWorld(hi, cursor)[0]).toBeCloseTo(w[0], 6);
    expect(screenToWorld(lo, cursor)[1]).toBeCloseTo(w[1], 6);
    expect(zoomTo(V, cursor, 99).zoom).toBe(MAX_ZOOM);
    expect(zoomTo(V, cursor, NaN).zoom).toBe(1);
  });

  it('fit centers the frame inside the padded area', () => {
    const f = fitView({ w: 1000, h: 800 }, { w: 1080, h: 1920 }, 40);
    expect(f.fit).toBe(true);
    expect(f.zoom).toBeCloseTo(720 / 1920, 9);
    const [x0, y0] = worldToScreen(f, [0, 0]);
    const [x1, y1] = worldToScreen(f, [1080, 1920]);
    expect((x0 + x1) / 2).toBeCloseTo(500, 6);
    expect((y0 + y1) / 2).toBeCloseTo(400, 6);
    expect(y0).toBeCloseTo(40, 6);
    // asymmetric padding (rulers) shifts the center
    const g = fitView({ w: 1000, h: 800 }, { w: 1920, h: 1080 }, { l: 60, t: 60, r: 40, b: 40 });
    expect(worldToScreen(g, [0, 0])[0]).toBeGreaterThanOrEqual(60 - 1e-9);
  });

  it('resolveView follows the size while fit is on and ignores it after a pan', () => {
    const size = { w: 900, h: 600 }, world = { w: 1920, h: 1080 };
    const a = resolveView({ zoom: 1, panX: 0, panY: 0, fit: true }, size, world);
    const b = resolveView({ zoom: 1, panX: 0, panY: 0, fit: true }, { w: 1200, h: 600 }, world);
    expect(b.zoom).toBeGreaterThanOrEqual(a.zoom);
    const panned = panBy(a, 10, -5);
    expect(panned.fit).toBe(false);
    expect(resolveView(panned, { w: 5, h: 5 }, world)).toBe(panned);
  });

  it('rectView frames a rectangle (zoom to selection) within limits', () => {
    const v = rectView({ w: 1000, h: 800 }, { x: 100, y: 200, w: 200, h: 100 }, 50);
    expect(v.zoom).toBeCloseTo(4.5, 9);
    const c = worldToScreen(v, [200, 250]);
    expect(c[0]).toBeCloseTo(500, 6);
    expect(c[1]).toBeCloseTo(400, 6);
    expect(rectView({ w: 1000, h: 800 }, { x: 0, y: 0, w: 1, h: 1 }).zoom).toBe(MAX_ZOOM);
  });

  it('wheel factor is symmetric and bounded', () => {
    expect(wheelFactor(0)).toBe(1);
    expect(wheelFactor(100) * wheelFactor(-100)).toBeCloseTo(1, 9);
    expect(wheelFactor(1e6)).toBe(wheelFactor(100));
  });

  it('backing store follows zoom x dpr but stays within the pixel budget', () => {
    const world = { w: 1080, h: 1920 };
    expect(backingScale(0.3, 2, 1, world)).toBeCloseTo(0.6, 9);
    const big = backingScale(8, 2, 1, world);
    expect(big * world.w * big * world.h).toBeLessThanOrEqual(8.4e6 + 1);
    expect(big).toBeGreaterThan(1);
  });

  it('rulers: adaptive steps and ticks aligned to project px', () => {
    expect(rulerSteps(0.1).major).toBe(500);
    expect(rulerSteps(1).major).toBe(50);
    expect(rulerSteps(8).major).toBe(10);
    const ticks = rulerTicks(1, 50, 20, 400);
    expect(ticks.every((t) => Math.abs(t.pos - (t.world + 50)) < 1e-9)).toBe(true);
    expect(ticks.find((t) => t.world === 100)?.major).toBe(true);
    expect(ticks.find((t) => t.world === 20)?.major).toBe(false);
    expect(ticks[0].pos).toBeLessThanOrEqual(20);
  });

  it('grid: 8 % of the shorter side, doubled while too dense', () => {
    expect(gridSpacing('auto', { w: 1920, h: 1080 }, 1)).toBe(86);
    expect(gridSpacing(40, { w: 1920, h: 1080 }, 1)).toBe(40);
    expect(gridSpacing(40, { w: 1920, h: 1080 }, 0.1) * 0.1).toBeGreaterThanOrEqual(8);
  });

  it('safe areas: 90 % / 80 %, interface zones only in 9:16', () => {
    const h = safeAreas({ w: 1920, h: 1080 });
    expect(h.action.w).toBeCloseTo(1728, 6);
    expect(h.title.x).toBeCloseTo(192, 6);
    expect(h.ui).toEqual([]);
    const v = safeAreas({ w: 1080, h: 1920 });
    expect(v.ui).toHaveLength(3);
    expect(v.ui[0].h).toBeCloseTo(1920 * 0.14, 6);
    expect(v.ui[1].h).toBeCloseTo(1920 * 0.2, 6);
    expect(v.ui[2].w).toBeCloseTo(1080 * 0.12, 6);
  });

  it('stored guides are sanitized', () => {
    expect(sanitizeGuides({ x: [10, 'a', NaN, 20.5], y: 'no' })).toEqual({ x: [10, 20.5], y: [] });
    expect(sanitizeGuides(null)).toEqual({ x: [], y: [] });
  });
});
