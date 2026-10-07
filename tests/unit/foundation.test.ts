import { describe, expect, it } from 'vitest';
import { evaluatedLayer, resolveLayer, valueAt } from '../../src/model/interpolate';
import { fbm1, hashString, noise1, noise2, rand, rng, wave } from '../../src/model/ml';
import { motionPathAt } from '../../src/model/motionPath';
import { animatablePaths, canonicalPath, getPath, propKind, setPath } from '../../src/model/props';
import { ExpressionSchema, type Easing, type Expression, type Keyframe, type Layer, type MotionPath, type Scene } from '../../src/model/schema';
import { apply, layerPose } from '../../src/render/geometry';
import { validateProject } from '../../src/node/io';
import { ease, expr, kf as sdkKf, layer, mergeKeys, path, project, scene } from '../../src/sdk';

const LIN: Easing = { type: 'linear' };
const kf = (time: number, value: number | string, easing: Easing = LIN): Keyframe => ({ id: `k${time}`, time, value, easing });

function shape(o: Partial<Layer> & { props?: Record<string, unknown> } = {}): Layer {
  const { props, ...rest } = o;
  return {
    id: 'ly1', name: 'S', type: 'shape', visible: true, locked: false, start: 0, duration: 10,
    anchorX: 0.5, anchorY: 0.5, x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
    ...rest,
    props: { shape: 'rect', width: 100, height: 50, color: '#ff0000', cornerRadius: 0, strokeColor: '#ffffff', strokeWidth: 0, ...props },
  } as Layer;
}

function nullLayer(o: Partial<Layer> = {}): Layer {
  return { ...shape(o), type: 'null', props: { size: 120 } } as Layer;
}

const sceneOf = (...layers: Layer[]): Scene => ({ id: 'sc', name: 'sc', start: 0, duration: 10, layers });
const angleOf = (m: number[]) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;

// ---------- ml ----------
describe('ml (deterministic toolkit)', () => {
  it('rand is a pure function of (seed, index) in [0, 1)', () => {
    expect(rand(5, 3)).toBe(rand(5, 3));
    expect(rand(5, 3)).not.toBe(rand(6, 3));
    for (let i = 0; i < 2000; i++) {
      const v = rand(42, i);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    const mean = Array.from({ length: 4000 }, (_, i) => rand(9, i)).reduce((s, v) => s + v, 0) / 4000;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
  });

  it('rng walks the same sequence as rand(seed, i)', () => {
    const r = rng(7);
    expect([r(), r(), r()]).toEqual([rand(7, 0), rand(7, 1), rand(7, 2)]);
  });

  it('noise1/fbm1 stay in [-1, 1], are smooth and zero on integers', () => {
    for (let x = -20; x < 20; x += 0.037) {
      expect(Math.abs(noise1(3, x))).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.abs(fbm1(3, x, 4))).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.abs(noise1(3, x + 1e-4) - noise1(3, x))).toBeLessThan(1e-2);
    }
    expect(noise1(3, 5)).toBeCloseTo(0, 12);
    expect(noise1(3, 2.5)).toBe(noise1(3, 2.5));
    expect(noise1(3, 2.5)).not.toBe(noise1(4, 2.5));
  });

  it('noise2 is deterministic and roughly in [-1, 1]', () => {
    for (let x = 0; x < 6; x += 0.31)
      for (let y = 0; y < 6; y += 0.29) {
        expect(Math.abs(noise2(1, x, y))).toBeLessThanOrEqual(1.05);
        expect(noise2(1, x, y)).toBe(noise2(1, x, y));
      }
  });

  it('wave shapes in cycles', () => {
    expect(wave('sine', 0.25)).toBeCloseTo(1, 12);
    expect(wave('sine', 1.75)).toBeCloseTo(-1, 12);
    expect(wave('triangle', 0)).toBe(-1);
    expect(wave('triangle', 0.5)).toBe(1);
    expect(wave('square', 0.25)).toBe(1);
    expect(wave('square', 0.75)).toBe(-1);
    expect(wave('saw', 0)).toBe(-1);
    expect(wave('saw', 0.5)).toBe(0);
  });

  it('hashString is stable and spreads', () => {
    expect(hashString('ly1|x')).toBe(hashString('ly1|x'));
    expect(hashString('ly1|x')).not.toBe(hashString('ly1|y'));
  });
});

