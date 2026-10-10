import { expect, test, type Page } from '@playwright/test';
import { inspectorSection } from './studioNavigation';

const layerCount = (page: Page) =>
  page.evaluate(() => (window as unknown as { __editor: { getState: () => { project: { scenes: { layers: unknown[] }[] } } } }).__editor.getState().project.scenes[0].layers.length);
const addRect = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await expect(page.getByTestId('layer-identity')).toBeVisible();
};

test('inspector: tabs switch by click and arrow keys; animation sections live in Animação', async ({ page }) => {
  await addRect(page);
  const design = page.getByRole('tab', { name: 'Design', exact: true }), anim = page.getByRole('tab', { name: 'Animação', exact: true });
  await expect(design).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Animação de entrada', exact: true })).toBeHidden();
  await anim.click();
  await expect(anim).toHaveAttribute('aria-selected', 'true');
  for (const t of ['Animação de entrada', 'Animação de saída', 'Trajetória', 'Expressões']) await expect(page.getByRole('button', { name: t, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Transformação', exact: true })).toBeHidden();
  await design.click();
  await design.focus();
  await page.keyboard.press('ArrowRight');
  await expect(anim).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(anim).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(design).toHaveAttribute('aria-selected', 'true');
});

test('inspector: collapse persists across reload; Alt+click toggles all', async ({ page }) => {
  await addRect(page);
  const transform = page.getByRole('button', { name: 'Transformação', exact: true });
  await expect(transform).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('prop-x')).toBeVisible();
  await transform.click();
  await expect(transform).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('prop-x')).toBeHidden();
  await page.reload();
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Transformação', exact: true })).toHaveAttribute('aria-expanded', 'false');
  // Alt+click on an open section closes every section; Alt+click again opens them all
  await page.getByRole('button', { name: 'Camada', exact: true }).click({ modifiers: ['Alt'] });
  const toggles = page.locator('.section-toggle');
  const n = await toggles.count();
  expect(n).toBeGreaterThan(3);
  for (let i = 0; i < n; i++) await expect(toggles.nth(i)).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'Camada', exact: true }).click({ modifiers: ['Alt'] });
  for (let i = 0; i < n; i++) await expect(toggles.nth(i)).toHaveAttribute('aria-expanded', 'true');
});

test('inspector: empty Efeitos starts closed with a count badge; add-effect opens it', async ({ page }) => {
  await addRect(page);
  const fx = page.getByRole('button', { name: 'Efeitos', exact: true });
  await expect(fx).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.section-head', { has: fx }).locator('.count-badge')).toHaveText('0');
  await page.getByRole('button', { name: 'Adicionar efeito', exact: true }).click();
  await expect(fx).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('add-effect').click();
  await expect(page.locator('.section-head', { has: fx }).locator('.count-badge')).toHaveText('1');
  await expect(page.getByTestId('effect-sombra1')).toBeVisible();
  // the helper opens a closed section from the other tab
  await page.getByRole('tab', { name: 'Animação', exact: true }).click();
  await inspectorSection(page, 'Efeitos');
  await expect(page.getByRole('tab', { name: 'Design', exact: true })).toHaveAttribute('aria-selected', 'true');
});

test('inspector: identity and the ⋯ menu duplicate a layer', async ({ page }) => {
  await addRect(page);
  await expect(page.getByTestId('layer-identity')).toContainText('Forma');
  const before = await layerCount(page);
  await page.getByTestId('layer-menu').click();
  await page.getByTestId('layer-menu-duplicate').click();
  await expect.poll(() => layerCount(page)).toBe(before + 1);
});
