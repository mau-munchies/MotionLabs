import { describe, expect, it } from 'vitest';
import { cubicBezier, easingFn, springPosition, springSettleTime } from '../../src/model/easing';
import { interpolateKeyframes, lerpColor, valueAt } from '../../src/model/interpolate';
import {
  applyPreset,
  applyStagger,
  newProject,
  newShapeLayer,
  newTextLayer,
  normalizeProject,
  resizeProject,
  sceneAt,
  setAnimatedValue,
  toggleKeyframe,
  newScene,
} from '../../src/model/project';
import { parseProject, type Easing, type Keyframe } from '../../src/model/schema';

const kf = (time: number, value: number | string, easing: Easing = { type: 'linear' }): Keyframe => ({
  id: `k${time}`,
  time,
  value,
  easing,
});

describe('easing', () => {
  const all: Easing[] = [
    { type: 'linear' },
    { type: 'easeIn' },
    { type: 'easeOut' },
    { type: 'easeInOut' },
    { type: 'cubicBezier', x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 },
    { type: 'spring', stiffness: 180, damping: 22, mass: 1 },
    { type: 'spring', stiffness: 220, damping: 10, mass: 1 },
    { type: 'spring', stiffness: 100, damping: 40, mass: 1 }, // overdamped
    { type: 'spring', stiffness: 100, damping: 20, mass: 1 }, // critically damped
  ];

  it.each(all)('$type starts at 0 and ends at 1', (e) => {
    const fn = easingFn(e);
    expect(fn(0)).toBe(0);
    expect(fn(1)).toBe(1);
    expect(fn(-0.5)).toBe(0);
    expect(fn(1.5)).toBe(1);
  });

  it.each(all)('$type is deterministic', (e) => {
    const a = [0.1, 0.33, 0.5, 0.77, 0.99].map(easingFn(e));
    const b = [0.1, 0.33, 0.5, 0.77, 0.99].map(easingFn(structuredClone(e)));
    expect(a).toEqual(b);
  });

  it('linear is identity', () => {
    for (const p of [0.1, 0.25, 0.5, 0.9]) expect(easingFn({ type: 'linear' })(p)).toBeCloseTo(p, 10);
  });

  it('ease-in is slow at the start, ease-out is fast at the start', () => {
    expect(easingFn({ type: 'easeIn' })(0.25)).toBeLessThan(0.25);
    expect(easingFn({ type: 'easeOut' })(0.25)).toBeGreaterThan(0.25);
    expect(easingFn({ type: 'easeInOut' })(0.5)).toBeCloseTo(0.5, 5);
  });

  it('cubic-bezier matches CSS "ease" reference values', () => {
    const ease = cubicBezier(0.25, 0.1, 0.25, 1);
    // reference values computed independently by bisection on the bezier definition
    expect(ease(0.5)).toBeCloseTo(0.80240, 4);
    expect(ease(0.25)).toBeCloseTo(0.40851, 4);
  });

  it('spring physics: underdamped overshoots, overdamped does not', () => {
    const bouncy = easingFn({ type: 'spring', stiffness: 220, damping: 10, mass: 1 });
    const stiff = easingFn({ type: 'spring', stiffness: 100, damping: 40, mass: 1 });
    const samples = (fn: (p: number) => number) => Array.from({ length: 200 }, (_, i) => fn(i / 200));
    expect(Math.max(...samples(bouncy))).toBeGreaterThan(1.05);
    expect(Math.max(...samples(stiff))).toBeLessThanOrEqual(1);
  });

  it('spring position approaches 1 and settles', () => {
    const t = springSettleTime(180, 22, 1);
    expect(t).toBeGreaterThan(0.1);
    expect(Math.abs(springPosition(t, 180, 22, 1) - 1)).toBeLessThan(0.001);
    expect(Math.abs(springPosition(t * 2, 180, 22, 1) - 1)).toBeLessThan(0.001);
  });
});

