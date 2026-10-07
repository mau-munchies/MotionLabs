import { describe, expect, it } from 'vitest';
import { layer, mask, project, scene, v } from '../../src/sdk';
import { validateProject } from '../../src/node/io';
import { pathAt } from '../../src/render/vector';
import { fromPoints } from '../../src/vector';
import type { Mask } from '../../src/model/schema';

const sq = fromPoints([[-50, -50], [50, -50], [50, 50], [-50, 50]], { closed: true });
const diamond = fromPoints([[0, -70], [70, 0], [0, 70], [-70, 0]], { closed: true });

describe('mask morph', () => {
  it('pathAt: static paths without keys, held ends, eased morph between keys', () => {
    expect(pathAt([sq], undefined, undefined, 3)).toEqual([sq]);
    const keys = [
      { id: 'a', time: 1, paths: [sq], easing: { type: 'linear' as const } },
      { id: 'b', time: 2, paths: [diamond], easing: { type: 'linear' as const } },
    ];
    expect(pathAt([sq], keys, 'index', 0)[0]).toEqual(sq);
    expect(pathAt([sq], keys, 'index', 5)[0]).toEqual(diamond);
    const mid = pathAt([sq], keys, 'index', 1.5)[0];
    expect(mid.vertices).toHaveLength(4);
    expect(mid.vertices[0][0]).toBeCloseTo(-25, 9);
    expect(mid.vertices[0][1]).toBeCloseTo(-60, 9);
    // auto mode may restructure the vertices but keeps the end shapes
    expect(pathAt([sq], keys, 'auto', 1.5)[0].vertices.length).toBeGreaterThanOrEqual(4);
  });

  it('SDK mask.morph builds a valid path mask with keys (and field keyframes still work)', () => {
    const m = mask.morph(
      [
        { time: 0.5, path: diamond },
        { time: 0, path: sq, easing: { type: 'easeOut' } },
      ],
      { name: 'reveal', morph: 'index', inverted: true },
    );
    expect(m).toMatchObject({ name: 'reveal', shape: 'path', inverted: true, morph: 'index', path: sq });
    expect(m.keys?.map((k) => k.time)).toEqual([0, 0.5]);
    expect(m.keys?.[0].easing).toEqual({ type: 'easeOut' });
    const l = layer.vector([v.rect(300, 300), v.fill('#2F4C34')], { x: 540, y: 540, masks: [m] });
    const p = project({ name: 'm', aspect: '1:1', scenes: [scene('s', 1, [l])] });
    expect(validateProject(p)).toMatchObject({ ok: true });
    const saved = p.scenes[0].layers[0].masks?.[0] as Mask;
    expect(saved.keys).toHaveLength(2);
    expect(() => mask.morph([])).toThrow(/ao menos uma/);
  });
});
