// zoom-through-screen ("mergulho na tela"): geometry of the dive, the seamless cut and the refusals.
import { describe, expect, it } from 'vitest';
import { applyRecipe, getRecipe } from '../../src/catalog';
import { BUILTIN_COMPONENTS } from '../../src/components/library';
import { componentTime } from '../../src/components/runtime';
import { valueAt } from '../../src/model/interpolate';
import type { Layer, Project } from '../../src/model/schema';
import { lintProject } from '../../src/node/lint';
import { validateProject } from '../../src/node/io';
import { layer, project, scene } from '../../src/sdk';

const r = getRecipe('zoom-through-screen')!;
const build = (ref = 'phone-hand') => {
  const { project: p, layer: id } = r.preview!.build!();
  (p.scenes[0].layers.find((l) => l.id === id) as Extract<Layer, { type: 'component' }>).props.ref = ref;
  return { p, id };
};
const byName = (p: Project, si: number, part: string) => p.scenes[si].layers.find((l) => l.name.includes(part))!;

describe('zoom-through-screen', () => {
  for (const ref of ['phone-hand', 'phone-frame'])
    it(`${ref}: the screen fills the frame at the cut and the next scene continues the same frame of the comp`, () => {
      const { p, id } = build(ref);
      applyRecipe(p, r.id, { duration: 0.7 }, { layer: id });
      const v = validateProject(JSON.parse(JSON.stringify(p)));
      expect(v.ok ? [] : v.issues).toEqual([]);
      expect(lintProject(v.ok ? v.project : p, { rules: { 'film-silent': false, pacing: false, 'empty-frame': false, 'thin-after-cover': false, 'empty-first-frame': false } }).filter((i) => i.severity === 'warn')).toEqual([]);

      const A = p.scenes[0].layers.find((l) => l.id === id)! as Extract<Layer, { type: 'component' }>;
      const B = byName(p, 0, '· mergulho');
      const O = byName(p, 0, 'Mergulho · tela');
      const N = byName(p, 1, 'continua do mergulho') as Extract<Layer, { type: 'comp' }>;
      const t0 = 3.6 - 0.7;
      // the instance: hidden from the dive on, no exit; the copy dives from where it was to the frame center
      expect(A.props.params.exit).toBe(false);
      expect(valueAt(A, 'opacity', t0 + 0.01)).toBe(0);
      expect(valueAt(A, 'opacity', t0 - 0.05)).toBe(1);
      expect(B.motionBlur).toBe(true);
      expect((B as Extract<Layer, { type: 'component' }>).props.params).toMatchObject({ still: true, shadow: 0 });
      expect(B.start).toBeCloseTo(t0, 6);
      expect(valueAt(B, 'x', 0.7)).toBe(540);
      expect(valueAt(B, 'y', 0.7)).toBe(960);
      const fill = Math.max(1080 / 564, 1920 / 1204); // width-limited in 9:16
      expect(valueAt(B, 'scale', 0.7)).toBeCloseTo(fill, 6);
      // the screen layer rides the copy (no blur of its own) and shows what the instance showed
      expect(O.parent).toBe(B.id);
      expect(O.motionBlur ?? false).toBe(false);
      const mod = BUILTIN_COMPONENTS[ref];
      // the screen plays in the instance's own time (screenTime 'layer', default): at the dive start it shows t0
      expect(valueAt(O, 'props.time', 0)).toBeCloseTo(t0, 6);
      void componentTime; void mod;
      // next scene: same comp, frame-filling size, starting at the frame of the cut
      expect(N.props.compId).toBe('cp_tela');
      expect(N.props.width).toBeCloseTo(564 * fill, 6);
      expect(N.props.width).toBeGreaterThanOrEqual(1080 - 1e-6);
      expect(N.props.height).toBeGreaterThanOrEqual(1920 - 1e-6);
      expect(valueAt(N, 'props.time', 0)).toBeCloseTo(Number(valueAt(O, 'props.time', 0.7)), 6);
    });

  it('only the hand version lifts the thumb; the shadow fades before the dive', () => {
    const hand = build('phone-hand');
    applyRecipe(hand.p, r.id, {}, { layer: hand.id });
    const A = hand.p.scenes[0].layers.find((l) => l.id === hand.id)!;
    expect(valueAt(A, 'props.params.thumb', 2.9)).toBe(0);
    expect(valueAt(A, 'props.params.shadow', 2.9)).toBe(0);
    const frame = build('phone-frame');
    applyRecipe(frame.p, r.id, {}, { layer: frame.id });
    const F = frame.p.scenes[0].layers.find((l) => l.id === frame.id)!;
    expect(F.keyframes['props.params.thumb']).toBeUndefined();
    expect('thumb' in (byName(frame.p, 0, '· mergulho') as Extract<Layer, { type: 'component' }>).props.params).toBe(false);
  });

  it('refuses a layer that is not a phone, a missing next scene, an instance without a screen and a short scene', () => {
    const p = project({ name: 'x', aspect: '9:16', scenes: [scene('a', 3.6, [layer.text('oi', { id: 't' })]), scene('b', 2, [])] });
    expect(() => applyRecipe(p, r.id, {}, { layer: 't' })).toThrow(/component/);
    const one = build();
    one.p.scenes.pop();
    expect(() => applyRecipe(one.p, r.id, {}, { layer: one.id })).toThrow(/próxima cena/);
    const blank = build();
    (blank.p.scenes[0].layers[0] as Extract<Layer, { type: 'component' }>).props.params = {};
    expect(() => applyRecipe(blank.p, r.id, {}, { layer: blank.id })).toThrow(/precisa de uma tela/);
    const short = build();
    short.p.scenes[0].duration = 1.5;
    short.p.scenes[0].layers[0].duration = 1.5;
    expect(() => applyRecipe(short.p, r.id, {}, { layer: short.id })).toThrow(/curta demais/);
  });

  it('screenTime: the phone screen plays in the layer time — a 3.3 s screen in a 3.3 s instance ends at 3.3 s, no early loop', async () => {
    const { expandComponent } = await import('../../src/components/runtime');
    for (const ref of ['phone-frame', 'phone-hand']) {
      const mod = BUILTIN_COMPONENTS[ref];
      const comp = expandComponent(mod, ref, { screenComp: 'cp_tela' }, { duration: 3.3 });
      const screen = comp.layers.find((l) => l.name === 'tela')!;
      expect(valueAt(screen, 'props.time', mod.duration)).toBeCloseTo(3.3, 6);
      expect(valueAt(screen, 'props.time', 0.4)).toBeCloseTo(0.4, 6);
      // 'component' keeps the old stretched time (no remap)
      const old = expandComponent(mod, ref, { screenComp: 'cp_tela', screenTime: 'component' }, { duration: 3.3 });
      expect(old.layers.find((l) => l.name === 'tela')!.keyframes['props.time']).toBeUndefined();
    }
  });
});

