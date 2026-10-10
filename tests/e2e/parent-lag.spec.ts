import { projectMenu } from './studioNavigation';
import { answerDialogs } from './answerDialogs';
import { expect, test, type Page } from '@playwright/test';
import { kf, layer, project, scene } from '../../src/sdk';
import type { Project } from '../../src/model/schema';
import type { EditorState } from '../../src/state/store';
import { planeMap, projectPose } from '../../src/render/space3d';
function fixture(tilt = false) { return project({ name: 'lag', width: 400, height: 300, background: '#000000', scenes: [scene('s', 2, [
  layer.null({ id: 'g', x: 100, y: 150, keys: { x: [kf(0, 100), kf(1, 200)], ...(tilt ? { rotationY: [kf(0, 0), kf(1, 60)] } : {}) } }),
  layer.rect({ id: 'box', parent: 'g', lag: 0.5, x: 30, width: 40, height: 30, color: '#ffffff' }),
])] }); }
async function prepare(page: Page, p: Project) { await page.evaluate(async p => {
  const w = window as unknown as { __project: Project; __prepare: (p: Project, d: string) => Promise<void> }; w.__project = p; await w.__prepare(p, '');
}, JSON.parse(JSON.stringify(p))); }
const pixels = async (page: Page, t: number) => Buffer.from(await page.evaluate(t => (window as unknown as { __renderPixels: (t: number) => Promise<string> }).__renderPixels(t), t), 'base64');

test('parent lag matches a manually sampled pose in 2D and 3D and remains seek deterministic', async ({ page }) => {
  await page.goto('/render.html'); await page.waitForFunction(() => !!(window as unknown as { __renderReady: boolean }).__renderReady);
  for (const tilt of [false, true]) {
    const p = fixture(tilt); await prepare(page, p); const actual = await pixels(page, 1);
    await pixels(page, 0); expect((await pixels(page, 1)).equals(actual)).toBe(true);
    const root = p.scenes[0].layers[0]; root.x = 150; root.rotationY = tilt ? 30 : 0; root.keyframes = {};
    delete p.scenes[0].layers[1].lag; await prepare(page, p);
    expect((await pixels(page, 1)).equals(actual)).toBe(true);
  }
});
const state = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __editor: { getState: () => EditorState } }).__editor.getState();
  return { project: JSON.parse(JSON.stringify(s.project)) as Project, selected: s.selectedLayerIds, past: s.past.length, dirty: s.dirty };
});
function projected(p: Project): [number, number] {
  const sc = p.scenes[0], v = projectPose(sc.layers[1], 1, sc, p.settings); return planeMap(v.matrix, v.view, v.post).project(0, 0)!;
}
test('lag control persists and a tilted delayed child follows dragging with one undo', async ({ page }) => {
  const p = fixture(true); await page.goto('/'); await page.getByTestId('preview-overlay').waitFor();
  await page.evaluate(p => { const s = (window as unknown as { __editor: { getState: () => EditorState } }).__editor.getState(); s.loadProject(p, null, null); s.setTime(1); }, JSON.parse(JSON.stringify(p)));
  const box = (await page.getByTestId('preview-overlay').boundingBox())!, k = box.width / 400, q = projected(p);
  const a: [number, number] = [box.x + q[0] * k, box.y + q[1] * k]; await page.mouse.click(...a);
  expect((await state(page)).selected).toEqual(['box']); const before = await state(page);
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(a[0] + 45, a[1] + 22, { steps: 8 }); await page.mouse.up();
  const after = await state(page), end = projected(after.project);
  expect(Math.abs((end[0] - q[0]) * k - 45)).toBeLessThan(1.5); expect(Math.abs((end[1] - q[1]) * k - 22)).toBeLessThan(1.5);
  expect(after.past).toBe(before.past + 1); await page.keyboard.press('Control+z'); expect((await state(page)).project.scenes).toEqual(before.project.scenes);
  const input = page.getByTestId('parent-lag'); await input.fill('0.25'); await input.press('Enter'); expect((await state(page)).project.scenes[0].layers[1].lag).toBe(0.25);
  const name = 'lag-ui-' + Date.now(); await answerDialogs(page, { prompt: name });
  await page.getByTestId('save').click(); await expect.poll(async () => (await state(page)).dirty).toBe(false);
  await page.screenshot({ path: 'exports/qa-parent-lag.png' });
  await page.reload(); await projectMenu(page, 'Abrir'); await page.getByRole('button', { name: new RegExp(name) }).click();
  await expect.poll(async () => (await state(page)).project.scenes[0].layers[1]?.lag).toBe(0.25);
});
