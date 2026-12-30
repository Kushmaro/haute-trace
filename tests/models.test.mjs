import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Mesh, MeshBasicMaterial, MeshLambertMaterial, Raycaster, Scene, Vector3 } from '../dist/vendor/three.module.js';
import { kit, readGLB } from '../dist/kit.js';
import { createRider, outfit, seatedRider, jacketSleeves } from '../dist/rider.js';
import { forearms } from '../dist/body.js';
import { poseArms } from '../dist/helmet.js';
import { buildLifts, prepareLifts } from '../dist/lifts.js';
import { createTraffic } from '../dist/traffic.js';
import { facadeGeometry } from '../dist/facade.js';
import { moves } from '../dist/freestyle.js';
import { snowShade } from '../dist/landscape.js';

// Load the packed models as the browser does, with plain materials.
for (const name of ['rider_ski','rider_board','rider_wear','trees','rocks','buildings','lifts','park']) {
  const file = readFileSync(new URL('../dist/models/'+name+'.glb',import.meta.url));
  const {meshes,joints} = readGLB(file.buffer.slice(file.byteOffset,file.byteOffset+file.length));
  Object.assign(kit.meshes,meshes);
  if (joints) kit.joints[name] = joints;
}
for (const {materials} of Object.values(kit.meshes)) for (const m of materials) kit.materials[m] ||= new MeshLambertMaterial();
for (const m of ['rider_ski','rider_ski_jacket','rider_board','rider_board_jacket','rider_wear']) kit.materials[m] = new MeshLambertMaterial();
kit.ready = true;

test('every model the game asks for is packed and intact', () => {
  for (const name of ['pine','fir','sapling','rock_a','rock_b','rock_c','crag_a','crag_b','chalet','residence','hotel','station','gondola',...[1,2,3,4,5,6,7,8].map(n=>'chair_'+n),'pylon','rider_ski','rider_board','rider_wear'])
    for (const level of ['','_lod1']) assert.ok(kit.meshes[name+level], name+level);
  for (const [name,{geometry}] of Object.entries(kit.meshes)) {
    const {position,normal} = geometry.attributes;
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite), name);
    assert.ok(geometry.index.array.every(i=>i<position.count), name);
    assert.equal(geometry.groups.reduce((n,g)=>n+g.count,0), geometry.index.count, name);
  }
});

test('the park kit keeps the riding surface at the origin of each six-metre jib', () => {
  for (const name of ['spark_tunnel','park_flag','park_box','park_rail']) assert.ok(kit.meshes[name],name);
  for (const name of ['park_box','park_rail']) {
    const {geometry} = kit.meshes[name];
    geometry.computeBoundingBox();
    const {min,max} = geometry.boundingBox;
    assert.ok(Math.abs(max.y)<.001 && Math.abs(min.z+3)<.001 && Math.abs(max.z-3)<.001,name);
  }
});

test('tree shadows follow the sun and stay on the same snow when tiles refresh', () => {
  const shade=snowShade(new Vector3(-1,1,0)), tree={x:100.5,z:20.5,scale:2,kind:'fir'};
  const {data,width}=shade.map.image;
  const sample=x=>data[(20-shade.origin.y)*width+x-shade.origin.x];
  for (const x of [0,24.5]) {
    shade.clear(x,0);
    assert.equal(sample(100),0);
    shade.stamp(tree,(tree.x-x)**2+tree.z**2);
    assert.equal(sample(100),255);
    assert.ok(sample(108)>0 && sample(108)<sample(100));
    assert.equal(sample(92),0);
  }
  shade.map.dispose();
});

