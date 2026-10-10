import { expect, test, type Page } from '@playwright/test';

// B5: variables — create one in the dialog, turn a text into a variable from the inspector, change the value → the preview changes
type Vars = Record<string, { type: string; value: string | number }>;
const state = (page: Page) =>
  page.evaluate(() => {
    const p = (window as unknown as { __editor: { getState: () => { project: { variables?: Vars; scenes: { layers: { type: string; props: { content?: string } }[] }[] } } } }).__editor.getState().project;
    return { variables: p.variables ?? {}, texts: p.scenes.flatMap((s) => s.layers).filter((l) => l.type === 'text').map((l) => l.props.content) };
  });
/** how much of the preview is not the background: a long text lights up many pixels, a dot almost none */
const ink = (page: Page) =>
  page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const bg = [d[0], d[1], d[2]];
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 90) n++;
    return n;
  });

test('variables: a text becomes a variable and its value drives the preview', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  const box = page.getByTestId('text-content');
  await expect(box).toBeVisible();
  await box.fill('MMMMMMMMMMMM MMMMMMMMMMMM');
  await page.waitForTimeout(200);
  const long = await ink(page);
  expect(long).toBeGreaterThan(500);

  // the inspector offers it, and applying it keeps the picture identical
  await page.getByTestId('text-to-variable').click();
  await expect.poll(async () => Object.keys((await state(page)).variables).length).toBe(1);
  const s = await state(page);
  const name = Object.keys(s.variables)[0];
  expect(s.variables[name]).toMatchObject({ type: 'text', value: 'MMMMMMMMMMMM MMMMMMMMMMMM' });
  expect(s.texts).toContain(`{{var.${name}}}`);
  await expect(page.getByTestId('text-variable-note')).toBeVisible();
  await page.waitForTimeout(200);
  expect(Math.abs((await ink(page)) - long)).toBeLessThan(long * 0.02);

  // change the value in the dialog → the preview changes at once
  await page.getByTestId('project-menu').click();
  await page.getByTestId('variables-button').click();
  await expect(page.getByTestId('variables-dialog')).toBeVisible();
  await page.getByTestId(`var-value-${name}`).fill('.');
  await page.waitForTimeout(250);
  expect(await ink(page)).toBeLessThan(long * 0.1);
  expect((await state(page)).variables[name].value).toBe('.');

  // create another variable by hand
  await page.getByTestId('var-new-name').fill('preco');
  await page.getByTestId('var-add').click();
  await expect(page.getByTestId('var-preco')).toBeVisible();
  await expect.poll(async () => (await state(page)).variables.preco?.type).toBe('text');
});
