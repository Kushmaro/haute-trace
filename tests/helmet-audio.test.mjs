import test from 'node:test';
import assert from 'node:assert/strict';
import { MountainAudio } from '../dist/audio.js';

function rig() {
  const a = new MountainAudio(), hits = [];
  const param = () => ({ setTargetAtTime(v) { this.value = v; } });
  const layer = output => ({ output, gain:param(), filter:{frequency:param(), Q:param()} });
  a.ctx = { currentTime:0 };
  a.gusts = [layer('left'),layer('right')];
  a.snow = layer();
  a.edge = layer();
  a.wind = layer();
  a.pan = {pan:param()};
  a.play = (name, strength, side) => hits.push([name,side]);
  const tick = state => a.update({active:true, speed:18, helmet:true, ...state});
  return {a, hits, tick};
}

test('helmet audio loads the outside ski and exposes the inside ear to wind', () => {
  const {a,tick} = rig();
  tick({turn:0, edge:1.3, carve:true});
  const ski = a.pan.pan.value, scrape = a.edge.filter.frequency.value;
  assert.ok(ski < 0 && ski >= -1 && a.gusts[0].gain.value < a.gusts[1].gain.value);
  tick({edge:-1, carve:true});
  assert.equal(a.pan.pan.value, -ski);
  assert.ok(a.gusts[0].gain.value > a.gusts[1].gain.value);
  tick({edge:1, board:true, carve:true});
  assert.ok(a.pan.pan.value > ski && a.pan.pan.value < 0);
  assert.ok(a.edge.filter.frequency.value < scrape);
  tick({turn:0.5, edge:1, helmet:false});
  assert.equal(a.pan.pan.value, -0.26);
});

test('helmet wind builds in the air as the snow drops out, then quiets on lifts and pause', () => {
  const {a,tick} = rig();
  tick({air:2, helmet:false});
  const wind = a.gusts[0].gain.value;
  tick({air:2});
  assert.ok(a.gusts[0].gain.value > wind);
  assert.equal(a.edge.gain.value + a.snow.gain.value, 0);
  tick({ride:true});
  assert.ok(a.gusts[0].gain.value < wind);
  tick({active:false});
  assert.ok(a.gusts.every(g => g.gain.value === 0));
});

test('pole contacts alternate once per half stride, and stay silent off snow and out of helmet view', () => {
  const {tick,hits} = rig();
  const stride = {gait:'skate', stride:1, speed:3};
  for (const cadence of [0,1,2,3,4,5,6,0]) tick({...stride,cadence});
  assert.deepEqual(hits,[['pole','right'],['pole','left'],['pole','right']]);
  for(const state of [{air:1},{ride:true},{active:false},{stride:0},{helmet:false},{speed:0},{gait:''}])
    tick({...stride,cadence:4,...state});
  assert.equal(hits.length,3);
});

test('one boot drives a board forward once per stride, with a different climbing phase', () => {
  const {tick,hits} = rig();
  for(const gait of ['scoot','walk']){
    tick({});
    for (const cadence of [0,1,2,3,4,5,6]){
      tick({board:true, stride:1, speed:2, gait, cadence});
      if(cadence===2)assert.equal(hits.length,1);
    }
  }
  assert.deepEqual(hits,[['boot','right'],['boot','right']]);
});
