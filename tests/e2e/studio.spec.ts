import { expect, test } from '@playwright/test';

test('theme follows the system, persists, and never changes the rendered composition', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Ativar tema claro' })).toBeVisible();
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  await expect(page.getByTestId('properties')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const canvas = page.getByTestId('preview-canvas');
  const before = await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await page.getByRole('button', { name: 'Ativar tema claro' }).click();
  await expect(page.getByRole('button', { name: 'Ativar tema escuro' })).toBeVisible();
  expect(await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL())).toBe(before);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ativar tema escuro' })).toBeVisible();
});

test('dialogs contain focus and editor shortcuts do not edit behind them', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  const help = page.getByRole('button', { name: 'Atalhos e ajuda', exact: true });
  await help.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);
  await page.keyboard.press('Shift+Tab');
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(help).toBeFocused();
  // Native button activation must not trigger the global Space playback shortcut.
  await page.getByTestId('theme-toggle').focus();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('play')).toHaveAttribute('aria-label', 'Reproduzir');
});

test('narrow screens keep canvas, layers and inspector reachable without horizontal page overflow', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  const navigation = page.getByRole('navigation', { name: 'Painéis do editor' });
  await navigation.getByRole('button', { name: 'Propriedades' }).click();
  await page.getByTestId('text-content').fill('Motion no seu ritmo.');
  await navigation.getByRole('button', { name: 'Camadas' }).click();
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);
  await navigation.getByRole('button', { name: 'Canvas' }).click();
  await expect(page.getByTestId('preview-canvas')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('mobile-light.png') });
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByTestId('theme-toggle').click();
  await expect(page.getByRole('button', { name: 'Ativar tema claro' })).toBeVisible();
});
