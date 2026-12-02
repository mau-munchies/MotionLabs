// The curated starting projects (scripts/templates.ts → examples/projects) stay valid and lint-clean, pace included.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readProject } from '../../src/node/io';
import { lintProject } from '../../src/node/lint';

const DIR = path.resolve('examples/projects');
const list = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((d) => d.endsWith('.motion')) : [];

describe('curated templates (examples/projects)', () => {
  it('there are 8+ templates, vertical first, with neutral copy', () => {
    expect(list.length).toBeGreaterThanOrEqual(8);
    const vertical = list.filter((d) => !/-(quadrado|retrato|horizontal)\.motion$/.test(d));
    expect(vertical.length).toBeGreaterThanOrEqual(8);
    for (const d of list) {
      const text = fs.readFileSync(path.join(DIR, d, 'project.json'), 'utf8');
      expect(text, d).not.toMatch(/Miss Coco|misscoco|motionlabs\.app/i);
    }
  });

  it.each(list)('%s validates and lints without warnings (pacing and empty frames included)', (d) => {
    const p = readProject(path.join(DIR, d));
    const warns = lintProject(p, { rules: { 'film-silent': false } }).filter((i) => i.severity === 'warn').map((i) => `${i.rule} ${i.path}: ${i.message}`);
    expect(warns).toEqual([]);
  }, 60_000);
});
