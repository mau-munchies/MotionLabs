// v1.5 C4: Ctrl+K — one search box for layers, scenes, actions, projects and stage view toggles.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';

type Win = { __editor: { getState: () => any } };
const NAME = 'paleta-e2e';
const produtoLayers = (page: Page) => page.evaluate(() => (window as unknown as Win).__editor.getState().project.scenes.find((s: any) => s.name === 'Produto').layers.length as number);
const selected = (page: Page) => page.evaluate(() => (window as unknown as Win).__editor.getState().selectedLayerIds as string[]);

/** Saves a 640x360 project ("Abertura" 0-2 s with "Fundo"; "Produto" 2-4 s with the text "Legenda" starting at 0.6) and opens it. */
async function openSaved(page: Page, request: APIRequestContext): Promise<string> {
  const p = project({ name: NAME, width: 640, height: 360, scenes: [
    scene('Abertura', 2, [layer.rect({ id: 'fundo', name: 'Fundo', x: 320, y: 180, width: 640, height: 360, color: '#223344' })]),
    scene('Produto', 2, [layer.text('Legenda', { id: 'legenda', name: 'Legenda', x: 320, y: 180, start: 0.6, size: 40 })]),
  ] });
  const saved = await request.post('/api/project/save-as', { data: { name: NAME, fromDir: null, project: p, overwrite: true } });
  expect(saved.ok(), await saved.text()).toBe(true);
  const { dir } = await saved.json() as { dir: string };
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate(({ dir, project }) => (window as unknown as Win).__editor.getState().loadProject(project, dir, dir), { dir, project: JSON.parse(JSON.stringify(p)) });
  return dir;
}

const palette = (page: Page) => page.getByTestId('command-palette');
const input = (page: Page) => page.getByTestId('palette-input');
async function openPalette(page: Page, query?: string) {
  await page.keyboard.press('Control+k');
  await expect(palette(page)).toBeVisible();
  await expect(input(page)).toBeFocused();
  if (query !== undefined) await input(page).fill(query);
}
const item = (page: Page, text: string) => page.getByTestId('palette-item').filter({ hasText: text });

test('Ctrl+K: camada, ação, vista e projeto pela busca', async ({ page, request }) => {
  const dir = await openSaved(page, request);

  // camada: 'leg' → Legenda em Produto · 2,6 s; Enter leva a agulha até lá e seleciona
  await openPalette(page, 'leg');
  const first = page.getByTestId('palette-item').first();
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await expect(first).toContainText('Legenda');
  await expect(first).toContainText('Produto · 2,6 s');
  await page.keyboard.press('Enter');
  await expect(palette(page)).toHaveCount(0);
  expect(await selected(page)).toEqual(['legenda']);
  expect(await page.evaluate(() => (window as unknown as Win).__editor.getState().time as number)).toBeCloseTo(2.6, 2);

  // ação com a tecla ao lado: Duplicar camada (Ctrl + D)
  await openPalette(page, 'dupl');
  const dup = item(page, 'Duplicar camada');
  await expect(dup).toContainText('Ctrl + D');
  await expect(dup).toHaveAttribute('aria-selected', 'true');
  expect(await produtoLayers(page)).toBe(1);
  await page.keyboard.press('Enter');
  await expect(palette(page)).toHaveCount(0);
  await expect.poll(() => produtoLayers(page)).toBe(2);

  // vista: Réguas liga/desliga
  const ruler = page.getByTestId('ruler-top');
  const rulerBefore = await ruler.count();
  await openPalette(page, 'regua');
  await expect(item(page, 'Réguas')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(ruler).toHaveCount(rulerBefore ? 0 : 1);

  // projeto: a lista vem de /api/projects; com alterações não salvas pergunta antes de descartar
  await openPalette(page, NAME);
  const group = page.locator('[data-testid="palette-group"][data-group="Projetos"]');
  await expect(group).toBeVisible();
  await expect(group.getByTestId('palette-item')).toContainText(NAME);
  await page.keyboard.press('Enter');
  await expect(palette(page)).toHaveCount(0);
  await expect(page.getByRole('alertdialog', { name: 'Descartar alterações?' })).toBeVisible();
  await page.getByTestId('dialog-ok').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as Win).__editor.getState().savedDir as string)).toBe(dir);
  await expect.poll(() => produtoLayers(page)).toBe(1); // reaberto do disco: a cópia sumiu

  // teclado: ↓ move o destaque, Esc fecha
  await openPalette(page);
  const items = page.getByTestId('palette-item');
  await expect(items.nth(0)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(items.nth(0)).toHaveAttribute('aria-selected', 'false');
  await page.keyboard.press('Escape');
  await expect(palette(page)).toHaveCount(0);
});

test('o destaque escolhido com ↓ fica no mesmo comando quando o grupo Projetos chega depois', async ({ page, request }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/projects', async (route) => { await gate; await route.continue(); });
  await openSaved(page, request);
  await openPalette(page);
  const items = page.getByTestId('palette-item');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(2)).toHaveAttribute('aria-selected', 'true');
  const chosen = await items.nth(2).getAttribute('data-command');
  const group = page.locator('[data-testid="palette-group"][data-group="Projetos"]');
  await expect(group).toHaveCount(0);
  release();
  await expect(group).toBeVisible();
  await expect(page.locator('[data-testid="palette-item"][aria-selected="true"]')).toHaveAttribute('data-command', chosen!);
  // digitar volta ao melhor acerto
  await input(page).fill(NAME);
  await expect(items.first()).toHaveAttribute('aria-selected', 'true');
  await expect(items.first()).toContainText(NAME);
});

test('botão do topo abre a paleta; sem /api/projects o grupo Projetos fica vazio, sem aviso', async ({ page }) => {
  await page.route('**/api/projects', (route) => route.abort());
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.getByTestId('palette-button').click();
  await expect(palette(page)).toBeVisible();
  await expect(input(page)).toBeFocused();
  await expect(page.locator('[data-testid="palette-group"][data-group="Projetos"]')).toHaveCount(0);
  await expect(page.getByTestId('palette-item').first()).toBeVisible();
  await expect(page.getByTestId('toast')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(palette(page)).toHaveCount(0);
  await expect(page.getByTestId('palette-button')).toBeFocused();
});

test('ações da paleta não viram teclas: Frame seguinte anda a agulha sem empurrar a camada; Reproduzir toca; Ctrl+K na busca fecha', async ({ page, request }) => {
  await openSaved(page, request);
  await page.evaluate(() => { const s = (window as unknown as Win).__editor.getState(); s.setTime(0.5); s.selectLayers(['fundo']); });
  const st = () => page.evaluate(() => { const s = (window as unknown as Win).__editor.getState(); return { t: s.time as number, x: s.project.scenes[0].layers[0].x as number, past: s.past.length as number, playing: s.playing as boolean }; });
  const before = await st();
  // o ponteiro sobre o palco: um Espaço sintético viraria a "mão" ali
  const canvas = (await page.getByTestId('preview-canvas').boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);

  await openPalette(page, 'frame seguinte');
  await page.keyboard.press('Enter');
  await expect(palette(page)).toHaveCount(0);
  await expect.poll(async () => (await st()).t).toBeGreaterThan(before.t);
  const after = await st();
  expect(after.x).toBe(before.x);
  expect(after.past).toBe(before.past);

  await openPalette(page, 'reproduzir / pausar');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await st()).playing).toBe(true);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setPlaying(false));

  // Ctrl+K com a busca focada fecha a paleta (não vai para o navegador)
  await openPalette(page, 'abc');
  await page.keyboard.press('Control+k');
  await expect(palette(page)).toHaveCount(0);
});
