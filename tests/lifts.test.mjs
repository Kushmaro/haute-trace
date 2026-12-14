import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from '../dist/vendor/three.module.js';
import { makeScenery } from '../dist/scenery.js';
import { buildLifts, prepareLifts } from '../dist/lifts.js';

test('lift travel uses horizontal distance through each bend and duplicate vertex', () => {
  const lift = {type:'chair_lift', points:[[10, 5], [10, -95], [10, -95], [310, -95]]};
  prepareLifts({lifts:[lift], ground: (x,z) => 1800 + .2*x - .1*z});
  assert.equal(lift.length, 400);
  for (const [t,x,z] of [[0,10,5], [.25,10,-95], [.5,110,-95], [1,310,-95]]) {
    const p = lift.at(t);
    assert.deepEqual([p.x,p.z], [x,z]);
    assert.ok(Number.isFinite(p.y));
  }
  assert.equal(lift.at(0).yaw, 0);
  assert.equal(lift.at(.25).yaw, Math.PI/4);
  assert.equal(lift.at(1).yaw, Math.PI/2);
});

test('only Perce-Neige passes below the ridge between the two stations', () => {
  const [tunnel, surface] = ['Funiculaire Perce-Neige', "Funiculaire Les Arcs' Express"]
    .map(name => ({type:'funicular', name, points:[[0,0],[1000,0]]}));
  const ground = x => 2100 + .25*x + 80*Math.sin(Math.PI*x/1000);
  prepareLifts({ground, lifts:[tunnel, surface]});
  for (const t of [0,1]) assert.deepEqual(tunnel.at(t), surface.at(t));
  assert.equal(tunnel.underground, true);
  assert.equal(surface.underground, false);
  assert.ok(tunnel.at(.5).y < ground(500)-70);
  assert.ok(surface.at(.5).y > ground(500));
});

test('both ends stay at boarding height and aerial spans clear convex terrain', () => {
  const ground = x => 1800 + .4*x + 24*Math.exp(-((x-130)**2)/400);
  const lift = {type:'gondola', points:[[0,0],[360,0]]};
  prepareLifts({ground, lifts:[lift]});
  for (let i=0; i<=360; i++) {
    const {x,y,z} = lift.at(i/360);
    const clearance = y - ground(x,z);
    assert.ok(clearance >= 2.6, `Clearance at ${i}m was ${clearance}`);
    if (i===0 || i===360) assert.ok(clearance < 3);
  }
});

test('chair and gondola vehicles follow the occupied lane through the last tower', t => {
  globalThis.document = {createElement: () => ({ getContext: () => ({ fillText() {}, fillRect() {} }) })};
  t.after(() => { delete globalThis.document; });
  const models = makeScenery();
  for (const type of ['chair_lift','gondola']) {
    const lift = {type, name:'Test', points:[[20,80],[30,-100],[40,-300]]};
    const world = prepareLifts({lifts:[lift], ground:(x,z) => 2100-.3*z});
    const scene = new Group();
    const update = buildLifts(world, scene, models);
    for (const fraction of [0,.5,1]) {
      const p = lift.at(fraction);
      update({...p, time:30*fraction, board:fraction>0, ride:{lift,t:fraction}});
      const vehicles = scene.children.find(o => o.isInstancedMesh && o.visible && o.count>2 && o.geometry!==models.pylon);
      const data = vehicles.instanceMatrix.array;
      assert.ok(data.every(Number.isFinite));
      const centerY = data[13] - (type==='gondola'?2.9:0);
      assert.ok(Math.hypot(data[12]-p.x,centerY-p.y,data[14]-p.z) < .001);
    }
    update({x:9000,z:9000,time:100,ride:null});
    assert.ok(scene.children.every(o => !o.visible || o.geometry.drawRange.count===0));
  }
});
