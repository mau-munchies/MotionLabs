import { describe, expect, it } from 'vitest';
import { BUILTIN_PROCEDURALS } from '../../src/procedural/library';
import { compileProcedural, makeApi, resolveParams, resolveProcedural } from '../../src/procedural/runtime';
import { checkDeterminism } from '../../src/procedural/testing';
import { parseProject } from '../../src/model/schema';
import { propKind } from '../../src/model/props';

describe('built-in procedural library', () => {
  for (const [name, mod] of Object.entries(BUILTIN_PROCEDURALS)) {
    it(`${name} is deterministic, documented and typed`, () => {
      expect(mod.description, 'description').toBeTruthy();
      expect(Object.keys(mod.params ?? {}).length, 'params').toBeGreaterThan(0);
      const r = checkDeterminism(mod);
      expect(r.problem).toBeUndefined();
      expect(r.ok).toBe(true);
      // different seeds should change something (randomness actually depends on the seed) — or nothing random at all
      const a = checkDeterminism(mod, { seed: 1 });
      expect(a.ok).toBe(true);
    });
  }
});

describe('agent-written procedurals', () => {
  it('compiles object, defineProcedural and export default forms', () => {
    for (const code of [
      '({ draw(ctx, a) { ctx.fillRect(0, 0, a.w * a.progress, 10); } })',
      'defineProcedural({ draw(ctx, a) { ctx.fillRect(0, 0, 1, 1); } })',
      'export default defineProcedural({ generate(a) { return [{ type: "rect", width: 10, height: 10 }, { type: "fill", color: "#fff" }]; } });',
    ]) {
      const m = compileProcedural(code);
      expect(checkDeterminism(m).ok).toBe(true);
    }
  });

  it('blocks Math.random, clocks and the DOM with a readable message', () => {
    expect(checkDeterminism(compileProcedural('({ draw(ctx) { ctx.fillRect(Math.random(), 0, 1, 1); } })')).problem).toMatch(/Math\.random/);
    expect(checkDeterminism(compileProcedural('({ draw(ctx) { ctx.fillRect(Date.now(), 0, 1, 1); } })')).ok).toBe(false);
    expect(checkDeterminism(compileProcedural('({ draw(ctx) { document.title = "x"; } })')).ok).toBe(false);
  });

  it('catches state kept between frames', () => {
    const leaky = compileProcedural('(() => { let n = 0; return { draw(ctx) { ctx.fillRect(n++, 0, 1, 1); } }; })()');
    const r = checkDeterminism(leaky);
    expect(r.ok).toBe(false);
    expect(r.problem).toMatch(/diferente/);
  });

  it('reports syntax errors and wrong shapes', () => {
    expect(() => compileProcedural('({ draw(ctx { })')).toThrow(/procedural inválido/);
    expect(() => compileProcedural('({ paint() {} })')).toThrow(/draw\(ctx, api\)|generate/);
  });

  it('validates generated vector items', () => {
    const bad = compileProcedural('({ generate() { return [{ type: "rect", width: -5, height: 1 }]; } })');
    expect(checkDeterminism(bad).problem).toMatch(/item inválido/);
  });

  it('project procedurals take precedence and merge their param specs', () => {
    const project = parseProject({
      version: 1, name: 'p', assets: [],
      settings: { durationSec: 1, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#000' },
      scenes: [{ id: 's', name: 's', start: 0, duration: 1, layers: [] }],
      procedurals: [{ name: 'my.dots', params: { count: { type: 'number', default: 3, max: 10 } }, code: '({ draw(ctx, a) { for (let i = 0; i < a.params.count; i++) ctx.fillRect(i, 0, 1, 1); } })' }],
    });
    const mod = resolveProcedural(project, 'my.dots')!;
    expect(resolveParams(mod.params, { count: 50 }).count).toBe(10);
    expect(resolveParams(mod.params, { count: 'x' }).count).toBe(3);
    expect(resolveProcedural(project, 'particles.burst')).toBe(BUILTIN_PROCEDURALS['particles.burst']);
    expect(resolveProcedural(project, 'nope')).toBeNull();
  });
});

describe('api', () => {
  it('rand/noise are seeded and stagger/map clamp', () => {
    const a = makeApi({ t: 0.5, duration: 2, fps: 30, w: 100, h: 100, seed: 7, params: {} });
    const b = makeApi({ t: 1.5, duration: 2, fps: 30, w: 100, h: 100, seed: 7, params: {} });
    const c = makeApi({ t: 0.5, duration: 2, fps: 30, w: 100, h: 100, seed: 8, params: {} });
    expect(a.rand(3)).toBe(b.rand(3));
    expect(a.rand(3)).not.toBe(c.rand(3));
    expect(a.progress).toBe(0.25);
    expect(a.frame).toBe(15);
    expect(a.stagger(0, 0.1, 1)).toBe(0.5);
    expect(a.stagger(10, 0.1, 1)).toBe(0);
    expect(a.map(5, 0, 10, 100, 200)).toBe(150);
    expect(a.mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(a.alpha('#ff0000', 0.5)).toBe('#ff000080');
  });

  it('procedural params are animatable as props.params.<name>', () => {
    const layer = {
      id: 'l', name: 'l', type: 'procedural', visible: true, locked: false, start: 0, duration: 2, anchorX: 0.5, anchorY: 0.5,
      x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
      props: { fn: 'particles.burst', seed: 1, width: 10, height: 10, params: { count: 5, color: '#ffffff' }, clip: false, time: 0, speed: 1 },
    } as never;
    expect(propKind(layer, 'props.params.count')).toBe('number');
    expect(propKind(layer, 'props.params.color')).toBe('color');
    expect(propKind(layer, 'props.time')).toBe('number');
  });
});
