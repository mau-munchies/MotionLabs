import { expect, test, type Page } from '@playwright/test';

type L = { id: string; name: string; type: string; parent?: string | null };
const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __editor: { getState: () => { project: { settings: { width: number; height: number; aspect: string }; scenes: { layers: L[] }[] } } } }).__editor.getState();
    return JSON.parse(JSON.stringify({ settings: s.project.settings, layers: s.project.scenes[0].layers }));
  }) as Promise<{ settings: { width: number; height: number; aspect: string }; layers: L[] }>;

test('changing the format reframes the content (default) and one undo restores it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  const before = await state(page);
  const from = before.settings.aspect;
  const to = from === '9:16' ? '16:9' : '9:16';

  await page.getByRole('button', { name: 'Configurações do projeto' }).first().click();
  await expect(page.getByTestId('resize-mode')).toHaveValue('reframe');
  await page.locator('.form select').filter({ has: page.locator(`option[value="${to}"]`) }).first().selectOption(to);
  await expect.poll(async () => (await state(page)).settings.aspect).toBe(to);

  const after = await state(page);
  const groups = after.layers.filter((l) => l.type === 'null' && /^Reenquadro/.test(l.name));
  expect(groups.length).toBeGreaterThan(0);
  const content = after.layers.filter((l) => l.type !== 'null');
  expect(content.every((l) => groups.some((g) => g.id === l.parent) || !l.parent)).toBe(true);
  expect(content.some((l) => groups.some((g) => g.id === l.parent))).toBe(true);

  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await state(page)).settings.aspect).toBe(from);
  expect((await state(page)).layers.some((l) => /^Reenquadro/.test(l.name))).toBe(false);
});
