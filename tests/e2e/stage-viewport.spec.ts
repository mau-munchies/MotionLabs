// B3a: the stage view — zoom/pan, rulers, guides, grid, safe areas. None of it may reach the render.
import { expect, test, type Page } from '@playwright/test';

type Editor = { getState: () => { project: { scenes: { layers: { x: number; y: number }[] }[]; settings: { width: number; height: number } }; playing: boolean }; };
const layer0 = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __editor: Editor }).__editor.getState();
    const l = s.project.scenes[0].layers[0];
    return { x: l.x, y: l.y };
  });
const overlay = async (page: Page) => (await page.getByTestId('preview-overlay').boundingBox())!;
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
async function zoomTo(page: Page, testId: string) {
  await page.getByTestId('zoom-menu').click();
  await page.getByTestId(testId).click();
  await blur(page);
}
async function setFrame(page: Page, width: number, height: number) {
  await page.evaluate(([w, h]) => {
    (window as unknown as { __editor: { getState: () => { live: (fn: (p: { settings: { width: number; height: number } }) => void) => void } } }).__editor
      .getState().live((p) => { p.settings.width = w; p.settings.height = h; });
  }, [width, height]);
}
const canvasHash = (page: Page) => page.getByTestId('preview-canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL().length + ':' + (c as HTMLCanvasElement).toDataURL().slice(-64));

test('zoom 200 % + pan: dragging a layer moves it by the right amount in project px', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo' }).click();
  const fit = await overlay(page);
  await zoomTo(page, 'zoom-200');
  const z = await overlay(page);
  expect(z.width).toBeCloseTo(3840, 0);
  await expect(page.getByTestId('zoom-menu')).toHaveText('200%');

  // wheel pans (vertical; shift = horizontal)
  const area = (await page.getByTestId('preview-area').boundingBox())!;
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await page.mouse.wheel(0, 90);
  let b = await overlay(page);
  expect(b.y).toBeCloseTo(z.y - 90, 0);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, 60);
  await page.keyboard.up('Shift');
  const w = await overlay(page);
  expect(w.x).toBeCloseTo(b.x - 60, 0);

  // space + drag = hand, and it does not play/pause
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(area.x + area.width / 2 + 50, area.y + area.height / 2 + 30, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  b = await overlay(page);
  expect(b.x).toBeCloseTo(w.x + 50, 0);
  expect(b.y).toBeCloseTo(w.y + 30, 0);
  expect(await page.evaluate(() => (window as unknown as { __editor: Editor }).__editor.getState().playing)).toBe(false);

  // drag the layer: 120 x 80 screen px at 200 % = 60 x 40 project px
  const s = b.width / 1920;
  const before = await layer0(page);
  const cx = b.x + before.x * s, cy = b.y + before.y * s;
  expect(cx).toBeGreaterThan(area.x);
  expect(cx).toBeLessThan(area.x + area.width);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy + 80, { steps: 6 });
  await page.mouse.up();
  const after = await layer0(page);
  expect(after.x - before.x).toBeCloseTo(60, 0);
  expect(after.y - before.y).toBeCloseTo(40, 0);
  expect(s).toBeCloseTo(2, 3);
  expect(fit.width).toBeLessThan(z.width);
});

test('Ctrl + wheel zooms at the cursor, Ctrl+0 fits again, limits hold', async ({ page }) => {
  await page.goto('/');
  const fit = await overlay(page);
  const area = (await page.getByTestId('preview-area').boundingBox())!;
  const p = { x: fit.x + fit.width * 0.25, y: fit.y + fit.height * 0.3 };
  await page.mouse.move(p.x, p.y);
  const wx = (p.x - fit.x) / (fit.width / 1920), wy = (p.y - fit.y) / (fit.width / 1920);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -400);
  await page.keyboard.up('Control');
  const z = await overlay(page);
  expect(z.width).toBeGreaterThan(fit.width * 1.2);
  const s = z.width / 1920;
  // the point under the cursor stays put: within 1 project px (a tenth of a screen px at this zoom; the box is measured in rounded px)
  expect(Math.abs((p.x - z.x) / s - wx)).toBeLessThan(1);
  expect(Math.abs((p.y - z.y) / s - wy)).toBeLessThan(1);
  // keyboard: Ctrl+1 = 100 %, Ctrl+0 = fit (only over the stage)
  await page.keyboard.press('Control+1');
  expect((await overlay(page)).width).toBeCloseTo(1920, 0);
  await page.keyboard.press('Control+0');
  expect((await overlay(page)).width).toBeCloseTo(fit.width, 0);
  for (let i = 0; i < 30; i++) await page.keyboard.press('Control+=');
  expect((await overlay(page)).width).toBeCloseTo(1920 * 8, 0);
  for (let i = 0; i < 60; i++) await page.keyboard.press('Control+-');
  expect((await overlay(page)).width).toBeCloseTo(192, 0);
  expect(area.width).toBeGreaterThan(0);
});

