import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import type { EditorState } from '../../src/state/store';
import type { PlayerState } from '../../src/editor/player';

type Win = { __editor: { getState: () => EditorState }; __player: { getState: () => PlayerState } };

/** Salva um projeto de 10 s com a camada "box" (uma pasta por nome) e o abre no Studio; a repetição fica no padrão (ligada). */
async function openSaved(page: Page, request: APIRequestContext, name: string): Promise<string> {
  const p = project({ name, width: 640, height: 360, scenes: [scene('s', 10, [
    layer.rect({ id: 'box', name: 'Caixa', x: 320, y: 180, width: 120, height: 80, color: '#3366ff' }),
  ])] });
  const saved = await request.post('/api/project/save-as', { data: { name, fromDir: null, project: p, overwrite: true } });
  expect(saved.ok(), await saved.text()).toBe(true);
  const { dir } = await saved.json() as { dir: string };
  fs.rmSync(path.join(dir, '.motionlabs'), { recursive: true, force: true }); // a pasta é reaproveitada entre execuções
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate(({ dir, project }) => (window as unknown as Win).__editor.getState().loadProject(project, dir, dir), { dir, project: JSON.parse(JSON.stringify(p)) });
  return dir;
}

/** Depois de recarregar a página: abre de novo a mesma pasta. */
async function reopen(page: Page, dir: string) {
  await page.getByTestId('preview-canvas').waitFor();
  const proj = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  await page.evaluate(({ dir, project }) => (window as unknown as Win).__editor.getState().loadProject(project, dir, dir), { dir, project: proj });
}

function st(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as Win;
    const { time, playing } = w.__editor.getState();
    const { rate, direction, muted } = w.__player.getState();
    return { time, playing, rate, direction, muted };
  });
}

test('I/O: marca o trecho, repete só ele, lembra por projeto e Alt+I/Alt+O limpam', async ({ page, request }) => {
  const dir = await openSaved(page, request, 'inout-e2e');
  const setTime = (t: number) => page.evaluate((t) => (window as unknown as Win).__editor.getState().setTime(t), t);
  await setTime(2); await page.keyboard.press('i');
  await setTime(3); await page.keyboard.press('o');
  await expect(page.getByTestId('inout')).toHaveText(/2,0 s → 3,0 s/);
  await expect(page.getByTestId('io-band')).toBeVisible();
  await page.getByTestId('play').click();
  const seen: number[] = [];
  for (let i = 0; i < 15; i++) { seen.push((await st(page)).time); await page.waitForTimeout(100); }
  await page.getByTestId('play').click();
  expect(Math.min(...seen)).toBeGreaterThanOrEqual(2 - 1e-6);
  expect(Math.max(...seen)).toBeLessThan(3);
  expect(seen.some((t, i) => i > 0 && t < seen[i - 1])).toBe(true);           // deu a volta
  await page.reload(); await reopen(page, dir);                                // mesmo dir → mesmo trecho
  await expect(page.getByTestId('inout')).toHaveText(/2,0 s → 3,0 s/);
  await page.keyboard.press('Alt+i');
  await expect(page.getByTestId('inout')).toHaveText(/0,0 s → 3,0 s/);
  await page.keyboard.press('Alt+o');
  await expect(page.getByTestId('inout')).toHaveCount(0);
  await expect(page.getByTestId('io-band')).toHaveCount(0);
  expect(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).not.toMatch(/inPoint|outPoint/);
});

test('I/O: marcar num projeto ainda não salvo e salvar não perde o trecho; outro projeto não herda', async ({ page }) => {
  const p = project({ name: 'inout-novo', width: 640, height: 360, scenes: [scene('s', 10, [
    layer.rect({ id: 'box', name: 'Caixa', x: 320, y: 180, width: 120, height: 80, color: '#3366ff' }),
  ])] });
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  const json = JSON.parse(JSON.stringify(p));
  await page.evaluate((proj) => (window as unknown as Win).__editor.getState().loadProject(proj, null, null), json);
  const setTime = (t: number) => page.evaluate((t) => (window as unknown as Win).__editor.getState().setTime(t), t);
  await setTime(1); await page.keyboard.press('i');
  await setTime(4); await page.keyboard.press('o');
  await expect(page.getByTestId('inout')).toHaveText(/1,0 s → 4,0 s/);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().markSaved('D:/fake-inout-a', 'D:/fake-inout-a'));  // primeiro salvar
  await expect(page.getByTestId('inout')).toHaveText(/1,0 s → 4,0 s/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ml.inout:D:/fake-inout-a'))).toContain('"outPoint":4');
  await page.evaluate((proj) => (window as unknown as Win).__editor.getState().loadProject(proj, 'D:/fake-inout-b', 'D:/fake-inout-b'), json);   // outro projeto
  await expect(page.getByTestId('inout')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ml.inout:D:/fake-inout-b'))).toBeNull();
});
