import { describe, expect, it } from 'vitest';
import { apply4, defaultFocal, is3D, pose4, project3 } from '../../src/render/space3d';
import { propKind } from '../../src/model/props';
import type { Layer, Scene } from '../../src/model/schema';
import { ease, kf, layer, project, scene } from '../../src/sdk';
import { validateProject } from '../../src/node/io';

const sc = (layers: unknown[]): Scene => ({ id: 's', name: 's', start: 0, duration: 2, layers: layers as Layer[] });

describe('3D planes (space3d)', () => {
  it('a layer is 3D when it or a parent has rotationX/rotationY/z (value, keyframes or expressions)', () => {
    const g = layer.null({ id: 'g', rotationY: 30 }) as unknown as Layer;
    const child = layer.rect({ width: 10, height: 10, parent: 'g' }) as unknown as Layer;
    const flat = layer.rect({ width: 10, height: 10 }) as unknown as Layer;
    const keyed = layer.rect({ width: 10, height: 10, keys: { z: [kf(0, 0), kf(1, 200)] } }) as unknown as Layer;
    const s = sc([g, child, flat, keyed]);
    expect(is3D(g, s)).toBe(true);
    expect(is3D(child, s)).toBe(true);
    expect(is3D(flat, s)).toBe(false);
    expect(is3D(keyed, s)).toBe(true);
  });

  it('pose4 = position · tilts · in-plane rotation/scale, through parents', () => {
    const l = layer.rect({ width: 10, height: 10, x: 100, y: 50, rotationY: 90 }) as unknown as Layer;
    // rotating 90° around Y sends local +x into depth (+x → −z or +z) and keeps y
    const [x, y, z] = apply4(pose4(l, 0, {}), 10, 0, 0);
    expect(x).toBeCloseTo(100, 6);
    expect(y).toBeCloseTo(50, 6);
    expect(Math.abs(z)).toBeCloseTo(10, 6);
    const g = layer.null({ id: 'g', x: 500, y: 500, z: 300 }) as unknown as Layer;
    const c = layer.rect({ width: 10, height: 10, parent: 'g', x: 20, y: 0 }) as unknown as Layer;
    const w = apply4(pose4(c, 0, { scene: sc([g, c]) }), 0, 0, 0);
    expect(w).toEqual([520, 500, 300]);
  });

  it('perspective: a point farther away moves toward the center; f = 50 mm equivalent by default', () => {
    const v = { cx: 960, cy: 540, f: defaultFocal(1920) };
    expect(v.f).toBeCloseTo(2666.67, 1);
    const near = project3(v, [1460, 540, 0]);
    const far = project3(v, [1460, 540, 2666.67]);
    expect(near[0]).toBeCloseTo(1460, 6);
    expect(far[0]).toBeCloseTo(960 + 250, 3); // twice the distance → half the offset
  });

  it('rotationX/rotationY/z are animatable before being set, and validate in a project', () => {
    const r = layer.rect({ width: 10, height: 10 }) as unknown as Layer;
    expect(propKind(r, 'rotationX')).toBe('number');
    expect(propKind(r, 'z')).toBe('number');
    const p = project({ name: '3d', width: 1920, height: 1080, perspective: 1800, autoMotionBlur: true, scenes: [scene('a', 1, [
      layer.rect({ width: 400, height: 300, rotationY: -20, keys: { z: [kf(0, 800), kf(1, 0)], rotationX: [kf(0, 30), kf(1, 0)] } }),
    ])] });
    expect(p.settings).toMatchObject({ perspective: 1800, autoMotionBlur: true });
    const v = validateProject(JSON.parse(JSON.stringify(p)));
    expect(v.ok ? [] : v.issues).toEqual([]);
  });
});

describe('html layer', () => {
  it('formatVar: at most 2 decimals by default, fixed decimals when asked, strings untouched', async () => {
    const { formatVar } = await import('../../src/render/htmlLayer');
    expect(formatVar(5.916734)).toBe('5.92');
    expect(formatVar(77.0)).toBe('77');
    expect(formatVar(76.6, 0)).toBe('77');
    expect(formatVar(3, 2)).toBe('3.00');
    expect(formatVar('#ff0000')).toBe('#ff0000');
    expect(formatVar(10.55, 2, 'pt-BR')).toBe('10,55');
    expect(formatVar(4820, 0, 'pt-BR')).toBe('4.820');
    expect(formatVar(4820.5, undefined, 'en-US')).toBe('4,820.5');
  });

  it('layer.html validates; its vars are animatable', () => {
    const l = layer.html('<b>{{n}}</b>', { width: 300, height: 100, vars: { n: 0, c: '#ffffff' }, keys: { 'props.vars.n': [kf(0, 0), kf(1, 10)] } }) as unknown as Layer;
    expect(propKind(l, 'props.vars.n')).toBe('number');
    expect(propKind(l, 'props.vars.c')).toBe('color');
    const p = project({ name: 'h', scenes: [scene('a', 1, [l as never])] });
    const v = validateProject(JSON.parse(JSON.stringify(p)));
    expect(v.ok ? [] : v.issues).toEqual([]);
  });
});