// ---------- props ----------
describe('property paths', () => {
  it('get/set transform and props paths; color is an alias of props.color', () => {
    const l = shape();
    expect(canonicalPath('color')).toBe('props.color');
    expect(getPath(l, 'props.width')).toBe(100);
    expect(getPath(l, 'color')).toBe('#ff0000');
    expect(setPath(l, 'color', '#00ff00')).toBe(true);
    expect((l.props as { color: string }).color).toBe('#00ff00');
    expect(setPath(l, 'props.cornerRadius', 12)).toBe(true);
    expect(setPath(l, 'props.nope', 1)).toBe(false);
    expect(getPath(l, 'props.nope')).toBeUndefined();
  });

  it('propKind: numbers and colors are animatable; structure, ids and text are not', () => {
    const l = shape();
    expect(propKind(l, 'x')).toBe('number');
    expect(propKind(l, 'props.width')).toBe('number');
    expect(propKind(l, 'color')).toBe('color');
    expect(propKind(l, 'props.strokeColor')).toBe('color');
    expect(propKind(l, 'props.shape')).toBeNull();
    expect(propKind(l, 'start')).toBeNull();
    expect(propKind(l, 'duration')).toBeNull();
    expect(propKind(l, 'props.widht')).toBeNull();
    const cursor = { ...shape(), type: 'cursor', props: { points: [{ id: 'p1', time: 0, x: 5, y: 6 }] } } as unknown as Layer;
    expect(propKind(cursor, 'props.points.p1.x')).toBe('number');
    expect(propKind(cursor, 'props.points.0.y')).toBe('number');
    expect(propKind(cursor, 'props.points.p1.time')).toBeNull();
  });

  it('animatablePaths lists transforms plus numeric/color props', () => {
    const paths = animatablePaths(shape());
    expect(paths).toEqual(expect.arrayContaining(['x', 'opacity', 'color', 'props.width', 'props.strokeColor']));
    expect(paths).not.toContain('props.shape');
  });
});

