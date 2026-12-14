import test from 'node:test';
import assert from 'node:assert/strict';
import { moves, padDirection, readControls } from '../dist/freestyle.js';
import { Run, makeCourse } from '../dist/course.js';
import { FreeRide } from '../dist/resort.js';

const dt=1/90;
const controls=(...keys)=>readControls(new Set(keys),{});
const directions=['up','up-right','right','down-right','down','down-left','left','up-left'];
const flat={
  start:{points:[[0,0],[0,-500]]}, lifts:[], ground:()=>2100,
  nearest:()=>null, area:()=>null
};

function advance(run,frames,input={}){
  for(let i=0;i<frames;i++)run.step(dt,input);
}

test('touch and keyboard resolve eight directions without consuming WASD movement',()=>{
  assert.equal(padDirection(3,-4),'');
  for(const [i,dir] of directions.entries()){
    const angle=i*Math.PI/4;
    assert.equal(padDirection(40*Math.sin(angle),-40*Math.cos(angle)),dir);
    const arrows=dir.split('-').map(s=>s[0].toUpperCase()+s.slice(1));
    const input=controls('W','A','Trick','Grab',...arrows);
    assert.deepEqual([input.trickDir,input.grabDir,input.steer,input.tuck,input.brake],[dir,dir,-1,true,false]);
    assert.equal(controls('Trick',...arrows).steer,0);
  }
  const touch=readControls(new Set(),{Trick:'left',Grab:'up'});
  assert.deepEqual([touch.trickDir,touch.grabDir],['left','up']);
});

test('lifting one arrow before the other preserves a charged diagonal trick and grab',()=>{
  const run=new FreeRide(flat,true);
  advance(run,40,controls('Space','Trick','Up','Right'));
  run.step(dt,controls('Space','Trick','Up'));
  advance(run,20,controls('Space','Grab','Down','Left'));
  run.step(dt,controls('Space','Grab','Left'));
  run.step(dt,{});
  assert.equal(run.moveName,'Right cork 360 + Stalefish');
});

for(const board of [false,true])for(const arcade of [false,true]){
  const title=(arcade?'Arcade':'Free ride')+' · '+(board?'snowboard':'skis');
  test(title+' · all eight charged combinations rotate, grab, score and reset',()=>{
    const course=arcade?makeCourse(0):flat;
    const names=new Set();
    for(const dir of directions){
      const events=[];
      const run=new (arcade?Run:FreeRide)(course,board,(...args)=>events.push(args));
      advance(run,60,{jump:true,tuck:true,trickDir:dir,grabDir:dir});
      assert.equal(run.air,0);
      assert.equal(run.score,0);
      run.step(dt,{});
      advance(run,27);
      const side=dir.endsWith('left')?-1:dir.endsWith('right')?1:0;
      assert.equal(Math.sign(run.spin),side);
      assert.equal(Math.sign(run.flip),dir==='up'?-1:dir.startsWith('down')?1:0);
      assert.equal(Math.sign(run.cork),dir.startsWith('up-')?side:0);
      assert.ok(run.grip>.9 && run.air>0);
      assert.equal(run.moveName,moves[dir][1]+' + '+moves[dir][board?2:3]);
      names.add(run.moveName);
      advance(run,115);
      assert.equal(run.air,0);
      assert.equal(run.moveName,'');
      assert.equal(run.falls,0);
      assert.ok(run.score>=600);
      assert.deepEqual(events.map(([type])=>type),['jump','trick']);
    }
    assert.equal(names.size,8);
  });
}

test('starting in the air works, but landing mid-rotation wipes out',()=>{
  for(const delay of [5,60]){
    const run=new FreeRide(flat,false);
    run.launch(4.5,0);
    advance(run,delay);
    run.step(dt,controls('Trick','Left'));
    advance(run,90-delay);
    assert.equal(run.falls,delay===5?0:1);
    assert.equal(run.score,delay===5?150:0);
    assert.equal(run.moveName,'');
  }
});

test('a changing slope alters landing time without bending the airborne path',()=>{
  const times=[.25,0,-.25].map(slope=>{
    const ground=(x,z)=>2100+slope*Math.max(0,-z-4);
    const run=new FreeRide({...flat,ground},false);
    run.speed=15;
    run.launch(5,0);
    advance(run,45);
    const expected=2100+.01+5*.5-9.81*.5**2/2;
    assert.ok(Math.abs(run.altitude-expected)<1e-6);
    for(let i=0;i<180 && run.air;i++)run.step(dt,{});
    assert.equal(run.altitude,ground(run.x,run.z));
    return run.airTime;
  });
  assert.ok(times[0]<times[1] && times[1]<times[2]);
});

test('a last-frame input cannot claim a rotation on a completed grab',()=>{
  const results=[];
  const run=new FreeRide(flat,true,(event,label)=>results.push([event,label]));
  run.launch(4.5,0);
  advance(run,81,{grabDir:'up'});
  advance(run,2,{trickDir:'up-left'});
  assert.equal(run.air,0);
  assert.equal(run.score,150);
  assert.deepEqual(results.at(-1),['trick','Nose  +150']);
});
