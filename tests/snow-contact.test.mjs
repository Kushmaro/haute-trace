import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from '../dist/vendor/three.module.js';
import { kit } from '../dist/kit.js';
import { TRACK, tracks, snowSpray } from '../dist/snow-contact.js';

const sun=new Vector3(-64,42,-32);
const surface=(x,z)=>1480+.16*x+.21*z;
const run={x:0,z:0,time:0,yaw:0,turn:0,board:true,speed:14,free:true,altitude:1480,course:{surface}};

function cut(state){
  const scene=new Scene(),trail=tracks(scene,undefined,surface,sun);
  trail(state);
  trail({...state,z:-1,time:1});
  const geo=scene.children[0].geometry;
  const {position:p}=geo.attributes;
  const height=i=>p.getY(i)-surface(p.getX(i),p.getZ(i));
  const b=TRACK.segments*8;
  return {trail,geo,p,left:height(b),right:height(b+2),width:p.getX(1)-p.getX(0)};
}

test('outside edge pushes up a bank, powder moves more snow and a skid opens out the cut',()=>{
  const arc=cut({...run,edge:1,carving:true});
  const drift=cut({...run,edge:1,powder:true,snow:{loose:1}});
  const skid=cut({...run,edge:-1,slip:-.27});
  assert.ok(arc.left>arc.right&&skid.right>skid.left);
  assert.ok(drift.left>arc.left+.07);
  assert.ok(skid.width>arc.width*2);
  assert.ok(drift.width>arc.width*2);
});

test('a powder carve leaves a broader groove and higher bank where the deck sinks deeper',()=>{
  const line={...run,edge:1,carving:true,powder:true,snow:{loose:.8}};
  const skim=cut({...line,sink:.05}),drift=cut({...line,sink:.22});
  assert.ok(drift.width>skim.width+.06);
  assert.ok(drift.left>skim.left+.06);
  assert.ok(drift.left>drift.right);
});

test('both shoulders join exactly across turns and rewind removes abandoned floors and banks',()=>{
  const {trail,p}=cut({...run,board:false,powder:true});
  trail({...run,board:false,x:.4,z:-2,time:2,edge:-1});
  const b=TRACK.segments*8;
  for(const start of [b,b+8]){
    for(let i=0;i<4;i++){
      const a=new Vector3().fromBufferAttribute(p,start+4+i);
      const c=new Vector3().fromBufferAttribute(p,start+16+i);
      assert.deepEqual(a,c);
    }
  }
  trail({...run,time:1,rewinding:true});
  assert.ok(p.getY(b)>0);
  assert.ok(p.array.slice(24,48).every(v=>v===0));
  assert.ok(p.array.slice((b+16)*3,(b+32)*3).every(v=>v===0));
});

test('do not draw a line across a lift, jump, rail, crash or teleport',()=>{
  for(const event of [{ride:{}},{air:1},{rail:{}},{crash:1},{z:-20}]){
    const {trail,geo}=cut(run);
    const count=geo.drawRange.count;
    trail({...run,z:-2,time:2,...event});
    trail({...run,z:-3,time:3});
    assert.equal(geo.drawRange.count,count);
  }
});

test('a moving rider throws a fan from the outside edge and crystals fall back to the snow',()=>{
  const scene=new Scene();
  const ready=kit.ready;
  kit.ready=true;
  const spray=snowSpray(scene,sun,false,false);
  try{
    for(let i=0;i<6;i++)spray({...run,time:i/30,turn:1,edge:1,slip:.2},1480,1/30);
    const [fog,ice]=scene.children;
    assert.ok(fog.visible&&ice.visible);
    let fans=0;
    for(let i=0;i<fog.geometry.instanceCount;i++){
      const {shape,slope}=fog.geometry.attributes;
      if(!shape.getZ(i))continue;
      fans++;
      assert.ok(slope.getZ(i)<0);
    }
    assert.ok(fans>0);
    const p=ice.geometry.attributes.position;
    for(let i=0;i<ice.geometry.drawRange.count;i++){
      assert.ok(p.getY(i)>=surface(p.getX(i),p.getZ(i))-.001);
    }
    for(let i=0;i<60;i++)spray({...run,time:1+i/30,air:1},1480,1/30);
    assert.ok(scene.children.every(mesh=>!mesh.visible));
  }finally{kit.ready=ready;}
});

test('landing bursts persist briefly, while rewind and marker retry remove the whole wake',()=>{
  for(const reset of [{rewinding:true,time:4},{time:1}]){
    const scene=new Scene(),spray=snowSpray(scene,sun,false,true);
    for(let i=0;i<9;i++)spray({...run,time:2+i/30,air:1},1480,1/30);
    spray({...run,speed:1,time:3,impact:1},1480,1/30);
    assert.ok(scene.children.every(mesh=>mesh.visible));
    spray({...run,...reset},1480,1/30);
    assert.ok(scene.children.every(mesh=>!mesh.visible));
    spray({...run,time:5,rail:{}},1480,1/30);
    assert.ok(scene.children.every(mesh=>!mesh.visible));
  }
});

test('the bounded track ring rewinds cleanly through the wrap point',()=>{
  const {trail,geo,p}=cut(run);
  for(let i=2;i<=TRACK.segments+2;i++)trail({...run,z:-i,time:i});
  assert.equal(geo.drawRange.count,geo.index.count);
  const old=TRACK.segments-1,b=TRACK.segments*8;
  trail({...run,rewinding:true,time:old});
  for(const slot of [old,0,1]){
    assert.equal(p.getY(slot*8),0);
    assert.equal(p.getY(b+slot*16),0);
  }
  assert.ok(p.getY((old-1)*8)>0);
  assert.ok(p.getY(b+(old-1)*16)>0);
  assert.equal(p.updateRanges.reduce((n,r)=>n+r.count,0),3*24*3);
});