test('rulers and guides: create from the ruler, move, type the position, drag back to delete', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('rulers')).toBeVisible();
  const ruler = (await page.getByTestId('ruler-top').boundingBox())!;
  const b = await overlay(page);
  const s = b.width / 1920;
  const guide = page.locator('[data-guide^="y:"]');

  const x = ruler.x + ruler.width / 2;
  await page.mouse.move(x, ruler.y + 10);
  await page.mouse.down();
  await page.mouse.move(x, b.y + 100 * s * 2, { steps: 5 });
  await page.mouse.up();
  await expect(guide).toHaveCount(1);
  const pos = Number((await guide.getAttribute('data-guide'))!.split(':')[1]);
  expect(pos).toBeCloseTo(200, 0);

  // a vertical guide from the left ruler
  const left = (await page.getByTestId('ruler-left').boundingBox())!;
  await page.mouse.move(left.x + 10, left.y + 300);
  await page.mouse.down();
  await page.mouse.move(b.x + 400 * s, left.y + 300, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('[data-guide^="x:"]')).toHaveCount(1);
  expect(Number((await page.locator('[data-guide^="x:"]').getAttribute('data-guide'))!.split(':')[1])).toBeCloseTo(400, 0);

  // move the horizontal one by 50 px (screen) -> 50 / s project px
  const hit = page.getByTestId('guide-y-0');
  const hb = (await hit.boundingBox())!;
  const hx = hb.x + hb.width * 0.7, hy = hb.y + hb.height / 2;
  await page.mouse.move(hx, hy);
  await page.mouse.down();
  await page.mouse.move(hx, hy + 50, { steps: 4 });
  await page.mouse.up();
  const moved = Number((await guide.getAttribute('data-guide'))!.split(':')[1]);
  expect(moved - pos).toBeCloseTo(50 / s, 0);

  // double click: exact position
  await page.mouse.dblclick(hx, hy + 50);
  const input = page.getByTestId('guide-input');
  await expect(input).toBeVisible();
  await input.fill('300');
  await input.press('Enter');
  await expect(guide).toHaveAttribute('data-guide', 'y:300');

  // remembered per project (reload keeps it; guides never touch project.json)
  await page.reload();
  await expect(page.locator('[data-guide="y:300"]')).toHaveCount(1);

  // dragging it back onto the ruler deletes it
  const g = (await page.getByTestId('guide-y-0').boundingBox())!;
  const r2 = (await page.getByTestId('ruler-top').boundingBox())!;
  await page.mouse.move(g.x + g.width * 0.6, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width * 0.6, r2.y + 8, { steps: 5 });
  await page.mouse.up();
  await expect(guide).toHaveCount(0);

  // Shift+R toggles the rulers
  await page.keyboard.press('Shift+R');
  await expect(page.getByTestId('rulers')).toHaveCount(0);
  await page.keyboard.press('Shift+R');
  await expect(page.getByTestId('rulers')).toBeVisible();
});

test('grid and safe areas toggle, 9:16 shows the Reels/TikTok zones, and nothing reaches the render', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo' }).click();
  await page.mouse.move(5, 5);
  const plain = await canvasHash(page);

  await page.keyboard.press("Control+'");
  await expect(page.getByTestId('stage-grid')).toBeVisible();
  await page.getByTestId('view-menu').click();
  await page.getByTestId('view-safe').click();
  await expect(page.getByTestId('stage-safe')).toBeVisible();
  await expect(page.locator('.stage-safe .safe-ui')).toHaveCount(0);

  // a guide too
  const ruler = (await page.getByTestId('ruler-top').boundingBox())!;
  await page.mouse.move(ruler.x + 200, ruler.y + 10);
  await page.mouse.down();
  await page.mouse.move(ruler.x + 200, ruler.y + 150, { steps: 4 });
  await page.mouse.up();
  expect(await canvasHash(page)).toBe(plain); // the canvas itself is untouched

  await setFrame(page, 1080, 1920);
  await expect(page.locator('.stage-safe .safe-ui')).toHaveCount(3);

  await page.keyboard.press("Control+'");
  await expect(page.getByTestId('stage-grid')).toHaveCount(0);
  await page.getByTestId('view-menu').click();
  await page.getByTestId('view-safe').click();
  await expect(page.getByTestId('stage-safe')).toHaveCount(0);
});

for (const [name, scheme] of [['claro', 'light'], ['escuro', 'dark']] as const)
  for (const [w, h] of [[1440, 900], [1100, 800]]) {
    test(`captures: ${name} ${w}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: w, height: h });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/');
      await page.getByRole('button', { name: '+ Retângulo' }).click();
      await setFrame(page, 1080, 1920);
      await page.keyboard.press("Control+'");
      await page.getByTestId('view-menu').click();
      await page.getByTestId('view-safe').click();
      const ruler = (await page.getByTestId('ruler-top').boundingBox())!;
      const b = await overlay(page);
      await page.mouse.move(b.x + b.width * 0.7, ruler.y + 10);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width * 0.7, ruler.y + 40, { steps: 3 });
      await page.mouse.move(b.x + b.width * 0.7, b.y + b.height * 0.3, { steps: 4 });
      await page.mouse.up();
      const left = (await page.getByTestId('ruler-left').boundingBox())!;
      await page.mouse.move(left.x + 8, left.y + 200);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width * 0.25, left.y + 200, { steps: 5 });
      await page.mouse.up();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await expect(page.locator('[data-guide]')).toHaveCount(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`palco-${scheme}-${w}.png`) });
      await page.getByTestId('view-menu').click();
      await expect(page.getByTestId('view-rulers')).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`menu-vista-${scheme}-${w}.png`) });
      await page.keyboard.press('Escape');
      await page.getByTestId('zoom-menu').click();
      await page.screenshot({ path: testInfo.outputPath(`menu-zoom-${scheme}-${w}.png`) });
    });
  }
