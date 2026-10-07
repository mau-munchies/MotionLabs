import { describe, expect, it } from 'vitest';
import { BUILTIN_COMPONENTS } from '../../src/components/library';
import { componentTime, expandComponent, fillTemplate, resolveComponent, templateParams } from '../../src/components/runtime';
import { parseProject, type ParamSpec } from '../../src/model/schema';

/** Extreme values per param type: each must still expand into valid layers. */
function edges(spec: ParamSpec): unknown[] {
  switch (spec.type) {
    case 'number': return [spec.min ?? -1e6, spec.max ?? 1e6, 0];
    case 'string': return ['', 'x'.repeat(200)];
    case 'color': return ['#000', '#ffffff00'];
    case 'boolean': return [true, false];
    case 'enum': return spec.options;
    case 'numbers': return [[], [0], [1e6, -5]];
    case 'colors': return [[], ['#f00']];
    case 'asset': return ['', 'missing-asset'];
    case 'comp': return ['', 'missing-comp'];
  }
}

describe('built-in component library', () => {
  for (const [name, mod] of Object.entries(BUILTIN_COMPONENTS)) {
    it(`${name}: documented, expands with defaults and with edge params`, () => {
      expect(mod.description).toBeTruthy();
      expect(Object.keys(mod.params).length).toBeGreaterThan(0);
      expect(mod.protectIn + mod.protectOut).toBeLessThanOrEqual(mod.duration);
      const comp = expandComponent(mod, name, {});
      expect(comp.layers.length).toBeGreaterThan(0);
      expect(comp.width).toBe(mod.width);
      for (const [k, spec] of Object.entries(mod.params)) for (const v of edges(spec)) expect(() => expandComponent(mod, name, { [k]: v }), `${k}=${JSON.stringify(v)}`).not.toThrow();
    });
  }

  it('ids are stable across expansions and references follow them', () => {
    const mod = BUILTIN_COMPONENTS['lower-third'];
    const a = expandComponent(mod, 'lower-third', { name: 'A' });
    const b = expandComponent(mod, 'lower-third', { name: 'B' });
    expect(a.layers.map((l) => l.id)).toEqual(b.layers.map((l) => l.id));
    expect(a.layers[0].id).toBe('lower-third:0');
  });
});

