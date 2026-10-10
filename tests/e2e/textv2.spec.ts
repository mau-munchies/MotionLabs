import { inspectorSection, projectMenu } from './studioNavigation';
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
const setTime = (page: Page, t: number) =>
  page.evaluate((t) => (window as unknown as { __editor: { getState: () => { setTime: (t: number) => void } } }).__editor.getState().setTime(t), t);

test('text v2: range selector swept by keyframes, blur/color in phases; save → reopen', async ({ page }) => {
  const NAME = `txt-${Date.now()}`;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await answerDialogs(page, { prompt: NAME });
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  await inspectorSection(page, 'Animação de texto');
  await page.getByTestId('anim-selector-only').click();
  let layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.props.animator.selector.shape).toBe('smooth');

  // keyframe the offset at 0 and 2s: the wave moves
  await setTime(page, 0);
  await page.getByTestId('kf-toggle-props.animator.selector.offset').click();
  await setTime(page, 2);
  await page.getByTestId('prop-props.animator.selector.offset').fill('100');
  await page.getByTestId('prop-props.animator.selector.offset').press('Enter');
  layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.keyframes['props.animator.selector.offset']).toHaveLength(2);
  await setTime(page, 0.5);
  await page.waitForTimeout(120);
  const a = await hash(page);
  await setTime(page, 1.2);
  await page.waitForTimeout(120);
  expect(await hash(page)).not.toBe(a);

  // add an entrance with blur and a start color
  await inspectorSection(page, 'Animação de texto');
  await page.getByRole('button', { name: '+ Entrada' }).click();
  await page.getByLabel('De desfoque').fill('0.3');
  await page.getByLabel('De desfoque').press('Enter');
  await page.getByText('Começar em outra cor').click();
  layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.props.animator.in.blur).toBeCloseTo(0.3);
  expect(layer.props.animator.in.color).toBe('#FBC751');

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
