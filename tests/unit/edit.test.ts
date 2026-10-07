import { describe, expect, it } from 'vitest';
import { valueAt } from '../../src/model/interpolate';
import type { Asset, Layer, Scene } from '../../src/model/schema';
import { validateProject } from '../../src/node/io';
import {
  closeGap, comp, cutOnBeat, deleteLayer, ease, kf, layer, motion, project, scene, sequence, slipVideo, split, splitInScene, splitLayer, textAnim, transition,
} from '../../src/sdk';

const clip: Asset = { id: 'as_v', originalName: 'c.mp4', relativePath: 'assets/c.mp4', type: 'video', hash: 'a'.repeat(64), width: 1920, height: 1080, fps: 30, duration: 10, hasAudio: true };
/** a scene built through project() so every layer is a full Layer */
const sceneOf = (layers: unknown[], d = 6, extra: { comps?: unknown[] } = {}): Scene =>
  project({ name: 'e', aspect: '9:16', scenes: [scene('a', d, layers as never[])], assets: [clip], comps: (extra.comps ?? []) as never[] }).scenes[0];

describe('edit: split', () => {
  it('is exact: before the cut the first part, after it the second part, show what the original showed', () => {
    const [orig] = sceneOf([layer.rect({ id: 'r', width: 100, height: 100, x: 100, start: 0.5, duration: 4,
      keys: { x: [kf(0, 100, ease.expoOut), kf(1, 700, ease.inOut), kf(3, 300)], ...motion.fadeIn(0, 0.5) } })]).layers;
    const { first, second } = splitLayer(orig, 1.7);
    expect(first).toMatchObject({ id: 'r', start: 0.5, duration: 1.7 });
    expect(second).toMatchObject({ id: 'r_2', start: 2.2, duration: 2.3 });
    for (const t of [0, 0.4, 1, 1.69]) expect(valueAt(first, 'x', t)).toBeCloseTo(Number(valueAt(orig, 'x', t)), 6);
    for (const t of [1.7, 2, 2.9, 3.9]) expect(valueAt(second, 'x', t - 1.7)).toBeCloseTo(Number(valueAt(orig, 'x', t)), 6);
    // only the keys that shape each part are kept (one beyond the cut on each side)
    expect(first.keyframes.x.map((k) => k.time)).toEqual([0, 1, 3]);
    expect(second.keyframes.x.map((k) => k.time)).toEqual([-0.7, 1.3]);
    expect(new Set(second.keyframes.x.map((k) => k.id)).size).toBe(2);
  });

  it('video: the second part starts later in the clip; comps continue through a time remap', () => {
    const cp = comp('C', { width: 100, height: 100, duration: 5, id: 'cp' }, [layer.rect({ width: 10, height: 10 })]);
    const s = sceneOf([layer.video(clip, { id: 'v', width: 1080, trimIn: 2, rate: 1.5, duration: 4 }), layer.comp(cp, { id: 'c', speed: 2, duration: 4 })], 6, { comps: [cp] });
    const v = splitInScene(s, 'v', 1).second as Extract<Layer, { type: 'video' }>;
    expect(v.props).toMatchObject({ trimIn: 3.5, time: 3.5 });
    const c = splitInScene(s, 'c', 1.5).second;
    expect(c.keyframes['props.time'].map((k) => [k.time, k.value])).toEqual([[0, 3], [2.5, 8]]);
    expect(s.layers.map((l) => l.id)).toEqual(['v', 'v_2', 'c', 'c_2']);
  });

  it('text: the entrance stays in the first part, the exit in the second; ids stay unique on repeated splits', () => {
    const s = sceneOf([layer.text('Olá', { id: 't', duration: 4, animate: textAnim.rise({ out: textAnim.exitUp() }) })]);
    const r = splitInScene(s, 't', 2);
    expect((r.first as Extract<Layer, { type: 'text' }>).props.animator).toMatchObject({ out: null });
    expect((r.second as Extract<Layer, { type: 'text' }>).props.animator).toMatchObject({ in: null });
    splitInScene(s, 't', 1);
    expect(s.layers.map((l) => l.id)).toEqual(['t', 't_3', 't_2']);
    expect(() => splitLayer(s.layers[0], 5)).toThrow(/corte fora da camada/);
  });

  it('SDK split works on specs and the result validates', () => {
    const [a, b] = split(layer.video(clip, { width: 1080, duration: 4 }), 1);
    expect([a.duration, b.start, (b.props as { trimIn: number }).trimIn]).toEqual([1, 1, 1]);
    const p = project({ name: 's', aspect: '9:16', scenes: [scene('a', 4, [a, b])], assets: [clip] });
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    expect(r.ok ? [] : r.issues).toEqual([]);
  });
});

