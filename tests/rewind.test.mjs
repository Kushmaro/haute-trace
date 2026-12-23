import test from 'node:test';
import assert from 'node:assert/strict';
import { FreeRide } from '../dist/resort.js';
import { Practice } from '../dist/rewind.js';
import { gamepad } from '../dist/gamepad.js';

function setup(){
  const start={points:[[0,0],[0,-500]]};
  const run=new FreeRide({start,ground:()=>2200,nearest:()=>null,area:()=>start,houseAt:()=>false,lifts:[]},true);
  run.speed=15;
  const p=new Practice();
  function ride(seconds,keys={}){
    for(let i=0;i<seconds*120;i++){
      p.record(run);
      run.step(1/120,keys);
    }
  }
  return {run,p,ride};
}

test('rewind keeps a bounded 15 seconds and the next line replaces the abandoned future',()=>{
  const {run,p,ride}=setup();
  ride(21,{tuck:true});
  assert.ok(p.frames.length<=902);
  p.rewind(run,10);
  assert.ok(p.elapsed>=14.98&&p.elapsed<=15.02);
  const t=run.time;
  p.resume(run,false);
  ride(1,{steer:1});
  assert.ok(run.x>1);
  p.rewind(run,1);
  assert.equal(run.time,t);
  assert.equal(run.x,0);
  p.resume(run,false);
  ride(1,{steer:-1});
  assert.ok(run.x<-1);
});

test('retry restores the chosen pose, speed and points without replacing the rider or other traffic',()=>{
  const {run,p,ride}=setup();
  ride(.6,{carve:true,steer:1});
  const {x,z,heading,flex,speed,time}=run;
  assert.ok(p.mark(run));
  ride(1,{brake:true});
  run.score=900;
  const crowd=run.riders=[{x:1}];
  run.boardType='powder';
  for(let i=0;i<2;i++){
    assert.ok(p.retry(run));
    p.resume(run,false);
    assert.deepEqual([run.x,run.z,run.heading,run.flex,run.speed,run.time,run.score],[x,z,heading,flex,speed,time,0]);
    assert.equal(run.riders,crowd);
    assert.equal(run.boardType,'powder');
    ride(.3);
  }
});

test('rewinding a wipeout to the wind-up cancels the queued jump on release',()=>{
  const {run,p,ride}=setup();
  ride(.8,{jump:true,trickDir:'right'});
  ride(.1);
  assert.ok(run.air>0&&!p.mark(run));
  run.fall();
  assert.ok(!p.mark(run));
  p.rewind(run,.18);
  assert.ok(run.charge>0&&!run.falls&&!run.crash);
  p.resume(run,false);
  ride(.2);
  assert.equal(run.air,0);
  assert.equal(run.trickDir,'');
  assert.equal(run.charge,0);
});

test('rewinding a lost press restores the lean, loaded foot and difficulty at that instant',()=>{
  const {run,p,ride}=setup(),press={grind:true,railDir:'up'};
  ride(2,press);
  const {balance,pressTime,pressFoot}=run;
  assert.ok(p.mark(run));
  ride(1,press);
  assert.equal(run.falls,1);
  assert.ok(p.rewind(run,.5));
  // History is sampled at 60 Hz. A marker stores the exact instant.
  assert.ok(Math.abs(run.pressTime-pressTime)<.017&&Math.abs(run.balance-balance)<.01);
  assert.equal(run.pressFoot,pressFoot);
  p.resume(run,false);
  ride(1,press);
  assert.equal(run.falls,1);
  assert.ok(p.retry(run));
  assert.deepEqual([run.balance,run.pressTime,run.pressFoot],[balance,pressTime,pressFoot]);
  p.resume(run,false);
  ride(.125,{...press,steer:-1});
  ride(.875,press);
  assert.ok(!run.falls&&run.pressTime>2.99);
});

test('boarding separates descents and blocks rewind and retry until unloading',()=>{
  const {run,p,ride}=setup();
  p.mark(run);ride(1);
  run.ride={t:.2};
  p.record(run);
  assert.ok(!p.rewind(run,.2)&&!p.retry(run)&&!p.mark(run));
  run.ride=null;
  assert.ok(!p.rewind(run,.2));
  assert.ok(p.retry(run));
});

test('retry does not grant immunity to a tree on the recorded line',()=>{
  const {p,run,ride}=setup();
  run.immune=0;
  run.speed=22;
  run.course.obstacleAt=(x,z)=>z< -4&&z> -6?{kind:'tree',top:2204}:null;
  p.mark(run);
  ride(.25);
  assert.ok(run.crash);
  const hit=run.z;
  p.retry(run);p.resume(run,false);
  ride(.25);
  assert.equal(run.z,hit);
  assert.equal(run.falls,1);
  p.rewind(run,.1);
  run.place(0,0,0);
  assert.ok(!run.rewinding);
});

test('D-pad rewind repeats while marker and retry trigger once per press',()=>{
  const state={mapping:'standard',buttons:Array.from({length:17},(_,i)=>({pressed:[8,11,12].includes(i)}))};
  const a=gamepad(state),b=gamepad(state,a.buttons);
  assert.ok(a.rewind&&a.mark&&a.retry);
  assert.ok(b.rewind&&!b.mark&&!b.retry);
  assert.ok(!a.recover&&!a.camera&&!a.input.jump);
});
