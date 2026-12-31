import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import { Graphics } from '../dist/graphics.js';
import { View } from '../dist/view.js';
import { groundDrift, snowfall, spindrift } from '../dist/weather.js';
import { snowNoise } from '../dist/alpine.js';
import { speedPass } from '../dist/speed.js';
import { terraceMix } from '../dist/venues.js';

test('desktop Auto starts at full Retina resolution, mobile has a smaller budget and presets are ordered',()=>{
  const ratio=(name,phone=false)=>new Graphics(name,phone).ratio(1440,900,2);
  assert.equal(ratio('auto'),2);
  assert.equal(ratio('unknown'),2);
  assert.ok(ratio('auto',true)<ratio('auto'));
  for(const [a,b] of [['low','medium'],['medium','high'],['high','ultra']]){
    assert.ok(ratio(a)<ratio(b));
    assert.ok(new Graphics(a).shadows<new Graphics(b).shadows);
  }
  assert.equal(new Graphics('ultra').ratio(1280,720,1),1);
});

test('resolution reacts to sustained misses, recovers slowly and leaves fixed settings alone',()=>{
  const settings=new Graphics('auto'),fixed=new Graphics('ultra');
  for(let i=0;i<45;i++)assert.equal(settings.sample(.06),false);
  for(let i=0;i<60;i++)settings.sample(i<6?.04:.016);
  assert.equal(settings.scale,1);
  for(let i=0;i<60;i++)settings.sample(.032);
  const reduced=settings.scale;
  assert.ok(reduced<1);
  for(let i=0;i<280;i++)settings.sample(1/60);
  assert.equal(settings.scale,reduced);
  for(let i=0;i<10;i++)settings.sample(1/60);
  assert.ok(settings.scale>reduced&&settings.scale<1);
  for(let i=0;i<2000;i++){
    settings.sample(.08);
    fixed.sample(.08);
  }
  assert.equal(settings.scale,.56);
  assert.equal(fixed.scale,1);
});

test('Auto trims recurring judder but waits for a stable run before returning to full resolution',()=>{
  const g=new Graphics('auto');
  const frames=(n,missed=0)=>{
    for(let i=0;i<n;i++)g.sample(i%60<missed?1/30:1/60);
  };
  frames(45);
  frames(120,4);
  frames(60);
  assert.equal(g.scale,1);
  frames(180,3);
  assert.equal(g.scale,.94);
  frames(45+60*11);
  assert.equal(g.scale,.94);
  frames(60*12,1);
  assert.equal(g.scale,.94);
  frames(60*12);
  assert.equal(g.scale,1);
  frames(45);
  frames(60,12);
  assert.equal(g.scale,.88);
  frames(45);
  frames(60*4,1);
  assert.equal(g.scale,.88);
  frames(60*4);
  assert.equal(g.scale,.94);
  frames(45);
  frames(180,4);
  assert.equal(g.scale,.88);
  frames(45+60*15);
  assert.equal(g.scale,.88);
  frames(60);
  assert.equal(g.scale,.94);
});

test('moving valley light follows the camera only at high detail in clear mountain views',()=>{
  const noise=snowNoise(),light=noise.userData.sky.skySun.value;
  const eye=new T.PerspectiveCamera(54,1,.08,70000);
  eye.position.set(-100,2420,650);
  eye.lookAt(50,2100,300);
  eye.updateMatrixWorld();
  const draws=[];
  let target;
  const renderer={
    extensions:{has:()=>true},getContext:()=>({getInternalformatParameter:()=>[]}),
    getDrawingBufferSize:s=>s.set(1439,899),setRenderTarget:t=>{target=t;},
    render(scene){if(target?.textures.length===2)draws.push([target,scene.children[0].material.uniforms]);}
  };
  for(const [tier,mapped,storm,expected] of [
    [1,true,false,0],[2,false,false,0],[2,true,true,0],[2,true,false,1],[3,true,false,1]
  ]){
    noise.userData.lightFloor=mapped?noise:null;
    const pass=speedPass(renderer,light,tier,noise);
    pass.render(new T.Scene(),eye,0,0,false,storm);
    assert.equal(draws.length,expected);
    if(expected){
      const [buffer,u]=draws.pop();
      assert.deepEqual([buffer.width,buffer.height],[80,50]);
      assert.ok(u.eye.value.equals(eye.position));
      assert.ok(u.axes.value.equals(new T.Matrix3().setFromMatrix4(eye.matrixWorld)));
      assert.equal(u.elapsed,noise.userData.elapsed);
      assert.equal(u.lightFloor.value,noise.userData.lightFloor);
    }
    pass.dispose();
  }
  noise.dispose();
});

