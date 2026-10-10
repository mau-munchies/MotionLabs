import type { Page } from '@playwright/test';
export async function projectMenu(page: Page, item: string) {
  await page.getByTestId('project-menu').click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}
export async function stageTool(page: Page, testId: string) {
  await page.getByRole('button', { name: 'Mais ferramentas', exact: true }).click();
  await page.getByTestId(testId).click();
}
