import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FreeRide, makeResort } from '../dist/resort.js';
import { linePoint } from '../dist/park-lines.js';
import { keyNames, readControls } from '../dist/freestyle.js';
import { Practice } from '../dist/rewind.js';
import { createRider } from '../dist/rider.js';
import { Vector3 } from '../dist/vendor/three.module.js';

const dt=1/90, jibs=[];
for(const id of ['tignes','les-arcs']){
  const read=suffix=>readFileSync(new URL('../dist/data/'+id+suffix,import.meta.url));
  const grid=read('-elevation.bin');
  const world=makeResort(id,JSON.parse(read('.json')),new Int16Array(grid.buffer,grid.byteOffset,grid.length/2));
  for(const line of world.parkLines)for(const f of line.features)
    if(f.kind==='box'||f.kind==='rail')jibs.push({world,line,f});
}

function approach({world,line,f},board=true,speed=10,offset=0){
  const events=[], run=new FreeRide(world,board,(...args)=>events.push(args),line);
  const p=linePoint(line,f.s-9,offset);
  run.place(p.x,p.z,line.yaw);
  run.speed=speed;
  return {run,events};
}

function rideUntil(run,done,keys={tuck:true}){
  for(let i=0;i<270&&!done();i++)run.step(dt,keys);
  assert.ok(done(),run.start.name+' did not reach '+done);
}

test('a tucked entry carries through the rail catch and unwinds on release',()=>{
  const {pose,group,rig}=createRider(true);
  for(const railDir of ['','left','right']){
    const {run}=approach(jibs.find(({f})=>f.kind==='rail'));
    let prev,phase,slide=0,exit=false;
    for(let i=0;i<120;i++){
      for(let j=0;j<3;j++)run.step(1/180,{tuck:true,railDir,steer:0});
      group.rotation.y=-run.slide*Math.PI/2;
      pose({...run,turn:run.edge,railTuck:run.rail?.tuck,fromRail:!!run.lastRail,touchdownAge:run.time-run.touchdown});
      const head=rig.head.getWorldPosition(new Vector3());
      if(run.rail){
        assert.ok(run.rail.tuck>.9);
        assert.ok(phase===undefined||run.railPhase>phase);
        phase=run.railPhase;
      }else if(phase!==undefined)exit=true;
      if(prev&&i>8)assert.ok(head.distanceTo(prev)<.105);
      assert.ok(Math.abs(run.slide-slide)<.10);
      prev=head;slide=run.slide;
    }
    assert.ok(exit&&phase>.93&&Math.abs(slide)<.01);
  }
});

for(const board of [false,true])test(`${board?'Board':'Skis'} · ride on, slide the full length and score on every box and rail`,()=>{
  assert.equal(jibs.length,22);
  for(const jib of jibs)for(const speed of [10,14]){
    const {run,events}=approach(jib,board,speed), {f,line}=jib;
    const label=`${line.name} at ${f.s} m, ${speed} m/s`;
    rideUntil(run,()=>run.rail||run.air);
    assert.equal(run.rail?.f,f,label);
    const rail=run.rail;
    rideUntil(run,()=>!run.rail);
    assert.ok(rail.distance>5.7&&run.air>0&&run.score===0,label);
    rideUntil(run,()=>!run.air);
    assert.ok(run.score>0&&!run.falls&&!run.chain,label);
    assert.match(events.at(-1)[1],!board&&f.kind==='rail'?/Ski slide/:/50-50/,label);
  }
});

const rail=jibs.find(j=>j.f.kind==='rail');
test('release E to counterbalance with the arrows without changing the slide',()=>{
  const {run}=approach(rail);
  const keys=new Set([keyNames.KeyE,keyNames.ArrowRight]);
  rideUntil(run,()=>run.rail?.distance>1,readControls(keys,{}));
  assert.equal(run.rail.style.name,'Boardslide');
  const before=run.balance;
  keys.clear();
  keys.add(keyNames.ArrowLeft);
  run.step(dt,readControls(keys,{}));
  assert.ok(run.balance<before);
  assert.equal(run.rail.dir,'right');
});