for (const board of [false,true]) test((board?'Snowboarder':'Skier')+' · the sculpted body follows every joint of the rig', () => {
  const {group,pose,rig} = createRider(board);
  const mesh = group.getObjectByProperty('isSkinnedMesh',true), {skeleton} = mesh;
  const joints = kit.joints[board?'rider_board':'rider_ski'];
  const bone = name => skeleton.bones[joints.indexOf(name)].matrixWorld;
  const read = () => rig.limbs.map(l=>['thigh','shin','sleeve','glove'].map(k=>l[k].position.clone()));
  const rest = createRider(false,0,{simple:true}).rig.limbs.map(l=>['thigh','shin','sleeve','glove'].map(k=>l[k].position.clone()));
  const states = [{}, {turn:1,speed:30}, {turn:-1,speed:30,tuck:1}, {brake:1,speed:9}, {crash:1}, {sit:1},
    ...['skate','scoot','walk'].flatMap(gait=>[1,2.5,4.5].map(cadence=>({gait,stride:1,cadence,speed:3}))),
    ...Object.keys(moves).flatMap(dir=>[{air:1,speed:30,trickDir:dir},{air:1,speed:30,grab:1,grabDir:dir}])];
  for (const state of states) {
    pose(state);
    for (const b of skeleton.bones) assert.ok(b.matrixWorld.elements.every(Number.isFinite));
    const at = read();
    ['L','R'].forEach((s,i) => {
      // The two bones that meet at a joint must both carry it to the rig's joint.
      for (const [name,j] of [['thigh',0],['shin',0],['shin',1],['arm',2],['fore',2],['fore',3],['hand',3]]) {
        const off = rest[i][j].clone().applyMatrix4(bone(name+s)).distanceTo(at[i][j]);
        assert.ok(off<1e-3, `${name+s} ${JSON.stringify(state)} is off by ${off}`);
      }
    });
  }
  // The rig's own shapes never show through.
  group.traverseVisible(o=>assert.ok(!o.isMesh||o.isSkinnedMesh));
});

for(const board of [false,true])test((board?'Board':'Skis')+' · helmet grips stay attached through motion and camera switches',()=>{
  const look=outfit(board),rider=createRider(board,look.jacket,look);
  const arms=forearms(board);
  jacketSleeves(arms,look.jacket);
  const bind=createRider(false,0,{simple:true}).rig.limbs;
  const {chest}=arms;
  const at=(p,name)=>p.clone().applyMatrix4(chest.skeleton.getBoneByName(name).matrixWorld).applyMatrix4(chest.matrix);
  const run={board,edge:.82,speed:14,air:0,time:.2,stance:0,tuck:.6,grind:0,chargePose:0,landing:.4,brake:false};
  for(const aspect of [.46,1.65]){
    poseArms(arms,run,{x:2,y:2001,z:5,pitch:-.5,yaw:1.6},.12,aspect,false);
    arms.updateMatrixWorld();
    arms.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
    for(let i=0;i<2;i++){
      const grip=arms.children[i],s=i?'R':'L',elbow=bind[i].sleeve.position;
      const cuff=bind[i].glove.position.clone().addScaledVector(grip.wrist,.135);
      assert.ok(grip.children[0].geometry.index.count>300);
      assert.ok(Math.abs(grip.position.distanceTo(at(cuff,'fore'+s))-.135)<1e-6);
      assert.ok(at(elbow,'fore'+s).distanceTo(at(elbow,'arm'+s))<1e-6);
    }
  }
  poseArms(arms,run,{x:2,y:2001,z:5,pitch:-.19,yaw:1.6,seated:true},0,1.65,false);
  for(const grip of arms.children.slice(0,2)){
    assert.ok(Math.abs(grip.position.z+.46)<.10);
    assert.ok(Math.abs(grip.position.y+.41)<.05);
  }
  const visible=()=>{
    const meshes=[];
    rider.group.traverseVisible(o=>{if(o.isSkinnedMesh&&o.material.colorWrite!==false&&!o.skeleton.getBoneByName('pom'))meshes.push(o.geometry.index.count);});
    assert.equal(meshes.length,1);
    return meshes[0];
  };
  const full=visible();
  rider.show(false,true);
  assert.ok(visible()>0&&visible()<full);
  rider.show(true,true);
  assert.equal(visible(),full);
});

