// Determinism guard: every 2D canvas on the render path is a CPU canvas (willReadFrequently). A GPU-accelerated one —
// even an offscreen texture buffer — changed how large glyphs rasterize on the CPU export canvas and made frames
// differ by ±1 between runs (cofrinho: the grain's OffscreenCanvas next to a big counter). Vitest runs in node and
// cannot see the GPU, so this checks the source; projects/cofrinho-depoimento.motion covers it in the regress.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DIRS = ['src/render', 'src/procedural', 'src/render-page', 'src/components', 'src/vector', 'src/model'];

const files = (dir: string): string[] =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : [],
  );

describe('render path uses CPU canvases only', () => {
  it("every getContext('2d') passes { willReadFrequently: true }", () => {
    const bad: string[] = [];
    for (const f of DIRS.filter((d) => fs.existsSync(path.join(ROOT, d))).flatMap(files)) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      for (const m of src.matchAll(/getContext\(\s*['"]2d['"]\s*(,[^)]*)?\)/g))
        if (!/willReadFrequently:\s*true/.test(m[1] ?? '')) bad.push(`${f.replace(/\\/g, '/')}:${src.slice(0, m.index).split('\n').length}`);
    }
    expect(bad).toEqual([]);
  });
});