describe('templates', () => {
  it('whole placeholders keep their type, partial ones interpolate', () => {
    const out = fillTemplate({ x: '{{params.x}}', c: '{{ params.c }}', t: 'Olá, {{params.name}}!', on: '{{params.on}}', list: ['{{params.x}}'] }, { x: 12, c: '#f00', name: 'Ana', on: false });
    expect(out).toEqual({ x: 12, c: '#f00', t: 'Olá, Ana!', on: false, list: [12] });
    expect([...templateParams({ a: '{{params.a}} e {{params.b}}', n: [{ z: '{{params.c}}' }] })].sort()).toEqual(['a', 'b', 'c']);
  });

  it('a project component expands, uses defaults, and a changed definition is not served from cache', () => {
    const base = {
      version: 1, name: 'p', assets: [],
      settings: { durationSec: 2, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#000' },
      scenes: [{ id: 's', name: 's', start: 0, duration: 2, layers: [] }],
    };
    const def = (color: string) => ({
      name: 'badge', width: 200, height: 100, duration: 2,
      params: { label: { type: 'string', default: 'NOVO' }, color: { type: 'color', default: color }, size: { type: 'number', default: 40 } },
      layers: [
        { type: 'shape', name: 'bg', x: 100, y: 50, props: { shape: 'rect', width: 200, height: 100, color: '{{params.color}}', cornerRadius: 50, strokeColor: '#fff', strokeWidth: 0 } },
        { type: 'text', name: 't', x: 100, y: 50, props: { content: '{{params.label}}!', fontFamily: 'Inter', fontSize: '{{params.size}}', fontWeight: 800, lineHeight: 1, letterSpacing: 0, align: 'center', color: '#000' } },
      ],
    });
    const p1 = parseProject({ ...base, components: [def('#ff0000')] });
    const c1 = expandComponent(resolveComponent(p1, 'badge')!, 'badge', { size: 52 });
    expect(c1.layers[0].type === 'shape' && c1.layers[0].props.color).toBe('#ff0000');
    expect(c1.layers[1].type === 'text' && c1.layers[1].props.content).toBe('NOVO!');
    expect(c1.layers[1].type === 'text' && c1.layers[1].props.fontSize).toBe(52);
    expect(c1.layers[0].duration).toBe(2);
    const p2 = parseProject({ ...base, components: [def('#00ff00')] });
    const c2 = expandComponent(resolveComponent(p2, 'badge')!, 'badge', { size: 52 });
    expect(c2.layers[0].type === 'shape' && c2.layers[0].props.color).toBe('#00ff00');
  });

  it('a broken template gives a readable error with the path', () => {
    const p = parseProject({
      version: 1, name: 'p', assets: [],
      settings: { durationSec: 1, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#000' },
      scenes: [{ id: 's', name: 's', start: 0, duration: 1, layers: [] }],
      components: [{ name: 'bad', width: 10, height: 10, duration: 1, params: { w: { type: 'string', default: 'x' } }, layers: [{ type: 'shape', props: { shape: 'rect', width: '{{params.w}}', height: 1, color: '#fff' } }] }],
    });
    expect(() => expandComponent(resolveComponent(p, 'bad')!, 'bad', {})).toThrow(/componente bad: camada inválida em \[0\.props\.width\]/);
  });
});

describe('componentTime (protected in/out)', () => {
  const m = { duration: 4, protectIn: 1, protectOut: 0.6 };
  it('same length → identity', () => {
    for (const t of [0, 0.5, 1, 2, 3.4, 4]) expect(componentTime(m, 4, t)).toBeCloseTo(t);
  });
  it('stretched: in/out keep their timing, the middle stretches', () => {
    expect(componentTime(m, 8, 0.5)).toBeCloseTo(0.5);
    expect(componentTime(m, 8, 1)).toBeCloseTo(1);
    expect(componentTime(m, 8, 8 - 0.3)).toBeCloseTo(4 - 0.3);
    expect(componentTime(m, 8, 1 + (8 - 1.6) / 2)).toBeCloseTo(1 + (4 - 1.6) / 2);
  });
  it('shorter than in+out → scaled uniformly', () => {
    expect(componentTime(m, 0.8, 0.4)).toBeCloseTo(2);
  });
});

describe('comp params in cycles (QA P2-25)', () => {
  it('a comp whose phone-frame shows the same comp is a recursion error', async () => {
    const { comp, layer, project, scene } = await import('../../src/sdk');
    const { validateProject } = await import('../../src/node/io');
    const rec = comp('rec', { id: 'rec', width: 1080, height: 1920, duration: 2 }, [layer.component('phone-frame', { x: 540, y: 960, params: { screenComp: 'rec' } })]);
    const p = project({ name: 'ciclo', aspect: '9:16', comps: [rec], scenes: [scene('s', 2, [layer.comp(rec)])] });
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    expect(r.ok).toBe(false);
    expect((r as { issues: { path: string; message: string }[] }).issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'comps[0].layers[0].props.params', message: expect.stringContaining('recursão de composições: rec → rec') })]),
    );
    // a screen comp that does not loop back is fine
    const ui = comp('ui', { id: 'ui', width: 564, height: 1204, duration: 2 }, [layer.text('oi')]);
    const ok = project({ name: 'ok', aspect: '9:16', comps: [ui], scenes: [scene('s', 2, [layer.component('phone-frame', { x: 540, y: 960, params: { screenComp: 'ui' } })])] });
    expect(validateProject(JSON.parse(JSON.stringify(ok)))).toMatchObject({ ok: true });
  }, 30_000);
});
