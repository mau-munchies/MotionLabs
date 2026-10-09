import { expect, test, type Page } from '@playwright/test';
import { ease, kf, layer, project, scene } from '../../src/sdk';

/** a 3D plane, an html layer animated by vars and an html layer inside a 3D group */
function fixture() {
  const css = '.w{position:absolute;inset:0;background:#15161b;border-radius:20px}.bar{position:absolute;left:30px;top:80px;height:30px;width:calc(var(--p) * 3px);background:#3ec5ff}'
    + '.n{position:absolute;left:30px;top:20px;font:700 32px Inter;color:#fff}';
  return project({ name: 'space3d-html', width: 1280, height: 720, fps: 30, background: '#000000', scenes: [scene('s', 2, [
    layer.rect({ name: 'plano', x: 320, y: 360, width: 400, height: 300, color: '#3b4bd8', rotationY: -35, keys: { z: [kf(0, 600, ease.expoOut), kf(2, 0)] } }),
    layer.html('<div class="w"><div class="n">{{p:0}}%</div><div class="bar"></div></div>', { name: 'html', x: 900, y: 250, width: 360, height: 140, css,
      vars: { p: 0 }, keys: { 'props.vars.p': [kf(0, 0), kf(2, 100)] } }),
    layer.null({ id: 'g', name: 'grupo', x: 900, y: 520, rotationX: 25 }),
    layer.html('<div class="w"><div class="n">3D</div></div>', { name: 'html 3d', parent: 'g', x: 0, y: 0, width: 360, height: 140, css, vars: { p: 50 } }),
  ])] });
}

async function open(page: Page) {
  await page.goto('/render.html');
  await page.waitForFunction(() => (window as unknown as { __renderReady?: boolean }).__renderReady);
  await page.evaluate(async (p) => {
    const w = window as unknown as { __project: unknown; __prepare: (p: unknown, dir: string) => Promise<void> };
    w.__project = p;
    await w.__prepare(p, '');
  }, JSON.parse(JSON.stringify(fixture())));
}
const pixels = async (page: Page, t: number) =>
  Buffer.from(await page.evaluate((t) => (window as unknown as { __renderPixels: (t: number) => Promise<string> }).__renderPixels(t), t), 'base64');
/** mean brightness of a region (x0..x1, y0..y1) of a 1280×720 RGBA frame */
const mean = (px: Buffer, x0: number, y0: number, x1: number, y1: number) => {
  let s = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * 1280 + x) * 4; s += px[o] + px[o + 1] + px[o + 2]; n++; }
  return s / n / 3;
};

test('3D planes and html layers: deterministic, animated by vars, drawn in perspective', async ({ page }) => {
  await open(page);
  const a = await pixels(page, 1);
  await pixels(page, 0.3);
  const b = await pixels(page, 1);
  expect(a.equals(b)).toBe(true); // same time → same pixels, html rasters included

  // the html progress bar (cyan, starts at x≈750) grows with props.vars.p
  const early = await pixels(page, 0.2), late = await pixels(page, 1.9);
  expect(mean(late, 760, 255, 960, 270)).toBeGreaterThan(mean(early, 760, 255, 960, 270) + 30);

  // the 3D plane is drawn (blue) and narrower than its flat width (turned 35°)
  const blueCols = (px: Buffer) => {
    let c = 0;
    for (let x = 0; x < 700; x++) { const o = (360 * 1280 + x) * 4; if (px[o + 2] > 150 && px[o] < 120) c++; }
    return c;
  };
  const w = blueCols(late);
  expect(w).toBeGreaterThan(150);
  expect(w).toBeLessThan(400);

  // the html layer inside the tilted group is drawn (not blank) around its position
  expect(mean(late, 760, 470, 1040, 570)).toBeGreaterThan(8);
});
