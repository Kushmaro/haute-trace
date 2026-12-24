import test from 'node:test';
import assert from 'node:assert/strict';
import { snowWear } from '../dist/snow-wear.js';
import { tracks } from '../dist/snow-contact.js';
import { Scene } from '../dist/vendor/three.module.js';

test('the same fast straight edge leaves continuous pressure independent of frame rate',()=>{
  const carve=fps=>{
    const wear=snowWear(), run={x:.1875,z:0,time:0,snowSession:0,course:{ground:()=>2200},
      speed:36,board:true,carving:true,edge:.8};
    wear.update(run);
    const step=tracks(new Scene(),undefined,undefined,undefined,wear);
    for(let i=0;i<=fps;i++){
      run.time=i/fps;
      run.z=-run.speed*run.time;
      step(run);
    }
    return Array.from({length:88},(_,i)=>wear.map.image.data[128+256*(126-i)]);
  };
  const reference=carve(60);
  for(const fps of [20,30,120]){
    const pressure=carve(fps);
    assert.ok(pressure.every(v=>v>0));
    assert.deepEqual(pressure,reference);
  }
});

test('distant passes stay in history without uploading an unchanged map',()=>{
  const wear=snowWear(), run={x:0,z:0,time:1,snowSession:0};
  wear.update(run);
  const version=wear.map.version;
  wear.stamp(68,0,.4,.7,1);
  assert.equal(wear.map.version,version);
  run.x=67;
  wear.update(run);
  assert.ok(wear.map.image.data.some(Boolean));
});

test('crossing tracks pack the surface and winding back a saturated patch restores each pass',()=>{
  const wear=snowWear(), run={x:-42,z:3210,time:0,snowSession:0};
  wear.update(run);
  const pixels=wear.map.image.data;
  wear.stamp(run.x,run.z,.45,1,1);
  const first=pixels.slice();
  assert.ok(first.some(v=>v>0));
  for(let i=2;i<=20;i++)wear.stamp(run.x,run.z,.45,1,i);
  assert.ok(pixels.some(v=>v===255));
  run.time=1;
  wear.update(run);
  assert.deepEqual(pixels,first);
  run.time=0;
  wear.update(run);
  assert.ok(!pixels.some(Boolean));
});

test('snow stays fixed over a moving texture boundary and a different snowfall starts clean',()=>{
  const wear=snowWear(), run={x:0,z:-4.6,time:7,snowSession:0};
  wear.update(run);
  wear.stamp(0,0,.4,.7,3);
  const pixels=wear.map.image.data,first=pixels.slice();
  run.x=13;
  wear.update(run);
  assert.notDeepEqual(pixels,first);
  run.x=800;
  wear.update(run);
  assert.ok(!pixels.some(Boolean));
  run.x=0;
  wear.update(run);
  assert.deepEqual(pixels,first);
  run.snowSession=2;
  wear.update(run);
  assert.ok(!pixels.some(Boolean));
  wear.stamp(0,0,.7,1,8);
  wear.update({...run,time:9});
  assert.ok(!pixels.some(Boolean));
});
