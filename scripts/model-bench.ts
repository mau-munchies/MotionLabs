/**
 * Cost of `model` layers per frame, in the export page (headless Chrome — the same code path as the export).
 * For each time: the frame with every model layer, minus the same frame with them hidden, median of N runs.
 *   node bin/motionlabs.mjs run scripts/model-bench.ts [projectDir] [--times 2,5.5,9] [--runs 5]
 */
import path from 'node:path';
import { chromium } from 'playwright';
import { RENDER_CHROME_ARGS } from '../src/node/chromeArgs';
import { readProject } from '../src/node/io';
import { startEngine, stopEngine } from '../src/node/engine';
import type { Project } from '../src/model/schema';

const args = process.argv.slice(2);
const dir = path.resolve(args.find((a) => !a.startsWith('--') && !/^[\d.,]+$/.test(a)) ?? 'projects/model-demo.motion');
const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const runs = Number(opt('--runs') ?? 5);
const project = readProject(dir);
const times = (opt('--times') ?? project.scenes.map((s) => s.start + s.duration / 2).join(',')).split(',').map(Number);
const hidden: Project = JSON.parse(JSON.stringify(project));
for (const s of hidden.scenes) for (const l of s.layers) if (l.type === 'model') l.visible = false;

const engine = await startEngine();
const browser = await chromium.launch({ channel: 'chrome', args: RENDER_CHROME_ARGS });
try {
  const page = await browser.newPage();
  await page.goto(`${engine.baseUrl}/render.html`);
  await page.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady === true);
  const timeFrame = (p: Project, t: number) => page.evaluate(async ({ p, dir, t }) => {
    const w = window as unknown as { __project: unknown; __prepare: (p: unknown, d: string) => Promise<void>; __renderPixels: (t: number) => Promise<string> };
    if (w.__project !== p) { w.__project = p; await w.__prepare(p, dir); }
    const t0 = performance.now();
    await w.__renderPixels(t);
    return performance.now() - t0;
  }, { p, dir, t });
  const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const { width, height } = project.settings;
  console.log(`${path.basename(dir)} · ${width}×${height} · mediana de ${runs} renders`);
  for (const t of times) {
    const scene = project.scenes.find((s) => t >= s.start && t < s.start + s.duration);
    const models = scene?.layers.filter((l) => l.type === 'model') ?? [];
    const tris = models.map((l) => project.assets.find((a) => a.id === (l.props as { assetId: string }).assetId)?.triangles ?? 0).reduce((a, b) => a + b, 0);
    await timeFrame(project, t); // warm-up (JIT, asset decode)
    const withM: number[] = [], without: number[] = [];
    for (let i = 0; i < runs; i++) withM.push(await timeFrame(project, t));
    await timeFrame(hidden, t);
    for (let i = 0; i < runs; i++) without.push(await timeFrame(hidden, t));
    const a = median(withM), b = median(without);
    console.log(`t=${t}s · ${models.length} modelo(s), ${tris} triângulos · quadro ${a.toFixed(0)} ms · sem modelos ${b.toFixed(0)} ms · modelos ${(a - b).toFixed(0)} ms`);
  }
} finally {
  await browser.close();
  await stopEngine();
}
