import test from 'node:test';
import assert from 'node:assert/strict';
import { keyNames, moves, padDirection, readControls } from '../dist/freestyle.js';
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

test('only arrows steer, tuck and brake, while Q W E select trick, grab and grind',()=>{
  const keyboard=(...codes)=>controls(...codes.map(code=>keyNames[code]).filter(Boolean));
  for(const key of ['KeyA','KeyS','KeyD'])assert.deepEqual(keyboard(key),controls());
  assert.deepEqual(keyboard('KeyW'),controls('Grab'));
  assert.deepEqual(keyboard('KeyQ'),controls('Trick'));
  assert.deepEqual(keyboard('KeyE'),controls('Grind'));
  assert.equal(keyboard('ArrowLeft').steer,-1);
  assert.equal(keyboard('ArrowRight').steer,1);
  assert.ok(keyboard('ArrowUp').tuck);
  assert.ok(keyboard('ArrowDown').brake);
  assert.equal(keyboard('KeyQ','ArrowUp').trickDir,'up');
  assert.equal(keyboard('KeyW','ArrowUp').grabDir,'up');
  assert.equal(keyboard('KeyE','ArrowUp').railDir,'up');
  assert.equal(keyNames.KeyR,'RideOrRecover');
  assert.equal(keyNames.KeyL,undefined);
});

test('touch and keyboard resolve eight directions without steering or changing speed',()=>{
  assert.equal(padDirection(3,-4),'');
  for(const [i,dir] of directions.entries()){
    const angle=i*Math.PI/4;
    assert.equal(padDirection(40*Math.sin(angle),-40*Math.cos(angle)),dir);
    const arrows=dir.split('-').map(s=>s[0].toUpperCase()+s.slice(1));
    const input=controls('Trick','Grab',...arrows);
    assert.deepEqual([input.trickDir,input.grabDir,input.steer,input.tuck,input.brake],[dir,dir,0,false,false]);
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

test('a tap spins once, a hold extends only as far as the flight allows',()=>{
  for(const hz of [60,90,120,144])for(const [v,dir,hold,name] of [
    [6.7,'left',false,'Left 360'],[5,'left',true,'Left 540'],[6.7,'left',true,'Left 720'],
    [10,'right',true,'Right 1080'],[8,'down',true,'Double backflip'],[8,'up-left',true,'Left cork 540']
  ]){
    const events=[];
    const run=new FreeRide(flat,true,(kind,label)=>events.push(label));
    run.launch(v,0);
    for(let i=0;i<hz*3&&run.air;i++)run.step(1/hz,i===0||hold?{trickDir:dir}:{});
    assert.equal(run.falls,0);
    assert.equal(events.at(-1).split('  +')[0],name,hz+' Hz');
    assert.equal(run.switchStance,name.endsWith('540'));
  }
});

test('a single trick on a long air keeps turning through the apex and opens before contact',()=>{
  for(const hz of [60,90,144])for(const dir of ['up','down','right','up-left','down-right']){
    const run=new FreeRide(flat,true);
    run.launch(8.6,0);
    let last=0,apex;
    for(let i=0;i<2*hz&&run.air;i++){
      run.step(1/hz,i===0?{trickDir:dir}:{});
      if(!run.air)break;
      const progress=Math.max(Math.abs(run.spin),Math.abs(run.flip));
      assert.ok(progress>=last&&progress-last<1.38/hz,dir);
      if(run.vy<=0)apex??=progress;
      if(run.spot>.4)assert.ok(progress>.99&&Math.abs(run.cork)<.02);
      last=progress;
    }
    assert.ok(apex>.48&&apex<.72,dir+' at apex '+apex);
    assert.ok(!run.falls&&run.score>0);
  }
});

test('an airborne 180 rides out switch and a second 180 returns to regular',()=>{
  for(const board of [false,true]){
    const run=new FreeRide(flat,board);
    run.speed=12;
    for(const key of ['Left','Right']){
      run.launch(4,0);
      run.step(dt,controls(key));
      advance(run,108);
      assert.equal(run.switchStance,key==='Left');
      assert.equal(run.heading,0);
      assert.equal(run.x,0);
    }
    assert.equal(run.score,150);
    run.launch(1,0);
    advance(run,28,controls('Left'));
    assert.ok(!run.falls&&!run.switchStance);
  }
});

test('a fast grab input registers on takeoff but the legs finish extending before the catch',()=>{
  const run=new FreeRide(flat,true);
  run.launch(6.7,0);
  advance(run,5,controls('Grab','Up','Left'));
  assert.equal(run.grabDir,'up-left');
  assert.ok(run.grab>0&&run.grip<.01);
  advance(run,10);
  assert.ok(run.grip>.32&&run.grip<.65);
  advance(run,13);
  assert.equal(run.grip,1);
  advance(run,12);
  assert.ok(run.grip>.4&&run.grip<.9);
  advance(run,14);
  assert.equal(run.grip,0);
  advance(run,90);
  assert.equal(run.score,150);
});

test('the rider releases one hand before changing grabs and opens up to land',()=>{
  const run=new FreeRide(flat,true);
  run.launch(6.7,0);
  advance(run,32,controls('Grab','Left'));
  assert.ok(run.grip>.99&&run.tweak<-.9);
  assert.equal(run.moveName,'Melon tweak');
  advance(run,6,controls('Grab','Right'));
  assert.ok(run.grip<.5&&run.grabDir==='left');
  advance(run,30,controls('Grab','Right'));
  assert.ok(run.grip>.99&&run.grabDir==='right');
  advance(run,44,controls('Grab','Right'));
  assert.ok(run.air>0&&run.spot>.7&&run.grip<.3);
  advance(run,14);
  assert.equal(run.score,225);
});

test('the takeoff crouch releases smoothly and the knees absorb the landing before rebounding',()=>{
  for(const run of [new Run(makeCourse(0),true),new FreeRide(flat,false)]){
    advance(run,58,{jump:true});
    run.step(dt,{});
    assert.equal(run.chargePose,1);
    advance(run,4);
    assert.ok(run.chargePose>0&&run.chargePose<1);
    for(let i=0;i<180&&run.air;i++)run.step(dt,{});
    assert.equal(run.landingGrade,'Stomped');
    assert.equal(run.spot,1);
    advance(run,9);
    assert.ok(run.landing>.6&&!run.spot&&!run.rebound);
    advance(run,25);
    assert.ok(run.rebound>.6&&run.landing<.1);
    advance(run,24);
    assert.ok(!run.landing&&!run.rebound);
  }
});

test('under-rotation, heavy contact and uncontrolled impacts cost speed or the whole trick',()=>{
  for(const [spin,impact,grade,points] of [[1,6,'Stomped',150],[.92,6,'Skidded',90],[1,13,'Heavy landing',128],[.75,5,'',0],[1,20,'',0]]){
    const run=new FreeRide(flat,true);
    run.speed=15;
    run.spin=spin;
    run.land(impact,false);
    assert.equal(run.landingGrade,grade);
    assert.equal(run.score,points);
    assert.equal(run.falls,points?0:1);
    assert.equal(run.speed<15,grade!=='Stomped');
  }
});

test('grind selection consumes the arrows, while a touch drag leaves the steering thumb free',()=>{
  const keys=controls('Grind','Right','Down');
  assert.ok(keys.grind&&!keys.tuck&&!keys.brake);
  assert.equal(keys.steer,0);
  assert.equal(keys.railDir,'down-right');
  const touch=readControls(new Set(['Grind','TouchLeft']),{Grind:'up'},true);
  assert.equal(touch.railDir,'up');
  assert.equal(touch.steer,-1);
});