describe('edit: ripple, gaps, slip', () => {
  const three = () => sceneOf([
    layer.rect({ id: 'bg', width: 1080, height: 1920 }),
    layer.video(clip, { id: 'a', width: 1080, start: 0, duration: 2 }),
    layer.video(clip, { id: 'b', width: 1080, start: 2, duration: 1.5 }),
    layer.video(clip, { id: 'c', width: 1080, start: 4, duration: 2 }),
  ], 6);

  it('ripple delete pulls the later clips back and shortens the scene and its full-length layers', () => {
    const s = three();
    deleteLayer(s, 'b');
    expect(s.layers.map((l) => [l.id, l.start, l.duration])).toEqual([['bg', 0, 4.5], ['a', 0, 2], ['c', 2.5, 2]]);
    expect(s.duration).toBe(4.5);
    const keep = three();
    deleteLayer(keep, 'b', { ripple: false });
    expect(keep.layers.find((l) => l.id === 'c')!.start).toBe(4);
  });

  it('close gap: the empty stretch around t disappears; no gap → readable error', () => {
    const s = three();
    expect(closeGap(s, 3.8).gap).toEqual([3.5, 4]);
    expect(s.layers.find((l) => l.id === 'c')!.start).toBe(3.5);
    expect(() => closeGap(s, 1)).toThrow(/não há vão/);
  });

  it('slip changes trimIn inside the clip without moving the bar', () => {
    const [v] = sceneOf([layer.video(clip, { id: 'v', width: 1080, trimIn: 1, duration: 3 })]).layers;
    expect(slipVideo(v, 2.5, 10).props).toMatchObject({ trimIn: 3.5 });
    expect(slipVideo(v, 99, 10).props).toMatchObject({ trimIn: 7 });
    expect(slipVideo(v, -5, 10).props).toMatchObject({ trimIn: 0 });
    expect(slipVideo(v, 1, 10)).toMatchObject({ start: v.start, duration: v.duration });
  });
});

describe('edit: transitions, cut on the beat, sequence', () => {
  const two = () => sceneOf([
    layer.video(clip, { id: 'b', width: 1080, start: 3, duration: 3 }),
    layer.video(clip, { id: 'a', width: 1080, start: 0, duration: 3 }),
  ], 8);

  it('crossfade: b overlaps the end of a, goes above it and fades in', () => {
    const s = two();
    transition(s, 'a', 'b', { kind: 'crossfade', duration: 0.5 });
    const b = s.layers.find((l) => l.id === 'b')!;
    expect(b.start).toBe(2.5);
    expect(s.layers.map((l) => l.id)).toEqual(['a', 'b']);
    expect(b.keyframes.opacity.map((k) => [k.time, k.value])).toEqual([[0, 0], [0.5, 1]]);
  });

  it('dip adds a color layer under both clips; whip slides them with motion blur', () => {
    const s = two();
    const r = transition(s, 'a', 'b', { kind: 'dip', duration: 0.6, color: '#000000', width: 1080, height: 1920 });
    expect(r.dip).toMatchObject({ start: 2.7, duration: 0.6, type: 'shape' });
    expect(s.layers[0].id).toBe(r.dip!.id);
    const a = s.layers.find((l) => l.id === 'a')!;
    expect(a.keyframes.opacity.at(-1)).toMatchObject({ time: 3, value: 0 });
    const w = two();
    transition(w, 'a', 'b', { kind: 'whip', width: 1080 });
    const wa = w.layers.find((l) => l.id === 'a')!;
    const wb = w.layers.find((l) => l.id === 'b')!;
    expect(wa.keyframes.x.at(-1)!.value).toBe(wa.x - 1080);
    expect(wb.keyframes.x[0].value).toBe(wb.x + 1080);
    expect(wa.motionBlur && wb.motionBlur).toBe(true);
  });

  it('cut on the beat rolls the cut: a ends on the beat, b starts there showing the same content at the same moment', () => {
    const snap = (t: number) => Math.round(t / 0.5) * 0.5;
    const later = two();
    later.layers.find((l) => l.id === 'a')!.duration = 3.2;
    later.layers.find((l) => l.id === 'b')!.start = 3.2;
    expect(cutOnBeat(later, 'a', 'b', snap).cut).toBe(3);
    const b = later.layers.find((l) => l.id === 'b') as Extract<Layer, { type: 'video' }>;
    expect([b.start, b.duration, b.props.trimIn]).toEqual([3, 3.2, 0]);
    const s = two();
    s.layers.find((l) => l.id === 'a')!.duration = 2.8;
    s.layers.find((l) => l.id === 'b')!.start = 2.8;
    s.layers.find((l) => l.id === 'b')!.duration = 3.2;
    cutOnBeat(s, 'a', 'b', snap);
    const b2 = s.layers.find((l) => l.id === 'b') as Extract<Layer, { type: 'video' }>;
    expect([b2.start, b2.duration, b2.props.trimIn]).toEqual([3, 3, 0.2]);
  });

  it('sequence places clips back to back, overlapping them for crossfades', () => {
    const clips = [1, 2, 3].map((i) => layer.video(clip, { id: `c${i}`, width: 1080, duration: 2 }));
    expect(sequence(clips).map((c) => c.start)).toEqual([0, 2, 4]);
    const xf = sequence(clips, { transition: 'crossfade', duration: 0.5, start: 1 });
    expect(xf.map((c) => c.start)).toEqual([1, 2.5, 4]);
    const dip = sequence([1, 2].map(() => layer.video(clip, { width: 1080, duration: 2 })), { transition: 'dip' });
    expect(dip.map((c) => c.type)).toEqual(['shape', 'video', 'video']);
    expect(new Set(dip.map((c) => c.id)).size).toBe(3);
    const p = project({ name: 's', aspect: '9:16', scenes: [scene('a', 6, xf)], assets: [clip] });
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    expect(r.ok ? [] : r.issues).toEqual([]);
  });
});