// ---------- valueAt with expressions ----------
describe('valueAt: expressions and hold', () => {
  const ramp = { x: [kf(0, 0), kf(1, 100)] };

  it('wiggle is deterministic, bounded by amp, varies over time and by seed', () => {
    const l = shape({ x: 500, expressions: { x: expr.wiggle(3, 20) } });
    const other = shape({ x: 500, expressions: { x: expr.wiggle(3, 20, 2) } });
    const samples = Array.from({ length: 200 }, (_, i) => valueAt(l, 'x', i / 37) as number);
    expect(samples.every((v) => Math.abs(v - 500) <= 20 + 1e-9)).toBe(true);
    expect(new Set(samples.map((v) => v.toFixed(3))).size).toBeGreaterThan(50);
    expect(valueAt(l, 'x', 1.234)).toBe(valueAt(l, 'x', 1.234));
    expect(valueAt(l, 'x', 1.234)).not.toBe(valueAt(other, 'x', 1.234));
  });

  it('oscillate adds a periodic wave on top of keyframes', () => {
    const l = shape({ keyframes: ramp, expressions: { x: expr.oscillate(1, 10) } });
    expect(valueAt(l, 'x', 0.25)).toBeCloseTo(25 + 10, 9);
    expect(valueAt(l, 'x', 0.75)).toBeCloseTo(75 - 10, 9);
    const sq = shape({ expressions: { y: expr.oscillate(2, 5, 0, 'square') } });
    expect(valueAt(sq, 'y', 0.1)).toBe(5);
    expect(valueAt(sq, 'y', 0.3)).toBe(-5);
  });

  it('loop: cycle restarts, pingpong reverses, offset accumulates', () => {
    const at = (mode: 'cycle' | 'pingpong' | 'offset', t: number) =>
      valueAt(shape({ keyframes: ramp, expressions: { x: expr.loop(mode) } }), 'x', t) as number;
    expect(at('cycle', 1.25)).toBeCloseTo(25, 9);
    expect(at('cycle', 2.5)).toBeCloseTo(50, 9);
    expect(at('pingpong', 1.25)).toBeCloseTo(75, 9);
    expect(at('pingpong', 2.25)).toBeCloseTo(25, 9);
    expect(at('offset', 1.25)).toBeCloseTo(125, 9);
    expect(at('offset', 2.5)).toBeCloseTo(250, 9);
    expect(at('cycle', 0.5)).toBeCloseTo(50, 9); // inside the keyframes nothing changes
  });

  it('link reads another layer of the scene at scene time − delay, × mult + add', () => {
    const leader = shape({ id: 'lead', keyframes: ramp });
    const follower = shape({ id: 'fol', start: 0.5, x: 999, expressions: { x: expr.link('lead', 'x', { mult: 2, add: 5, delay: 0.2 }) } });
    const sc = sceneOf(leader, follower);
    // follower local 0.3 → scene 0.8 → minus delay 0.6 → leader x 60
    expect(valueAt(follower, 'x', 0.3, { scene: sc })).toBeCloseTo(60 * 2 + 5, 9);
    // without a scene the link cannot resolve: static value
    expect(valueAt(follower, 'x', 0.3)).toBe(999);
    // colors link too
    const tint = shape({ id: 'tint', expressions: { color: expr.link('lead', 'color') } });
    expect(valueAt(tint, 'color', 0, { scene: sceneOf(leader, tint) })).toBe('#ff0000');
  });

  it('link replaces the base and wiggle still adds on top', () => {
    const leader = shape({ id: 'lead', x: 300 });
    const f = shape({ id: 'f', expressions: { x: [expr.link('lead', 'x'), expr.oscillate(1, 10)] } });
    expect(valueAt(f, 'x', 0.25, { scene: sceneOf(leader, f) })).toBeCloseTo(310, 9);
  });

  it('link cycles do not hang (depth guard)', () => {
    const a = shape({ id: 'a', x: 1, expressions: { x: expr.link('b', 'x') } });
    const b = shape({ id: 'b', x: 2, expressions: { x: expr.link('a', 'x') } });
    expect(typeof valueAt(a, 'x', 0, { scene: sceneOf(a, b) })).toBe('number');
  });

  it('posterize steps time (also for the expressions after it)', () => {
    const l = shape({ keyframes: ramp, expressions: { x: expr.posterize(4) } });
    expect(valueAt(l, 'x', 0.3)).toBeCloseTo(25, 9);
    expect(valueAt(l, 'x', 0.49)).toBeCloseTo(25, 9);
    expect(valueAt(l, 'x', 0.5)).toBeCloseTo(50, 9);
    const w = shape({ expressions: { x: [expr.posterize(2), expr.wiggle(3, 20)] } });
    expect(valueAt(w, 'x', 0.51)).toBe(valueAt(w, 'x', 0.99));
  });

  it('hold keeps the value until the next keyframe, numbers and colors', () => {
    const l = shape({ keyframes: { x: [kf(0, 0, ease.hold), kf(1, 100)], color: [kf(0, '#000000', ease.hold), kf(1, '#ffffff')] } });
    expect(valueAt(l, 'x', 0.99)).toBe(0);
    expect(valueAt(l, 'x', 1)).toBe(100);
    expect(valueAt(l, 'color', 0.5)).toBe('#000000');
    expect(valueAt(l, 'color', 1)).toBe('#ffffff');
  });

  it('props paths animate and evaluatedLayer applies them without touching the source', () => {
    const l = shape({ keyframes: { 'props.width': [kf(0, 100), kf(1, 300)] }, expressions: { 'props.cornerRadius': expr.oscillate(1, 8) } });
    expect(valueAt(l, 'props.width', 0.5)).toBeCloseTo(200, 9);
    const e = evaluatedLayer(l, 0.25) as Layer & { props: { width: number; cornerRadius: number } };
    expect(e.props.width).toBeCloseTo(150, 9);
    expect(e.props.cornerRadius).toBeCloseTo(8, 9);
    expect((l.props as { width: number }).width).toBe(100);
    const still = shape();
    expect(evaluatedLayer(still, 0.5)).toBe(still);
  });
});

