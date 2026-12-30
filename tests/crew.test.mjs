import test from 'node:test';
import assert from 'node:assert/strict';
import { Crew, blend, snapshot, cleanCode, cleanName, placeOf, SHOUTS } from '../dist/net.js';
import { createRider } from '../dist/rider.js';
import { makeResort, FreeRide } from '../dist/resort.js';

const flat = makeResort('tignes', {
  pistes:[{name:'Double M',points:[[0,0],[0,-500]]}],
  lifts:[{name:'Chair',type:'chair_lift',points:[[0,0],[0,-500]]}], areas:[]
}, new Int16Array(901*901).fill(2100));

const sample=(at,x,extra={})=>({at,x,z:0,alt:0,yaw:0,heading:0,speed:10,edge:0,tuck:0,brake:0,air:0,
  spin:0,flip:0,cork:0,grip:0,crash:0,lt:0,l:-1,gd:'',td:'',...extra});

test('room codes and names are cleaned before they reach the network or the screen', () => {
  assert.equal(cleanCode(' ab-c 12<script> '), 'ABC12SCRIPT');
  assert.equal(cleanName('  Dany   Poltzek the very long name  '), 'Dany Poltzek the');
});

test('remote riders blend between messages, wrap angles and never slide across a respawn', () => {
  const mid = blend([sample(0,0,{yaw:3.1}),sample(.1,10,{yaw:-3.1})],.05);
  assert.ok(Math.abs(mid.x-5)<1e-9);
  assert.ok(Math.abs(Math.abs(mid.yaw)-Math.PI)<.01);
  const jump = blend([sample(0,0),sample(.1,500)],.05);
  assert.equal(jump.x,500);
  const ahead = blend([sample(0,0),sample(.1,10)],.2);
  assert.ok(ahead.z<0 && ahead.x===10);
});

test('a snapshot carries everything a friend needs to draw the rider', () => {
  const run = new FreeRide(flat,true);
  const s = snapshot(run,'tignes','Kushmaro');
  assert.equal(s.r,'tignes'); assert.equal(s.b,1); assert.equal(s.l,-1);
  for(const k of ['x','z','alt','yaw','heading','speed','edge','air','spin','flip'])assert.ok(Number.isFinite(s[k]),k);
  run.boardLift();
  assert.equal(snapshot(run,'tignes','K').l,0);
  assert.equal(snapshot(null,'tignes','K').r,null);
});

test('freestyle poses survive the wire and interpolate from an older client’s neutral pose',()=>{
  const crew=new Crew(), run=new FreeRide(flat,true);
  const poses={grind:1,slide:-.8,press:.3,balance:-.4,tweak:1,stance:.6,landing:.2,rebound:.7,charge:.8,spot:.4,pop:.3,wind:-1};
  Object.assign(run,poses,{switchStance:true});
  const sent=snapshot(run,'tignes','Dana');
  assert.equal(sent.switchStance,1);
  crew.receive('peer',{n:'Dana',r:'tignes'},0);
  crew.receive('peer',sent,.1);
  const [a,b]=crew.riders.get('peer').samples, mid=blend([a,b],.05);
  assert.deepEqual([a.switchStance,mid.switchStance,b.switchStance],[0,1,1]);
  for(const [k,v] of Object.entries(poses))assert.deepEqual([a[k],mid[k],b[k]],[0,v/2,v],k);
  crew.receive('peer',{...sent,grind:5,landing:-5,slide:-2,press:2,balance:Infinity,tweak:'1',switchStance:'yes'},.2);
  const s=crew.list(.2)[0].state;
  assert.deepEqual([s.grind,s.landing,s.slide,s.press,s.balance,s.tweak,s.switchStance],[1,0,-1,1,0,0,0]);
});

test('a remote landing finishes spins and flips without playing them backwards',()=>{
  for(const [spin,from,to] of [[.96,0,0],[-1.96,1,1],[.46,0,1],[-1.46,1,0]]){
    const a=sample(0,0,{air:.2,spin,flip:-.98,switchStance:from});
    const b=sample(.1,1,{switchStance:to});
    const mid=blend([a,b],.05);
    assert.equal(mid.switchStance,to);
    assert.ok(Math.abs(mid.spin+.02*Math.sign(spin))<1e-8);
    assert.ok(Math.abs(mid.flip-.01)<1e-8);
  }
});