describe('editing optional 3D transforms', () => {
  it('sets a new static value and retains the last value when removing its final keyframe', async () => {
    const { setAnimatedValue, toggleKeyframe } = await import('../../src/model/project');
    const l = project({ name: 'edit', scenes: [scene('s', 2, [layer.rect({ width: 40, height: 40 })])] }).scenes[0].layers[0];
    for (const prop of ['rotationX', 'rotationY', 'z'] as const) {
      expect(l[prop]).toBeUndefined();
      setAnimatedValue(l, prop, 25, 0, 30);
      expect(l[prop]).toBe(25);
      toggleKeyframe(l, prop, 0, 30);
      setAnimatedValue(l, prop, 50, 0, 30);
      toggleKeyframe(l, prop, 0, 30);
      expect(l[prop]).toBe(50);
      expect(l.keyframes[prop]).toBeUndefined();
    }
  });
});

describe('3D interaction projection', () => {
  it('round-trips a tilted, parented plane through camera pan/zoom/roll', async () => {
    const { planeMap } = await import('../../src/render/space3d');
    const p = project({ name: 'map', width: 800, height: 600, scenes: [scene('s', 2, [
      layer.null({ id: 'g', x: 400, y: 300, rotationX: 25, rotationY: -35, z: 200 }),
      layer.rect({ parent: 'g', x: 40, y: -20, rotation: 15, rotationY: 20, z: 50, scale: 1.3, width: 180, height: 120 }),
    ])] });
    const sc = p.scenes[0], l = sc.layers[1];
    const map = planeMap(pose4(l, 0, { scene: sc }), { cx: 400, cy: 300, f: 800 }, [1.2, 0.2, -0.2, 1.2, -50, 30]);
    for (const [x, y] of [[0, 0], [90, 60], [-90, -60], [15, -25]]) {
      const q = map.project(x, y)!;
      const local = map.unproject(...q)!;
      expect(local[0]).toBeCloseTo(x, 8);
      expect(local[1]).toBeCloseTo(y, 8);
    }
  });
  it('rejects planes behind the eye and singular edge-on planes', async () => {
    const { planeMap } = await import('../../src/render/space3d');
    const p = project({ name: 'hidden', scenes: [scene('s', 1, [layer.rect({ width: 40, height: 40, z: -1000 })])] });
    const l = p.scenes[0].layers[0], v = { cx: 0, cy: 0, f: 800 };
    expect(planeMap(pose4(l, 0, {}), v).project(0, 0)).toBeNull();
    expect(planeMap(pose4(l, 0, {}), v).unproject(0, 0)).toBeNull();
    l.z = 0; l.rotationY = 90;
    expect(planeMap(pose4(l, 0, {}), v).unproject(0, 0)).toBeNull();
  });
  it('orders 3D planes by depth but preserves 2D separators and group children', async () => {
    const { depthOrder } = await import('../../src/render/space3d');
    const p = project({ name: 'order', scenes: [scene('s', 1, [
      layer.rect({ id: 'near', z: 10, width: 10, height: 10 }), layer.rect({ id: 'far', z: 100, width: 10, height: 10 }),
      layer.rect({ id: 'flat', width: 10, height: 10 }), layer.null({ id: 'g', z: 50 }),
      layer.rect({ id: 'a', parent: 'g', z: -20, width: 10, height: 10 }), layer.rect({ id: 'b', parent: 'g', z: 20, width: 10, height: 10 }),
    ])] });
    expect(depthOrder(p.scenes[0], 0).map(l => l.id)).toEqual(['far', 'near', 'flat', 'g', 'a', 'b']);
  });
});