// ---------- motion path ----------
describe('motionPathAt', () => {
  const mp = (points: Partial<MotionPath['points'][number]>[], autoOrient = false): MotionPath => ({
    autoOrient,
    points: points.map((p, i) => ({ id: `p${i}`, time: 0, x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, easing: LIN, ...p })),
  });

  it('passes through every point at its time and clamps outside', () => {
    const m = mp([{ time: 0, x: 0, y: 0, outX: 50, outY: 80 }, { time: 1, x: 200, y: 100, inX: -40, outX: 40 }, { time: 2, x: 300, y: 0 }]);
    for (const [t, x, y] of [[0, 0, 0], [1, 200, 100], [2, 300, 0], [-1, 0, 0], [5, 300, 0]]) {
      const p = motionPathAt(m, t);
      expect(p.x).toBeCloseTo(x, 6);
      expect(p.y).toBeCloseTo(y, 6);
    }
  });

  it('zero tangents give a straight line at constant speed', () => {
    const m = mp([{ time: 0, x: 0, y: 0 }, { time: 2, x: 100, y: 200 }]);
    const p = motionPathAt(m, 0.5);
    expect(p.x).toBeCloseTo(25, 1);
    expect(p.y).toBeCloseTo(50, 1);
  });

  it('tangents curve the path; angle follows the direction of travel', () => {
    const m = mp([{ time: 0, x: 0, y: 0, outY: -100 }, { time: 1, x: 100, y: 0, inY: -100 }]);
    const mid = motionPathAt(m, 0.5);
    expect(mid.x).toBeCloseTo(50, 1);
    expect(mid.y).toBeCloseTo(-75, 1);
    expect(mid.angle).toBeCloseTo(0, 1);
    expect(motionPathAt(m, 0).angle).toBeCloseTo(-90, 6); // leaves straight up
    expect(motionPathAt(m, 1).angle).toBeCloseTo(90, 6); // arrives going down
    expect(motionPathAt(mp([{ time: 0 }, { time: 1, x: 0, y: 50 }]), 0.5).angle).toBeCloseTo(90, 6);
  });

  it('resolveLayer: motionPath replaces x/y and autoOrient adds the angle to rotation', () => {
    const path0 = mp([{ time: 0, x: 0, y: 0 }, { time: 1, x: 0, y: 100 }]);
    const l = shape({ rotation: 10, keyframes: { x: [kf(0, 999), kf(1, 999)] }, motionPath: path0 });
    expect(resolveLayer(l, 0.5)).toMatchObject({ x: 0, rotation: 10 });
    expect(resolveLayer(l, 0.5).y).toBeCloseTo(50, 1);
    const oriented = shape({ rotation: 10, motionPath: { ...path0, autoOrient: true } });
    expect(resolveLayer(oriented, 0.5).rotation).toBeCloseTo(100, 6);
  });
});

