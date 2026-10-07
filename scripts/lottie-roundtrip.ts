/**
 * Lottie export check: project → Lottie (projectToLottie) → back (lottieToScene) → render both and compare pixels.
 * Prints PSNR / mean abs diff per sampled frame, what did not map, and writes contact sheets (original / round trip).
 *   node bin/motionlabs.mjs run scripts/lottie-roundtrip.ts <out-dir> <project.motion>...
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { projectToLottie } from '../src/export/lottie';
import { readProject } from '../src/node/io';
import { lottieToScene } from '../src/node/lottieImport';
import { startEngine, stopEngine } from '../src/node/engine';
import type { Project } from '../src/model/schema';

const [outDir, ...dirs] = process.argv.slice(2);
if (!outDir || !dirs.length) throw new Error('uso: lottie-roundtrip.ts <out-dir> <project.motion>...');
fs.mkdirSync(outDir, { recursive: true });

type W = { __prepare: (p: unknown, d: string) => Promise<void>; __project: unknown; __renderPixels: (t: number) => Promise<string>; __sheet: (t: number[], c: number, w: number) => Promise<string> };

const engine = await startEngine();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const d of dirs) {
    const dir = path.resolve(d);
    const name = path.basename(dir).replace(/\.motion$/, '');
    const original = readProject(dir);
    const lot = projectToLottie(original);
    fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(lot.json));
    const back = lottieToScene(lot.json, { name: 'round trip' });
    // the Lottie background solid is already a layer: keep the project background so a missing solid shows up
    const rt: Project = { ...original, scenes: [{ ...back.scene, start: 0 }], comps: back.comps };
    rt.settings = { ...original.settings, durationSec: back.scene.duration };
    const page = await browser.newPage();
    await page.goto(`${engine.baseUrl}/render.html`);
    await page.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady === true);
    const { fps, durationSec, width, height } = original.settings;
    const times: number[] = [];
    for (let f = 0; f < Math.round(durationSec * fps); f += 15) times.push(f / fps);
    const grab = async (p: Project) => {
      await page.evaluate(async ({ p, dir }) => {
        const w = window as unknown as W;
        w.__project = p;
        await w.__prepare(p, dir);
      }, { p, dir });
      const px: Buffer[] = [];
      for (const t of times) px.push(Buffer.from(await page.evaluate((t) => (window as unknown as W).__renderPixels(t), t), 'base64'));
      const sheet = await page.evaluate(({ times }) => (window as unknown as W).__sheet(times, 6, 180), { times });
      return { px, sheet: Buffer.from(sheet.slice(sheet.indexOf(',') + 1), 'base64') };
    };
    const a = await grab(original);
    const b = await grab(rt);
    fs.writeFileSync(path.join(outDir, `${name}-original.png`), a.sheet);
    fs.writeFileSync(path.join(outDir, `${name}-roundtrip.png`), b.sheet);
    const rows = times.map((t, i) => {
      let se = 0;
      let ad = 0;
      const x = a.px[i];
      const y = b.px[i];
      for (let k = 0; k < x.length; k++) {
        if (k % 4 === 3) continue;
        const e = x[k] - y[k];
        se += e * e;
        ad += Math.abs(e);
      }
      const n = (x.length / 4) * 3;
      const psnr = se === 0 ? Infinity : 10 * Math.log10((255 * 255) / (se / n));
      return { t, psnr, mad: ad / n };
    });
    const worst = Math.min(...rows.map((r) => r.psnr));
    console.log(`\n== ${name} (${width}×${height}) · ${lot.stats.layers} camadas · ${lot.stats.baked} assadas · ${lot.stats.skipped} sem equivalente`);
    console.log(rows.map((r) => `  t=${r.t.toFixed(2)}s  PSNR ${r.psnr === Infinity ? '∞' : r.psnr.toFixed(1)} dB  dif. média ${r.mad.toFixed(2)}`).join('\n'));
    console.log(`  pior PSNR: ${worst === Infinity ? '∞' : worst.toFixed(1)} dB`);
    if (lot.warnings.length) console.log(`  não mapeou:\n${lot.warnings.map((w) => `    - ${w}`).join('\n')}`);
    if (back.warnings.length) console.log(`  (na volta, o importador avisou:)\n${back.warnings.map((w) => `    · ${w}`).join('\n')}`);
    await page.close();
  }
} finally {
  await browser.close();
  await stopEngine();
}
