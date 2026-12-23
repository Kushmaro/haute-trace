import test from 'node:test';
import assert from 'node:assert/strict';
import { helmetLook } from '../dist/helmet-look.js';

function setup(){
  const handlers={},listen=(name,fn)=>handlers[name]=fn;
  const slope={
    clientWidth:360,clientHeight:780,
    addEventListener:listen,ownerDocument:{defaultView:{addEventListener:listen}},
    setPointerCapture:id=>slope.capture=id,hasPointerCapture:id=>slope.capture===id,
    releasePointerCapture:()=>slope.capture=null
  };
  slope.enabled=true;
  const look=helmetLook(slope,()=>slope.enabled);
  const pointer=(type,x,y,id=1,target=slope)=>handlers[type]({
    clientX:x,clientY:y,pointerId:id,button:0,target
  });
  return {slope,look,pointer,handlers};
}

test('only drags starting on open snow take capture and other fingers remain independent',()=>{
  const {slope,look,pointer}=setup();
  pointer('pointerdown',30,20,1,{matches:()=>false});
  assert.equal(slope.capture,undefined);
  pointer('pointerdown',160,300,2,{matches:()=>true});
  pointer('pointermove',300,50,2);
  pointer('pointerdown',320,400,3);
  pointer('pointermove',60,490,3);
  pointer('lostpointercapture',0,0,3);
  assert.equal(slope.capture,2);
  const {yaw,pitch}=look.update(.1);
  assert.ok(yaw>1&&pitch>.5);
  pointer('pointercancel',0,0,2);
  assert.ok(look.update(.5).yaw<.01);
});

test('glance and recenter ease independently of frame rate without using steering keys',()=>{
  const glance=fps=>{
    const {look,handlers}=setup();
    handlers.keydown({code:'ArrowRight'});
    handlers.keydown({code:'BracketRight',metaKey:true});
    assert.equal(look.update(1).yaw,0);
    handlers.keydown({code:'BracketLeft'});
    for(let i=0;i<fps;i++)look.update(1/fps);
    const held=look.update(0).yaw;
    handlers.keyup({code:'BracketLeft'});
    for(let i=0;i<fps/5;i++)look.update(1/fps);
    const returning=look.update(0).yaw;
    assert.ok(held<-1&&returning>held&&returning<0);
    return returning;
  };
  assert.ok(Math.abs(glance(30)-glance(120))<1e-10);
});

test('leaving the helmet view releases pending inputs and returns to neutral',()=>{
  const {slope,look,pointer,handlers}=setup();
  handlers.keydown({code:'BracketRight'});
  pointer('pointerdown',100,200);
  pointer('pointermove',-600,950);
  const {yaw,pitch}=look.update(1);
  assert.ok(yaw<0&&yaw>=-1.75&&pitch<0&&pitch>=-.8);
  slope.enabled=false;
  assert.deepEqual(look.update(0),{yaw:0,pitch:0});
  assert.equal(slope.capture,null);
  pointer('pointerdown',50,50);
  handlers.keydown({code:'BracketLeft'});
  slope.enabled=true;
  assert.equal(slope.capture,null);
  assert.equal(look.update(.2).yaw,0);
});
