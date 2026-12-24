import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Group, MeshLambertMaterial, PerspectiveCamera, Vector3 } from '../dist/vendor/three.module.js';
import { kit, readGLB } from '../dist/kit.js';
import { createRider, jacketSleeves } from '../dist/rider.js';
import { forearms } from '../dist/body.js';
import { moves } from '../dist/freestyle.js';
import { helmetEye, poseArms, setEye } from '../dist/helmet.js';
import { lens, paceAt } from '../dist/speed.js';
import { centerFlight } from '../dist/view.js';

for(const name of ['rider_board','rider_ski']){
  const file=readFileSync(new URL('../dist/models/'+name+'.glb',import.meta.url));
  const {meshes,joints}=readGLB(file.buffer.slice(file.byteOffset,file.byteOffset+file.length));
  Object.assign(kit.meshes,meshes);
  kit.joints[name]=joints;
  kit.materials[name]=kit.materials[name+'_jacket']=new MeshLambertMaterial();
}
kit.ready=true;

function setup(board=true){
  const rider=createRider(board),pivot=new Group(),arms=forearms(board);
  jacketSleeves(arms,0x33ccee);
  pivot.add(rider.group);
  rider.group.position.y=-.83;
  function frame(state,aspect=1.6,reduced=false){
    const run={board,free:true,x:18,z:59,edge:0,speed:14,air:2,time:.2,stance:0,tuck:0,grind:0,
      chargePose:0,landing:0,brake:false,vy:1,rebound:0,balance:0,wind:0,grip:1,...state};
    const {x,z,air,speed,grip,stance,spin=0}=run;
    const heading=.83,ground=2200;
    pivot.position.set(x,ground+air+.87,z);
    pivot.rotation.set(-.102,-heading,0,'YXZ');
    pivot.rotateY(-Math.PI*(stance+2*spin));
    rider.pose({...run,turn:run.edge,helmet:true,grab:grip,switchStance:stance});
    if(board)centerFlight(rider,air);
    const {rise,fov}=lens(1,reduced?0:paceAt(speed),aspect<.87);
    const eye=helmetEye(run,ground,heading,-.34,rise,reduced);
    const camera=new PerspectiveCamera(fov,aspect,.08,14000);
    const lean=reduced?0:.1*run.edge;
    setEye(camera,eye,null,lean);
    camera.updateMatrixWorld();
    poseArms(arms,run,eye,lean,aspect,reduced,rider.rig);
    return camera;
  }
  return {arms,frame,limbs:rider.rig.limbs};
}

const world=obj=>obj.getWorldPosition(new Vector3());
const onScreen=(arm,camera)=>{
  const p=world(arm).project(camera);
  assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<1,JSON.stringify(p));
};

test('the helmet shell shares the Blender cuffs, untinted inserts and harness in both sports',()=>{
  for(const board of [false,true]){
    const {arms,frame}=setup(board);
    frame({grabDir:'up',grip:1,air:1.2});
    const {geometry:g,material,skeleton}=arms.chest;
    const source=kit.meshes[board?'rider_board':'rider_ski'].geometry;
    assert.equal(material[0].color.getHex(),0x33ccee);
    assert.equal(material[1],arms.children[0].children[0].material);
    for(const k of ['position','normal','uv','skinWeight'])assert.equal(g.attributes[k],source.attributes[k]);
    assert.equal(g.groups[0].count,source.groups[0].count);
    const [shell,details]=g.groups.map(({start,count})=>new Set(Array.from(
      g.index.array.subarray(start,start+count),v=>skeleton.bones[g.attributes.skinIndex.getX(v)].name)));
    for(const s of ['L','R'])assert.ok(shell.has('fore'+s)&&details.has('arm'+s));
    assert.ok(details.has('torso')&&!details.has('head')&&!details.has('shinL'));
  }
});

test('helmet gloves follow all eight board holds through switch, mirror, spin and tweaks',()=>{
  const {arms,frame,limbs}=setup();
  for(const grabDir of Object.keys(moves))for(const stance of [0,1])for(const goofy of [false,true]){
    const side=grabDir.startsWith('up')?0:grabDir.startsWith('down')?1:+grabDir.endsWith('right');
    const {glove,gear}=limbs[side],index=goofy?1-side:side,arm=arms.children[index];
    const state={grabDir,stance,goofy};
    const camera=frame(state);
    const hold=gear.worldToLocal(world(glove));
    if(!stance&&grabDir.startsWith('up'))onScreen(arm,camera);
    for(const tweak of [-1,0,1]){
      const cam=frame({...state,tweak,spin:tweak*.27},.46,tweak<0);
      assert.ok(world(arm).distanceTo(world(glove))<1e-6,grabDir);
      assert.ok(gear.worldToLocal(world(arm)).distanceTo(hold)<.01,grabDir);
      onScreen(arms.children[1-index],cam);
    }
  }
});

