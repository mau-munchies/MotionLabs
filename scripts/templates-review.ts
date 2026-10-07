/**
 * Visual review of the curated templates (examples/projects): for each one, the same one-call review agents use
 * (validate + lint + contact sheet, optionally the pixel lint) → examples/out/templates-review/<id>.png + summary.md.
 *   node bin/motionlabs.mjs run scripts/templates-review.ts [id…] [-- --pixels]
 */
import fs from 'node:fs';
import path from 'node:path';
import { stopEngine } from '../src/node/engine';
import { formatReview, reviewProject } from '../src/node/review';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'examples', 'projects');
const OUT = path.join(ROOT, 'examples', 'out', 'templates-review');

const args = process.argv.slice(2);
const pixels = args.includes('--pixels');
const only = args.filter((a) => !a.startsWith('--'));
const list = fs.readdirSync(SRC).filter((d) => d.endsWith('.motion') && (!only.length || only.some((o) => d.startsWith(o))));
fs.mkdirSync(OUT, { recursive: true });

const md = [`# Revisão dos modelos — ${new Date().toISOString()}`, '', `${list.length} modelos${pixels ? ' · com lint de pixels' : ''}. Folhas: um frame a cada 0,5 s (até ~24).`, ''];
let warned = 0;
const t0 = Date.now();
try {
  for (const d of list) {
    const id = d.replace(/\.motion$/, '');
    const r = await reviewProject(path.join(SRC, d), { pixels, width: 200 });
    const png = path.join(OUT, `${id}.png`);
    if (r.sheet) fs.writeFileSync(png, r.sheet);
    const warns = r.issues.filter((i) => i.severity !== 'info').length;
    if (warns || r.invalid.length) warned++;
    console.log(`${warns || r.invalid.length ? '✗' : '✓'} ${id} · ${r.times.length} frames · ${r.seconds.toFixed(1)} s${warns ? ` · ${warns} aviso(s)` : ''}`);
    md.push(`## ${id}`, '', `![${id}](${id}.png)`, '', '```', formatReview(r, undefined, true), '```', '');
  }
} finally {
  await stopEngine();
}
fs.writeFileSync(path.join(OUT, 'summary.md'), md.join('\n'));
console.log(`\n${list.length - warned}/${list.length} sem avisos · ${Math.round((Date.now() - t0) / 1000)} s · ${path.join(OUT, 'summary.md')}`);
process.exitCode = warned ? 1 : 0;
