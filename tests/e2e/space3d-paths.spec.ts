import { expect, test, type Page } from '@playwright/test';
import { layer, path, project, scene, v } from '../../src/sdk';
import { apply4, defaultFocal, pose4, project3 } from '../../src/render/space3d';
import { apply, cameraView } from '../../src/render/geometry';
import { evaluatedLayer } from '../../src/model/interpolate';
import { findItem, itemMatrix } from '../../src/editor/pathEditing';
import type { EditorState } from '../../src/state/store';
import { LayerSchema, type BezierPathData, type Project } from '../../src/model/schema';

type Point = [number, number];
const state = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __editor: { getState: () => EditorState } }).__editor.getState();
  return { project: JSON.parse(JSON.stringify(s.project)) as Project, past: s.past.length };
});
async function load(page: Page, p: Project, item?: string[]) {
  await page.goto('/');
  await page.getByTestId('preview-overlay').waitFor();
  await page.evaluate(({ p, item }) => {
    const s = (window as unknown as { __editor: { getState: () => EditorState } }).__editor.getState();
    s.loadProject(p, null, null); s.selectLayers(['target']);
    if (item) s.setPathEdit({ layerId: 'target', item });
  }, { p: JSON.parse(JSON.stringify(p)), item });
}
function projected(p: Project, xy: Point, item?: string[], position = false): Point {
  const sc = p.scenes[0], l = sc.layers.find(l => l.id === 'target')!;
  if (item) xy = apply(itemMatrix([1, 0, 0, 1, 0, 0], findItem(evaluatedLayer(l, 0, { scene: sc }), item)!.groups), ...xy);
  const world = position ? apply4(pose4(sc.layers.find(g => g.id === l.parent)!, 0, { scene: sc }), ...xy, l.z ?? 0) : apply4(pose4(l, 0, { scene: sc }), ...xy);
  const [x, y] = project3({ cx: p.settings.width / 2, cy: p.settings.height / 2, f: p.settings.perspective ?? defaultFocal(p.settings.width) }, world);
  const c = cameraView(l, 0, { scene: sc });
  return c ? apply(c, x, y) : [x, y];
}
async function screen(page: Page, p: Project, xy: Point): Promise<Point> {
  const b = (await page.getByTestId('preview-overlay').boundingBox())!;
  return [b.x + xy[0] * b.width / p.settings.width, b.y + xy[1] * b.height / p.settings.height];
}
async function drag(page: Page, a: Point, b: Point) {
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 8 }); await page.mouse.up();
}
function curve(p: Project, item: string[]): BezierPathData {
  const hit = findItem(p.scenes[0].layers.find(l => l.id === 'target')!, item)!;
  if (hit.item.type !== 'path') throw Error('Expected path');
  return hit.item.paths[0];
}
function fixture() {
  return project({ name: 'paths3d', width: 800, height: 600, perspective: 850, scenes: [scene('s', 2, [
    layer.null({ id: 'parent', x: 390, y: 290, rotationY: -32, rotationX: 18, z: 60 }),
    layer.vector([v.group('outer', [v.group('inner', [v.path({ vertices: [[-100,-60],[100,-60],[0,100]], inTangents: [[0,0],[-25,-30],[0,0]], outTangents: [[0,0],[25,30],[0,0]], closed: true }, { name: 'curve' }), v.stroke('#ffffff', 4)], { rotation: 12, scale: 0.9 })], { x: 14, y: 8 })],
      { id: 'target', parent: 'parent', x: 0, y: 0, z: 90, rotationX: 14, rotationY: 18,
        keys: { 'props.items.outer.x': [{ id: 'gk', time: 0, value: 35, easing: { type: 'linear' } }] } }),
    layer.camera({ x: 400, y: 300, zoom: 1.15 }),
  ])] });
}

test('3D vector vertices and tangents follow nested animated groups, parent and camera; undo restores the path', async ({ page }) => {
  const p = fixture(), item = ['outer','inner','curve'];
  await load(page, p, item);
  const before = await state(page);
  const target: Point = [-125,-90];
  await drag(page, await screen(page,p,projected(p,[-100,-60],item)), await screen(page,p,projected(p,target,item)));
  let after = await state(page), q = curve(after.project,item);
  expect(q.vertices[0][0]).toBeCloseTo(target[0],0); expect(q.vertices[0][1]).toBeCloseTo(target[1],0);
  expect(after.past).toBe(before.past+1);
  await page.keyboard.press('Control+z');
  expect(curve((await state(page)).project,item)).toEqual(curve(before.project,item));
  await drag(page,await screen(page,p,projected(p,[125,-30],item)),await screen(page,p,projected(p,[150,-15],item)));
  q=curve((await state(page)).project,item);
  expect(q.outTangents[1][0]).toBeCloseTo(50,0); expect(q.outTangents[1][1]).toBeCloseTo(45,0);
  expect(Math.hypot(...q.inTangents[1])).toBeCloseTo(Math.hypot(25,30),0);
  expect(q.inTangents[1][0]*q.outTangents[1][1]-q.inTangents[1][1]*q.outTangents[1][0]).toBeCloseTo(0,-1);
  await page.keyboard.press('Control+z');
  await page.keyboard.down('Alt'); await page.mouse.click(...await screen(page,p,projected(p,[100,-60],item))); await page.keyboard.up('Alt');
  expect(curve((await state(page)).project,item).outTangents[1]).toEqual([0,0]);
  await page.keyboard.press('Delete'); expect(curve((await state(page)).project,item).vertices).toHaveLength(2);
  await page.keyboard.press('Control+z'); expect(curve((await state(page)).project,item).vertices).toHaveLength(3);
  await page.screenshot({ path: 'exports/qa-space3d-paths.png' });
});

