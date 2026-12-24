import test from 'node:test';
import assert from 'node:assert/strict';
import { paceAt, lens, speedPass } from '../dist/speed.js';
import * as T from '../dist/vendor/three.module.js';
import { FreeRide } from '../dist/resort.js';
import { snowNoise } from '../dist/alpine.js';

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

// Inspect the same render graph the browser draws. The HUD is outside it.
function cameraPass(tier,float=true){
  const scene=new T.Scene(),eye=new T.PerspectiveCamera(54,1.6,.08,70000);
  const sun=new T.Vector3(22,8.6,-88),noise=snowNoise(sun,true);
  noise.userData.lightFloor=noise;
  const size=new T.Vector2(1440,900);
  let target,grade,resolve;
  const renderer={
    extensions:{has:()=>float},getContext:()=>({getInternalformatParameter:()=>[2]}),
    getDrawingBufferSize:s=>s.copy(size),setRenderTarget:t=>{target=t;},
    render(s){
      if(s===scene)return;
      const m=s.children[0].material;
      if(m.uniforms.toneMappingExposure)grade={m,target};
      if(m.uniforms.previous)resolve={m,target};
    }
  };
  const pass=speedPass(renderer,sun,tier,noise);
  return {pass,size,draw(dt=1/60,helmet=false,storm=false){
    pass.render(scene,eye,1,0,helmet,storm,dt);
    return {grade,resolve,target};
  },dispose(){pass.dispose();noise.dispose();}};
}

test('one ACES fit at every quality with smooth exposure recovery and a non-float fallback',()=>{
  for(const [tier,float] of [[0,false],[1,true],[2,false],[2,true],[3,true]]){
    const graph=cameraPass(tier,float);
    graph.pass.adaptLight(1,0,true);
    const {grade:{m},target,resolve}=graph.draw();
    assert.equal(target,null);
    assert.equal(!!resolve,tier>=2&&float);
    assert.equal(m.toneMapped,false);
    assert.equal(m.uniforms.evening.value,1);
    assert.equal(m.fragmentShader.match(/ACESFilmicToneMapping\(/g).length,1);
    const exposure=m.uniforms.toneMappingExposure,day=exposure.value;
    graph.pass.adaptLight(0,.1,false);
    const entering=exposure.value;
    graph.pass.adaptLight(0,0,true);
    assert.ok(day<entering&&entering<exposure.value);
    graph.pass.adaptLight(1,0,true);
    assert.equal(exposure.value,day);
    graph.dispose();
  }
});

test('temporal samples alternate, reject cuts, storm, rewind and resize, then release both buffers',()=>{
  const graph=cameraPass(2);
  let released=0;
  const {grade,resolve}=graph.draw();
  const u=resolve.m.uniforms;
  assert.equal(u.valid.value,false);
  assert.equal(grade.target.texture,u.current.value);
  assert.equal(grade.target.depthBuffer,false);
  const next=graph.draw();
  assert.notEqual(next.grade.target,grade.target);
  assert.equal(u.previous.value,grade.target.texture);
  assert.equal(u.valid.value,true);
  for(const [dt,helmet,storm,valid] of [[0,false,false,false],[1/60,true,false,false],
    [1/60,true,true,false],[1/60,true,true,true],[.25,true,true,false]]){
    graph.draw(dt,helmet,storm);
    assert.equal(u.valid.value,valid);
    assert.notEqual(u.current.value,u.previous.value);
  }
  graph.size.set(912,570);
  graph.draw(1/60,true,true);
  assert.equal(u.valid.value,false);
  graph.draw(1/60,true,true);
  assert.equal(u.valid.value,true);
  for(const t of [grade.target,next.grade.target]){
    assert.deepEqual([t.width,t.height],[912,570]);
    t.addEventListener('dispose',()=>released++);
  }
  graph.dispose();
  assert.equal(released,2);
});