test('rewinding into a grind restores its cursor and scores the exit only once',()=>{
  const {run}=approach(rail),p=new Practice();
  rideUntil(run,()=>run.rail?.distance>1);
  const {distance,points}=run.rail;
  p.record(run);
  assert.ok(!p.mark(run));
  rideUntil(run,()=>run.score>0);
  const score=run.score;
  assert.ok(p.rewind(run,1));
  assert.equal(run.rail.distance,distance);
  assert.equal(run.rail.points,points);
  assert.equal(run.score,0);
  p.resume(run,false);
  rideUntil(run,()=>run.score>0);
  assert.equal(run.score,score);
});

test('grind assist catches a slightly wide approach and holds a boardslide',()=>{
  const {run:wide}=approach(rail,true,10,.4);
  for(let i=0;i<140;i++){wide.step(dt,{tuck:true});assert.ok(!wide.rail);}
  const {run}=approach(rail,true,10,.4);
  rideUntil(run,()=>run.slide<-.9,{tuck:true,grind:true,railDir:'left'});
  assert.equal(run.rail.style.name,'Boardslide');
  assert.ok(Math.abs(run.course.parkAt(run.x,run.z).u)<.001);
});

test('a pop off the rail and a spin bank as a single combo on landing',()=>{
  const {run,events}=approach(rail);
  rideUntil(run,()=>run.rail?.distance>2);
  run.step(dt,{jump:true});
  assert.ok(!run.rail&&run.air&&run.chain&&run.score===0);
  run.step(dt,{trickDir:'right'});
  rideUntil(run,()=>!run.air);
  assert.deepEqual(events.filter(([type])=>type==='trick').map(e=>e[1]),['50-50 + Right 360  +'+run.score]);
  assert.ok(run.score>150&&!run.chain&&!run.falls);
});

test('a descending ollie can land in a nose press partway along a rail',()=>{
  const {run}=approach(rail);
  run.launch(5.5,0,-rail.f.pitch);
  const keys={grind:true,railDir:'up'};
  rideUntil(run,()=>!run.air,keys);
  assert.ok(run.rail&&Math.abs(run.rail.s-rail.f.s)<1);
  rideUntil(run,()=>run.press>.8,keys);
  assert.equal(run.rail.style.name,'Nose press');
  assert.ok(run.pressDifficulty>0);
  rideUntil(run,()=>!run.rail);
  assert.ok(run.air&&!run.falls);
  assert.equal(run.pressTime,0);
});

test('a sideways landing on metal carries a 90 or 270 straight into a slide',()=>{
  for(const dir of ['left','right'])for(const [start,angle] of [[.70,90],[.44,270]]){
    const {run,events}=approach(rail);
    run.launch(5.5,0,-rail.f.pitch);
    rideUntil(run,()=>run.airTime>=start,{});
    rideUntil(run,()=>!run.air,{trickDir:dir});
    assert.equal(run.rail?.style.name,'Boardslide');
    assert.equal(run.slide,dir==='left'?-1:1);
    assert.equal(run.switchStance,angle===270);
    assert.ok(!run.score);
    rideUntil(run,()=>run.score>0);
    assert.match(events.at(-1)[1],new RegExp(angle+' \\+ Boardslide'));
  }
});

test('overbalancing on a rail drops the rider and forfeits the grind',()=>{
  const {run}=approach(rail);
  rideUntil(run,()=>run.rail);
  rideUntil(run,()=>!run.rail,{steer:1});
  assert.ok(run.crash&&run.falls===1&&!run.score&&!run.chain);
});

test('even with assist, an airborne rider clears the rail without snapping down',()=>{
  const {run}=approach(rail,true,16);
  run.launch(8,0);
  for(let i=0;i<85;i++){
    run.step(dt,{grind:true});
    assert.ok(run.air>0&&!run.rail);
  }
  assert.ok(run.course.parkAt(run.x,run.z).s>rail.f.s+3);
});
