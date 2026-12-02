import { expect, test, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import type { EditorState } from '../../src/state/store';

type Win = { __editor: { getState: () => EditorState } };
type L = ReturnType<typeof layer.rect>;

/** Abre um projeto de uma cena (sem salvar) com as camadas dadas. */
async function open(page: Page, duration: number, layers: L[]) {
  const p = project({ name: 'blade', width: 640, height: 360, scenes: [scene('s', duration, layers)] });
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate((proj) => (window as unknown as Win).__editor.getState().loadProject(proj, null, null), JSON.parse(JSON.stringify(p)));
}

const layers = (page: Page) =>
  page.evaluate(() => (window as unknown as Win).__editor.getState().project.scenes[0].layers.map((l) => ({ id: l.id, start: l.start, duration: l.duration })));
const sel = (page: Page) => page.evaluate(() => (window as unknown as Win).__editor.getState().selectedLayerIds);
const rect = (id: string, start: number, duration: number) => layer.rect({ id, name: id, start, duration, x: 320, y: 180, width: 60, height: 40 });

test('lâmina (B): clicar na barra divide ali num passo de desfazer; Esc volta; N liga/desliga o ímã', async ({ page }) => {
  await open(page, 4, [layer.rect({ id: 'box', name: 'Caixa', duration: 4, x: 320, y: 180, width: 120, height: 80 })]);
  await page.keyboard.press('b');
  await expect(page.getByTestId('tool-blade')).toHaveAttribute('aria-pressed', 'true');
  const bar = (await page.getByTestId('layer-bar-box').boundingBox())!;
  await page.mouse.click(bar.x + bar.width * (1.5 / 4), bar.y + bar.height / 2);
  const ls = await layers(page);
  expect(ls).toHaveLength(2);
  expect(ls.find((l) => l.id === 'box')!.duration).toBeCloseTo(1.5, 1);
  expect(ls.find((l) => l.id !== 'box')!.start).toBeCloseTo(1.5, 1);
  await page.keyboard.press('Control+z');
  expect(await layers(page)).toHaveLength(1);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tool-snap')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('n');
  await expect(page.getByTestId('tool-snap')).toHaveAttribute('aria-pressed', 'false');
});

test('[ e ] selecionam pela agulha; Z dá zoom na seleção', async ({ page }) => {
  await open(page, 4, [rect('a', 0, 1), rect('b', 1, 2.5), rect('c', 3.5, 0.5)]);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(1.5));
  await page.keyboard.press('[');
  expect(await sel(page)).toEqual(['a']);
  await page.keyboard.press(']');
  expect(await sel(page)).toEqual(['c']);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().selectLayers(['b']));
  await page.keyboard.press('z');
  const tl = (await page.getByTestId('timeline').boundingBox())!;
  await expect.poll(async () => (await page.getByTestId('layer-bar-b').boundingBox())!.width).toBeGreaterThan(0.6 * tl.width);
});

test('lâmina: clique a até 8 px da borda da cena encaixa fora da barra → não divide e avisa', async ({ page }) => {
  await open(page, 4, [rect('box', 0, 4)]);
  await page.keyboard.press('b');
  const bar = (await page.getByTestId('layer-bar-box').boundingBox())!;
  await page.mouse.click(bar.x + bar.width - 3, bar.y + bar.height / 2);
  expect(await layers(page)).toHaveLength(1);
  expect(await page.evaluate(() => (window as unknown as Win).__editor.getState().status)).toBe('O corte cai na borda da camada: nada foi dividido');
});

test('lâmina: clique a até 8 px da borda de outra camada encaixa nela, fora da barra → não divide e avisa', async ({ page }) => {
  await open(page, 4, [rect('a', 0, 1), rect('b', 1, 3)]);
  await page.keyboard.press('b');
  const bar = (await page.getByTestId('layer-bar-b').boundingBox())!;
  await page.mouse.click(bar.x + 3, bar.y + bar.height / 2);   // 3 px depois do início de 'b' = borda de 'a' (1 s)
  expect(await layers(page)).toHaveLength(2);
  expect(await page.evaluate(() => (window as unknown as Win).__editor.getState().status)).toBe('O corte cai na borda da camada: nada foi dividido');
});

test('barra do clipe: Dividir na agulha e Excluir', async ({ page }) => {
  await open(page, 4, [rect('box', 0, 4)]);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(2));
  await page.getByTestId('layer-bar-box').hover();
  await expect(page.getByTestId('clip-hoverbar')).toBeVisible();
  await page.getByTestId('clip-split').click();
  const ls = await layers(page);
  expect(ls).toHaveLength(2);
  const second = ls.find((l) => l.id !== 'box')!;
  await page.getByTestId(`layer-bar-${second.id}`).hover();
  await page.getByTestId(`layer-bar-${second.id}`).getByTestId('clip-delete').click();
  expect((await layers(page)).map((l) => l.id)).toEqual(['box']);
});
