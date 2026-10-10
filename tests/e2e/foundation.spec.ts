import { inspectorSection, projectMenu, stageTool } from './studioNavigation';
import { answerDialogs } from './answerDialogs';
import { expect, test, type Page } from '@playwright/test';

type L = { id: string; name: string; type: string; parent?: string | null; motionPath?: { points: unknown[] } | null; expressions?: Record<string, unknown>; keyframes: Record<string, unknown[]> };
const layers = (page: Page) =>
  page.evaluate(() => (window as unknown as { __editor: { getState: () => { project: { scenes: { layers: L[] }[] } } } }).__editor.getState().project.scenes[0].layers.map((l) => JSON.parse(JSON.stringify(l))) as L[]);

test('null + parent, expression, motion path and animated prop survive save → reopen', async ({ page }) => {
  const NAME = `fund-${Date.now()}`;
  await answerDialogs(page, { prompt: NAME });
  await page.goto('/');

  // a null and a rectangle parented to it
  await stageTool(page, 'add-null');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  const nullId = (await layers(page)).find((l) => l.type === 'null')!.id;
  await page.getByTestId('parent-select').selectOption(nullId);
  expect((await layers(page)).find((l) => l.type === 'shape')!.parent).toBe(nullId);

  // animate the rectangle width (props.width) with a keyframe
  await page.getByTestId('kf-toggle-props.width').click();
  expect(Object.keys((await layers(page)).find((l) => l.type === 'shape')!.keyframes)).toContain('props.width');

  // expression: wiggle on rotation
  await inspectorSection(page, 'Expressões');
  await page.locator('form select[name="path"]').selectOption('rotation');
  await page.locator('form select[name="type"]').selectOption('wiggle');
  await page.getByTestId('add-expression').click();
  await expect(page.getByTestId('expr-rotation-wiggle')).toBeVisible();

  // motion path from the current position
  await inspectorSection(page, 'Trajetória');
  await page.getByTestId('make-motion-path').click();
  await expect(page.getByTestId('motion-path')).toBeVisible();

  const before = (await layers(page)).find((l) => l.type === 'shape')!;
  expect(before.motionPath!.points.length).toBeGreaterThanOrEqual(2);

  // save, reload, reopen: every new field is kept
  await page.getByTestId('save').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __editor: { getState: () => { dirty: boolean } } }).__editor.getState().dirty)).toBe(false);
  await page.reload();
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(NAME) }).click();
  await expect(page.getByTestId('layers').locator('li')).toHaveCount(2);
  const after = (await layers(page)).find((l) => l.type === 'shape')!;
  expect(after.parent).toBe(nullId);
  expect(after.expressions).toEqual(before.expressions);
  expect(after.motionPath).toEqual(before.motionPath);
  expect(after.keyframes).toEqual(before.keyframes);
});
