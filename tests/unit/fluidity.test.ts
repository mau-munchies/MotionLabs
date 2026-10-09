import { describe, expect, it } from 'vitest';
import { backOut, bounceOut, easingFn, elasticOut, springPosition, springPositionV } from '../../src/model/easing';
import { continuousSlope, interpolateKeyframes } from '../../src/model/interpolate';
import { EasingSchema, type Keyframe } from '../../src/model/schema';
import { ease, kf } from '../../src/sdk';

const sample = (f: (p: number) => number, n = 2000) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
const speed = (kfs: Keyframe[], t: number, h = 1e-4) => ((interpolateKeyframes(kfs, t + h) as number) - (interpolateKeyframes(kfs, t - h) as number)) / (2 * h);

describe('new easings', () => {
  it('back passes the target once (~10 % with the default) and lands on it', () => {
    const v = sample(backOut(1.70158));
    expect(v[0]).toBe(0);
    expect(v[v.length - 1]).toBe(1);
    const peak = Math.max(...v);
    expect(peak).toBeGreaterThan(1.09);
    expect(peak).toBeLessThan(1.11);
    expect(Math.max(...sample(backOut(0)))).toBeLessThanOrEqual(1);
  });

  it('elastic wobbles around the target and settles', () => {
    const v = sample(elasticOut(1, 0.3));
    expect(Math.max(...v)).toBeGreaterThan(1.2);
    // crosses the target several times
    let crossings = 0;
    for (let i = 1; i < v.length; i++) if ((v[i - 1] - 1) * (v[i] - 1) < 0) crossings++;
    expect(crossings).toBeGreaterThanOrEqual(1);
    // a shorter period wobbles more times
    const w = sample(elasticOut(1, 0.12));
    let c2 = 0;
    for (let i = 1; i < w.length; i++) if ((w[i - 1] - 1) * (w[i] - 1) < 0) c2++;
    expect(c2).toBeGreaterThan(crossings);
    expect(Math.abs(v[Math.round(v.length * 0.9)] - 1)).toBeLessThan(0.01);
  });

  it('bounce never goes past the target, touches it n+1 times and each bounce is lower', () => {
    const f = bounceOut(3, 0.5);
    const v = sample(f, 6000);
    expect(Math.max(...v)).toBeLessThanOrEqual(1 + 1e-9);
    // local minima after the first touch = bounce heights
    const mins: number[] = [];
    for (let i = 1; i < v.length - 1; i++) if (v[i] < v[i - 1] && v[i] <= v[i + 1] && v[i] < 0.999) mins.push(1 - v[i]);
    expect(mins.length).toBe(3);
    expect(mins[0]).toBeCloseTo(0.25, 2); // restitution² (height ∝ speed²)
    expect(mins[1]).toBeLessThan(mins[0]);
    expect(mins[2]).toBeLessThan(mins[1]);
  });

  it('schema accepts them with defaults and easingFn maps them', () => {
    expect(EasingSchema.parse({ type: 'back' })).toEqual({ type: 'back', overshoot: 1.70158 });
    expect(EasingSchema.parse({ type: 'bounce' })).toEqual({ type: 'bounce', bounces: 3, restitution: 0.5 });
    for (const e of [ease.back(), ease.elastic(), ease.bounce()]) {
      const f = easingFn(EasingSchema.parse(e));
      expect(f(0)).toBe(0);
      expect(f(1)).toBe(1);
    }
  });
});