test('the reaching wrist stays connected to the helmet shoulder and releases smoothly',()=>{
  const {arms,frame}=setup();
  const hand=arms.children[0],bind=createRider(false,0,{simple:true}).rig;
  const {sleeve,glove}=bind.limbs[0],cuff=glove.position.clone().addScaledVector(hand.wrist,.135);
  bind.torso.updateMatrix();
  const shoulder=new Vector3(-.218,.437,0).applyMatrix4(bind.torso.matrix);
  const {chest}=arms;
  const at=(p,name)=>p.clone().applyMatrix4(chest.skeleton.getBoneByName(name).matrixWorld).applyMatrix4(chest.matrix);
  for(const grabDir of ['up','up-left','up-right']){
    let last;
    for(let i=0;i<=60;i++){
      frame({grabDir,grip:Math.min(i,60-i)/30});
      if(last)assert.ok(last.distanceTo(hand.position)<.07,grabDir);
      last=hand.position.clone();
      assert.ok(Math.abs(hand.position.distanceTo(at(cuff,'foreL'))-.135)<1e-6);
      assert.ok(at(sleeve.position,'foreL').distanceTo(at(sleeve.position,'armL'))<1e-6);
      assert.ok(at(shoulder,'armL').distanceTo(at(shoulder,'torso'))<1e-6);
      assert.ok(at(shoulder,'armL').z>0);
    }
    frame({grip:0});
    assert.ok(last.distanceTo(hand.position)<1e-6);
  }
});

test('the reaching sleeve keeps its roll through a cross-body grab on a phone',()=>{
  const {arms,frame}=setup(),fore=arms.chest.skeleton.getBoneByName('foreL').matrixWorld;
  let previous;
  for(let n=0;n<=90;n++){
    frame({grabDir:'up-left',spin:-.38,tweak:-.9,grip:n/90},.46);
    const edge=new Vector3(0,1,1).transformDirection(fore);
    if(previous)assert.ok(edge.angleTo(previous)<.18);
    previous=edge;
  }
});

test('balancing hands stay in frame on phone and desktop and keep poles clear during grabs',()=>{
  for(const board of [false,true]){
    const {arms,frame}=setup(board);
    for(const aspect of [.46,1,1.6])for(const edge of [-1,1])for(const reduced of [false,true]){
      for(const state of [{air:0,landing:1},{air:0,tuck:1},{air:2},{air:1,flip:.5,grip:1}]){
        const cam=frame({grip:0,edge,speed:32,...state},aspect,reduced);
        for(const arm of arms.children.slice(0,2))onScreen(arm,cam);
      }
    }
    if(!board){
      frame({grip:0});
      arms.updateMatrixWorld();
      const before=arms.children.slice(0,2).map(arm=>arm.matrixWorld.clone());
      frame({grip:1,grabDir:'up'});
      arms.updateMatrixWorld();
      before.forEach((m,i)=>assert.ok(m.equals(arms.children[i].matrixWorld)));
    }
  }
});

test('only the reaching helmet mitten closes, then opens again on release',()=>{
  const {arms,frame}=setup();
  const fingerReach=(i,grip)=>{
    frame({grabDir:'up',grip});
    const mesh=arms.children[i].children[0],{geometry:g}=mesh;
    let reach=0;
    for(const v of g.index.array)if(g.attributes.skinWeight.getZ(v)>.85){
      const p=mesh.getVertexPosition(v,new Vector3()).add(mesh.position);
      reach=Math.max(reach,p.length());
    }
    return reach;
  };
  const neutral=fingerReach(0,0),open=fingerReach(0,.45),held=fingerReach(0,1);
  assert.ok(open>neutral&&held<neutral-.004);
  assert.equal(fingerReach(0,0),neutral);
  assert.equal(fingerReach(1,1),fingerReach(1,0));
});

test('the helmet glance eases into a hold and yields to landing, manual look and reduced motion',()=>{
  const camera=new PerspectiveCamera();
  const pitch=(grip,overrides={},look=null,reduced=false)=>{
    const run={board:true,free:true,x:0,z:0,speed:14,air:2,vy:1,time:1,edge:0,tuck:0,charge:0,
      landing:0,rebound:0,balance:0,wind:0,grip,grab:.42,...overrides};
    setEye(camera,helmetEye(run,2000,0,-.2,1.52,reduced),look,0);
    return camera.rotation.x;
  };
  const idle=pitch(0),held=pitch(1);
  assert.ok(idle-held>.07&&idle-held<.13);
  assert.ok(pitch(.5)>held&&pitch(.5)<idle);
  for(const state of [{spot:1},{cork:.7},{flip:.5},{grab:0},{air:0}]){
    assert.equal(pitch(1,state),pitch(0,state));
  }
  const manual={yaw:.25,pitch:-.12};
  assert.equal(pitch(1,{},manual),pitch(0,{},manual));
  assert.equal(pitch(1,{},null,true),pitch(0,{},null,true));
});

test('helmet view keeps the top of each pair of pants closed on a switch grab',()=>{
  for(const board of [false,true]){
    const rider=createRider(board);
    rider.show(false,true);
    let geometry;
    rider.group.traverseVisible(o=>{if(o.isSkinnedMesh&&!o.geometry.groups.length)geometry=o.geometry;});
    const p=geometry.attributes.position,triangles=geometry.index.array;
    // UV islands split the same point into several vertex records. Weld by
    // bind position before counting the triangles touching each upper edge.
    const point=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(',');
    const edges=new Map();
    for(let i=0;i<triangles.length;i+=3)for(let k=0;k<3;k++){
      const a=triangles[i+k],b=triangles[i+(k+1)%3];
      if(p.getY(a)<.58||p.getY(b)<.58)continue;
      const key=[point(a),point(b)].sort().join(' ');
      edges.set(key,(edges.get(key)||0)+1);
    }
    assert.ok(edges.size>200);
    for(const n of edges.values())assert.equal(n,2);
  }
});
