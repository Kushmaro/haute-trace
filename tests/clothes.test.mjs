import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MeshLambertMaterial, Quaternion, Vector3 } from '../dist/vendor/three.module.js';
import { kit, readGLB } from '../dist/kit.js';
import { createRider, outfit, cleanLook, LOOKS } from '../dist/rider.js';
import { tails } from '../dist/clothes.js';
import { moves } from '../dist/freestyle.js';

for(const name of ['rider_ski','rider_board','rider_wear']){
  const file=readFileSync(new URL('../dist/models/'+name+'.glb',import.meta.url));
  const {meshes,joints}=readGLB(file.buffer.slice(file.byteOffset,file.byteOffset+file.length));
  Object.assign(kit.meshes,meshes);
  kit.joints[name]=joints;
  kit.materials[name]=kit.materials[name+'_jacket']=new MeshLambertMaterial();
}
kit.ready=true;

function dressed(board,look){
  const o=outfit(board,look), rider=createRider(board,o.jacket,o), extras=[], bodies=[];
  rider.group.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    if(m.skeleton.getBoneByName('pom'))extras.push(m);
    else if(m.geometry.groups.length)bodies.push(m);
  });
  const joint=(name,i)=>new Vector3(0,1.3-tails[name].length*i/tails[name].segments,0)
    .applyMatrix4(extras[0].skeleton.getBoneByName('tail'+name+i).matrixWorld);
  return {...rider,extras,bodies,joint,end:name=>joint(name,tails[name].segments)};
}
const bones=r=>r.extras[0].skeleton.bones.flatMap(b=>[...b.matrixWorld.elements]);

for(const [name,board,extra] of [['Skier',false,{}],['Snowboarder',true,{}],['Goofy snowboarder',true,{goofy:true}]])
  test(name+' · the scarf hangs at rest and streams out behind as the rider speeds up',()=>{
    const r=dressed(board);
    for(const t of ['A','B']){
      const trail=speed=>{
        const out=new Vector3();
        // Average the flutter over two seconds.
        for(let k=0;k<40;k++){r.pose({...extra,speed,time:k*.05});out.add(r.end(t).sub(r.joint(t,0)));}
        return out.divideScalar(40);
      };
      const still=trail(0), slow=trail(7), fast=trail(24), {length}=tails[t];
      assert.ok(still.y<-.72*length,'hangs '+still.y);
      assert.ok(slow.z>still.z+.08&&fast.z>slow.z+.05&&fast.z>.7*length,[still.z,slow.z,fast.z].join());
      assert.ok(slow.y>still.y&&fast.y>slow.y&&fast.y>-.35*length,[still.y,slow.y,fast.y].join());
    }
  });

test('the cloth trails the way the rider travels, sideways on a skid and backwards in switch',()=>{
  const r=dressed(true), v=()=>r.end('A').sub(r.joint('A',0));
  const flow=a=>({speed:24,time:1,flow:new Vector3(Math.sin(a),0,Math.cos(a)),down:new Vector3(0,-1,0)});
  r.pose(flow(1.3));assert.ok(v().x>.4);
  r.pose(flow(-1.3));assert.ok(v().x<-.4);
  r.pose(flow(Math.PI));assert.ok(v().z<-.2);
  // Goofy mirrors the whole body, so the wind has to be mirrored back.
  r.pose({...flow(1.3),goofy:true});assert.ok(v().x*r.group.scale.x>.4);
});

test('the wind moves cloth more as speed rises, and the same moment always looks the same',()=>{
  for(const board of [false,true]){
    const r=dressed(board);
    const busy=(speed,reduced=false)=>{
      let sum=0,last;
      for(let k=0;k<60;k++){
        r.pose({speed,reduced,time:k/60});
        const at=r.end('A').sub(r.joint('A',0));
        if(last)sum+=at.distanceTo(last);
        last=at;
      }
      return sum;
    };
    const [a,b,c]=[1,9,26].map(v=>busy(v));
    assert.ok(a<b&&b<c,[a,b,c].join());
    const state={speed:21,time:3.21,turn:.4};
    r.pose(state);
    const once=bones(r), wind=[...r.bodies[0].skeleton.getBoneByName('wind').matrixWorld.elements];
    r.pose({speed:4,time:9});r.pose({crash:1});r.pose(state);
    assert.deepEqual(bones(r),once);
    assert.deepEqual([...r.bodies[0].skeleton.getBoneByName('wind').matrixWorld.elements],wind);
    // Reduced motion lets the scarf trail but keeps it from fluttering.
    assert.ok(busy(26,true)<.2*c,busy(26,true)+' '+c);
  }
});