describe('zoom-through-screen handoff (a0: the full screen stayed for the whole next scene, under its title and chart)', () => {
  it('the continuation lasts `handoff` s (0.35 by default) and fades out from early on; it never loops back to the comp start', () => {
    const { p, id } = build();
    p.scenes[1].duration = 3;
    applyRecipe(p, r.id, {}, { layer: id });
    const N = byName(p, 1, 'continua do mergulho') as Extract<Layer, { type: 'comp' }>;
    const O = byName(p, 0, 'Mergulho · tela') as Extract<Layer, { type: 'comp' }>;
    expect(N.start).toBe(0);
    expect(N.duration).toBeCloseTo(0.35, 6);
    expect(valueAt(N, 'opacity', 0.1)).toBe(1);
    expect(Number(valueAt(N, 'opacity', 0.25))).toBeLessThan(1);
    expect(valueAt(N, 'opacity', 0.35)).toBe(0);
    // under the next scene's own layers (right above its background)
    expect(p.scenes[1].layers.indexOf(N)).toBeLessThanOrEqual(1);
    // past its end the comp holds its last frame (a looping screen came back with its first values: "+0")
    expect(N.props.loop).toBe(false);
    expect(O.props.loop).toBe(false);
  });

  it('a handoff as long as the scene keeps the old behavior: the whole scene, no fade', () => {
    const { p, id } = build();
    p.scenes[1].duration = 2;
    applyRecipe(p, r.id, { handoff: 5 }, { layer: id });
    const N = byName(p, 1, 'continua do mergulho');
    expect(N.duration).toBeCloseTo(2, 6);
    expect(N.keyframes.opacity).toBeUndefined();
  });
});

