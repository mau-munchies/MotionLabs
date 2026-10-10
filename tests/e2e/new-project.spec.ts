import { projectMenu } from './studioNavigation';
// "Novo projeto" dialog (format + blank / catalog scene / ready-made project) and the shortcuts panel.
import { expect, test, type Page } from '@playwright/test';
import { SHORTCUTS } from '../../src/editor/shortcuts';

type St = { project: { name: string; settings: { aspect: string; width: number; height: number; durationSec: number }; scenes: { layers: unknown[] }[] }; savedDir: string | null; workDir: string | null };
const st = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => unknown } }).__editor.getState()))) as Promise<St>;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('project-menu')).toBeVisible({ timeout: 120_000 });
});

test('Novo projeto: blank 1:1, then a catalog scene in 9:16 (with its preview), then a ready-made project', async ({ page }) => {
  test.setTimeout(240_000);
  // blank, square, 8 s
  await projectMenu(page, 'Novo projeto');
  // the dialog fits: nothing overflows sideways (1.2.0 QA: the content was 640 px inside a 560 px modal)
  const fit = await page.getByRole('dialog').evaluate((d) => ({ sw: d.scrollWidth, cw: d.clientWidth, sl: d.scrollLeft }));
  expect(fit.sw).toBeLessThanOrEqual(fit.cw);
  expect(fit.sl).toBe(0);
  await page.getByTestId('new-name').fill('Campanha quadrada');
  await page.getByTestId('new-format-1:1').click();
  await page.getByTestId('new-duration').fill('8');
  await page.getByTestId('new-create').click();
  let s = await st(page);
  expect(s.project).toMatchObject({ name: 'Campanha quadrada', settings: { aspect: '1:1', width: 1080, height: 1080, durationSec: 8 } });
  expect(s.project.scenes[0].layers).toEqual([]);

  // a catalog scene, vertical: its animated preview is served by the studio
  await projectMenu(page, 'Novo projeto');
  await page.getByTestId('new-format-9:16').click();
  await page.getByTestId('new-start-scene').click();
  const card = page.locator('[data-testid^="new-recipe-"]').first();
  await expect(card).toBeVisible();
  const img = card.locator('img');
  if (await img.count()) await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete), { timeout: 20_000 }).toBe(true);
  await card.click();
  await page.getByTestId('new-create').click();
  s = await st(page);
  expect(s.project.settings).toMatchObject({ aspect: '9:16', width: 1080, height: 1920 });
  expect(s.project.scenes[0].layers.length).toBeGreaterThan(0);
  expect(s.savedDir).toBeNull();

  // a ready-made project: opened as an unsaved copy (its folder serves the assets; Save asks for a new name)
  await projectMenu(page, 'Novo projeto');
  await page.getByTestId('new-start-template').click();
  const first = page.getByTestId('new-template-0');
  await expect(first).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('new-name').fill('Minha cópia');
  await first.click();
  await page.getByTestId('new-create').click();
  // opening a template creates its working copy first (async): wait for the project to load
  await expect.poll(async () => (await st(page)).project.name).toBe('Minha cópia');
  s = await st(page);
  expect(s.savedDir).toBeNull();
  expect(s.workDir).toMatch(/\.motion$/);
});

test('shortcuts panel: "?" opens the full list (the same table the keys use), and Ctrl+Shift+D is in it', async ({ page }) => {
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('Shift+?');
  const panel = page.getByTestId('shortcuts');
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-shortcut]')).toHaveCount(SHORTCUTS.length);
  await expect(panel.locator('[data-shortcut="split"] kbd')).toHaveText('Ctrl + Shift + D');
  await page.keyboard.press('Escape');
  await page.getByTestId('shortcuts-button').click();
  await expect(panel).toBeVisible();
});
