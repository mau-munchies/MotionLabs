// v1.5 C2: the shortcuts dialog is the drawn keyboard; remap, swap on conflict, reset, persistence, and the new keys of block C.
import { expect, test, type Page } from '@playwright/test';
import { effectiveShortcuts } from '../../src/editor/shortcuts';

const pwKey = (combo: string) => combo.replace(/^Ctrl\+/, 'Control+');
const layerCount = (page: Page) => page.evaluate(() => (window as any).__editor.getState().project.scenes[0].layers.length as number);
const lastLayerType = (page: Page) => page.evaluate(() => { const l = (window as any).__editor.getState().project.scenes[0].layers; return l[l.length - 1].type as string; });
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('ml.shortcuts'));
const keyOf = (id: string) => effectiveShortcuts().find((s) => s.id === id)!.keys[0];

async function open(page: Page) {
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate(() => localStorage.removeItem('ml.shortcuts'));
  await page.reload();
  await page.getByTestId('preview-canvas').waitFor();
}
async function openDialog(page: Page) {
  await page.getByTestId('shortcuts-button').click();
  await expect(page.getByTestId('shortcuts')).toBeVisible();
}
const kbd = (page: Page, id: string) => page.locator(`[data-shortcut="${id}"] kbd`);
async function pressOnStage(page: Page, combo: string) {
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press(pwKey(combo));
}

test('remapear e trocar: T vira G, R ↔ texto com "Trocar", vale depois de recarregar; Restaurar padrão volta', async ({ page }) => {
  await open(page);
  await openDialog(page);
  await page.getByTestId('shortcut-edit-add-text').click();
  await expect(page.getByTestId('shortcut-capture')).toContainText('Esc cancela');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', repeat: true, bubbles: true }))); // auto-repeat is not a new press
  await expect(page.getByTestId('shortcut-capture')).toBeVisible();
  await expect(kbd(page, 'add-text')).toHaveText('T');
  await page.keyboard.press('g');
  await expect(kbd(page, 'add-text')).toHaveText('G');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shortcuts')).toHaveCount(0);

  const before = await layerCount(page);
  await pressOnStage(page, 'g');
  expect(await layerCount(page)).toBe(before + 1);
  expect(await lastLayerType(page)).toBe('text');
  await pressOnStage(page, 't');
  expect(await layerCount(page)).toBe(before + 1);

  await openDialog(page);
  await page.getByTestId('shortcut-edit-add-text').click();
  await page.keyboard.press('r');
  await expect(page.getByTestId('shortcut-conflict')).toContainText('Adicionar retângulo');
  // "Trocar" gives the other shortcut the target's previous key (G here), it does not leave it bare
  await expect(page.getByTestId('shortcut-conflict')).toContainText('Trocar dá a “Adicionar retângulo” a tecla G.');
  await page.getByTestId('shortcut-swap').click();
  await expect(page.getByTestId('shortcut-conflict')).toHaveCount(0);
  await expect(kbd(page, 'add-text')).toHaveText('R');
  await expect(kbd(page, 'add-rect')).toHaveText('G');
  expect(JSON.parse((await saved(page))!)).toEqual({ 'add-text': ['R'], 'add-rect': ['G'] });
  await page.keyboard.press('Escape');

  await page.reload();
  await page.getByTestId('preview-canvas').waitFor();
  const n = await layerCount(page);
  await pressOnStage(page, 'r');
  expect(await layerCount(page)).toBe(n + 1);
  expect(await lastLayerType(page)).toBe('text');

  await openDialog(page);
  await page.getByTestId('shortcuts-reset').click();
  await expect(kbd(page, 'add-text')).toHaveText('T');
  await expect(kbd(page, 'add-rect')).toHaveText('R');
  const s = await saved(page);
  expect(s === null || s === '{}').toBe(true);
});

