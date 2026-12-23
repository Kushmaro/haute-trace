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

  test(sport+' · seated knees clear the cushion and boots stay on their own side', () => {
    const {rig,pose,equipment} = createRider(board);
    const rest = equipment.map(gear=>gear.position.clone());
    pose({sit:1});
    for (const {side,thigh,shin} of rig.limbs) {
      assert.ok(side*shin.position.x>0);
      assert.ok(side*thigh.position.x>0);
      assert.ok(thigh.position.y>.055 && thigh.position.z<-.36);
    }
    pose({});
    equipment.forEach((gear,i)=>assert.ok(gear.position.equals(rest[i])));
  });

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

test('picked pants, helmet and deck colours are painted on the model, defaults otherwise', async () => {
  const { LOOKS, outfit } = await import('../dist/rider.js');
  const { Color } = await import('../dist/vendor/three.module.js');
  const has=(rider,hex)=>{
    const want=new Color(hex);
    let found=false;
    rider.group.traverse(m=>{
      const c=m.geometry?.attributes.color;
      if(!c)return;
      for(let i=0;i<c.count&&!found;i++)
        found=Math.abs(c.getX(i)-want.r)<1e-3&&Math.abs(c.getY(i)-want.g)<1e-3&&Math.abs(c.getZ(i)-want.b)<1e-3;
    });
    return found;
  };
  for(const board of [false,true]){
    const look=outfit(board,{pants:4,helmet:3,deck:5});
    const rider=createRider(board,look.jacket,look);
    for(const part of ['pants','helmet','deck'])assert.ok(has(rider,look[part]),part+' on '+(board?'board':'skis'));
    const plain=createRider(board);
    assert.ok(!has(plain,LOOKS.pants[4])&&!has(plain,LOOKS.deck[5]),'defaults when nothing is picked');
  }
  assert.deepEqual(outfit(true,{pants:42,helmet:'x'}),outfit(true));
});
