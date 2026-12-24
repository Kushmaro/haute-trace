import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from '../dist/vendor/three.module.js';
import { makeScenery } from '../dist/scenery.js';
import { createLandscape, obstacleTop } from '../dist/landscape.js';
import { release } from '../dist/kit.js';

// Inspect the same locations used to place the local meshes and shadows.
function localPatch(t,ground,treeCover){
  const scene=new Scene(), points=[];
  t.after(()=>release(scene));
  const noise={userData:{sky:{skySun:{value:new Vector3(-.6,.7,-.3)}}}};
  const world={
    houses:[],ground,treeCover,houseAt:()=>false,
    cleared:(x,z)=>Math.abs(x)<20||Math.abs(x)>168||Math.abs(z)>158,
  };
  const shade={clear(){points.length=0;},stamp:p=>points.push(p)};
  const update=createLandscape(world,scene,makeScenery(),shade,()=>0,noise);
  update({x:0,z:0});
  return {points,update,world};
}

test('mature trees and saplings respect clear corridors and return to the same surveyed grove',t=>{
  const {points,update,world}=localPatch(t,x=>1780+x*.08,x=>x>0?1:0);
  const canopy=points.filter(p=>p.x>0);
  assert.ok(canopy.length>4*(points.length-canopy.length));
  assert.ok(canopy.some(p=>p.scale<.78)&&canopy.some(p=>p.scale>1.8));
  for(const p of points){
    assert.ok(p.kind==='pine'||p.kind==='fir');
    assert.equal(world.cleared(p.x,p.z),false);
    assert.equal(p.y,world.ground(p.x,p.z));
    if(Math.hypot(p.x,p.z)<55)assert.ok(world.obstacle(p.x,p.z));
  }
  const first=structuredClone(points);
  update({x:3600,z:0});
  update({x:0,z:0});
  assert.deepEqual(points,first);
});

test('outcrops grow from steep terrain with roots inside the mountainside',t=>{
  const {points,world}=localPatch(t,(x,z)=>2900-1.8*z);
  assert.ok(points.some(p=>p.kind==='crag'));
  for(const p of points){
    assert.ok(p.tilt>.6&&p.tilt<Math.atan(1.8));
    assert.ok(Math.abs(p.angle)<.13);
    assert.ok(p.y<world.ground(p.x,p.z)-.09*p.scale);
  }
});

test('a jump clears the tilted upper surface in both downhill and cross-slope directions',()=>{
  const rock={kind:'rock',x:10,z:-8,y:2010,angle:.63,tilt:.72,scale:2.5};
  const {angle,tilt,scale}=rock;
  for(const side of [-.6,0,.6])for(const a of [-.51,0,.51]){
    // Rotate points on the model dome exactly as its instance is drawn.
    const u=1.04*side,r=Math.sqrt(1-side*side);
    const v=1.04*r*Math.sin(a),h=1.2*r*Math.cos(a);
    const reach=scale*(v*Math.cos(tilt)+h*Math.sin(tilt));
    const x=rock.x+scale*u*Math.cos(angle)+reach*Math.sin(angle);
    const z=rock.z-scale*u*Math.sin(angle)+reach*Math.cos(angle);
    const y=rock.y-.08+scale*(h*Math.cos(tilt)-v*Math.sin(tilt));
    assert.ok(Math.abs(obstacleTop(rock,x,z)-y)<1e-6);
  }
});
