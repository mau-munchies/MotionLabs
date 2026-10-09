import { expect, test, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import { apply4, defaultFocal, pose4, project3 } from '../../src/render/space3d';
import { apply, cameraView } from '../../src/render/geometry';
import type { EditorState } from '../../src/state/store';
import type { Project } from '../../src/model/schema';
type Point = [number, number];
function fixture(tilted = true) {
  return project({ name: 'cursor perspective', width: 600, height: 400, perspective: 900, background: '#000000', scenes: [scene('s', 2, [
    layer.null({ id: 'g', x: 290, y: 200, rotation: 8, rotationX: tilted ? 18 : 0, rotationY: tilted ? -30 : 0, z: tilted ? 60 : 0 }),
    layer.cursor({ id: 'cursor', parent: 'g', size: 50, style: 'dot', color: '#ffffff', rotationY: tilted ? 20 : 0, z: tilted ? 80 : 0,
      points: [{ time:0, x:-160, y:-60 }, { time:1, x:160, y:60 }], smoothing: false }),
    layer.camera({ x:300, y:200, zoom:1.1 }),
  ])] });
}
const cursor = (p: Project) => {
  const l=p.scenes[0].layers.find(l=>l.id==='cursor')!;
  if(l.type!=='cursor') throw Error('Expected cursor');
  return l;
};
function projected(p: Project, xy: Point, t: number, position = false): Point {
  const sc=p.scenes[0], l=cursor(p);
  const world=position ? apply4(pose4(sc.layers[0],t,{scene:sc}),...xy,l.z??0) : apply4(pose4(l,t,{scene:sc}),...xy);
  const [x,y]=project3({cx:p.settings.width/2,cy:p.settings.height/2,f:p.settings.perspective??defaultFocal(p.settings.width)},world);
  const c=cameraView(l,t,{scene:sc}); return c ? apply(c,x,y) : [x,y];
}
async function prepare(page: Page,p:Project) {
  await page.evaluate(async p=>{
    const w=window as unknown as { __project:Project; __prepare:(p:Project,dir:string)=>Promise<void> };
    w.__project=p; await w.__prepare(p,'');
  },JSON.parse(JSON.stringify(p)));
}
const pixels=async(page:Page,t:number)=>Buffer.from(await page.evaluate(t=>(window as unknown as {__renderPixels:(t:number)=>Promise<string>}).__renderPixels(t),t),'base64');
function bounds(pixels:Buffer,width:number,red=false) {
  let count=0,x=0,y=0,minX=Infinity,maxX=-Infinity;
  for(let i=0;i<pixels.length;i+=4) if(red ? pixels[i]>25&&pixels[i+1]<20 : pixels[i]>180&&pixels[i+1]>180&&pixels[i+2]>180) {
    const px=(i/4)%width,py=Math.floor(i/4/width); count++;x+=px;y+=py;minX=Math.min(minX,px);maxX=Math.max(maxX,px);
  }
  return {count,x:x/count,y:y/count,width:maxX-minX};
}

test('3D cursor follows its path under parent/camera, blurs automatically, and is seek deterministic',async({page})=>{
  await page.goto('/render.html'); await page.waitForFunction(()=>!!(window as unknown as {__renderReady:boolean}).__renderReady);
  const p=fixture(); await prepare(page,p);
  for(const t of [0,0.5,1]) {
    const b=bounds(await pixels(page,t),600), tip=projected(p,[0,0],t);
    expect(b.count).toBeGreaterThan(100); expect(Math.abs(b.x-tip[0])).toBeLessThan(1.5);expect(Math.abs(b.y-tip[1])).toBeLessThan(1.5);
  }
  const sharp=await pixels(page,0.5); p.settings.autoMotionBlur=true; p.settings.shutterAngle=360;p.settings.motionBlurSamples=4;
  await prepare(page,p);const blurred=await pixels(page,0.5);expect(blurred.equals(sharp)).toBe(false);
  await pixels(page,1.5);expect((await pixels(page,0.5)).equals(blurred)).toBe(true);
  cursor(p).motionBlur=false;await prepare(page,p);expect((await pixels(page,0.5)).equals(sharp)).toBe(true);
});

test('cursor press is applied once and large click ripples are not cropped by the 3D raster',async({page})=>{
  await page.goto('/render.html');await page.waitForFunction(()=>!!(window as unknown as {__renderReady:boolean}).__renderReady);
  const p=project({name:'press',width:600,height:400,perspective:900,background:'#000000',scenes:[scene('s',2,[
    layer.cursor({id:'cursor',size:120,style:'dot',points:[{time:0,x:300,y:200}],clicks:[1],rippleColor:'#ff0000',z:80}),
  ])]});
  await prepare(page,p);
  const rest=bounds(await pixels(page,0.8),600), pressed=bounds(await pixels(page,1.1),600);
  expect(pressed.count/rest.count).toBeGreaterThan(0.62);expect(pressed.count/rest.count).toBeLessThan(0.72);
  const ring=bounds(await pixels(page,1.4),600,true);expect(ring.width).toBeGreaterThan(270);expect(Math.abs(ring.x-300)).toBeLessThan(2);
  const image=await pixels(page,1.1);await pixels(page,0.2);expect((await pixels(page,1.1)).equals(image)).toBe(true);
});

const state=(page:Page)=>page.evaluate(()=>{
  const s=(window as unknown as {__editor:{getState:()=>EditorState}}).__editor.getState();
  return {project:JSON.parse(JSON.stringify(s.project)) as Project,past:s.past.length,selected:s.selectedLayerIds};
});
async function load(page:Page,p:Project) {
  await page.goto('/');await page.getByTestId('preview-overlay').waitFor();
  await page.evaluate(p=>{const s=(window as unknown as {__editor:{getState:()=>EditorState}}).__editor.getState();s.loadProject(p,null,null);s.setTime(0.5);},JSON.parse(JSON.stringify(p)));
}
async function screen(page:Page,p:Project,xy:Point):Promise<Point> {
  const b=(await page.getByTestId('preview-overlay').boundingBox())!;return[b.x+xy[0]*b.width/p.settings.width,b.y+xy[1]*b.height/p.settings.height];
}
async function drag(page:Page,a:Point,b:Point){await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(...b,{steps:8});await page.mouse.up();}

for(const tilted of [true,false]) test(`cursor points and whole path follow mouse under ${tilted?'3D':'2D'} parent/camera, with one undo`,async({page})=>{
  const p=fixture(tilted);await load(page,p);
  const grab:Point=[5,5],a=await screen(page,p,projected(p,grab,0.5));
  await page.mouse.click(...a);expect((await state(page)).selected).toEqual(['cursor']);
  const controls=page.locator('.cursor-point');expect(await controls.count()).toBe(2);
  const endpoint=await screen(page,p,projected(p,[160,60],0.5,true));
  const box=(await controls.nth(1).boundingBox())!;expect(Math.abs(box.x+box.width/2-endpoint[0])).toBeLessThan(0.6);
  const before=await state(page);
  await drag(page,endpoint,await screen(page,p,projected(p,[195,100],0.5,true)));
  let after=await state(page),q=cursor(after.project).props.points[1];
  expect(Math.abs(q.x-195)).toBeLessThanOrEqual(1);expect(Math.abs(q.y-100)).toBeLessThanOrEqual(1);expect(after.past).toBe(before.past+1);
  await page.keyboard.press('Control+z');expect((await state(page)).project.scenes).toEqual(before.project.scenes);
  await drag(page,a,[a[0]+45,a[1]+25]);after=await state(page);
  const moved=await screen(page,after.project,projected(after.project,grab,0.5));
  expect(Math.abs(moved[0]-a[0]-45)).toBeLessThan(1.5);expect(Math.abs(moved[1]-a[1]-25)).toBeLessThan(1.5);
  expect(after.past).toBe(before.past+1);
  const pts=cursor(after.project).props.points;expect(pts[1].x-pts[0].x).toBe(320);expect(pts[1].y-pts[0].y).toBe(120);
  await page.keyboard.press('Control+z');expect((await state(page)).project.scenes).toEqual(before.project.scenes);
  if(tilted) await page.screenshot({path:'exports/qa-space3d-cursor.png'});
});