test('pen draws and closes a curve in the selected tilted vector plane', async ({ page }) => {
  const p=fixture(); await load(page,p); await page.getByTestId('pen-tool').click();
  const a: Point=[-130,-100], b: Point=[120,-100], c: Point=[0,130], h: Point=[150,-60];
  await page.mouse.click(...await screen(page,p,projected(p,a)));
  await drag(page,await screen(page,p,projected(p,b)),await screen(page,p,projected(p,h)));
  await page.mouse.click(...await screen(page,p,projected(p,c)));
  await page.mouse.click(...await screen(page,p,projected(p,a)));
  const q=curve((await state(page)).project,['caminho1']);
  expect(q.closed).toBe(true); expect(q.vertices).toHaveLength(3);
  for(const [i,point] of [a,b,c].entries()) for(let j=0;j<2;j++) expect(q.vertices[i][j]).toBeCloseTo(point[j],0);
  expect(q.outTangents[1][0]).toBeCloseTo(30,0); expect(q.outTangents[1][1]).toBeCloseTo(40,0);
  expect(q.inTangents[1]).toEqual(q.outTangents[1].map(n=>-n));
});

test('motion path points and handles use parent perspective at the layer depth, including undo', async ({ page }) => {
  const p=fixture();
  p.scenes[0].layers[1]=LayerSchema.parse(layer.rect({ id:'target', duration:2, parent:'parent', z:90, rotationY:55, width:30, height:30,
    motionPath:path([{ time:0,x:-120,y:-80 },{ time:1,x:130,y:110,inX:-50,inY:0,outX:50,outY:0 }]) }));
  await load(page,p); const before=await state(page);
  const dest: Point=[160,145];
  await drag(page,await screen(page,p,projected(p,[130,110],undefined,true)),await screen(page,p,projected(p,dest,undefined,true)));
  let after=await state(page), q=after.project.scenes[0].layers[1].motionPath!.points[1];
  expect(Math.abs(q.x-dest[0])).toBeLessThanOrEqual(1); expect(Math.abs(q.y-dest[1])).toBeLessThanOrEqual(1);
  expect(after.past).toBe(before.past+1);
  await page.keyboard.press('Control+z'); expect((await state(page)).project.scenes).toEqual(before.project.scenes);
  await drag(page,await screen(page,p,projected(p,[180,110],undefined,true)),await screen(page,p,projected(p,[195,140],undefined,true)));
  q=(await state(page)).project.scenes[0].layers[1].motionPath!.points[1];
  expect(Math.abs(q.outX-65)).toBeLessThanOrEqual(1); expect(Math.abs(q.outY-30)).toBeLessThanOrEqual(1);
  expect(Math.hypot(q.inX,q.inY)).toBeCloseTo(50,0);
  await page.keyboard.press('Control+z'); expect((await state(page)).project.scenes).toEqual(before.project.scenes);
});

test('hidden planes do not produce invalid overlays or accept pen geometry', async ({ page }) => {
  const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
  const p=fixture(); p.scenes[0].layers[1].z=-4000;
  await load(page,p,['outer','inner','curve']);
  expect(await page.locator('.edit-vertex').count()).toBe(0);
  expect(await page.getByTestId('preview-overlay').innerHTML()).not.toMatch(/NaN|Infinity/);
  const before=await state(page); await page.getByTestId('pen-tool').click();
  await page.mouse.click(...await screen(page,p,[400,300]));
  expect((await state(page)).project.scenes).toEqual(before.project.scenes);
  // Exactly edge-on through the optical axis: no inverse exists, so editing must remain inert.
  p.scenes[0].layers[0] = LayerSchema.parse(layer.null({ id:'parent', duration:2, x:400, y:300 }));
  Object.assign(p.scenes[0].layers[1], { z:0, rotationX:0, rotationY:90 });
  await load(page,p,['outer','inner','curve']);
  expect(await page.locator('.edit-vertex').count()).toBe(0);
  const edge=await state(page); await page.getByTestId('pen-tool').click();
  await page.mouse.click(...await screen(page,p,[400,300]));
  expect((await state(page)).project.scenes).toEqual(edge.project.scenes);
  expect(errors).toEqual([]);
});
