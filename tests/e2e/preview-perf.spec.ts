// Editor preview performance: real-time playback on a heavy scene (frames are dropped, the clock is not slowed),
// reduced resolution while playing, and the same full-resolution frame once playback stops.
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname, '../..');
type Editor = { getState: () => { time: number; setTime: (t: number) => void; setPlaying: (p: boolean) => void; loadProject: (p: unknown, w: string | null, s: string | null) => void } };
const ed = (page: Page) => page.evaluate(() => (window as unknown as { __editor: Editor }).__editor.getState().time);
const canvasState = (page: Page) =>
  page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => ({ width: c.width, scale: c.dataset.scale, pixels: c.toDataURL('image/png') }));

test('heavy scene: the playhead runs in real time at reduced resolution; stopping gives back the identical full frame', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('play')).toBeVisible({ timeout: 120_000 });
  // camera-demo: camera zoom/whip with motion blur, parallax layers — the heaviest demo scene
  const dir = path.join(ROOT, 'projects', 'camera-demo.motion');
  await page.evaluate(async (dir) => {
    const res = await fetch('/api/project/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir }) });
    const { project } = await res.json();
    (window as unknown as { __editor: Editor }).__editor.getState().loadProject(project, dir, dir);
  }, dir);
  await page.getByTestId('preview-quality').selectOption('draft');

  // a still frame at 1.0 s, full resolution
  await page.evaluate(() => (window as unknown as { __editor: Editor }).__editor.getState().setTime(1));
  await expect.poll(async () => (await canvasState(page)).scale, { timeout: 10_000 }).toBe('1');
  await page.waitForTimeout(400);
  const before = await canvasState(page);

  // play for ~2 s of wall clock. Playhead and clock are both read INSIDE the page, in the same instant: Playwright's
  // round trips take seconds on a loaded machine, so a Node-side clock does not line up with the page's playback.
  const sample = () => page.evaluate(() => ({ t: (window as unknown as { __editor: Editor }).__editor.getState().time, now: performance.now() }));
  await page.getByTestId('play').click();
  await expect(page.getByTestId('preview-fps')).toBeVisible({ timeout: 5_000 });
  const during = await canvasState(page);
  expect(during.scale).toBe('0.5');
  expect(during.width).toBeLessThan(before.width);
  const a = await sample();
  await page.waitForTimeout(2000);
  const b = await sample();
  await page.getByTestId('play').click();
  const played = b.t - a.t;
  const wall = (b.now - a.now) / 1000;
  expect(wall).toBeGreaterThan(1.5);
  // real time: the playhead moved as much as the page's clock (a slowed-down clock would lag far behind); one frame
  // of slack each way for the rAF tick that applied the last time
  expect(Math.abs(played - wall)).toBeLessThan(0.12);

  // back to 1.0 s, stopped: full resolution again, the very same pixels as before playback
  await page.evaluate(() => (window as unknown as { __editor: Editor }).__editor.getState().setTime(1));
  await expect.poll(async () => (await canvasState(page)).scale, { timeout: 10_000 }).toBe('1');
  await page.waitForTimeout(400);
  const after = await canvasState(page);
  expect(after.width).toBe(before.width);
  expect(after.pixels === before.pixels).toBe(true);
  expect(errors).toEqual([]);
});
