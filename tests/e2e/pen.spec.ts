import { stageTool } from './studioNavigation';
import { expect, test, type Page } from '@playwright/test';

type P = { vertices: [number, number][]; inTangents: [number, number][]; outTangents: [number, number][]; closed: boolean };
type Item = { type: string; name: string; paths?: P[] };
const vectors = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => { project: { scenes: { layers: { type: string; props: { items: unknown[] } }[] }[] } } } }).__editor.getState().project.scenes[0].layers.filter((l) => l.type === 'vector'))),
  ) as Promise<{ props: { items: Item[] } }[]>;

/** fraction of the canvas → page coordinates */
async function at(page: Page, fx: number, fy: number) {
  const b = (await page.getByTestId('preview-overlay').boundingBox())!;
  return { x: b.x + b.width * fx, y: b.y + b.height * fy };
}

test('pen draws a closed path with a curve; path editing moves, smooths and deletes vertices', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('pen-tool').click();

  // triangle: click, click-drag (curve), click, then click the first point to close
  const a = await at(page, 0.3, 0.3);
  const b = await at(page, 0.6, 0.3);
  const c = await at(page, 0.45, 0.7);
  await page.mouse.click(a.x, a.y);
  await page.mouse.move(b.x, b.y);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + 30, { steps: 4 });
  await page.mouse.up();
  await page.mouse.click(c.x, c.y);
  await page.mouse.click(a.x, a.y);

  let v = await vectors(page);
  expect(v).toHaveLength(1);
  const path = v[0].props.items.find((i) => i.type === 'path')!.paths![0];
  expect(path.vertices).toHaveLength(3);
  expect(path.closed).toBe(true);
  expect(Math.hypot(...path.outTangents[1])).toBeGreaterThan(5); // the dragged point became smooth
  expect(path.inTangents[1][0]).toBeCloseTo(-path.outTangents[1][0], 1);

  // back to select; add a default vector (circle) and convert it to an editable path
  await page.keyboard.press('v');
  await stageTool(page, 'add-vector');
  await page.getByTestId('bake-círculo').click();
  await expect(page.getByTestId('path-edit-overlay')).toBeVisible();
  v = await vectors(page);
  const before = v[1].props.items.find((i) => i.name === 'círculo')!.paths![0];
  expect(before.vertices).toHaveLength(4);

  // drag the top vertex (circle centred in a 1920x1080 frame, radius 130)
  const box = (await page.getByTestId('preview-overlay').boundingBox())!;
  const k = box.width / 1920;
  const top = { x: box.x + 960 * k, y: box.y + (540 - 130) * k };
  await page.mouse.move(top.x, top.y);
  await page.mouse.down();
  await page.mouse.move(top.x, top.y - 60, { steps: 5 });
  await page.mouse.up();
  v = await vectors(page);
  const moved = v[1].props.items.find((i) => i.name === 'círculo')!.paths![0];
  expect(moved.vertices[0][1]).toBeLessThan(before.vertices[0][1] - 40);

  // Alt+click turns the smooth vertex into a corner; Delete removes it; undo brings it back
  const topNow = { x: top.x, y: top.y - 60 };
  await page.keyboard.down('Alt');
  await page.mouse.click(topNow.x, topNow.y);
  await page.keyboard.up('Alt');
  v = await vectors(page);
  expect(v[1].props.items.find((i) => i.name === 'círculo')!.paths![0].outTangents[0]).toEqual([0, 0]);
  await page.keyboard.press('Delete');
  v = await vectors(page);
  expect(v[1].props.items.find((i) => i.name === 'círculo')!.paths![0].vertices).toHaveLength(3);
  expect(v).toHaveLength(2); // the layer itself was not deleted
  await page.keyboard.press('Control+z');
  v = await vectors(page);
  expect(v[1].props.items.find((i) => i.name === 'círculo')!.paths![0].vertices).toHaveLength(4);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('path-edit-overlay')).toHaveCount(0);
});
