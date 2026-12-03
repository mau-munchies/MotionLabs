// Agent requests made from the timeline (v1.5 B11–B12): the range tool on the ruler and the clickable gap on a layer row.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import type { EditorState } from '../../src/state/store';

type Win = { __editor: { getState: () => EditorState } };

/** Saves a project (one folder per name) with a 4 s scene — `box` "Caixa" 0–4 and `title` "Título" 2,5–4 — and opens it at 0 s, nothing selected. */
async function openSaved(page: Page, request: APIRequestContext, name: string): Promise<string> {
  return openProject(page, request, project({ name, width: 640, height: 360, scenes: [scene('s', 4, [
    layer.rect({ id: 'box', name: 'Caixa', x: 320, y: 180, width: 120, height: 80, color: '#3366ff' }),
    layer.text('Título', { id: 'title', name: 'Título', start: 2.5, duration: 1.5, x: 320, y: 100 }),
  ])] }));
}

/** Same, with a 4 s scene where `bg` "Fundo" fills 0–4 and `box` "Caixa" sits on 1–3 (a gap on each side of it). */
async function openSavedGap(page: Page, request: APIRequestContext, name: string): Promise<string> {
  return openProject(page, request, project({ name, width: 640, height: 360, scenes: [scene('s', 4, [
    layer.rect({ id: 'bg', name: 'Fundo', x: 320, y: 180, width: 640, height: 360, color: '#101820' }),
    layer.rect({ id: 'box', name: 'Caixa', start: 1, duration: 2, x: 320, y: 180, width: 120, height: 80, color: '#3366ff' }),
  ])] }));
}

async function openProject(page: Page, request: APIRequestContext, p: ReturnType<typeof project>): Promise<string> {
  const name = p.name;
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

test('vão: "+" na linha vazia abre "O que entra aqui?" e vira pedido "gap"', async ({ page, request }) => {
  const dir = await openSavedGap(page, request, 'vao-e2e'); // cena 4 s: 'bg' "Fundo" 0–4, 'box' "Caixa" 1–3
  await page.getByTestId('gap-before-box').click();
  await expect(page.getByTestId('gap-context')).toHaveText('De 0,0 s a 1,0 s, antes de "Caixa" entrar. Toca: Fundo.');
  await page.getByRole('button', { name: 'Uma legenda' }).click();
  await expect(page.getByLabel('Pedido para o vão')).toHaveValue('Uma legenda');
  await page.getByTestId('gap-send').click();
  await page.getByTestId('requests-button').click();
  await page.getByTestId('requests-send').click();
  const file = path.join(dir, '.motionlabs', 'requests.json');
  await expect.poll(() => fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).requests.length).toBe(1);
  const [r] = JSON.parse(fs.readFileSync(file, 'utf8')).requests;
  expect(r).toMatchObject({ kind: 'gap', from: 0, to: 1, time: 0.5, rowLayerId: 'box', after: 'box', text: 'Uma legenda' });
  expect(r.before).toBeUndefined();
  await expect.poll(() => fs.existsSync(path.join(dir, r.image)), { timeout: 30_000 }).toBe(true);
});

test('vão: abrir o "+" de um vão fecha o popover do outro (só um aberto)', async ({ page, request }) => {
  await openSavedGap(page, request, 'vao-um-so-e2e');
  await page.getByTestId('gap-before-box').click();
  await expect(page.getByTestId('gap-context')).toHaveCount(1);
  await expect(page.getByTestId('gap-context')).toContainText('antes de "Caixa" entrar');
  await page.getByTestId('gap-after-box').click();
  await expect(page.getByTestId('gap-context')).toHaveCount(1);
  await expect(page.getByTestId('gap-context')).toContainText('depois que "Caixa" sai');
  await expect(page.getByTestId('gap-before-box')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('gap-after-box')).toHaveAttribute('aria-expanded', 'true');
});

test('trecho: Esc no meio do arraste não deixa faixa fantasma ao voltar à ferramenta', async ({ page, request }) => {
  await openSaved(page, request, 'trecho-esc-e2e');
  await page.keyboard.press('d');
  const bar = (await page.getByTestId('layer-bar-box').boundingBox())!;
  const ruler = (await page.getByTestId('ruler').boundingBox())!;
  const xAt = (t: number) => bar.x + (bar.width * t) / 4;
  await page.mouse.move(xAt(1), ruler.y + ruler.height / 2);
  await page.mouse.down();
  await page.mouse.move(xAt(2), ruler.y + ruler.height / 2, { steps: 4 });
  await expect(page.getByTestId('range-live')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.up();
  await page.keyboard.press('d');
  await expect(page.getByTestId('tool-range')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('range-ruler')).toBeVisible();
  await expect(page.getByTestId('range-live')).toHaveCount(0);
});

test('trecho na segunda cena: from, to, time e layerIds vão em tempo do FILME', async ({ page, request }) => {
  // cena 'a' 0–3 s (camada 'a1'); cena 'b' 3–7 s (camada 'b1' 0–4 s locais, 'b2' em 1,5–2,5 s locais = 4,5–5,5 s do filme)
  const dir = await openProject(page, request, project({ name: 'trecho-2cenas-e2e', width: 640, height: 360, scenes: [
    scene('a', 3, [layer.rect({ id: 'a1', name: 'Antes', x: 320, y: 180, width: 100, height: 60, color: '#aa3333' })]),
    scene('b', 4, [
      layer.rect({ id: 'b1', name: 'Fundo B', x: 320, y: 180, width: 640, height: 360, color: '#101820' }),
      layer.rect({ id: 'b2', name: 'Detalhe', start: 1.5, duration: 1, x: 320, y: 180, width: 120, height: 80, color: '#3366ff' }),
    ]),
  ] }));
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(3.5)); // a timeline mostra a cena sob o playhead
  await page.keyboard.press('d');
  await expect(page.getByTestId('tool-range')).toHaveAttribute('aria-pressed', 'true');
  const bar = (await page.getByTestId('layer-bar-b1').boundingBox())!; // film 3–7
  const ruler = (await page.getByTestId('ruler').boundingBox())!;
  const xAt = (t: number) => bar.x + (bar.width * (t - 3)) / 4;
  await page.mouse.move(xAt(4), ruler.y + ruler.height / 2);
  await page.mouse.down();
  await page.mouse.move(xAt(5), ruler.y + ruler.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.getByTestId('dialog-input').fill('Mais devagar');
  await page.getByTestId('dialog-ok').click();
  await page.getByTestId('requests-button').click();
  await expect(page.getByTestId('request-draft')).toContainText('4,0–5,0 s');
  await page.getByTestId('requests-send').click();
  const file = path.join(dir, '.motionlabs', 'requests.json');
  await expect.poll(() => fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).requests.length).toBe(1);
  const [r] = JSON.parse(fs.readFileSync(file, 'utf8')).requests;
  expect(r.kind).toBe('range');
  expect(r.from).toBeCloseTo(4, 1);
  expect(r.to).toBeCloseTo(5, 1);
  expect(r.time).toBeCloseTo(4.5, 1);
  expect([...r.layerIds].sort()).toEqual(['b1', 'b2']); // só o que toca o trecho, e nada da cena 'a'
  expect(r.sceneName).toBe('b'); // a cena do quadro do meio
  await expect.poll(() => fs.existsSync(path.join(dir, r.image)), { timeout: 30_000 }).toBe(true);
});
