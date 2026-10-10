import { describe, expect, it } from 'vitest';
import { applyBeatCuts, planBeatCuts, planTransitionSfx, sceneReadTime, soundMoments } from '../../src/audio/sync';
import { applyRecipe } from '../../src/catalog';
import type { Layer, Project } from '../../src/model/schema';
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

describe('beat cuts with keep', () => {
  it('kept scenes keep their length; the last scene not kept absorbs; the scene table is what apply produces', () => {
    const p = demo();
    p.settings.beat = { bpm: 124, offset: 0, beatsPerBar: 4 };
    p.audio = planTransitionSfx(p).add.map((s) => audioTrack('as_x', { role: 'sfx', start: s.at, alignPeak: true }));
    const total = p.scenes.reduce((s, c) => s + c.duration, 0);
    const cta = { start: p.scenes[2].start, duration: p.scenes[2].duration };
    const plan = planBeatCuts(p, { keep: ['c'] });
    expect(plan.absorb).toBe(2);
    // the cut at the end of the absorbing scene stays: only 1 → 2 moves
    expect(plan.cuts.map((c) => c.scene)).toEqual([1]);
    expect(plan.scenes[2]).toMatchObject({ scene: 3, kept: true, changed: false, start: cta.start, duration: cta.duration });
    expect(plan.scenes.map((s) => s.id)).toEqual(p.scenes.map((s) => s.id));
    applyBeatCuts(p, plan);
    expect(p.scenes.map((s) => [s.start, s.duration])).toEqual(plan.scenes.map((s) => [s.start, s.duration]));
    expect(p.scenes.reduce((s, c) => s + c.duration, 0)).toBeCloseTo(total, 6);
    expect(p.scenes[2].duration).toBe(cta.duration);
    // every sound is still on its moment
    const moments = soundMoments(p).map((m) => m.at);
    expect(p.audio.map((c) => c.start).sort((a, b) => a - b)).toEqual(moments.sort((a, b) => a - b));
  });

  it('keep takes ids, names or 1-based numbers; unknown ones are an error; all kept = nothing moves', () => {
    const p = demo();
    p.settings.beat = { bpm: 124, offset: 0, beatsPerBar: 4 };
    const byName = planBeatCuts(p, { keep: ['c'] }).scenes;
    expect(planBeatCuts(p, { keep: [3] }).scenes).toEqual(byName);
    expect(planBeatCuts(p, { keep: ['3'] }).scenes).toEqual(byName);
    expect(planBeatCuts(p, { keep: [p.scenes[2].id] }).scenes).toEqual(byName);
    expect(() => planBeatCuts(p, { keep: ['cta'] })).toThrow(/keep: cena "cta" não existe/);
    expect(() => planBeatCuts(p, { keep: [0] })).toThrow(/keep: cena "0"/);
    // the first scene kept: its cut cannot move, the next one still can
    const first = planBeatCuts(p, { keep: [1] });
    expect(first.cuts.every((c) => c.scene !== 1)).toBe(true);
    expect(first.scenes[0].duration).toBe(p.scenes[0].duration);
    const all = planBeatCuts(p, { keep: [1, 2, 3] });
    expect(all.cuts).toEqual([]);
    expect(all.scenes.every((s) => !s.changed)).toBe(true);
  });
});

describe('reveal accent (sfx-auto)', () => {
  it('a soft impact on the reveal, on top of the whoosh of that cut; riser-hit adds a riser peaking there; idempotent', () => {
    const p = demo();
    const hit = planTransitionSfx(p, { reveal: { at: 3.1 } });
    expect(hit.add.filter((s) => s.at === 3.1).map((s) => s.kind).sort()).toEqual(['impact', 'whoosh']);
    const rh = planTransitionSfx(p, { reveal: { at: 3.1, style: 'riser-hit' } });
    expect(rh.add.filter((s) => s.key.startsWith('reveal:')).map((s) => [s.kind, s.at])).toEqual([['riser', 3.1], ['impact', 3.1]]);
    // second run, with the clips in place (the impact/riser assets are named sfx-impact-…/sfx-riser-…)
    p.assets.push({ id: 'as_imp', originalName: 'sfx-impact-1_2s-b40-s311.wav' } as Project['assets'][number]);
    p.assets.push({ id: 'as_ris', originalName: 'sfx-riser-1_6s-b50-s311.wav' } as Project['assets'][number]);
    p.audio = [
      ...rh.add.filter((s) => !s.key.startsWith('reveal:')).map((s) => audioTrack('as_x', { role: 'sfx', start: s.at, alignPeak: true })),
      audioTrack('as_imp', { role: 'sfx', start: 3.1, alignPeak: true }),
      audioTrack('as_ris', { role: 'sfx', start: 3.1, alignPeak: true }),
    ];
    expect(planTransitionSfx(p, { reveal: { at: 3.1, style: 'riser-hit' } }).add).toEqual([]);
    expect(() => planTransitionSfx(p, { reveal: { at: 20 } })).toThrow(/reveal: 20 s fica fora do vídeo/);
  });
});