test('the scarf never stretches, jumps between frames or passes through the back',()=>{
  const states=[{},{speed:26,tuck:1},{speed:20,turn:1},{speed:20,turn:-1},{brake:1,speed:9},{crash:1,speed:3},{sit:1},{speed:14,touchdownAge:.05,impact:1},
    ...Object.keys(moves).flatMap(dir=>[{air:1,speed:22,trickDir:dir},{air:1,speed:22,grab:1,grabDir:dir}])];
  for(const board of [false,true]){
    const r=dressed(board), {torso}=r.rig;
    for(const state of states)for(const time of [.4,1.7,60.2]){
      r.pose({...state,time});
      assert.ok(bones(r).every(Number.isFinite),JSON.stringify(state));
      torso.updateMatrix();
      const inside=torso.matrix.clone().invert();
      for(const t of ['A','B'])for(let i=1;i<=tails[t].segments;i++){
        const at=r.joint(t,i);
        assert.ok(Math.abs(at.distanceTo(r.joint(t,i-1))-tails[t].length/tails[t].segments)<1e-6);
        const {x,y,z}=at.clone().applyMatrix4(inside);
        if(i>1&&y>-.2&&y<.35)assert.ok(Math.hypot(x/.17,z/.13)>1,`${board} ${JSON.stringify(state)} ${t+i} ${[x,y,z]}`);
      }
    }
    let last;
    for(let k=0;k<240;k++){
      r.pose({speed:k/8,turn:Math.sin(k/30),time:200+k/60});
      const at=r.end('A').sub(r.joint('A',0));
      if(last)assert.ok(at.distanceTo(last)<.16,k+' '+at.distanceTo(last));
      last=at;
    }
  }
});

test('gravity keeps pulling the scarf to the snow while the rider is upside down',()=>{
  const r=dressed(false), down=new Vector3(0,-1,0).applyQuaternion(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.PI));
  r.pose({speed:0,air:3,flow:new Vector3(0,0,-1),down});
  assert.ok(r.end('A').y>r.joint('A',0).y+.5);
});

test('a hat replaces the helmet, a scarf replaces the pack, and each outfit draws only what is worn',()=>{
  const drawn=look=>{
    const {bodies,extras}=dressed(false,look), g=bodies[0].geometry;
    // three.js draws each group inside the draw range.
    const end=g.drawRange.start+g.drawRange.count;
    const count=g.groups.reduce((n,{start,count})=>n+Math.max(0,Math.min(end,start+count)-Math.max(start,g.drawRange.start)),0);
    assert.equal(count,Math.min(g.drawRange.count,g.index.count));
    const w=extras[0]?.geometry;
    return [count/3,w?Math.min(w.drawRange.count,w.index.count-w.drawRange.start)/3:0];
  };
  const bare=LOOKS.hat.indexOf(-1), none=LOOKS.scarf.indexOf(-1);
  const [plain,nothing]=drawn({hat:bare,scarf:none}), [hatOnly,hat]=drawn({scarf:none}), [scarfOnly,scarf]=drawn({hat:bare}), [both,all]=drawn({});
  assert.equal(nothing,0);
  assert.ok(hatOnly<plain&&scarfOnly<plain);
  assert.equal(plain-hatOnly+plain-scarfOnly,plain-both);
  assert.ok(hat>1000&&scarf>1000);
  assert.equal(hat+scarf,all);
  // Someone who already picked a helmet keeps it until they choose a hat.
  assert.equal(outfit(false,{helmet:2}).hat,-1);
  assert.equal(outfit(false,{helmet:2,hat:1}).hat,LOOKS.hat[1]);
  assert.deepEqual(cleanLook({hat:bare,scarf:99}),{hat:bare});
});

test('every loose point is marked for the wind and stiff parts are not',()=>{
  for(const kind of ['rider_ski','rider_board']){
    const r=dressed(kind==='rider_board'), g=r.bodies[0].geometry, {drape,position}=g.attributes;
    assert.ok(!g.attributes.color);
    const wind=r.bodies[0].skeleton.bones.findIndex(b=>b.name==='wind');
    let cloth=0;
    for(let i=0;i<drape.count;i++){
      assert.equal(drape.getW(i),wind);
      if(position.getY(i)<.10)assert.ok(drape.getX(i)<.05,'boots and bindings stay stiff');
      cloth+=drape.getX(i)>.3;
    }
    assert.ok(cloth>drape.count*.12);
  }
});
