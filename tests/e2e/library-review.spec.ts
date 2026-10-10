import { expect, test, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import type { EditorState } from '../../src/state/store';

type Win = { __editor: { getState: () => EditorState } };
/** reads a few fields of the editor state (the function runs in the page; no closures) */
const state = (page: Page, pick: string) =>
  page.evaluate((src) => new Function('s', 'return (' + src + ')')((window as unknown as Win).__editor.getState()), pick);

// a scene with one known defect (text far too small: lint rule tiny-text) and a second scene for two-part transitions
function defective() {
  return project({ name: 'revisao-teste', width: 640, height: 360, scenes: [
    scene('s1', 6, [layer.text('Olá', { id: 'tx', name: 'Título', x: 320, y: 180, size: 4, start: 1, duration: 2 })]),
    scene('s2', 3, []),
  ] });
}

async function open(page: Page) {
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate((p) => {
    const s = (window as unknown as Win).__editor.getState();
    s.loadProject(p, null, null);
    s.setTime(1);
  }, JSON.parse(JSON.stringify(defective())));
}

test('biblioteca: busca, filtros, parâmetros e adicionar no playhead (um passo de desfazer)', async ({ page }) => {
  await open(page);
  await page.getByTestId('left-tab-library').click();
  await page.getByTestId('library-search').fill('momento premiado');
  await expect(page.getByTestId('library-count')).toHaveText('6 receitas');
  await page.getByTestId('library-search').fill('');
  await page.getByTestId('library-chip-mobile').click();
  const mobile = Number((await page.getByTestId('library-count').innerText()).split(' ')[0]);
  expect(mobile).toBeGreaterThan(6);
  await page.getByTestId('library-chip-mobile').click();

  await page.getByTestId('library-search').fill('hook-question-answer');
  await page.getByTestId('library-card-hook-question-answer').locator('.lib-card-head').click();
  await expect(page.getByTestId('library-params')).toBeVisible();
  const before = (await state(page, '({ layers: s.project.scenes[0].layers.length, past: s.past.length })')) as { layers: number; past: number };
  await page.getByTestId('library-add').click();
  await expect(page.getByTestId('toast').first()).toContainText('adicionada no playhead');
  const after = (await state(page, '({ layers: s.project.scenes[0].layers.length, past: s.past.length, sel: s.selectedLayerIds.length })')) as { layers: number; past: number; sel: number };
  expect(after.layers).toBeGreaterThan(before.layers);
  expect(after.past).toBe(before.past + 1);
  expect(after.sel).toBeGreaterThan(0);
  await page.keyboard.press('Control+z');
  expect(await state(page, 's.project.scenes[0].layers.length')).toBe(before.layers);
});

test('biblioteca: transição de duas partes pede uma cena seguinte', async ({ page }) => {
  await open(page);
  await page.getByTestId('left-tab-library').click();
  await page.getByTestId('library-search').fill('duas partes');
  await page.getByTestId('library-card-object-through-cuts').locator('.lib-card-head').click();
  await expect(page.getByTestId('library-add')).toBeEnabled(); // scene 1 has a next scene
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(7));
  await expect(page.getByTestId('library-add')).toBeDisabled();
  await expect(page.getByTestId('library-why')).toContainText('cena seguinte');
});

test('revisão: lista o aviso, clicar vai ao tempo e copia o texto para o agente', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(0));
  await page.getByTestId('left-tab-review').click();
  await expect(page.getByTestId('review-score')).toBeVisible();
  const issue = page.getByTestId('review-issue').filter({ hasText: 'tiny-text' });
  await expect(issue).toBeVisible();
  await expect(issue).toContainText('Título');
  await issue.click();
  expect(await state(page, '({ t: s.time, sel: s.selectedLayerIds })')).toEqual({ t: 1, sel: ['tx'] });
  await page.getByTestId('review-copy').click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('revisao-teste');
  expect(text).toMatch(/1\. \[aviso\] /);
  expect(text).toContain('tiny-text');
  expect(text).toContain('Correção sugerida:');
  await page.getByTestId('review-run').click();
  await expect(page.getByTestId('review-issue').filter({ hasText: 'tiny-text' })).toBeVisible();
});

test('a dica do botão Fechar não aparece sozinha quando o diálogo abre', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await page.getByTestId('project-menu').click();
  await page.getByRole('menuitem', { name: 'Configurações do projeto', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fechar' })).toBeFocused();
  await page.waitForTimeout(700);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fechar' }).hover();
  await expect(page.getByRole('tooltip')).toContainText('Fechar');
});
