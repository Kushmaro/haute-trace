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

test('powder resistance falls with speed and the wide nose planes first',()=>{
  const loss=(speed,boardType='all-mountain',switchStance=false)=>{
    const glide=powder=>advance(Object.assign(ride(0,powder),{speed,boardType,switchStance}),1/120).speed;
    return glide(false)-glide(true);
  };
  assert.ok(loss(15)>0&&loss(15)<loss(3)/2);
  assert.ok(loss(6,'powder')<loss(6,'powder',true)/2);
  const flat=Object.assign(ride(0,true),{speed:0,snowSession:2});
  advance(flat,5,{tuck:true});
  assert.ok(flat.speed>6.5&&flat.speed<9);
  advance(flat,1,{brake:true});
  assert.equal(flat.speed,0);
});

test('short powder turns let the tail slash while linked carves carry more speed',()=>{
  for(const snowSession of [0,1,2]){
    const line=carve=>{
      const r=Object.assign(ride(.25,true),{snowSession});
      for(let i=0;i<8;i++){
        const steer=i%2?-1:1,heading=r.heading;
        advance(r,.65,{steer,carve});
        assert.ok(steer*(r.heading-heading)>(carve?.26:.4));
        assert.equal(r.carving,carve);
        assert.ok(carve?Math.abs(r.slip)<.08:steer*r.slip>.28);
      }
      return r.speed;
    };
    const slash=line(false),carve=line(true);
    assert.ok(slash>8&&carve>slash+3&&carve<15);
  }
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

test('dropping the free end of a butter does not whip it through a quarter turn',()=>{
  for(const steer of [-1,1]){
    const r=advance(ride(),.46,{grind:true,railDir:'up',steer});
    assert.ok(Math.abs(r.butterSpin)>.17);
    for(let i=0;i<30;i++){
      const before=r.butterSpin;
      r.step(1/60,{});
      assert.ok(Math.abs(r.butterSpin-before)<=.017);
    }
    assert.ok(Math.abs(r.butterSpin)<.001);
  }
});

test('a short counter-tap centres a nose or tail press without turning or changing feet',()=>{
  for(const railDir of ['up','down'])for(const goofy of [false,true]){
    const r=ride(.2),hold={grind:true,railDir};
    r.goofy=goofy;
    advance(r,1,hold);
    const lean=r.balance;
    assert.ok(Math.abs(lean)>.18&&Math.abs(lean)<.45);
    advance(r,.1,{...hold,steer:-Math.sign(lean)});
    assert.ok(Math.abs(r.balance)<.1);
    assert.ok(!r.switchStance&&!r.butterSpin&&!r.heading&&r.butter>.99);
    advance(r,.1);
    assert.equal(r.pressTime,0);
    advance(r,.1,hold);
    assert.ok(Math.abs(r.balance)<.05);
  }
});

test('a short counter-tap corrects a spinning butter without interrupting the rotation',()=>{
  const keys=new Set(['Grind','Up','Right']);
  const input=()=>readControls(keys,{},true);
  const r=advance(ride(.2),.9,input());
  const {balance,butterSpin}=r;
  keys.add('Left');
  advance(r,.1,input());
  assert.ok(r.balance<balance-.15);
  assert.ok(r.butterSpin>butterSpin+.06);
  keys.delete('Left');
  advance(r,.1,input());
  assert.ok(r.balance<balance-.11);
  assert.ok(r.pressTime>1.09);
});

test('an unattended press or sustained butter tips over consistently across frame rates',()=>{
  for(const steer of [0,1,-1]){
    const times=[60,90,120,144].map(hz=>{
      const r=ride(.2),events=[];
      r.signal=(...args)=>events.push(args);
      for(let i=0;i<6*hz&&!r.crash;i++)r.step(1/hz,{grind:true,railDir:'down',steer});
      assert.equal(r.falls,1);
      assert.deepEqual(events.at(-1),['crash','Lost balance']);
      if(steer)assert.ok(events.filter(([kind])=>kind==='trick').length>=2);
      assert.equal(r.pressTime,0);
      assert.equal(r.balance,0);
      assert.ok(r.time>2&&r.time<5);
      return r.time;
    });
    assert.ok(Math.max(...times)-Math.min(...times)<.08);
  }
});

test('regular corrections keep a long press alive as the drift grows',()=>{
  const r=ride(.24),hold={grind:true,railDir:'up'};
  const taps=[0,0,0];
  for(let i=0;i<36;i++){
    const steer=Math.abs(r.balance)>.12?-Math.sign(r.balance):0;
    if(steer)taps[Math.floor(i/12)]++;
    advance(r,.1,{...hold,steer});
    advance(r,.15,hold);
    assert.ok(!r.crash);
  }
  assert.ok(r.pressTime>8.99&&taps[2]>taps[0]);
  advance(r,.1,{brake:true});
  assert.equal(r.pressTime,0);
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
