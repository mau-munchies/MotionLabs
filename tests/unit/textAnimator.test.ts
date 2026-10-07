import { describe, expect, it } from 'vitest';
import { rankCount, splitUnits, unitRanks, unitState } from '../../src/model/textAnimator';
import type { TextAnimator } from '../../src/model/schema';

const anim = (over: Partial<TextAnimator> = {}): TextAnimator => ({
  unit: 'letter',
  order: 'forward',
  seed: 1,
  clip: false,
  in: { delay: 0.2, duration: 0.5, stagger: 0.1, easing: { type: 'linear' }, x: 0, y: 1, scale: 0, rotation: 90, opacity: 0 },
  out: null,
  ...over,
});

describe('splitUnits', () => {
  it('splits letters by code point and skips spaces', () => {
    const u = splitUnits(['Só isso'], 'letter');
    expect(u.map((x) => x.text).join('')).toBe('Sóisso');
    expect(u[2]).toMatchObject({ text: 'i', start: 3, line: 0 });
  });
  it('splits words and lines', () => {
    expect(splitUnits(['Água de coco', '', 'Só isso.'], 'word').map((u) => [u.text, u.line, u.start])).toEqual([
      ['Água', 0, 0], ['de', 0, 5], ['coco', 0, 8], ['Só', 2, 0], ['isso.', 2, 3],
    ]);
    expect(splitUnits(['a b', ' ', 'c'], 'line').map((u) => u.text)).toEqual(['a b', 'c']);
  });
});

describe('unitRanks', () => {
  it('forward / reverse', () => {
    expect(unitRanks(4, 'forward', 1)).toEqual([0, 1, 2, 3]);
    expect(unitRanks(4, 'reverse', 1)).toEqual([3, 2, 1, 0]);
  });
  it('center and edges pair symmetric units', () => {
    expect(unitRanks(5, 'center', 1)).toEqual([2, 1, 0, 1, 2]);
    expect(unitRanks(4, 'center', 1)).toEqual([1, 0, 0, 1]);
    expect(unitRanks(5, 'edges', 1)).toEqual([0, 1, 2, 1, 0]);
    expect(rankCount(unitRanks(5, 'center', 1))).toBe(3);
  });
  it('random is a seeded permutation', () => {
    const a = unitRanks(10, 'random', 42);
    expect(unitRanks(10, 'random', 42)).toEqual(a);
    expect([...a].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(unitRanks(10, 'random', 43)).not.toEqual(a);
  });
});

describe('unitState', () => {
  it('holds the "from" values before its turn and rests after', () => {
    const a = anim();
    expect(unitState(a, 0, 3, 0, 5)).toMatchObject({ dx: 0, dy: 1, scale: 0, rotation: 90, opacity: 0 });
    expect(unitState(a, 0, 3, 0.7, 5)).toMatchObject({ dx: 0, dy: 0, scale: 1, rotation: 0, opacity: 1 });
  });
  it('staggers units by rank', () => {
    const a = anim();
    // at t=0.45, unit 0 is halfway (0.2 + 0.25), unit 1 starts at 0.3 → 30%, unit 2 at 0.4 → 10%
    expect(unitState(a, 0, 3, 0.45, 5).dy).toBeCloseTo(0.5, 9);
    expect(unitState(a, 1, 3, 0.45, 5).dy).toBeCloseTo(0.7, 9);
    expect(unitState(a, 2, 3, 0.45, 5).dy).toBeCloseTo(0.9, 9);
  });
  it('out phase ends `delay` before the layer end, last unit last', () => {
    const a = anim({ in: null, out: { delay: 0.1, duration: 0.4, stagger: 0.1, easing: { type: 'linear' }, x: 0, y: -1, scale: 1, rotation: 0, opacity: 0 } });
    // 3 steps: total = 0.4 + 2*0.1 = 0.6 → first unit starts at 5 - 0.1 - 0.6 = 4.3
    expect(unitState(a, 0, 3, 4.29, 5).dy).toBe(0);
    expect(unitState(a, 0, 3, 4.5, 5).dy).toBeCloseTo(-0.5, 9);
    expect(unitState(a, 2, 3, 4.9, 5)).toMatchObject({ dx: 0, dy: -1, scale: 1, rotation: 0, opacity: 0 });
  });
  it('is deterministic', () => {
    const a = anim({ in: { ...anim().in!, easing: { type: 'spring', stiffness: 200, damping: 12, mass: 1 } } });
    for (const t of [0.25, 0.33, 0.61]) expect(unitState(a, 1, 3, t, 5)).toEqual(unitState(anim({ ...a }), 1, 3, t, 5));
  });
});
