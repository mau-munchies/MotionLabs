import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Code that runs in the editor and the render page must not import node-only modules: one stray import
 * (child_process, fs, src/node/…) blanks the render page and every export with it.
 */
const BROWSER_DIRS = ['src/model', 'src/render', 'src/render-page', 'src/procedural', 'src/components', 'src/sdk', 'src/vector', 'src/editor', 'src/state', 'src/catalog', 'src/export'];
const ROOT = path.resolve(import.meta.dirname, '../..');
/** node-side files that live next to browser code (never imported by the editor or the render page) */
const NODE_SIDE = new Set(['src/catalog/preview.ts']);

function files(dir: string): string[] {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(path.join(dir, d.name)) : /\.(ts|tsx)$/.test(d.name) ? [path.join(dir, d.name)] : [],
  );
}

describe('browser-safe modules', () => {
  it('no node-only imports in code the browser loads', () => {
    const bad: string[] = [];
    for (const f of BROWSER_DIRS.flatMap(files).filter((f) => !NODE_SIDE.has(f.split(path.sep).join('/')))) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      for (const m of src.matchAll(/^\s*import\s+(?!type\b)[^'"]*['"]([^'"]+)['"]/gm)) {
        const spec = m[1];
        if (/^node:|^(fs|path|os|child_process|worker_threads|url|crypto|http|https|net|zlib|stream)$/.test(spec) || /(^|\/)node\//.test(spec) || /\/server\//.test(spec)) bad.push(`${f}: ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
