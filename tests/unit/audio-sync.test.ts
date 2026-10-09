import { describe, expect, it } from 'vitest';
import { applyBeatCuts, planBeatCuts, planTransitionSfx, soundMoments } from '../../src/audio/sync';
import { applyRecipe } from '../../src/catalog';
import type { Project } from '../../src/model/schema';
import { audioTrack, layer, project, scene } from '../../src/sdk';

const bg = (d: number, c: string) => layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: c, duration: d });

/** 3 scenes (3.1 / 2.9 / 3.6 s): circle cover 1→2, iris 2→3, a cursor click in scene 2, a CTA (component with a cursor) in 3 */
function demo(): Project {
  const p = project({ name: 'sync', aspect: '9:16', scenes: [scene('a', 3.1, [bg(3.1, '#111')]), scene('b', 2.9, [bg(2.9, '#222')]), scene('c', 3.6, [bg(3.6, '#333')])] });
  applyRecipe(p, 'circle-cover', {}, { scene: 0 });
  applyRecipe(p, 'iris', {}, { scene: 1 });
  applyRecipe(p, 'cursor-click', {}, { scene: 1 });
  applyRecipe(p, 'cta-button-click', {}, { scene: 2 });
  return p;
}

describe('planTransitionSfx', () => {
  it('a whoosh on each cover transition (peak on the cut) and a click on each cursor click, components included', () => {
    const p = demo();
    const plan = planTransitionSfx(p);
    expect(plan.add.map((s) => [s.kind, s.at])).toEqual([
      ['whoosh', 3.1],
      ['click', 3.1 + 1.2], // cursor-click: click at 1.2 s of its scene
      ['whoosh', 6],
      ['click', 6 + 1.75], // cta-button: click at 1.75 s of the component
    ]);
    expect(plan.add.every((s) => s.volume <= 0.6)).toBe(true);
  });

  it('is idempotent: moments that already have an sfx clip are skipped', () => {
    const p = demo();
    p.audio = planTransitionSfx(p).add.map((s) => audioTrack('as_x', { role: 'sfx', start: s.at, alignPeak: true }));
    const again = planTransitionSfx(p);
    expect(again.add).toEqual([]);
    expect(again.skipped.length).toBe(4);
  });

  it('a plain cut gets nothing unless asked; a late text entrance is not a cover', () => {
    const p = project({ name: 'cut', aspect: '9:16', scenes: [scene('a', 3, [bg(3, '#111'), layer.text('Oi', { x: 540, y: 960, start: 2, duration: 1 })]), scene('b', 3, [bg(3, '#222')])] });
    expect(planTransitionSfx(p).add).toEqual([]);
    expect(planTransitionSfx(p, { cuts: true }).add.map((s) => [s.kind, s.at])).toEqual([['swoosh', 3]]);
  });
});

describe('planBeatCuts / applyBeatCuts', () => {
  it('moves cuts to the nearest beat, keeps the length, moves covers and the sounds with their moments', () => {
    const p = demo();
    p.settings.beat = { bpm: 124, offset: 0, beatsPerBar: 4 };
    p.audio = planTransitionSfx(p).add.map((s) => audioTrack('as_x', { role: 'sfx', start: s.at, alignPeak: true }));
    const total = p.scenes.reduce((s, c) => s + c.duration, 0);
    const plan = planBeatCuts(p);
    const beat = 60 / 124;
    expect(plan.cuts.map((c) => c.scene)).toEqual([1, 2]);
    // the scene lengths it reports are the ones applyBeatCuts produces
    const want = new Map(plan.durations.map((d) => [d.scene, d.to]));
    for (const c of plan.cuts) expect(Math.abs(c.to / beat - Math.round(c.to / beat))).toBeLessThan(1e-3);
    const cover = p.scenes[0].layers.find((l) => /círculo/.test(l.name))!;
    const coverEnd = cover.start + cover.duration;
    applyBeatCuts(p, plan);
    expect(p.scenes.reduce((s, c) => s + c.duration, 0)).toBeCloseTo(total, 6);
    for (const [i, sc] of p.scenes.entries()) if (want.has(i + 1)) expect(sc.duration).toBeCloseTo(want.get(i + 1)!, 3);
    expect(plan.durations.length).toBeGreaterThan(0);
    // the cover still ends on the (moved) cut
    expect(cover.start + cover.duration).toBeCloseTo(coverEnd + plan.cuts[0].delta, 3);
    // every sound is back on its moment (the CTA component was stretched: its click moved inside it)
    const moments = soundMoments(p).map((m) => m.at);
    expect(p.audio.map((c) => c.start).sort((a, b) => a - b)).toEqual(moments.sort((a, b) => a - b));
    expect(planTransitionSfx(p).add).toEqual([]);
    expect(planBeatCuts(p).cuts).toEqual([]);
  });

  it('needs a beat grid and leaves cuts it cannot move', () => {
    const p = demo();
    expect(() => planBeatCuts(p)).toThrow(/settings\.beat/);
    p.settings.beat = { bpm: 124, offset: 0, beatsPerBar: 4 };
    const plan = planBeatCuts(p, { every: 'bar', maxShift: 0.05 });
    expect(plan.cuts).toEqual([]);
    expect(plan.notes.some((n) => /ficou/.test(n))).toBe(true);
  });
});