describe('beat cuts respect reading time', () => {
  // the app agent of blind round 3: aligning the hook shortened the testimonial (the absorbing scene, CTA kept) from 3.6
  // to 3.2 s — below the time to read it — and the agent ended up keeping every scene
  const QUOTE = 'Guardei dinheiro para a viagem sem nem perceber, recomendo muito'; // + " demais": ~3,4 s to read
  function agentCase(): Project {
    const p = project({ name: 'app', aspect: '9:16', scenes: [
      scene('hook', 2.3, [bg(2.3, '#111'), layer.text('Seu dinheiro some?', { x: 540, y: 960, size: 90, duration: 2.3 })]),
      scene('produto', 2.8, [bg(2.8, '#222'), layer.text('Cofrinho', { x: 540, y: 960, size: 120, duration: 2.8 })]),
      scene('depoimento', 3.6, [bg(3.6, '#333'), layer.text(`${QUOTE} demais`, { x: 540, y: 960, size: 60, duration: 3.6 })]),
      scene('cta', 3.3, [bg(3.3, '#444'), layer.text('Baixe já', { x: 540, y: 960, size: 120, duration: 3.3 })]),
    ] });
    p.settings.beat = { bpm: 120, offset: 0, beatsPerBar: 4 };
    return p;
  }

  it('the testimonial (3.6 s) never drops below its reading time; the cut goes to the other beat instead', () => {
    const p = agentCase();
    const need = sceneReadTime(p.scenes[2]);
    expect(need).toBeGreaterThan(3.2);
    expect(need).toBeLessThanOrEqual(3.6);
    // the old behaviour: both cuts go later (+0.2 s each) and the testimonial absorbs −0.4 s
    const blind = planBeatCuts(p, { keep: ['cta'], readingTime: false });
    expect(blind.scenes[2].duration).toBeCloseTo(3.2, 3);
    const plan = planBeatCuts(p, { keep: ['cta'] });
    expect(plan.scenes[2].duration).toBeGreaterThanOrEqual(need - 1e-6);
    // the cuts still land on the beat (no keep needed beyond the CTA), the total is the same
    expect(plan.cuts.length).toBe(2);
    for (const c of plan.cuts) expect(Math.abs(c.to / 0.5 - Math.round(c.to / 0.5))).toBeLessThan(1e-6);
    expect(plan.notes.some((n) => /batida anterior .*tempo de leitura/.test(n))).toBe(true);
    expect(plan.scenes.reduce((s, c) => s + c.duration, 0)).toBeCloseTo(12, 6);
    for (const [i, sc] of plan.scenes.entries()) expect(sc.duration).toBeGreaterThanOrEqual(Math.min(p.scenes[i].duration, sceneReadTime(p.scenes[i])) - 1e-6);
    applyBeatCuts(p, plan);
    expect(p.scenes[2].duration).toBeGreaterThanOrEqual(need - 1e-6);
    expect(p.scenes[3].duration).toBe(3.3);
  });

  it('a scene already under its reading time is never shortened; when no beat works the cut stays', () => {
    const p = agentCase();
    // 70 letters in the hook (~3.9 s) in a 2.3 s scene: it may grow, never shrink
    (p.scenes[0].layers[1] as Extract<Layer, { type: 'text' }>).props.content = 'Seu dinheiro some no fim do mês e você nem sabe para onde ele foi, de novo';
    const plan = planBeatCuts(p, { keep: ['cta'] });
    expect(plan.scenes[0].duration).toBeGreaterThanOrEqual(2.3 - 1e-6);
    // ghost text (opacity < 0.35) does not count
    const q = agentCase();
    (q.scenes[2].layers[1] as Extract<Layer, { type: 'text' }>).opacity = 0.2;
    expect(sceneReadTime(q.scenes[2])).toBe(0);
  });
});