test('camera-following shadows stay aligned with the texel grid on both sun bearings',()=>{
  for(const lightOffset of [new T.Vector3(-64,34,-32),new T.Vector3(22,8.6,-88)]){
    const view=Object.assign(Object.create(View.prototype),{sun:new T.DirectionalLight(),lightOffset,
      graphics:new Graphics('ultra'),renderer:{capabilities:{maxTextureSize:2048}}});
    view.configureShadows();
    assert.equal(view.sun.shadow.mapSize.x,2048);
    view.aimSun(-1547.9,2457.4,618);
    const target=view.sun.target.position;
    for(const axis of [view.shadowUp,view.shadowRight]){
      const n=target.dot(axis)/view.texel;
      assert.ok(Math.abs(n-Math.round(n))<1e-8);
    }
    assert.ok(view.sun.position.clone().sub(target).distanceTo(lightOffset)<1e-9);
  }
});

test('fresh snow is reversible, and blowing snow only comes from high convex ridges',()=>{
  const scene=new T.Scene(),update=snowfall(scene,false,true);
  const [snow]=scene.children, eye=new T.Vector3(), {ride}=snow.material.uniforms;
  update(9,844,true,eye);
  assert.ok(snow.visible);
  // Flakes streak with the lens, the same on rewind at double speed, but not across a cut.
  update(9.02,844,true,eye.set(0,0,-.5));
  assert.ok(Math.abs(ride.value.z+25)<1e-6);
  update(8.98,844,true,eye.set(0,0,.5));
  assert.ok(Math.abs(ride.value.z+25)<1e-6);
  update(9,844,true,eye.set(0,0,-90));
  assert.equal(ride.value.length(),0);
  update(1,844,false,eye);
  assert.equal(snow.visible,false);
  assert.equal(snow.material.uniforms.time.value,1);
  const world={east:-8500,ground:(x,z)=>z<0?1500:2900-Math.abs(x+8790)*.62};
  spindrift(world,scene,snowNoise(),new T.Vector3(-64,34,-32));
  const points=scene.children[1].geometry.attributes.ridge;
  assert.ok(points.count>1);
  for(let i=0;i<points.count;i++){
    assert.equal(points.getX(i),-8790);
    assert.equal(points.getY(i),2900);
  }
});

test('terrace stereo follows the listener, centres close to the source and uses the closest party',()=>{
  const world={venues:[{kind:'party',x:-100,z:0},{kind:'party',x:30,z:0}]};
  const mix=yaw=>terraceMix(world,0,0,yaw);
  assert.ok(mix(0).partyPan>.8&&mix(Math.PI).partyPan<-.8);
  assert.equal(mix(-Math.PI/2).behind,1);
  assert.equal(mix(Math.PI/2).behind,0);
  assert.deepEqual(terraceMix(world,30,0,0),{party:1,partyPan:0,behind:0});
  assert.equal(terraceMix(world,400,0,0).party,0);
});

test('loose snow blows along the slope only at speed, and a rewind draws the same grains',()=>{
  const scene=new T.Scene(),drift=groundDrift(scene,false,false),phone=new T.Scene();
  groundDrift(phone,false,true);
  const [grains]=scene.children,{uniforms}=grains.material;
  assert.ok(phone.children[0].geometry.attributes.position.count<.5*grains.geometry.attributes.position.count);
  const course=(x,z)=>2000+.2*x-.4*z, eye=(z)=>new T.Vector3(3,2003,z);
  drift(1,900,0,eye(0),course);
  assert.equal(grains.visible,false);
  drift(1.1,900,14,eye(-1.4),course);
  assert.ok(grains.visible&&uniforms.strength.value>.5);
  assert.ok(Math.abs(uniforms.ride.value.z+14)<1e-6);
  assert.ok(uniforms.slope.value.distanceTo(new T.Vector3(.2,-.4,2000+.6+.56))<1e-6);
  drift(1,900,14,eye(0),course);
  assert.ok(Math.abs(uniforms.ride.value.z+14)<1e-6);
  drift(1.1,900,14,eye(500),course);
  assert.equal(uniforms.ride.value.length(),0);
});
