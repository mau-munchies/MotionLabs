import { projectMenu } from './studioNavigation';
import { answerDialogs } from './answerDialogs';
import { expect, test, type Page } from '@playwright/test';
import { kf, layer, project, scene } from '../../src/sdk';
import type { Project } from '../../src/model/schema';
import type { EditorState } from '../../src/state/store';
import { planeMap, projectPose } from '../../src/render/space3d';
const fov=2*Math.atan(400/1200)*180/Math.PI;
function fixture() { return project({name:'camera3d',width:400,height:300,perspective:600,background:'#000000',scenes:[scene('s',2,[
  layer.null({id:'g',x:200,y:150}),layer.rect({id:'box',parent:'g',x:80,y:0,width:32,height:24,color:'#ffffff'}),
  layer.rect({id:'hud',x:35,y:35,width:20,height:20,color:'#ff0000',parallax:0}),layer.camera({id:'cam',mode:'3d',fov,orbitY:35,dolly:120}),
])] }); }
async function prepare(page:Page,p:Project){await page.evaluate(async p=>{const w=window as unknown as {__project:Project;__prepare:(p:Project,d:string)=>Promise<void>};w.__project=p;await w.__prepare(p,'');},JSON.parse(JSON.stringify(p)));}
const pixels=async(page:Page,t:number)=>Buffer.from(await page.evaluate(t=>(window as unknown as {__renderPixels:(t:number)=>Promise<string>}).__renderPixels(t),t),'base64');
function center(p:Buffer,w:number){let n=0,x=0,y=0;for(let i=0;i<p.length;i+=4)if(p[i]>160&&p[i+1]>160&&p[i+2]>160){n++;x+=(i/4)%w;y+=Math.floor(i/4/w);}return{n,x:x/n,y:y/n};}
test('3D camera projects ordinary layers, keeps HUD fixed, and renders deterministic orbit/dolly/lens changes',async({page})=>{
  await page.goto('/render.html');await page.waitForFunction(()=>!!(window as unknown as {__renderReady:boolean}).__renderReady);
  const p=fixture();await prepare(page,p);const a=await pixels(page,0),c=center(a,400);
  // Independent pinhole oracle: yaw rotates an 80px offset around the target; eye distance is 600-120.
  const yaw=35*Math.PI/180;expect(c.n).toBeGreaterThan(200);expect(Math.abs(c.x-(200+600*80*Math.cos(yaw)/(480+80*Math.sin(yaw))))).toBeLessThan(2);
  expect(Math.abs(c.y-150)).toBeLessThan(1);expect(a[(35*400+35)*4]).toBe(255);
  const cam=p.scenes[0].layers[3];if(cam.type!=='camera')throw Error('camera');
  cam.props.orbitY=-35;cam.props.fov=60;cam.props.dolly=-100;await prepare(page,p);const b=await pixels(page,0);
  expect(b.equals(a)).toBe(false);expect(b[(35*400+35)*4]).toBe(255);expect(b[(35*400+35)*4+1]).toBe(0);
  await pixels(page,1);expect((await pixels(page,0)).equals(b)).toBe(true);
});
test('camera orbital blur averages projected samples and respects opt-out',async({page})=>{
  await page.goto('/render.html');await page.waitForFunction(()=>!!(window as unknown as {__renderReady:boolean}).__renderReady);
  const p=fixture();p.settings.shutterAngle=360;p.settings.motionBlurSamples=4;
  const cam=p.scenes[0].layers[3];if(cam.type!=='camera')throw Error('camera');
  cam.props.motionBlur=true;cam.keyframes['props.orbitY']=[kf(0,-70),kf(1,70)];
  await prepare(page,p);const blur=await pixels(page,0.5);p.scenes[0].layers[1].motionBlur=false;await prepare(page,p);
  const sharp=await pixels(page,0.5);expect(blur.equals(sharp)).toBe(false);const samples:Buffer[]=[];
  for(let i=0;i<4;i++)samples.push(await pixels(page,0.5+((i+0.5)/4-0.5)/30));
  let worst=0;for(let i=0;i<blur.length;i++)worst=Math.max(worst,Math.abs(blur[i]-Math.round(samples.reduce((s,b)=>s+b[i],0)/4)));
  expect(worst).toBeLessThanOrEqual(2);
});
const state=(page:Page)=>page.evaluate(()=>{const s=(window as unknown as {__editor:{getState:()=>EditorState}}).__editor.getState();return{project:JSON.parse(JSON.stringify(s.project)) as Project,selected:s.selectedLayerIds,past:s.past.length,dirty:s.dirty};});
async function load(page:Page,p:Project){await page.goto('/');await page.getByTestId('preview-overlay').waitFor();await page.evaluate(p=>(window as unknown as {__editor:{getState:()=>EditorState}}).__editor.getState().loadProject(p,null,null),JSON.parse(JSON.stringify(p)));}
async function at(page:Page,p:Project,xy:[number,number]):Promise<[number,number]>{const b=(await page.getByTestId('preview-overlay').boundingBox())!;return[b.x+xy[0]*b.width/p.settings.width,b.y+xy[1]*b.height/p.settings.height];}
function projected(p:Project,x:number,y:number):[number,number]{const sc=p.scenes[0],l=sc.layers[1],v=projectPose(l,0,sc,p.settings);return planeMap(v.matrix,v.view,v.post).project(x,y)!;}
async function field(page:Page,id:string,v:string){const f=page.getByTestId(id);await f.fill(v);await f.press('Enter');}
test('3D camera picking and dragging use the same projection; controls keyframe and survive save/reopen',async({page})=>{
  const p=fixture();await load(page,p);const a=await at(page,p,projected(p,2,2));await page.mouse.click(...a);expect((await state(page)).selected).toEqual(['box']);
  const before=await state(page);await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(a[0]+45,a[1]+22,{steps:8});await page.mouse.up();
  const moved=await state(page),b=await at(page,moved.project,projected(moved.project,2,2));expect(Math.abs(b[0]-a[0]-45)).toBeLessThan(1.5);expect(Math.abs(b[1]-a[1]-22)).toBeLessThan(1.5);expect(moved.past).toBe(before.past+1);
  await page.keyboard.press('Control+z');expect((await state(page)).project.scenes).toEqual(before.project.scenes);
  await page.evaluate(()=>(window as unknown as {__editor:{getState:()=>EditorState}}).__editor.getState().selectLayers(['cam']));
  await expect(page.getByTestId('camera-3d')).toBeChecked();await page.getByTestId('camera-3d').uncheck();await page.getByTestId('camera-3d').blur();await page.keyboard.press('Control+z');await expect(page.getByTestId('camera-3d')).toBeChecked();
  await field(page,'prop-props.orbitX','18');await field(page,'prop-props.dolly','150');await field(page,'prop-props.fov','50');await field(page,'prop-z','20');
  await page.getByTestId('kf-toggle-props.orbitY').click();await page.evaluate(()=>(window as unknown as {__editor:{getState:()=>EditorState}}).__editor.getState().setTime(1));await field(page,'prop-props.orbitY','-25');
  expect((await state(page)).project.scenes[0].layers[3].keyframes['props.orbitY'].map(k=>k.value)).toEqual([35,-25]);
  const name='camera3d-ui-'+Date.now();await answerDialogs(page, { prompt: name });await page.getByTestId('save').click();await expect.poll(async()=>(await state(page)).dirty).toBe(false);const saved=(await state(page)).project;
  await page.screenshot({path:'exports/qa-camera3d.png'});await page.reload();await projectMenu(page,'Abrir');await page.getByRole('button',{name:new RegExp(name)}).click();await expect.poll(async()=>(await state(page)).project.name).toBe(saved.name);expect((await state(page)).project.scenes).toEqual(saved.scenes);
});

