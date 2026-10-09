import { expect, test, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import { apply4, defaultFocal, pose4, project3 } from '../../src/render/space3d';
import { cameraView } from '../../src/render/geometry';
import type { EditorState } from '../../src/state/store';
import type { Project } from '../../src/model/schema';
const state = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __editor: { getState: () => EditorState } }).__editor.getState();
  return { project: JSON.parse(JSON.stringify(s.project)) as Project, selected: s.selectedLayerIds, past: s.past.length };
});
async function load(page: Page, p: Project) {
  await page.goto('/');
  await page.getByTestId('preview-overlay').waitFor();
  await page.evaluate(p => (window as unknown as { __editor: { getState: () => EditorState } }).__editor.getState().loadProject(p, null, null), JSON.parse(JSON.stringify(p)));
}
function projected(p: Project, id: string, x: number, y: number): [number, number] {
  const scene = p.scenes[0], l = scene.layers.find(l => l.id === id)!;
  const w = apply4(pose4(l, 0, { scene }), x, y);
  const [sx, sy] = project3({ cx: p.settings.width / 2, cy: p.settings.height / 2, f: p.settings.perspective ?? defaultFocal(p.settings.width) }, w);
  const c = cameraView(l, 0, { scene });
  return c ? [c[0] * sx + c[2] * sy + c[4], c[1] * sx + c[3] * sy + c[5]] : [sx, sy];
}
async function screen(page: Page, p: Project, xy: [number, number]): Promise<[number, number]> {
  const b = (await page.getByTestId('preview-overlay').boundingBox())!, k = b.width / p.settings.width;
  return [b.x + xy[0] * k, b.y + xy[1] * k];
}
async function drag(page: Page, a: [number, number], b: [number, number]) {
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 8 }); await page.mouse.up();
}

test('3D picking uses projected bounds and front-to-back order; hidden planes cannot be picked', async ({ page }) => {
  const p = project({ name: 'pick', width: 800, height: 600, scenes: [scene('s', 2, [
    layer.rect({ id: 'near', x: 400, y: 300, z: 100, rotationY: 55, width: 240, height: 160, color: '#ff0000' }),
    layer.rect({ id: 'far', x: 400, y: 300, z: 700, width: 240, height: 160, color: '#0000ff' }),
    layer.rect({ id: 'hidden', x: 400, y: 300, z: -2000, width: 240, height: 160 }),
  ])] });
  await load(page, p);
  await page.mouse.click(...await screen(page, p, [400, 300]));
  expect((await state(page)).selected).toEqual(['near']);
  // Inside the old flat box, outside both projected bounds.
  await page.mouse.click(...await screen(page, p, [510, 300]));
  expect((await state(page)).selected).toEqual([]);
});

test('3D selection corners match projection; dragging a point under tilted parent/camera follows the mouse and undoes once', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const p = project({ name: 'drag', width: 800, height: 600, perspective: 900, scenes: [scene('s', 2, [
    layer.null({ id: 'g', x: 360, y: 280, rotationX: 25, rotationY: -35, z: 80 }),
    layer.rect({ id: 'child', parent: 'g', x: 40, y: 20, z: 50, rotationY: 15, width: 180, height: 120 }),
    layer.camera({ x: 400, y: 300, zoom: 1.2 }),
  ])] });
  await load(page, p);
  const grab = projected(p, 'child', 30, -15), a = await screen(page, p, grab);
  await page.mouse.click(...a);
  expect((await state(page)).selected).toEqual(['child']);
  const points = (await page.locator('.sel-box').getAttribute('points'))!.split(' ').map(s => s.split(',').map(Number));
  const box = (await page.getByTestId('preview-overlay').boundingBox())!, k = box.width / p.settings.width;
  for (const [i, xy] of [[-90,-60],[90,-60],[90,60],[-90,60]].entries()) {
    const expected = projected(p, 'child', xy[0], xy[1]);
    expect(Math.abs(points[i][0] - expected[0] * k)).toBeLessThan(0.5);
    expect(Math.abs(points[i][1] - expected[1] * k)).toBeLessThan(0.5);
  }
  const before = await state(page);
  await drag(page, a, [a[0]+65, a[1]+28]);
  const moved = await state(page), q = projected(moved.project, 'child', 30, -15);
  expect(Math.abs((q[0]-grab[0])*k-65)).toBeLessThan(1.5);
  expect(Math.abs((q[1]-grab[1])*k-28)).toBeLessThan(1.5);
  expect(moved.past).toBe(before.past+1);
  await page.keyboard.press('Control+z');
  expect((await state(page)).project.scenes).toEqual(before.project.scenes);
  expect(errors).toEqual([]);
  await page.screenshot({ path: 'exports/qa-space3d-selection.png' });
});

test('3D corner scaling and rotation handle edit the layer in its own plane', async ({ page }) => {
  const p = project({ name: 'handles', width: 800, height: 600, scenes: [scene('s', 2, [
    layer.rect({ id: 'card', x: 400, y: 300, z: 100, rotationX: 20, rotationY: -40, width: 240, height: 160 }),
  ])] });
  await load(page,p);
  await page.mouse.click(...await screen(page,p,projected(p,'card',0,0)));
  await drag(page, await screen(page,p,projected(p,'card',120,80)), await screen(page,p,projected(p,'card',156,104)));
  expect((await state(page)).project.scenes[0].layers[0].scale).toBeCloseTo(1.3,1);
  await page.keyboard.press('Control+z');
  const h = await page.locator('.handle.rot').boundingBox();
  expect(h).not.toBeNull();
  const center = await screen(page,p,projected(p,'card',0,0));
  const a: [number,number] = [h!.x+h!.width/2,h!.y+h!.height/2];
  await drag(page,a,[center[0]+80,center[1]]);
  expect(Math.abs((await state(page)).project.scenes[0].layers[0].rotation)).toBeGreaterThan(20);
  await page.keyboard.press('Control+z');
  expect((await state(page)).project.scenes[0].layers[0].rotation).toBe(0);
});
