import type { Page } from '@playwright/test';
export async function projectMenu(page: Page, item: string) {
  await page.getByTestId('project-menu').click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}
export async function stageTool(page: Page, testId: string) {
  await page.getByRole('button', { name: 'Mais ferramentas', exact: true }).click();
  await page.getByTestId(testId).click();
}
const ANIMATION_SECTIONS = ['Animação de entrada', 'Animação de saída', 'Animação de texto', 'Trajetória', 'Expressões'];
/** Switches the Inspector to the tab that holds `title`, opens that section if it is closed and returns its toggle. */
export async function inspectorSection(page: Page, title: string) {
  const tab = page.getByRole('tab', { name: ANIMATION_SECTIONS.includes(title) ? 'Animação' : 'Design', exact: true });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  const toggle = page.getByRole('button', { name: title, exact: true });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  return toggle;
}
