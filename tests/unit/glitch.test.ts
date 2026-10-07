import { describe, expect, it } from 'vitest';
import { EffectSchema } from '../../src/model/schema';
import { glitchHit } from '../../src/render/compositor';

const fx = (o: Record<string, unknown> = {}) => EffectSchema.parse({ type: 'glitch', name: 'g', ...o }) as Extract<ReturnType<typeof EffectSchema.parse>, { type: 'glitch' }>;

describe('glitch effect', () => {
  it('parses with defaults', () => {
    const g = fx();
    expect(g).toMatchObject({ amount: 0.08, rgbSplit: 14, slices: 7, times: [], every: 0, duration: 0.22, seed: 1 });
  });
  it('rejects out-of-range values', () => {
    expect(() => fx({ slices: 100 })).toThrow();
    expect(() => fx({ amount: 2 })).toThrow();
  });
  it('hits at listed times with sharp attack and decay, nothing between', () => {
    const g = fx({ times: [1, 2], duration: 0.2 });
    expect(glitchHit(g, 0.5).k).toBe(0);
    expect(glitchHit(g, 1).k).toBe(1);
    expect(glitchHit(g, 1.1).k).toBeCloseTo(0.5);
    expect(glitchHit(g, 1.25).k).toBe(0);
    expect(glitchHit(g, 2.05)).toMatchObject({ hit: 1 });
  });
  it('repeats with `every` from `start`, each hit with its own index', () => {
    const g = fx({ every: 1, start: 0.5, duration: 0.2 });
    expect(glitchHit(g, 0.4).k).toBe(0);
    expect(glitchHit(g, 0.5)).toEqual({ k: 1, hit: 0 });
    expect(glitchHit(g, 2.55).hit).toBe(2);
    expect(glitchHit(g, 2.8).k).toBe(0);
  });
  it('without hits it is a constant soft chromatic aberration', () => {
    expect(glitchHit(fx(), 0)).toEqual({ k: 0.35, hit: 0 });
    expect(glitchHit(fx(), 7.3)).toEqual({ k: 0.35, hit: 0 });
  });
  it('is a pure function of time', () => {
    const g = fx({ every: 0.7, duration: 0.3 });
    for (const t of [0.1, 0.75, 1.5, 3.33]) expect(glitchHit(g, t)).toEqual(glitchHit(g, t));
  });
});
