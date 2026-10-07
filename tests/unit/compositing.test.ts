import { describe, expect, it } from 'vitest';
import { getPath, propKind } from '../../src/model/props';
import type { Layer } from '../../src/model/schema';
import { validateProject } from '../../src/node/io';
import { lintProject } from '../../src/node/lint';
import { comp, ease, fx, kf, layer, mask, project, scene } from '../../src/sdk';

const frame = (o: Partial<Parameters<typeof layer.rect>[0]> = {}) => layer.rect({ x: 540, y: 960, width: 1080, height: 1920, ...o });
const small = (o: Partial<Parameters<typeof layer.rect>[0]> = {}) => layer.rect({ x: 540, y: 960, width: 200, height: 200, ...o });

describe('sdk: fx and mask', () => {
  it('effects get defaults and automatic unique names; explicit names are kept', () => {
    const l = small({ effects: [fx.blur(), fx.blur(30), fx.dropShadow({ name: 'sombra', distance: 20 }), fx.glow(), fx.tint('#ff0000', 0.5)] });
    expect(l.effects!.map((e) => e.name)).toEqual(['blur', 'blur2', 'sombra', 'glow', 'tint']);
    expect(l.effects![2]).toEqual({ type: 'dropShadow', name: 'sombra', color: '#000000', opacity: 0.5, angle: 135, distance: 20, softness: 16 });
    expect(fx.colorAdjust({ saturation: 0 })).toMatchObject({ brightness: 1, contrast: 1, saturation: 0, hue: 0 });
    expect(fx.echo()).toMatchObject({ count: 4, delay: 0.05, decay: 0.6 });
    expect(() => small({ effects: [fx.blur(1, { name: 'a' }), fx.glow({ name: 'a' })] })).toThrow(/duplicado "a"/);
    expect(() => small({ masks: [mask.rect({ name: 'a.b' })] })).toThrow(/inválido/);
  });

  it('keys attached to effects and masks become layer keyframes; explicit keys win on the same time', () => {
    const l = small({
      effects: [fx.blur(24, { name: 'foco', keys: { radius: [kf(0, 24, ease.expoOut), kf(0.8, 0)] } })],
      masks: [mask.rect({ width: 0, keys: { width: [kf(0, 0), kf(0.5, 600)] } }), mask.ellipse({ inverted: true, feather: 10 })],
      keys: { 'effects.foco.radius': [kf(0.8, 5)] },
    });
    expect(l.masks!.map((m) => [m.name, m.shape, m.inverted])).toEqual([['mask', 'rect', false], ['mask2', 'ellipse', true]]);
    expect(l.keyframes['effects.foco.radius'].map((k) => [k.time, k.value])).toEqual([[0, 24], [0.8, 5]]);
    expect(l.keyframes['masks.mask.width']).toHaveLength(2);
    // the paths resolve on the built layer
    expect(propKind(l as unknown as Layer, 'effects.foco.radius')).toBe('number');
    expect(propKind(l as unknown as Layer, 'masks.mask2.feather')).toBe('number');
    expect(getPath(l as unknown as Layer, 'masks.mask2.inverted')).toBe(true);
    expect(propKind(l as unknown as Layer, 'masks.mask2.inverted')).toBeNull();
  });

  it('mask.path keeps the bezier; matte and motionBlur options', () => {
    const p = { vertices: [[0, 0], [100, 0], [50, 80]] as [number, number][], inTangents: [[0, 0], [0, 0], [0, 0]] as [number, number][],
      outTangents: [[0, 0], [0, 0], [0, 0]] as [number, number][], closed: true };
    expect(mask.path(p, { mode: 'subtract' })).toMatchObject({ shape: 'path', mode: 'subtract', path: p });
    const src = layer.text('Oi', { id: 'src', visible: false });
    const l = small({ matte: { layer: src }, motionBlur: true });
    expect(l).toMatchObject({ matte: { layer: 'src', mode: 'alpha' }, motionBlur: true });
    expect(small({ matte: { layer: 'src', mode: 'lumaInverted' } }).matte).toEqual({ layer: 'src', mode: 'lumaInverted' });
    expect(small()).not.toHaveProperty('effects');
    expect(small()).not.toHaveProperty('matte');
  });
});

