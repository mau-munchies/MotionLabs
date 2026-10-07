import { expect, test, type Page } from '@playwright/test';

type K = { id: string; time: number; value: number; easing: { type: string; x1?: number; y1?: number } };
type L = { keyframes: Record<string, K[]> };
const st = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => unknown } }).__editor.getState()))) as Promise<{ project: { scenes: { layers: L[] }[] } }>;
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

test('graph editor: drag a speed handle and a keyframe; one undo per drag', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.getByTestId('kf-toggle-x').click();
  await blur(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.getByTestId('prop-x').fill('1400');
  await page.getByTestId('prop-x').press('Enter');
  const kfs = page.locator('[data-testid^="kf-x-"]');
  await kfs.nth(0).click();
  await page.getByTestId('open-graph').click();
  await expect(page.getByTestId('graph-editor')).toBeVisible();

  const first = (await st(page)).project.scenes[0].layers[0].keyframes.x[0];
  // drag the first handle up and right: an "ease out with overshoot" bezier
  const h1 = page.getByTestId(`graph-h1-${first.id}`);
  const b = (await h1.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y - 60, { steps: 6 });
  await page.mouse.up();
  let x = (await st(page)).project.scenes[0].layers[0].keyframes.x;
  expect(x[0].easing.type).toBe('cubicBezier');
  expect(x[0].easing.x1!).toBeGreaterThan(0);
  expect(x[0].easing.y1!).toBeGreaterThan(0);

  // drag the second keyframe down: its value changes, its time stays on a frame
  const k2 = page.getByTestId(`graph-key-${x[1].id}`);
  const kb = (await k2.boundingBox())!;
  await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2);
  await page.mouse.down();
  await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2 + 50, { steps: 5 });
  await page.mouse.up();
  x = (await st(page)).project.scenes[0].layers[0].keyframes.x;
  expect(x[1].value).toBeLessThan(1400);
  expect(Math.abs(x[1].time * 30 - Math.round(x[1].time * 30))).toBeLessThan(1e-6);

  // one undo reverts the whole keyframe drag, with the graph still open (QA P2-26)
  await page.keyboard.press('Control+z');
  expect((await st(page)).project.scenes[0].layers[0].keyframes.x[1].value).toBe(1400);
  expect(errors).toEqual([]);
});
