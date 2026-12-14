import test from 'node:test';
import assert from 'node:assert/strict';
import { blend, snapshot, cleanCode, cleanName } from '../dist/net.js';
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
