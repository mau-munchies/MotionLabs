import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

// color grade of the whole frame (Configurações → Cor do vídeo) and a dropped .cube LUT
type Grade = { exposure: number; contrast: number; saturation: number; temperature: number; lut?: string; lutAmount: number };
const grade = (page: Page) =>
  page.evaluate(() => (window as unknown as { __editor: { getState: () => { project: { settings: { grade?: Grade } } } } }).__editor.getState().project.settings.grade ?? null);
/** average R, G, B of the preview */
const avg = (page: Page) =>
  page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const s = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < d.length; i += 4 * 97) {
      s[0] += d[i];
      s[1] += d[i + 1];
      s[2] += d[i + 2];
      n++;
    }
    return s.map((v) => v / n);
  });
const setField = async (page: Page, id: string, value: string) => {
  const f = page.getByTestId(id);
  await f.fill(value);
  await f.press('Enter');
};

test('grade: exposure, saturation and a dropped .cube LUT change the preview; removing restores it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.waitForTimeout(150);
  const base = await avg(page);

  await page.getByRole('button', { name: 'Configurações do projeto' }).first().click();
  await expect(page.getByTestId('grade-section')).toBeVisible();
  await setField(page, 'grade-exposure', '1');
  await expect.poll(async () => (await grade(page))?.exposure).toBe(1);
  await page.waitForTimeout(150);
  const bright = await avg(page);
  expect(bright[0] + bright[1] + bright[2]).toBeGreaterThan(base[0] + base[1] + base[2] + 30);

  // a clamped value equal to the current one is not an undo step (QA P3-61)
  const pastLen = () => page.evaluate(() => (window as unknown as { __editor: { getState: () => { past: unknown[] } } }).__editor.getState().past.length);
  const before = await pastLen();
  await setField(page, 'grade-exposure', '9'); // clamps to 4 → a real change
  await setField(page, 'grade-exposure', '12'); // clamps to 4 again → nothing changes
  await expect.poll(async () => (await grade(page))?.exposure).toBe(4);
  expect((await pastLen()) - before).toBeLessThanOrEqual(1);

  await setField(page, 'grade-exposure', '0');
  await setField(page, 'grade-saturation', '0');
  await page.waitForTimeout(150);
  const grey = await avg(page);
  expect(Math.abs(grey[0] - grey[2])).toBeLessThan(2);

  // an inverting LUT dropped through Importar grades the whole video
  await setField(page, 'grade-saturation', '1');
  await page.keyboard.press('Escape');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cube-'));
  const cube = path.join(dir, 'inverte.cube');
  const lines = ['TITLE "inverte"', 'LUT_3D_SIZE 2'];
  for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) lines.push(`${1 - r} ${1 - g} ${1 - b}`);
  fs.writeFileSync(cube, lines.join('\n') + '\n');
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('import').click();
  await (await chooser).setFiles(cube);
  const pastBeforeImport = await pastLen();
  await expect.poll(async () => (await grade(page))?.lut ?? '').toMatch(/^as/);
  // asset + grade from one import = one undo step (QA P3-73)
  expect((await pastLen()) - pastBeforeImport).toBeLessThanOrEqual(1);
  await page.waitForTimeout(200);
  const inverted = await avg(page);
  expect(Math.abs(inverted[0] - (255 - base[0]))).toBeLessThan(6);

  await page.getByRole('button', { name: 'Configurações do projeto' }).first().click();
  await page.getByTestId('grade-reset').click();
  await expect.poll(() => grade(page)).toBeNull();
  await page.waitForTimeout(150);
  const back = await avg(page);
  expect(back.map(Math.round)).toEqual(base.map(Math.round));
  fs.rmSync(dir, { recursive: true, force: true });
});