describe('cursor planes', () => {
  it('matches the 2D cursor path and press transform when tilt/depth are zero, with parent timing', async () => {
    const { apply, layerPose } = await import('../../src/render/geometry');
    const p = project({ name: 'cursor pose', scenes: [scene('s', 3, [
      layer.null({ id: 'g', start: 0.1, x: 120, y: 50, rotation: 17, scale: 1.2 }),
      layer.cursor({ parent: 'g', start: 0.4, rotation: 25, scaleX: 1.1, points: [{ time: 0, x: 40, y: 10 }, { time: 1, x: 180, y: 90 }], clicks: [0.5] }),
    ])] });
    const sc = p.scenes[0], l = sc.layers[1];
    for (const t of [0, 0.3, 0.6, 1.2]) for (const xy of [[0,0],[15,30]] as [number,number][]) {
      const expected = apply(layerPose(l, t, { scene: sc }).matrix, ...xy);
      const actual = apply4(pose4(l, t, { scene: sc }), ...xy);
      expect(actual[0]).toBeCloseTo(expected[0], 8); expect(actual[1]).toBeCloseTo(expected[1], 8);
    }
  });
  it('uses animated x/y without cursor points, and leaves press to the raster exactly once', async () => {
    const { rasterPose4 } = await import('../../src/render/space3d');
    const p = project({ name: 'fallback', scenes: [scene('s', 2, [layer.cursor({ points: [], clicks: [0.5], z: 80, keys: { x: [kf(0,0),kf(1,200)] } })])] });
    const l = p.scenes[0].layers[0];
    const pressed = pose4(l, 0.6, {}), raster = rasterPose4(l, 0.6, {});
    expect(pressed[0] / raster[0]).toBeCloseTo(0.82, 8);
    expect(pressed[12]).toBe(raster[12]); expect(pressed[12]).toBeGreaterThan(0);
    expect(pressed[14]).toBe(80);
  });
});

describe('lint sees 3D layers as they are drawn', () => {
  it('a swapping card face is content (not "faint"), and a far 3D plane is measured by its projection', async () => {
    const { lintProject } = await import('../../src/node/lint');
    const flip = project({ name: 'flip', aspect: '9:16', scenes: [scene('s', 3, [
      layer.rect({ name: 'fundo', x: 540, y: 960, width: 1080, height: 1920, color: '#0b0d14' }),
      layer.null({ id: 'card', x: 540, y: 960, keys: { rotationY: [kf(0, 0), kf(1.4, 0, ease.inOut), kf(1.9, 180)] } }),
      layer.rect({ name: 'frente', parent: 'card', width: 700, height: 900, color: '#22262f', keys: { opacity: [kf(0, 1, ease.hold), kf(1.65, 0)] } }),
      layer.rect({ name: 'verso', parent: 'card', width: 700, height: 900, color: '#e04a2a', rotationY: 180, keys: { opacity: [kf(0, 0, ease.hold), kf(1.65, 1)] } }),
    ])] });
    expect(lintProject(flip).filter((i) => i.rule === 'empty-first-frame')).toEqual([]);
    // the same small rect far away in z covers less of the frame than flat: empty-frame sees the projected size
    const far = (z: number) => project({ name: 'far', aspect: '9:16', scenes: [scene('s', 2, [
      layer.rect({ x: 540, y: 960, width: 600, height: 800, color: '#ffffff', z }),
    ])] });
    expect(lintProject(far(0)).some((i) => i.rule === 'empty-frame')).toBe(false);
    expect(lintProject(far(6000)).some((i) => i.rule === 'empty-frame')).toBe(true);
  });
});

describe('depth order across 3D groups (QA v1.1 P2)', () => {
  it('two groups (null + children) are sorted against each other, far first, whatever the timeline order', async () => {
    const { depthOrder } = await import('../../src/render/space3d');
    const p = project({ name: 'groups', scenes: [scene('s', 1, [
      layer.null({ id: 'near', z: 0, rotationY: 10 }),
      layer.rect({ id: 'near-card', parent: 'near', width: 10, height: 10 }),
      layer.null({ id: 'far', z: 600, rotationY: 10 }),
      layer.rect({ id: 'far-card', parent: 'far', width: 10, height: 10 }),
    ])] });
    const drawn = depthOrder(p.scenes[0], 0).map((l) => l.id).filter((id) => id.endsWith('card'));
    expect(drawn).toEqual(['far-card', 'near-card']);
  });
});

describe('depth order with a 3D camera (QA v1.1 P1)', () => {
  it('a backdrop projected only by the 3D camera keeps its timeline place under the 3D planes', async () => {
    const { depthOrder } = await import('../../src/render/space3d');
    const p = project({ name: 'cam', scenes: [scene('s', 2, [
      layer.rect({ id: 'bg', x: 960, y: 540, width: 1920, height: 1080 }),
      layer.camera({ mode: '3d', fov: 40 } as never),
      layer.null({ id: 'g', rotationY: -20, rotationX: 8, z: 100 }),
      layer.rect({ id: 'card', parent: 'g', width: 400, height: 300 }),
    ])] });
    const ids = depthOrder(p.scenes[0], 1.2).map((l) => l.id);
    expect(ids.indexOf('bg')).toBeLessThan(ids.indexOf('card'));
  });
});
