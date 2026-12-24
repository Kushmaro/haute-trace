import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../dist/vendor/three.module.js';
import { createRider } from '../dist/rider.js';
import { moves } from '../dist/freestyle.js';

for (const board of [false,true]) {
  const sport = board ? 'Snowboard' : 'Skis';

  test(sport+' · the legs absorb rollers while the bindings stay on the surface',()=>{
    const {pose,rig,equipment}=createRider(board);
    const height=state=>{
      pose({time:.7,speed:14,...state});
      for(const gear of equipment)assert.equal(gear.position.y,0);
      return rig.torso.position.y;
    };
    const level=height({});
    assert.ok(height({pump:1,lip:1})<level-.075);
    assert.ok(height({pump:1})>level+.03);
  });

  test(sport+' · the wrists follow through after impact and rewind to exactly the same point',()=>{
    const {pose,rig}=createRider(board);
    const wrist=touchdownAge=>{
      pose({speed:15,landing:.8,impact:1,touchdownAge});
      return rig.limbs[1].glove.position.clone();
    };
    const early=wrist(.10);
    assert.ok(early.distanceTo(wrist(.23))>.12);
    assert.ok(wrist(.10).distanceTo(early)<1e-8);
    assert.ok(wrist(.67).distanceTo(wrist(undefined))<1e-8);
  });

  test(sport+' · load, pop, retract, spot, absorb and recover without stretching the limbs', () => {
    const {pose,rig,equipment} = createRider(board);
    const frame = state => {
      pose({speed:15,...state});
      for (const {thigh,shin,sleeve,glove} of rig.limbs) {
        assert.ok(thigh.scale.y<=.449 && shin.scale.y<=.449);
        assert.ok(sleeve.scale.y<=.351 && glove.scale.y<=.351);
      }
      return rig.torso.position.y-equipment[0].position.y;
    };
    const loaded=frame({charge:1,wind:1}), wound=rig.torso.rotation.y;
    const release=frame({charge:1,wind:1,air:.01,pop:1});
    assert.ok(Math.abs(loaded-release)<.01,'retain the preload through liftoff');
    const pop=frame({air:.2,pop:1}), tucked=frame({air:2,trickDir:'right'});
    assert.ok(pop>loaded+.2 && pop>tucked+.25 && wound>rig.torso.rotation.y+.5);
    const spot=frame({air:.35,spot:1});
    const hand=rig.limbs[0].glove.position.clone();
    frame({spot:1});
    assert.ok(hand.distanceTo(rig.limbs[0].glove.position)<.01,'keep arms out through touchdown');
    const low=frame({landing:1});
    assert.ok(spot>tucked+.2 && low<spot-.2 && frame({rebound:1})>low+.25);
    assert.ok(equipment.every(g=>g.position.y===0));
  });

  test(sport+' · a full tweak rotates the equipment without losing the handhold', () => {
    const {pose,rig,group} = createRider(board);
    for (const grabDir of Object.keys(moves)) {
      const front=grabDir.startsWith('up'), rear=grabDir.startsWith('down');
      const i=board && (front||rear) ? +rear : +grabDir.endsWith('right');
      const {glove}=rig.limbs[i];
      const gear=rig.limbs[!board && grabDir.startsWith('up-') ? 1-i : i].gear;
      const at = tweak => {
        pose({air:2,grabDir,grab:1,tweak});
        group.updateMatrixWorld(true);
        return gear.worldToLocal(glove.position.clone());
      };
      const held=at(0), yaw=gear.rotation.y;
      for (const side of [-1,1]) {
        assert.ok(held.distanceTo(at(side))<.01,grabDir);
        assert.ok(side*(gear.rotation.y-yaw)>.25,grabDir);
      }
    }
  });

  test(sport+' · slides stay flat, presses lift the free end and switch looks downhill', () => {
    const {pose,rig,equipment,group} = createRider(board);
    for (const side of [-1,1]) {
      pose({grind:1,slide:side,balance:side,turn:1,brake:1});
      assert.ok(equipment.every(g=>g.position.y===0 && g.rotation.z===0 && g.rotation.y===0));
      pose({grind:1,press:side});
      assert.ok(equipment.every(g=>g.position.y>0 && side*g.rotation.x<0));
      assert.ok(side*rig.torso.position.z<0);
    }
    pose({switchStance:true});
    group.rotation.y=Math.PI;
    group.updateMatrixWorld(true);
    assert.ok(new Vector3(0,0,-1).transformDirection(rig.head.matrixWorld).z<-.5);
  });
}
