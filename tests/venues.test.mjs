import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeResort } from '../dist/resort.js';
import { partyLevel, wallDistance, REACH } from '../dist/venues.js';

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
    for (const {terrace:t,house:h,name} of decks) {
      assert.ok(!world.cleared(t.x,t.z), name);
      assert.ok(wallDistance(h,t.x,t.z)>2, name);
      assert.ok(t.width>=4 && t.width<=10);
      // The front of the deck points away from its building.
      assert.ok((t.x-h.x)*Math.sin(t.yaw)+(t.z-h.z)*Math.cos(t.yaw)>0, name);
    }
    for (const a of decks) for (const b of decks)
      if (a!==b) assert.ok(Math.hypot(a.terrace.x-b.terrace.x,a.terrace.z-b.terrace.z)>4, a.name+' / '+b.name);
  });
}

test('après-ski music rises near a bar and fades out by 240 m', () => {
  const world = {venues:[{kind:'party',x:0,z:0},{kind:'food',x:50,z:0}]};
  assert.equal(partyLevel(world,0,0),1);
  assert.ok(partyLevel(world,60,0)>partyLevel(world,120,0));
  assert.equal(partyLevel(world,240,0),0);
  assert.equal(partyLevel({venues:[{kind:'food',x:0,z:0}]},0,0),0);
  assert.equal(partyLevel({},0,0),0);
});
