import test from 'node:test';
import assert from 'node:assert/strict';
import { FreeRide } from '../dist/resort.js';
import { readControls } from '../dist/freestyle.js';
import { gamepad } from '../dist/gamepad.js';
import { blend, snapshot } from '../dist/net.js';

function ride(grade=0,powder=false){
  const start={points:[[0,0],[0,-500]]};
  const r=new FreeRide({start,ground:(x,z)=>2000+grade*z,nearest:()=>null,area:()=>powder?null:start,houseAt:()=>false,lifts:[]},true);
  r.speed=15;
  return r;
}
function advance(r,seconds,keys={},hz=120){
  for(let i=0;i<Math.round(seconds*hz);i++)r.step(1/hz,keys);
  return r;
}

test('toe and heel turns mirror with the front foot and swap when riding switch',()=>{
  const arc=(steer,goofy=false,switchStance=false)=>{
    const r=Object.assign(ride(),{goofy,switchStance});
    return advance(r,1,{steer,carve:true});
  };
  const toe=arc(1),heel=arc(-1),sw=arc(1,false,true);
  assert.ok(toe.heading>-heel.heading&&heel.heading<0);
  assert.ok(Math.abs(arc(-1,true).heading+toe.heading)<1e-8);
  assert.ok(Math.abs(arc(1,true).heading+heel.heading)<1e-8);
  assert.ok(sw.heading>0&&sw.heading<toe.heading-.05);
  assert.ok(toe.flex>.6&&toe.carving);
  advance(toe,.15);
  assert.ok(toe.release>.15);
  advance(toe,.8);
  assert.ok(toe.flex<.01&&toe.release<.01);
});

test('the three board shapes affect radius and powder drag at the same input',()=>{
  function line(boardType,powder){
    const r=Object.assign(ride(.2,powder),{boardType});
    return advance(r,1,powder?{}:{steer:.8,carve:true});
  }
  const decks=['freestyle','all-mountain','powder'];
  const [a,b,c]=decks.map(id=>line(id,false));
  assert.ok(a.heading>b.heading&&b.heading>c.heading);
  const [twin,regular,wide]=decks.map(id=>line(id,true));
  assert.ok(twin.speed<regular.speed&&regular.speed<wide.speed);
});

test('a sideslip carries speed, a hard stop holds, and steeper pitches take longer to stop',()=>{
  const stop=grade=>{
    const r=ride(grade);
    for(let i=0;i<480&&r.speed;i++)r.step(1/120,{brake:true});
    assert.equal(r.speed,0);
    return r.time;
  };
  assert.ok(stop(.4)>stop(0)+.2);
  const side=advance(ride(),1,{brake:true,carve:true});
  assert.ok(side.sideslip&&Math.abs(side.slip)>1&&side.speed>8);
  advance(side,1);
  assert.ok(!side.sideslip&&Math.abs(side.slip)<.01);
  const pad=gamepad({mapping:'standard',axes:[0,.55],buttons:[]});
  assert.ok(pad.input.brakePressure>0&&pad.input.brakePressure<.5);
  assert.ok(advance(ride(),.6,pad.input).speed>advance(ride(),.6,{brake:true}).speed);
});

test('holding a nose press through a butter pivots on the same foot and exits switch',()=>{
  const r=ride(),keys=readControls(new Set(['Grind','Up','Right']),{},true);
  advance(r,.55,keys);
  assert.ok(r.switchStance&&r.butter>.9&&r.press<-.9);
  assert.ok(Math.abs(r.heading)<.16&&r.speed>10);
  advance(r,.65);
  assert.ok(r.switchStance&&r.butter===0&&Math.abs(r.butterSpin)<.01);
  r.place(0,0,0);
  assert.equal(r.press,0);
  assert.equal(r.butterSpin,0);
});

test('the remote rider carries the same foot through the midpoint of a butter',()=>{
  const r=Object.assign(ride(),{boardType:'powder',goofy:true,press:1,butterSpin:.24,butter:1});
  const a={...snapshot(r,'tignes','Rider'),at:0};
  Object.assign(r,{switchStance:true,press:-1,butterSpin:-.24});
  const b={...snapshot(r,'tignes','Rider'),at:1};
  const half=blend([a,b],.5);
  assert.equal(half.press,-1);
  assert.equal(half.butterSpin,-.25);
  assert.ok(half.goofy&&half.boardType==='powder');
});

test('simulating the same linked turns at different frame rates keeps the same line',()=>{
  const run=hz=>{
    const r=ride(.18);
    for(const steer of [1,-1,1,-1])advance(r,.8,{steer,carve:true},hz);
    return r;
  };
  const a=run(90),b=run(180);
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.25);
  assert.ok(Math.abs(a.speed-b.speed)<.10);
});
