import { describe, expect, it } from 'vitest';
import { injectLoopGuards, withBudget, loopGuard } from '../../src/procedural/guard';
import { compileProcedural, makeApi } from '../../src/procedural/runtime';
import { checkDeterminism, recordingCtx } from '../../src/procedural/testing';

const api = makeApi({ t: 0.5, duration: 2, fps: 30, w: 100, h: 100, seed: 1, params: {} });

describe('loop guard injection', () => {
  it('guards while, classic for and do-while; leaves for-of/in and member names alone', () => {
    expect(injectLoopGuards('while (a < b) a++;', 'g')).toBe('while (g() && (a < b)) a++;');
    expect(injectLoopGuards('for (let i = 0; i < n; i++) {}', 'g')).toBe('for (let i = 0;g() && ( i < n); i++) {}');
    expect(injectLoopGuards('for (;;) {}', 'g')).toBe('for (;g();) {}');
    expect(injectLoopGuards('do { x() } while (y)', 'g')).toBe('do { x() } while (g() && (y))');
    expect(injectLoopGuards('for (const v of list) {}', 'g')).toBe('for (const v of list) {}');
    expect(injectLoopGuards('obj.while(1); obj.for (2)', 'g')).toBe('obj.while(1); obj.for (2)');
  });
  it('ignores loops inside strings, comments, templates and regex literals', () => {
    const src = `const s = "while (1) {}"; // for (;;)\n/* while(true) */ const r = /for\(;;\)/g; const t = \`while (\${a ? "for(;;)" : b})\`;`;
    expect(injectLoopGuards(src, 'g')).toBe(src);
  });
});

describe('time budget', () => {
  it('an infinite loop in agent code becomes a readable error instead of a hang', () => {
    for (const body of ['while (true) {}', 'for (;;) {}', 'let i = 0; do { i++ } while (i > -1)', 'for (let i = 0; i >= 0; i++) { for (let j = 0; j < 1; j++) {} }']) {
      const mod = compileProcedural(`({ draw(ctx, a) { ${body} } })`);
      const start = Date.now();
      const r = checkDeterminism(mod, { samples: 2 });
      expect(r.ok, body).toBe(false);
      expect(r.problem).toMatch(/excedeu o tempo/);
      expect(Date.now() - start).toBeLessThan(10000);
    }
  });
  it('normal loops are untouched and fast', () => {
    const mod = compileProcedural('({ draw(ctx, a) { for (let i = 0; i < 1000; i++) ctx.fillRect(i, 0, 1, 1); let k = 0; while (k < 10) k++; } })');
    const { ctx, log } = recordingCtx();
    withBudget(1000, () => mod.draw!(ctx, api));
    expect(log.filter((l) => l.startsWith('fillRect')).length).toBe(1000);
  });
  it('the guard is free outside a budget', () => {
    for (let i = 0; i < 5000; i++) loopGuard();
  });
});
