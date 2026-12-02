// v1.4 review: the contact sheet flags thumbnails that came out one flat colour, and `cuts` shoots a strip around each cut.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import { writeProject } from '../../src/node/io';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BIN = path.join(ROOT, 'bin', 'motionlabs.mjs');

test('stills: a near-uniform frame is reported with its colour; --cuts shoots a strip around the cut', async () => {
  test.setTimeout(240_000);
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-uniform-')), 'u.motion');
  writeProject(
    dir,
    project({
      name: 'u',
      aspect: '9:16',
      background: '#0f1115',
      scenes: [scene('a', 1, []), scene('b', 2, [layer.rect({ name: 'Bloco', x: 540, y: 960, width: 600, height: 600, color: '#ff5a36' })])],
    }),
  );

  const { renderStills, stopEngine } = await import('../../src/node/engine');
  try {
    const r = await renderStills(dir, { times: [0.5, 1.5] });
    expect(r.uniform).toEqual([{ time: 0.5, color: '#0f1115' }]);
  } finally {
    await stopEngine();
  }

  // CLI: --cuts around the only cut (1.0 s): -0.3 … +0.5 s every 0.1 s
  const out = JSON.parse(execFileSync(process.execPath, [BIN, 'stills', dir, path.join(path.dirname(dir), 's.png'), '--cuts', '--json'], { cwd: ROOT, encoding: 'utf8', timeout: 220_000 }));
  expect(out.times).toHaveLength(9);
  expect(out.times[0]).toBeCloseTo(0.7, 5);
  expect(out.times[8]).toBeCloseTo(1.5, 5);
  expect(out.uniform.map((u: { time: number }) => u.time).every((t: number) => t < 1)).toBe(true);
  expect(out.uniform.length).toBeGreaterThan(0);
});

test('review: checagens — vídeo não rodou sem MP4 e roda depois do render; item de motion-spec que falha aparece no texto', async () => {
  test.setTimeout(300_000);
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-checks-')), 'c.motion');
  writeProject(
    dir,
    project({
      name: 'c',
      width: 320,
      height: 180,
      fps: 15,
      background: '#0f1115',
      scenes: [scene('a', 2, [layer.rect({ name: 'Logo', x: 160, y: 90, width: 120, height: 80, color: '#ff5a36', start: 1.5, duration: 0.5 }), layer.text('Oi', { name: 'Titulo', x: 160, y: 40, size: 28 })])],
    }),
  );
  fs.writeFileSync(path.join(dir, 'motion-spec.json'), JSON.stringify({ checks: [{ id: 'logo-cedo', appearsBy: { layer: 'Logo', t: 0.5 } }] }));

  const review = () => JSON.parse(execFileSync(process.execPath, [BIN, 'review', dir, path.join(path.dirname(dir), 'r.png'), '--json'], { cwd: ROOT, encoding: 'utf8', timeout: 220_000 }));
  const human = () => execFileSync(process.execPath, [BIN, 'review', dir, path.join(path.dirname(dir), 'r.png')], { cwd: ROOT, encoding: 'utf8', timeout: 220_000 });
  const stateOf = (r: { checks: { name: string; state: string }[] }, name: string) => r.checks.find((c) => c.name === name)?.state;

  const before = review();
  expect(before.checks.find((c: { name: string }) => c.name === 'vídeo')).toMatchObject({ state: 'unverified', detail: 'sem MP4: render_video' });
  expect(stateOf(before, 'motion-spec "logo-cedo"')).toBe('fail');
  expect(stateOf(before, 'desenho')).toBe('pass');
  expect(before.memory.previous).toBeDefined();

  const text = human();
  expect(text).toContain('motion-spec "logo-cedo"');
  expect(text).toMatch(/Checagens: \d+ passa\w+, \d+ falha\w+, 1 não rodou — vídeo \(sem MP4: render_video\)/);
  expect(text).toContain('Desde a última checagem');

  execFileSync(process.execPath, [BIN, 'render', dir, '--no-check'], { cwd: ROOT, encoding: 'utf8', timeout: 220_000 });
  const after = review();
  expect(['pass', 'fail']).toContain(stateOf(after, 'vídeo'));
});