describe('zoom-through-screen on the 3D phone (phone-3d-hero: layer.model shape "celular" with a live screen)', () => {
  const make = (turn = 50) => {
    const p = project({ name: 'm', aspect: '9:16', scenes: [scene('Celular', 4, []), scene('Tela', 2, [])] });
    applyRecipe(p, 'phone-3d-hero', { turn }, { scene: 0 });
    const phone = p.scenes[0].layers.find((l) => l.type === 'model')!;
    const r = applyRecipe(p, r3d.id, {}, { layer: phone.id });
    return { p, phone, r };
  };
  const r3d = getRecipe('zoom-through-screen')!;
  it('the phone turns to face the viewer and its screen covers the frame at the cut; the next scene continues the comp', async () => {
    const { PHONE_SCREEN, builtinMesh } = await import('../../src/render/model3d/builtin');
    const { apply4, mul4, project3, projectPose } = await import('../../src/render/space3d');
    const { evaluatedLayer } = await import('../../src/model/interpolate');
    for (const turn of [0, 50, 140]) {
      const { p, phone } = make(turn);
      const sc = p.scenes[0];
      const T = 4 - phone.start - 1 / 120;
      // its rotations end facing front
      for (const k of ['rotationY', 'rotationX'] as const) expect(Number(valueAt(phone, k, T + 1 / 120, { scene: sc })) % 360).toBeCloseTo(0, 6);
      const settings = { width: 1080, height: 1920, perspective: p.settings.perspective };
      const { matrix, view, post } = projectPose(phone, T, sc, settings);
      const ev = evaluatedLayer(phone, T, { scene: sc }) as Extract<Layer, { type: 'model' }>;
      // modelFit (render) without the measuring canvas: the phone's box is its width × height around the anchor
      const { min, max } = builtinMesh('celular');
      const w = ev.props.width, h = ev.props.height, k = Math.min(w / (max[0] - min[0]), h / (max[1] - min[1]));
      const fit = new Float64Array(16);
      fit[0] = k; fit[5] = -k; fit[10] = -k; fit[15] = 1;
      fit[12] = -ev.anchorX * w + w / 2 - k * (min[0] + max[0]) / 2; fit[13] = -ev.anchorY * h + h / 2 + k * (min[1] + max[1]) / 2; fit[14] = k * (min[2] + max[2]) / 2;
      const mv = mul4(matrix, fit);
      const S = PHONE_SCREEN;
      const q = [[-S.w / 2, S.h / 2], [S.w / 2, -S.h / 2]].map(([x, y]) => {
        const [px, py] = project3(view, apply4(mv, x, y, 0.05));
        return post ? [post[0] * px + post[2] * py + post[4], post[1] * px + post[3] * py + post[5]] : [px, py];
      });
      // nearly at the cut: the screen covers (almost all of) the frame
      expect(Math.min(q[0][0], q[1][0])).toBeLessThan(20);
      expect(Math.max(q[0][0], q[1][0])).toBeGreaterThan(1060);
      expect(Math.min(q[0][1], q[1][1])).toBeLessThan(40);
      expect(Math.max(q[0][1], q[1][1])).toBeGreaterThan(1880);
      // the next scene starts with the same comp, frame-filling
      const N = byName(p, 1, 'continua do mergulho') as Extract<Layer, { type: 'comp' }>;
      expect(N.props.compId).toBe(phone.type === 'model' ? phone.props.screen : '');
      expect(N.props.width).toBeGreaterThanOrEqual(1080 - 1);
      expect(N.props.height).toBeGreaterThanOrEqual(1920 - 1);
      expect(N.props.loop).toBe(false);
    }
  });
  it('the name under the phone fades during the dive; the project validates; a model that is not the phone is refused', () => {
    const { p } = make();
    const title = p.scenes[0].layers.find((l) => l.type === 'text')!;
    expect(Number(valueAt(title, 'opacity', 3.99 - title.start))).toBeLessThan(0.01);
    const v = validateProject(JSON.parse(JSON.stringify(p)));
    expect(v.ok ? [] : v.issues).toEqual([]);
    const q = project({ name: 'm', aspect: '9:16', scenes: [scene('A', 4, [layer.model({ shape: 'frasco' }, { width: 600, height: 600, x: 540, y: 960 })]), scene('B', 2, [])] });
    expect(() => applyRecipe(q, r3d.id, {}, { layer: q.scenes[0].layers[0].id })).toThrow(/celular embutido com tela viva/);
  });
});
