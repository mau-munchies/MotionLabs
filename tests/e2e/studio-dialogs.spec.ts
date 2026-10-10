import { projectMenu } from './studioNavigation';
import { expect, test } from '@playwright/test';

test('discard flow keeps nested modal, saves and continues; save cancellation and failure preserve the project', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  // autoFocus inside the modal must not steal its restoration target.
  await projectMenu(page, 'Novo projeto');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('project-menu')).toBeFocused();
  const name = 'dialog-flow-' + Date.now();
  await projectMenu(page, 'Novo projeto');
  await page.getByTestId('new-name').fill('Próximo projeto');
  await page.getByTestId('new-create').click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Novo projeto', exact: true })).toBeVisible();
  await expect(page.getByTestId('new-create')).toBeFocused();
  await page.getByTestId('new-create').click();
  await page.getByTestId('dialog-alternative').click();
  await expect(page.getByTestId('dialog-input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('new-project')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__editor.getState().project.scenes[0].layers.length)).toBe(1);
  await page.getByTestId('new-create').click();
  await page.getByTestId('dialog-alternative').click();
  await page.getByTestId('dialog-input').fill(name);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('new-project')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).__editor.getState().project.name)).toBe('Próximo projeto');
  // Open the saved original: the unsaved layer was persisted before replacement.
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(1);
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.route('**/api/project/save', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Disco indisponível' }) }));
  await projectMenu(page, 'Novo projeto');
  await page.getByTestId('new-create').click();
  await page.getByTestId('dialog-alternative').click();
  await expect(page.getByTestId('toast')).toContainText('Erro ao salvar');
  await expect(page.getByTestId('new-project')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__editor.getState().dirty)).toBe(true);
});

test('dependency warning selects only connected layers; component name validation and delete confirmation', async ({ page }) => {
  await page.goto('/');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  const ids = await page.evaluate(() => {
    const s = (window as any).__editor.getState();
    s.commit((p: any) => { const l = p.scenes[0].layers; l[2].parent = l[0].id; });
    const ids = s.project.scenes[0].layers.map((l: any) => l.id);
    (window as any).__editor.getState().selectLayers(ids.slice(0, 2)); return ids;
  });
  await page.getByTestId('precompose').click();
  await expect(page.getByRole('dialog')).toContainText('é filha de');
  await page.getByTestId('dialog-ok').click();
  expect(await page.evaluate(() => (window as any).__editor.getState().selectedLayerIds)).toEqual(ids.slice(0, 3));
  await page.getByTestId('make-component').click();
  await page.getByTestId('dialog-input').fill('123 inválido');
  await page.getByTestId('dialog-ok').click();
  await expect(page.getByRole('alert')).toContainText('começando com uma letra');
  await page.getByTestId('dialog-input').fill('painel-teste');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('edit-component-def')).toBeVisible();
  await page.getByTestId('edit-component-def').click();
  await page.getByTestId('def-delete').click();
  await expect(page.getByRole('alertdialog')).toContainText('1 camada(s)');
  await page.keyboard.press('Control+z');
  expect(await page.evaluate(() => (window as any).__editor.getState().project.components.length)).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('def-delete')).toBeFocused();
  await page.getByTestId('def-delete').click();
  await page.getByTestId('dialog-ok').click();
  await expect(page.getByTestId('component-def-dialog')).toHaveCount(0);
  const types = await page.evaluate(() => (window as any).__editor.getState().project.scenes[0].layers.map((l: any) => l.type));
  expect(types).toEqual(['comp', 'shape']);
});
