import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from '../dist/vendor/three.module.js';
import { makeCourse, trails } from '../dist/course.js';
import { buildMountain } from '../dist/mountain.js';

// Only the snow and finish textures need a canvas. Use real Three.js scene objects.
globalThis.document = {
  createElement(tag) {
    assert.equal(tag, 'canvas');
    return { getContext: () => ({ fillRect() {}, fillText() {} }) };
  }
};
test.after(() => { delete globalThis.document; });

for (const [index, trail] of trails.entries()) {
  test(`${trail.name} · terrain and moving lifts cover the whole descent`, () => {
    const world = new Group();
    const update = buildMountain(makeCourse(index), world);
    const chunks = world.children.filter(o => o.isGroup);
    const cables = world.children.find(o => o.isLineSegments).geometry;
    cables.computeBoundingBox();
    assert.ok(cables.boundingBox.max.z >= 0 && cables.boundingBox.min.z <= -trail.length);

    world.updateMatrixWorld(true);
    world.traverse(o => {
      assert.ok(o.matrixWorld.elements.every(Number.isFinite));
      if (o.isInstancedMesh) assert.ok(o.instanceMatrix.array.every(Number.isFinite));
      if (o.geometry) for (const [key, attr] of Object.entries(o.geometry.attributes)) {
        assert.ok(attr.array.every(Number.isFinite), `Invalid ${key} in ${o.type}`);
      }
    });

    let previousChunks, previousCabins;
    for (const fraction of [0, .5, 1]) {
      update(fraction * trail.length, fraction * 100);
      const visible = chunks.filter(o => o.visible);
      assert.ok(visible.some(chunk => {
        const terrain = chunk.children.find(o => o.receiveShadow && !o.isInstancedMesh).geometry;
        terrain.computeBoundingBox();
        const z = -fraction * trail.length;
        return terrain.boundingBox.min.z <= z && z <= terrain.boundingBox.max.z;
      }), 'Visible terrain must extend under the rider');
      const ids = visible.map(o => o.id);
      assert.notDeepEqual(ids, previousChunks);
      previousChunks = ids;

      const cabins = world.children.find(o => o.isInstancedMesh && o.instanceMatrix.version > 0);
      assert.ok(cabins?.count > 0);
      assert.ok(cabins.instanceMatrix.array.every(Number.isFinite));
      assert.notDeepEqual(cabins.instanceMatrix.array, previousCabins);
      previousCabins = cabins.instanceMatrix.array.slice();
    }
  });
}
