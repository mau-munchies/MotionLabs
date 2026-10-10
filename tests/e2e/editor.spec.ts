import { projectMenu } from './studioNavigation';
import { answerDialogs } from './answerDialogs';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

type AnyState = {
  project: { name: string; scenes: { layers: { id: string; keyframes: Record<string, { time: number; value: number | string }[]> }[] }[] };
  savedDir: string | null;
  dirty: boolean;
  time: number;
};

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __editor: { getState: () => unknown } }).__editor.getState() as AnyState;
    return JSON.parse(JSON.stringify({ project: s.project, savedDir: s.savedDir, dirty: s.dirty, time: s.time })) as AnyState;
  });

const firstLayer = async (page: Page) => (await state(page)).project.scenes[0].layers[0];
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

test('edit → keyframes → undo/redo → save → reload → open', async ({ page }, testInfo) => {
  const NAME = `e2e-${Date.now()}`;
  await answerDialogs(page, { prompt: NAME });
  await page.goto('/');

  // import a fixture image → becomes a selected layer
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]);
  await chooser.setFiles(path.resolve('tests/fixtures/test-image.png'));
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);
  await expect(page.getByTestId('properties')).toBeVisible();

  // keyframes on x and opacity at t=0
  await page.getByTestId('kf-toggle-x').click();
  await page.getByTestId('kf-toggle-opacity').click();

  // playhead to 1s (Shift+→ = 10 frames)
  await blur(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByTestId('timecode')).toContainText('00:01.00');

  // change values at 1s → second keyframes
  await page.getByTestId('prop-x').fill('1400');
  await page.getByTestId('prop-x').press('Enter');
  await page.getByTestId('prop-opacity').fill('0.2');
  await page.getByTestId('prop-opacity').press('Enter');
  let layer = await firstLayer(page);
  expect(layer.keyframes.x.map((k) => [k.time, k.value])).toEqual([[0, 960], [1, 1400]]);
  expect(layer.keyframes.opacity.map((k) => [k.time, k.value])).toEqual([[0, 1], [1, 0.2]]);

  // move the second x keyframe later in time by dragging its diamond
  const kfs = page.locator('[data-testid^="kf-x-"]');
  await expect(kfs).toHaveCount(2);
  const b0 = (await kfs.nth(0).boundingBox())!;
  const b1 = (await kfs.nth(1).boundingBox())!;
  await page.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(b1.x + b1.width / 2 + i * 10, b1.y + b1.height / 2);
  await page.mouse.up();
  layer = await firstLayer(page);
  const moved = layer.keyframes.x[1].time;
  expect(moved).toBeGreaterThan(1.2);

  // scrub to the midpoint between the two keyframes on the ruler
  const ruler = (await page.getByTestId('ruler').boundingBox())!;
  const x0 = b0.x + b0.width / 2;
  const x1 = (await kfs.nth(1).boundingBox())!;
  const midX = (x0 + x1.x + x1.width / 2) / 2;
  await page.mouse.click(midX, ruler.y + ruler.height / 2);
  const t = (await state(page)).time;
  expect(Math.abs(t - moved / 2)).toBeLessThan(0.1);
  const xMid = Number(await page.getByTestId('prop-x').inputValue());
  expect(xMid).toBeGreaterThan(960);
  expect(xMid).toBeLessThan(1400);
  await page.getByTestId('preview-canvas').screenshot({ path: testInfo.outputPath('midpoint.png') });

  // undo the keyframe move → time reverts; redo → back
  await blur(page);
  await page.keyboard.press('Control+z');
  expect((await firstLayer(page)).keyframes.x[1].time).toBeCloseTo(1, 6);
  await page.keyboard.press('Control+Shift+z');
  expect((await firstLayer(page)).keyframes.x[1].time).toBeCloseTo(moved, 6);

  // save (prompt answered by the dialog handler)
  await page.getByTestId('save').click();
  await expect.poll(async () => (await state(page)).dirty).toBe(false);
  const saved = await state(page);
  expect(saved.savedDir).toBeTruthy();
  expect(saved.project.name).toBe(NAME);

  // reload the app → empty project, then open the saved one
  await page.reload();
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(0);
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(NAME) }).click();
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);

  const reopened = await state(page);
  // deep compare: scenes, layers, keyframes, settings, asset refs
  expect(reopened.project).toEqual(saved.project);
  const onDisk = JSON.parse(fs.readFileSync(path.join(saved.savedDir!, 'project.json'), 'utf8'));
  expect(onDisk).toEqual(saved.project);

  // asset loads (thumbnail decoded, no "missing" badge)
  const thumb = page.locator('.assets img.thumb').first();
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('.badge-missing')).toHaveCount(0);
});
