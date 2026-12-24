import test from 'node:test';
import assert from 'node:assert/strict';
import { snowPickup, coatedMaterial } from '../dist/snow-coat.js';
import { MeshStandardMaterial, ShaderLib } from '../dist/vendor/three.module.js';
import { Practice } from '../dist/rewind.js';

const ride={speed:15,edge:.8,powder:true,snow:{loose:1}};
test('powder collects on turns and shakes off after takeoff without depending on frame rate',()=>{
  const second=snowPickup(ride,1);
  const run={...ride};
  for(let i=0;i<120;i++)run.coating=snowPickup(run,1/120);
  assert.ok(Math.abs(run.coating-second)<1e-10);
  assert.ok(second>.25&&second<.8);
  assert.ok(snowPickup({...ride,powder:false,snow:{loose:0}},1)<.05);
  for(const field of ['air','rail','ride']){
    assert.ok(snowPickup({...run,[field]:1},1)<second);
  }
  assert.ok(snowPickup({...run,rebound:1,air:1},1)<snowPickup({...run,air:1},1));
});

test('rider snow cover rewinds with the pose, including when paused mid-turn',()=>{
  const run={...ride,time:0,locate(){},coating:0}, practice=new Practice();
  for(let i=0;i<100;i++){
    practice.record(run);
    run.coating=snowPickup(run,.02);
    run.time+=.02;
  }
  const end=run.coating;
  practice.rewind(run,.5);
  assert.ok(run.coating<end&&run.coating>0);
  assert.equal(snowPickup(run,.5),run.coating);
  assert.equal(snowPickup(run,0),run.coating);
});

test('powder uniforms preserve a custom outfit and leave shared materials untouched',()=>{
  const base=new MeshStandardMaterial();
  base.userData.kit=true;
  base.onBeforeCompile=shader=>{shader.uniforms.tint={value:7};};
  const local={coating:{value:.35},sunlit:{value:.7},slope:{}};
  const m=coatedMaterial(base,local);
  const shader={...ShaderLib.standard,uniforms:{}};
  m.onBeforeCompile(shader);
  assert.equal(shader.uniforms.coating,local.coating);
  assert.equal(shader.uniforms.sunlit,local.sunlit);
  assert.equal(shader.uniforms.tint.value,7);
  assert.notEqual(m.customProgramCacheKey(),base.customProgramCacheKey());
  const sky={skySun:{},sundown:{},whiteout:{value:0}},range={dem:{},ref:{}},elapsed={value:7.8};
  const glass=coatedMaterial(base,{...local,noise:{userData:{sky,range,elapsed}}});
  const reflected={...ShaderLib.standard,uniforms:{}};
  glass.onBeforeCompile(reflected);
  assert.notEqual(m.customProgramCacheKey(),glass.customProgramCacheKey());
  assert.equal(reflected.uniforms.dem,range.dem);
  assert.equal(reflected.uniforms.skySun,sky.skySun);
  assert.equal(reflected.uniforms.snowField,local.slope);
  assert.equal(reflected.uniforms.whiteout,sky.whiteout);
  assert.equal(reflected.uniforms.elapsed,elapsed);
  assert.equal(shader.uniforms.dem,undefined);
  glass.dispose();
  assert.ok(base.userData.kit&&!m.userData.kit&&m.userData.shared);
  base.dispose();m.dispose();
});
