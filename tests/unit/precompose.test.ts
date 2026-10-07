import { describe, expect, it } from 'vitest';
import { precomposePlan } from '../../src/model/project';
import type { Scene } from '../../src/model/schema';

const L = (id: string, extra: Record<string, unknown> = {}) => ({
  id, name: id, type: 'null', visible: true, locked: false, start: 0, duration: 2, anchorX: 0.5, anchorY: 0.5, x: 0, y: 0,
  scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {}, props: { size: 10 }, ...extra,
});
const scene = {
  id: 's', name: 's', start: 0, duration: 2,
  layers: [
    L('rig'), L('a', { parent: 'rig' }), L('c', { parent: 'rig' }), L('seta'),
    L('btn'), L('label'), L('shadow', { expressions: { x: { type: 'link', layer: 'btn', prop: 'x', mult: 1, add: 0, delay: 0 } } }),
    L('stripes', { matte: { layer: 'txt', mode: 'alpha' } }), L('txt'),
  ],
} as unknown as Scene;

describe('precomposePlan (QA P1-1)', () => {
  it('a) a parent whose children stay outside blocks', () => {
    const r = precomposePlan(scene, ['rig', 'seta']);
    expect(r.problems.join()).toMatch(/"a" é filha de "rig"/);
  });
  it('b) a link target moving in blocks', () => {
    expect(precomposePlan(scene, ['btn', 'label']).problems.join()).toMatch(/"shadow" tem expressão ligada a "btn"/);
  });
  it('c) a link source moving in without its target blocks', () => {
    expect(precomposePlan(scene, ['seta', 'shadow']).problems.join()).toMatch(/fora da composição/);
  });
  it('d) children pull their parent chain in (no lost transform) — then the sibling outside blocks', () => {
    const r = precomposePlan(scene, ['a']);
    expect(r.ids).toEqual(['rig', 'a']);
    expect(r.problems.join()).toMatch(/"c" é filha de "rig"/);
    const ok = precomposePlan(scene, ['a', 'c']);
    expect(ok.ids).toEqual(['rig', 'a', 'c']);
    expect(ok.problems).toEqual([]);
  });
  it('mattes across the boundary block; together they are fine', () => {
    expect(precomposePlan(scene, ['stripes']).problems.join()).toMatch(/usa como matte/);
    expect(precomposePlan(scene, ['stripes', 'txt']).problems).toEqual([]);
  });
});
