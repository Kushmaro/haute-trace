import test from 'node:test';
import assert from 'node:assert/strict';
import { gamepad } from '../dist/gamepad.js';

const pad=(axes=[],keys=[])=>({
  mapping:'standard',connected:true,axes,
  buttons:Array.from({length:17},(_,i)=>({pressed:keys.includes(i),value:+keys.includes(i)}))
});

test('disconnected pads, unsupported layouts and stick drift leave controls neutral',()=>{
  const rest=gamepad(null), active=pad([1,-1,1,1],[0,2,6,9]);
  assert.equal(rest.buttons,0);
  assert.ok(Object.values(rest.input).every(v=>!v));
  assert.deepEqual(gamepad({...active,connected:false}),rest);
  assert.deepEqual(gamepad({...active,mapping:''}),rest);
  const noise=pad([-.14,-.2,.3,.3]);
  noise.buttons[6].value=.09;
  assert.deepEqual(gamepad(noise),rest);
});

test('analog steering stays independent of right-stick tricks and trigger grabs',()=>{
  for(const [i,dir] of ['up','up-right','right','down-right','down','down-left','left','up-left'].entries()){
    const a=i*Math.PI/4, axes=[-.58,-.8,Math.sin(a),-Math.cos(a)];
    const t=gamepad(pad(axes,[0,4,10])).input;
    assert.ok(Math.abs(t.steer+.5)<1e-6&&t.jump&&t.tuck&&t.boost&&t.carve);
    assert.deepEqual([t.trick,t.trickDir,t.grabDir,t.railDir,t.tweak],[true,dir,'','',-1]);
    const rail=gamepad(pad(axes,[0,2])).input;
    assert.deepEqual([rail.grind,rail.railDir,rail.jump,rail.trick,rail.trickDir],[true,dir,true,false,'']);
    const g=gamepad(pad(axes,[5,6])).input;
    assert.deepEqual([g.trick,g.trickDir,g.grab,g.grabDir,g.tweak],[false,'',true,dir,1]);
  }
  for(const [keys,dir] of [[[6],'left'],[[7],'right'],[[6,7],'up']]){
    assert.equal(gamepad(pad([],keys)).input.grabDir,dir);
  }
  assert.equal(gamepad(pad([1,1])).input.steer,1);
  assert.ok(gamepad(pad([1,1])).input.brake);
  assert.ok(!gamepad(pad([0,-1],[1])).input.tuck);
});

test('D-pad glances leave steering, trick and recovery inputs alone',()=>{
  for(const [keys,glance] of [[[14],-1],[[15],1],[[14,15],0]]){
    const state=gamepad(pad([1,0,0,-1],keys));
    assert.equal(state.glance,glance);
    assert.equal(state.recover,false);
    assert.deepEqual(state.input,gamepad(pad([1,0,0,-1])).input);
  }
});

test('grind locks straight at rest and does not steal a trigger grab',()=>{
  const straight=gamepad(pad([],[2])).input;
  assert.ok(straight.grind&&!straight.railDir&&!straight.trick);
  const grab=gamepad(pad([0,0,1,0],[2,7])).input;
  assert.deepEqual([grab.grind,grab.railDir,grab.trickDir,grab.grabDir],[true,'','','right']);
});

test('camera, pause and recovery fire once per press, independently of held inputs',()=>{
  const face=pad([],[0,3,9,13]);
  const first=gamepad(face), held=gamepad(face,first.buttons);
  assert.ok(first.pause&&first.camera&&first.recover&&first.input.jump);
  assert.ok(!held.pause&&!held.camera&&!held.recover&&held.input.jump);
  const release=gamepad(pad([],[0,3,13]),held.buttons);
  const next=gamepad(face,release.buttons);
  assert.ok(next.pause&&!next.camera&&!next.recover);
});
