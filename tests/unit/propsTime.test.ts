import { describe, expect, it } from 'vitest';
import { propKind } from '../../src/model/props';
import type { Layer } from '../../src/model/schema';

const base = { id: 'l', name: 'l', visible: true, locked: false, start: 0, duration: 2, anchorX: 0.5, anchorY: 0.5, x: 0, y: 0,
  scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };

describe('propKind and "time" fields', () => {
  it('the comp time remap "props.time" is animatable', () => {
    const comp = { ...base, type: 'comp', props: { compId: 'c', width: 10, height: 10, time: 0, speed: 1, loop: true } } as Layer;
    expect(propKind(comp, 'props.time')).toBe('number');
  });
  it('the time of a list item (motion point, keyframe) stays structural', () => {
    const cur = { ...base, type: 'cursor', props: { points: [{ id: 'p1', time: 0.5, x: 1, y: 2 }] } } as unknown as Layer;
    expect(propKind(cur, 'props.points.p1.time')).toBeNull();
    expect(propKind(cur, 'props.points.0.time')).toBeNull();
    expect(propKind(cur, 'props.points.p1.x')).toBe('number');
    expect(propKind(cur, 'props.points.p1.id')).toBeNull();
  });
});
