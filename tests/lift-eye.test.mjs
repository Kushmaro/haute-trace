import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Raycaster, Vector3 } from '../dist/vendor/three.module.js';
import { makeScenery } from '../dist/scenery.js';
import { buildLifts, liftEye, prepareLifts } from '../dist/lifts.js';

function setup(t,type,seats){
  globalThis.document={createElement:()=>({getContext:()=>({fillText(){},fillRect(){}})})};
  t.after(()=>{delete globalThis.document;});
  const lift={type,seats,name:'Test',points:[[0,0],[0,-160],[160,-160]]};
  const world=prepareLifts({lifts:[lift],ground:(x,z)=>2000+(x-z)*.2});
  const scene=new Group(), draw=buildLifts(world,scene,makeScenery());
  const ride={lift,t:.5}, p=lift.at(ride.t);
  const run={...p,ride,time:3,board:false};
  return {scene,ride,update:(helmet,drift)=>draw(run,helmet,drift),p,eye:liftEye(ride,p.y)};
}

test('the helmet stays directly above the occupied seat through a bend',t=>{
  for(const seats of [1,2,3,6,8]){
    const {scene,update,p,eye}=setup(t,'chair_lift',seats);
    update(true);
    const passenger=scene.children.find(o=>o.isGroup&&o.visible);
    assert.ok(passenger);
    assert.equal(eye.yaw,p.yaw);
    assert.ok(eye.pitch<0&&eye.pitch>-.3);
    assert.ok(Math.abs(eye.y-passenger.position.y-.78)<1e-6);
    assert.ok(Math.hypot(eye.x-passenger.position.x,eye.z-passenger.position.z)<1e-6);
    assert.equal(passenger.getObjectByName('Jacket').visible,false);
    assert.equal(passenger.getObjectByName('Left ski').visible,true);
  }
});

test('only the occupied cabin swaps to an open view through the frame',t=>{
  for(const type of ['gondola','cable_car','funicular']){
    const {scene,update,eye}=setup(t,type);
    const exterior=scene.getObjectByName('cabins'),interior=scene.getObjectByName('cabin-interior');
    update(false);
    const count=exterior.count;
    update(true);
    assert.equal(interior.count,1);
    assert.equal(exterior.count,count-(type==='funicular'?0:1));
    const ray=new Raycaster(new Vector3(eye.x,eye.y,eye.z),new Vector3(Math.sin(eye.yaw),0,-Math.cos(eye.yaw)));
    assert.equal(ray.intersectObject(interior).length,0);
    ray.ray.direction.set(0,-1,0);
    assert.ok(ray.intersectObject(interior)[0].distance>1);
    update(false);
    assert.equal(interior.visible,false);
    assert.equal(exterior.count,count);
  }
});

test('a tow keeps the stem behind the eye and restores the rider when the camera changes',t=>{
  const {scene,ride,update,p,eye}=setup(t,'t-bar');
  update(true);
  assert.ok((eye.x-p.x)*Math.sin(p.yaw)-(eye.z-p.z)*Math.cos(p.yaw)>.1);
  const group=scene.children.find(o=>o.isGroup&&o.visible);
  assert.equal(group.getObjectByName('Jacket').visible,false);
  const initial=group.position.y;
  update(true,()=>.6);
  assert.ok(Math.abs(group.position.y-initial-.6)<1e-6);
  assert.ok(Math.abs(liftEye(ride,p.y,.6).y-eye.y-.6)<1e-6);
  update(false);
  assert.equal(group.getObjectByName('Jacket').visible,true);
});
