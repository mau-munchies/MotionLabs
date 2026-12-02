// Agent requests made from the timeline (v1.5 B11–B12): the range tool on the ruler.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import type { EditorState } from '../../src/state/store';

type Win = { __editor: { getState: () => EditorState } };

/** Saves a project (one folder per name) with a 4 s scene — `box` "Caixa" 0–4 and `title` "Título" 2,5–4 — and opens it at 0 s, nothing selected. */
async function openSaved(page: Page, request: APIRequestContext, name: string): Promise<string> {
  const p = project({ name, width: 640, height: 360, scenes: [scene('s', 4, [
    layer.rect({ id: 'box', name: 'Caixa', x: 320, y: 180, width: 120, height: 80, color: '#3366ff' }),
    layer.text('Título', { id: 'title', name: 'Título', start: 2.5, duration: 1.5, x: 320, y: 100 }),
  ])] });
  const saved = await request.post('/api/project/save-as', { data: { name, fromDir: null, project: p, overwrite: true } });
  expect(saved.ok(), await saved.text()).toBe(true);
  const { dir } = await saved.json() as { dir: string };
  fs.rmSync(path.join(dir, '.motionlabs'), { recursive: true, force: true }); // the folder is reused between runs

  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate(({ dir, project }) => {
    const s = (window as unknown as Win).__editor.getState();
    s.loadProject(project, dir, dir);
    s.setTime(0);
    s.selectLayers([]);
  }, { dir, project: JSON.parse(JSON.stringify(p)) });
  return dir;
}

test('trecho: D e arrastar na régua viram pedido "range" com o quadro do meio', async ({ page, request }) => {
  const dir = await openSaved(page, request, 'trecho-e2e');
  await page.keyboard.press('d');
  await expect(page.getByTestId('tool-range')).toHaveAttribute('aria-pressed', 'true');
  const bar = (await page.getByTestId('layer-bar-box').boundingBox())!;
  const ruler = (await page.getByTestId('ruler').boundingBox())!;
  const xAt = (t: number) => bar.x + (bar.width * t) / 4;
  await page.mouse.move(xAt(1), ruler.y + ruler.height / 2);
  await page.mouse.down();
  await page.mouse.move(xAt(2), ruler.y + ruler.height / 2, { steps: 6 });
  await expect(page.getByTestId('range-live')).toBeVisible();
  await page.mouse.up();
  await page.getByTestId('dialog-input').fill('Acelere esta parte');
  await page.getByTestId('dialog-ok').click();
  await expect(page.getByTestId('range-draft')).toHaveCount(1);
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('requests-button').click();
  await expect(page.getByTestId('request-draft')).toContainText('1,0–2,0 s');
  await page.getByTestId('requests-send').click();
  const file = path.join(dir, '.motionlabs', 'requests.json');
  await expect.poll(() => fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).requests.length).toBe(1);
  const [r] = JSON.parse(fs.readFileSync(file, 'utf8')).requests;
  expect(r.kind).toBe('range');
  expect(r.from).toBeCloseTo(1, 1);
  expect(r.to).toBeCloseTo(2, 1);
  expect(r.time).toBeCloseTo(1.5, 1);
  expect(r.layerIds).toEqual(['box']);
  // requests.json lands before its PNGs (the first capture also starts the browser)
  await expect.poll(() => fs.existsSync(path.join(dir, r.image)), { timeout: 30_000 }).toBe(true);
});
