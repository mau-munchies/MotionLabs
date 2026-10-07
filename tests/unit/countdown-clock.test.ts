import { describe, expect, it } from 'vitest';
// the catalog first: it pulls the component library in its normal order (captions alone would be a half-loaded cycle)
import { applyRecipe } from '../../src/catalog';
import { clockProblem, clockSeconds, countdown } from '../../src/components/library/captions';
import { validateProject } from '../../src/node/io';
import { layer } from '../../src/sdk';
import { componentTime } from '../../src/components/runtime';
import { project, scene } from '../../src/sdk';

type L = { name?: string; type?: string; start?: number; duration?: number; color?: string; props?: { content?: string; color?: string } };
const build = (params: Record<string, unknown>) => {
  const p = Object.fromEntries(Object.entries(countdown.params).map(([k, s]) => [k, (s as { default: unknown }).default]));
  return countdown.build({ ...p, ...params }) as L[];
};
const texts = (ls: L[]) => ls.filter((l) => l.type === 'text');

describe('countdown (wave-4 notes)', () => {
  it('defaults keep the old shape: ring + track, 5 numbers, go in the ring color', () => {
    const ls = build({});
    expect(ls.filter((l) => l.type === 'vector').map((l) => l.name)).toEqual(['trilho', 'anel']);
    expect(texts(ls).filter((l) => /^n\d/.test(l.name!)).map((l) => l.name)).toEqual(['n5', 'n4', 'n3', 'n2', 'n1']);
    expect(ls.find((l) => l.name === 'já')!.props!.color).toBe('#FF7A45');
  });

  it('ring: false drops the ring; goColor colors the final word', () => {
    const ls = build({ ring: false, goColor: '#FFFFFF' });
    expect(ls.some((l) => l.type === 'vector')).toBe(false);
    expect(ls.find((l) => l.name === 'já')!.props!.color).toBe('#FFFFFF');
    expect(build({ goColor: 'nada' }).find((l) => l.name === 'já')!.props!.color).toBe('#FF7A45'); // invalid → ring color
  });

  it('clock: parses DD:HH:MM:SS; seconds tick every slot, the other cards only change when their value does', () => {
    expect(clockSeconds('02:14:30:05')).toBe(2 * 86400 + 14 * 3600 + 30 * 60 + 5);
    expect(clockSeconds('1:00')).toBe(60);
    expect(clockSeconds('x')).toBe(0);
    // 00:00:01:02 ticking 4 s: 62, 61, 60, 59 → minutes 01, 01, 01, 00
    const ls = build({ mode: 'clock', clock: '00:00:01:02', from: 4 });
    const t = texts(ls).map((l) => l.name!);
    expect(t.filter((x) => x.startsWith('seg ')).map((x) => x.slice(4))).toEqual(['2', '1', '0', '59']);
    expect(t.filter((x) => x.startsWith('min '))).toEqual(['min 1', 'min 0']);
    expect(t.filter((x) => x.startsWith('dias '))).toEqual(['dias 0']);
    expect(t).toContain('já');
    expect(t.filter((x) => x.startsWith('unidade')).length).toBe(4); // DIAS HORAS MIN SEG
    expect(texts(build({ mode: 'clock', units: '' })).some((l) => l.name!.startsWith('unidade'))).toBe(false);
  });

  it('the recipe lasts from + 1 s: one real second per number', () => {
    const p = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 10, [])] });
    applyRecipe(p, 'countdown-launch', { from: 4 }, { scene: 0 });
    const inst = p.scenes[0].layers.find((l) => l.type === 'component')!;
    expect(inst.duration).toBe(5);
    // number k shows at instance time 0.3 + k s (componentTime maps the stretched middle)
    const ct = (t: number) => componentTime(countdown, inst.duration, t);
    const slot = 5 / 4;
    for (let k = 0; k < 4; k++) expect(ct(0.3 + k)).toBeCloseTo(0.3 + k * slot, 6);
  });

  it('clock format is validated with a readable message; days stay on two digits (P3-60)', () => {
    expect(clockProblem('02:14:30:05')).toBe('');
    expect(clockProblem('90:00')).toBe(''); // 90 min: the first part may overflow its unit
    expect(clockProblem('99:99:99:99')).toMatch(/horas vai até 23/);
    expect(clockProblem('abc')).toMatch(/DD:HH:MM:SS/);
    expect(clockProblem('100:00:00:00')).toMatch(/2 dígitos/);
    const mk = (clock: string) => project({ name: 'c', aspect: '9:16', scenes: [scene('s', 5, [layer.component('countdown', { params: { mode: 'clock', clock } })])] });
    const bad = validateProject(JSON.parse(JSON.stringify(mk('abc'))));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues.map((i) => i.path).join()).toMatch(/params\.clock/);
    expect(validateProject(JSON.parse(JSON.stringify(mk('01:00:00:00')))).ok).toBe(true);
    // the numbers mode ignores the clock text
    const numbers = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 5, [layer.component('countdown', { params: { clock: 'abc' } })])] });
    expect(validateProject(JSON.parse(JSON.stringify(numbers))).ok).toBe(true);
  });

  it('P3-75: goColor/digitColor take a hex or empty — "verde" is refused like any other color (recipe, project validation)', () => {
    expect(countdown.check!({ goColor: 'verde' })).toEqual([{ name: 'goColor', message: 'esperada cor hex (#RRGGBB) ou vazio, veio "verde"' }]);
    expect(countdown.check!({ goColor: '', digitColor: '#22c55e' })).toEqual([]);
    const p = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 7, [])] });
    expect(() => applyRecipe(p, 'countdown-launch', { digitColor: 'vermelho' }, { scene: 0 })).toThrow(/digitColor: esperada cor hex/);
    expect(() => applyRecipe(p, 'countdown-launch', { goColor: '#22C55E' }, { scene: 0 })).not.toThrow();
    const bad = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 7, [layer.component('countdown', { params: { goColor: 'verde' } })])] });
    const v = validateProject(JSON.parse(JSON.stringify(bad)));
    expect(v.ok ? '' : JSON.stringify(v.issues)).toMatch(/goColor.*esperada cor hex/);
  });
});

