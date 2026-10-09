import { describe, expect, it } from 'vitest';
import { kf, layer, project, scene } from '../../src/sdk';
import { CameraPropsSchema } from '../../src/model/schema';
import { apply, cameraView } from '../../src/render/geometry';
import { apply4, cameraProjection, depthOrder, planeMap, projectPose, usesPerspective } from '../../src/render/space3d';
import { setAnimatedValue } from '../../src/model/project';
const fov = 2 * Math.atan(800 / 2000) * 180 / Math.PI;
const fixture = () => project({ name:'camera', width:800,height:600,perspective:1000, scenes:[scene('s',2,[
  layer.rect({id:'box',x:500,y:300,width:80,height:60}), layer.camera({id:'cam',mode:'3d',fov}),
])] });
function map(p:ReturnType<typeof fixture>, t=0) {
  const sc=p.scenes[0], l=sc.layers[0], proj=projectPose(l,t,sc,p.settings);
  return planeMap(proj.matrix,proj.view,proj.post);
}
function camera(p:ReturnType<typeof fixture>) { const c=p.scenes[0].layers.at(-1)!;if(c.type!=='camera')throw Error('camera');return c; }
describe('perspective camera',()=>{
  it('keeps old cameras affine and parses legacy props with safe defaults',()=>{
    expect(CameraPropsSchema.parse({centerX:400,centerY:300}).mode).toBe('2d');
    const p=fixture(),cam=camera(p);cam.props.mode='2d';cam.scale=2;cam.x=420;
    expect(usesPerspective(p.scenes[0].layers[0],0,p.scenes[0])).toBe(false);
    const c=cameraProjection(p.scenes[0].layers[0],0,p.scenes[0],p.settings);
    expect(c.post).toEqual(cameraView(p.scenes[0].layers[0],0,{scene:p.scenes[0]}));
    expect(apply(c.post!,500,300)).toEqual([560,300]);
  });
  it('has the expected focal projection and exact inverse with orbit/roll',()=>{
    const p=fixture(),cam=camera(p);
    expect(map(p).project(0,0)).toEqual([500,300]);
    cam.props.orbitY=90;p.scenes[0].layers[0].z=100;
    expect(map(p).project(0,0)![0]).toBeCloseTo(400-1000*100/1100,7);
    cam.props.orbitX=24;cam.props.orbitY=-38;cam.rotation=12;cam.props.dolly=120;
    const m=map(p),point=m.project(24,-19)!;
    expect(m.unproject(...point)![0]).toBeCloseTo(24,7);expect(m.unproject(...point)![1]).toBeCloseTo(-19,7);
  });
  it('keeps the target centered and separates lens changes from dolly perspective',()=>{
    const p=fixture(),cam=camera(p),l=p.scenes[0].layers[0];
    l.x=400;l.y=300;cam.props.orbitX=40;cam.props.orbitY=65;cam.props.dolly=300;
    expect(map(p).project(0,0)![0]).toBeCloseTo(400,8);expect(map(p).project(0,0)![1]).toBeCloseTo(300,8);
    cam.props.orbitX=cam.props.orbitY=0;l.x=500;cam.props.dolly=500;
    expect(map(p).project(0,0)![0]).toBeCloseTo(600,8);
    l.z=500;expect(map(p).project(0,0)![0]).toBeCloseTo(500,8);
    cam.props.dolly=0;cam.props.fov=2*Math.atan(800/4000)*180/Math.PI;
    expect(map(p).project(0,0)![0]).toBeCloseTo(400+2000*100/1500,8);
  });
  it('ignores camera for HUD and obeys activity, animated props, and SDK aliases',()=>{
    const p=project({name:'keys',width:800,height:600,scenes:[scene('s',3,[layer.rect({width:20,height:20,parallax:0}),
      layer.camera({start:1,duration:1,keys:{orbitY:[kf(0,0),kf(1,60)],dolly:[kf(0,0),kf(1,200)]}}),
    ])]});
    const c=camera(p),l=p.scenes[0].layers[0];expect(c.props.mode).toBe('3d');expect(c.keyframes['props.orbitY']).toHaveLength(2);
    expect(usesPerspective(l,1.5,p.scenes[0])).toBe(false);l.parallax=1;
    expect(usesPerspective(l,0.5,p.scenes[0])).toBe(false);expect(usesPerspective(l,1.5,p.scenes[0])).toBe(true);
    expect(usesPerspective(l,2,p.scenes[0])).toBe(false);
    setAnimatedValue(c,'props.fov',55,0,30);expect(c.props.fov).toBe(55);
  });
  it('sorts planes by camera depth and rejects content behind the eye',()=>{
    const p=fixture(),cam=camera(p);p.scenes[0].layers[0].x=300;
    p.scenes[0].layers.splice(1,0,{...p.scenes[0].layers[0],id:'right',x:500});cam.props.orbitY=90;
    expect(depthOrder(p.scenes[0],0,p.settings).map(l=>l.id)).toEqual(['right','box','cam']);
    cam.props.orbitY=0;p.scenes[0].layers[0].z=-1200;
    expect(map(p).project(0,0)).toBeNull();expect(map(p).unproject(400,300)).toBeNull();
    cam.props.dolly=2000;const view=cameraProjection(p.scenes[0].layers[0],0,p.scenes[0],p.settings);
    expect(apply4(view.matrix,400,300)[2]+view.view.f).toBeCloseTo(1,8);
  });
});
