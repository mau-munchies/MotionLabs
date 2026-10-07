import { describe, expect, it } from 'vitest';
import { selectorAmount, unitState } from '../../src/model/textAnimator';
import { TextSelectorSchema, type TextAnimator } from '../../src/model/schema';

const sel = (o: Record<string, unknown>) => TextSelectorSchema.parse(o);

describe('range selector', () => {
  it('square covers units inside the window, partial coverage at the edge', () => {
    const s = sel({ start: 0, end: 50 });
    expect([0, 1, 2, 3].map((i) => selectorAmount(s, i, 4))).toEqual([1, 1, 0, 0]);
    expect(selectorAmount(sel({ start: 0, end: 37.5 }), 1, 4)).toBeCloseTo(0.5);
  });
  it('offset sweeps the window', () => {
    const s = sel({ start: 0, end: 25, offset: 50 });
    expect([0, 1, 2, 3].map((i) => selectorAmount(s, i, 4))).toEqual([0, 0, 1, 0]);
  });
  it('shapes: ramps are monotonic, triangle/round/smooth peak in the middle and vanish outside', () => {
    const up = [0, 1, 2, 3, 4].map((i) => selectorAmount(sel({ shape: 'rampUp' }), i, 5));
    expect(up).toEqual([...up].sort((a, b) => a - b));
    const down = [0, 1, 2, 3, 4].map((i) => selectorAmount(sel({ shape: 'rampDown' }), i, 5));
    expect(down).toEqual([...down].sort((a, b) => b - a));
    for (const shape of ['triangle', 'round', 'smooth'] as const) {
      const v = [0, 1, 2, 3, 4].map((i) => selectorAmount(sel({ shape }), i, 5));
      expect(Math.max(...v)).toBeCloseTo(v[2]);
      expect(selectorAmount(sel({ shape, start: 0, end: 20, offset: 80 }), 0, 5)).toBe(0);
    }
  });
  it('amount scales the strength', () => {
    expect(selectorAmount(sel({ amount: 0.25 }), 0, 3)).toBeCloseTo(0.25);
  });
});

describe('unit state with v2 fields', () => {
  const anim: TextAnimator = {
    unit: 'letter', order: 'forward', seed: 1, clip: false,
    in: { delay: 0, duration: 1, stagger: 0, easing: { type: 'linear' }, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, blur: 0.4, spread: 2, color: '#ff0000' },
    out: null,
    selector: sel({ start: 0, end: 50, y: -0.5, color: '#00ff00', blur: 0.1 }),
  };
  it('blur/spread/color of the in phase fade to rest', () => {
    const a = unitState(anim, 0, 4, 0, 5, 3, 4);
    expect(a.blur).toBeCloseTo(0.4);
    expect(a.spread).toBeCloseTo(2);
    expect(a.color).toBe('#ff0000');
    expect(a.colorAmount).toBeCloseTo(1);
    const b = unitState(anim, 0, 4, 2, 5, 3, 4);
    expect(b).toMatchObject({ blur: 0, spread: 0, colorAmount: 0 });
  });
  it('the selector applies on top, by text position', () => {
    const inside = unitState(anim, 0, 4, 2, 5, 0, 4);
    expect(inside.dy).toBeCloseTo(-0.5);
    expect(inside.color).toBe('#00ff00');
    expect(inside.blur).toBeCloseTo(0.1);
    const outside = unitState(anim, 0, 4, 2, 5, 3, 4);
    expect(outside.dy).toBe(0);
  });
  it('v1 animators (no new fields) are unchanged', () => {
    const v1: TextAnimator = { ...anim, in: { ...anim.in!, blur: undefined, spread: undefined, color: undefined }, selector: undefined };
    const s = unitState(v1, 0, 4, 0.5, 5);
    expect(s).toMatchObject({ blur: 0, spread: 0, color: null, colorAmount: 0 });
  });
});