describe('keyframe interpolation', () => {
  it('holds values before the first and after the last keyframe', () => {
    const k = [kf(1, 10), kf(2, 20)];
    expect(interpolateKeyframes(k, 0)).toBe(10);
    expect(interpolateKeyframes(k, 5)).toBe(20);
  });

  it('interpolates linearly at the midpoint', () => {
    expect(interpolateKeyframes([kf(0, 0), kf(2, 100)], 1)).toBeCloseTo(50, 8);
  });

  it('uses the easing of the segment start keyframe', () => {
    const k = [kf(0, 0, { type: 'easeIn' }), kf(1, 100, { type: 'linear' }), kf(2, 0)];
    expect(interpolateKeyframes(k, 0.5) as number).toBeLessThan(50);
    expect(interpolateKeyframes(k, 1.5)).toBeCloseTo(50, 8);
  });

  it('interpolates colors', () => {
    expect(lerpColor('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(interpolateKeyframes([kf(0, '#ff0000'), kf(1, '#0000ff')], 0.5)).toBe('#800080');
  });

  it('valueAt falls back to the static value without keyframes', () => {
    const p = newProject();
    const l = newShapeLayer(p, p.scenes[0], 'rect');
    l.x = 123;
    expect(valueAt(l, 'x', 3)).toBe(123);
  });
});

describe('keyframe editing', () => {
  it('toggle adds a keyframe with the current value, editing at another time adds another', () => {
    const p = newProject();
    const l = newShapeLayer(p, p.scenes[0], 'rect');
    l.x = 100;
    toggleKeyframe(l, 'x', 0, 30);
    expect(l.keyframes.x).toHaveLength(1);
    setAnimatedValue(l, 'x', 500, 1, 30);
    expect(l.keyframes.x!.map((k) => [k.time, k.value])).toEqual([[0, 100], [1, 500]]);
    expect(valueAt(l, 'x', 0.5)).not.toBe(100);
    // toggling at an existing keyframe removes it
    toggleKeyframe(l, 'x', 1, 30);
    expect(l.keyframes.x).toHaveLength(1);
  });

  it('setAnimatedValue without keyframes changes the static value', () => {
    const p = newProject();
    const l = newShapeLayer(p, p.scenes[0], 'rect');
    setAnimatedValue(l, 'opacity', 0.5, 2, 30);
    expect(l.opacity).toBe(0.5);
    expect(l.keyframes.opacity).toBeUndefined();
  });
});

describe('presets and stagger', () => {
  it('slide-in generates editable keyframes and re-applying replaces them', () => {
    const p = newProject();
    const l = newTextLayer(p, p.scenes[0]);
    const x0 = l.x;
    applyPreset(l, 'in', { kind: 'slide', direction: 'left', distance: 100, delay: 0.2, duration: 0.5, easing: { type: 'easeOut' } }, 30);
    expect(l.keyframes.x!.map((k) => k.value)).toEqual([x0 - 100, x0]);
    expect(l.keyframes.opacity!.map((k) => k.value)).toEqual([0, 1]);
    expect(l.keyframes.x![0].time).toBeCloseTo(0.2, 6);
    applyPreset(l, 'in', { kind: 'fade', direction: 'left', distance: 100, delay: 0, duration: 1, easing: { type: 'linear' } }, 30);
    expect(l.keyframes.x).toBeUndefined();
    expect(l.keyframes.opacity).toHaveLength(2);
  });

  it('out preset ends at the end of the layer', () => {
    const p = newProject();
    const l = newTextLayer(p, p.scenes[0]);
    l.duration = 4;
    applyPreset(l, 'out', { kind: 'fade', direction: 'up', distance: 0, delay: 0, duration: 0.5, easing: { type: 'easeIn' } }, 30);
    expect(l.keyframes.opacity!.map((k) => [k.time, k.value])).toEqual([[3.5, 1], [4, 0]]);
  });

  it('stagger offsets start times; seeded random is reproducible', () => {
    const p = newProject();
    const mk = () => [0, 1, 2, 3].map(() => newShapeLayer(p, p.scenes[0], 'rect'));
    const a = mk();
    applyStagger(a, 'forward', 0.1, 1, 30);
    expect(a.map((l) => l.start)).toEqual([0, 0.1, 0.2, 0.3]);
    const r1 = mk();
    const r2 = mk();
    applyStagger(r1, 'random', 0.1, 42, 30);
    applyStagger(r2, 'random', 0.1, 42, 30);
    expect(r1.map((l) => l.start)).toEqual(r2.map((l) => l.start));
  });
});

describe('project', () => {
  it('normalizes scene starts and total duration', () => {
    const p = newProject();
    p.scenes.push(newScene('B', 2.5));
    normalizeProject(p);
    expect(p.scenes[1].start).toBe(15);
    expect(p.settings.durationSec).toBe(17.5);
    expect(sceneAt(p, 15).name).toBe('B');
    expect(sceneAt(p, 14.99).name).toBe('Cena 1');
  });

  it('resizing keeps layers and relative positions', () => {
    const p = newProject();
    p.scenes[0].layers.push(newShapeLayer(p, p.scenes[0], 'rect'));
    resizeProject(p, 1080, 1920, true);
    expect(p.scenes[0].layers).toHaveLength(1);
    expect(p.scenes[0].layers[0].x).toBe(540);
    expect(p.scenes[0].layers[0].y).toBe(960);
  });

  it('schema round-trips a project and rejects invalid data', () => {
    const p = newProject();
    p.scenes[0].layers.push(newTextLayer(p, p.scenes[0]));
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(() => parseProject({ ...p, scenes: [] })).toThrow();
  });
});
