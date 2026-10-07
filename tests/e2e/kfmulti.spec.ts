import { expect, test, type Page } from '@playwright/test';

type K = { id: string; time: number; value: number };
type L = { id: string; name: string; type: string; keyframes: Record<string, K[]> };
const st = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => unknown } }).__editor.getState()))) as Promise<{ project: { scenes: { layers: L[] }[] }; selectedKeyframes: unknown[]; time: number }>;
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

test('keyframes: shift-click selects several, dragging one moves the group, Ctrl+C / Ctrl+V pastes at the playhead', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.getByTestId('kf-toggle-x').click();
  await blur(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.getByTestId('prop-x').fill('1400');
  await page.getByTestId('prop-x').press('Enter');
  const kfs = page.locator('[data-testid^="kf-x-"]');
  await expect(kfs).toHaveCount(2);

  // select both (click + shift-click)
  await kfs.nth(0).click();
  await kfs.nth(1).click({ modifiers: ['Shift'] });
  expect((await st(page)).selectedKeyframes).toHaveLength(2);
  const before = (await st(page)).project.scenes[0].layers[0].keyframes.x.map((k) => k.time);

  // drag the first: both move by the same amount
  const b = (await kfs.nth(0).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(b.x + b.width / 2 + i * 10, b.y + b.height / 2);
  await page.mouse.up();
  const after = (await st(page)).project.scenes[0].layers[0].keyframes.x.map((k) => k.time);
  const d0 = after[0] - before[0];
  expect(d0).toBeGreaterThan(0.05);
  expect(after[1] - before[1]).toBeCloseTo(d0, 5);

  // copy, move the playhead to 3 s, paste: two new keyframes keep their spacing
  await blur(page);
  await page.keyboard.press('Control+c');
  await page.evaluate(() => (window as unknown as { __editor: { getState: () => { setTime: (t: number) => void } } }).__editor.getState().setTime(3));
  await page.keyboard.press('Control+v');
  const x = (await st(page)).project.scenes[0].layers[0].keyframes.x;
  expect(x).toHaveLength(4);
  expect(x[2].time).toBeCloseTo(3, 2);
  expect(x[3].time - x[2].time).toBeCloseTo(after[1] - after[0], 2);
  expect(x[3].value).toBe(1400);

  // Delete removes every selected keyframe (the two pasted ones are selected)
  await page.keyboard.press('Delete');
  expect((await st(page)).project.scenes[0].layers[0].keyframes.x).toHaveLength(2);
});

test('clicking the name of a selected layer again never reorders it (row actions sit on their own line)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.getByRole('button', { name: '+ Elipse', exact: true }).click();
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  const order = async () => (await st(page)).project.scenes[0].layers.map((l) => l.id);
  const o0 = await order();
  const rows = page.getByTestId('layers').locator('li');
  const row = rows.nth(1);
  await row.click();
  // click across the whole first line of the selected row, where the name is
  const box = (await row.locator('.grow').boundingBox())!;
  for (const f of [0.1, 0.5, 0.9]) await page.mouse.click(box.x + box.width * f, box.y + box.height / 2);
  expect(await order()).toEqual(o0);
});