test('a hard pivot at speed skids and loses more speed than a patient carve', () => {
  const ride = steer => {
    const run = new FreeRide(flat,false);
    run.speed=20;
    for(let i=0;i<60;i++)run.step(1/60,{steer});
    return run;
  };
  const carve=ride(.35), pivot=ride(1);
  assert.ok(Math.abs(pivot.slip)>Math.abs(carve.slip));
  assert.ok(pivot.speed<carve.speed);
  assert.ok(Math.abs(pivot.edge)>Math.abs(carve.edge));
  assert.ok(Math.abs(pivot.heading-pivot.yaw)>0);
});

// A stand-in for Trystero: rooms that record what happens to them.
function fakeNetwork(){
  const rooms=[];
  const joinRoom=(config,name)=>{
    const room={name,left:false,handlers:{},actions:{},
      makeAction(kind){ const a={sent:[],send:async (data,{target}={})=>{a.sent.push({data,target});},onMessage:f=>{a.receive=f;}}; this.actions[kind]=a; return a; },
      onUserJoin(f){this.handlers.join=f;}, onUserLeave(f){this.handlers.leave=f;},
      async leave(){this.left=true;}};
    rooms.push(room);
    return room;
  };
  return {rooms,joinRoom};
}

test('switching or leaving a room ends the race on the old connection only', async () => {
  const net = fakeNetwork(), departures = [];
  let raceId = null;
  const crew = new Crew({load:async()=>net,
    onLeave(){
      if(raceId)crew.sendRace({t:'leave',id:raceId});
      raceId=null;
    },
    onPeer(userId){if(raceId)crew.sendRace({t:'start',id:raceId},userId);},
    onPeerLeave:userId=>departures.push(userId)});
  await crew.join('ONE','Host');
  raceId='first';
  const first=net.rooms[0];
  first.handlers.join({userId:'guest'});
  await crew.join('TWO','Host');
  const second=net.rooms[1];
  second.handlers.join({userId:'other'});
  assert.deepEqual(first.actions.race.sent,[
    {data:{t:'start',id:'first'},target:'guest'},
    {data:{t:'leave',id:'first'},target:undefined}
  ]);
  assert.deepEqual(second.actions.race.sent,[]);
  first.handlers.leave({userId:'guest'});
  second.handlers.leave({userId:'other'});
  assert.deepEqual(departures,['other']);
  raceId='second';
  crew.leave();
  assert.equal(raceId,null);
  assert.deepEqual(second.actions.race.sent,[{data:{t:'leave',id:'second'},target:undefined}]);
});

test('an unknown grab or trick direction from a peer is dropped and the rider still renders', () => {
  const crew = new Crew();
  crew.receive('peer',{n:'Dany',r:'tignes',x:0,z:0,alt:0,air:1,gd:'sideways',td:'__proto__',l:-1},10);
  crew.receive('peer',{n:'Dany',r:'tignes',x:1,z:0,alt:0,air:1,gd:'toString',td:{evil:1},l:-1},10.08);
  const [rider] = crew.visible('tignes',10.3);
  assert.equal(rider.state.gd,'');
  assert.equal(rider.state.td,'');
  for (const board of [false,true]) {
    const {pose} = createRider(board);
    assert.doesNotThrow(()=>pose({air:2,speed:30,grab:1,grabDir:rider.state.gd,trickDir:rider.state.td}));
    assert.doesNotThrow(()=>pose({air:2,speed:30,grab:1,grabDir:'sideways'}));
  }
  crew.receive('peer',{n:'Dany',r:'tignes',x:2,z:0,alt:0,air:1,gd:'up-left',td:'down',l:-1},10.16);
  assert.equal(crew.visible('tignes',10.5)[0].state.gd,'up-left');
});

test('leaving while a join is still loading keeps the room closed and the join reports nothing', async () => {
  const net = fakeNetwork();
  let release;
  const crew = new Crew({load:()=>new Promise(r=>{release=()=>r(net);})});
  const pending = crew.join('ABC','Idan');
  assert.equal(crew.status,'connecting');
  crew.leave();
  release();
  assert.equal(await pending,false);
  assert.equal(net.rooms.length,0);
  assert.equal(crew.status,'offline');
  // Switching rooms mid-join: only the last room opens.
  let first;
  const switching = new Crew({load:()=>first?Promise.resolve(net):new Promise(r=>{first=()=>r(net);})});
  const a = switching.join('ONE','Idan');
  const b = switching.join('TWO','Idan');
  first();
  assert.equal(await b,true);
  assert.equal(await a,false);
  assert.deepEqual(net.rooms.map(r=>r.name),['ride-TWO']);
  assert.equal(switching.code,'TWO');
});

