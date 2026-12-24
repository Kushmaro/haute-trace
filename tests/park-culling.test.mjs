import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeResort } from '../dist/resort.js';
import { parkCulling, funProps } from '../dist/funslopes.js';
import { parkSigns } from '../dist/park-signs.js';
import { parkPoint } from '../dist/parks.js';
import { Mesh, PlaneGeometry, Scene } from '../dist/vendor/three.module.js';

test('a lift near either end keeps the full ribbon, with hysteresis at long range',()=>{
  const ribbon=new Mesh(new PlaneGeometry(6000,30).rotateX(-Math.PI/2));
  ribbon.position.set(4100,2100,-620);
  const cull=parkCulling([ribbon]);
  function visible(x){
    cull({x,z:-620,altitude:3000,ride:{}});
    return ribbon.visible;
  }
  assert.equal(visible(1100),true);
  assert.equal(visible(7100),true);
  assert.equal(visible(9600),true);
  assert.equal(visible(9800),false);
  assert.equal(visible(9600),false);
  assert.equal(visible(9400),true);
});

function resort(id,t){
  // Only the geometry, visibility and game state matter in this CPU test.
  const ctx=new Proxy({},{get:()=>()=>{}});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const data=JSON.parse(readFileSync(new URL('../dist/data/'+id+'.json',import.meta.url)));
  return makeResort(id,data,new Int16Array(901*901).fill(2100));
}

for(const id of ['tignes','les-arcs'])test(id+' · signed entrances and boardercross gates return with their shadows',t=>{
  const world=resort(id,t), signs=parkSigns(world,new Scene());
  const cull=parkCulling(signs.children);
  const poles=signs.children.find(o=>o.isInstancedMesh);
  assert.ok(poles?.count>0);
  cull({x:1873,z:-4326});
  assert.ok(signs.children.every(o=>!o.visible));
  cull(world.parkLines[0]);
  assert.ok(signs.children.some(o=>o.visible&&o.isGroup));
  for(const piste of world.parks.filter(p=>p.park==='cross')){
    cull({...parkPoint(piste,piste.length/2),ride:{}});
    assert.ok(poles.visible&&poles.castShadow&&poles.receiveShadow);
  }
});

test('Myrtilles hides distant props and returning to Kästle keeps the slalom clock and bells',t=>{
  const world=resort('tignes',t), scene=new Scene(), update=funProps(world,scene);
  const props=scene.children[0].children;
  const race=world.parks.find(p=>p.fun?.slalom), {start,finish}=race.fun.slalom;
  update.cull({x:1865,z:-4319});
  assert.ok(props.length&&props.every(o=>!o.visible));
  function pass(along,time,side=0){
    const run={...parkPoint(race,along,side),free:true,speed:14,time};
    update.cull(run);
    return update(run,1/60);
  }
  assert.ok(pass(start+1,1).start);
  assert.ok(props.some(o=>o.visible&&o.castShadow&&o.receiveShadow));
  assert.equal(pass(finish+1,11).finish,10);
  assert.ok(pass(race.fun.bells[0],13,1-race.width).bell);
});