test('a new pen drawing starts under the mouse through an animated 3D camera',async({page})=>{
  const p=fixture();p.scenes[0].layers[3].keyframes['props.orbitY']=[kf(0,-20),kf(1,40)];await load(page,p);
  await page.evaluate(()=>(window as unknown as {__editor:{getState:()=>EditorState}}).__editor.getState().setTime(0.75));
  await page.getByTestId('pen-tool').click();const points:[number,number][]=[[150,100],[250,100],[220,200]];
  for(const point of [...points,points[0]])await page.mouse.click(...await at(page,p,point));
  const saved=(await state(page)).project,sc=saved.scenes[0],l=sc.layers.find(l=>l.type==='vector')!;
  if(l.type!=='vector')throw Error('vector');const item=l.props.items[0];if(item.type!=='path')throw Error('path');
  expect(item.paths[0].closed).toBe(true);expect(item.paths[0].vertices).toHaveLength(3);
  const v=projectPose(l,0.75,sc,saved.settings),m=planeMap(v.matrix,v.view,v.post);
  for(const [i,xy] of item.paths[0].vertices.entries()){const q=m.project(...xy)!;expect(Math.abs(q[0]-points[i][0])).toBeLessThan(1);expect(Math.abs(q[1]-points[i][1])).toBeLessThan(1);}
});
