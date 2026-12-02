import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createProject } from '../../src/node/io';
import { formatReview, htmlFrameIssues, htmlFrameSamples, htmlOverflowIssues, htmlSamples, layerErrorIssues, reviewProject, reviewTimes } from '../../src/node/review';
import { comp, kf, layer, project, scene } from '../../src/sdk';

const settings = (durationSec: number, fps = 30) => ({ settings: { durationSec, fps } }) as never;

describe('review: one iteration step (validate + lint + sheet)', () => {
  it('sheet times: every 0.5 s by default, spaced out to at most ~24 frames; explicit times win', () => {
    expect(reviewTimes(settings(3))).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
    const long = reviewTimes(settings(30));
    expect(long.length).toBeLessThanOrEqual(24);
    expect(Math.abs(long[1] - 1.25)).toBeLessThanOrEqual(1 / 30); // 30 s / 24, snapped to a frame
    expect(reviewTimes(settings(30), { every: 0.5 }).length).toBe(60);
    // explicit times: snapped to frames, clamped to the last frame, duplicates removed
    const t = reviewTimes(settings(4), { times: [0, 3.99, 9, 1.01] });
    expect(t).toHaveLength(3);
    expect(t[0]).toBe(0);
    expect(t[1]).toBeCloseTo(4 - 1 / 30, 9);
    expect(t[2]).toBe(1);
  });

  it('the default sheet adds the moments around each scene cut (where transition gaps hide); explicit `every` does not', () => {
    const p = { settings: { durationSec: 6, fps: 30 }, scenes: [{ start: 0 }, { start: 2.5 }, { start: 4.2 }] } as never;
    const ts = reviewTimes(p);
    for (const t of [2.4, 2.65, 4.1, 4.35]) expect(ts.some((x) => Math.abs(x - t) < 1 / 30)).toBe(true);
    expect([...ts].sort((a, b) => a - b)).toEqual(ts);
    expect(reviewTimes(p, { every: 1 })).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('an invalid project is reported (validation messages) without starting the engine', async () => {
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-review-')), 'p.motion');
    createProject(dir, { aspect: '9:16' });
    const file = path.join(dir, 'project.json');
    const p = JSON.parse(fs.readFileSync(file, 'utf8'));
    p.scenes[0].layers.push({ id: 'x', type: 'image', props: { assetId: 'nada', width: 10, height: 10 } });
    fs.writeFileSync(file, JSON.stringify(p));
    const t0 = Date.now();
    const r = await reviewProject(dir);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(r.sheet).toBeUndefined();
    expect(r.invalid.length).toBeGreaterThan(0);
    expect(formatReview(r)).toMatch(/^INVÁLIDO — corrija antes de revisar:/);
  });

  it('the report lists the issues first, then the sheet and the time it took', () => {
    const text = formatReview({
      dir: 'x', invalid: [], seconds: 4.2, times: [0, 0.5], sheet: Buffer.from(''), checks: [],
      issues: [{ rule: 'pacing', severity: 'warn', path: 'scenes[0]', time: 1.2, message: 'trecho parado de 2 s', fix: 'mova algo' }],
    }, 'Folha: x/review.png');
    expect(text.indexOf('pacing')).toBeLessThan(text.indexOf('Folha de contato'));
    expect(text).toMatch(/Folha de contato: 2 frames \(0\.00, 0\.50\)\nFolha: x\/review\.png\nrevisão em 4\.2 s$/);
  });
  it('layers that failed to draw on the sheet become layer-error errors with the layer path (QA: review said "no problems")', () => {
    const project = { scenes: [{ layers: [{ id: 'a', name: 'fundo' }] }, { layers: [{ id: 'x', name: 'outro' }, { id: 'p', name: 'qa.tarde' }] }] } as never;
    const out = layerErrorIssues(project, [{ id: 'p', message: 'render: falhou no frame 191', time: 6.3666 }, { id: 'nested', message: 'boom', time: 1 }]);
    expect(out[0]).toMatchObject({ rule: 'layer-error', severity: 'error', path: 'scenes[1].layers[1]', layer: 'qa.tarde', time: 6.37 });
    expect(out[0].message).toContain('falhou no frame 191');
    expect(out[0].message).not.toContain('render: ');
    expect(out[1]).toMatchObject({ path: 'layer nested', layer: undefined });
    expect(formatReview({ dir: '', invalid: [], issues: out, times: [], seconds: 1, checks: [] })).toContain('2 erros');
  });

  it('html-overflow: html layers of scenes and precomps are sampled at 3 moments (identical props once); problems become warnings', () => {
    const ui = comp('Tela', { width: 400, height: 800, duration: 4 }, [layer.html('<b>{{n:0}}</b>', { name: 'UI', x: 200, y: 400, width: 400, height: 800, vars: { n: 0 }, keys: { 'props.vars.n': [kf(0, 0), kf(4, 100)] } })]);
    const p = project({ name: 'h', aspect: '9:16', comps: [ui], scenes: [
      scene('a', 2, [layer.html('<i>fixo</i>', { name: 'Card', x: 540, y: 500, width: 300, height: 100 })]),
      scene('b', 3, [layer.comp(ui, { name: 'Tela', x: 540, y: 960 })]),
    ] });
    const s = htmlSamples(p);
    expect(s.filter((x) => x.path === 'scenes[0].layers[0]')).toHaveLength(1); // static props: measured once
    const inComp = s.filter((x) => x.path === 'comps[0].layers[0]');
    expect(inComp).toHaveLength(4); // 3 moments + the middle of its var change (a crossfade is half-way there)
    expect(inComp[0].time).toBeGreaterThanOrEqual(2); // the comp first shows up in scene "b"
    const issues = htmlOverflowIssues(s, [{ key: inComp[2].key, problems: [{ text: 'sem o app', kind: 'covered', where: 'div.bar' }, { text: 'sem o app', kind: 'covered', where: 'div.bar' }] }]);
    expect(issues).toEqual([expect.objectContaining({ rule: 'html-overflow', severity: 'warn', path: 'comps[0].layers[0]', layer: 'UI', message: expect.stringMatching(/"sem o app" coberto por outro elemento \(div\.bar\)/) })]);
  });

  it('html text cut by the FRAME: placed through the layer pose; must persist (2 samples); wholly off-frame is ignored; near the edge is info', () => {
    const p = project({ name: 'f', aspect: '9:16', scenes: [scene('a', 2, [
      // a screen taller than the frame, still: its top lines sit above the frame
      layer.html('<h1>oi, Ana</h1>', { name: 'Tela', x: 540, y: 900, width: 1000, height: 2000 }),
      // a card flying in from off-frame: in motion, never sampled while it crosses the edge
      layer.html('<b>Card</b>', { name: 'Card', x: 540, y: 1500, width: 400, height: 120, keys: { x: [kf(0, -400), kf(0.6, 540)] } }),
    ])] });
    const samples = htmlFrameSamples(p);
    const tela = samples.filter((x) => x.layer === 'Tela');
    expect(tela.length).toBeGreaterThanOrEqual(3);
    expect(samples.filter((x) => x.layer === 'Card').every((x) => x.time >= 0.6)).toBe(true);
    // the box maps 1:1 here: (0,0) of the box is at (40, -100)
    expect(tela[0].map(0, 0)).toEqual([40, -100]);
    const line = (y: number) => [{ text: 'oi, Ana', x: 30, y, w: 300, h: 60 }];
    const measured = (y: number, n: number) => tela.slice(0, n).map((x) => ({ key: x.key, lines: line(y) }));
    // cut at the top (y −100+60 … −100+120), in 2 samples → warn; in 1 sample → nothing
    expect(htmlFrameIssues(p, samples, measured(60, 2))).toEqual([expect.objectContaining({ rule: 'html-overflow', severity: 'warn', message: expect.stringMatching(/"oi, Ana" .*cortado pela borda do quadro \(topo\)/) })]);
    expect(htmlFrameIssues(p, samples, measured(60, 1))).toEqual([]);
    // wholly above the frame: not seen, not cut
    expect(htmlFrameIssues(p, samples, measured(0, 3))).toEqual([]);
    // inside the frame but in the 5% margin → info
    expect(htmlFrameIssues(p, samples, measured(150, 3))).toEqual([expect.objectContaining({ severity: 'info', message: expect.stringMatching(/fora da área segura \(topo/) })]);
  });

  it('html text on a device screen (phone-frame / phone-hand screenComp): cut by the rounded corner, under the camera or the thumb', () => {
    const ui = comp('App', { width: 564, height: 1204, duration: 3 }, [layer.html('<p>x</p>', { name: 'UI', x: 282, y: 602, width: 564, height: 1204 })]);
    const make = (ref: string) => project({ name: 's', aspect: '9:16', comps: [ui], scenes: [scene('a', 3, [layer.component(ref, { name: 'Celular', x: 540, y: 960, duration: 3, params: { screenComp: ui.id, still: true, ...(ref === 'phone-hand' ? { thumb: 1 } : {}) } })])] });
    // the UI box maps 1:1 onto the screen (564 × 1204, corners of 80 px)
    const lines = [
      { text: 'Olá', x: 6, y: 10, w: 120, h: 30 }, // in the top-left rounded corner
      { text: '9:41', x: 220, y: 20, w: 120, h: 30 }, // under the camera notch (top centre)
      { text: 'Saldo', x: 100, y: 600, w: 300, h: 40 }, // reads whole
      { text: 'Pagar', x: 380, y: 850, w: 180, h: 40 }, // where the phone-hand thumb lies at thumb: 1
    ];
    const issues = (ref: string) => {
      const p = make(ref);
      const samples = htmlFrameSamples(p).filter((x) => x.screen);
      expect(samples.length).toBeGreaterThanOrEqual(2);
      return htmlFrameIssues(p, samples, samples.map((x) => ({ key: x.key, lines }))).map((i) => i.message);
    };
    const frame = issues('phone-frame');
    expect(frame).toEqual([expect.stringMatching(/"Olá" na tela de "Celular" cortado pelo canto arredondado/), expect.stringMatching(/"9:41" .*coberto por "câmera"/)]);
    expect(issues('phone-hand')).toEqual([...frame, expect.stringMatching(/"Pagar" .*coberto por "mão \(polegar\)"/)]);
  });
});

