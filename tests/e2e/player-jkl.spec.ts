import { expect, test, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import type { EditorState } from '../../src/state/store';
import type { PlayerState } from '../../src/editor/player';

type Win = { __editor: { getState: () => EditorState }; __player: { getState: () => PlayerState } };

/** Abre um projeto de 10 s sem salvar, com a repetição desligada. */
async function open(page: Page) {
  const p = project({ name: 'jkl', width: 640, height: 360, scenes: [scene('s', 10, [
    layer.rect({ id: 'box', name: 'Caixa', x: 320, y: 180, width: 120, height: 80, color: '#3366ff' }),
  ])] });
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate((proj) => {
    const s = (window as unknown as Win).__editor.getState();
    s.loadProject(proj, null, null);
    s.setLoop(false);
  }, JSON.parse(JSON.stringify(p)));
}

function st(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as Win;
    const { time, playing } = w.__editor.getState();
    const { rate, direction, muted } = w.__player.getState();
    return { time, playing, rate, direction, muted };
  });
}

test('J/K/L: L dobra até 4×, J volta no mesmo relógio, K pausa, Espaço retoma a 1× para frente', async ({ page }) => {
  await open(page);
  await page.keyboard.press('l');
  await expect.poll(() => st(page)).toMatchObject({ playing: true, rate: 1, direction: 1 });
  await page.keyboard.press('l');
  await expect(page.getByTestId('speed')).toHaveText('2×');
  const t1 = (await st(page)).time; await page.waitForTimeout(500); const t2 = (await st(page)).time;
  expect(t2 - t1).toBeGreaterThan(0.7);                       // 2× em 0,5 s ≈ 1,0 s de vídeo
  await page.keyboard.press('l'); await page.keyboard.press('l');
  await expect(page.getByTestId('speed')).toHaveText('4×');
  await page.keyboard.press('k');
  await expect.poll(() => st(page)).toMatchObject({ playing: false, rate: 1, direction: 1 });
  await expect(page.getByTestId('speed')).toHaveText('1×');
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(5));
  await page.keyboard.press('j');
  await expect.poll(async () => (await st(page)).time).toBeLessThan(4.8);
  expect((await st(page)).direction).toBe(-1);
  await page.keyboard.press('Space');                          // pausa
  await page.keyboard.press('Space');                          // retoma a 1× para frente
  await expect.poll(() => st(page)).toMatchObject({ playing: true, rate: 1, direction: 1 });
  await page.keyboard.press('k');
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(0.1));
  await page.keyboard.press('j');                              // chega a 0 e para (repetição desligada)
  await expect.poll(() => st(page)).toMatchObject({ playing: false, time: 0, direction: 1, rate: 1 });
});
