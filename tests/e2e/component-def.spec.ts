import { answerDialogs } from './answerDialogs';
import { expect, test, type Page } from '@playwright/test';

type State = {
  project: {
    components: { name: string; params: Record<string, unknown>; layers: unknown[] }[];
    scenes: { layers: { type: string; props: { ref?: string; params?: Record<string, unknown> } }[] }[];
  };
};
const state = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => unknown } }).__editor.getState())) as State);

test('edit a project component definition: rename a param → template + instance, one undo', async ({ page }) => {
  test.setTimeout(180_000);
  await answerDialogs(page, { prompt: 'cartao' });
  await page.goto('/');
  // "Criar componente" is offered for a multi-selection (properties panel)
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  const ids = (await state(page)).project.scenes[0].layers.map((l) => (l as unknown as { id: string }).id);
  await page.evaluate((ids) => (window as unknown as { __editor: { getState: () => { selectLayers: (i: string[]) => void } } }).__editor.getState().selectLayers(ids), ids);
  await page.getByTestId('make-component').click();
  await expect.poll(async () => (await state(page)).project.components.map((c) => c.name)).toEqual(['cartao']);
  const before = (await state(page)).project.components[0];
  const oldKey = Object.keys(before.params)[0]; // texto1 (the text became a param)

  await page.getByTestId('edit-component-def').click();
  await expect(page.getByTestId('component-def-dialog')).toBeVisible();
  await expect(page.getByTestId('protect-bar')).toBeVisible();
  await expect(page.getByTestId('def-preview').locator('canvas')).toHaveCount(3);
  // built-in names are refused
  await page.getByTestId('def-name').fill('lower-third');
  await expect(page.getByTestId('def-problems')).toContainText('biblioteca');
  await expect(page.getByTestId('def-save')).toBeDisabled();
  await page.getByTestId('def-name').fill('cartao');
  await page.getByTestId('def-param-key').first().fill('titulo');
  await page.getByTestId('def-save').click();

  const after = await state(page);
  expect(Object.keys(after.project.components[0].params)).toContain('titulo');
  expect(JSON.stringify(after.project.components[0].layers)).toContain('{{params.titulo}}');
  const inst = after.project.scenes[0].layers.find((l) => l.type === 'component')!;
  expect(Object.keys(inst.props.params ?? {})).not.toContain(oldKey);

  // one undo brings the whole edit back
  await page.keyboard.press('Control+z');
  await expect.poll(async () => Object.keys((await state(page)).project.components[0].params)).toContain(oldKey);
});
