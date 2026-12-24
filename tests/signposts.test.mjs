import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FreeRide, makeResort, withDetails } from '../dist/resort.js';
import { signposts } from '../dist/signposts.js';
import { viewpoints } from '../dist/places.js';

const read=name=>readFileSync(new URL('../dist/data/'+name,import.meta.url));
const json=name=>JSON.parse(read(name+'.json'));
for(const id of ['tignes','les-arcs']){
  const grid=read(id+'-elevation.bin'),data=json(id);
  const world=makeResort(id,{...data,buildings:json(id+'-buildings'),lakes:json('lakes')[id],
    venues:json(id+'-venues'),lifts:withDetails(data.lifts,json(id+'-lift-details'))},
    new Int16Array(grid.buffer,grid.byteOffset,grid.byteLength/2));
  const signs=signposts(world);

  test(id+' · arrows follow distinct downhill exits at shared junctions',()=>{
    const forks=signs.filter(s=>s.kind==='fork');
    assert.ok(forks.length>50);
    for(const {point,piste,rows} of forks){
      assert.ok(piste.points.includes(point));
      assert.ok(rows.length>=2);
      assert.equal(new Set(rows.map(r=>r.piste.name)).size,rows.length);
      let last=-Infinity;
      for(const row of rows){
        assert.ok(row.piste.points.slice(0,-1).some(([x,z])=>x===point[0]&&z===point[1]));
        assert.ok(row.arrow>last&&Math.abs(row.arrow)<=Math.PI/2);
        last=row.arrow;
      }
    }
    const target=id==='tignes'?['Double M','Cairn']:['Arandelières','Aiguille Rouge'];
    const fork=forks.find(f=>target.every((name,i)=>f.rows[i]?.piste.name===name));
    assert.ok(fork);
    if(id==='tignes')assert.equal(fork.rows[0].destination,'Val Claret');
  });

  test(id+' · approach boards, netting and lift entrances leave the ski lines clear',()=>{
    assert.ok(signs.filter(s=>s.net).length>50);
    assert.ok(signs.filter(s=>s.kind==='gate').length>20);
    for(const {kind,x,z,yaw,lift,net} of signs){
      assert.ok(Number.isFinite(yaw)&&!world.houseAt(x,z)&&!world.water(x,z)&&!world.parkAt(x,z));
      if(kind==='gate'){
        const [a,b]=lift.points[0];
        assert.ok(world.lifts.includes(lift)&&lift.name);
        assert.ok(Math.hypot(a-x,b-z)<12);
      }else assert.ok(!world.nearest(x,z,4));
      for(const [u,v] of net||[]){
        const path=world.nearest(u,v,24);
        assert.ok(!path||path.distance>=path.piste.width);
        assert.ok(!world.water(u,v)&&!world.houseAt(u,v,1));
      }
    }
  });

  test(id+' · simulated piste markers count down as you descend',()=>{
    const discs=signs.filter(s=>s.kind==='disc');
    assert.ok(discs.length>450);
    for(const [piste,list] of Map.groupBy(discs,s=>s.piste)){
      assert.ok(piste.name&&!piste.park);
      list.sort((a,b)=>a.along-b.along);
      for(const [i,s] of list.entries()){
        assert.ok(s.number>=1&&Number.isInteger(s.number));
        if(i)assert.ok(s.number<list[i-1].number);
      }
    }
  });

  test(id+' · Places starts face each landmark and dance floor from clear snow',()=>{
    const places=viewpoints(world);
    assert.deepEqual(places.map(p=>p.kind),[...Array(id==='tignes'?3:2).fill('Landmark'),'Après-ski','Après-ski']);
    if(id==='tignes')assert.match(places[2].name,/Saint-Bernard · Val d’Isère/);
    for(const place of places){
      const run=new FreeRide(world,false,undefined,place),{x,z,yaw}=run;
      const [a,b]=place.points[0];
      assert.ok(!world.houseAt(x,z,1)&&!world.water(x,z),place.name);
      assert.equal(world.clearDistance(x,z,-Math.sin(yaw),Math.cos(yaw),5.55,1),5.55,place.name);
      assert.equal(run.speed,0);
      assert.equal(yaw,Math.atan2(a-x,z-b));
      assert.ok(Math.hypot(a-x,b-z)>5);
      run.step(1/60,{});
      assert.equal(run.crash,0);
      assert.equal(run.speed,0);
    }
  });
}
