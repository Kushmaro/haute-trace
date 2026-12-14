import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeResort, FreeRide, liftName } from '../dist/resort.js';

const dt = 1/60;
function advance(run, seconds, keys = {}) {
  for (let i=0; i<seconds*60; i++) run.step(dt,keys);
}

for (const [id, first, altitude] of [['tignes','Double M',2822], ['les-arcs','Aiguille Rouge',3208]]) {
  const read = suffix => readFileSync(new URL('../dist/data/'+id+suffix,import.meta.url));
  const grid = read('-elevation.bin');
  const heights = new Int16Array(grid.buffer, grid.byteOffset, grid.byteLength/2);
  const buildings=JSON.parse(read('-buildings.json'));
  const lakes=JSON.parse(readFileSync(new URL('../dist/data/lakes.json',import.meta.url)))[id];
  const world = makeResort(id, {...JSON.parse(read('.json')),buildings,lakes}, heights);

  test(id+' · rendered buildings leave the piste network clear',()=>{
    assert.ok(world.houses.length>400);
    for(const house of world.houses)assert.ok(world.houseAt(house.x,house.z));
    for(const {points,name} of world.pistes)for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1],[u,v]=points[i];
      const steps=Math.ceil(Math.hypot(u-x,v-z)/4);
      for(let j=0;j<=steps;j++){
        const t=steps?j/steps:0;
        assert.ok(!world.houseAt(x+t*(u-x),z+t*(v-z)),name);
      }
    }
    if(id!=='les-arcs')return;
    // Arc 1950's streets are mapped as pistes. Its residences and Le Hameau des Oursons still stand.
    const village=world.houses.filter(h=>h.x>1250 && h.x<1430 && h.z>-1030 && h.z<-700);
    assert.ok(village.reduce((area,h)=>area+4*h.w*h.d,0)>18000);
    assert.ok(world.houseAt(1226,-908));
  });

  test(id+' · lake outlines agree with local terrain heights',()=>{
    const coverage=new Map();
    for(let i=0;i<heights.length;i++){
      if(!world.water((i%901-450)*20,(Math.floor(i/901)-450)*20))continue;
      coverage.set(heights[i],(coverage.get(heights[i])||0)+1);
    }
    for(const lake of lakes.slice(0,2))assert.ok(coverage.get(lake.height)>20,lake.name);
  });

  test(id+' · real piste starts align with the east/south elevation grid', () => {
    const run = new FreeRide(world,false);
    assert.equal(run.start.name, first);
    assert.ok(Math.abs(run.altitude-altitude)<2);
    const k=450*901+450;
    assert.equal(world.ground(0,0), heights[k]);
    assert.equal(world.ground(10,10), (heights[k]+heights[k+1]+heights[k+901]+heights[k+902])/4);
    for(const piste of world.pistes) {
      const start = new FreeRide(world,true,undefined,piste);
      assert.deepEqual([start.x,start.z], piste.points[0]);
      assert.equal(start.piste, piste);
      assert.ok(Number.isFinite(start.yaw));
      assert.ok(start.altitude>400 && start.altitude<4000);
      assert.ok(world.cleared(start.x,start.z));
    }
  });

  test(id+' · every lift boards, follows its route, and unloads at the top or when skipped', () => {
    for(const lift of world.lifts) for(const skip of [false,true]) {
      const events=[];
      const run = new FreeRide(world,skip,(...args)=>events.push(args),lift);
      assert.ok(!world.houseAt(run.x,run.z));
      run.boardLift();
      assert.equal(run.ride.lift,lift);
      assert.equal(run.ride.t,0);
      const mid = lift.at(.5);
      run.step(run.ride.seconds/2,{steer:1,brake:true});
      assert.deepEqual([run.x,run.altitude,run.z], [mid.x,mid.y,mid.z]);
      if(skip) run.boardLift();
      else run.step(run.ride.seconds/2,{});
      const [x,z] = lift.points.at(-1);
      assert.equal(run.ride,null);
      assert.ok(!world.houseAt(run.x,run.z));
      const offset=Math.hypot(run.x-x,run.z-z);
      assert.ok(offset>=11 && offset<=70, liftName(world,lift));
      assert.equal(run.altitude,world.ground(run.x,run.z));
      assert.equal(run.speed,0);
      assert.deepEqual(events,[['land','Summit',liftName(world,lift)]]);
    }
  });

  test(id+' · steer a mapped descent to its lift and ride back without relocating', () => {
    const name=id==='tignes'?'Bollin':'Combettes';
    const piste=world.pistes.find(p=>p.name===name);
    const run=new FreeRide(world,id==='les-arcs',undefined,piste);
    const start=run.altitude;
    for (const [x,z] of piste.points.slice(1)) {
      for (let frame=0;frame<60*90 && Math.hypot(x-run.x,z-run.z)>8;frame++) {
        const angle=Math.atan2(x-run.x,run.z-z)-run.yaw;
        const error=Math.atan2(Math.sin(angle),Math.cos(angle));
        const steer=Math.abs(error)>.07?Math.sign(error):0;
        run.step(dt,{steer,tuck:run.speed<7,brake:run.speed>10||Math.abs(error)>1});
      }
      assert.ok(Math.hypot(x-run.x,z-run.z)<=8);
    }
    assert.ok(start-run.altitude>85);
    assert.equal(run.station?.name,name);
    const bottom=run.altitude;
    run.boardLift();
    advance(run,run.ride.seconds+1);
    assert.equal(run.ride,null);
    assert.ok(run.altitude>bottom+75);
    advance(run,2,{tuck:true});
    assert.ok(run.speed>0);
  });
}

