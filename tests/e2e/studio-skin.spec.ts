// v1.5 D2: the shell of the skin — 44 px header, the surface grid, the left column folding into its rail (Ctrl+\).
import { expect, test, type Page } from '@playwright/test';

const box = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
});
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
const leftWidth = async (page: Page) => (await box(page, '.left')).w;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
});

test('casca: cabeçalho 44, colunas 400 / 1fr / 320, vãos 14, margens 22 e 14', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  expect((await box(page, '.topbar-main')).h).toBe(44);
  const left = await box(page, '.left');
  expect(left).toMatchObject({ x: 22, y: 58, w: 400 });
  expect((await box(page, '.center')).x).toBe(436);
  const right = await box(page, '.right');
  expect(right.w).toBe(320);
  expect(right.x + right.w).toBe(1578);
  const tl = await box(page, '.timeline');
  expect(tl.x).toBe(22);
  expect(tl.w).toBe(1556);
  expect(tl.y + tl.h).toBe(936);
  expect(await css(page, '.left', 'border-radius')).toBe('20px');
  expect(await css(page, '.left', 'border-top-width')).toBe('0px');
  expect(await css(page, '.left', 'box-shadow')).toContain('inset');
});

test('Ctrl+\\ recolhe a esquerda para o trilho de 44 e lembra', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect.poll(() => leftWidth(page)).toBe(400);
  await page.keyboard.press('Control+Backslash');
  await expect.poll(() => leftWidth(page)).toBe(44);
  await expect(page.getByTestId('left-tab-structure-rail')).toBeVisible();
  await expect(page.getByTestId('layers')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('ml.leftFolded'))).toBe('1');
  await page.reload();
  await page.getByTestId('project-menu').waitFor();
  await expect.poll(() => leftWidth(page)).toBe(44);
  await page.getByTestId('left-tab-library-rail').click();
  await expect.poll(() => leftWidth(page)).toBe(400);
  await expect(page.getByTestId('left-tab-library')).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate(() => localStorage.getItem('ml.leftFolded'))).toBe('0');
});

test('o botão "Recolher painel" e "Abrir painel" fazem o mesmo que o atalho', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('fold-left').click();
  await expect.poll(() => leftWidth(page)).toBe(44);
  await page.getByTestId('unfold-left').click();
  await expect.poll(() => leftWidth(page)).toBe(400);
});

test('janela de 800 px: a esquerda recolhe sozinha sem gravar; sem rolagem lateral', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 700 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect.poll(() => leftWidth(page)).toBe(44);
  expect(await page.evaluate(() => localStorage.getItem('ml.leftFolded'))).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800);
  await page.setViewportSize({ width: 1600, height: 950 });
  await expect.poll(() => leftWidth(page)).toBe(400);
});

test('celular (390): layout de hoje, linha do tempo visível', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect(page.locator('.mobile-panels')).toBeVisible();
  await expect(page.locator('.timeline')).toBeVisible();
  expect((await box(page, '.topbar-main')).h).toBe(48);
});

test('celular: a coluna esquerda aparece inteira mesmo se o desktop a deixou recolhida', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ml.leftFolded', '1'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Camadas', exact: true }).click();
  await expect(page.getByTestId('left-tab-structure')).toBeVisible();
  await expect(page.locator('.left-body')).toBeVisible();
});

test('colunas animam 160 ms ease-in-out; html.resizing desliga', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  expect(await css(page, '.main', 'transition-duration')).toContain('0.16s');
  expect(await css(page, '.main', 'transition-timing-function')).toContain('cubic-bezier(0.4, 0, 0.2, 1)');
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await expect(page.locator('html')).toHaveClass(/resizing/);
  await expect(page.locator('html')).not.toHaveClass(/resizing/, { timeout: 400 });
});

test('a dica do botão de recolher mostra a tecla do atalho', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('fold-left').hover();
  await expect(page.getByRole('tooltip')).toContainText('Ctrl + \\');
});
