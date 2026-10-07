import { describe, expect, it } from 'vitest';
import { reframeProject } from '../../src/model/reframe';
import { kf, layer, project, scene } from '../../src/sdk';
import type { Layer, Project } from '../../src/model/schema';

const wide = (layers: ReturnType<typeof layer.rect>[]) =>
  project({ name: 'rf', aspect: '16:9', scenes: [scene('A', 3, [layer.rect({ name: 'Fundo', x: 960, y: 540, width: 1920, height: 1080, color: '#111111' }), ...layers])] });
const byName = (p: Project, n: string) => p.scenes[0].layers.find((l) => l.name === n) as Layer & { props: Record<string, number> };

describe('reframe (16:9 ↔ 9:16)', () => {
  it('backgrounds cover the new frame; content goes under a fitted group null', () => {
    const p = wide([layer.text('Título', { name: 'Título', x: 960, y: 540, size: 120 })]);
    const r = reframeProject(p, 1080, 1920);
    expect(p.settings).toMatchObject({ width: 1080, height: 1920 });
    const bg = byName(p, 'Fundo');
    expect(bg.props.width).toBeCloseTo(1080);
    expect(bg.props.height).toBeCloseTo(1920);
    expect(bg.x).toBeCloseTo(540);
    const g = byName(p, 'Reenquadro');
    expect(g.type).toBe('null');
    expect(byName(p, 'Título').parent).toBe(g.id);
    expect(g.x).toBe(540);
    expect(r.scenes[0].grouped).toBe(1);
  });
  it('two side-by-side blocks are stacked when the frame becomes portrait (product above, text below)', () => {
    const p = wide([
      layer.rect({ name: 'Produto', x: 520, y: 540, width: 400, height: 700 }),
      layer.text('Seu Produto', { name: 'Texto', x: 1400, y: 540, size: 90 }),
    ]);
    reframeProject(p, 1080, 1920);
    const a = byName(p, 'Reenquadro A');
    const b = byName(p, 'Reenquadro B');
    expect(a.y).toBeLessThan(960);
    expect(b.y).toBeGreaterThan(960);
    expect(byName(p, 'Produto').parent).toBe(a.id);
    expect(byName(p, 'Texto').parent).toBe(b.id);
  });
  it('keyframes stay valid relative to the group; parts waiting off-screen do not shrink the content', () => {
    const p = wide([
      layer.rect({ name: 'Card', x: 960, y: 540, width: 600, height: 300, keys: { x: [kf(0, -400), kf(0.6, 960)] } }),
    ]);
    reframeProject(p, 1080, 1920);
    const card = byName(p, 'Card');
    const xs = card.keyframes.x!.map((k) => Number(k.value));
    // the resting pose is the center of the group (0); the entrance keeps its distance (−1360 before scaling)
    expect(xs[1]).toBeCloseTo(0);
    expect(xs[0]).toBeCloseTo(-1360);
    // fitted by the resting card (600 wide → up to 90% of 1080), not by where it starts
    expect(byName(p, 'Reenquadro').scale).toBeGreaterThan(1.2);
  });
  it('invisible-at-rest layers (a portal that only grows at the cut) do not enter the layout', () => {
    const p = wide([
      layer.text('Oi', { name: 'Texto', x: 960, y: 540, size: 200 }),
      layer.ellipse({ name: 'Portal', x: 960, y: 540, width: 3000, height: 3000, keys: { scale: [kf(0, 0), kf(2.8, 0), kf(3, 1)] } }),
    ]);
    reframeProject(p, 1080, 1920);
    // without the portal, the group fits the text (bigger than if the 3000 px ellipse counted)
    expect(byName(p, 'Reenquadro').scale).toBeGreaterThan(0.5);
  });
});
