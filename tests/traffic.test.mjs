import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scene, Vector3 } from '../dist/vendor/three.module.js';
import { createTraffic, maxRiders, slopeTraffic } from '../dist/traffic.js';
import { makeResort, FreeRide } from '../dist/resort.js';
import { createRider } from '../dist/rider.js';

for(const id of ['tignes','les-arcs']){
  const read=file=>readFileSync(new URL('../dist/data/'+file,import.meta.url));
  const grid=read(id+'-elevation.bin');
  const world=makeResort(id,{
    ...JSON.parse(read(id+'.json')), buildings:JSON.parse(read(id+'-buildings.json')),
    lakes:JSON.parse(read('lakes.json'))[id], venues:JSON.parse(read(id+'-venues.json'))
  },new Int16Array(grid.buffer,grid.byteOffset,grid.byteLength/2));

  test(id+' · nearby riders start on the selected piste, carve downhill and respect the setting',()=>{
    const update=slopeTraffic(world), run=new FreeRide(world,false);
    const riders=update(run,0,12);
    assert.equal(riders.length,12);
    assert.equal(riders[0].path.piste,world.start);
    assert.deepEqual(new Set(riders.map(r=>r.board)),new Set([true,false]));
    assert.ok(riders.every(r=>Math.hypot(run.x-r.x,run.z-r.z)>=10));
    const first=riders[0], height=world.ground(first.x,first.z), yaw=first.yaw;
    for(let i=0;i<80;i++)update(run,.05,12);
    assert.ok(first.s>30);
    assert.ok(world.ground(first.x,first.z)<height);
    assert.notEqual(first.yaw,yaw);
    assert.equal(update(run,0,3).length,3);
    assert.equal(update(run,0,0).length,0);
    assert.equal(update(run,0,maxRiders).length,maxRiders);
    assert.equal(run.time,0);
    assert.equal(run.falls,0);
  });

  test(id+' · moving to a village repopulates nearby runs without entering walls or water',()=>{
    const update=slopeTraffic(world), run=new FreeRide(world,true);
    const original=new Set(update(run,0,12));
    const village=world.pistes.find(p=>p.name?.startsWith(id==='tignes'?'Chemin vers le Lavachet':'Rue de la Piste des Étoiles'));
    run.place(...village.points[0],0);
    for(let i=0;i<200;i++){
      const riders=update(run,.05,16);
      assert.ok(riders.length>0&&riders.length<=16);
      for(const r of riders){
        assert.ok(!original.has(r));
        assert.ok(!world.houseAt(r.x,r.z,.6));
        assert.ok(!world.water(r.x,r.z));
        assert.ok(Math.hypot(r.x-run.x,r.z-run.z)<278);
        assert.ok(Number.isFinite(r.yaw));
      }
    }
  });

  test(id+' · more riders reuse the same draw batches and switching off hides every instance',()=>{
    const scene=new Scene(), draw=createTraffic(world,scene), run=new FreeRide(world,false);
    draw(run,0,4);
    const batches=scene.children.length;
    const total=()=>scene.children.filter(m=>m.instanceColor).reduce((n,m)=>n+m.count,0);
    assert.equal(total(),4*3); // jacket and two sleeves
    draw(run,.05,32);
    assert.equal(scene.children.length,batches);
    assert.equal(total(),32*3);
    for(const mesh of scene.children)assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    draw(run,.05,0);
    assert.ok(scene.children.every(mesh=>!mesh.count));
  });
}

test('skier and boarder balance against cross-slope tilt without lifting the equipment',()=>{
  for(const board of [false,true]){
    const {group,pose,equipment}=createRider(board);
    for(const bank of [-.3,.3]){
      group.rotation.z=bank;
      pose({bank});
      group.updateMatrixWorld(true);
      const up=new Vector3(0,1,0).transformDirection(group.getObjectByName('Jacket').matrixWorld);
      assert.ok(Math.abs(up.x)<.12);
      assert.ok(equipment.every(o=>o.position.y===0));
    }
  }
});