// ---------- parenting ----------
describe('layerPose with parent', () => {
  it('child inherits translate, rotation and scale (child x/y live in parent space)', () => {
    const p = nullLayer({ id: 'p', x: 100, y: 200, rotation: 90, scale: 2 });
    const c = shape({ id: 'c', parent: 'p', x: 10, y: 0, rotation: 30, scale: 1.5 });
    const { matrix, r } = layerPose(c, 0, { scene: sceneOf(p, c) });
    const [wx, wy] = apply(matrix, 0, 0);
    expect(wx).toBeCloseTo(100, 9);
    expect(wy).toBeCloseTo(220, 9);
    expect(angleOf(matrix)).toBeCloseTo(120, 9);
    expect(Math.hypot(matrix[0], matrix[1])).toBeCloseTo(3, 9);
    expect(r.x).toBe(10); // the resolved transform stays local
  });

  it('opacity is not inherited', () => {
    const p = nullLayer({ id: 'p', opacity: 0.2 });
    const c = shape({ id: 'c', parent: 'p' });
    expect(layerPose(c, 0, { scene: sceneOf(p, c) }).r.opacity).toBe(1);
  });

  it('parent is evaluated at its own local time', () => {
    const p = nullLayer({ id: 'p', start: 1, keyframes: { x: [kf(0, 0), kf(1, 100)] } });
    const c = shape({ id: 'c', parent: 'p', start: 0 });
    // child local 1.5 = scene 1.5 = parent local 0.5
    expect(apply(layerPose(c, 1.5, { scene: sceneOf(p, c) }).matrix, 0, 0)[0]).toBeCloseTo(50, 9);
  });

  it('chains grandparents; ignored without a scene; cycles do not hang', () => {
    const g = nullLayer({ id: 'g', x: 1000 });
    const p = nullLayer({ id: 'p', parent: 'g', x: 100 });
    const c = shape({ id: 'c', parent: 'p', x: 10 });
    expect(apply(layerPose(c, 0, { scene: sceneOf(g, p, c) }).matrix, 0, 0)[0]).toBeCloseTo(1110, 9);
    expect(apply(layerPose(c, 0).matrix, 0, 0)[0]).toBe(10);
    const a = shape({ id: 'a', parent: 'b' });
    const b = shape({ id: 'b', parent: 'a' });
    expect(() => layerPose(a, 0, { scene: sceneOf(a, b) })).not.toThrow();
  });
});

// ---------- SDK ----------
describe('sdk: expressions, paths, null, parenting', () => {
  it('expr helpers fill defaults and match the schema', () => {
    const all: Expression[] = [
      expr.wiggle(2, 10), expr.oscillate(1, 5), expr.loop(), expr.link({ id: 'a' }, 'x'), expr.posterize(8),
    ];
    for (const e of all) expect(ExpressionSchema.parse(e)).toEqual(e);
    expect(expr.wiggle(2, 10)).toEqual({ type: 'wiggle', freq: 2, amp: 10, seed: 1, octaves: 1 });
    expect(expr.link('a', 'x', { delay: 0.1 })).toEqual({ type: 'link', layer: 'a', prop: 'x', mult: 1, add: 0, delay: 0.1 });
    expect(ease.hold).toEqual({ type: 'hold' });
  });

  it('path sorts by time, generates unique ids and keeps given tangents', () => {
    const m = path([{ time: 1, x: 10, y: 0, inX: -5 }, { time: 0, x: 0, y: 0 }], { autoOrient: true });
    expect(m.autoOrient).toBe(true);
    expect(m.points.map((p) => p.time)).toEqual([0, 1]);
    expect(m.points[1]).toMatchObject({ inX: -5, inY: 0, outX: 0, easing: ease.inOut });
    expect(new Set(m.points.map((p) => p.id)).size).toBe(2);
  });

  it('path.smooth computes Catmull-Rom handles and the curve passes through the points', () => {
    const m = path.smooth([{ time: 0, x: 0, y: 0 }, { time: 1, x: 60, y: 30 }, { time: 2, x: 120, y: 0 }]);
    expect(m.points[1]).toMatchObject({ inX: -20, inY: 0, outX: 20, outY: 0 });
    expect(m.points[0]).toMatchObject({ outX: 10, outY: 5, inX: -10, inY: -5 });
    expect(motionPathAt(m, 1)).toMatchObject({ x: 60, y: 30 });
    const q = motionPathAt(m, 0.5);
    expect(Math.abs(q.y - q.x / 2)).toBeGreaterThan(1); // off the straight chord y = x/2: the handles bend it
  });

  it('builds a project with null, explicit ids, parent refs, blend, expressions and a motion path', () => {
    const ctrl = layer.null({ id: 'ctrl', x: 540, y: 960, keys: { rotation: [sdkKf(0, -10, ease.expoOut), sdkKf(1, 0)] } });
    const lead = layer.ellipse({ id: 'lead', width: 80, height: 80, motionPath: path.smooth([{ time: 0, x: 0, y: 0 }, { time: 1, x: 300, y: 200 }], { autoOrient: true }) });
    const child = layer.rect({
      parent: ctrl, x: -100, width: 200, height: 100, blend: 'multiply',
      keys: mergeKeys({ 'props.width': [sdkKf(0, 0), sdkKf(0.5, 200)] }, { color: [sdkKf(0, '#000000', ease.hold), sdkKf(1, '#ffffff')] }),
      expressions: { rotation: [expr.link(ctrl, 'rotation', { mult: 2, delay: 0.1 }), expr.oscillate(0.5, 3)], y: expr.wiggle(2, 4) },
    });
    const p = project({ name: 'f', aspect: '9:16', scenes: [scene('a', 2, [ctrl, lead, child])] });
    const [c0, , c2] = p.scenes[0].layers;
    expect(c0).toMatchObject({ id: 'ctrl', type: 'null', props: { size: 120 } });
    expect(c2).toMatchObject({ parent: 'ctrl', blendMode: 'multiply' });
    expect(c2.keyframes['props.width']).toHaveLength(2);
    expect(p.scenes[0].layers[1].motionPath?.autoOrient).toBe(true);
    const v = validateProject(JSON.parse(JSON.stringify(p)));
    expect(v.ok ? [] : v.issues).toEqual([]);
    // optional fields are omitted when not given
    expect(layer.rect({ width: 1, height: 1 })).not.toHaveProperty('parent');
    expect(layer.rect({ width: 1, height: 1 })).not.toHaveProperty('expressions');
  });
});

