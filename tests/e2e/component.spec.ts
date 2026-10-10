import { projectMenu } from './studioNavigation';
import { answerDialogs } from './answerDialogs';
import { expect, test, type Page } from '@playwright/test';

type L = { id: string; type: string; name: string; keyframes: Record<string, unknown[]>; props: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
const st = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => unknown } }).__editor.getState()))) as Promise<{ project: { scenes: { layers: L[] }[] }; dirty: boolean }>;
const hash = (page: Page) =>
  page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 53) h = (h * 31 + d[i]) | 0;
    return h;
  });
const pixels = (page: Page) =>
  page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => Array.from(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.filter((_, i) => i % 4 !== 3)));
/** mean absolute difference per channel against an earlier capture */
const meanDiff = async (page: Page, ref: number[]) => {
  const now = await pixels(page);
  let sum = 0;
  for (let i = 0; i < ref.length; i++) sum += Math.abs(ref[i] - now[i]);
  return sum / ref.length;
};
const setTime = (page: Page, t: number) =>
  page.evaluate((t) => (window as unknown as { __editor: { getState: () => { setTime: (t: number) => void } } }).__editor.getState().setTime(t), t);

test('component layer: add, edit params, keyframe a color, switch component; save → reopen', async ({ page }) => {
  const NAME = `cmp-${Date.now()}`;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await answerDialogs(page, { prompt: NAME });
  await page.goto('/');
  await page.getByTestId('add-component').click();
  let layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.type).toBe('component');
  expect(layer.props.ref).toBe('lower-third');
  expect(layer.props.params.name).toBe('Seu Nome');
  expect(layer.props.width).toBe(900);

  // editing the text param changes the pixels
  await setTime(page, 2);
  await page.waitForTimeout(150);
  const before = await hash(page);
  await page.getByLabel('Nome', { exact: true }).last().fill('Mau Lima');
  await page.waitForTimeout(150);
  expect(await hash(page)).not.toBe(before);
  expect((await st(page)).project.scenes[0].layers[0].props.params.name).toBe('Mau Lima');

  // a color param is keyframeable
  await page.getByTestId('kf-toggle-props.params.accent').click();
  layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.keyframes['props.params.accent']).toHaveLength(1);

  // switching resets params and size to the new component's
  await page.getByTestId('component-ref').selectOption('stat-counter');
  layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.props.params.value).toBe(98);
  expect(layer.props.width).toBe(600);
  expect(layer.name).toBe('stat-counter');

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

test('make a component from a selection: texts/colors become params, the frame does not change', async ({ page }) => {
  await answerDialogs(page, { prompt: 'cartao' });
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  const ids = (await st(page)).project.scenes[0].layers.map((l) => l.id);
  await page.evaluate((ids) => (window as unknown as { __editor: { getState: () => { selectLayers: (i: string[]) => void } } }).__editor.getState().selectLayers(ids), ids);
  await setTime(page, 1);
  await page.waitForTimeout(150);
  const before = await hash(page);
  const beforePx = await pixels(page);
  await page.getByTestId('make-component').click();
  await expect(page.getByTestId('app-dialog')).toHaveCount(0);
  await expect.poll(async () => (await st(page)).project.scenes[0].layers[0].type).toBe('component');
  const s = await st(page);
  const p = s.project as unknown as { components: { name: string; params: Record<string, { type: string }> }[]; scenes: { layers: L[] }[] };
  expect(p.components[0].name).toBe('cartao');
  // a tight canvas around the selection, not the whole frame
  expect((p.components[0] as unknown as { width: number }).width).toBeLessThan(1920);
  expect(Object.keys(p.components[0].params)).toEqual(expect.arrayContaining(['texto1', 'cor1']));
  expect(p.scenes[0].layers).toHaveLength(1);
  expect(p.scenes[0].layers[0].type).toBe('component');
  await page.waitForTimeout(150);
  // drawn through the instance's buffer: same picture up to resampling at the edges
  expect(await meanDiff(page, beforePx)).toBeLessThan(1.5);
  // editing the text param changes the picture
  const content = (p.scenes[0].layers[0].props.params as Record<string, string>).texto1;
  await page.locator(`input[value="${content}"]`).first().fill('Outro texto');
  await page.waitForTimeout(150);
  expect(await hash(page)).not.toBe(before);
});
