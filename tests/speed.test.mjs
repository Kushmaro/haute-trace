import test from 'node:test';
import assert from 'node:assert/strict';
import { paceAt, lens, speedPass } from '../dist/speed.js';
import * as T from '../dist/vendor/three.module.js';
import { FreeRide } from '../dist/resort.js';

test('80 and 100 km/h produce progressively wider, lower views while keeping the route scale',()=>{
  const at=v=>lens(0,paceAt(v/3.6),false);
  const slow=at(30),fast=at(80),tuck=at(100);
  assert.ok(fast.fov>slow.fov+9 && tuck.fov>fast.fov+6);
  assert.ok(tuck.rise<fast.rise && fast.rise<slow.rise);
  assert.ok(tuck.back<fast.back && fast.back<slow.back);
  const mountain={start:{points:[[0,0],[0,-500]]},lifts:[],ground:(x,z)=>2000+z*.35,
    nearest:()=>null, area:()=>null};
  for(const speed of [80,100]){
    const run=new FreeRide(mountain,false);
    run.speed=speed/3.6;
    run.step(.01,{});
    const metres=Math.hypot(run.z,run.altitude-2000);
    assert.ok(Math.abs(metres-run.speed*.01)<1e-6);
  }
});

test('helmet view stays at rider height on phone and desktop',()=>{
  for(const portrait of [true,false])for(const speed of [0,80,100,140]){
    const helmet=lens(1,paceAt(speed/3.6),portrait);
    assert.ok(helmet.back<.3 && helmet.rise>1.3 && helmet.rise<=1.6);
    assert.ok(helmet.fov>=80 && helmet.fov<=103);
  }
});

test('motion follows camera translation and yaw, with no streak across resets or reduced motion',()=>{
  const scene=new T.Scene(),eye=new T.PerspectiveCamera(54,1.6,.08,70000);
  let screen;
  const renderer={
    getContext:()=>({}),setRenderTarget(){},getDrawingBufferSize:s=>s.set(1440,900),
    render(s){if(s!==scene)screen=s.children[0].material.uniforms;}
  };
  const pass=speedPass(renderer,new T.Vector3(-64,34,-32),0);
  function draw(dt,pace=1){
    eye.updateMatrixWorld();
    pass.render(scene,eye,pace,0,false,false,dt);
    return screen.shutter.value;
  }
  eye.position.set(4240,2100,-1800);
  assert.equal(draw(1/60),0);
  const point=new T.Vector3(4245,2099,-1820),before=point.clone().project(eye);
  eye.position.z-=.36;
  eye.rotation.y=.013;
  const duration=draw(1/60);
  const projected=point.clone().applyMatrix4(eye.matrixWorldInverse).applyMatrix4(screen.toLastFrame.value);
  assert.ok(projected.distanceTo(before)<1e-8);
  assert.ok(duration>0);
  assert.equal(draw(1/30),duration/2);
  assert.equal(draw(0),0);
  assert.equal(draw(1/60,0),0);
  pass.dispose();
});
