import { projectMenu } from './studioNavigation';
import { answerDialogs } from './answerDialogs';
import { expect, test, type Page } from '@playwright/test';
import type { Project } from '../../src/model/schema';
const state = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __editor: { getState: () => { project: Project; dirty: boolean } } }).__editor.getState();
  return { project: JSON.parse(JSON.stringify(s.project)) as Project, dirty: s.dirty };
});
async function field(page: Page, id: string, v: string) { const f=page.getByTestId(id); await f.fill(v); await f.press('Enter'); }

test('3D controls: initial edit, undo, keyframes, perspective and save/reopen', async ({ page }) => {
  const name = 'space3d-ui-' + Date.now();
  await answerDialogs(page, { prompt: name });
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await field(page, 'prop-rotationX', '20');
  await field(page, 'prop-rotationY', '-30');
  await field(page, 'prop-z', '250');
  let l = (await state(page)).project.scenes[0].layers[0];
  expect([l.rotationX, l.rotationY, l.z]).toEqual([20, -30, 250]);
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('prop-z')).toHaveValue('0');
  await field(page, 'prop-z', '250');
  await page.getByTestId('kf-toggle-rotationY').click();
  await page.evaluate(() => (window as unknown as { __editor: { getState: () => { setTime: (t: number) => void } } }).__editor.getState().setTime(1));
  await field(page, 'prop-rotationY', '40');
  l = (await state(page)).project.scenes[0].layers[0];
  expect(l.keyframes.rotationY.map(k => k.value)).toEqual([-30, 40]);
  await page.getByRole('button', { name: 'Configurações do projeto' }).first().click();
  await field(page, 'perspective', '900');
  await page.getByTestId('auto-motion-blur').check();
  await page.keyboard.press('Escape');
  await page.getByTestId('save').click();
  await expect.poll(async () => (await state(page)).dirty).toBe(false);
  const saved = (await state(page)).project;
  await page.reload();
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await expect.poll(async () => (await state(page)).project.settings.perspective).toBe(900);
  const reopened = (await state(page)).project;
  expect(reopened.scenes).toEqual(saved.scenes);
  expect(reopened.settings.autoMotionBlur).toBe(true);
});
