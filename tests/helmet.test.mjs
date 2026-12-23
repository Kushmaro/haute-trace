import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from '../dist/vendor/three.module.js';
import { helmetEye, setEye } from '../dist/helmet.js';
import { lens, paceAt } from '../dist/speed.js';
import { makeCourse, Run } from '../dist/course.js';
import { FreeRide } from '../dist/resort.js';

function rider(board=false){
  const start={points:[[0,0],[0,-100]]};
  return new FreeRide({start,ground:()=>2200,nearest:()=>null,area:()=>start,houseAt:()=>false,lifts:[]},board);
}
const eye=(r,pitch=0,reduced=false)=>helmetEye(r,2200,0,pitch,lens(1,reduced?0:paceAt(r.speed),false).rise,reduced);

test('the helmet keeps the tips and horizon in view down a groomed slope',()=>{
  for(const board of [false,true])for(const speed of [0,14,32]){
    const r=rider(board);
    r.speed=speed;
    for(const angle of [0,-.2,-.48]){
      const e=eye(r,angle);
      const cam=new PerspectiveCamera(lens(1,paceAt(speed),false).fov,1.65,.08,14000);
      setEye(cam,e,null,0);
      cam.updateMatrixWorld();
      const length=board?.89:1;
      const tip=new Vector3(board?0:.19,2200+Math.sin(angle)*length+.08,-length*Math.cos(angle)).project(cam);
      assert.ok(tip.y<-.42&&tip.y>-1.02,JSON.stringify({speed,board,angle,tip}));
      const horizon=new Vector3(0,2200,-1000).project(cam);
      assert.ok(horizon.y>0&&horizon.y<1);
    }
  }
});

test('the rider looks into a turn, compresses on landing and holds the horizon in a flip',()=>{
  const run=rider(true);
  run.speed=15;
  const neutral=eye(run);
  run.edge=.85;
  const right=eye(run);
  assert.ok(right.x>neutral.x&&right.yaw>neutral.yaw);
  run.edge=0;
  run.air=2;
  const inFlight=eye(run);
  assert.ok(inFlight.y>neutral.y+1.9&&inFlight.pitch<neutral.pitch);
  run.flip=.5;run.spin=.72;run.cork=.82;
  assert.deepEqual(eye(run),inFlight);
  run.air=0;run.landing=1;
  assert.ok(eye(run).y<neutral.y-.2);
  run.landing=0;run.rebound=.9;
  assert.ok(eye(run).y>neutral.y);
});

test('reduced motion removes vibration, landing kick and side-to-side skating',()=>{
  const run=rider();
  Object.assign(run,{speed:15,stride:1,cadence:1,time:1,snow:{rough:.8}});
  const a=eye(run,-.38,true);
  run.time+=.1;run.cadence=3;run.landing=1;
  assert.deepEqual(eye(run,-.38,true),a);
  assert.notDeepEqual(eye(run,-.38,false),a);
});

test('a steep glance never flips the view or changes the direction of travel',()=>{
  for(const run of [rider(),new Run(makeCourse(0),false)]){
    const cam=new PerspectiveCamera(),heading=run.yaw;
    const e=eye(run,-1);
    setEye(cam,e,{yaw:1.75,pitch:-.8},.11);
    assert.ok(cam.rotation.x>-Math.PI/2&&cam.rotation.y<-1.7);
    assert.ok(cam.position.toArray().every(Number.isFinite));
    assert.equal(run.yaw,heading);
  }
});
