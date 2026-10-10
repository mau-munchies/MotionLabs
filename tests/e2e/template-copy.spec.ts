import { projectMenu } from './studioNavigation';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const ROOT = process.cwd(); // playwright runs from the repo root
/** every file under examples/projects/<template>/assets (the templates must never change) */
const templateFiles = () => {
  const base = path.join(ROOT, 'examples', 'projects');
  const out: string[] = [];
  for (const t of fs.readdirSync(base)) {
    const a = path.join(base, t, 'assets');
    if (fs.existsSync(a)) for (const f of fs.readdirSync(a)) out.push(`${t}/${f}`);
  }
  return out.sort();
};

test('a project opened from a template works on a copy: importing before "Salvar como" never writes into the template', async ({ page }) => {
  const before = templateFiles();
  await page.goto('/');
  await projectMenu(page, 'Novo projeto');
  await page.getByTestId('new-start-template').click();
  await page.getByTestId('new-template-0').click();
  await page.getByTestId('new-create').click();
  await expect(page.getByText(/Novo a partir de/)).toBeVisible();

  // a tiny PNG imported through the toolbar
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpl-'));
  const png = path.join(dir, 'ponto.png');
  fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('import').click();
  await (await chooser).setFiles(png);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __editor: { getState: () => { project: { assets: { originalName: string }[] } } } }).__editor.getState().project.assets.some((a) => a.originalName === 'ponto.png')))
    .toBe(true);

  expect(templateFiles()).toEqual(before);
  fs.rmSync(dir, { recursive: true, force: true });
});
