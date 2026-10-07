import { describe, expect, it } from 'vitest';
import { applyGrade, cubeFromFn, gradeIsNeutral, parseCube, sampleLut } from '../../src/model/lut';

const identity = (n: number) => parseCube(cubeFromFn(n, (r, g, b) => [r, g, b], 'identidade'));
const px = (...rgba: number[]) => Uint8ClampedArray.from(rgba);

describe('LUT .cube + basic grade', () => {
  it('parses a 3D cube (title, size, red fastest) and rejects 1D / wrong counts / bad numbers', () => {
    const l = identity(3);
    expect(l).toMatchObject({ title: 'identidade', size: 3, domainMin: [0, 0, 0], domainMax: [1, 1, 1] });
    expect(Array.from(l.data.slice(0, 6))).toEqual([0, 0, 0, 0.5, 0, 0]);
    expect(() => parseCube('LUT_1D_SIZE 4\n0 0 0')).toThrow(/1D não é suportado/);
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0\n1 1 1')).toThrow(/precisa de 8 linhas/);
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 x\n' + '0 0 0\n'.repeat(7))).toThrow(/esperava 3 números/);
    expect(() => parseCube('# só comentário\n')).toThrow(/falta LUT_3D_SIZE/);
    expect(() => parseCube('LUT_3D_SIZE 99\n')).toThrow(/de 2 a 65/);
  });
  it('identity LUT leaves pixels unchanged; trilinear between entries', () => {
    const l = identity(5);
    const p = px(10, 128, 250, 255, 0, 0, 0, 0);
    applyGrade(p, { lut: l });
    expect(Array.from(p)).toEqual([10, 128, 250, 255, 0, 0, 0, 0]);
    const all = Uint8ClampedArray.from({ length: 256 * 4 }, (_, i) => (i % 4 === 3 ? 255 : i >> 2));
    const copy = all.slice();
    applyGrade(copy, { lut: identity(17) });
    expect(Array.from(copy)).toEqual(Array.from(all));
    const o = [0, 0, 0];
    sampleLut(identity(2), 0.25, 0.5, 0.75, o);
    expect(o.map((v) => +v.toFixed(6))).toEqual([0.25, 0.5, 0.75]);
  });
  it('an inverting LUT inverts; lutAmount mixes; alpha and transparent pixels untouched', () => {
    const inv = parseCube(cubeFromFn(9, (r, g, b) => [1 - r, 1 - g, 1 - b]));
    const p = px(0, 255, 51, 200);
    applyGrade(p, { lut: inv });
    expect(Array.from(p)).toEqual([255, 0, 204, 200]);
    const half = px(0, 255, 0, 255);
    applyGrade(half, { lut: inv, lutAmount: 0.5 });
    expect(Array.from(half)).toEqual([128, 128, 128, 255]);
    const clear = px(10, 20, 30, 0);
    applyGrade(clear, { lut: inv });
    expect(Array.from(clear)).toEqual([10, 20, 30, 0]);
  });
  it('basic correction: exposure brightens, saturation 0 = grey, warm temperature adds red and removes blue', () => {
    const e = px(100, 100, 100, 255);
    applyGrade(e, { exposure: 1 });
    expect(e[0]).toBeGreaterThan(130);
    const s = px(200, 50, 50, 255);
    applyGrade(s, { saturation: 0 });
    expect(s[0]).toBe(s[1]);
    expect(s[1]).toBe(s[2]);
    const w = px(128, 128, 128, 255);
    applyGrade(w, { temperature: 1 });
    expect(w[0]).toBeGreaterThan(128);
    expect(w[2]).toBeLessThan(128);
    expect(gradeIsNeutral({})).toBe(true);
    expect(gradeIsNeutral({ contrast: 1.1 })).toBe(false);
  });
  it('is deterministic (same bytes every run)', () => {
    const lut = parseCube(cubeFromFn(17, (r, g, b) => [r ** 0.9, g, b * 0.95 + 0.02]));
    const base = Uint8ClampedArray.from({ length: 4 * 500 }, (_, i) => (i * 37) % 256);
    const a = base.slice();
    const b = base.slice();
    applyGrade(a, { lut, exposure: 0.3, contrast: 1.15, saturation: 1.1, temperature: 0.2, lutAmount: 0.8 });
    applyGrade(b, { lut, exposure: 0.3, contrast: 1.15, saturation: 1.1, temperature: 0.2, lutAmount: 0.8 });
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});