test('the back boot steps off the board while the deck and front boot stay together', () => {
  const {group,pose,rig} = createRider(true), {skeleton} = group.getObjectByProperty('isSkinnedMesh',true);
  const bone = name => skeleton.bones[kit.joints.rider_board.indexOf(name)].matrixWorld;
  const gap = () => { const heel=new Vector3(0,.1,.29); return heel.clone().applyMatrix4(bone('gearL')).distanceTo(heel.applyMatrix4(bone('gearR'))); };
  pose({speed:5,turn:.5});
  assert.ok(gap()<1e-6);
  pose({gait:'scoot',stride:1,cadence:1,speed:3});
  assert.ok(gap()>.15);
  assert.ok(bone('gearL').equals(rig.limbs[0].gear.matrix));
});

test('picked pants, helmet and board colours reach the sculpted rider, and defaults leave it as modelled', () => {
  for (const board of [false,true]) {
    const wear = look => { const o=outfit(board,look); return createRider(board,o.jacket,o).group.getObjectByProperty('isSkinnedMesh',true).material; };
    const plain = kit.materials[board?'rider_board':'rider_ski'];
    assert.equal(wear({})[1],plain);
    assert.equal(wear({jacket:3})[1],plain);
    for (const part of ['pants','helmet','deck']) {
      const material = wear({[part]:2})[1], shader = {uniforms:{},vertexShader:'',fragmentShader:'#include <map_fragment>'};
      assert.notEqual(material,plain,part);
      assert.equal(wear({[part]:2})[1],material);
      material.onBeforeCompile(shader);
      const changed = shader.uniforms.change.value.map(v=>v.length()>.05);
      assert.deepEqual(changed,['pants','helmet','deck'].map(p=>p===part));
    }
  }
});

test('a sculpted chair matches its seat count and carries your own rider up', t => {
  const before = globalThis.document;
  const context = new Proxy({},{get:()=>()=>{},set:()=>true});
  globalThis.document = {createElement:()=>({getContext:()=>context})};
  t.after(()=>{globalThis.document=before;});
  for (const seats of [2,6]) {
    const lift = {type:'chair_lift',name:'Test',seats,points:[[0,0],[0,-600]]};
    const world = prepareLifts({lifts:[lift],ground:(x,z)=>2000-.3*z}), scene = new Scene();
    const draw = buildLifts(world,scene,{pylon:kit.meshes.pylon.geometry,gondola:kit.meshes.gondola.geometry});
    draw({x:0,z:0,time:0,ride:null});
    for(const name of ['station','station_lod1']){
      const station=scene.children.find(o=>o.geometry===kit.meshes[name].geometry);
      assert.equal(station.count,1,name);
    }
    const p = lift.at(.5);
    draw({x:p.x,z:p.z,time:5,board:true,look:{pants:2},ride:{lift,t:.5}});
    const chairs = scene.children.filter(o=>o.name==='chairs-'+seats && o.count);
    assert.ok(chairs.length && chairs.every(c=>[kit.meshes['chair_'+seats].geometry,kit.meshes['chair_'+seats+'_lod1'].geometry].includes(c.geometry)));
    const you = scene.children.filter(o=>o.isGroup && o.visible);
    assert.equal(you.length,1);
    assert.ok(Math.abs(you[0].position.y-(p.y-.22))<1e-6 && Math.abs(you[0].position.x-p.x)<seats*.3);
  }
});