describe('sdk: comps', () => {
  const badge = comp('Selo', { id: 'selo', width: 400, height: 400, duration: 2 }, [
    layer.ellipse({ x: 200, y: 200, width: 300, height: 300 }),
    layer.text('NOVO', { x: 200, y: 200, start: 0.5 }),
  ]);

  it('comp() resolves layer timing in its own timeline; layer.comp defaults to the comp size', () => {
    expect(badge.layers.map((l) => [l.start, l.duration])).toEqual([[0, 2], [0.5, 1.5]]);
    const l = layer.comp(badge, { x: 100, y: 100, speed: 0.5, loop: false });
    expect(l).toMatchObject({ type: 'comp', name: 'Selo', props: { compId: 'selo', width: 400, height: 400, time: 0, speed: 0.5, loop: false } });
    const remapped = layer.comp(badge, { timeRemap: [kf(0, 0, ease.inOut), kf(4, 1)] });
    expect(remapped.keyframes['props.time'].map((k) => k.value)).toEqual([0, 1]);
    expect(() => layer.comp('selo')).toThrow(/width e height/);
    expect(layer.comp('selo', { width: 10, height: 10 }).props).toMatchObject({ compId: 'selo' });
  });

  it('project({ comps }) validates; a comp layer whose comp is not listed throws a helpful error', () => {
    const p = project({ name: 'c', aspect: '9:16', comps: [badge], shutterAngle: 90, motionBlurSamples: 6,
      scenes: [scene('a', 3, [layer.comp(badge, { x: 540, y: 960 })])] });
    expect(p.comps).toHaveLength(1);
    expect(p.settings).toMatchObject({ shutterAngle: 90, motionBlurSamples: 6 });
    const v = validateProject(JSON.parse(JSON.stringify(p)));
    expect(v.ok ? [] : v.issues).toEqual([]);
    expect(() => project({ name: 'c', scenes: [scene('a', 1, [layer.comp(badge)])] })).toThrow(/não está em project\(\{ comps/);
    expect(project({ name: 'd', scenes: [scene('a', 1, [small()])] }).settings).toMatchObject({ shutterAngle: 180, motionBlurSamples: 8 });
  });
});

describe('validateProject: compositing references', () => {
  const base = () => {
    const inner = comp('Inner', { id: 'inner', width: 100, height: 100, duration: 1 }, [small({ id: 'i1' })]);
    const outer = comp('Outer', { id: 'outer', width: 200, height: 200, duration: 1 }, [layer.comp(inner, { id: 'o1' })]);
    return project({
      name: 'v',
      comps: [inner, outer],
      scenes: [
        scene('a', 2, [
          layer.text('Oi', { id: 't', visible: false }),
          small({ id: 'r', effects: [fx.blur(4, { name: 'foco' })], masks: [mask.rect({ name: 'm' })] }),
          small({ id: 's' }),
          layer.comp(outer, { id: 'c' }),
        ]),
        scene('b', 1, [small({ id: 'e' })]),
      ],
    });
  };
  const issuesOf = (mutate: (p: ReturnType<typeof base>) => void) => {
    const p = JSON.parse(JSON.stringify(base()));
    mutate(p);
    const r = validateProject(p);
    return r.ok ? [] : r.issues;
  };
  const L = (p: ReturnType<typeof base>, si: number, li: number) => p.scenes[si].layers[li] as Layer;

  it('the base project is valid', () => {
    expect(issuesOf(() => undefined)).toEqual([]);
  });

  it('effects/masks paths: typos are reported with the valid compositing paths', () => {
    const issues = issuesOf((p) => {
      L(p, 0, 1).keyframes['effects.foco.radus'] = [{ id: 'k', time: 0, value: 1, easing: { type: 'linear' } }];
      L(p, 0, 1).keyframes['masks.m.width'] = [{ id: 'k2', time: 0, value: 1, easing: { type: 'linear' } }];
      L(p, 0, 1).keyframes['masks.m.mode'] = [{ id: 'k3', time: 0, value: 1, easing: { type: 'linear' } }];
    });
    expect(issues.map((i) => i.path)).toEqual(['scenes[0].layers[1].keyframes["effects.foco.radus"]', 'scenes[0].layers[1].keyframes["masks.m.mode"]']);
    expect(issues[0].message).toMatch(/inexistente.*effects\.foco\.radius/);
    expect(issues[1].message).toMatch(/não animável/);
  });

  it('duplicate or dotted effect/mask names', () => {
    const issues = issuesOf((p) => {
      const l = L(p, 0, 1);
      l.effects = [...l.effects!, { ...l.effects![0] }];
      l.masks = [{ ...l.masks![0], name: 'a.b' }];
    });
    expect(issues).toEqual([
      { path: 'scenes[0].layers[1].effects[1].name', message: expect.stringMatching(/duplicado "foco"/) },
      { path: 'scenes[0].layers[1].masks[0].name', message: expect.stringMatching(/inválido/) },
    ]);
  });

  it('matte: missing, other scene, self, cycle', () => {
    expect(issuesOf((p) => { L(p, 0, 1).matte = { layer: 'zz', mode: 'alpha' }; })).toEqual([
      { path: 'scenes[0].layers[1].matte.layer', message: 'camada inexistente: zz' },
    ]);
    expect(issuesOf((p) => { L(p, 0, 1).matte = { layer: 'e', mode: 'alpha' }; })[0].message).toMatch(/outra cena \(scenes\[1\]\)/);
    expect(issuesOf((p) => { L(p, 0, 1).matte = { layer: 'i1', mode: 'alpha' }; })[0].message).toMatch(/outra composição \(comps\[0\]\)/);
    expect(issuesOf((p) => { L(p, 0, 1).matte = { layer: 'r', mode: 'alpha' }; })[0].message).toMatch(/si mesma/);
    const cyc = issuesOf((p) => {
      L(p, 0, 1).matte = { layer: 's', mode: 'alpha' };
      L(p, 0, 2).matte = { layer: 'r', mode: 'luma' };
    });
    expect(cyc).toEqual([
      { path: 'scenes[0].layers[1].matte.layer', message: 'ciclo de mattes: r → s → r' },
      { path: 'scenes[0].layers[2].matte.layer', message: 'ciclo de mattes: s → r → s' },
    ]);
    expect(issuesOf((p) => { L(p, 0, 1).matte = { layer: 't', mode: 'alpha' }; })).toEqual([]);
  });

  it('comp layers: unknown compId (scenes and comps), direct and indirect recursion', () => {
    const missing = issuesOf((p) => {
      (L(p, 0, 3).props as { compId: string }).compId = 'nope';
    });
    expect(missing).toEqual([{ path: 'scenes[0].layers[3].props.compId', message: expect.stringMatching(/inexistente: nope \(existem: inner, outer\)/) }]);
    const self = issuesOf((p) => {
      p.comps[0].layers.push({ ...JSON.parse(JSON.stringify(p.comps[1].layers[0])), id: 'loop', props: { ...p.comps[1].layers[0].props, compId: 'inner' } });
    });
    expect(self).toEqual([{ path: 'comps[0].layers[1].props.compId', message: 'recursão de composições: inner → inner' }]);
    const indirect = issuesOf((p) => {
      p.comps[0].layers.push({ ...JSON.parse(JSON.stringify(p.comps[1].layers[0])), id: 'back', props: { ...p.comps[1].layers[0].props, compId: 'outer' } });
    });
    expect(indirect.map((i) => i.message)).toEqual(['recursão de composições: inner → outer → inner', 'recursão de composições: outer → inner → outer']);
    expect(indirect[0].path).toBe('comps[0].layers[1].props.compId');
  });

  it('layer ids are unique across scenes and comps; duplicate comp ids', () => {
    const dup = issuesOf((p) => {
      p.comps[0].layers[0].id = 'r';
      p.comps[1].id = 'inner';
    });
    expect(dup.map((i) => i.path)).toEqual(expect.arrayContaining(['comps[1].id', 'comps[0].layers[0].id']));
  });
});

describe('lint: heavy-effects and matte-source-visible', () => {
  const lint = (...layers: ReturnType<typeof small>[]) =>
    lintProject(project({ name: 'l', aspect: '9:16', scenes: [scene('a', 2, layers)] }));
  const of = (issues: ReturnType<typeof lintProject>, rule: string) => issues.filter((i) => i.rule === rule);

  it('blur over 40 px on a large layer warns (keyframed peaks count); small layers or small radii pass', () => {
    expect(of(lint(frame({ effects: [fx.blur(60)] })), 'heavy-effects')).toMatchObject([{ severity: 'warn', path: 'scenes[0].layers[0].effects[0]' }]);
    expect(of(lint(small({ effects: [fx.blur(60)] })), 'heavy-effects')).toEqual([]);
    expect(of(lint(frame({ effects: [fx.blur(20)] })), 'heavy-effects')).toEqual([]);
    const pulled = frame({ effects: [fx.blur(0, { name: 'foco', keys: { radius: [kf(0, 80, ease.expoOut), kf(1, 0)] } })] });
    expect(of(lint(pulled), 'heavy-effects')[0].message).toMatch(/80 px/);
    expect(of(lint(frame({ effects: [fx.glow({ radius: 90 })] })), 'heavy-effects')[0].severity).toBe('info');
    expect(of(lint(small({ effects: [fx.echo({ count: 15 })] })), 'heavy-effects')[0].message).toMatch(/16×/);
  });

  it('motion blur on many layers warns once; on a still layer it is info', () => {
    const movers = Array.from({ length: 6 }, (_, i) => small({ y: 300 + i * 200, motionBlur: true, keys: { x: [kf(0, 0, ease.expoOut), kf(0.5, 540)] } }));
    const many = of(lint(...movers), 'heavy-effects');
    expect(many).toMatchObject([{ severity: 'warn', path: 'settings.motionBlurSamples' }]);
    expect(many[0].message).toMatch(/6 camadas/);
    expect(of(lint(...movers.slice(0, 3)), 'heavy-effects')).toEqual([]);
    expect(of(lint(small({ motionBlur: true })), 'heavy-effects')).toMatchObject([{ severity: 'info', path: 'scenes[0].layers[0].motionBlur' }]);
  });

  it('matte-source-visible points at the source layer', () => {
    const src = layer.text('VERÃO', { id: 'src', x: 540, y: 960, size: 200 });
    const issues = of(lint(src, frame({ matte: { layer: 'src' } })), 'matte-source-visible');
    expect(issues).toMatchObject([{ severity: 'info', path: 'scenes[0].layers[0].visible', layer: 'VERÃO' }]);
    const hidden = layer.text('VERÃO', { id: 'src', x: 540, y: 960, size: 200, visible: false });
    expect(of(lint(hidden, frame({ matte: { layer: 'src' } })), 'matte-source-visible')).toEqual([]);
  });

  it('a playing precomp counts as motion (no long-hold)', () => {
    const c = comp('Loop', { id: 'lp', width: 200, height: 200, duration: 1 }, [small({ x: 100, y: 100, keys: { rotation: [kf(0, 0), kf(1, 360)] } })]);
    const p = project({ name: 'p', aspect: '9:16', comps: [c], scenes: [scene('a', 3, [layer.comp(c, { x: 540, y: 960 })]), scene('b', 1, [small()])] });
    expect(lintProject(p).filter((i) => i.rule === 'long-hold')).toEqual([]);
  });
});

describe('QA batch 1 (validation and lint)', () => {
  const one = (l: Record<string, unknown>) => {
    const p = project({ name: 'q', aspect: '9:16', scenes: [scene('a', 2, [l as never])] });
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    return r.ok ? [] : r.issues;
  };

  it('keyframe values must match the property kind (P2-1)', () => {
    expect(one(small({ keys: { x: [kf(0, '#ff0000' as never), kf(1, 5)] } }))).toEqual([
      { path: 'scenes[0].layers[0].keyframes["x"][0].value', message: 'esperado número, veio "#ff0000"' },
    ]);
    expect(one(small({ keys: { color: [kf(0, 5 as never), kf(1, '#00ff00')] } }))[0].message).toMatch(/esperada cor hex/);
  });

  it('loop needs at least 2 keyframes (P3-3)', () => {
    expect(one(small({ keys: { x: [kf(0, 1)] }, expressions: { x: { type: 'loop', mode: 'cycle' } } }))[0].message).toMatch(/pelo menos 2 keyframes/);
  });

  it('vector item names: unique per group, no dots; bad vector paths list the item paths (P2-4, P3-2)', () => {
    const vec = (items: unknown[]) => ({ ...layer.vector([]), props: { items } });
    const c = (name: string) => ({ type: 'ellipse', name, x: 0, y: 0, width: 10, height: 10 });
    expect(one(vec([c('x'), c('x')]))[0]).toMatchObject({ path: 'scenes[0].layers[0].props.items[1].name', message: expect.stringMatching(/duplicado "x"/) });
    expect(one(vec([c('a.b')]))[0].message).toMatch(/inválido "a\.b"/);
    const nested = one(vec([{ type: 'group', name: 'g', x: 0, y: 0, anchorX: 0, anchorY: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, items: [c('d'), c('d')] }]));
    expect(nested[0].path).toBe('scenes[0].layers[0].props.items[0].items[1].name');
    const bad = one({ ...vec([c('dot')]), keyframes: { 'props.items.zz.width': [kf(0, 1), kf(1, 2)] } });
    expect(bad[0].message).toMatch(/props\.items\.dot\.width/);
  });

  it('lint: an animated glow is not text movement, an animated blur is (P2-2)', () => {
    const glow = layer.text('NEON', { x: 540, y: 960, size: 160, effects: [fx.glow({ name: 'brilho' })],
      keys: { 'effects.brilho.intensity': [kf(0, 0.6, ease.inOut), kf(0.5, 1.6, ease.inOut), kf(1, 0.6)] } });
    expect(lintProject(project({ name: 'n', aspect: '9:16', scenes: [scene('a', 1.2, [glow])] })).filter((i) => i.rule === 'reading-time')).toEqual([]);
    const blurred = layer.text('NEON', { x: 540, y: 960, size: 160, effects: [fx.blur(0, { name: 'foco' })],
      keys: { 'effects.foco.radius': [kf(0, 30, ease.inOut), kf(0.9, 0)] } });
    expect(lintProject(project({ name: 'n', aspect: '9:16', scenes: [scene('a', 1.2, [blurred])] })).filter((i) => i.rule === 'reading-time')).toHaveLength(1);
  });
});

describe('dry run: contrast against mattes and procedurals', () => {
  it('a text with a matte is read against its matte source, and procedurals are not a background', () => {
    const bar = small({ id: 'barra', width: 900, height: 200, color: '#F5F1E8' });
    const dark = layer.text('Olá', { x: 540, y: 960, color: '#211C17', matte: { layer: 'barra' } });
    const p = project({ name: 'c', aspect: '9:16', scenes: [scene('a', 3, [bar, dark])] });
    expect(lintProject(p).filter((i) => i.rule === 'contrast')).toEqual([]);
    const sparks = layer.procedural('particles.burst', { x: 540, y: 960, width: 1080, height: 1920 });
    const white = layer.text('Olá', { x: 540, y: 960, color: '#ffffff' });
    const q = project({ name: 'c', aspect: '9:16', scenes: [scene('a', 3, [sparks, white])] });
    expect(lintProject(q).filter((i) => i.rule === 'contrast')).toEqual([]);
  });
});

describe('fx: positional and object forms are the same (wave 3 friction)', () => {
  it('fx.blur(12, {…}) ≡ fx.blur({ radius: 12, … }); fx.tint(c, a) ≡ fx.tint({ color: c, amount: a })', () => {
    const k = { radius: [kf(0, 24, ease.expoOut), kf(0.8, 0)] };
    const a = small({ effects: [fx.blur(12, { name: 'foco', keys: k }), fx.tint('#FF5A36', 0.6, { name: 'cor' })] });
    const b = small({ effects: [fx.blur({ radius: 12, name: 'foco', keys: k }), fx.tint({ color: '#FF5A36', amount: 0.6, name: 'cor' })] });
    // keyframe ids are random (kf()): compare everything else
    const pick = (l: unknown) => JSON.parse(JSON.stringify({ effects: (l as { effects: unknown }).effects, keyframes: (l as { keyframes: unknown }).keyframes }, (k, v) => (k === 'id' ? undefined : v)));
    expect(pick(b)).toEqual(pick(a));
    expect((small({ effects: [fx.blur({})] }) as unknown as { effects: { radius: number }[] }).effects[0].radius).toBe(10);
    expect(() => fx.tint({} as never)).toThrow(/informe a cor/);
  });
});
