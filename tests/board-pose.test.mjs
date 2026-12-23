import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MeshLambertMaterial, Vector3 } from '../dist/vendor/three.module.js';
import { kit, readGLB } from '../dist/kit.js';
import { createRider } from '../dist/rider.js';
import { FreeRide } from '../dist/resort.js';

const glb=readFileSync(new URL('../dist/models/rider_board.glb',import.meta.url));
const {meshes,joints}=readGLB(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length));
Object.assign(kit.meshes,meshes);
kit.joints.rider_board=joints;
kit.materials.rider_board=kit.materials.rider_board_jacket=new MeshLambertMaterial();
kit.ready=true;

const forward=o=>new Vector3(0,0,-1).transformDirection(o.matrixWorld);
const position=o=>o.getWorldPosition(new Vector3());
const vertex=(mesh,i)=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld);

test('changing feet mirrors the boots, but both stances lean, look and edge into the turn',()=>{
  const {group,pose,rig,equipment:[deck]}=createRider(true);
  for(const goofy of [true,false])for(const switchStance of [1,0])for(const turn of [-1,1]){
    group.rotation.y=Math.PI*switchStance;
    pose({goofy,switchStance,turn,speed:18,flex:1});
    group.updateMatrixWorld(true);
    const front=rig.limbs[switchStance].boot;
    assert.ok(position(front).z<-.26);
    assert.ok(forward(front).x*(goofy?-1:1)*(switchStance?-1:1)>.55);
    assert.ok(position(rig.torso).x*turn>.28);
    assert.ok(forward(rig.head).x*turn>.09);
    assert.ok(new Vector3(0,1,0).transformDirection(deck.matrixWorld).x*turn>.65);
  }
});

test('a skid counter-rotates the shoulders without applying the yaw of the board twice',()=>{
  const {pose,rig,equipment:[deck]}=createRider(true);
  pose({speed:12,brake:1,slip:1.2});
  const right=rig.torso.rotation.y;
  assert.equal(deck.rotation.y,0);
  assert.ok(deck.rotation.z<-.3);
  pose({speed:12,brake:1,slip:-1.2});
  assert.ok(right-rig.torso.rotation.y>.6);
  assert.ok(deck.rotation.z>.3);
});

test('a heavy landing compresses deeper, a saved landing swings back over the board',()=>{
  const {pose,rig:{torso,limbs}}=createRider(true);
  pose({landing:1});
  const normal=torso.position.y;
  pose({landing:1,landingGrade:'Heavy landing'});
  assert.ok(torso.position.y<normal-.08);
  for(const side of [-1,1]){
    const state={landingGrade:'Saved',catchTurn:.04*side};
    pose({...state,landing:1});
    assert.ok(torso.position.x*side>.1);
    assert.ok((limbs[0].glove.position.y-limbs[1].glove.position.y)*side>.35);
    pose({...state,rebound:1});
    assert.ok(torso.position.x*side<0);
    pose(state);
    assert.equal(torso.position.x,0);
  }
});

test('a fall braces, bounces and recovers with both feet strapped in, on either edge',()=>{
  const {group,pose,rig}=createRider(true);
  const mesh=group.getObjectByProperty('isSkinnedMesh',true);
  for(const goofy of [false,true])for(const crashSide of [-1,1]){
    const at=crashProgress=>{
      pose({goofy,crash:1,crashSide,crashProgress,slam:1});
      group.updateMatrixWorld(true);
      for(const {side,boot} of rig.limbs)assert.equal(boot.position.z,side*.29);
      return position(rig.head);
    };
    const start=at(0),hit=at(.30);
    assert.ok(hit.y<.5&&hit.x*crashSide>1);
    for(let i=0;i<mesh.geometry.attributes.position.count;i++)assert.ok(vertex(mesh,i).y>-.01);
    assert.ok(at(.42).y>hit.y+.25);
    assert.ok(at(1).distanceTo(start)<1e-6);
    assert.ok(at(.30).distanceTo(hit)<1e-6);
  }
});

test('preloading a spin in a hard toe carve keeps the knees above the snow',()=>{
  const {group,pose}=createRider(true);
  const mesh=group.getObjectByProperty('isSkinnedMesh',true);
  pose({turn:1.19,bank:.38,flex:1,speed:32,charge:1,wind:1});
  group.updateMatrixWorld(true);
  const {position,skinIndex}=mesh.geometry.attributes;
  for(let i=0;i<position.count;i++){
    if(joints[skinIndex.getX(i)].startsWith('shin'))assert.ok(vertex(mesh,i).y>0);
  }
});

test('pressure bends both tips of the sculpted deck and recoil leaves the inserts fixed in every view',()=>{
  const {group,pose,show}=createRider(true);
  const levels=[];
  group.traverse(o=>{if(o.isSkinnedMesh)levels.push(o);});
  assert.equal(levels.length,4); // Three distances plus the first-person legs.
  for(const mesh of levels){
    const {index,attributes:{position:p,skinIndex}}=mesh.geometry;
    const ids=Array.from(index.array).filter(i=>joints[skinIndex.getX(i)]==='gearL');
    const at=z=>ids.reduce((i,j)=>Math.abs(p.getZ(j)-z)<Math.abs(p.getZ(i)-z)?j:i);
    const nose=at(-.89),tail=at(.8),mount=at(-.29);
    show(mesh!==levels.at(-1),true);
    pose({});
    const n=vertex(mesh,nose),t=vertex(mesh,tail),boot=vertex(mesh,mount);
    pose({flex:1});
    assert.ok(vertex(mesh,nose).y-n.y>.03);
    assert.ok(vertex(mesh,tail).y-t.y>.02);
    assert.ok(vertex(mesh,mount).distanceTo(boot)<1e-6);
    pose({release:1});
    assert.ok(vertex(mesh,nose).y<n.y);
    assert.ok(vertex(mesh,mount).distanceTo(boot)<1e-6);
  }
});