// Flat snow isolates rider input from the local steepness of real mountain terrain.
const flat = makeResort('tignes', {
  pistes: [
    {name:'Double M',points:[[0,0],[0,-500]]},
    {name:'East',points:[[120,0],[120,-500]]}
  ],
  lifts:[{name:'Chair',type:'chair_lift',points:[[0,0],[0,-500]]}], areas:[]
}, new Int16Array(901*901).fill(2100));

for(const board of [false,true]) {
  const sport = board ? 'Snowboard' : 'Skis';

  test(sport+' · turn freely, push across open snow, brake and recover to the closest piste', () => {
    const run = new FreeRide(flat,board);
    advance(run,5,{steer:1});
    assert.ok(run.yaw>2*Math.PI);
    assert.equal(run.speed,0);
    run.place(0,-150,Math.PI/2);
    advance(run,11,{tuck:true});
    assert.ok(run.x>60 && run.x<100);
    assert.ok(!run.piste);
    run.boardLift();
    assert.equal(run.ride,null);
    advance(run,1,{brake:true,tuck:true});
    assert.equal(run.speed,0);
    run.recover();
    assert.equal(run.piste.name,'East');
    assert.equal(run.x,120);
    assert.ok(Math.abs(run.z+150)<.001);
  });

  test(sport+' · braking builds up, holds the rider and fades out on release', () => {
    const run = new FreeRide(flat,board);
    run.place(0,-150,Math.PI/2);
    run.speed=20;
    const decel=keys=>{const before=run.speed;run.step(dt,keys);return (before-run.speed)/dt;};
    const first=decel({brake:true});
    assert.ok(first<6,'first step brakes gently: '+first.toFixed(1)+' m/s²');
    advance(run,.3,{brake:true});
    const held=decel({brake:true});
    assert.ok(held>14,'held brake reaches near full: '+held.toFixed(1)+' m/s²');
    assert.ok(run.brakeAmount>.9);
    const released=decel({});
    assert.ok(released>0 && released<held,'release fades rather than snapping off');
    advance(run,.5,{});
    assert.ok(run.brakeAmount<.02);
    run.speed=20;
    advance(run,2,{brake:true});
    assert.equal(run.speed,0);
  });

  test(sport+' · a charged jump blocks boarding until landing and riding has no countdown', () => {
    const events=[];
    const run = new FreeRide(flat,board,e=>events.push(e));
    advance(run,2,{tuck:true,jump:true});
    run.step(dt,{tuck:true});
    assert.ok(run.air>0 && run.altitude>2100 && run.station);
    run.boardLift();
    assert.equal(run.ride,null);
    advance(run,2,{grab:true});
    assert.equal(run.air,0);
    assert.ok(run.score>0);
    run.boardLift();
    assert.equal(run.ride.lift,flat.lifts[0]);
    run.boardLift();
    advance(run,240,{brake:true});
    advance(run,1,{tuck:true});
    assert.ok(run.speed>0);
    assert.ok(!events.includes('finish'));
  });
}
