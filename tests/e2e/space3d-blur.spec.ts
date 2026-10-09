import { expect, test, type Page } from '@playwright/test';
import { kf, layer, project, scene } from '../../src/sdk';
import type { Project } from '../../src/model/schema';

async function prepare(page: Page, p: Project) {
  await page.evaluate(async p => {
    const w = window as unknown as { __project: Project; __prepare: (p: Project, dir: string) => Promise<void> };
    w.__project = p;
    await w.__prepare(p, '');
  }, JSON.parse(JSON.stringify(p)));
}
const pixels = async (page: Page, t: number) => Buffer.from(await page.evaluate(t =>
  (window as unknown as { __renderPixels: (t: number) => Promise<string> }).__renderPixels(t), t), 'base64');
function fixture() {
  return project({ name: 'blur', width: 320, height: 180, fps: 30, background: '#000000', shutterAngle: 360, motionBlurSamples: 4,
    scenes: [scene('s', 2, [
      layer.null({ id: 'g', x: 160, y: 90, keys: { rotationY: [kf(0, -70), kf(2, 70)], z: [kf(0, 900), kf(1.4, 900), kf(1.6, -200), kf(2, -200)] } }),
      layer.rect({ parent: 'g', x: 0, y: 0, width: 140, height: 100, color: '#ffffff', motionBlur: true }),
    ])] });
}

test('3D blur averages projected samples, follows parent transforms and is seek deterministic', async ({ page }) => {
  await page.goto('/render.html');
  await page.waitForFunction(() => !!(window as unknown as { __renderReady: boolean }).__renderReady);
  const p = fixture();
  await prepare(page, p);
  const t = 1.5;
  const blurred = await pixels(page, t);
  await pixels(page, 0.2);
  expect((await pixels(page, t)).equals(blurred)).toBe(true);
  p.scenes[0].layers[1].motionBlur = false;
  await prepare(page, p);
  const sharp = await pixels(page, t);
  expect(sharp.equals(blurred)).toBe(false);
  const samples: Buffer[] = [];
  for (let i = 0; i < 4; i++) samples.push(await pixels(page, t + ((i + 0.5) / 4 - 0.5) / 30));
  let worst = 0;
  for (let k = 0; k < sharp.length; k++) worst = Math.max(worst, Math.abs(blurred[k] - Math.round(samples.reduce((s, p) => s + p[k], 0) / 4)));
  expect(worst).toBeLessThanOrEqual(2);

  // Parent depth/rotation is detected by automatic blur; explicit false wins.
  p.settings.autoMotionBlur = true;
  delete p.scenes[0].layers[1].motionBlur;
  await prepare(page, p);
  expect((await pixels(page, t)).equals(blurred)).toBe(true);
  p.scenes[0].layers[1].motionBlur = false;
  await prepare(page, p);
  expect((await pixels(page, t)).equals(sharp)).toBe(true);

  p.settings.shutterAngle = 0;
  p.scenes[0].layers[1].motionBlur = true;
  await prepare(page, p);
  expect((await pixels(page, t)).equals(sharp)).toBe(true);
});

test('3D HTML blur loads all sampled vars and respects camera blur and opt-out', async ({ page }) => {
  await page.goto('/render.html');
  await page.waitForFunction(() => !!(window as unknown as { __renderReady: boolean }).__renderReady);
  const p = project({ name: 'html blur', width: 320, height: 180, fps: 30, background: '#000000', shutterAngle: 360, motionBlurSamples: 4,
    scenes: [scene('s', 2, [
      layer.html('<div></div>', { x: 160, y: 90, rotationY: 25, width: 120, height: 80,
        css: 'div{height:80px;width:calc(var(--p) * 1px);background:white}', vars: { p: 0 }, keys: { 'props.vars.p': [kf(0, 0), kf(2, 120)] } }),
      layer.camera({ x: 160, y: 90, motionBlur: true, keys: { x: [kf(0, -200), kf(2, 500)] } }),
    ])] });
  await prepare(page, p);
  const a = await pixels(page, 1);
  await pixels(page, 0.5);
  expect((await pixels(page, 1)).equals(a)).toBe(true);
  expect(a.some((v, i) => i % 4 !== 3 && v > 0)).toBe(true);
  p.scenes[0].layers[0].motionBlur = false;
  await prepare(page, p);
  expect((await pixels(page, 1)).equals(a)).toBe(false);
});

test('3D add blends projected pixels in linear light, including with blur enabled', async ({ page }) => {
  await page.goto('/render.html');
  await page.waitForFunction(() => !!(window as unknown as { __renderReady: boolean }).__renderReady);
  const p = project({ name: 'add', width: 160, height: 100, background: '#808080', scenes: [scene('s', 1, [
    layer.rect({ x: 80, y: 50, width: 80, height: 60, rotationY: 20, color: '#808080', blend: 'add' }),
  ])] });
  await prepare(page, p);
  const a = await pixels(page, 0.5);
  expect(a[(50 * 160 + 80) * 4]).toBeGreaterThan(170);
  expect(a[(50 * 160 + 80) * 4]).toBeLessThan(180);
  p.scenes[0].layers[0].motionBlur = true;
  await prepare(page, p);
  expect((await pixels(page, 0.5)).equals(a)).toBe(true);
});