test('a failed connection returns to a state you can retry from', async () => {
  const net = fakeNetwork();
  let fail = true;
  const crew = new Crew({load:async()=>{ if(fail)throw Error('blocked'); return net; }});
  await assert.rejects(crew.join('ABC','Idan'));
  assert.equal(crew.status,'offline');
  assert.equal(crew.error,'blocked');
  fail = false;
  assert.equal(await crew.join('ABC','Idan'),true);
  assert.equal(crew.status,'online');
  // Messages from a room you already left are ignored.
  const old = net.rooms[0];
  await crew.join('XYZ','Idan');
  old.actions.rider.receive({n:'Ghost',r:'tignes',x:0,z:0},{userId:'ghost'});
  assert.equal(crew.riders.size,0);
});

test('the list, count, map and Go to agree on who is here, and redraw only on real changes', () => {
  let changes = 0;
  const crew = new Crew({onChange:()=>changes++});
  crew.receive('peer',{n:'Dany',r:null},0);               // in the menu
  assert.equal(crew.list(0)[0].state,null);
  const before = changes;
  crew.receive('peer',{n:'Dany',r:'tignes',x:0,z:0,l:-1},1);   // starts skiing: Go to appears
  assert.equal(changes,before+1);
  assert.ok(crew.list(1)[0].state);
  for (let t=1.1;t<2;t+=.08) crew.receive('peer',{n:'Dany',r:'tignes',x:t,z:0,l:-1},t);
  assert.equal(changes,before+1);                          // moving alone never redraws
  crew.receive('peer',{n:'Dany',r:'tignes',x:2,z:0,l:3},2);    // boards a lift
  assert.equal(changes,before+2);
  // Seven quiet seconds: gone from the list, the count and the slope together.
  crew.publish(null,'tignes',9);
  assert.equal(changes,before+3);
  assert.equal(crew.list(9).length,0);
  assert.equal(crew.count(9),0);
  assert.equal(crew.visible('tignes',9).length,0);
  crew.receive('peer',{n:'Dany',r:'tignes',x:2,z:0,l:-1},9.5);  // back
  assert.equal(crew.list(9.5).length,1);
});

test('a shout shows once over the rider, survives repeats of the same message and never replays for a newcomer', () => {
  const heard=[];
  const crew=new Crew({onShout:(name,text)=>heard.push(name+': '+text),load:async()=>({})});
  const msg=(sq,sh)=>({n:'Dana',r:'tignes',x:0,z:0,l:-1,sq,sh});
  crew.receive('a',msg(4,1),0);          // joined mid-shout: no replay
  assert.deepEqual(heard,[]);
  crew.receive('a',msg(5,2),.1);
  crew.receive('a',msg(5,2),.2);         // same shout repeated in the next message
  assert.deepEqual(heard,['Dana: '+SHOUTS[2]]);
  assert.equal(crew.visible('tignes',.3)[0].say,SHOUTS[2]);
  assert.equal(crew.visible('tignes',4.5)[0]?.say||'',''); // fades after a few seconds (rider is stale by then too)
  crew.receive('a',{...msg(6,'<b>x</b>')},.4);
  assert.equal(heard.length,1,'only known shouts are shown');
  const me=new Crew({load:async()=>({})});
  assert.equal(me.shout(0,1),false,'no shouting outside a room');
  me.room={};
  assert.ok(me.shout(0,1)); assert.equal(me.shout(1,1.5),false,'one shout a second');
  assert.deepEqual([snapshot(null,'tignes','K',me.said).sq,snapshot(null,'tignes','K',me.said).sh],[1,0]);
});

test('on the map a lift rider is where their chair is', () => {
  const s={x:0,z:0,heading:0,l:0,lt:.5};
  assert.deepEqual(placeOf({lifts:[]},{...s,l:-1,x:3,z:4,heading:1}),{x:3,z:4,yaw:1,lift:null});
  const lift={name:'Chair',at:t=>({x:0,z:-500*t,yaw:0})};
  assert.equal(placeOf({lifts:[lift]},s).z,-250);
});

test('a room asks for 8 relays and the first 5 are the ones older clients use', async () => {
  const net=fakeNetwork(), configs=[];
  const crew=new Crew({load:async()=>({joinRoom:(config,name)=>{configs.push(config);return net.joinRoom(config,name);}})});
  await crew.join('HTQA7','Dana');
  assert.equal(configs[0].relayConfig.redundancy,8);
  assert.equal(configs[0].appId,'haute-trace.free-ride');   // same shuffle, so old and new share relays
  crew.leave();
});

