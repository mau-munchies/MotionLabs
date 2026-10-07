// chart.bars geometry and text (QA P3-44…48). The decimals rules live in chart-bars.test.ts.
import { describe, expect, it } from 'vitest';
import { bars } from '../../src/procedural/library/charts';
import { makeApi, resolveParams } from '../../src/procedural/runtime';
import { recordingCtx } from '../../src/procedural/testing';

type Rect = { type: 'rect'; y: number; height: number };
const run = (params: Record<string, unknown>, t = 10) => {
  const api = makeApi({ t, duration: 10, fps: 30, w: 1000, h: 600, seed: 1, params: resolveParams(bars.params, params) });
  const rects = (bars.generate!(api) as unknown as { items: Rect[] }[]).map((g) => g.items[0]);
  const { ctx, log } = recordingCtx();
  bars.draw!(ctx, api);
  return { rects, log: log.join('\n') };
};

describe('chart.bars geometry (QA P3-44…48)', () => {
  it('no values → nothing at all (no phantom bar)', () => {
    const r = run({ values: [], labels: 'A|B', showValues: true });
    expect(r.rects).toEqual([]);
    expect(r.log).not.toMatch(/fillText/);
  });

  it('a max below the data clamps the bar inside the area', () => {
    const r = run({ values: [50, 500], max: 100 });
    for (const b of r.rects) {
      expect(b.y - b.height / 2).toBeGreaterThanOrEqual(-1e-6);
      expect(b.y + b.height / 2).toBeLessThanOrEqual(600 + 1e-6);
    }
    expect(r.rects[1].height).toBeCloseTo(600, 6); // full height, not 5×
  });

  it('negative values grow down from the zero line', () => {
    const [pos, neg] = run({ values: [30, -10] }).rects;
    const zero = pos.y + pos.height / 2; // bottom of the positive bar
    expect(neg.y - neg.height / 2).toBeCloseTo(zero, 6); // top of the negative bar
    expect(neg.height).toBeCloseTo(pos.height / 3, 6);
  });

  it('value text: pt-BR grouping and the prefix', () => {
    const { log } = run({ values: [0.333, 1234567.891, 12], showValues: true, prefix: 'US$ ' });
    expect(log).toContain('US$ 0,33');
    expect(log).toContain('US$ 1.234.567,89');
    expect(log).toContain('US$ 12');
    expect(log).not.toContain('US$ 12,00');
  });

  it('the default chart keeps its old geometry (bars from the bottom edge, full height)', () => {
    const [a, b] = run({ values: [40, 80] }).rects;
    expect(b.y + b.height / 2).toBeCloseTo(600, 6);
    expect(b.height).toBeCloseTo(600, 6);
    expect(a.height).toBeCloseTo(300, 6);
  });
});

