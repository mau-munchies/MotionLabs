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
