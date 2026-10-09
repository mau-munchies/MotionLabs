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

  it('a low reference line: the label stays out of the label rows under the bars (agent report v1.1: on "Abr")', () => {
    for (const [w, h] of [[1000, 600], [900, 900]]) {
      const api = makeApi({ t: 10, duration: 10, fps: 30, w, h, seed: 1,
        params: resolveParams(bars.params, { values: [2, 3, 5, 8], labels: 'Jan|Fev|Mar|Abr', showValues: true, baseline: 1, baselineLabel: 'antes' }) });
      const { ctx, log: lines } = recordingCtx();
      bars.draw!(ctx, api);
      const log = lines.join('\n');
      const size = Number(/font=600 ([\d.]+)px[^\n]*\n(?:[^\n]*\n)*?fillText\(antes/.exec(log)![1]);
      const label = Number(/fillText\(antes,[\d.]+,([\d.]+)/.exec(log)![1]);
      const rowTop = Math.min(...[...log.matchAll(/fillText\((?:Jan|Fev|Mar|Abr),[\d.]+,([\d.]+)\)/g)].map((m) => Number(m[1])));
      // by its line (top baseline) above the rows, or — no free place there — in the legend row under them (middle baseline)
      if (/textBaseline=middle\nfillText\(antes/.test(log)) expect(label - size / 2).toBeGreaterThanOrEqual(rowTop + size * 1.15);
      else expect(label + size).toBeLessThanOrEqual(rowTop);
    }
  });

  it('the reference line breaks behind a value it crosses (QA R-12: the "6" of a low bar under a line at 9)', () => {
    const { log } = run({ values: [8, 12, 30, 6, 10], showValues: true, baseline: 9 });
    // the dashed segments of the line (moveTo/lineTo pairs at its y)
    const y = Number(/moveTo\(([\d.]+),([\d.]+)\)/.exec(log)![2]);
    const segs = [...log.matchAll(/moveTo\(([\d.]+),([\d.]+)\)\nlineTo\(([\d.]+),([\d.]+)\)/g)].filter((m) => Number(m[2]) === y).map((m) => [Number(m[1]), Number(m[3])]);
    expect(segs.length).toBeGreaterThan(1);
    // the "6" (4th of 5 slots of 200 px: centered on x = 700) sits on the line: no segment passes behind it
    expect(segs.some(([x0, x1]) => x0 < 700 && x1 > 700)).toBe(false);
    // a value far from the line ("30") does not open a gap: the line still reaches the right edge
    expect(Math.max(...segs.map((s) => s[1]))).toBe(1000);
  });

  it('no place by the line ("antes da Pauta" under tall bars, QA R-12): a legend row under the chart, the bars make room', () => {
    const qa = { values: [40, 72, 55, 90, 64], labels: 'Jan|Fev|Mar|Abr|Mai', showValues: true, baseline: 14, trend: true, endLabel: '+6h livres' };
    const api = (params: Record<string, unknown>) => makeApi({ t: 10, duration: 10, fps: 30, w: 900, h: 700, seed: 1, params: resolveParams(bars.params, params) });
    const draw = (params: Record<string, unknown>) => {
      const { ctx, log } = recordingCtx();
      bars.draw!(ctx, api(params));
      return log.join('\n');
    };
    const tallest = (params: Record<string, unknown>) => Math.max(...(bars.generate!(api(params)) as unknown as { items: Rect[] }[]).map((g) => g.items[0].height));
    const log = draw({ ...qa, baselineLabel: 'antes da Pauta' });
    const m = /textBaseline=middle\nfillText\(antes da Pauta,([\d.]+),([\d.]+)/.exec(log)!;
    expect(m).toBeTruthy();
    const rowsBottom = Math.max(...[...log.matchAll(/fillText\((?:Jan|Fev|Mar|Abr|Mai),[\d.]+,([\d.]+)\)/g)].map((x) => Number(x[1])));
    expect(Number(m[2])).toBeGreaterThan(rowsBottom); // under the bar labels
    expect(log).not.toMatch(/rgba\(0,0,0,0\.6\)|rgba\(255,255,255,0\.8\)/); // no chip over the bars any more
    expect(tallest({ ...qa, baselineLabel: 'antes da Pauta' })).toBeLessThan(tallest(qa));
    // with a free place by the line: no legend, the bars keep their size
    const free = { values: [14, 8], showValues: true, baseline: 14 };
    expect(draw({ ...free, baselineLabel: 'antes' })).not.toMatch(/textBaseline=middle\nfillText\(antes/);
    expect(tallest({ ...free, baselineLabel: 'antes' })).toBe(tallest(free));
  });

  it('the baseline label keeps clear of the end pill', () => {
    const log = run({ values: [14, 8], showValues: true, baseline: 14, baselineLabel: 'antes', endLabel: '+6h livres' }).log;
    const [, lx, ly] = /fillText\(antes,([\d.]+),([\d.]+)/.exec(log)!.map(Number);
    const [, cx, cy] = /translate\(([\d.]+),([\d.]+)\)/.exec(log)!.map(Number);
    const [, rx, ry, rw, rh] = /roundRect\(([-\d.]+),([-\d.]+),([\d.]+),([\d.]+)/.exec(log)!.map(Number);
    const apart = lx + 50 <= cx + rx || lx >= cx + rx + rw || ly + 33.6 <= cy + ry || ly >= cy + ry + rh; // "antes" = 50 px in the fake ctx
    expect(apart).toBe(true);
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
