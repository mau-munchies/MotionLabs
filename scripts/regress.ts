/**
 * Pixel regression guard: hashes rendered frames of local projects so engine changes can prove
 * that existing videos still render identically.
 *   npx motionlabs run scripts/regress.ts save   [projectDirs...]
 *   npx motionlabs run scripts/regress.ts check  [projectDirs...]
 * With project dirs, `save` only replaces THOSE projects in the baseline (the others keep their hashes) and `check`
 * only compares them — add a new fixed project without re-baselining the rest.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { RENDER_CHROME_ARGS } from '../src/node/chromeArgs';
import { readProject } from '../src/node/io';
import { startEngine, stopEngine } from '../src/node/engine';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASELINE = path.join(ROOT, 'scripts', '.regress-baseline.json');
const [mode = 'check', ...dirsArg] = process.argv.slice(2);
const dirs = dirsArg.length
  ? dirsArg
  : [
      'projects/misscoco-lancamento.motion', 'projects/misscoco-v2.motion', 'examples/out/launch-teaser.motion',
      // v2 features: compositing (effects, masks, mattes, motion blur, precomps), vector, camera, procedurals,
      // components, text v2 / on a path, audio-driven motion, an agent-made showreel and video layers
      'projects/foundation-demo.motion', 'projects/vector-demo.motion', 'projects/comp-demo.motion', 'projects/camera-demo.motion',
      'projects/procedural-demo.motion', 'projects/components-demo.motion', 'projects/text-v2-demo.motion',
      'projects/textpath-demo.motion', 'projects/audio-demo.motion', 'projects/cmp-showreel.motion', 'projects/video-demo.motion',
      // determinism: big counter text under texture.grain (a GPU canvas there made frames differ between runs)
      'projects/cofrinho-depoimento.motion', 'projects/lut-demo.motion',
      // v1.1 light: bloom, edgeGlow, sheen and the linear `add` blend (scripts/fx-light-demo.ts)
      'projects/fx-light-demo.motion',
    ].filter((d) =>
      fs.existsSync(path.join(ROOT, d, 'project.json')),
    );

async function hashes(): Promise<Record<string, string>> {
  const engine = await startEngine();
  const browser = await chromium.launch({ channel: 'chrome', args: RENDER_CHROME_ARGS });
  const out: Record<string, string> = {};
  try {
    for (const d of dirs) {
      const dir = path.resolve(ROOT, d);
      const project = readProject(dir);
      const page = await browser.newPage();
      await page.goto(`${engine.baseUrl}/render.html`);
      await page.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady === true);
      await page.evaluate(async ({ project, dir }) => {
        const w = window as unknown as { __project: unknown; __prepare: (p: unknown, d: string) => Promise<void> };
        w.__project = project;
        await w.__prepare(project, dir);
      }, { project, dir });
      const { durationSec, fps } = project.settings;
      // every 7 frames: catches motion mid-flight, not only rest poses
      for (let f = 0; f < Math.round(durationSec * fps); f += 7) {
        const b64 = await page.evaluate((t) => (window as unknown as { __renderPixels: (t: number) => Promise<string> }).__renderPixels(t), f / fps);
        out[`${d}#${f}`] = createHash('sha256').update(Buffer.from(b64, 'base64')).digest('hex').slice(0, 16);
      }
      await page.close();
    }
  } finally {
    await browser.close();
    await stopEngine();
  }
  return out;
}

const current = await hashes();
const mine = (k: string) => !dirsArg.length || dirs.includes(k.slice(0, k.lastIndexOf('#')));
if (mode === 'save') {
  // given dirs: replace only theirs, keep every other project's hashes
  const kept: Record<string, string> = dirsArg.length && fs.existsSync(BASELINE)
    ? Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as Record<string, string>).filter(([k]) => !mine(k)))
    : {};
  fs.writeFileSync(BASELINE, JSON.stringify({ ...kept, ...current }, null, 1));
  console.log(`baseline salva: ${Object.keys(current).length} frames de ${dirs.length} projetos${dirsArg.length ? ` (${Object.keys(kept).length} de outros projetos mantidos)` : ''}`);
} else {
  const base: Record<string, string> = Object.fromEntries(
    Object.entries(JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as Record<string, string>).filter(([k]) => mine(k)),
  );
  const diffs = Object.keys(base).filter((k) => current[k] !== base[k]);
  const missing = Object.keys(base).filter((k) => !(k in current));
  console.log(`${Object.keys(base).length} frames comparados · ${diffs.length} diferentes · ${missing.length} ausentes`);
  if (diffs.length) console.log('diferentes:', diffs.slice(0, 20).join(', '));
  process.exitCode = diffs.length || missing.length ? 1 : 0;
}
