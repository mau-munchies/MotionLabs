// v1.5 C5: faixa flutuante sobre o elemento selecionado — edita pelo caminho do Inspector.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { kf, layer, project, scene } from '../../src/sdk';
import { readRequests } from '../../src/node/requests';

type Win = { __editor: { getState: () => any } };
const NAME = 'faixa-e2e';
const IMAGE = path.resolve('tests/fixtures/test-image.png');

const layerOf = (page: Page, id: string) => page.evaluate((lid) => (window as unknown as Win).__editor.getState().project.scenes[0].layers.find((l: any) => l.id === lid), id);
const assetCount = (page: Page) => page.evaluate(() => (window as unknown as Win).__editor.getState().project.assets.length as number);
const select = (page: Page, ids: string[]) => page.evaluate((v) => (window as unknown as Win).__editor.getState().selectLayers(v), ids);

/** Saves a 640x360 project ("Título" text, "Caixa" rect fading in 0→2 s, an image) with the playhead at 1 s and opens it. */
async function openSaved(page: Page, request: APIRequestContext): Promise<string> {
  const saved = await request.post('/api/project/save-as', { data: { name: NAME, fromDir: null, project: project({ name: NAME, width: 640, height: 360, scenes: [scene('Cena', 4, [])] }), overwrite: true } });
  expect(saved.ok(), await saved.text()).toBe(true);
  const { dir } = await saved.json() as { dir: string };
  fs.rmSync(path.join(dir, '.motionlabs'), { recursive: true, force: true }); // a pasta é reaproveitada entre execuções
  const png = fs.readFileSync(IMAGE);
  const up = await request.post(`/api/assets?dir=${encodeURIComponent(dir)}&name=test-image.png`, { data: png, headers: { 'Content-Type': 'application/octet-stream' } });
  expect(up.ok(), await up.text()).toBe(true);
  const stored = await up.json() as Record<string, unknown>;
  const asset = { id: 'as_img', ...stored, width: png.readUInt32BE(16), height: png.readUInt32BE(20) } as never;
  const p = project({ name: NAME, width: 640, height: 360, assets: [asset], scenes: [
    scene('Cena', 4, [
      layer.text('Título', { id: 'title', name: 'Título', x: 320, y: 120, size: 48 }),
      layer.rect({ id: 'box', name: 'Caixa', x: 320, y: 240, width: 120, height: 80, color: '#cc3344', keys: { opacity: [kf(0, 0), kf(2, 1)] } }),
      layer.image(asset, { id: 'img', name: 'Foto', x: 540, y: 90, width: 100 }),
    ]),
  ] });
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate(({ dir, project }) => {
    const s = (window as unknown as Win).__editor.getState();
    s.loadProject(project, dir, dir);
    (window as unknown as Win).__editor.getState().setTime(1);
  }, { dir, project: JSON.parse(JSON.stringify(p)) });
  return dir;
}

const strip = (page: Page) => page.getByTestId('floating-strip');