test('the chip tells waiting, live, reconnecting and no internet apart, and a quiet friend is marked', async () => {
  const net=fakeNetwork();
  let changes=0;
  const crew=new Crew({load:async()=>net,onChange:()=>changes++});
  assert.equal(crew.health(0),'offline');
  await crew.join('HTQA7','Dana');
  assert.equal(crew.health(0),'waiting');
  crew.receive('peer',{n:'Idan',r:'tignes',x:0,z:0,l:-1},10);
  assert.equal(crew.health(10.5),'live');
  assert.equal(crew.visible('tignes',10.5)[0].lost,false);
  // Two quiet seconds: still on the slope and in the list, marked as reconnecting.
  assert.equal(crew.health(12),'lost');
  assert.equal(crew.visible('tignes',12)[0].lost,true);
  assert.equal(crew.list(12)[0].lost,true);
  const before=changes;
  crew.publish(null,'tignes',12);
  assert.equal(changes,before+1);                          // the sweep redraws the chip once
  crew.publish(null,'tignes',13.2);
  assert.equal(changes,before+1);
  crew.receive('peer',{n:'Idan',r:'tignes',x:1,z:0,l:-1},13.5);
  assert.equal(crew.health(13.6),'live');
  const online=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{value:{onLine:false},configurable:true});
  try{ assert.equal(crew.health(13.6),'no-internet'); }
  finally{ online?Object.defineProperty(globalThis,'navigator',online):delete globalThis.navigator; }
  crew.leave();
});

test('your look reaches friends, and nothing off the lists can paint a rider', async () => {
  const { LOOKS } = await import('../dist/rider.js');
  const run=new FreeRide(flat,true);
  run.look={jacket:4,pants:2,helmet:5,deck:3,hat:1,scarf:2};
  const sent=snapshot(run,'tignes','Dana');
  assert.deepEqual([sent.j,sent.p,sent.h,sent.d,sent.ha,sent.sc],[4,2,5,3,1,2]);
  const crew=new Crew();
  crew.receive('peer',sent,0);
  const seen=crew.visible('tignes',.2)[0];
  assert.equal(seen.color,LOOKS.jacket[4]);
  assert.deepEqual(seen.outfit,{jacket:LOOKS.jacket[4],pants:LOOKS.pants[2],helmet:LOOKS.helmet[5],deck:LOOKS.deck[3],hat:LOOKS.hat[1],scarf:LOOKS.scarf[2]});
  assert.equal(crew.list(.2)[0].color,LOOKS.jacket[4]);
  for(const bad of [99,-1,'#ff00ff',1.5,null]){
    crew.receive('peer',{...sent,j:bad,p:bad,h:bad,d:bad,ha:bad,sc:bad},.3);
    const r=crew.visible('tignes',.4)[0];
    assert.equal(r.color,crew.color('peer'),'refused '+bad);
    assert.deepEqual([r.outfit.pants,r.outfit.helmet,r.outfit.deck,r.outfit.hat,r.outfit.scarf],['pants','helmet','deck','hat','scarf'].map(p=>LOOKS[p][0]));
  }
  run.look=undefined;
  assert.equal(snapshot(run,'tignes','Dana').j,-1);
});

test('friends see you skate, scoot or walk, and an unknown gait from a peer is dropped', () => {
  const run=new FreeRide(flat,true);
  run.place(0,-150,Math.PI/2);
  for(let i=0;i<30;i++)run.step(1/60,{boost:true});
  const sent=snapshot(run,'tignes','Dana');
  assert.equal(sent.ga,'scoot');
  assert.ok(sent.stride>.8);
  const crew=new Crew();
  crew.receive('peer',{...sent,x:0},10);
  crew.receive('peer',{...sent,x:1},10.08);
  const [rider]=crew.visible('tignes',10.1);
  assert.equal(rider.state.ga,'scoot');
  crew.receive('peer',{...sent,x:2,ga:'moonwalk',stride:1},10.16);
  assert.equal(crew.visible('tignes',10.5)[0].state.ga,'');
  // Each gait poses both sports without throwing, mid-stride and in the air.
  for(const board of [false,true])for(const gait of ['skate','scoot','walk','']){
    const {pose}=createRider(board);
    assert.doesNotThrow(()=>pose({speed:2,gait,stride:1,cadence:2}));
    assert.doesNotThrow(()=>pose({speed:2,air:1,gait,stride:1,cadence:5}));
  }
});
