import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FreeRide, makeResort } from '../dist/resort.js';
import { linePoint } from '../dist/park-lines.js';

const dt=1/120, start={points:[[0,0],[0,-500]]};
const flat={start,lifts:[],ground:()=>2200,nearest:()=>null,area:()=>start,houseAt:()=>false};
const read=suffix=>readFileSync(new URL('../dist/data/tignes'+suffix,import.meta.url));
const grid=read('-elevation.bin');
const tignes=makeResort('tignes',JSON.parse(read('.json')),new Int16Array(grid.buffer,grid.byteOffset,grid.length/2));

function pop(speed,keys={},frames=80,boardType='all-mountain'){
  const r=new FreeRide(flat,true);
  Object.assign(r,{speed,boardType});
  for(let i=0;i<frames;i++)r.step(dt,{jump:true,...keys});
  r.step(dt,{steer:keys.steer,carve:keys.carve});
  return r;
}

function finish(r,keys={}){
  assert.ok(r.air);
  let peak=r.air;
  for(let i=0;i<600&&r.air;i++){
    r.step(dt,keys);
    peak=Math.max(peak,r.air);
  }
  assert.equal(r.air,0);
  return peak;
}

test('flat ollies respond to loading, speed, board choice and nose or tail pressure',()=>{
  const tap=finish(pop(0,{},2)),still=finish(pop(0)),moving=finish(pop(14));
  assert.ok(tap<.12&&still>.35&&still<.65&&moving>still&&moving<1);
  assert.ok(finish(pop(14,{},80,'freestyle'))>moving);
  assert.ok(finish(pop(14,{},80,'powder'))<moving);
  const nose=pop(14,{grind:true,railDir:'up'}),tail=pop(14,{grind:true,railDir:'down'});
  assert.equal(nose.popFoot,1);
  assert.equal(tail.popFoot,-1);
  assert.ok(finish(nose)>moving&&finish(tail)>moving);
  assert.equal(nose.popFoot,0);
});

test('popping out of a press preserves the nollie and clears the balance challenge in flight',()=>{
  const r=new FreeRide(flat,true),press={grind:true,railDir:'up'};
  r.speed=14;
  for(let i=0;i<120;i++)r.step(dt,{...press,jump:true});
  assert.ok(r.pressTime>.99&&r.balance>.15);
  r.step(dt,press);
  assert.ok(r.air&&r.popFoot===1);
  assert.equal(r.pressTime,0);
  finish(r);
  r.step(dt,press);
  assert.ok(r.pressTime<.02&&Math.abs(r.balance)<.01);
});

test('pre-winding adds rotation and opening early slows it while preserving the tap assist',()=>{
  const input={trickDir:'right'};
  const open=pop(14,input),hold=pop(14,input),late=pop(14);
  for(let i=0;i<40;i++){open.step(dt,{});hold.step(dt,input);late.step(dt,input);}
  assert.ok(hold.spin>open.spin&&open.spin>late.spin);
  finish(open);
  finish(hold,input);
  assert.equal(open.score,150);
  assert.ok(!open.switchStance&&hold.switchStance&&hold.score>open.score);
});

test('carving over a lip takes a fresh steer input to start a switch 180',()=>{
  const carve={steer:1,carve:true};
  const r=pop(14,carve);
  for(let i=0;i<8;i++)r.step(dt,carve);
  assert.equal(r.trickDir,'');
  r.step(dt,{});
  r.step(dt,carve);
  finish(r);
  assert.ok(r.switchStance&&!r.falls);
});

test('steering into a short rotation can save it, steering away cannot',()=>{
  for(const side of [-1,1])for(const correction of [-1,0,1]){
    const r=new FreeRide(flat,true);
    r.speed=15;
    r.launch(5,0);
    const trickDir=side>0?'right':'left';
    for(let i=0;i<95;i++)r.step(dt,i<58?{}:{trickDir});
    finish(r,{trickDir,steer:side*correction});
    if(correction===1){
      assert.equal(r.landingGrade,'Saved');
      assert.ok(r.speed>12&&r.speed<15&&r.score>0&&r.score<150);
      assert.ok(r.catchTurn*side<0);
    }else assert.equal(r.falls,1);
  }
});

test('bracing during spotting absorbs a heavy landing and preserves speed',()=>{
  for(const brake of [false,true]){
    const r=new FreeRide(flat,true);
    r.speed=15;
    r.launch(12,0);
    finish(r,{brake});
    assert.equal(r.landingGrade,brake?'Absorbed':'Heavy landing');
    assert.equal(r.speed===15,brake);
  }
});

test('Double M rewards a timed release on the face and accepts a slightly late pop',()=>{
  function ride(release){
    const r=new FreeRide(tignes,true);
    r.place(91.24,3165.48,.8805);
    r.speed=15;
    for(let i=0;i<180&&!r.air;i++)r.step(dt,{jump:Math.hypot(r.x-91.24,r.z-3165.48)<release});
    const peak=finish(r);
    assert.equal(r.falls,0);
    return peak;
  }
  const passive=ride(0),early=ride(9),timed=ride(15),late=ride(18);
  assert.ok(early<passive&&passive>1&&late>passive&&timed>late+.5);
});

test('small Double M rollers leave a held trick loaded for the next takeoff',()=>{
  const r=new FreeRide(tignes,true),keys={jump:true,trickDir:'right'};
  r.place(152.19,3098.22,.3789);
  r.speed=21;
  for(let i=0;i<200&&!r.air;i++)r.step(dt,keys);
  assert.ok(finish(r,keys)<.32);
  assert.equal(r.falls+r.score,0);
  assert.equal(r.charge,1);
  assert.equal(r.trickDir,'right');
});

test('Alpha Park M carries a charged spin through the approach and over the table',()=>{
  const line=tignes.parkLines.find(l=>l.name==='Alpha Park · M'), f=line.features[0];
  const p=linePoint(line,f.s-18),r=new FreeRide(tignes,true,undefined,line);
  r.place(p.x,p.z,line.yaw);
  r.speed=14;
  const distance=()=>(r.x-p.x)*line.fx+(r.z-p.z)*line.fz;
  for(let i=0;i<200&&distance()<17;i++){
    r.step(dt,{jump:true,trickDir:'left'});
    assert.equal(r.air,0);
  }
  r.step(dt,{});
  assert.ok(r.lip>.5&&r.loadAtTakeoff===1);
  assert.ok(finish(r)>3);
  assert.ok(distance()>18+f.deck&&!r.falls&&r.score>0);
});
