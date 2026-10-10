import { projectMenu, stageTool } from './studioNavigation';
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
    return `${c.width}x${c.height}:${h}`;
  });
const setTime = (page: Page, t: number) =>
  page.evaluate((t) => (window as unknown as { __editor: { getState: () => { setTime: (t: number) => void } } }).__editor.getState().setTime(t), t);

test('procedural layer: add, switch function, reseed, keyframe a param; save → reopen', async ({ page }) => {
  const NAME = `proc-${Date.now()}`;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await answerDialogs(page, { prompt: NAME });
  await page.goto('/');
  await stageTool(page, 'add-procedural');
  let layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.type).toBe('procedural');
  expect(layer.props.fn).toBe('particles.burst');
  expect(layer.props.params.count).toBe(60); // defaults are written out

  // the burst is drawn mid-flight (visit another time first: the very first preview paint after adding a layer differs)
  await setTime(page, 1);
  await setTime(page, 0.4);
  await page.waitForTimeout(100);
  const burst = await hash(page);

  // reseed changes the pixels (exact determinism is covered by unit tests and the render page)
  await page.getByTestId('procedural-reseed').click();
  await page.waitForTimeout(100);
  expect(await hash(page)).not.toBe(burst);
  expect((await st(page)).project.scenes[0].layers[0].props.seed).not.toBe(1);

  // switch to the bar chart: params are replaced by its defaults, the name follows
  await page.getByTestId('procedural-fn').selectOption('chart.bars');
  layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.props.params.values).toEqual([40, 72, 55, 90, 64]);
  expect(layer.name).toBe('chart.bars');

  // keyframe a numeric param
  await page.getByTestId('kf-toggle-props.params.radius').click();
  layer = (await st(page)).project.scenes[0].layers[0];
  expect(layer.keyframes['props.params.radius']).toHaveLength(1);

  // save → reload → reopen keeps everything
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

test('a procedural that fails at some time shows the ⚠ badge in the Layers panel, and it clears when it draws again', async ({ page }) => {
  await page.goto('/');
  await stageTool(page, 'add-procedural');
  const id = (await st(page)).project.scenes[0].layers[0].id;
  // a project procedural that throws after 1 s
  await page.evaluate((id) => {
    const e = (window as unknown as { __editor: { getState: () => { commit: (fn: (p: any) => void) => void } } }).__editor.getState(); // eslint-disable-line @typescript-eslint/no-explicit-any
    e.commit((p) => {
      p.procedurals = [{ name: 'qa.tarde', params: {}, code: '({ draw(ctx, a) { if (a.t > 1) throw new Error("falhou depois de 1 s"); ctx.fillRect(0, 0, 10, 10); } })' }];
      const l = p.scenes[0].layers.find((x: { id: string }) => x.id === id);
      l.props.fn = 'qa.tarde';
      l.props.params = {};
    });
  }, id);
  await setTime(page, 0.5);
  await expect(page.getByTestId(`layer-error-${id}`)).toHaveCount(0);
  await setTime(page, 1.5);
  await expect(page.getByTestId(`layer-error-${id}`)).toBeVisible();
  await expect(page.getByTestId(`layer-error-${id}`)).toHaveAttribute('title', /falhou depois de 1 s/);
  await setTime(page, 0.5);
  await expect(page.getByTestId(`layer-error-${id}`)).toHaveCount(0);
});
