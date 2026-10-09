import { projectToLottie } from '../../src/export/lottie';
import { describe, expect, it } from 'vitest';
import { kf, layer, project, scene } from '../../src/sdk';
import { ProjectSchema } from '../../src/model/schema';
import { propKind } from '../../src/model/props';
import { apply, layerPose, parentMatrix } from '../../src/render/geometry';
import { apply4, depthOrder, pose4 } from '../../src/render/space3d';
import { positionPlane } from '../../src/editor/planeInteraction';

const fixture = () => project({ name: 'lag', width: 800, height: 600, scenes: [scene('s', 4, [
  layer.null({ id: 'root', start: 0.5, keys: { x: [kf(0, 0), kf(2, 200)] } }),
  layer.null({ id: 'mid', parent: 'root', lag: 0.2, start: 0.3, keys: { y: [kf(0, 0), kf(2, 100)] } }),
  layer.rect({ id: 'child', parent: 'mid', lag: 0.3, start: 1, width: 20, height: 20, keys: { x: [kf(0, 10), kf(2, 50)] } }),
])] });
describe('parent follow-through', () => {
  it('adds delays along ancestors, keeping local animation at the current time', () => {
    const p = fixture(), sc = p.scenes[0], l = sc.layers[2];
    // Scene 2: own x=30, mid sampled at scene 1.7 (y=70), root at scene 1.5 (x=100).
    expect(apply(layerPose(l, 1, { scene: sc }).matrix, 0, 0)).toEqual([130, 70]);
    expect(apply4(pose4(l, 1, { scene: sc }), 0, 0)).toEqual([130, 70, 0]);
    expect(apply(parentMatrix(l, 1, { scene: sc }), 30, 0)).toEqual([130, 70]);
    l.lag = 0; sc.layers[1].lag = 0;
    const zero = layerPose(l, 1, { scene: sc }).matrix; delete l.lag; delete sc.layers[1].lag;
    expect(layerPose(l, 1, { scene: sc }).matrix).toEqual(zero);
  });
  it('holds keyed parents before their first key without shifting child activity or own opacity', () => {
    const p = fixture(), sc = p.scenes[0], l = sc.layers[2]; l.lag = 9; l.opacity = 0.8; sc.layers[0].opacity = 0;
    const pose = layerPose(l, 0, { scene: sc });
    expect(apply(pose.matrix, 0, 0)).toEqual([10, 0]); expect(pose.r.opacity).toBe(0.8);
    const a = Array.from(pose4(l, 1, { scene: sc })); pose4(l, 0, { scene: sc });
    expect(Array.from(pose4(l, 1, { scene: sc }))).toEqual(a);
  });
  it('keeps the camera at the current scene time and applies lagged rotation/scale', () => {
    const p = project({ name: 'camera-lag', width: 800, height: 600, scenes: [scene('s', 2, [
      layer.null({ id: 'g', keys: { rotation: [kf(0, 0), kf(1, 90)], scale: [kf(0, 1), kf(1, 2)] } }),
      layer.rect({ parent: 'g', lag: 0.5, x: 10, width: 10, height: 10 }),
      layer.camera({ keys: { x: [kf(0, 400), kf(1, 500)] } }),
    ])] });
    const sc = p.scenes[0], xy = apply(layerPose(sc.layers[1], 1, { scene: sc }).matrix, 0, 0);
    expect(xy[0]).toBeCloseTo(15 / Math.sqrt(2) - 100); expect(xy[1]).toBeCloseTo(15 / Math.sqrt(2));
  });
  it('lag never changes the stacking inside a 3D group (QA v1.1 R-1), and edits use the tilted parent plane', () => {
    const p = project({ name: 'depth', width: 800, height: 600, perspective: 900, scenes: [scene('s', 2, [
      layer.null({ id: 'g', x: 400, y: 300, rotationY: 30, keys: { z: [kf(0, 0), kf(1, 400)] } }),
      layer.rect({ id: 'slow', parent: 'g', lag: 0.5, x: 40, z: 20, width: 10, height: 10 }),
      layer.rect({ id: 'fast', parent: 'g', x: 40, z: 20, width: 10, height: 10 }),
    ])] });
    const sc = p.scenes[0], l = sc.layers[1];
    // same own z: the timeline order, whatever the lag
    expect(depthOrder(sc, 1, p.settings).map(l => l.id)).toEqual(['g', 'slow', 'fast']);
    // a delayed card stays in front of its panel while the group flies in (it used to hide behind it)
    const fly = project({ name: 'fly', width: 800, height: 600, perspective: 900, scenes: [scene('s', 2, [
      layer.null({ id: 'g', x: 400, y: 300, keys: { z: [kf(0, 1400), kf(0.9, 0)] } }),
      layer.rect({ id: 'panel', parent: 'g', width: 300, height: 200 }),
      layer.rect({ id: 'card', parent: 'g', lag: 0.15, z: -80, width: 100, height: 60 }),
    ])] });
    for (const t of [0.1, 0.5, 0.9, 1.5]) expect(depthOrder(fly.scenes[0], t, fly.settings).map(l => l.id)).toEqual(['g', 'panel', 'card']);
    const map = positionPlane(l, 1, sc, p.settings), xy = map.project(40, 0)!;
    expect(map.unproject(...xy)![0]).toBeCloseTo(40, 8);
    const world = apply4(pose4(l, 1, { scene: sc }), 0, 0);
    expect(xy[0]).toBeCloseTo(400 + 900 * (world[0] - 400) / (900 + world[2]), 8);
  });
  it('has no effect without a parent and warns when exporting delayed parenting to Lottie', () => {
    const p = fixture(), sc = p.scenes[0], l = sc.layers[2];
    expect(projectToLottie(p, { background: false }).warnings.some(w => w.includes('lag do pai'))).toBe(true);
    l.parent = null; expect(apply(layerPose(l, 1, { scene: sc }).matrix, 0, 0)).toEqual([30, 0]);
  });
  it('validates static seconds and round-trips through project JSON', () => {
    const p = fixture(); expect(ProjectSchema.parse(JSON.parse(JSON.stringify(p))).scenes[0].layers[2].lag).toBe(0.3);
    expect(propKind(p.scenes[0].layers[2], 'lag')).toBeNull();
    p.scenes[0].layers[2].lag = -1; expect(ProjectSchema.safeParse(p).success).toBe(false);
    p.scenes[0].layers[2].lag = Infinity; expect(ProjectSchema.safeParse(p).success).toBe(false);
  });
});
