import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from '../dist/vendor/three.module.js';
import { tracks, snowSpray } from '../dist/snow-contact.js';

const sun=new Vector3(-64,34,-32);
const surface=(x,z)=>2300+.15*x+.25*z;
const snow=(x,z)=>surface(x,z)+.32;
const guest=(x,board)=>({x,z:-6,speed:11,yaw:0,turn:.3,crash:0,stopped:false,board,path:{piste:{}}});

function slope(...riders){
  const scene=new Scene(),marks=[];
  const run={x:0,z:0,speed:0,time:0,snowSession:0,course:{surface,ground:surface},riders};
  const draw=tracks(scene,undefined,snow,sun,{stamp:(...args)=>marks.push(args)});
  draw(run);
  const [player,crowd]=scene.children;
  const advance=(spray)=>{
    run.time+=.1;
    for(const rider of run.riders)rider.z-=1;
    draw(run,spray);
  };
  return {scene,run,marks,draw,advance,player:player.geometry,crowd:crowd.geometry};
}

test('one crowd mesh keeps distinct, continuous ski and board cuts when riders change order',()=>{
  const {scene,run,advance,marks,player,crowd}=slope(guest(-1,false),guest(2,true));
  advance();
  run.riders.reverse();
  advance();
  assert.equal(scene.children.length,2);
  assert.equal(player.drawRange.count,0);
  assert.equal(crowd.drawRange.count,240);
  const p=crowd.attributes.position;
  for(let i=0;i<24;i++){
    if(i>=12&&i<16||i>=20)assert.equal(p.getY(i),0,'only one cut under a board');
    else assert.ok(Math.abs(p.getY(i)-snow(p.getX(i),p.getZ(i))-.03)<.001);
  }
  assert.ok(p.getX(1)<-1&&p.getX(4)>-1,'two distinct ski grooves');
  for(const [prev,next] of [[2,24],[6,28],[10,16]]){
    assert.deepEqual(p.array.slice(prev*3,prev*3+6),p.array.slice(next*3,next*3+6));
  }
  assert.deepEqual(marks.map(([x,z])=>[x,z]),[[-1,-6.5],[2,-6.5],[2,-7.5],[-1,-7.5]]);
  assert.ok(marks.every(([, ,width,load,time])=>width>=.25&&load>0&&load<=1&&time>0));
});

test('restarting, crashing, stopping or changing density never stitches strangers together',()=>{
  const rider=guest(1,false);
  const {run,draw,advance,marks,crowd}=slope(rider);
  advance();
  for(const interruption of [{crash:1},{stopped:true},{speed:0},{x:120}]){
    const before={...rider};
    Object.assign(rider,interruption);
    draw(run);
    Object.assign(rider,before);
    advance();
  }
  run.riders=[];
  draw(run);
  run.riders=[{...rider}];
  advance();
  assert.equal(marks.length,1);
  advance();
  assert.equal(marks.length,2);
  run.snowSession=2;
  advance();
  assert.equal(crowd.drawRange.count,0,'old banks cleared at the new snow depth');
  assert.equal(marks.length,2);
});

test('nearby moving traffic shares live spray and skips future snow on rewind',()=>{
  const {scene,run,advance,draw,marks,crowd}=slope(guest(1,true),guest(66,false),guest(96,true));
  const spray=snowSpray(scene,sun,false,false);
  const [, ,mist,chips]=scene.children;
  advance(spray.crossing);
  spray(run,2300,.033);
  assert.equal(marks.length,2,'only local grooves are recorded');
  assert.equal(mist.geometry.instanceCount,1,'only nearby spray is emitted');
  assert.ok(chips.visible);
  assert.equal(run.riders[0].snow,undefined,'presentation state must stay off the simulation');
  advance(spray.crossing);
  run.time=.1;
  run.rewinding=true;
  draw(run,spray.crossing);
  spray(run,2300,.033);
  assert.ok(!mist.visible&&!chips.visible);
  const p=crowd.attributes.position;
  assert.ok(p.getY(0)>0&&p.getY(8)>0);
  assert.ok(p.getY(16)===0&&p.getY(24)===0,'the last two cuts were undone together');
  run.rewinding=false;
  advance(spray.crossing);
  assert.equal(marks.length,4,'no gap is bridged on resume');
});

test('a full slope wraps the shared ring without uploading the full history',()=>{
  const {scene,advance,crowd,run,draw}=slope(...Array.from({length:32},(_,i)=>guest(i-16,i%2===0)));
  for(let i=0;i<70;i++)advance();
  assert.equal(scene.children.length,2);
  assert.equal(crowd.drawRange.count,crowd.index.count);
  for(const a of Object.values(crowd.attributes)){
    assert.ok(a.array.every(Number.isFinite));
    assert.equal(a.updateRanges.reduce((n,r)=>n+r.count,0),32*24*3);
  }
  run.time=0;run.rewinding=true;
  draw(run);
  assert.equal(crowd.drawRange.count,0);
});

test('nearby riders cannot evict the spray from the player’s edge',t=>{
  t.mock.method(Math,'random',()=>.5);
  for(const mobile of [false,true]){
    const count=crowd=>{
      const scene=new Scene(),spray=snowSpray(scene,sun,false,mobile);
      const run={...guest(0,true),time:0,turn:1,speed:18,course:{surface},free:true,
        powder:true,altitude:surface(0,-6),snow:{firm:0,loose:.92}};
      const other={...run,x:20,altitude:surface(20,-6)};
      for(let i=0;i<60;i++){
        run.time+=1/60;
        if(crowd&&i%3===0)for(let k=0;k<32;k++)spray.crossing(other,snow(20,-6));
        spray(run,snow(0,-6),1/60);
      }
      return scene.children.map(({geometry:g})=>{
        const attr=g.attributes.centre||g.attributes.position;
        let local=0;
        for(let i=0;i<(g.instanceCount??g.drawRange.count);i++)if(attr.getX(i)<10)local++;
        return local;
      });
    };
    const alone=count(false);
    assert.ok(alone[0]>5&&alone[1]>100);
    assert.deepEqual(count(true),alone);
  }
});

test('larger tumbling fragments come from soft snow and settle back out',t=>{
  t.mock.method(Math,'random',()=>.95);
  for(const powder of [false,true]){
    const scene=new Scene(),spray=snowSpray(scene,sun,false,false);
    const state={...guest(0,true),time:1,course:{surface},free:true,powder,altitude:surface(0,-6)};
    spray(state,snow(0,-6),.033);
    const ice=scene.children[1].geometry;
    assert.ok(ice.drawRange.count>0);
    assert.equal(ice.attributes.grain.getX(0)<0,powder);
    for(let i=0;i<20;i++)spray({...state,air:1},0,.033);
    assert.equal(ice.drawRange.count,0);
  }
});
