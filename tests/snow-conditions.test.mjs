import test from 'node:test';
import assert from 'node:assert/strict';
import { alpineSnow, snowNoise } from '../dist/alpine.js';
import { driftScale, snowAt } from '../dist/snow-conditions.js';
import { FreeRide } from '../dist/resort.js';

const flat={ground:()=>2300};
const sample=(x,snowSession,fields={})=>snowAt({course:flat,x,z:x*.85,piste:{},powder:false,snowSession,...fields});

test('morning snow preserves handling and shaped park lines stay predictable in every session',()=>{
  const baseline=sample(0,0);
  assert.equal(baseline.grip,1);
  assert.equal(baseline.drag,0);
  for(const session of [0,1,2]){
    assert.deepEqual(sample(115,session,{piste:{park:'park'}}),baseline);
    const bumps=sample(115,session,{piste:{surface:'mogul'}});
    assert.ok(bumps.rough>.7&&!bumps.firm);
  }
});

test('tracked snow changes continuously from grippy piles to faster, slicker patches',()=>{
  let leastGrip=1,mostGrip=0;
  for(let i=-500;i<500;i++){
    const a=sample(i,1),b=sample(i+.1,1);
    assert.deepEqual(sample(i,1),a);
    assert.ok(Math.abs(a.grip-b.grip)<.06);
    if(a.firm>.9)assert.ok(a.drag<0&&a.grip<.55);
    if(a.loose>.6)assert.ok(a.drag>.42&&a.grip>.85);
    leastGrip=Math.min(leastGrip,a.grip);
    mostGrip=Math.max(mostGrip,a.grip);
  }
  assert.ok(leastGrip<.5&&mostGrip>.9);
});

test('altitude and the north-facing side of a slope preserve hard pack',()=>{
  const surface=(h,grade)=>sample(41,1,{course:{ground:(x,z)=>h+grade*(z-41*.85)}});
  const north=surface(1700,.3),south=surface(1700,-.3),high=surface(3150,-.3);
  for(const cold of [north,high]){
    assert.ok(cold.firm>south.firm);
    assert.ok(cold.grip<south.grip&&cold.drag<south.drag);
  }
  const steep=sample(41,1,{course:{ground:x=>1700+(x-41)*.8}});
  assert.ok(steep.firm>surface(1700,0).firm);
});

test('both sports slip and brake longer on hard pack and coast slower on fresh snow',()=>{
  const start={points:[[115,97.75],[115,-500]]};
  const course={start,ground:()=>2800,nearest:()=>null,area:()=>start,houseAt:()=>false,lifts:[]};
  for(const board of [false,true]){
    const ride=(session,input)=>{
      const run=new FreeRide(course,board);
      run.snowSession=session;
      run.speed=16;
      for(let i=0;i<20;i++)run.step(1/90,input);
      assert.equal(run.altitude,2800);
      return run;
    };
    assert.ok(ride(1,{steer:1}).slip>ride(0,{steer:1}).slip);
    assert.ok(ride(1,{brake:true}).speed>ride(0,{brake:true}).speed);
    assert.ok(ride(2,{}).speed<ride(0,{}).speed);
  }
});

test('a fresh layer fills scraped patches, deepens the drifts and leaves parks alone',()=>{
  assert.ok(driftScale(1)<driftScale(0)&&driftScale(0)<driftScale(2));
  for(const x of [-7700,-115,-1,0,115,7700]){
    const trail=sample(x,2),deep=sample(x,2,{powder:true,piste:null});
    assert.ok(!trail.firm&&trail.drag>0&&trail.loose>.4);
    assert.ok(deep.loose>trail.loose&&deep.loose<=1);
  }
});

test('the simulation samples the rendered noise across its wrapped texel seam',()=>{
  const noise=snowNoise(),bytes=noise.image.data;
  // Both UV layers meet at the texture origin, halfway between four texels.
  const seam=(bytes[0]+bytes[255]+bytes[65280]+bytes[65535])/(4*255)-.5;
  const snow=sample(0,2,{course:{ground:()=>1750}});
  assert.ok(Math.abs(snow.loose-(.55+.24*seam+.10*.22))<1e-8);
  const session={value:0},mat=alpineSnow(noise,{session});
  const shader={uniforms:{},vertexShader:'',fragmentShader:''};
  mat.onBeforeCompile(shader);
  session.value=2;
  assert.equal(shader.uniforms.snowSession.value,2);
  noise.dispose();
  mat.dispose();
});
