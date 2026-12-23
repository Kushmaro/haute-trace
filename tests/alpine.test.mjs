import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../dist/vendor/three.module.js';
import { reliefShadows } from '../dist/alpine.js';
import { groomingMask } from '../dist/terrain.js';

test('grooming fades at a folded or stretched trail junction', () => {
  const mask = along => Array.from(groomingMask([
    0, 0, 1, 0,   4, 0, 1, 0,
    0, -4, 1, 0,  4, along, 1, 0
  ], [0, 2, 1, 1, 2, 3], 4));
  assert.deepEqual(mask(-4), [1, 1, 1, 1]);
  assert.deepEqual(mask(4), [1, 0, 0, 0]);
  assert.deepEqual(mask(-200), [1, 0, 0, 0]);
});

for (const [resort, sun, x, z] of [
  ['Tignes', new Vector3(-64, 42, -32), 40, 20],
  ['Les Arcs', new Vector3(22, 8.6, -88), -20, 80]
]) {
  test(`${resort} · a ridge shades the ground away from the sun`, () => {
    const world = { ground: (x, z) => x === 0 && z === 0 ? 200 : 0 };
    const shade = reliefShadows(world, sun);
    assert.equal(shade(x, z, 0), 1);
    assert.equal(shade(-x, -z, 0), 0);
    assert.equal(shade(x, z, 210), 0);
  });
}
