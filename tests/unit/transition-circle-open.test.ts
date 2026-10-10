// transitions.circleOpen is an iris: the cover color over the whole frame with a round HOLE at (cx, cy) that grows and
// reveals the new scene (QA blind round 2: the old disc shrinking over the new scene read as a pink blot; two solid
// frames at the cover's peak as a dead frame). The hole is open on frame 0 and clears every corner at the end.
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../src/model/interpolate';
import { scene, transitions } from '../../src/sdk';

const W = 1080;
const H = 1920;
const corners = [[0, 0], [W, 0], [0, H], [W, H]];

function iris(cx: number, cy: number) {
  const sc = scene('B', 3, [transitions.circleOpen({ color: '#000000', width: W, height: H, cx, cy })]);
  const l = sc.layers[0];
  const m = l.masks![0];
  // the hole's center in the frame (mask coordinates are relative to the layer position) and its radius at t
  const center = [l.x + m.x, l.y + m.y];
  const radius = (t: number) => (valueAt(l, 'masks.iris.width', t, { scene: sc }) as number) / 2;
  return { sc, l, m, center, radius };
}

describe('transitions.circleOpen', () => {
  for (const [cx, cy] of [[540, 960], [860, 400], [0, 0], [W, H], [100, 1800]])
    it(`center (${cx}, ${cy}): a hole that grows from the point and clears every corner`, () => {
      const { l, m, center, radius } = iris(cx, cy);
      expect(l.type).toBe('shape');
      expect(m.shape).toBe('ellipse');
      expect(m.inverted).toBe(true);
      expect(center).toEqual([cx, cy]);
      // the layer covers the whole frame (it is the cover color around the hole)
      if (l.type === 'shape') {
        expect(l.props.width).toBeGreaterThanOrEqual(W);
        expect(l.props.height).toBeGreaterThanOrEqual(H);
      }
      // frame 0: already open (no second solid frame on the cut), but small — every corner still covered
      const r0 = radius(0);
      expect(r0).toBeGreaterThan(40);
      for (const [x, y] of corners) if (x !== cx || y !== cy) expect(Math.hypot(x - cx, y - cy)).toBeGreaterThan(r0);
      // it keeps opening, frame after frame
      let prev = r0;
      for (let k = 1; k <= 13; k++) {
        const r = radius(k / 30);
        expect(r).toBeGreaterThan(prev);
        prev = r;
      }
      // the end: past the farthest corner, and the layer is gone right after
      for (const [x, y] of corners) expect(radius(0.45)).toBeGreaterThan(Math.hypot(x - cx, y - cy));
      expect(l.start + l.duration).toBeCloseTo(0.45, 6);
    });

  it('width and height of the hole move together (a circle, not an ellipse)', () => {
    const { l, sc } = iris(860, 400);
    for (const t of [0, 0.1, 0.2, 0.44]) expect(valueAt(l, 'masks.iris.height', t, { scene: sc })).toBeCloseTo(valueAt(l, 'masks.iris.width', t, { scene: sc }) as number, 6);
  });
});

describe('circle + circleOpen across a cut', () => {
  it('lints without a transition-gap warning (the cover peaks on the cut, then opens: no dead air)', async () => {
    const { project, layer } = await import('../../src/sdk');
    const { lintProject } = await import('../../src/node/lint');
    const bg = (c: string) => layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: c });
    const p = project({ name: 't', aspect: '9:16', scenes: [
      scene('A', 2.5, [bg('#F5F1E8'), layer.text('Antes', { x: 540, y: 960, size: 140, color: '#14213D' }), transitions.circle({ color: '#14213D', width: W, height: H, cx: 860, cy: 400 })]),
      scene('B', 2.5, [bg('#F5F1E8'), layer.text('Depois', { x: 540, y: 960, size: 140, color: '#14213D' }), transitions.circleOpen({ color: '#14213D', width: W, height: H, cx: 860, cy: 400 })]),
    ] });
    expect(lintProject(p).filter((i) => i.rule === 'transition-gap').map((i) => i.message)).toEqual([]);
  });
});
