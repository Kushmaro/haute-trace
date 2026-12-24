import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from '../dist/vendor/three.module.js';
import { snowSpray } from '../dist/snow-contact.js';
import { kit } from '../dist/kit.js';

function crossing(edge,small=false){
  const scene=new Scene(),spray=snowSpray(scene,new Vector3(-1,1,0),false,small);
  const run={time:0,x:0,z:0,board:true,yaw:0,heading:0,edge,speed:14,free:true,air:0,
    course:{surface:()=>1800},altitude:1800,powder:true,snow:{loose:.92},sink:.19};
  const [mist,chips]=scene.children;
  function travel(n,change={}){
    Object.assign(run,change);
    for(let i=0;i<n;i++){
      run.time+=1/60;
      run.z-=run.speed/60;
      spray(run,1800.32,1/60);
    }
    const {shape,slope}=mist.geometry.attributes;
    const fans=[];
    for(let i=0;i<mist.geometry.instanceCount;i++){
      if(shape.getZ(i))fans.push(shape.getZ(i)*Math.sign(slope.getZ(i)));
    }
    return {fans,count:chips.geometry.drawRange.count};
  }
  return {travel,ice:chips.geometry,mist:mist.geometry};
}

test('powder hugs a flat base and curls on each loaded edge during a reversal',t=>{
  t.mock.method(Math,'random',()=>.5);
  const ready=kit.ready;
  try{
    kit.ready=true;
    for(const small of [false,true]){
      const flat=crossing(0,small).travel(20);
      const turn=crossing(.95,small);
      const loaded=turn.travel(20);
      assert.ok(flat.fans.length&&loaded.fans.length);
      assert.ok(flat.fans.some(n=>n<0)&&flat.fans.some(n=>n>0));
      assert.ok(loaded.count>flat.count);
      assert.ok(Math.max(...loaded.fans)<-1.6*Math.max(...flat.fans.map(Math.abs)));
      const release=turn.travel(6,{edge:-.95});
      assert.ok(release.fans.some(n=>n<0)&&release.fans.some(n=>n>0));
      const next=turn.travel(26);
      assert.ok(next.fans.length&&next.fans.every(n=>n>0));
    }
  }finally{kit.ready=ready;}
});

test('a short powder hop throws a smaller two-sided cloud than a long drop',t=>{
  t.mock.method(Math,'random',()=>.5);
  for(const small of [true,false]){
    function land(frames){
      const {travel,mist}=crossing(.95,small);
      travel(frames,{air:.14});
      const {count}=travel(1,{air:0,speed:1,impact:1});
      const {centre,powder}=mist.attributes;
      const sides=new Set();
      for(let i=0;i<mist.instanceCount;i++){
        assert.ok(powder.getX(i)>0);
        sides.add(Math.sign(centre.getX(i)));
      }
      if(count)assert.equal(sides.size,2);
      return count;
    }
    assert.equal(land(3),0);
    const hop=land(9);
    assert.ok(hop>0&&land(24)>hop);
  }
});

test('a fast groomed carve sheds an overlapping veil, even with a smaller particle budget',t=>{
  t.mock.method(Math,'random',()=>.5);
  for(const small of [false,true]){
    const {travel,mist}=crossing(.42,small);
    travel(86,{powder:false,snow:{loose:.085,firm:.27},speed:20,sink:0});
    const {shape,centre}=mist.attributes;
    let count=0,last;
    for(let i=0;i<mist.instanceCount;i++){
      if(shape.getZ(i)||centre.getW(i)>.75)continue;
      const z=centre.getZ(i);
      if(count)assert.ok(Math.abs(last-z)<1);
      assert.ok(shape.getY(i)<.2);
      count++;
      last=z;
    }
    assert.ok(count>=15);
  }
});

test('the finest airborne crystals drift downwind after denser grains settle',t=>{
  t.mock.method(Math,'random',()=>.2);
  const {travel,ice}=crossing(.95);
  travel(12);
  const {count}=travel(37,{air:2});
  assert.ok(count>0);
  const {grain,motion}=ice.attributes;
  for(let i=0;i<count;i++){
    assert.ok(grain.getX(i)<.0055&&grain.getY(i)<.35);
    assert.ok(motion.getX(i)>0&&motion.getY(i)<0);
  }
  assert.equal(travel(20).count,0);
  assert.equal(travel(1,{rewinding:true,air:0}).count,0);
});