test('teclado desenhado: clicar numa tecla atribui; conflito também pede Trocar; Esc na captura não fecha o diálogo', async ({ page }) => {
  await open(page);
  await openDialog(page);
  await expect(page.getByTestId('shortcuts-keyboard')).toBeVisible();
  await expect(page.locator('[data-key="T"]')).toHaveAttribute('data-assigned', 'add-text');

  await page.locator('[data-key="G"]').click();
  await page.getByTestId('key-assign').selectOption('add-text');
  await expect(page.locator('[data-key="G"]')).toHaveAttribute('data-assigned', 'add-text');
  await expect(page.locator('[data-key="T"]')).not.toHaveAttribute('data-assigned', /.+/);

  await page.locator('[data-key="E"]').click();
  await page.getByTestId('key-assign').selectOption('add-text');
  await expect(page.getByTestId('shortcut-conflict')).toBeVisible();
  await expect(page.getByTestId('shortcut-conflict')).toContainText('Adicionar elipse');
  await page.getByTestId('shortcut-conflict-cancel').click();
  await expect(page.getByTestId('shortcut-conflict')).toHaveCount(0);
  await expect(page.locator('[data-key="E"]')).toHaveAttribute('data-assigned', 'add-ellipse');
  await expect(page.locator('[data-key="G"]')).toHaveAttribute('data-assigned', 'add-text');

  await page.getByTestId('shortcut-edit-add-rect').click();
  await expect(page.getByTestId('shortcut-capture')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shortcut-capture')).toHaveCount(0);
  await expect(page.getByTestId('shortcuts')).toBeVisible();

  await page.getByTestId('shortcut-edit-add-text').click();
  await page.keyboard.press('Control+w');
  await expect(page.getByTestId('shortcut-refused')).toContainText('navegador');
  // locked shortcuts and gestures have no edit button
  await expect(page.getByTestId('shortcut-edit-save')).toHaveCount(0);
  await expect(page.getByTestId('shortcut-edit-multi-select')).toHaveCount(0);
});

test('bloco C: área segura e pino pela tecla, A pede sobre a camada selecionada', async ({ page }) => {
  await open(page);
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press(pwKey(keyOf('view-safe-area')));
  await expect(page.getByTestId('stage-safe')).toBeVisible();
  await page.keyboard.press(pwKey(keyOf('view-safe-area')));
  await expect(page.getByTestId('stage-safe')).toHaveCount(0);

  await page.keyboard.press(pwKey(keyOf('annotate-pin')));
  await expect(page.getByTestId('annotate-pin')).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press(pwKey(keyOf('add-text')));
  const id = await page.evaluate(() => { const l = (window as any).__editor.getState().project.scenes[0].layers; return l[l.length - 1].id as string; });
  await page.evaluate((i) => (window as any).__editor.getState().selectLayers([i]), id);
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.evaluate((i) => (window as any).__editor.getState().selectLayers([i]), id);
  await page.keyboard.press(pwKey(keyOf('ask-agent')));
  await expect(page.getByTestId('dialog-input')).toBeVisible();
});

test('dicas seguem a troca (Espaço → G); Esc com um diálogo aberto fecha o diálogo e deixa a lâmina', async ({ page }) => {
  await open(page);
  await page.evaluate(() => localStorage.setItem('ml.shortcuts', JSON.stringify({ play: ['G'] })));
  await page.reload();
  await page.getByTestId('preview-canvas').waitFor();
  await expect(page.getByTestId('play')).toHaveAttribute('title', 'Play / pause (G)');
  await expect(page.getByTestId('speed')).toHaveAttribute('title', 'Velocidade da reprodução (J/K/L)');
  // the timeline's "Seleção" pill carries the key of the map too: remap it and the pill follows
  await expect(page.getByTestId('zoom-selection').locator('kbd')).toHaveText('Z');
  await page.evaluate(() => localStorage.setItem('ml.shortcuts', JSON.stringify({ play: ['G'], 'zoom-selection': ['Y'] })));
  await page.reload();
  await page.getByTestId('preview-canvas').waitFor();
  await expect(page.getByTestId('zoom-selection').locator('kbd')).toHaveText('Y');

  await pressOnStage(page, 'b');
  await expect(page.locator('.timeline')).toHaveAttribute('data-tool', 'blade');
  await openDialog(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shortcuts')).toHaveCount(0);
  await expect(page.locator('.timeline')).toHaveAttribute('data-tool', 'blade');
  await page.keyboard.press('Escape');
  await expect(page.locator('.timeline')).toHaveAttribute('data-tool', 'select');
});
