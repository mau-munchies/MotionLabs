/**
 * Quality sheet of the motion library: applies EVERY recipe (default params) to a 9:16 test project,
 * lints it (zero warnings required) and renders a contact sheet per recipe.
 *   npx motionlabs run scripts/catalog-sheet.ts            → all recipes
 *   npx motionlabs run scripts/catalog-sheet.ts toast iris → only these
 *   npx motionlabs run scripts/catalog-sheet.ts -- --no-preview → skip the animated previews (faster)
 * Output: examples/out/catalog/<id>.png (sheet), <id>.webp (animated preview, ~2 s, 270 px; needs ffmpeg)
 * and the test projects in examples/out/catalog/projects/
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOG, type Recipe } from '../src/catalog';
import { previewProject } from '../src/catalog/preview';
import { renderStills, stopEngine } from '../src/node/engine';
import { writeProject } from '../src/node/io';
import { lintProject } from '../src/node/lint';
import type { Project } from '../src/sdk';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'examples', 'out', 'catalog');

const testProject = (r: Recipe) => previewProject(r).project;

/** Project-time window where something is animated (keyframes, text animators, cursors), so the sheet shows the motion. */
function activeWindow(p: Project): [number, number] {
  const ts: number[] = [];
  for (const sc of p.scenes)
    for (const l of sc.layers) {
      const t0 = sc.start + l.start;
      for (const list of Object.values(l.keyframes)) if (list.length > 1) ts.push(t0 + list[0].time, t0 + list[list.length - 1].time);
      if (l.type === 'text' && l.props.animator?.in) {
        const a = l.props.animator.in;
        ts.push(t0 + a.delay, t0 + a.delay + a.duration + a.stagger * l.props.content.replace(/\s/g, '').length);
      }
      if (l.type === 'cursor' && l.props.points.length) ts.push(t0 + l.props.points[0].time, t0 + (l.props.clicks.at(-1)?.time ?? 0) + 0.5);
      if (l.type === 'comp' || l.type === 'procedural' || l.type === 'component') ts.push(t0, t0 + Math.min(l.duration, 3));
    }
  const end = p.settings.durationSec - 1 / p.settings.fps;
  if (!ts.length) return [0, end];
  const a = Math.max(0, Math.min(...ts) - 0.05);
  const b = Math.min(end, Math.max(Math.max(...ts) + 0.15, a + 0.6));
  return [a, b];
}

/**
 * Animated WebP of the active window (2–3 s, 15 fps, 270 px wide). The frames come from the same sheet hook as the
 * stills (rendered at thumbnail scale, so it is fast): one row of tiles, which ffmpeg crops one per output frame.
 */
async function writePreview(id: string, dir: string, p: Project, [a, b]: [number, number]) {
  const PFPS = 15;
  const total = p.settings.durationSec;
  const len = Math.min(3, Math.max(2, b - a + 0.3), total);
  const start = Math.max(0, Math.min(a, total - len));
  const times = Array.from({ length: Math.round(len * PFPS) }, (_, i) => start + i / PFPS);
  const tw = 270;
  const th = Math.round((tw * p.settings.height) / p.settings.width);
  const { sheet } = await renderStills(dir, { times, columns: times.length, thumbWidth: tw });
  // __sheet layout: 6 px gap around tiles, 22 px label above each tile
  const strip = path.join(os.tmpdir(), `motionlabs-catalog-${id}.png`);
  fs.writeFileSync(strip, sheet);
  const out = path.join(OUT, `${id}.webp`);
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-framerate', String(PFPS), '-i', strip,
    '-vf', `crop=${tw}:${th}:6+n*${tw + 6}:28`, '-frames:v', String(times.length),
    '-c:v', 'libwebp_anim', '-loop', '0', '-quality', '72', '-compression_level', '4', out], { encoding: 'utf8' });
  fs.rmSync(strip, { force: true });
  if (r.status !== 0) throw new Error(`ffmpeg falhou na prévia de ${id}: ${r.stderr || r.error?.message}`);
}

async function main() {
  const args = process.argv.slice(2);
  const previews = !args.includes('--no-preview');
  const only = args.filter((a) => !a.startsWith('--'));
  const list = only.length ? CATALOG.filter((r) => only.includes(r.id)) : CATALOG;
  fs.mkdirSync(path.join(OUT, 'projects'), { recursive: true });
  const report: { id: string; warnings: string[] }[] = [];
  for (const r of list) {
    const p = testProject(r);
    // recipes are building blocks: pacing and empty frames are judged on whole projects
    const warnings = lintProject(p, { rules: { pacing: false, 'empty-frame': false } })
      .filter((i) => i.severity !== 'info')
      .map((i) => `${i.rule} ${i.path}${i.time !== undefined ? ` @${i.time}s` : ''}: ${i.message}`);
    const dir = path.join(OUT, 'projects', `${r.id}.motion`);
    writeProject(dir, p);
    const { fps } = p.settings;
    const [a, b] = r.preview?.window ?? activeWindow(p);
    const n = 12;
    const times = [...new Set(Array.from({ length: n }, (_, i) => Math.round((a + ((b - a) * i) / (n - 1)) * fps) / fps))];
    const sheet = await renderStills(dir, { times, columns: 6, thumbWidth: 200 });
    fs.writeFileSync(path.join(OUT, `${r.id}.png`), sheet.sheet);
    if (previews) await writePreview(r.id, dir, p, [a, b]);
    report.push({ id: r.id, warnings });
    process.stdout.write(`${warnings.length ? '✗' : '✓'} ${r.id}${warnings.length ? `\n    ${warnings.join('\n    ')}` : ''}\n`);
  }
  const bad = report.filter((x) => x.warnings.length);
  process.stdout.write(`\n${list.length} receitas · ${bad.length} com avisos de lint · sheets em ${OUT}\n`);
  await stopEngine();
  process.exit(bad.length ? 1 : 0);
}

// top-level await: `motionlabs run` stops the engine as soon as the import resolves
await main().catch(async (e) => {
  console.error(e);
  await stopEngine();
  process.exit(1);
});
