// v1.5 C11: "Gravar movimento" — 3-2-1, arrastar no palco em tempo real vira keyframes de x/y simplificados (um passo no Desfazer).
import { expect, test, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import { inspectorSection } from './studioNavigation';

type Win = { __editor: { getState: () => any } };
type Kf = { time: number; value: number };

const state = <T,>(page: Page, pick: (s: any) => T) => page.evaluate(`(${pick.toString()})(window.__editor.getState())`) as Promise<T>;
const box = (page: Page) => state(page, (s) => s.project.scenes[0].layers.find((l: any) => l.id === 'box'));

/** 640x360, rect "box" 0–8 s with x static 160 and y 180; playhead at 0.5 s; box selected */
async function open(page: Page) {
  const p = project({ name: 'gesto-e2e', width: 640, height: 360, scenes: [scene('Cena', 8, [layer.rect({ id: 'box', name: 'Caixa', x: 160, y: 180, width: 80, height: 60 })])] });
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate((proj) => {
    const s = (window as unknown as Win).__editor.getState();
    s.loadProject(proj, null, null);
    const t = (window as unknown as Win).__editor.getState();
    t.setTime(0.5);
    t.selectLayers(['box']);
  }, JSON.parse(JSON.stringify(p)));
  await expect(page.getByTestId('layer-identity')).toBeVisible();
}

async function startRecording(page: Page) {
  await inspectorSection(page, 'Transformação');
  await page.getByTestId('record-gesture').click();
}

const center = async (page: Page) => {
  const b = (await page.getByTestId('preview-canvas').boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test('gravar movimento: 3-2-1, arrastar no palco vira keyframes simplificados; um Ctrl+Z desfaz tudo', async ({ page }) => {
  await open(page);
  const before = await state(page, (s) => s.past.length as number);
  await startRecording(page);
  await expect(page.getByTestId('gesture-countdown')).toBeVisible();
  await expect(page.getByTestId('gesture-countdown')).toHaveText('3');
  await expect(page.getByTestId('gesture-overlay')).toBeVisible({ timeout: 6000 });
  expect(await state(page, (s) => s.playing as boolean)).toBe(true);

  const c = await center(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  // 30 moves of +4 px, one per animation frame, dispatched in the page: a CDP round trip per mouse.move takes 100+ ms on a
  // busy machine and would turn the drag into a staircase (the playhead keeps running while the pointer "waits")
  await page.evaluate(async ({ x, y }) => {
    const el = document.querySelector('[data-testid="gesture-overlay"]')!;
    for (let i = 1; i <= 30; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      el.dispatchEvent(new PointerEvent('pointermove', { clientX: x + 4 * i, clientY: y, bubbles: true, pointerId: 1, pointerType: 'mouse' }));
    }
    await new Promise((r) => requestAnimationFrame(r));
  }, c);
  await page.mouse.up();

  const l = await box(page);
  const xs = l.keyframes.x as Kf[];
  expect(xs.length).toBeGreaterThanOrEqual(2);
  expect(xs.length).toBeLessThan(30);
  for (let i = 1; i < xs.length; i++) expect(xs[i].time).toBeGreaterThan(xs[i - 1].time);
  expect(xs[0].time).toBeGreaterThanOrEqual(0.5 - 1e-6);
  expect(xs[xs.length - 1].value).toBeGreaterThan(xs[0].value + 50);
  expect(l.keyframes.y?.length).toBeGreaterThanOrEqual(2);
  expect(await state(page, (s) => s.playing as boolean)).toBe(false);
  expect(await state(page, (s) => s.gesture === null)).toBe(true);
  expect(await state(page, (s) => s.past.length as number)).toBe(before + 1);
  await expect(page.getByTestId('gesture-overlay')).toBeHidden();

  await page.keyboard.press('Control+z');
  const undone = await box(page);
  expect(undone.keyframes.x).toBeUndefined();
  expect(undone.x).toBe(160);
  expect(await state(page, (s) => s.past.length as number)).toBe(before);
});

test('Esc cancela a gravação sem deixar passo no Desfazer', async ({ page }) => {
  await open(page);
  const snap = () => state(page, (s) => ({ json: JSON.stringify(s.project), past: s.past.length as number }));
  const before = await snap();
  await startRecording(page);
  await expect(page.getByTestId('gesture-overlay')).toBeVisible({ timeout: 6000 });
  const c = await center(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  for (let i = 1; i <= 3; i++) {
    await page.mouse.move(c.x + 6 * i, c.y);
    await page.waitForTimeout(40);
  }
  await page.keyboard.press('Escape');
  await page.mouse.up();
  const after = await snap();
  expect(after.json).toBe(before.json);
  expect(after.past).toBe(before.past);
  expect(await state(page, (s) => s.playing as boolean)).toBe(false);
  expect(await state(page, (s) => s.gesture === null)).toBe(true);
  await expect(page.getByTestId('gesture-overlay')).toBeHidden();
  await expect(page.getByTestId('gesture-countdown')).toBeHidden();
});

test('o botão fica desligado, com o motivo, numa camada travada', async ({ page }) => {
  await open(page);
  await inspectorSection(page, 'Transformação');
  const btn = page.getByTestId('record-gesture');
  await expect(btn).toBeEnabled();
  await page.evaluate(() => (window as unknown as Win).__editor.getState().commit((p: any) => void (p.scenes[0].layers[0].locked = true)));
  await expect(btn).toBeDisabled();
  await expect(btn).toHaveAttribute('title', /travada/);
});

test('Esc na contagem cancela sem tocar nem deixar nada para trás', async ({ page }) => {
  await open(page);
  const before = await state(page, (s) => JSON.stringify(s.project));
  await startRecording(page);
  await expect(page.getByTestId('gesture-countdown')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('gesture-countdown')).toBeHidden();
  await page.waitForTimeout(1_200); // o passo seguinte da contagem não volta
  await expect(page.getByTestId('gesture-overlay')).toHaveCount(0);
  expect(await state(page, (s) => s.playing as boolean)).toBe(false);
  expect(await state(page, (s) => JSON.stringify(s.project))).toBe(before);
  expect(await state(page, (s) => s.selectedLayerIds as string[])).toEqual(['box']); // o Esc não chegou a desmarcar
  await expect(page.getByTestId('record-gesture')).toBeEnabled();
});

test('gravando, Delete e Ctrl+Z não mexem no projeto: soltar grava normalmente', async ({ page }) => {
  await open(page);
  const before = await state(page, (s) => s.past.length as number);
  await startRecording(page);
  await expect(page.getByTestId('gesture-overlay')).toBeVisible({ timeout: 6000 });
  const c = await center(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.evaluate(async ({ x, y }) => {
    const el = document.querySelector('[data-testid="gesture-overlay"]')!;
    for (let i = 1; i <= 10; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      el.dispatchEvent(new PointerEvent('pointermove', { clientX: x + 4 * i, clientY: y, bubbles: true, pointerId: 1, pointerType: 'mouse' }));
    }
  }, c);
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+z');
  await page.evaluate(async ({ x, y }) => {
    const el = document.querySelector('[data-testid="gesture-overlay"]')!;
    for (let i = 11; i <= 20; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      el.dispatchEvent(new PointerEvent('pointermove', { clientX: x + 4 * i, clientY: y, bubbles: true, pointerId: 1, pointerType: 'mouse' }));
    }
  }, c);
  expect(await box(page)).toBeTruthy(); // Delete não apagou a camada no meio da gravação
  await page.mouse.up();
  await expect(page.getByTestId('gesture-overlay')).toBeHidden();
  const l = await box(page);
  expect(l).toBeTruthy();
  expect((l.keyframes.x as Kf[]).length).toBeGreaterThanOrEqual(2);
  expect(await state(page, (s) => s.gesture === null)).toBe(true);
  expect(await state(page, (s) => s.past.length as number)).toBe(before + 1);
});
