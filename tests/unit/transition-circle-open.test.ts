// The circle that opens the next scene covers the WHOLE frame on its first frame, from any center (QA P3: the guide's
// "diagonal ×2" with expoOut showed the corners right away when the center was off the middle).
import { describe, expect, it } from 'vitest';
import { valueAt } from '../../src/model/interpolate';
import { scene, transitions } from '../../src/sdk';

const W = 1080;
const H = 1920;
const corners = [[0, 0], [W, 0], [0, H], [W, H]];
// radius of the disc at time t (its own size × animated scale)
const radius = (cx: number, cy: number, t: number) => {
  const sc = scene('B', 3, [transitions.circleOpen({ color: '#000000', width: W, height: H, cx, cy })]);
  const l = sc.layers[0] as { props: { width: number } };
  return (l.props.width / 2) * (valueAt(sc.layers[0], 'scale', t, { scene: sc }) as number);
};

describe('transitions.circleOpen', () => {
  for (const [cx, cy] of [[540, 960], [860, 400], [0, 0], [W, H], [100, 1800]])
    it(`center (${cx}, ${cy}): every corner covered on frame 0, the disc gone at the end`, () => {
      const r0 = radius(cx, cy, 0);
      for (const [x, y] of corners) expect(Math.hypot(x - cx, y - cy)).toBeLessThan(r0);
      expect(radius(cx, cy, 0.45)).toBeCloseTo(0, 6);
      expect(radius(cx, cy, 1 / 30)).toBeLessThan(r0); // it starts opening right away (no dead frame)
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
    // the 2 covered frames around the cut (A's last, B's first) are only an "info", like every cover recipe at its peak
    expect(lintProject(p).filter((i) => i.rule === 'transition-gap' && i.severity === 'warn').map((i) => i.message)).toEqual([]);
  });
});