test('a glazed cabin samples the light on its lane and keeps the rider and equipment inside', () => {
  const lift={type:'gondola',name:'Test',points:[[20,0],[20,-600]]};
  const world=prepareLifts({lifts:[lift],ground:(x,z)=>2000-.3*z}),scene=new Scene();
  const shade=(x,z,y)=>x===20&&z===-300&&y>2090?.75:0;
  const draw=buildLifts(world,scene,{},null,{},shade);
  const cabin=scene.children.find(o=>o.geometry===kit.meshes.gondola.geometry);
  assert.ok(cabin.material.some(m=>m.transparent&&m.opacity>0&&m.opacity<1));
  for(const board of [false,true]){
    const p=lift.at(.5),run={...p,time:7,board,ride:{lift,t:.5}};
    draw(run);
    assert.equal(cabin.instanceColor.getX(0),.25);
    scene.updateMatrixWorld(true);
    const occupants=[];
    scene.traverseVisible(o=>{if(o.isSkinnedMesh)occupants.push(o);});
    // The rider, and the beanie and scarf on the same body.
    assert.equal(occupants.length,2);
    const v=new Vector3();
    let bottom=Infinity;
    for(const mesh of occupants){
      mesh.skeleton.update();
      for(let i=0;i<mesh.geometry.attributes.position.count;i++){
        mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
        assert.ok(Math.abs(v.x-p.x)<1.07&&Math.abs(v.z-p.z)<.93);
        bottom=Math.min(bottom,v.y-p.y-2.9);
      }
    }
    assert.ok(bottom>=-3.796&&bottom< -3.786);
    draw(run,true);
    scene.traverseVisible(o=>assert.ok(!o.isSkinnedMesh));
  }
});

test('seated riders sit still at the height of the seat', () => {
  for (const board of [false,true]) {
    const {geometry} = seatedRider(board,0xff0000,2), {position} = geometry.attributes;
    geometry.computeBoundingBox();
    assert.ok(position.array.every(Number.isFinite));
    const {min,max} = geometry.boundingBox;
    assert.ok(max.y>.8&&max.y<1.2&&Math.abs(min.y+(board ? .52 : .62))<.03, `${min.y} ${max.y}`);
    assert.equal(seatedRider(board,0x00ff00,2).geometry,geometry);
  }
});

test('crowds reuse a body per rider and switching them off hides every one', () => {
  const world = {pistes:[],ground:()=>0}, scene = new Scene(), draw = createTraffic(world,scene);
  const riders = Array.from({length:6},(_,i)=>({x:i*9,z:0,yaw:0,speed:5,turn:0,size:1,phase:0,crash:0,board:i%2===1,jacket:[0xff0000,0x0000ff][i%2]}));
  const bodies = () => { const s=new Set(); scene.traverseVisible(o=>{ if(o.isSkinnedMesh&&!o.skeleton.getBoneByName('pom'))s.add(o); }); return s; };
  const run = {riders,x:0,z:0,time:0};
  draw(run);
  const first = bodies();
  assert.equal(first.size,6);
  draw(run);
  assert.deepEqual(bodies(),first);
  draw({...run,riders:[]});
  assert.equal(bodies().size,0);
});

test('façades cover the mapped outline, face outwards and leave courtyards open', () => {
  const square = r => [[-r,-r],[r,-r],[r,r],[-r,r],[-r,-r]];
  const world = {ground:()=>0};
  const look = (house,far) => new Mesh(facadeGeometry(world,[house],far),new MeshBasicMaterial());
  for (const far of [false,true]) {
    const solid = look({x:0,z:0,height:9,rings:[square(8)]},far), yard = look({x:0,z:0,height:9,rings:[square(12),square(5)]},far);
    const down = (mesh,x) => new Raycaster(new Vector3(x,40,.3),new Vector3(0,-1,0)).intersectObject(mesh);
    assert.ok(down(solid,0).length && down(solid,6).length && !down(solid,11).length);
    assert.ok(down(yard,9).length && !down(yard,0).length);
    // A front-sided wall is visible from outside on all four sides.
    for (const [x,z] of [[30,.3],[-30,.3],[.3,30],[.3,-30]])
      assert.ok(new Raycaster(new Vector3(x,1.3,z),new Vector3(-x,0,-z).normalize()).intersectObject(solid)[0]?.distance<23);
  }
});
