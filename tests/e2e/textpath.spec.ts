import { projectMenu } from './studioNavigation';
import { answerDialogs } from './answerDialogs';
import { expect, test, type Page } from '@playwright/test';

type L = { id: string; type: string; keyframes: Record<string, unknown[]>; props: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
const st = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => unknown } }).__editor.getState()))) as Promise<{ project: { scenes: { layers: L[] }[] }; dirty: boolean }>;
const hash = (page: Page) =>
  page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 53) h = (h * 31 + d[i]) | 0;
    return h;
  });

test('text on a path: pick a curve, keyframe the offset, back to straight; save → reopen', async ({ page }) => {
  const NAME = `tp-${Date.now()}`;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await answerDialogs(page, { prompt: NAME });
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  await page.waitForTimeout(150);
  const straight = await hash(page);

  await page.getByTestId('textpath-arc').click();
  let layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.props.onPath.path.vertices.length).toBeGreaterThan(1);
  expect(layer.props.onPath.align).toBe('center');
  await page.waitForTimeout(150);
  const arc = await hash(page);
  expect(arc).not.toBe(straight);

  // the offset is keyframeable and moves the letters
  await page.getByTestId('kf-toggle-props.onPath.offset').click();
  await page.getByTestId('prop-props.onPath.offset').fill('120');
  await page.getByTestId('prop-props.onPath.offset').press('Enter');
  layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.keyframes['props.onPath.offset']).toHaveLength(1);
  await page.waitForTimeout(150);
  expect(await hash(page)).not.toBe(arc);

  // circle, then straight again: the path and its keyframes go away
  await page.getByTestId('textpath-circle').click();
  expect((await st(page)).project.scenes[0].layers[0].props.onPath.path.closed).toBe(true);
  await page.getByRole('button', { name: 'Reto (sem caminho)' }).click();
  layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.props.onPath).toBeNull();
  expect(layer.keyframes['props.onPath.offset']).toBeUndefined();

  await page.getByTestId('textpath-wave').click();
  await page.getByTestId('save').click();
  await expect.poll(async () => (await st(page)).dirty).toBe(false);
  const saved = (await st(page)).project;
  await page.reload();
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(NAME) }).click();
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);
  expect((await st(page)).project.scenes).toEqual(saved.scenes);
  expect(errors).toEqual([]);
});
