import test from 'node:test';
import assert from 'node:assert/strict';
import { Triangle, Vector3 } from '../dist/vendor/three.module.js';
import { createRider } from '../dist/rider.js';
import { moves } from '../dist/freestyle.js';

// Measure against the actual faceted riding surface, including rocker at the tips.
function distanceToDeck(gear, point) {
  const vertices = gear.geometry.attributes.position;
  const triangle = new Triangle(), nearest = new Vector3();
  let distance = Infinity;
  for (let i=0; i<vertices.count; i+=3) {
    triangle.setFromAttributeAndIndices(vertices,i,i+1,i+2);
    triangle.closestPointToPoint(point,nearest);
    distance = Math.min(distance,point.distanceTo(nearest));
  }
  return distance;
}

for (const board of [false,true]) {
  const sport = board ? 'Snowboard' : 'Skis';

  test(sport+' · each grab reaches the correct edge, tip or tail', () => {
    const {group,pose,equipment} = createRider(board);
    assert.equal(equipment.length,board?1:2);
    const angles = new Set();
    for (const grabDir of Object.keys(moves)) {
      pose({air:2, speed:30, grabDir, grab:1});
      group.updateMatrixWorld(true);
      angles.add(equipment.map(o=>o.rotation.toArray().join()).join());
      const contacts = [];
      for (const hand of ['Left','Right']) {
        const glove = group.getObjectByName(hand+' glove');
        assert.ok(glove.scale.y<.38, 'Forearm stretched during '+grabDir);
        for (const gear of equipment) {
          const p = gear.worldToLocal(glove.position.clone());
          if (distanceToDeck(gear,p)<.075) contacts.push({hand,gear,p});
        }
      }
      assert.equal(contacts.length, !board && ['up','down'].includes(grabDir) ? 2 : 1,grabDir);
      for (const {hand,gear,p} of contacts) {
        if (grabDir.startsWith('up')) assert.ok(p.z<-.4,grabDir);
        if (grabDir.startsWith('down')) assert.ok(p.z>.1,grabDir);
        if (board && grabDir.endsWith('left')) assert.ok(p.x<-.1,grabDir);
        if (board && grabDir.endsWith('right')) assert.ok(p.x>.1,grabDir);
        if (!board) assert.equal(gear.name.startsWith(hand), !grabDir.startsWith('up-'),grabDir);
      }
    }
    assert.equal(angles.size,8);
  });

  test(sport+' · fast carves, tucks and partial air tricks keep finite transforms', () => {
    const {group,pose,equipment} = createRider(board);
    const torso = group.children[0], upright = torso.position.y;
    pose({speed:35,tuck:1});
    assert.ok(torso.position.y<upright-.2);
    for (const turn of [-1,1]) {
      pose({speed:35,turn});
      assert.ok(torso.position.x*turn>.28);
      assert.ok(equipment.every(o=>o.rotation.z*turn<-.4));
    }
    for (const trickDir of Object.keys(moves)) for (const grab of [0,.5,1]) {
      pose({air:1, speed:30, trickDir, grabDir:trickDir, grab});
      group.updateMatrixWorld(true);
      group.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
    }
  });
}

test('Snowboard · riding straight, the board points along the track; braking turns it across', () => {
  const {pose,equipment:[deck]} = createRider(true);
  pose({speed:20,time:1});
  assert.ok(Math.abs(deck.rotation.y)<1e-9,'straight board, not '+deck.rotation.y);
  pose({speed:20,time:1,brake:1});
  assert.ok(deck.rotation.y<-.4);
});