test('the three board shapes change the outline while keeping the boots and grabs attached',()=>{
  const {group,pose,rig}=createRider(true);
  const mesh=group.getObjectByProperty('isSkinnedMesh',true);
  const {position:p,skinIndex}=mesh.geometry.attributes;
  const ends=[],mounts=[];
  for(let i=0;i<p.count;i++){
    if(joints[skinIndex.getX(i)]==='gearL')(Math.abs(p.getZ(i))>.4?ends:mounts).push(i);
  }
  for(const [boardType,nose,tail,width,rise] of [
    ['all-mountain',.89,.8,.29,.105],['freestyle',.785,.785,.29,.105],['powder',.953,.8,.325,.189]
  ]){
    pose({boardType});
    group.updateMatrixWorld(true);
    const tips=ends.map(i=>vertex(mesh,i)),front=tips.filter(v=>v.z<0);
    assert.ok(Math.abs(Math.min(...front.map(v=>v.z))+nose)<.002);
    assert.ok(Math.abs(Math.max(...tips.map(v=>v.z))-tail)<.002);
    assert.ok(Math.abs(2*Math.max(...front.map(v=>v.x))-width)<.002);
    assert.ok(Math.abs(Math.max(...front.map(v=>v.y))-rise)<.002);
    for(const i of mounts)assert.ok(vertex(mesh,i).distanceTo(new Vector3().fromBufferAttribute(p,i))<1e-6);
    for(const goofy of [false,true])for(const grabDir of ['up','down']){
      pose({boardType,goofy,air:2,grabDir,grab:1});
      group.updateMatrixWorld(true);
      const hand=position(rig.limbs[grabDir==='up'?0:1].glove);
      assert.ok(ends.some(i=>vertex(mesh,i).distanceTo(hand)<.05));
    }
  }
});

test('butters load one end on snow and nollies and ollies lead with opposite ends in the air',()=>{
  const {group,pose,equipment:[deck]}=createRider(true);
  const mesh=group.getObjectByProperty('isSkinnedMesh',true);
  const {skinIndex}=mesh.geometry.attributes;
  const indices=[];
  for(let i=0;i<skinIndex.count;i++)if(joints[skinIndex.getX(i)]==='gearL')indices.push(i);
  for(const boardType of ['all-mountain','freestyle','powder'])for(const switchStance of [1,0])for(const press of [1,-1]){
    group.rotation.y=Math.PI*switchStance;
    pose({boardType,speed:12,switchStance,press,butter:1,flex:.5});
    group.updateMatrixWorld(true);
    const contact=indices.map(i=>vertex(mesh,i)).reduce((a,b)=>a.y<b.y?a:b);
    assert.ok(contact.y>-.005&&contact.y<.012);
    assert.ok(Math.abs(contact.z)<.025);
    const leading=new Vector3(0,0,switchStance?1:-1);
    assert.ok(leading.clone().transformDirection(deck.matrixWorld).y*press<-.2);
    pose({boardType,speed:12,switchStance,popFoot:press,pop:.8,air:.25});
    group.updateMatrixWorld(true);
    assert.ok(leading.transformDirection(deck.matrixWorld).y*press<-.18);
  }
});

test('a balance correction stays lateral to travel as the board pivots under the rider',()=>{
  const {group,pose,rig}=createRider(true);
  for(const goofy of [false,true])for(const reversed of [false,true])for(const butterSpin of [-.25,0,.25])for(const end of [-1,1]){
    group.rotation.y=-2*Math.PI*(butterSpin+(reversed?.5:0));
    const state={goofy,reversed,butterSpin,butter:1,press:reversed?-end:end};
    const {boot,glove}=rig.limbs[end>0?0:1];
    pose({...state,balance:-1});
    const hip=position(rig.torso),foot=position(boot),hand=position(glove);
    pose({...state,balance:1});
    const shift=position(rig.torso).sub(hip);
    assert.ok(shift.x>.15&&Math.abs(shift.z)<.001);
    assert.ok(position(boot).distanceTo(foot)<.001);
    assert.ok(Math.abs(position(glove).y-hand.y)>.07);
  }
});

test('the loaded foot stays put as a butter crosses through switch',()=>{
  const {group,pose,rig,equipment:[deck]}=createRider(true);
  const start={points:[[0,0],[0,-500]]};
  const hill={start,ground:(x,z)=>2000+.15*z,nearest:()=>null,area:()=>start,houseAt:()=>false,lifts:[]};
  for(const goofy of [false,true])for(const railDir of ['up','down'])for(const steer of [-1,1]){
    const r=new FreeRide(hill,true);
    r.goofy=goofy;r.speed=18;
    const front=railDir==='up', loaded=rig.limbs[front?0:1].boot;
    let turns=0,last;
    for(let i=0;i<180;i++){
      const before=r.switchStance;
      r.step(1/90,{steer,grind:true,railDir});
      group.rotation.y=-2*Math.PI*(r.butterSpin+(r.switchStance?.5:0));
      pose({...r,turn:r.edge,switchStance:r.stance,reversed:r.switchStance});
      group.updateMatrixWorld(true);
      const boot=position(loaded);
      if(before!==r.switchStance){
        turns++;
        assert.ok(boot.distanceTo(last)<.03);
      }
      if(r.butter>.98){
        const contact=new Vector3(0,0,front?-.575:.575).applyMatrix4(deck.matrixWorld);
        assert.ok(Math.hypot(contact.x,contact.z)<.03);
      }
      last=boot;
    }
    assert.ok(turns>=2);
  }
});
