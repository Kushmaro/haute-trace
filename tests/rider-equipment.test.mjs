import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DoubleSide, Mesh, MeshLambertMaterial, Raycaster, Vector3 } from '../dist/vendor/three.module.js';
import { kit, readGLB } from '../dist/kit.js';
import { createRider } from '../dist/rider.js';
import { createBody, deckPoint } from '../dist/body.js';
import { moves } from '../dist/freestyle.js';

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

test('both footbeds sit on the snowboard and support the boot soles across their width',()=>{
  const deck=new Mesh(kit.meshes.rider_board.geometry,new MeshLambertMaterial({side:DoubleSide}));
  // Probe through the base, footbed, and sole in Blender bind space. At a
  // sound contact one enters the next solid before leaving the previous one.
  for(const z of [-.29,.29])for(const x of [-.08,-.04,.001,.04,.08]){
    const ray=new Raycaster(new Vector3(x,0,z),new Vector3(0,1,0),0,.05);
    const hits=ray.intersectObject(deck);
    assert.ok(hits.length>=5);
    let inside=0;
    for(const hit of hits){
      inside+=hit.face.normal.y<0?1:-1;
      assert.ok(inside>0,`gap at (${x},${z}) and height ${hit.point.y}`);
    }
  }
});

for(const kind of ['rider_board','rider_ski'])test(kind+' · each shell sleeve ends inside the gauntlet and clear of the palm',()=>{
  const {position,skinIndex}=kit.meshes[kind].geometry.attributes;
  const joints=kit.joints[kind];
  const rest=createRider(false,0,{simple:true}).rig.limbs;
  for(const [i,{sleeve,glove}] of rest.entries()){
    const s=i?'R':'L',axis=sleeve.position.clone().sub(glove.position).normalize();
    let hem=Infinity,cuff=-Infinity;
    for(let j=0;j<position.count;j++){
      const bone=joints[skinIndex.getX(j)];
      if(bone!=='fore'+s&&bone!=='hand'+s)continue;
      const d=new Vector3().fromBufferAttribute(position,j).sub(glove.position).dot(axis);
      if(bone==='fore'+s)hem=Math.min(hem,d);
      else cuff=Math.max(cuff,d);
    }
    assert.ok(hem>.075&&cuff-hem>.02,`${s} sleeve ${hem}, gauntlet ${cuff}`);
  }
});

test('mittens open on approach and hook under the held edge on all three decks',()=>{
  const {group,pose,rig}=createRider(true);
  const mesh=group.getObjectByProperty('isSkinnedMesh',true);
  const {skinIndex:index,skinWeight:w}=mesh.geometry.attributes;
  const fingers=['handL','handR'].map(name=>{
    const hand=kit.joints.rider_board.indexOf(name), vertices=[];
    for(let i=0;i<index.count;i++)if(index.getX(i)===hand&&w.getZ(i)>.85)vertices.push(i);
    assert.ok(vertices.length>60);
    return vertices;
  });
  const point=new Vector3();
  for(const grabDir of Object.keys(moves))for(const boardType of ['all','freestyle','powder']){
    const state={air:2,speed:14,grabDir,boardType};
    pose({...state,grab:1});
    const i=+!!rig.limbs[1].glove.grip;
    const {gear,glove}=rig.limbs[i];
    gear.updateMatrix();
    const inverse=gear.matrix.clone().invert();
    const target=glove.position.clone().applyMatrix4(inverse);
    const axis=grabDir==='up'||grabDir==='down'?'z':'x';
    // The wrist is at the contact target. The finger pouch should descend
    // past the base and wrap at least a centimetre back inside that edge.
    const under=fingers[i].some(v=>{
      mesh.getVertexPosition(v,point).applyMatrix4(inverse);
      return point.y<target.y-.057 && Math.abs(point[axis])<Math.abs(target[axis])-.010;
    });
    assert.ok(under,boardType+' '+grabDir);
    const reach=grab=>{
      pose({...state,grab});
      return Math.max(...fingers[i].map(v=>mesh.getVertexPosition(v,point).distanceTo(glove.position)));
    };
    const open=reach(.45),held=reach(1);
    assert.ok(open>held+.004);
    assert.ok(Math.abs(reach(.45)-open)<1e-7);
  }
});

for(const board of [false,true])test((board?'Board':'Skis')+' · the hem and cuffs compress, recoil and rewind without moving the rig',()=>{
  const {rig}=createRider(board),body=createBody(board,{jacket:0x00aabb});
  const meshes=body.group.children.filter(m=>m.geometry.groups.length);
  for(const mesh of meshes){
    const {bones}=mesh.skeleton,{skinIndex:index,skinWeight:w}=mesh.geometry.attributes;
    const folds=['hem','foreLFold','foreRFold','shinLFold','shinRFold'];
    const point=i=>mesh.getVertexPosition(i,new Vector3());
    // Hold all IK targets still to isolate cloth motion at each detail level.
    body.update(rig,{});
    const vertices=[];
    for(let i=0;i<w.count;i++)for(let k=0;k<4;k++){
      const name=bones[index.getComponent(i,k)].name;
      if(folds.includes(name)&&w.getComponent(i,k)>.05)vertices.push({i,name,rest:point(i)});
    }
    const hit={impact:1,touchdownAge:.047};
    body.update(rig,hit);
    const strongest=new Map();
    for(const v of vertices){
      const delta=point(v.i).sub(v.rest);
      if(delta.length()>(strongest.get(v.name)?.delta.length()||0))strongest.set(v.name,{...v,delta});
    }
    assert.equal(strongest.size,folds.length);
    for(const {i,rest,delta} of strongest.values()){
      assert.ok(delta.length()>.003&&delta.length()<.015);
      body.update(rig,{...hit,touchdownAge:.155});
      assert.ok(point(i).sub(rest).dot(delta)<0);
      body.update(rig,{...hit,speed:30,time:.12,charge:1,reduced:true});
      assert.ok(point(i).distanceTo(rest)<1e-6);
      body.update(rig,hit);
      assert.ok(point(i).sub(rest).distanceTo(delta)<1e-6);
    }
  }
});

test('the board thumb stays separate from the fingertips when simplified for distance',()=>{
  for(const suffix of ['','_lod1','_lod2'])for(const side of ['L','R']){
    const {geometry:g}=kit.meshes['rider_board'+suffix];
    const hand=kit.joints.rider_board.indexOf('hand'+side);
    const {position:p,skinIndex:index}=g.attributes;
    const points=new Set();
    let corners=0;
    for(const i of g.index.array)if(index.getX(i)===hand){
      points.add([p.getX(i),p.getY(i),p.getZ(i)].join(','));
      corners++;
    }
    // A solid closed mitten has Euler characteristic 2. A fused thumb
    // creates a tunnel around an imaginary ski pole and drops it to 0.
    assert.equal(points.size-corners/6,2,suffix+' '+side);
  }
});
