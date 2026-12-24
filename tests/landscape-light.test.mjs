import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, PMREMGenerator, Scene } from '../dist/vendor/three.module.js';
import { snowShade } from '../dist/landscape.js';
import { facadeGeometry, facadeSite } from '../dist/facade.js';
import { kit } from '../dist/kit.js';
import { View } from '../dist/view.js';

const house={x:0,z:0,height:12,rings:[[[-9,-6],[9,-6],[9,6],[-9,6]]]};
const pixel=(shade,x,z)=>{
  const {data,width}=shade.map.image;
  return data[(z-shade.origin.y)*width+x-shade.origin.x];
};

test('one reflection capture per lighting change uses the active bearing and releases the previous target',t=>{
  const ready=kit.ready;
  t.after(()=>{kit.ready=ready;});
  kit.ready=true;
  const view=Object.assign(Object.create(View.prototype),{renderer:{compile(){}},scene:new Scene()});
  let captures=0,released=0;
  t.mock.method(PMREMGenerator.prototype,'fromScene',room=>{
    captures++;
    const {skySun,sundown}=room.children[0].material.uniforms;
    assert.ok(skySun.value.distanceTo(view.lightOffset.clone().normalize())<1e-8);
    return {texture:{evening:sundown.value},dispose(){released++;}};
  });
  for(const [evening,storm] of [[false,false],[true,false],[true,true],[true,false]]){
    view.lightOffset=evening?new Vector3(22,8.6,-88):new Vector3(-64,34,-32);
    // Arcade omits the daylight course flags. Free Ride has explicit values.
    view.environment(evening||undefined,storm||undefined);
    const first=view.scene.environment;
    assert.equal(first.evening,+evening);
    view.scene=new Scene();
    view.environment(evening,storm);
    assert.equal(view.scene.environment,first);
    assert.equal(view.scene.environmentIntensity,storm?.48:.64);
  }
  assert.equal(captures,4);
  assert.equal(released,3);
});

test('the rider sees the same smooth bounce attenuation when a wall moves across the local map',()=>{
  const shade=snowShade(new Vector3(-1,1,0));
  let previous;
  for(const x of [0,24,-24]){
    shade.clear(x,0);
    shade.building(house,1);
    const a=shade.shelter(18.5,.5),b=shade.shelter(19.5,.5);
    assert.ok(a>b&&b>0);
    assert.equal(a,pixel(shade,18,0)/255);
    assert.ok(Math.abs(shade.shelter(19,.5)-(a+b)*.5)<1e-8);
    if(previous!==undefined)assert.equal(previous,a);
    previous=a;
  }
  shade.map.dispose();
});

test('spreading a long sloping facade over frames retains every bay and its lighting',()=>{
  const world={id:'les-arcs',ground:x=>1850+.18*x};
  const shade=x=>x>5?.6:.3;
  const annex={...house,rings:[[[-40,-3],[40,-3],[40,3],[-40,3]]]};
  const continuous=facadeGeometry(world,[annex,house],false,shade);
  const site=facadeSite(world,false,shade);
  for(const block of [annex,house])assert.equal([...site.build(block)].length,3);
  const streamed=site.done();
  for(const [key,attr] of Object.entries(continuous.attributes)){
    assert.deepEqual(streamed.attributes[key].array,attr.array);
  }
  assert.deepEqual(streamed.index.array,continuous.index.array);
  streamed.dispose();
  continuous.dispose();
});

test('building shadows extend away from the sun and stay on the same snow as the map scrolls',()=>{
  const shade=snowShade(new Vector3(-1,1,0));
  let cast;
  for(const x of [0,24,268,0]){
    shade.clear(x,0);
    shade.building(house,1);
    const value=pixel(shade,16,0);
    assert.ok(value>100);
    if(cast!==undefined)assert.equal(value,cast);
    cast=value;
    assert.ok(pixel(shade,21,0)<value);
    assert.equal(pixel(shade,28,0),0);
    if(x===0)assert.equal(pixel(shade,-16,0),0);
  }
  shade.map.dispose();
});

test('walls still occlude skylight when the mountain blocks the sun, leaving courtyards open',()=>{
  const shade=snowShade(new Vector3(1,.2,-4));
  const court={height:24,rings:[
    [[-21,-18],[21,-18],[21,18],[-21,18]],
    [[-10,-9],[-10,9],[10,9],[10,-9]]
  ]};
  shade.clear(0,0);
  shade.building(court,0);
  assert.ok(pixel(shade,10,0)>pixel(shade,7,0));
  assert.ok(pixel(shade,7,0)>0);
  assert.equal(pixel(shade,0,0),0);
  assert.equal(pixel(shade,-6,32),0);
  shade.map.dispose();
});

for(const far of [false,true])test('ridge cover follows individual building vertices at '+(far?'distance':'close range'),()=>{
  const world={id:'tignes',ground:()=>1800};
  const shade=(x,z,y)=>Math.max(0,Math.min(1,(1811-y+.15*x+.09*z)/8));
  const geometry=facadeGeometry(world,[house],far,shade);
  const {ridge,position}=geometry.attributes;
  assert.equal(ridge.count,position.count);
  let dark=false,lit=false;
  for(let i=0;i<position.count;i++){
    const expected=shade(position.getX(i),position.getZ(i),position.getY(i));
    assert.ok(Math.abs(ridge.getX(i)-expected)<.003);
    if(position.getY(i)<1800&&ridge.getX(i)===1)dark=true;
    if(position.getY(i)>1812&&ridge.getX(i)===0)lit=true;
  }
  assert.ok(dark&&lit);
  geometry.dispose();
});
