import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { layer, project, scene, kf } from '../../src/sdk';
import type { EditorState } from '../../src/state/store';
import { projectMenu } from './studioNavigation';

test('header stays on one 44px row (48 on phones) and project actions restore focus', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  // the running version is in the header, so a stale server is spotted at a glance
  const { version } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'package.json'), 'utf8')) as { version: string };
  await expect(page.getByTestId('build-version')).toContainText(`v${version}`);
  for (const width of [1440, 1100, 760, 390, 360]) {
    await page.setViewportSize({ width, height: 950 });
    const header = await page.locator('.topbar-main').boundingBox();
    expect(header!.height).toBe(width > 760 ? 44 : 48);
    const exportButton = await page.getByTestId('export').boundingBox();
    expect(exportButton!.x + exportButton!.width).toBeLessThanOrEqual(width);
    expect(await page.locator('.topbar-main').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await projectMenu(page, 'Configurações do projeto');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('project-menu')).toBeFocused();
});

test('creation shortcuts work on stage and stay inactive while typing or inside menus', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await page.keyboard.press('t');
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);
  await page.getByTestId('text-content').fill('tree');
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);
  await page.getByTestId('text-content').blur();
  await page.keyboard.press('r');
  await page.keyboard.press('e');
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(3);
  await page.getByRole('button', { name: 'Mais ferramentas', exact: true }).click();
  await page.keyboard.press('r');
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(3);
  await page.keyboard.press('Escape');
});

test('capture uses unsaved content, current frame and full export resolution without selection overlays', async ({ page, context, request }) => {
  const p = project({ name: 'capture-test', width: 640, height: 360, scenes: [scene('s', 2, [
    layer.rect({ id: 'box', x: 100, y: 180, width: 80, height: 60, color: '#ff0000' }),
  ])] });
  p.scenes[0].layers[0].keyframes.x = [kf(0, 100), kf(1, 400)];
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate(p => {
    const s = (window as unknown as { __editor: { getState: () => EditorState } }).__editor.getState();
    s.loadProject(p, null, null);
    s.commit(d => { d.settings.background = '#123456'; });
    s.selectLayers(['box']);
    s.setTime(1);
  }, JSON.parse(JSON.stringify(p)));
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]);
  await chooser.setFiles(path.resolve('tests/fixtures/test-image.png'));
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(2);
  const before = await page.evaluate(() => {
    const s = (window as unknown as { __editor: { getState: () => EditorState } }).__editor.getState();
    return { project: s.project, dir: s.workDir!, time: s.time, dirty: s.dirty, past: s.past.length };
  });
  const response = page.waitForResponse(r => r.url().endsWith('/api/capture') && r.request().method() === 'POST');
  await page.getByTestId('capture-frame').click();
  const captureResponse = await response;
  expect(captureResponse.ok(), await captureResponse.text()).toBe(true);
  const capture = await captureResponse.json();
  await expect(page.getByText('Quadro capturado · 640 × 360')).toBeVisible();
  expect(capture).toMatchObject({ width: 640, height: 360, frame: 30, time: 1 });
  const png = await request.get('/api/captures/' + capture.id);
  expect(png.ok()).toBe(true);
  const bytes = await png.body();
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  expect(bytes.readUInt32BE(16)).toBe(640);
  expect(bytes.readUInt32BE(20)).toBe(360);
  expect(fs.readFileSync(capture.outPath).equals(bytes)).toBe(true);
  expect(fs.existsSync(path.join(before.dir, 'project.json'))).toBe(false);
  const render = await context.newPage();
  await render.goto('/render.html');
  await render.waitForFunction(() => window.__renderReady);
  const expected = await render.evaluate(async ({ project, dir, time }) => {
    (window as unknown as { __project: unknown }).__project = project;
    await window.__prepare!(project, dir);
    return await window.__renderPixels!(time);
  }, before);
  const actual = await render.evaluate(async data => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext('2d')!; ctx.drawImage(img, 0, 0);
    return Array.from(ctx.getImageData(0, 0, img.width, img.height).data);
  }, bytes.toString('base64'));
  const expectedPixels = Buffer.from(expected, 'base64');
  expect(actual.length).toBe(expectedPixels.length);
  expect(actual.reduce((max, v, i) => Math.max(max, Math.abs(v - expectedPixels[i])), 0)).toBe(0);
  await render.close();
  expect(await page.evaluate(() => {
    const s = (window as unknown as { __editor: { getState: () => EditorState } }).__editor.getState();
    return { dirty: s.dirty, past: s.past.length, savedDir: s.savedDir, project: s.project };
  })).toEqual({ dirty: before.dirty, past: before.past, savedDir: null, project: before.project });
  const invalid = await request.post('/api/capture', { data: { project: before.project, dir: before.dir, time: 'invalid' } });
  expect(invalid.status()).toBe(400);
  expect((await request.get('/api/captures/missing')).status()).toBe(404);
});

test('rapid theme toggles preserve both requests; reduced motion changes immediately', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.getByTestId('theme-toggle').waitFor();
  await page.getByTestId('theme-toggle').evaluate((el: HTMLButtonElement) => { el.click(); el.click(); });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});
