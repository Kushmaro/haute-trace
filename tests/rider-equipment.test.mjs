import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MeshLambertMaterial, Vector3 } from '../dist/vendor/three.module.js';
import { kit, readGLB } from '../dist/kit.js';
import { createRider } from '../dist/rider.js';
import { deckPoint } from '../dist/body.js';

for(const kind of ['rider_board','rider_ski']){
  const glb=readFileSync(new URL('../dist/models/'+kind+'.glb',import.meta.url));
  const {meshes,joints}=readGLB(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length));
  Object.assign(kit.meshes,meshes);
  kit.joints[kind]=joints;
  kit.materials[kind]=kit.materials[kind+'_jacket']=new MeshLambertMaterial();
}
kit.ready=true;

for(const board of [false,true])test((board?'Board':'Skis')+' · pack settles against the straps and hood moves with speed at each detail level',()=>{
  const {group,pose,rig}=createRider(board);
  const meshes=[];
  group.traverse(o=>{if(o.isSkinnedMesh&&o.geometry.groups.length)meshes.push(o);});
  assert.equal(meshes.length,3);
  for(const mesh of meshes){
    const {skinIndex:index,skinWeight:w}=mesh.geometry.attributes;
    const last=mesh.skeleton.bones.length-1;
    let pack,hood;
    for(let i=0;i<index.count;i++){
      assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<1e-5);
      if(w.getY(i)<.9)continue;
      if(index.getY(i)===last)hood=i;
      if(index.getY(i)===last-1)pack=i;
    }
    assert.ok(pack>=0&&hood>=0);
    const chest=(i,state)=>{
      pose(state);
      rig.torso.updateMatrix();
      return mesh.getVertexPosition(i,new Vector3()).applyMatrix4(rig.torso.matrix.clone().invert());
    };
    const settle=t=>chest(pack,{speed:19,touchdownAge:t,impact:1});
    const rest=settle(0),hit=settle(.047);
    assert.ok(hit.y<rest.y-.021&&hit.distanceTo(rest)<.036);
    assert.ok(settle(.155).y>rest.y);
    assert.ok(settle(.72).distanceTo(rest)<1e-6);
    assert.deepEqual(settle(.047),hit);
    const still=chest(hood,{speed:0});
    assert.ok(chest(hood,{speed:26}).y>still.y+.009);
    assert.ok(chest(hood,{speed:26,reduced:true}).distanceTo(still)<1e-6);
  }
});

test('torsion, ollie pressure and landing flex affect the board ends and leave the inserts rigid',()=>{
  const {pose,equipment:[deck]}=createRider(true);
  function height(state,z,x=0){
    pose(state);
    const p=new Vector3(x,0,z);
    deckPoint(deck,p);
    return p.y;
  }
  for(const goofy of [false,true])for(const reversed of [false,true]){
    const turn={turn:1,flex:1,speed:20,goofy,reversed};
    const diff=z=>height(turn,z,.13)-height(turn,z,-.13);
    assert.ok(diff(-.82)*diff(.80)<-.00006);
    assert.ok(diff(-.82)*(goofy?-1:1)>0);
    const pop={popFoot:-1,pop:1,air:.1,reversed,goofy};
    assert.ok(height(pop,reversed?-.82:.8)>.015);
    for(const state of [turn,pop,{impact:1,touchdownAge:.03}]){
      for(const z of [-.29,.29])assert.equal(height(state,z,.12),0);
    }
  }
  const shock=t=>height({impact:1,touchdownAge:t},-.82);
  assert.ok(shock(.03)>.015&&shock(.09)<0&&shock(.32)===0);
  assert.ok(Math.abs(shock(.15))<shock(.03)*.25);
});
