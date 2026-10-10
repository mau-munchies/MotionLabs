// v1.3 A1b: "nada principal parado por mais de 1 s" by default — testimonial-rich, countdown-launch, bar-grow's counter.
import { describe, expect, it } from 'vitest';
import { applyRecipe } from '../../src/catalog';
import { numAt } from '../../src/model/interpolate';
import type { Layer } from '../../src/model/schema';
import { project, scene } from '../../src/sdk';

const make = (recipe: string, params: Record<string, unknown>, d: number) => {
  const p = project({ name: 't', aspect: '9:16', scenes: [scene('Cena', d, [])] });
  applyRecipe(p, recipe, params, { scene: 0 });
  return p;
};

describe('testimonial-rich alive by default', () => {
  for (const assembled of [true, false])
    it(`assembled ${assembled}, no counter: in every 1 s window the card or a star moves`, () => {
      const D = 6.5;
      const layers = make('testimonial-rich', { counter: '', assembled }, D).scenes[0].layers;
      const card = layers.find((l) => l.name === 'Card')!;
      const stars = layers.filter((l) => l.name.startsWith('Estrela'));
      const snap = (t: number) => [numAt(card, 'y', t), numAt(card, 'rotation', t), numAt(card, 'scale', t), ...stars.map((s) => numAt(s, 'scale', t))];
      for (let t = 1.5; t + 1 <= D - 0.05; t += 0.1) {
        let moved = 0;
        for (let u = t; u < t + 1; u += 0.1) moved = Math.max(moved, ...snap(u).map((v, i) => Math.abs(v - snap(t)[i])));
        expect(moved, `window ${t.toFixed(1)}`).toBeGreaterThan(0.002);
      }
      // the card itself moves between any two samples 0.5 s apart
      for (let t = 1; t + 0.5 < D; t += 0.25)
        expect(Math.abs(numAt(card, 'y', t) - numAt(card, 'y', t + 0.5)) + Math.abs(numAt(card, 'rotation', t) - numAt(card, 'rotation', t + 0.5))).toBeGreaterThan(0.01);
    });
});

describe('bar-grow counter', () => {
  const bars = (params: Record<string, unknown> = {}) => make('bar-grow', params, 3.5).scenes[0].layers;
  it('counts the biggest bar from 0 to its value with the bar\'s own start and duration', () => {
    const ls = bars({ values: '35, 55, 48, 80, 100' });
    const c = ls.find((l) => l.name === 'Valor da maior barra') as Extract<Layer, { type: 'procedural' }>;
    expect(c).toBeTruthy();
    const bar = ls.find((l) => l.name === 'Barra 5')!;
    const k = bar.keyframes.scaleY;
    expect(c.props.params.from).toBe(0);
    expect(c.props.params.to).toBe(100);
    expect(c.props.params.delay).toBeCloseTo(k[0].time, 6);
    expect(c.props.params.duration).toBeCloseTo(k[1].time - k[0].time, 6);
  });
  it('the highlighted bar breathes after settling and the label follows its top; nothing keyed in the last second', () => {
    const ls = bars({ values: '35, 55, 48, 80, 100' });
    const k = ls.find((l) => l.name === 'Barra 5')!.keyframes.scaleY;
    expect(k.length).toBeGreaterThan(2);
    expect(Math.max(...k.map((x) => Number(x.value)))).toBeCloseTo(1.03, 6);
    expect(k[k.length - 1].time).toBeLessThanOrEqual(3.5 - 1 + 1e-6);
    expect(ls.find((l) => l.name === 'Valor da maior barra')!.keyframes.y.length).toBe(k.length - 1);
  });
  it('counter: false leaves only the bars', () => {
    expect(bars({ counter: false }).some((l) => l.name === 'Valor da maior barra')).toBe(false);
  });
});

describe('countdown-launch never invents a date', () => {
  it('the recipe leaves date empty unless given', () => {
    const inst = (params: Record<string, unknown>) => make('countdown-launch', params, 4).scenes[0].layers.find((l) => l.type === 'component') as Extract<Layer, { type: 'component' }>;
    expect(inst({ label: 'o cofrinho abre em' }).props.params.date).toBe('');
    expect(inst({ label: 'abre em', date: '3 DE NOVEMBRO' }).props.params.date).toBe('3 DE NOVEMBRO');
  });
});