describe('continuous keyframes', () => {
  it('without the flag nothing changes (old projects render the same)', () => {
    const k = [kf(0, 0, ease.out), kf(1, 100, ease.inOut), kf(2, 300)];
    const f = easingFn(ease.out);
    expect(interpolateKeyframes(k, 0.4)).toBeCloseTo(100 * f(0.4), 9);
    // the old behaviour: two eased segments meet at rest (this is the 'tranco' continuous removes)
    expect(Math.abs(speed(k, 1))).toBeLessThan(1);
  });

  it('the speed arriving equals the speed leaving a continuous keyframe', () => {
    const k = [kf(0, 0, ease.out), kf(1, 100, ease.linear, { continuous: true }), kf(3, 500)];
    const before = speed(k, 1 - 1e-3), after = speed(k, 1 + 1e-3);
    expect(Math.abs(before - after)).toBeLessThan(1);
    // Catmull-Rom slope through the neighbours: (500 − 0) / 3
    expect(continuousSlope(k, 1)).toBeCloseTo(500 / 3, 9);
    expect(after).toBeCloseTo(500 / 3, 0);
    // still hits every keyframe exactly
    expect(interpolateKeyframes(k, 1)).toBe(100);
    expect(interpolateKeyframes(k, 3)).toBe(500);
  });

  it('stops at a peak instead of overshooting it', () => {
    const k = [kf(0, 0), kf(1, 100, ease.linear, { continuous: true }), kf(2, 0)];
    expect(continuousSlope(k, 1)).toBe(0);
    let max = 0;
    for (let t = 0; t <= 2; t += 0.01) max = Math.max(max, interpolateKeyframes(k, t) as number);
    expect(max).toBeLessThanOrEqual(100 + 1e-9);
  });

  it('a spring leaving a continuous keyframe starts with the arriving speed', () => {
    const k = [kf(0, 0, ease.linear), kf(1, 100, ease.spring(170, 20), { continuous: true }), kf(2, 300)];
    const before = speed(k, 1 - 1e-3), after = speed(k, 1 + 1e-3);
    expect(continuousSlope(k, 1)).toBeCloseTo(150, 9);
    expect(Math.abs(before - after) / Math.abs(before)).toBeLessThan(0.1);
    expect(interpolateKeyframes(k, 2)).toBe(300);
  });

  it('springPositionV with v0 = 0 is the rest spring, and keeps its initial speed', () => {
    for (const t of [0.05, 0.2, 0.6]) expect(springPositionV(t, 170, 20, 1, 0)).toBeCloseTo(springPosition(t, 170, 20, 1), 12);
    const h = 1e-6;
    for (const [k, c] of [[170, 12], [100, 20], [100, 40]]) {
      const v = (springPositionV(h, k, c, 1, 3) - springPositionV(0, k, c, 1, 3)) / h;
      expect(v).toBeCloseTo(3, 3);
      expect(springPositionV(0, k, c, 1, 3)).toBeCloseTo(0, 12);
    }
  });

  it('colours ignore the flag', () => {
    const k = [kf(0, '#000000'), kf(1, '#ffffff', ease.linear, { continuous: true }), kf(2, '#000000')];
    expect(interpolateKeyframes(k, 0.5)).toBe('#808080');
  });
});

describe('continuous keyframes — QA v1.1 P2', () => {
  it('uneven segments: no overshoot past the next value (slope limited to 3× each secant)', () => {
    const k = [kf(0, 0), kf(0.2, 100, ease.linear, { continuous: true }), kf(3, 110)];
    let max = -Infinity;
    for (let t = 0; t <= 3; t += 0.005) max = Math.max(max, interpolateKeyframes(k, t) as number);
    expect(max).toBeLessThanOrEqual(110 + 1e-9);
    // steep change (500/s → 11/s within 0.2 s): measure right at the keyframe with a tiny step
    expect(Math.abs(speed(k, 0.2 - 2e-6, 1e-6) - speed(k, 0.2 + 2e-6, 1e-6))).toBeLessThan(1);
  });

  it('a shaped easing leaving a continuous keyframe keeps its overshoot', () => {
    const k = [kf(0, 0), kf(1, 100, ease.back(), { continuous: true }), kf(2, 300)];
    let max = -Infinity;
    for (let t = 1; t <= 2; t += 0.002) max = Math.max(max, interpolateKeyframes(k, t) as number);
    expect(max).toBeGreaterThan(315); // back ≈ 10 % of 200 past 300
    expect(Math.abs(speed(k, 1 - 2e-6, 1e-6) - speed(k, 1 + 2e-6, 1e-6))).toBeLessThan(2);
  });
});
