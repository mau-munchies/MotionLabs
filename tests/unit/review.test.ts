import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createProject } from '../../src/node/io';
import { formatReview, layerErrorIssues, reviewProject, reviewTimes } from '../../src/node/review';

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
      dir: 'x', invalid: [], seconds: 4.2, times: [0, 0.5], sheet: Buffer.from(''),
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
    expect(formatReview({ dir: '', invalid: [], issues: out, times: [], seconds: 1 })).toContain('2 erros');
  });
});
