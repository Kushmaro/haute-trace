import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import { Graphics } from '../dist/graphics.js';
import { View } from '../dist/view.js';
import { snowfall, spindrift } from '../dist/weather.js';
import { snowNoise } from '../dist/alpine.js';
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
  const [snow]=scene.children;
  update(9,844,true);
  assert.ok(snow.visible);
  update(1,844,false);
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
