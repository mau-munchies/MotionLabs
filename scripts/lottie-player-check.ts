/**
 * Lottie export vs a real player: exports each project (fonts/images embedded), plays it in lottie-web (loaded from
 * cdnjs — needs network) and compares every 20th frame with our renderer (PSNR + PNGs of both side by side).
 *   node bin/motionlabs.mjs run scripts/lottie-player-check.ts <out-dir> [svg|canvas] <project.motion>...
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { readProject } from '../src/node/io';
import { startEngine, stopEngine } from '../src/node/engine';

const [outDir, renderer = 'svg', ...dirs] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const engine = await startEngine();
const browser = await chromium.launch({ channel: 'chrome' });
type W = { __prepare: (p: unknown, d: string) => Promise<void>; __project: unknown; __renderPixels: (t: number) => Promise<string> };
try {
  for (const d of dirs) {
    const dir = path.resolve(d);
    const name = path.basename(dir).replace(/\.motion$/, '');
    const project = readProject(dir);
    const json = JSON.parse(fs.readFileSync((await import('../src/node/lottieExport')).exportLottie(dir, path.join(outDir, `${name}.json`)).outPath, 'utf8'));
    const { width, height, fps, durationSec } = project.settings;
    const frames: number[] = [];
    for (let f = 0; f < Math.round(durationSec * fps); f += 20) frames.push(f);
    // ours
    const ours = await browser.newPage();
    await ours.goto(`${engine.baseUrl}/render.html`);
    await ours.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady === true);
    await ours.evaluate(async ({ p, dir }) => {
      const w = window as unknown as W;
      w.__project = p;
      await w.__prepare(p, dir);
    }, { p: project, dir });
    // lottie-web
    const lp = await browser.newPage({ viewport: { width, height } });
    await lp.setContent(`<html><body style="margin:0;background:#000"><div id="a" style="width:${width}px;height:${height}px"></div></body></html>`);
    await lp.addScriptTag({ url: 'https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie.min.js' });
    await lp.evaluate(({ data, renderer }) => {
      const w = window as unknown as { lottie: { loadAnimation: (o: unknown) => unknown }; anim: unknown };
      w.anim = w.lottie.loadAnimation({ container: document.getElementById('a'), renderer, loop: false, autoplay: false, animationData: data });
    }, { data: json, renderer });
    await lp.waitForFunction(() => (window as any).anim?.isLoaded === true, null, { timeout: 30000 });
    await lp.evaluate(() => document.fonts.ready);
    await lp.waitForTimeout(500);
    const rows: string[] = [];
    for (const f of frames) {
      await lp.evaluate((f) => (window as unknown as { anim: { goToAndStop: (f: number, isFrame: boolean) => void } }).anim.goToAndStop(f, true), f);
      await lp.waitForTimeout(50);
      const shot = await lp.screenshot({ type: 'png' });
      fs.writeFileSync(path.join(outDir, `${name}-lottieweb-${f}.png`), shot);
      // our frame as PNG via a canvas in the page
      const b64 = await ours.evaluate(async (t) => (window as unknown as W).__renderPixels(t), f / fps);
      const raw = Buffer.from(b64, 'base64');
      const png = await lp.evaluate(async ({ b64, w, h }) => {
        const bin = atob(b64);
        const u = new Uint8ClampedArray(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d')!.putImageData(new ImageData(u, w, h), 0, 0);
        return c.toDataURL('image/png');
      }, { b64, w: width, h: height });
      fs.writeFileSync(path.join(outDir, `${name}-ours-${f}.png`), Buffer.from(png.split(',')[1], 'base64'));
      // pixel diff: decode the screenshot in the page too
      const stat = await lp.evaluate(async ({ shot, ours, w, h }) => {
        const [a, b] = await Promise.all([shot, ours].map((src) => new Promise<HTMLImageElement>((res) => { const i = new Image(); i.onload = () => res(i); i.src = src; })));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(a, 0, 0); const pa = g.getImageData(0, 0, w, h).data;
        g.clearRect(0, 0, w, h); g.drawImage(b, 0, 0); const pb = g.getImageData(0, 0, w, h).data;
        let se = 0; let n = 0;
        for (let i = 0; i < pa.length; i++) { if (i % 4 === 3) continue; const e = pa[i] - pb[i]; se += e * e; n++; }
        return 10 * Math.log10((255 * 255) / Math.max(1e-9, se / n));
      }, { shot: `data:image/png;base64,${shot.toString('base64')}`, ours: png, w: width, h: height });
      rows.push(`  f${f}: PSNR ${stat.toFixed(1)} dB`);
      void raw;
    }
    console.log(`== ${name} (${renderer})\n${rows.join('\n')}`);
    await lp.close();
    await ours.close();
  }
} finally {
  await browser.close();
  await stopEngine();
}
