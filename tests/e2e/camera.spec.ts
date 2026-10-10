import { stageTool } from './studioNavigation';
import { expect, test, type Page } from '@playwright/test';

type L = { id: string; type: string; x: number; y: number; scale: number; props: Record<string, unknown> };
const st = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => unknown } }).__editor.getState()))) as Promise<{ project: { settings: { width: number }; scenes: { layers: L[] }[] } }>;

test('camera: zoom changes the picture, and dragging a layer under a 2× camera follows the cursor', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await stageTool(page, 'add-camera');
  let s = await st(page);
  const rect = s.project.scenes[0].layers.find((l) => l.type === 'shape')!;
  const cam = s.project.scenes[0].layers.find((l) => l.type === 'camera')!;
  expect(cam.props.centerX).toBe(s.project.settings.width / 2);

  // zoom 2× on the camera
  await page.evaluate((id) => {
    const e = (window as unknown as { __editor: { getState: () => { commit: (fn: (p: { scenes: { layers: { id: string; scale: number }[] }[] }) => void) => void; selectLayers: (i: string[]) => void } } }).__editor.getState();
    e.commit((p) => void (p.scenes[0].layers.find((l) => l.id === id)!.scale = 2));
    e.selectLayers([]);
  }, cam.id);

  // the rectangle (at the frame center, under the camera) now looks twice as big: drag it by 100 screen px
  const canvas = page.getByTestId('preview-overlay');
  const box = (await canvas.boundingBox())!;
  const k = box.width / s.project.settings.width;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 50, cy, { steps: 4 });
  await page.mouse.move(cx + 100, cy, { steps: 4 });
  await page.mouse.up();
  s = await st(page);
  const moved = s.project.scenes[0].layers.find((l) => l.id === rect.id)!;
  // 100 screen px = 100/k frame px = 50/k world px under a 2× zoom
  // positions are rounded to whole px by the editor, so allow 1px of rounding (the stage size varies with the layout)
  expect(Math.abs(moved.x - rect.x - 100 / k / 2)).toBeLessThanOrEqual(1);
  expect(moved.y).toBeCloseTo(rect.y, 0);
  expect(errors).toEqual([]);
});