test('faixa flutuante: acima da seleção, edita pelo caminho do Inspector, some no arraste e na seleção múltipla', async ({ page, request }) => {
  await openSaved(page, request);

  // texto: a faixa fica acima da caixa de seleção
  await select(page, ['title']);
  await expect(strip(page)).toBeVisible();
  await expect(strip(page)).toHaveAttribute('role', 'toolbar');
  await expect(strip(page)).toHaveAttribute('data-below', 'false');
  const sel = (await page.locator('.sel-box').boundingBox())!, bar = (await strip(page).boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(sel.y + 0.5);
  for (const id of ['strip-font', 'strip-size', 'strip-weight', 'strip-color', 'strip-opacity', 'strip-ask']) await expect(page.getByTestId(id)).toBeVisible();

  // tamanho: 72 + Enter; Ctrl+Z desfaz num passo só
  await page.getByTestId('strip-size').fill('72');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await layerOf(page, 'title')).props.fontSize).toBe(72);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await layerOf(page, 'title')).props.fontSize).toBe(48);

  // forma: sem fonte, com preenchimento; opacidade 30 % cai num keyframe novo em 1 s (a propriedade já é animada; em 1 s a interpolação dá 50 %, então 50 não mudaria nada)
  await select(page, ['box']);
  await expect(page.getByTestId('strip-fill')).toBeVisible();
  await expect(page.getByTestId('strip-font')).toHaveCount(0);
  await page.getByTestId('strip-opacity').fill('30');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await layerOf(page, 'box')).keyframes.opacity.length).toBe(3);
  const keys = (await layerOf(page, 'box')).keyframes.opacity as { time: number; value: number }[];
  expect(keys.find((k) => Math.abs(k.time - 1) < 1e-6)?.value).toBe(0.3);
  await expect(page.getByTestId('prop-opacity')).toHaveValue('0.3');

  // arraste: a faixa some enquanto a caixa se move e volta ao soltar
  const canvas = (await page.getByTestId('preview-canvas').boundingBox())!;
  const cx = canvas.x + canvas.width * 0.5, cy = canvas.y + canvas.height * (240 / 360);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy + 30, { steps: 5 });
  await expect(strip(page)).toHaveCount(0);
  await page.mouse.up();
  await expect(strip(page)).toBeVisible();

  // seleção múltipla: sem faixa
  await select(page, ['box', 'title']);
  await expect(strip(page)).toHaveCount(0);
});

test('imagem: opacidade e trocar mídia', async ({ page, request }) => {
  await openSaved(page, request);
  await select(page, ['img']);
  await expect(page.getByTestId('strip-opacity')).toBeVisible();
  await expect(page.getByTestId('strip-media')).toBeVisible();
  await expect(page.getByTestId('strip-font')).toHaveCount(0);

  const before = (await layerOf(page, 'img')).props.assetId as string;
  // a mesma imagem com 16 bytes a mais depois do IEND: outro hash, PNG válido
  const png = fs.readFileSync(IMAGE);
  await page.getByTestId('strip-media-input').setInputFiles({ name: 'foto-nova.png', mimeType: 'image/png', buffer: Buffer.concat([png, Buffer.alloc(16)]) });
  await expect.poll(async () => (await layerOf(page, 'img')).props.assetId).not.toBe(before);
  expect(await assetCount(page)).toBe(2);
});

test('perto do topo a faixa vai para baixo', async ({ page, request }) => {
  await openSaved(page, request);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().commit((p: any) => { p.scenes[0].layers.find((l: any) => l.id === 'title').y = 12; }));
  await select(page, ['title']);
  await expect(strip(page)).toBeVisible();
  await expect(strip(page)).toHaveAttribute('data-below', 'true');
  const sel = (await page.locator('.sel-box').boundingBox())!, bar = (await strip(page).boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(sel.y + sel.height - 0.5);
});

