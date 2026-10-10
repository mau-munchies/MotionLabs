import { inspectorSection, projectMenu } from './studioNavigation';
import { answerDialogs } from './answerDialogs';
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
  await answerDialogs(page, { prompt: NAME });
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();

  // drop shadow changes the pixels
  const before = await hash(page);
  await inspectorSection(page, 'Efeitos');
  await page.locator('.vector-add select').first().selectOption('dropShadow');
  await page.getByTestId('add-effect').click();
  await expect(page.getByTestId('effect-sombra1')).toBeVisible();
  await page.waitForTimeout(100);
  expect(await hash(page)).not.toBe(before);

  // a mask whose width is keyframed
  await inspectorSection(page, 'Máscaras e matte');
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
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(NAME) }).click();
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);
  const reopened = (await st(page)).project;
  expect(reopened.scenes).toEqual(saved.scenes);
  expect(reopened.comps).toEqual(saved.comps);
});

// v1.1 light effects: bloom / edgeGlow / sheen through the UI, and the `add` blend summing in linear light
test('light effects change the right pixels, deterministically; add blends in linear light', async ({ page }) => {
  type Ed = { getState: () => { project: { settings: { background: string }; scenes: { layers: L[] }[] }; commit: (fn: (p: { scenes: { layers: L[] }[] }) => void) => void; setTime: (t: number) => void } };
  const ed = () => (window as unknown as { __editor: Ed }).__editor.getState();
  /** sum of brightness, the center pixel and a full hash of the preview */
  const probe = () =>
    page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let sum = 0;
      let h = 0;
      for (let i = 0; i < d.length; i += 4) {
        sum += d[i] + d[i + 1] + d[i + 2];
        h = (h * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) | 0;
      }
      const k = (Math.floor(c.height / 2) * c.width + Math.floor(c.width / 2)) * 4;
      return { sum, h, center: [d[k], d[k + 1], d[k + 2]] };
    });
  const settle = () => page.waitForTimeout(150);
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.evaluate(() => {
    const e = (window as unknown as { __editor: { getState: () => { commit: (fn: (p: { scenes: { layers: { type: string; props: Record<string, unknown> }[] }[] }) => void) => void } } }).__editor.getState();
    e.commit((p) => { p.scenes[0].layers.find((l) => l.type === 'shape')!.props.color = '#FF8C14'; });
  });
  await settle();
  const base = await probe();

  for (const [type, id] of [['edgeGlow', 'effect-neon1'], ['bloom', 'effect-bloom1'], ['sheen', 'effect-sheen1']] as const) {
    await inspectorSection(page, 'Efeitos');
    await page.locator('.vector-add select').first().selectOption(type);
    await page.getByTestId('add-effect').click();
    await expect(page.getByTestId(id)).toBeVisible();
  }
  await settle();
  const lit = await probe();
  expect(lit.sum).toBeGreaterThan(base.sum * 1.05); // light was added (rim/halo, bloom, the band)
  // same frame drawn again → the very same pixels (CPU, no GPU dependence)
  await page.evaluate(() => (window as unknown as { __editor: { getState: () => { setTime: (t: number) => void } } }).__editor.getState().setTime(0.5));
  await settle();
  await page.evaluate(() => (window as unknown as { __editor: { getState: () => { setTime: (t: number) => void } } }).__editor.getState().setTime(0));
  await settle();
  expect((await probe()).h).toBe(lit.h);

  // the add blend: no effects, rect over the background — the center sums in linear light
  await page.evaluate(() => {
    const e = (window as unknown as { __editor: { getState: () => { commit: (fn: (p: { scenes: { layers: { type: string; effects?: unknown[]; blendMode?: string; props: Record<string, unknown> }[] }[] }) => void) => void } } }).__editor.getState();
    e.commit((p) => {
      const r = p.scenes[0].layers.find((l) => l.type === 'shape')!;
      r.effects = [];
      r.props.color = '#808080';
      r.blendMode = 'add';
    });
  });
  await settle();
  const bg = await page.evaluate(() => (window as unknown as { __editor: Ed }).__editor.getState().project.settings.background);
  const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const srgb = (l: number) => Math.round(255 * Math.min(1, l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055));
  const bgRgb = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
  const { center } = await probe();
  bgRgb.forEach((v, i) => expect(Math.abs(center[i] - srgb(lin(v) + lin(128)))).toBeLessThanOrEqual(2));
  void ed;
});
