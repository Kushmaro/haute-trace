import test from 'node:test';
import assert from 'node:assert/strict';
import { Raycaster, Scene, Vector3 } from '../dist/vendor/three.module.js';
import { tracks } from '../dist/view.js';

test('powder tracks follow each side of a drift above the riding surface', () => {
  const scene = new Scene(), bank = (x,z) => .32 + .1*x + .18*z;
  const trail = tracks(scene, bank);
  const run = {board:false, powder:true, speed:14, x:0, z:0, course:{surface:() => 1500}};
  trail(run);
  trail({...run,z:-1});
  const pos = scene.children[0].geometry.attributes.position;
  for (let i=0; i<8; i++) {
    assert.ok(Math.abs(pos.getY(i) - 1500.03 - bank(pos.getX(i),pos.getZ(i))) < .001);
  }
});

for (const board of [false,true]) {
  test((board?'Snowboard':'Skis')+' · both halves of each track are visible from above', () => {
    const scene = new Scene(), trail = tracks(scene);
    const run = {board,speed:14,x:0,z:0,course:{ground:(x,z)=>z*.25}};
    trail(run);
    trail({...run,z:-1});

    // Sample both triangles away from their shared diagonal.
    for (const x of board?[0]:[-.13,.13]) for (const z of [-.25,-.75]) {
      const ray = new Raycaster(new Vector3(x,1,z),new Vector3(0,-1,0));
      const hits = ray.intersectObjects(scene.children);
      assert.equal(hits.length,1);
      assert.ok(hits[0].face.normal.y>0);
    }
  });
}

test('turns and changes of edge pressure leave continuous grooves', () => {
  const scene=new Scene(), trail=tracks(scene);
  const run={board:false,speed:14,x:0,z:0,course:{ground:(x,z)=>z*.25}};
  trail(run);
  trail({...run,z:-1});
  trail({...run,x:.6,z:-1.9,slip:.25});
  const {array}=scene.children[0].geometry.attributes.position;
  for(const start of [0,12]){
    assert.deepEqual(array.slice(start+6,start+12),array.slice(start+24,start+30));
  }
});
