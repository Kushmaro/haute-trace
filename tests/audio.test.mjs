import test from 'node:test';
import assert from 'node:assert/strict';
import { MountainAudio } from '../dist/audio.js';

for (const gap of ['pause', 'mute', 'stalled frame']) {
  test('terrace music skips missed beats after a long ' + gap, () => {
    const audio = new MountainAudio(), starts = [];
    const param = { setTargetAtTime() {} };
    const node = () => ({ gain: param, frequency: param, connect: output => output });
    const layer = { gain: param, filter: node() };
    audio.ctx = { currentTime: 0, createGain: node, createBiquadFilter: node };
    audio.master = node();
    audio.voices = new Set();
    audio.wind = audio.snow = audio.edge = layer;
    audio.gusts = [layer, layer];
    audio.pan = { pan: param };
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
