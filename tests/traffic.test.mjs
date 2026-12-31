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

  test(id+' · riders lean into their turns by the same amount at any frame rate',()=>{
    const lean=fps=>{
      const update=slopeTraffic(world), run=new FreeRide(world,false), all=[];
      for(let i=0;i<12*fps;i++)for(const r of update(run,i?1/fps:0,16))if(i>2*fps&&!r.stopped){
        assert.ok(Math.abs(r.turn)<=.85&&r.brake>=0&&r.brake<=.8);
        all.push(Math.abs(r.turn));
      }
      return all.sort((a,b)=>a-b)[all.length>>1];
    };
    const slow=lean(30), fast=lean(120);
    assert.ok(slow>.1&&Math.abs(slow-fast)<.05,[slow,fast].join());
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
    run.setRiders(4);
    draw(run);
    const batches=scene.children.length;
    const total=()=>scene.children.filter(m=>m.instanceColor).reduce((n,m)=>n+m.count,0);
    assert.equal(total(),4*3); // jacket and two sleeves
    const near=run.riders[0];
    run.place(near.x+1,near.z,near.yaw);
    draw(run);
    assert.equal(total(),4*3,'a rider one metre away still renders');
    run.setRiders(32);
    draw(run);
    assert.equal(scene.children.length,batches);
    assert.equal(total(),32*3);
    for(const mesh of scene.children)assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    run.setRiders(0);
    draw(run);
    assert.ok(scene.children.every(mesh=>!mesh.count));
  });
}

function encounter(board=false){
  const world=makeResort('tignes',{
    pistes:[{name:'Double M',level:'easy',points:[[0,100],[0,-500]]}],areas:[],lifts:[]
  },new Int16Array(901*901));
  world.ground=(x,z)=>2000+z*.1;
  const run=new FreeRide(world,board);
  run.setRiders(1);
  const rider=run.riders[0];
  Object.assign(rider,{x:0,z:0,s:100,yaw:0,amplitude:0,lane:0,speed:5,pace:5});
  run.place(0,2,0);
  run.immune=0;
  return {run,rider,world};
}

for(const board of [false,true])test((board?'Board':'Skis')+' · a high-speed impact knocks both riders down, then recovers once',()=>{
  const {run,rider}=encounter(board);
  run.speed=36;
  for(let i=0;i<8;i++)run.step(1/90,{});
  assert.equal(run.falls,1);
  assert.ok(run.crash>0 && rider.crash>0);
  assert.ok(run.z>rider.z+.75);
  const impact=rider.z;
  for(let i=0;i<30;i++)run.step(1/90,{});
  assert.ok(rider.z<impact-.5,'momentum carries the fallen rider away from the impact');
  for(let i=0;i<160;i++)run.step(1/90,{});
  assert.equal(run.falls,1);
  assert.equal(run.crash,0);
  assert.equal(rider.crash,0);
  assert.equal(run.riders[0],rider);
  assert.ok(rider.z<0);
});

test('a slower bump loses speed and separates bodies without a wipeout',()=>{
  const {run,rider}=encounter();
  run.speed=8;
  for(let i=0;i<55;i++)run.step(1/90,{});
  assert.ok(run.speed<7.5);
  assert.equal(run.falls,0);
  assert.ok(Math.hypot(run.x-rider.x,run.z-rider.z)>.75);
});

test('a hard impact never slides a rider through a wall',()=>{
  const {run,rider,world}=encounter();
  world.obstacle=(x,z)=>z<-.8;
  run.speed=36;
  for(let i=0;i<50;i++)run.step(1/90,{});
  assert.equal(run.falls,1);
  assert.ok(rider.crash && rider.z>=-.8);
  assert.equal(run.riders[0],rider);
});

test('close passes, lifts and jumps clear of another rider do not collide',()=>{
  for(const mode of ['pass','lift','jump']){
    const {run,rider}=encounter();
    run.speed=35;
    if(mode==='pass')run.x=1.2;
    if(mode==='jump')run.launch(0,3);
    if(mode==='lift')run.ride={lift:{at:()=>({x:0,y:2006,z:0,yaw:0})},seconds:8,t:0};
    for(let i=0;i<10;i++)run.step(1/90,{});
    assert.equal(run.falls,0,mode);
    assert.ok(!rider.crash);
    assert.equal(run.riders[0],rider);
  }
});

test('a nearby rider stops at a route end or obstruction and remains visible',()=>{
  for(const end of [true,false]){
    const {run,rider,world}=encounter();
    if(end)rider.s=rider.path.length;
    else world.obstacle=(x,z)=>z<0;
    for(let i=0;i<180;i++)run.step(1/90,{});
    assert.equal(run.riders[0],rider);
    assert.equal(rider.speed,0);
    assert.equal(rider.z,0);
  }
});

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
