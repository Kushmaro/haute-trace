import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scene, Vector3 } from '../dist/vendor/three.module.js';
import { makeScenery } from '../dist/scenery.js';
import { createLandscape, obstacleTop } from '../dist/landscape.js';
import { FreeRide, makeResort, treeSurvey } from '../dist/resort.js';
import { release } from '../dist/kit.js';

// Inspect the same locations used to place the local meshes and shadows.
function landscape(t,world){
  const scene=new Scene(), points=[];
  t.after(()=>release(scene));
  const noise={userData:{sky:{skySun:{value:new Vector3(-.6,.7,-.3)}}}};
  const shade={clear(){points.length=0;},stamp:p=>points.push(p),building(){}};
  const update=createLandscape(world,scene,makeScenery(),shade,()=>0,noise);
  return {points,update,world};
}

function localPatch(t,ground,treeCover){
  const patch=landscape(t,{
    houses:[],ground,treeCover,houseAt:()=>false,
    cleared:(x,z)=>Math.abs(x)<20||Math.abs(x)>168||Math.abs(z)>158,
  });
  patch.update({x:0,z:0});
  return patch;
}

test('mature trees and saplings respect clear corridors and return to the same surveyed grove',t=>{
  const {points,update,world}=localPatch(t,x=>1780+x*.08,x=>x>0?1:0);
  const canopy=points.filter(p=>p.x>0);
  assert.equal(canopy.length,points.length);
  assert.ok(canopy.some(p=>p.scale<.78)&&canopy.some(p=>p.scale>1.8));
  for(const p of points){
    assert.ok(p.kind==='pine'||p.kind==='fir');
    assert.equal(world.cleared(p.x,p.z),false);
    assert.equal(p.y,world.ground(p.x,p.z));
    if(Math.hypot(p.x,p.z)<55)for(const d of [-.45,0,.45]){
      assert.ok(world.obstacle(p.x+d*p.scale,p.z));
      assert.ok(world.obstacle(p.x,p.z+d*p.scale));
    }
  }
  const first=structuredClone(points);
  update({x:3600,z:0});
  update({x:0,z:0});
  assert.deepEqual(points,first);
});

for(const [id,woods] of [
  ['les-arcs',[[-2880,-440]]],
  ['tignes',[[1360,-4440],[7440,1720]]] // Pavot and Val d'Isère
])test(id+' · dense surveyed stands leave room to turn and the powder drops stay clear',t=>{
  const read=s=>readFileSync(new URL('../dist/data/'+id+s,import.meta.url));
  const grid=read('-elevation.bin');
  const heights=new Int16Array(grid.buffer,grid.byteOffset,grid.byteLength/2);
  const treeCover=treeSurvey(read('-woodland.bin'),heights.length/901-1);
  const buildings=JSON.parse(read('-buildings.json')),venues=JSON.parse(read('-venues.json'));
  const lakes=JSON.parse(readFileSync(new URL('../dist/data/lakes.json',import.meta.url)))[id];
  const world=makeResort(id,{...JSON.parse(read('.json')),treeCover,buildings,venues,lakes},heights);
  const {points,update}=landscape(t,world);
  for(const [x,z] of woods){
    update({x,z});
    const trees=points.filter(p=>p.kind==='pine'||p.kind==='fir');
    const hectare=trees.filter(p=>Math.abs(p.x-x)<50&&Math.abs(p.z-z)<50);
    assert.ok(hectare.length>210);
    for(const p of hectare){
      assert.ok(treeCover(p.x,p.z)>0);
      assert.equal(world.cleared(p.x,p.z),false);
      assert.equal(p.y,world.ground(p.x,p.z)+world.relief(p.x,p.z));
      assert.equal(world.obstacleAt(p.x,p.z,p.y+.1)?.kind,p.kind);
    }
    // Trace an actual line through this hectare in 2 m steps. Allow
    // steering 2 m either way and require 3 m clearance to either side.
    let path=Array(51).fill(true);
    for(let i=0;i<51;i++){
      path=path.map((open,j)=>(open||path[j-1]||path[j+1])&&
        trees.every(p=>(p.x-x+50-j*2)**2+(p.z-z+50-i*2)**2>3**2));
    }
    assert.ok(path.some(Boolean));
  }
  for(const start of world.powderStarts){
    const rider=new FreeRide(world,true,()=>{},start),{name,view:{x,z}}=start;
    let distance=0,next=0;
    for(let tick=0;tick<35*120&&distance<190;tick++){
      distance=Math.hypot(rider.x-x,rider.z-z);
      if(distance>=next){
        update(rider);
        const dx=Math.cos(rider.heading),dz=Math.sin(rider.heading);
        for(const u of [-2,0,2])assert.equal(world.obstacle(rider.x+u*dx,rider.z+u*dz),null,name);
        next+=4;
      }
      rider.step(1/120,{tuck:true});
    }
    assert.ok(distance>=190&&rider.falls===0,name);
    assert.ok(points.every(p=>!world.powderClearance(p.x,p.z)),name);
  }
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
