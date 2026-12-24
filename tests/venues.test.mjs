import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeResort } from '../dist/resort.js';
import { partyLevel, partyView, wallDistance, REACH } from '../dist/venues.js';
import { danceCrew } from '../dist/apres.js';
import { createVenues } from '../dist/venue-view.js';
import { Group, Matrix4, Vector3 } from '../dist/vendor/three.module.js';

test('the first terrace stays ready off-screen without duplicating signs or retaining the whole village',t=>{
  const ctx=new Proxy({measureText:()=>({width:100})},{get:(o,k)=>o[k]||(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const venues=[0,80].map(x=>({kind:'food',name:'Café',x,z:0,terrace:{x,z:0,y:0,yaw:0,width:9}}));
  const scene=new Group(), update=createVenues({venues,ground:()=>0},scene);
  function count(x,n,visible){
    update({x,z:0});
    assert.equal(scene.children.length,n);
    assert.equal(scene.children[0].visible,visible);
  }
  count(1200,1,false);
  const first=scene.children[0];
  count(-90,2,true);
  assert.ok(first.children.find(o=>o.isSprite).visible);
  count(1300,1,false);
  count(-90,2,true);
  assert.equal(scene.children[0],first);
});

const load = id => {
  const read = suffix => readFileSync(new URL('../dist/data/'+id+suffix,import.meta.url));
  const grid = read('-elevation.bin');
  const rows = JSON.parse(read('-venues.json'));
  const base = {...JSON.parse(read('.json')),buildings:JSON.parse(read('-buildings.json')),
    lakes:JSON.parse(readFileSync(new URL('../dist/data/lakes.json',import.meta.url)))[id]};
  const heights = new Int16Array(grid.buffer,grid.byteOffset,grid.byteLength/2);
  return {rows, world:makeResort(id,{...base,venues:rows},heights), bare:makeResort(id,base,heights)};
};

for (const [id, landmarks] of [['tignes',['La Folie Douce','Le Panoramic','Bollin','Marmottes']], ['les-arcs',['Le Spot','Energie 3000']]]) {
  const {rows, world, bare} = load(id);

  test(id+' · venue rows are named restaurants or bars in local metres', () => {
    assert.ok(rows.length>50);
    for (const [x,z,kind,name] of rows) {
      assert.ok(Math.abs(x)<9000 && Math.abs(z)<9000);
      assert.ok(kind==='food'||kind==='party');
      assert.ok(name.length>0 && name.length<=40 && name===name.trim());
    }
  });

  test(id+' · venues sit in their building or a chalet beside the run, one per building', () => {
    assert.ok(world.venues.length>=rows.length*.75, world.venues.length+' of '+rows.length);
    for (const name of landmarks) assert.ok(world.venues.some(v=>v.name===name), name);
    assert.equal(new Set(world.venues.map(v=>v.house)).size, world.venues.length);
    const added = new Set(world.houses.filter(h=>h.venue));
    assert.equal(world.houses.length-bare.houses.length, added.size);
    for (const v of world.venues) {
      const [x,z] = v.mapped;
      if (!v.house.venue) assert.ok(wallDistance(v.house,x,z)<REACH, v.name);
      else assert.ok(wallDistance(v.house,x,z)<130, v.name);
    }
    // Chalets never land on a piste, a lift line or a lake.
    for (const h of added) for (const [u,w] of [[0,0],[h.w,0],[-h.w,0],[0,h.d],[0,-h.d]]) {
      const x=h.x+h.c*u+h.s*w, z=h.z-h.s*u+h.c*w;
      assert.ok(!world.water(x,z));
      const path = world.nearest(x,z,24);
      assert.ok(!path || path.distance>=path.piste.width+5);
    }
  });

  test(id+' · terraces face out onto open, gentle snow and stay off the runs', () => {
    const decks = world.venues.filter(v=>v.terrace);
    assert.ok(decks.length>=world.venues.length*.7);
    for (const {terrace:t,house:h,name,kind} of decks) {
      // The DJ decks themselves now block the skier when the venues load.
      assert.ok(!(kind==='party'?bare:world).cleared(t.x,t.z),name);
      assert.ok(wallDistance(h,t.x,t.z)>2, name);
      assert.ok(t.width>=4 && t.width<=10);
      // The front of the deck points away from its building.
      assert.ok((t.x-h.x)*Math.sin(t.yaw)+(t.z-h.z)*Math.cos(t.yaw)>0, name);
    }
    for (const a of decks) for (const b of decks)
      if (a!==b) assert.ok(Math.hypot(a.terrace.x-b.terrace.x,a.terrace.z-b.terrace.z)>4, a.name+' / '+b.name);
  });

  test(id+' · only the real DJ venues have music, a solid stage and a clear vantage point',()=>{
    const parties=world.venues.filter(v=>v.kind==='party');
    assert.deepEqual(parties.map(v=>v.name).sort(),[id==='tignes'?'Cocorico':"L'Arpette",'La Folie Douce']);
    assert.ok(world.venues.some(v=>v.kind==='bar'));
    for(const v of parties){
      const t=v.terrace, point=partyView(world,v);
      assert.ok(Math.hypot(t.x-v.mapped[0],t.z-v.mapped[1])<40);
      assert.equal(partyLevel(world,t.x,t.z),1);
      assert.ok(world.houseAt(t.x,t.z));
      for(const [a,b] of t.rings[0])assert.ok(!bare.cleared(a,b),v.name);
      assert.ok(!world.houseAt(point.x,point.z,1)&&!world.water(point.x,point.z));
      assert.ok(world.clearDistance(point.x,point.z,-Math.sin(point.yaw),Math.cos(point.yaw),5.55,1)===5.55);
      assert.ok((t.x-point.x)*Math.sin(point.yaw)-(t.z-point.z)*Math.cos(point.yaw)>6);
    }
  });
}

test('après-ski music rises near a live stage and fades out by 240 m', () => {
  const world = {venues:[{kind:'party',x:0,z:0},{kind:'food',x:50,z:0}]};
  assert.equal(partyLevel(world,0,0),1);
  assert.ok(partyLevel(world,60,0)>partyLevel(world,120,0));
  assert.equal(partyLevel(world,240,0),0);
  assert.equal(partyLevel({venues:[{kind:'food',x:0,z:0}]},0,0),0);
  assert.equal(partyLevel({venues:[{kind:'bar',x:0,z:0}]},0,0),0);
  assert.equal(partyLevel({},0,0),0);
});

test('the DJ and crowd dance in shared batches with planted boots',()=>{
  const stage=new Group(),dance=danceCrew(stage);
  const matrix=new Matrix4(),scale=new Vector3();
  dance(0);
  const first=stage.children.map(mesh=>mesh.instanceMatrix.array.slice());
  dance(.75);
  assert.ok(stage.children.length<=12);
  for(const [j,mesh] of stage.children.entries()){
    assert.ok(mesh.isInstancedMesh&&mesh.count===25);
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix);
      assert.ok(matrix.elements.every(Number.isFinite));
      scale.setFromMatrixScale(matrix);
      assert.ok(scale.y>0&&scale.y<1.2);
    }
    if(j===4||j===9)assert.deepEqual(mesh.instanceMatrix.array,first[j]);
    else assert.notDeepEqual(mesh.instanceMatrix.array,first[j]);
  }
});
