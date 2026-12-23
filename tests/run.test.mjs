import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCourse, Run, trails } from '../dist/course.js';
import { playback, record } from '../dist/ghost.js';

const dt = 1 / 60;

test('ghost samples at 10 Hz and interpolates the same pose across frame rates', () => {
  const course = { center: s => s / 2 };
  for (const fps of [30, 60, 120]) {
    const samples = [];
    for (let frame = 0; frame <= fps; frame++) {
      const time = frame / fps;
      record(samples, { time, s: 20*time, offset: -2*time, turn: -.5, tuck: .7,
        air: 2*time, spin: time, flip: -time });
    }
    assert.equal(samples.length, 11);
    assert.deepEqual(samples[5], [100, -10, -50, 70, 10, 50, -50]);
    assert.deepEqual(playback(samples, .25, course), {
      time: .25, s: 5, x: 2, turn: -.5, tuck: .7, air: .5,
      spin: .25, flip: -.25, yaw: Math.atan(.5 - .38), speed: 20,
    });
    assert.equal(playback(samples, 1, course), null);
    assert.equal(playback(samples, 2, course), null);
  }
});

test('ghost waits for two samples and never unwinds completed tricks', () => {
  const course = makeCourse(0);
  const samples = [[0, 0, 0, 0, 1, 100, -100]];
  assert.equal(playback(samples, 0, course), null);
  samples.push([20, 0, 0, 0, 0, 0, 0]);
  const pose = playback(samples, .05, course);
  assert.equal(pose.spin, 0);
  assert.equal(pose.flip, 0);
});

test('a ghost rides out a 540 switch without rewinding through the landing',()=>{
  const course=makeCourse(0),samples=[];
  const run={time:0,s:5,offset:0,turn:0,tuck:0,air:.1,spin:1.5,flip:0};
  record(samples,run);
  record(samples,{...run,time:.1,s:7,air:0,spin:0,switchStance:true});
  assert.equal(playback(samples,.05,course).spin,.5);
});

test('each trail regenerates the same gates, ramps and hazards', () => {
  for (const index of trails.keys()) {
    const a = makeCourse(index), b = makeCourse(index);
    for (const key of ['gates', 'ramps', 'objects']) assert.deepEqual(a[key], b[key]);
  }
});

for (const board of [false, true]) {
  const rider = board ? 'Snowboard' : 'Skis';
  for (const [index, trail] of trails.entries()) {
    test(`${rider} · ${trail.name} · every gate is reachable in one run`, () => {
      const course = makeCourse(index);
      const events = [];
      const run = new Run(course, board, event => events.push(event));
      for (let frame = 0; frame < 180 / dt && !run.finished; frame++) {
        const gate = course.gates[run.nextGate];
        const target = gate ? gate.x - course.center(gate.s) : 0;
        const error = target - run.offset;
        const steer = run.air || Math.abs(error) < .2 ? 0 : Math.sign(error);
        run.step(dt, { steer, tuck: true });
      }
      assert.ok(run.finished);
      assert.equal(run.s, course.length);
      assert.equal(run.falls, 0);
      assert.equal(run.hits, course.gates.length);
      assert.ok(run.bonus > 0);
      const points = course.gates.reduce((sum, _, i) => sum + 100 * Math.min(i + 1, 5), 0);
      assert.equal(run.score, points + run.bonus);
      const finalTime = run.time;
      run.step(dt, { steer: 1 });
      assert.equal(run.time, finalTime);
      assert.equal(events.filter(e => e === 'finish').length, 1);
    });
  }

  test(`${rider} · charged jump combines spin, flip and grab on landing`, () => {
    const events = [];
    const run = new Run(makeCourse(0), board, (event, text) => events.push([event, text]));
    for (let i = 0; i < 40; i++) run.step(dt, { jump: true, tuck: true });
    assert.equal(run.air, 0);
    run.step(dt, {});
    assert.ok(run.air > 0);
    for (let i = 0; i < 120 && run.air; i++) run.step(dt, { steer: 1, flip: 1, grab: true });
    assert.equal(run.air, 0);
    assert.equal(run.falls, 0);
    assert.equal(run.score, 1350);
    assert.deepEqual(events.map(([event]) => event), ['jump', 'trick']);
    assert.match(events[1][1], board ? /360.*Backflip.*Indy/ : /360.*Backflip.*Safety/);
  });

  test(`${rider} · steering into the forest causes one fall and automatic recovery`, () => {
    const run = new Run(makeCourse(3), board);
    for (let i = 0; i < 600 && !run.crash; i++) run.step(dt, { steer: 1 });
    assert.ok(run.crash > 0);
    for (let i = 0; i < 120; i++) run.step(dt, {});
    assert.equal(run.falls, 1);
    assert.equal(run.crash, 0);
    assert.equal(run.x, run.course.center(run.s));
    assert.ok(run.speed > 0);
  });

  test(`${rider} · brake overrides tuck and release resumes motion`, () => {
    const run = new Run(makeCourse(0), board);
    for (let i = 0; i < 60; i++) run.step(dt, { brake: true, tuck: true });
    assert.equal(run.speed, 0);
    const stoppedAt = run.s;
    for (let i=0; i<150; i++) run.step(dt, {brake:true,jump:i<40,grab:true});
    assert.equal(run.score, 0);
    assert.equal(run.air, 0);
    run.step(dt, { brake: true });
    assert.equal(run.s, stoppedAt);
    run.step(dt, {});
    assert.ok(run.s > stoppedAt);
  });
}
