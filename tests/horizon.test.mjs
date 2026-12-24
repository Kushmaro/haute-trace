import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FogExp2, Scene, Vector3, MeshLambertMaterial } from '../dist/vendor/three.module.js';
import { addRange, join, loadAlps, rangeGround, survey } from '../dist/horizon.js';
import { terrainTile } from '../dist/terrain.js';

const grid=await readFile(new URL('../dist/data/alps.bin',import.meta.url));
test.before(async t=>{
  const get=t.mock.method(globalThis,'fetch',async()=>new Response(grid));
  await loadAlps();
  get.mock.restore();
});

test('the optional elevation pack falls back on a truncated download and retries once for both maps',async t=>{
  const {loadAlps,hasAlps}=await import('../dist/horizon.js?fallback');
  const warn=t.mock.method(console,'warn',()=>{});
  const get=t.mock.method(globalThis,'fetch',async()=>new Response(grid));
  get.mock.mockImplementationOnce(async()=>new Response(grid.slice(0,20)));
  await loadAlps();
  assert.equal(hasAlps(),false);
  assert.equal(warn.mock.callCount(),1);
  await Promise.all([loadAlps(),loadAlps()]);
  assert.equal(get.mock.callCount(),2);
  assert.equal(hasAlps(),true);
});

test('one light field crosses the 8 km seam and is released on a change of map',async t=>{
  const horizon=await import('../dist/horizon.js?relief');
  const picture={width:2048,height:2048};
  const original=globalThis.createImageBitmap;
  t.after(()=>{if(original)globalThis.createImageBitmap=original;else delete globalThis.createImageBitmap;});
  globalThis.createImageBitmap=async()=>picture;
  t.mock.method(globalThis,'fetch',async f=>new Response(f.endsWith('.bin')?grid:new Uint8Array(1)));
  await horizon.loadAlps();
  const scene=new Scene();
  scene.fog=new FogExp2(0x99bce0,.00009);
  const group=horizon.addRange({id:'tignes'},scene,new Vector3(-64,34,-32),null,false);
  const far=group.children[0].material;
  const near=horizon.matchRange(new MeshLambertMaterial(),group);
  const shader={uniforms:{},vertexShader:'',fragmentShader:''};
  near.onBeforeCompile(shader);
  const map=shader.uniforms.crests.value;
  assert.equal(near.defines.ALPENGLOW,1);
  assert.equal(far.uniforms.crests.value,map);
  assert.equal(map.image,picture);
  assert.equal(map.flipY,false);
  let closed=0;
  map.addEventListener('dispose',()=>closed++);
  for(const geo of new Set(group.children.map(m=>m.geometry)))geo.dispose();
  near.dispose();far.dispose();
  assert.equal(closed,1);
});

for(const [id,lon,lat] of [['tignes',6.9,45.46],['les-arcs',6.81,45.565]]){
  test(id+' · Mont Blanc and Gran Paradiso align with geographic coordinates',()=>{
    const ground=rangeGround({id});
    const height=(x,y)=>ground((x-lon)*111320*Math.cos(lat*Math.PI/180),(lat-y)*111320);
    assert.ok(height(6.865,45.832)>4700);
    assert.ok(height(7.267,45.518)>3900);
    assert.ok(height(6.865,45.832)>height(6.865,45.80)+500);
  });
}

test('the IGN playing surface stays intact up to its boundaries while the horizon continues',()=>{
  const world={id:'tignes',east:15000,ground:()=>1000};
  const extended=survey(world);
  assert.equal(extended.ground(15000,-9000),1000);
  assert.equal(extended.ground(-9000,9000),1000);
  assert.notEqual(extended.ground(15400,0),extended.ground(16000,0));
  assert.equal(world.ground(15400,0),1000);
});

test('each 20 m sample on the inner edge and each 100 m sample on the outer edge meets its neighbour',()=>{
  const world=survey({id:'tignes',east:15000,ground:()=>2600,water:()=>false});
  const outer=rangeGround(world);
  for(let side=0;side<4;side++){
    const geo=terrainTile(world,()=>0,200,3400,20,side);
    const p=geo.attributes.position,n=p.count/65;
    const seam=new Set();
    for(let i=0;i<n;i++){
      const k=p.count-n+i,x=p.getX(k),z=p.getZ(k);
      assert.equal(Math.max(Math.abs(x-200),Math.abs(z-3400)),join);
      assert.ok(Math.abs(p.getY(k)-outer(x,z))<.001);
      seam.add(side%2?z:x);
      if(i)assert.equal(Math.hypot(p.getX(i)-p.getX(i-1),p.getZ(i)-p.getZ(i-1)),20);
    }
    assert.equal(seam.size,2*join/100+1);
    geo.dispose();
  }
});

for(const phone of [false,true]){
  test((phone?'mobile':'desktop')+' · all rings meet and share one height texture',()=>{
    const scene=new Scene();
    scene.fog=new FogExp2(0x99bce0,.00009);
    const group=addRange({id:'tignes'},scene,new Vector3(-64,34,-32),null,phone);
    assert.equal(new Set(group.children.map(m=>m.material)).size,1);
    let radius=join;
    for(let i=0;i<group.children.length;i+=8){
      const halves=[group.children[i].geometry,group.children[i+4].geometry];
      for(const geo of halves){
        geo.computeBoundingBox();
        const {min,max}=geo.boundingBox;
        assert.equal(min.z,radius);
        const p=geo.attributes.position;
        for(let j=0;j<p.count;j++){
          if(p.getZ(j)===max.z)assert.equal(Math.abs(p.getX(j))%(200*2**(i/8)),0);
        }
        geo.dispose();
      }
      const [left,right]=halves.map(h=>h.boundingBox);
      assert.equal(left.min.x,-radius);
      assert.equal(left.max.x,right.min.x);
      assert.equal(right.max.x,right.max.z);
      radius=right.max.z;
    }
    assert.ok(radius>=40000);
    group.children[0].material.dispose();
  });
}