test('a faixa nunca fica sob a doca de ferramentas nem sob a barra do player', async ({ page, request }) => {
  await openSaved(page, request);
  // a camada ocupa o quadro todo: sem espaço acima nem abaixo, a faixa tem de parar nos limites do palco
  await page.evaluate(() => (window as unknown as Win).__editor.getState().commit((p: any) => { const l = p.scenes[0].layers.find((l: any) => l.id === 'box'); l.x = 320; l.y = 180; l.props.width = 640; l.props.height = 360; }));
  await select(page, ['box']);
  await expect(strip(page)).toBeVisible();
  const bar = (await strip(page).boundingBox())!;
  const dock = (await page.getByRole('toolbar', { name: 'Adicionar camadas' }).boundingBox())!;
  const pbar = (await page.locator('.pbar').boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(dock.y + dock.height);
  expect(bar.y + bar.height).toBeLessThanOrEqual(pbar.y);
});

test('trocar mídia com arquivo do tipo errado: aviso e nada entra no projeto', async ({ page, request }) => {
  await openSaved(page, request);
  await select(page, ['img']);
  const before = (await layerOf(page, 'img')).props.assetId as string;
  const assets = await assetCount(page);
  await page.getByTestId('strip-media-input').setInputFiles({ name: 'clipe.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(32) });
  await expect(page.getByTestId('toast').filter({ hasText: 'Esta camada é uma imagem' })).toBeVisible();
  expect(await assetCount(page)).toBe(assets);
  expect((await layerOf(page, 'img')).props.assetId).toBe(before);
  // nenhum passo de desfazer foi gasto: Ctrl+Z não reverte nada que existia antes (o tamanho da imagem segue o mesmo)
  const w = (await layerOf(page, 'img')).props.width;
  await page.keyboard.press('Control+z');
  expect((await layerOf(page, 'img')).props.width).toBe(w);
  expect(await assetCount(page)).toBe(assets);
});

test('com réguas ligadas a faixa não entra sob elas', async ({ page, request }) => {
  await openSaved(page, request);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().commit((p: any) => { p.scenes[0].layers.find((l: any) => l.id === 'title').x = -3000; }));
  await select(page, ['title']);
  await expect(strip(page)).toBeVisible();
  const area = (await page.getByTestId('preview-area').boundingBox())!;
  await expect(page.getByTestId('rulers')).toBeVisible(); // ligadas de fábrica: 20 px de régua + 8 px de folga
  await expect.poll(async () => (await strip(page).boundingBox())!.x - area.x).toBeCloseTo(28, 0);
  await page.getByTestId('preview-area').hover();
  await page.keyboard.press('Shift+R');
  await expect(page.getByTestId('rulers')).toHaveCount(0);
  await expect.poll(async () => (await strip(page).boundingBox())!.x - area.x).toBeCloseTo(8, 0);
});

/** Segura o botão de mover da faixa e leva o ponteiro a (fx, fy) do quadro (0–1), sem soltar. */
async function dragFromMove(page: Page, to: [number, number]) {
  const btn = (await page.getByTestId('strip-move').boundingBox())!;
  const canvas = (await page.getByTestId('preview-canvas').boundingBox())!;
  await page.mouse.move(btn.x + btn.width / 2, btn.y + btn.height / 2);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width * to[0], canvas.y + canvas.height * to[1], { steps: 6 });
}

test('apontar para mover vira pedido move que o agente lê', async ({ page, request }) => {
  const dir = await openSaved(page, request);
  await select(page, ['box']);
  await dragFromMove(page, [0.8, 0.3]);
  await expect(page.getByTestId('move-arrow')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByTestId('move-arrow')).toHaveCount(0);
  await expect(page.getByTestId('dialog-input')).toHaveValue('Mover “Caixa” para cá');
  await page.getByTestId('dialog-ok').click();

  await expect(page.getByTestId('requests-count')).toHaveText('1');
  await expect(page.locator('.annot .a-move')).toBeVisible();
  await page.getByTestId('requests-button').click();
  await page.getByTestId('requests-send').click();
  await expect.poll(() => readRequests(dir).length).toBe(1);
  const [r] = readRequests(dir);
  expect(r).toMatchObject({ kind: 'move', layerId: 'box', layerName: 'Caixa', time: 1, text: 'Mover “Caixa” para cá' });
  expect(r.points![0][0]).toBeCloseTo(0.5, 2);
  expect(r.points![0][1]).toBeCloseTo(0.6667, 2);
  expect(r.points![1][0]).toBeCloseTo(0.8, 2);
  expect(r.points![1][1]).toBeCloseTo(0.3, 2);
});

test('apontar para mover: Esc cancela e um clique só ensina o gesto', async ({ page, request }) => {
  await openSaved(page, request);
  await select(page, ['box']);
  await dragFromMove(page, [0.8, 0.3]);
  await expect(page.getByTestId('move-arrow')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('move-arrow')).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByTestId('dialog-input')).toHaveCount(0);
  await expect(page.getByTestId('requests-count')).toHaveCount(0);

  await page.getByTestId('strip-move').click(); // sem arrastar (< 8 px)
  await expect(page.getByTestId('toast').filter({ hasText: 'Arraste do botão até onde a camada deve ir' })).toBeVisible();
  await expect(page.getByTestId('dialog-input')).toHaveCount(0);
});
