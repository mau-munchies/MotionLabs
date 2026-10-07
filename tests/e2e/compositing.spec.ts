import { expect, test, type Page } from '@playwright/test';

type L = { id: string; type: string; name: string; effects?: { type: string; name: string }[]; masks?: { name: string }[]; matte?: { layer: string } | null; motionBlur?: boolean; keyframes: Record<string, unknown[]>; props: Record<string, unknown> };
const st = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => unknown } }).__editor.getState()))) as Promise<{ project: { scenes: { layers: L[] }[]; comps: { id: string; layers: L[] }[] }; dirty: boolean }>;
const hash = (page: Page) =>
  page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 53) h = (h * 31 + d[i]) | 0;
    return h;
  });

test('effects, masks, matte, motion blur and precompose through the UI; save → reopen', async ({ page }) => {
  const NAME = `comp-${Date.now()}`;
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(NAME) : d.accept()));
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();

  // drop shadow changes the pixels
  const before = await hash(page);
  await page.locator('.vector-add select').first().selectOption('dropShadow');
  await page.getByTestId('add-effect').click();
  await expect(page.getByTestId('effect-sombra1')).toBeVisible();
  await page.waitForTimeout(100);
  expect(await hash(page)).not.toBe(before);

  // a mask whose width is keyframed
  await page.getByTestId('add-mask').click();
  await page.getByTestId('kf-toggle-masks.mascara1.width').click();
  let s = await st(page);
  let rect = s.project.scenes[0].layers.find((l) => l.type === 'shape')!;
  expect(rect.masks).toHaveLength(1);
  expect(Object.keys(rect.keyframes)).toContain('masks.mascara1.width');

  // motion blur toggle
  await page.getByTestId('motion-blur').check();

  // a text used as track matte for the rectangle
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  s = await st(page);
  const textId = s.project.scenes[0].layers.find((l) => l.type === 'text')!.id;
  await page.getByTestId('layers').getByText('Retângulo', { exact: true }).click();
  await page.getByTestId('matte-select').selectOption(textId);
  s = await st(page);
  rect = s.project.scenes[0].layers.find((l) => l.type === 'shape')!;
  expect(rect.matte?.layer).toBe(textId);
  expect(rect.motionBlur).toBe(true);

  // precompose both layers
  await page.evaluate(() => {
    const e = (window as unknown as { __editor: { getState: () => { project: { scenes: { layers: { id: string }[] }[] }; selectLayers: (ids: string[]) => void } } }).__editor.getState();
    e.selectLayers(e.project.scenes[0].layers.map((l) => l.id));
  });
  await page.getByTestId('precompose').click();
  s = await st(page);
  expect(s.project.scenes[0].layers).toHaveLength(1);
  expect(s.project.scenes[0].layers[0].type).toBe('comp');
  expect(s.project.comps[0].layers).toHaveLength(2);

  // save → reload → reopen keeps everything
  await page.getByTestId('save').click();
  await expect.poll(async () => (await st(page)).dirty).toBe(false);
  const saved = (await st(page)).project;
  await page.reload();
  await page.getByRole('button', { name: 'Abrir', exact: true }).click();
  await page.getByRole('button', { name: new RegExp(NAME) }).click();
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);
  const reopened = (await st(page)).project;
  expect(reopened.scenes).toEqual(saved.scenes);
  expect(reopened.comps).toEqual(saved.comps);
});
