import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../dist/vendor/three.module.js';
import { reliefShadows } from '../dist/alpine.js';
import { driftHeight, groomingMask, terrainTile } from '../dist/terrain.js';
import { SNOW } from '../dist/parks.js';

test('powder banks meet across tiles and stay off packed snow, water and cliffs', () => {
  const world = {
    ground: x => 2400 + Math.max(0, x - 280) * 2,
    snow: x => x >= 20 && x < 80 ? 0 : SNOW.depth,
    water: x => x > 200 && x < 240,
    nearest: () => null, area: () => null
  };
  const tile = left => terrainTile(world, () => 0, left, 0, 4).attributes.drift.array;
  const east = tile(0), west = tile(-400);
  for (let i = 0; i < 101; i++) {
    const row = i * 101;
    assert.ok(east[row] > 0);
    assert.equal(west[row + 100], east[row]);
    assert.equal(east[row + 10], 0);
    assert.equal(east[row + 55], 0);
    assert.equal(east[row + 90], 0);
  }
  const bank = east.slice(25, 50);
  assert.ok(Math.min(...bank) > 0 && Math.max(...bank) - Math.min(...bank) > .2);
});

test('drift heights follow both terrain triangles through a non-planar cell', () => {
  const field = [.1, .2, .4, .1];
  assert.ok(Math.abs(driftHeight(field, .25, .25) - .2) < 1e-6);
  assert.ok(Math.abs(driftHeight(field, .75, .75) - .2) < 1e-6);
  assert.ok(Math.abs(driftHeight(field, .25, .75) - .35) < 1e-6);
});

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
    const ridge=resort==='Tignes'?12000:0;
    const world = { columns:resort==='Tignes'?1201:901, ground: (x, z) => x === ridge && z === 0 ? 200 : 0 };
    const shade = reliefShadows(world, sun);
    assert.equal(shade(ridge+x, z, 0), 1);
    assert.equal(shade(ridge-x, -z, 0), 0);
    assert.equal(shade(ridge+x, z, 210), 0);
  });
}
