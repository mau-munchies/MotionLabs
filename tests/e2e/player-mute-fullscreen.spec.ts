import { expect, test, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import type { EditorState } from '../../src/state/store';
import type { PlayerState } from '../../src/editor/player';

type Win = { __editor: { getState: () => EditorState }; __player: { getState: () => PlayerState } };

/** Abre um projeto de 10 s sem salvar, com a repetição desligada. */
async function open(page: Page) {
  const p = project({ name: 'mute', width: 640, height: 360, scenes: [scene('s', 10, [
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
    const { muted } = (window as unknown as Win).__player.getState();
    return { muted };
  });
}

test('M silencia a prévia e F põe o palco em tela cheia (F de novo sai)', async ({ page }) => {
  await open(page);
  await page.keyboard.press('m');
  await expect(page.getByTestId('mute')).toHaveAttribute('aria-pressed', 'true');
  expect((await st(page)).muted).toBe(true);
  await page.keyboard.press('m');
  await expect(page.getByTestId('mute')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.getAttribute('data-testid') ?? null)).toBe('preview-area');
  await expect(page.getByTestId('fullscreen')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
});