describe('chart.bars: baseline, trend and end label (wave 3)', () => {
  // values [10, 20] in 1000×600, no texts: bar centers x 250 / 750, tops y 300 / 0, bars end at 0.08 + 0.7 = 0.78 s
  const base = { values: [10, 20] };

  it('defaults draw nothing extra (output identical to before)', () => {
    expect(run(base).log).toBe('');
  });

  it('baseline: a dashed line at that value, full width once drawn, with its label; nothing before the bars end', () => {
    expect(run({ ...base, baseline: 10, baselineLabel: 'antes' }, 0.5).log).toBe('');
    const log = run({ ...base, baseline: 10, baselineLabel: 'antes' }).log;
    expect(log).toMatch(/setLineDash\(\[[\d.]+,[\d.]+\]\)/);
    expect(log).toContain('moveTo(0,300)');
    expect(log).toContain('lineTo(1000,300)');
    expect(log).toMatch(/fillText\(antes,/);
  });

  it('the baseline label moves away from a value text it would cover', () => {
    // baseline at the first bar's top: above-left would sit on "14h" → it goes to the right side
    const log = run({ values: [14, 8], showValues: true, baseline: 14, baselineLabel: 'antes' }).log;
    const m = /fillText\(antes,([\d.]+),/.exec(log);
    expect(m).toBeTruthy();
    expect(Number(m![1])).toBeGreaterThan(500);
  });

  it('trend: through the bar tops, ending on the last one with a dot', () => {
    const log = run({ ...base, trend: true }).log;
    expect(log).toContain('moveTo(250,300)');
    expect(log).toContain('lineTo(750,0)');
    expect(log).toMatch(/arc\(750,0,/);
    expect(run({ ...base, trend: true }, 0.7).log).toBe(''); // still growing
  });

  it('end label: a pill above the highlighted (or last) bar, at the end — and its headroom only when present', () => {
    const log = run({ ...base, endLabel: '+6h livres' }).log;
    expect(log).toMatch(/roundRect\(/);
    expect(log).toContain('fillText(+6h livres,0,0)');
    const withPill = run({ ...base, endLabel: '+6h' }).rects;
    const without = run(base).rects;
    expect(withPill[1].height).toBeLessThan(without[1].height); // room on top for the pill
    expect(run({ ...base, endLabel: '+6h', highlight: 0 }).log).toMatch(/translate\(250,/);
  });

  it('the pill is the values size or 9% of the chart height (whichever is bigger), the note 0.8 of the text; labelSize sets both', () => {
    const auto = run({ ...base, fontSize: 40, endLabel: '+6h', baseline: 10, baselineLabel: 'antes' }).log;
    expect(auto).toContain('font=800 54px "Inter"'); // 600 × 0.09
    expect(auto).toContain('font=600 32px "Inter"');
    const set = run({ ...base, fontSize: 40, labelSize: 56, endLabel: '+6h', baseline: 10, baselineLabel: 'antes' }).log;
    expect(set).toContain('font=800 56px "Inter"');
    expect(set).toContain('font=600 56px "Inter"');
    // a bigger pill takes more headroom: the tallest bar gets shorter
    const h = (o: Record<string, unknown>) => run({ ...base, fontSize: 40, endLabel: '+6h', ...o }).rects[1].height;
    expect(h({ labelSize: 80 })).toBeLessThan(h({}));
  });

  it('a giant labelSize is capped: the pill stays within a quarter of the chart height (P3-63)', () => {
    const log = run({ ...base, labelSize: 300, endLabel: '+6h', baseline: 10, baselineLabel: 'antes' }).log;
    const sizes = [...log.matchAll(/font=(?:800|600) ([\d.]+)px/g)].map((m) => Number(m[1]));
    expect(Math.max(...sizes)).toBeLessThanOrEqual((600 * 0.25) / 1.6 + 1e-6);
  });

  it('the end pill sits above the value of its bar, never over it (P3-64: "90" in April)', () => {
    const { log } = run({ values: [40, 72, 55, 90], labels: 'Jan|Fev|Mar|Abr', showValues: true, highlight: 3, endLabel: '+6h livres', fontSize: 40 });
    const tr = /translate\(([\d.]+),([\d.]+)\)\nscale\([\d.]+,[\d.]+\)[\s\S]*?roundRect\(([-\d.]+),([-\d.]+),([\d.]+),([\d.]+)/.exec(log)!;
    const pillBottom = Number(tr[2]) + Number(tr[4]) + Number(tr[6]);
    const value = [...log.matchAll(/fillText\(90,[\d.]+,([\d.]+)/g)].pop()!;
    const valueTop = Number(value[1]) - 40; // bottom baseline, about one font size tall
    expect(pillBottom).toBeLessThanOrEqual(valueTop + 1e-6);
  });

  it('a reference line through a value: the label moves away from the line to a free place (no chip needed)', () => {
    // baseline 2 = the first bar's value: every spot hugging the line touches "2h" or a bar
    const { log } = run({ values: [2, 3, 5, 8], showValues: true, suffix: 'h', baseline: 2, baselineLabel: 'antes', fontSize: 40 });
    const m = /fillText\(antes,([\d.]+),([\d.]+)/.exec(log)!;
    const lineY = Number(/moveTo\(0,([\d.]+)\)/.exec(log)![1]);
    expect(Math.abs(Number(m[2]) - lineY)).toBeGreaterThan(40 * 0.25);
    expect(log).not.toMatch(/rgba\(0,0,0,0\.6\)|rgba\(255,255,255,0\.8\)/); // found a free place: no chip
  });
});
