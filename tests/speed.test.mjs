import test from 'node:test';
import assert from 'node:assert/strict';
import { paceAt, lens } from '../dist/speed.js';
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
