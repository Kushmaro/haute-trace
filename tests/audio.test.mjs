import test from 'node:test';
import assert from 'node:assert/strict';
import { MountainAudio } from '../dist/audio.js';

// Keep the last automation target and the peak of each one-shot envelope.
function rig() {
  const audio = new MountainAudio(), levels = [];
  const param = () => ({
    setTargetAtTime(value) { this.value = value; }, setValueAtTime() {}, exponentialRampToValueAtTime() {},
    linearRampToValueAtTime(value) { levels.push(value); }
  });
  const node = () => ({ gain:param(), frequency:param(), Q:param(), pan:param(),
    connect: output => output, start() {}, stop() {} });
  audio.ctx = { currentTime:0, state:'running', createGain:node, createBiquadFilter:node,
    createBufferSource:node, createOscillator:node };
  audio.noise = { duration:7 };
  audio.master = node();
  audio.pan = node();
  audio.voices = new Set();
  audio.gusts = [audio.layer(audio.master), audio.layer(audio.master)];
  audio.wind = audio.layer(audio.master);
  audio.snow = audio.layer(audio.pan);
  audio.edge = audio.layer(audio.pan);
  return { audio, levels };
}

test('grind contact rings once, responds to speed and balance, then gives way to snow', () => {
  const { audio, levels } = rig();
  const run = { active:true, speed:10 };
  audio.update(run);
  const snow = audio.edge.filter.frequency.value;
  audio.update({ ...run, grind:'rail', slide:1 });
  const strike = levels.length, rail = audio.edge.filter.frequency.value;
  assert.ok(strike && audio.pan.pan.value<0);
  audio.update({ ...run, grind:'rail', speed:20, slide:-1, balance:0.6 });
  assert.equal(levels.length, strike);
  assert.ok(audio.edge.filter.frequency.value>rail && audio.pan.pan.value>0);
  audio.update({ ...run, grind:'box' });
  assert.ok(levels.length>strike && audio.edge.filter.frequency.value<rail);
  audio.update({ ...run, grind:'box', air:0.1 });
  assert.equal(audio.edge.gain.value, 0);
  assert.equal(audio.snow.gain.value, 0);
  audio.update(run);
  assert.equal(audio.edge.filter.frequency.value, snow);
  assert.equal(audio.edge.filter.Q.value, 0.65);
  audio.update({ ...run, grind:'rail' });
  audio.update({ active:false });
  assert.equal(audio.edge.gain.value, 0);
  assert.equal(audio.snow.gain.value, 0);
});

test('landing impact scales the thump independently of the score chime', () => {
  const { audio, levels } = rig();
  audio.play('land', 0);
  const light = levels.splice(0);
  audio.play('land', 1);
  assert.ok(light.length && light.every((level, i) => levels[i]>level));
  levels.length = 0;
  audio.play('trick');
  assert.equal(levels.length, 3);
  audio.mute(true);
  audio.update({ active:true, speed:12, grind:'rail' });
  audio.play('jump');
  assert.equal(levels.length, 3);
});

for (const gap of ['pause', 'mute', 'stalled frame']) {
  test('terrace music skips missed beats after a long ' + gap, () => {
    const { audio } = rig(), starts = [];
    audio.tone = (output, hz, end, volume, duration, at) => starts.push(at);
    audio.hat = (output, at) => starts.push(at);

    const ride = { active: true, speed: 0, party: 1 };
    audio.update(ride);
    assert.equal(starts.length, 3);
    starts.length = 0;
    if (gap === 'pause') audio.update({ active: false });
    if (gap === 'mute') audio.mute(true);
    audio.ctx.currentTime = 60;
    if (gap === 'mute') audio.mute(false);
    audio.update(ride);
    audio.update(ride);
    assert.equal(starts.length, 3);
    assert.ok(starts.every(at => at >= 60));
    audio.ctx.currentTime += 60 / 126;
    audio.update(ride);
    assert.equal(starts.length, 6);
  });
}
