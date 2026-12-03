import { expect, test } from '@playwright/test';

const timelineHeight = (page: import('@playwright/test').Page) =>
  page.locator('.timeline').evaluate((el) => Math.round(el.getBoundingClientRect().height));
const canvasHeight = (page: import('@playwright/test').Page) =>
  page.locator('.center').evaluate((el) => Math.round(el.getBoundingClientRect().height));

test('timeline: drag its top edge to resize vertically; remembered; double-click resets', async ({ page }) => {
  await page.goto('/');
  const handle = page.getByTestId('timeline-resizer');
  await expect(handle).toBeVisible();
  const h0 = await timelineHeight(page);
  const c0 = await canvasHeight(page);

  // drag up 150 px → the timeline grows and the canvas area gives the room
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 75, { steps: 4 });
  await page.mouse.move(x, y - 150, { steps: 4 });
  await page.mouse.up();
  const h1 = await timelineHeight(page);
  expect(h1).toBeGreaterThanOrEqual(h0 + 140);
  expect(h1).toBeLessThanOrEqual(h0 + 160);
  expect(await canvasHeight(page)).toBeLessThan(c0 - 120);

  // never past the window: dragging far up keeps room for the preview
  const b2 = (await handle.boundingBox())!;
  await page.mouse.move(x, b2.y + 4);
  await page.mouse.down();
  await page.mouse.move(x, 5, { steps: 6 });
  await page.mouse.up();
  const vh = page.viewportSize()!.height;
  expect(await timelineHeight(page)).toBeLessThanOrEqual(vh - 286 + 2);

  // remembered after a reload
  const kept = await timelineHeight(page);
  await page.reload();
  await expect(page.getByTestId('timeline-resizer')).toBeVisible();
  expect(Math.abs((await timelineHeight(page)) - kept)).toBeLessThanOrEqual(2);

  // keyboard: ↓ shrinks by 16 px (and does not step the playhead)
  await page.getByTestId('timeline-resizer').focus();
  const before = await timelineHeight(page);
  await page.keyboard.press('ArrowDown');
  expect(await timelineHeight(page)).toBe(before - 16);

  // double-click → default height again (and forgotten)
  await page.getByTestId('timeline-resizer').dblclick();
  expect(Math.abs((await timelineHeight(page)) - h0)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => localStorage.getItem('ml.timelineHeight'))).toBeNull();
});
