import { projectMenu, stageTool } from './studioNavigation';
import { answerDialogs } from './answerDialogs';
import { expect, test, type Page } from '@playwright/test';

const state = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => { project: { scenes: { layers: { type: string; keyframes: Record<string, { time: number; value: number }[]>; props: { items?: { name: string }[] } }[] }[] }; dirty: boolean } } }).__editor.getState())));
const canvasHash = (page: Page) =>
  page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0;
    return h;
  });

test('vector layer: line-draw with trim keyframes, add operator, save → reopen', async ({ page }) => {
  const NAME = `vec-${Date.now()}`;
  await answerDialogs(page, { prompt: NAME });
  await page.goto('/');
  await stageTool(page, 'add-vector');
  await expect(page.getByTestId('vector-item-desenho')).toBeVisible();

  // keyframe trim end = 0 at t=0, then 100 at t=1s
  await page.getByTestId('vec-desenho-end').fill('0');
  await page.getByTestId('vec-desenho-end').press('Enter');
  await page.getByTestId('kf-toggle-props.items.desenho.end').click();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.getByTestId('vec-desenho-end').fill('100');
  await page.getByTestId('vec-desenho-end').press('Enter');
  let s = await state(page);
  const layer = s.project.scenes[0].layers.find((l: { type: string }) => l.type === 'vector');
  expect(layer.keyframes['props.items.desenho.end'].map((k: { time: number; value: number }) => [k.time, k.value])).toEqual([[0, 0], [1, 100]]);

  // the drawing grows over time
  const full = await canvasHash(page);
  await page.keyboard.press('Home');
  await page.evaluate(() => (window as unknown as { __editor: { getState: () => { setTime: (t: number) => void } } }).__editor.getState().setTime(0.5));
  await page.waitForTimeout(100);
  expect(await canvasHash(page)).not.toBe(full);

  // add a repeater operator through the panel
  await page.locator('.vector-add select').first().selectOption('repeater');
  await page.getByTestId('vector-add-root').click();
  await expect(page.getByTestId('vector-item-repeater1')).toBeVisible();

  await page.getByTestId('save').click();
  await expect.poll(async () => (await state(page)).dirty).toBe(false);
  const saved = (await state(page)).project;
  await page.reload();
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(NAME) }).click();
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);
  expect((await state(page)).project.scenes).toEqual(saved.scenes);
});
