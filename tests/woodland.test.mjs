import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { treeSurvey } from '../dist/resort.js';
import { glade, treeStand, woodland } from '../dist/woodland.js';
import { mountainMaps, snowNoise } from '../dist/alpine.js';
import { FogExp2, Scene, Texture } from '../dist/vendor/three.module.js';
import { release } from '../dist/kit.js';

test('canopy centres, bilinear filtering and clamping match normalized texture coordinates',()=>{
  const mask=new Uint8Array(900);
  mask[0]=0b11100100;
  const sample=treeSurvey(mask,4);
  for(let i=0;i<4;i++)assert.equal(sample(-8990+20*i,-8990),i/3);
  assert.equal(sample(-8960,-8990),.5);
  assert.equal(sample(-8960,-8980),.25);
  assert.ok(sample(9000,-9300)>.999);
  assert.equal(sample(-9300,10000),0);
  assert.equal(treeSurvey(null,4),undefined);
  assert.equal(treeSurvey(mask.subarray(1),4),undefined);
});

for(const [id,width,forest,alpine] of [
  ['les-arcs',900,[3448,-3025],[2952,1468]],
  ['tignes',1200,[1876,-4330],[-26,3240]]
]){
  test(id+' · the lower woods and the treeless summit remain geographically aligned',()=>{
    const data=readFileSync(new URL('../dist/data/'+id+'-woodland.bin',import.meta.url));
    const sample=treeSurvey(data,width);
    assert.equal(sample.pixels.length,width*900);
    assert.ok(sample(...forest)>.7);
    assert.equal(sample(...alpine),0);
  });
}

function grove(){
  return {
    columns:901,east:9000,ground:x=>1780+x*.015,
    treeCover:treeSurvey(new Uint8Array(900*900/4).fill(255),900),
    cleared:(x,z)=>Math.abs(x-280)<16||z<75||x>600||z>600||x<0
  };
}

test('distant forest follows clearings, terrain and slope lighting on desktop and phone',()=>{
  const world=grove(),shade=x=>x>280?1:0;
  const stand=phone=>treeStand(world,0,0,shade,phone);
  const desktop=stand(false),mobile=stand(true);
  assert.ok(desktop.instanceCount>mobile.instanceCount&&mobile.instanceCount>500);
  assert.deepEqual(desktop.attributes.stem.array,stand(false).attributes.stem.array);
  for(const geo of [desktop,mobile]){
    const {stem,exposure}=geo.attributes;
    for(let i=0;i<geo.instanceCount;i++){
      const x=stem.getX(i),z=stem.getZ(i);
      assert.equal(world.cleared(x,z),false);
      assert.equal(glade(x,z),false);
      assert.equal(exposure.getX(i),1-shade(x));
      assert.ok(Math.abs(stem.getY(i)+1.6-world.ground(x,z))<.001);
    }
    geo.dispose();
  }
});

test('resident forests are culled on travel and the shared light fields dispose once',()=>{
  const scene=new Scene(),noise=snowNoise(),world=grove();
  scene.fog=new FogExp2(0x99bce0,.00009);
  world.hillLight={width:1800,height:1800};
  mountainMaps(world,noise);
  const {woods,hillLight}=noise.userData.terrain;
  assert.equal(woods.image.data,world.treeCover.pixels);
  assert.equal(hillLight.image,world.hillLight);
  assert.equal(hillLight.flipY,false);
  let closed=0;
  for(const resource of [woods,hillLight])resource.addEventListener('dispose',()=>closed++);
  const atlas=new Texture();
  const update=woodland(world,scene,noise,()=>0,{conifer_far:atlas,conifer_far_alpha:atlas},true);
  update(245,245);
  assert.equal(scene.children.length,1);
  const geometry=scene.children[0].geometry;
  geometry.addEventListener('dispose',()=>closed++);
  scene.children[0].material.addEventListener('dispose',()=>closed++);
  update(230,320);
  assert.equal(scene.children[0].geometry,geometry);
  update(8000,-7200);
  assert.equal(scene.children.length,0);
  assert.equal(closed,2);
  release(scene);
  noise.dispose();
  assert.equal(closed,4);
  atlas.dispose();
});
