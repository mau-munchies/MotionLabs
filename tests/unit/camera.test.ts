import { describe, expect, it } from 'vitest';
import { layerPose, parentMatrix } from '../../src/render/geometry';
import { unitState } from '../../src/model/textAnimator';
import type { Layer, Scene, TextAnimator } from '../../src/model/schema';

const base = { visible: true, locked: false, start: 0, duration: 4, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };
const cam = (o: Partial<Layer> = {}) => ({ ...base, id: 'cam', name: 'cam', type: 'camera', x: 540, y: 960, props: { centerX: 540, centerY: 960 }, ...o }) as Layer;
const box = (id: string, x: number, y: number, o: Partial<Layer> = {}) =>
  ({ ...base, id, name: id, type: 'null', x, y, props: { size: 10 }, ...o }) as Layer;
const apply = (m: number[], x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const scene = (layers: Layer[]): Scene => ({ id: 's', name: 's', start: 0, duration: 4, layers });

describe('2D camera', () => {
  it('a camera at rest changes nothing', () => {
    const a = box('a', 100, 200);
    const s = scene([cam(), a]);
    expect(layerPose(a, 0, { scene: s }).matrix).toEqual(layerPose(a, 0, { scene: scene([a]) }).matrix);
  });
  it('zoom 2× keeps the camera point at the frame center and doubles distances', () => {
    const a = box('a', 640, 960);
    const s = scene([cam({ scale: 2 }), a]);
    const [x, y] = apply(layerPose(a, 0, { scene: s }).matrix, 0, 0);
    expect(x).toBeCloseTo(540 + 200);
    expect(y).toBeCloseTo(960);
  });
  it('panning moves the world the other way; parallax 0 stays fixed, 0.5 moves half', () => {
    const s = (l: Layer) => scene([cam({ x: 640 }), l]);
    const a = box('a', 540, 960);
    expect(apply(layerPose(a, 0, { scene: s(a) }).matrix, 0, 0)[0]).toBeCloseTo(440);
    const hud = box('hud', 540, 960, { parallax: 0 });
    expect(apply(layerPose(hud, 0, { scene: s(hud) }).matrix, 0, 0)[0]).toBeCloseTo(540);
    const far = box('far', 540, 960, { parallax: 0.5 });
    expect(apply(layerPose(far, 0, { scene: s(far) }).matrix, 0, 0)[0]).toBeCloseTo(490);
  });
  it('children get the camera once (through the top), and parentMatrix includes it for dragging', () => {
    const p = box('p', 540, 960);
    const c = box('c', 100, 0, { parent: 'p' });
    const s = scene([cam({ scale: 2 }), p, c]);
    const [x] = apply(layerPose(c, 0, { scene: s }).matrix, 0, 0);
    expect(x).toBeCloseTo(540 + 200);
    const pm = parentMatrix(c, 0, { scene: s });
    expect(apply(pm, 100, 0)[0]).toBeCloseTo(740);
  });
  it('only an active, visible camera counts', () => {
    const a = box('a', 640, 960);
    const late = cam({ scale: 2, start: 2, duration: 1 });
    expect(apply(layerPose(a, 0, { scene: scene([late, a]) }).matrix, 0, 0)[0]).toBeCloseTo(640);
    expect(apply(layerPose(a, 2.5, { scene: scene([late, a]) }).matrix, 0, 0)[0]).toBeCloseTo(740);
  });
});

describe('text scatter', () => {
  const anim: TextAnimator = {
    unit: 'letter', order: 'forward', seed: 7, clip: false, out: null,
    in: { delay: 0, duration: 1, stagger: 0, easing: { type: 'linear' }, x: 0, y: 0, scale: 1, rotation: 0, opacity: 0, scatter: { x: 2, rotation: 90 } },
  };
  it('each unit starts somewhere different (seeded) and all land at rest', () => {
    const a = unitState(anim, 0, 6, 0, 5, 0, 6);
    const b = unitState(anim, 0, 6, 0, 5, 1, 6);
    expect(a.dx).not.toBeCloseTo(b.dx);
    expect(Math.abs(a.dx)).toBeLessThanOrEqual(2);
    expect(unitState(anim, 0, 6, 0, 5, 0, 6)).toEqual(a);
    expect(unitState(anim, 0, 6, 2, 5, 3, 6)).toMatchObject({ dx: 0, rotation: 0 });
  });
});
