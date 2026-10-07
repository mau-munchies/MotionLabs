import { expect, test, type Page } from '@playwright/test';

type T = { type: string; props: { fontFamily?: string; color?: string } };
const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __editor: { getState: () => { project: { settings: { style?: string; background: string }; scenes: { layers: T[] }[] } } } }).__editor.getState();
    return JSON.parse(JSON.stringify({ settings: s.project.settings, texts: s.project.scenes[0].layers.filter((l) => l.type === 'text') }));
  }) as Promise<{ settings: { style?: string; background: string }; texts: T[] }>;

test('a ready-made style: background, new texts in its display font, and "apply fonts" restyles existing texts', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto', exact: true }).click(); // before the style: Inter
  expect((await state(page)).texts[0].props.fontFamily).toBe('Inter');

  await page.getByRole('button', { name: 'Configurações do projeto' }).first().click();
  await page.getByTestId('style-select').selectOption('tech-ousado');
  await expect.poll(async () => (await state(page)).settings.style).toBe('tech-ousado');
  const bg = (await state(page)).settings.background;
  expect(bg).toMatch(/^#/);

  await page.getByTestId('style-apply-fonts').click();
  await expect.poll(async () => (await state(page)).texts[0].props.fontFamily).not.toBe('Inter');
  const display = (await state(page)).texts[0].props.fontFamily;

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  await expect.poll(async () => (await state(page)).texts.length).toBe(2);
  expect((await state(page)).texts[1].props.fontFamily).toBe(display);

  // "Nenhum" removes the style; existing layers keep what they have
  await page.getByRole('button', { name: 'Configurações do projeto' }).first().click();
  await page.getByTestId('style-select').selectOption('');
  await expect.poll(async () => (await state(page)).settings.style ?? null).toBeNull();
  expect((await state(page)).texts[1].props.fontFamily).toBe(display);
});