// ---------- validation ----------
describe('validateProject: references and paths', () => {
  const base = () =>
    project({
      name: 'v',
      scenes: [
        scene('a', 2, [
          layer.null({ id: 'n' }),
          layer.rect({ id: 'r', width: 10, height: 10 }),
          layer.text('Oi', { id: 't' }),
        ]),
        scene('b', 2, [layer.ellipse({ id: 'e', width: 10, height: 10 })]),
      ],
    });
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

  it('keyframes on missing or non-animatable paths, with the exact path and the valid options', () => {
    const issues = issuesOf((p) => {
      L(p, 0, 1).keyframes['props.widht'] = [kf(0, 1)];
      L(p, 0, 1).keyframes['props.shape'] = [kf(0, 1)];
      L(p, 0, 2).keyframes['props.content'] = [kf(0, 'x')];
      L(p, 0, 0).keyframes.color = [kf(0, '#ffffff')];
      L(p, 0, 1).keyframes['props.height'] = []; // empty lists are dropped, not errors
    });
    expect(issues.map((i) => i.path)).toEqual([
      'scenes[0].layers[0].keyframes["color"]',
      'scenes[0].layers[1].keyframes["props.widht"]',
      'scenes[0].layers[1].keyframes["props.shape"]',
      'scenes[0].layers[2].keyframes["props.content"]',
    ]);
    expect(issues[1].message).toMatch(/inexistente.*props\.width/);
    expect(issues[2].message).toMatch(/não animável/);
  });

  it('expressions: bad path, wiggle on a color, link to missing / other-scene layer, bad prop, kind mismatch', () => {
    const issues = issuesOf((p) => {
      L(p, 0, 1).expressions = {
        'props.nope': expr.wiggle(1, 1),
        color: expr.oscillate(1, 1),
        x: [expr.link('zz', 'x'), expr.link('e', 'x')],
        y: expr.link('t', 'props.fontsize'),
        rotation: expr.link('t', 'color'),
      };
    });
    const at = (s: string) => issues.find((i) => i.path === `scenes[0].layers[1].expressions${s}`)?.message;
    expect(at('["props.nope"]')).toMatch(/inexistente/);
    expect(at('["color"]')).toMatch(/oscillate só funciona em propriedades numéricas/);
    expect(at('["x"][0].layer')).toMatch(/camada inexistente: zz/);
    expect(at('["x"][1].layer')).toMatch(/outra cena \(scenes\[1\]\)/);
    expect(at('["y"].prop')).toMatch(/props\.fontSize/);
    expect(at('["rotation"].prop')).toMatch(/tipos diferentes/);
    expect(issues).toHaveLength(6);
  });

  it('link cycles (including self-links) are reported once', () => {
    const issues = issuesOf((p) => {
      L(p, 0, 1).expressions = { x: expr.link('t', 'x') };
      L(p, 0, 2).expressions = { x: expr.link('r', 'x'), y: expr.link('t', 'y') };
    });
    const cycles = issues.filter((i) => /ciclo de link/.test(i.message));
    expect(cycles).toHaveLength(2);
    expect(cycles.map((c) => c.message).join('\n')).toMatch(/r\.x → t\.x → r\.x|t\.x → r\.x → t\.x/);
    expect(cycles.map((c) => c.message).join('\n')).toMatch(/t\.y → t\.y/);
  });

  it('parent: missing, other scene, self and cycles', () => {
    expect(issuesOf((p) => { L(p, 0, 1).parent = 'zz'; })).toEqual([{ path: 'scenes[0].layers[1].parent', message: 'camada inexistente: zz' }]);
    expect(issuesOf((p) => { L(p, 0, 1).parent = 'e'; })[0].message).toMatch(/outra cena/);
    expect(issuesOf((p) => { L(p, 0, 1).parent = 'r'; })[0].message).toMatch(/si mesma/);
    const cyc = issuesOf((p) => {
      L(p, 0, 0).parent = 'r';
      L(p, 0, 1).parent = 't';
      L(p, 0, 2).parent = 'n';
    });
    expect(cyc).toHaveLength(3);
    expect(cyc[0]).toEqual({ path: 'scenes[0].layers[0].parent', message: 'ciclo de parenting: n → r → t → n' });
    expect(issuesOf((p) => { L(p, 0, 1).parent = 'n'; L(p, 0, 2).parent = 'r'; })).toEqual([]);
  });

  it('motionPath: x/y keyframes and link/loop on x/y are refused, additive expressions are fine; duplicate point ids', () => {
    const issues = issuesOf((p) => {
      const l = L(p, 0, 1);
      l.motionPath = path([{ time: 0, x: 0, y: 0 }, { time: 1, x: 10, y: 0 }]);
      l.motionPath.points[1].id = l.motionPath.points[0].id;
      l.keyframes.x = [kf(0, 1), kf(1, 2)];
      l.expressions = { y: [expr.wiggle(1, 2), expr.loop()], x: expr.link('n', 'x') };
    });
    expect(issues).toEqual([
      { path: 'scenes[0].layers[1].motionPath', message: expect.stringMatching(/keyframes de x seriam ignorados/) },
      { path: 'scenes[0].layers[1].expressions["x"]', message: expect.stringMatching(/link em x não combina com motionPath/) },
      { path: 'scenes[0].layers[1].expressions["y"][1]', message: expect.stringMatching(/loop em y não combina/) },
      { path: 'scenes[0].layers[1].motionPath.points[1].id', message: expect.stringMatching(/id de ponto duplicado/) },
    ]);
    const ok = issuesOf((p) => {
      const l = L(p, 0, 1);
      l.motionPath = path([{ time: 0, x: 0, y: 0 }, { time: 1, x: 10, y: 0 }]);
      l.expressions = { x: [expr.posterize(12), expr.wiggle(1, 2)], y: expr.oscillate(1, 3) };
    });
    expect(ok).toEqual([]);
  });
});
