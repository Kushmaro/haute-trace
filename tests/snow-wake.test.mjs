import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from '../dist/vendor/three.module.js';
import { snowWear } from '../dist/snow-wear.js';
import { snowSpray } from '../dist/snow-contact.js';
import { kit } from '../dist/kit.js';

function wake({sun=-1,sunlit=1,phone=false,powder=true,firm=0,reduced=false}={}){
  const scene=new Scene(),wear=snowWear(),light=new Vector3(sun,1,0);
  const run={time:0,x:0,z:0,board:true,yaw:0,heading:0,edge:1,slip:.18,speed:14,free:true,
    altitude:2600,course:{surface:()=>2600},powder,snow:{loose:powder?.85:0,firm}};
  const spray=snowSpray(scene,light,false,phone,{value:sunlit},wear,reduced);
  function draw(change={}){
    Object.assign(run,change);
    run.time+=1/60;
    wear.update(run);
    spray(run,powder?2600.33:2600,1/60);
  }
  for(let i=0;i<15;i++)draw();
  const [billows,flakes]=scene.children;
  const shadow=()=>{
    const {data,width}=wear.map.image;
    let m=0,x=0;
    for(let i=width**2;i<data.length;i++){
      m+=data[i];x+=data[i]*(wear.mist.x+(i%width+.5)/4);
    }
    return {mass:m,x:x/m};
  };
  return {draw,shadow,wear,fog:billows.geometry,ice:flakes.geometry};
}

test('powder veils the snow downsun, vanishes in shade and rewinds without erasing pressure',t=>{
  t.mock.method(Math,'random',()=>.5);
  const {draw,shadow,wear}=wake();
  const lit=shadow();
  assert.ok(lit.mass>0&&lit.x>wake({sun:1}).shadow().x+.35);
  assert.equal(wake({sunlit:0}).shadow().mass,0);
  wear.stamp(0,0,.4,1,.05);
  const {data,width}=wear.map.image;
  const pressure=data.slice(0,width**2);
  assert.ok(pressure.some(Boolean));
  draw({rewinding:true,time:.2});
  assert.equal(shadow().mass,0);
  assert.deepEqual(data.slice(0,width**2),pressure);
});

test('billows and tumbling chips share live mountain lighting and reuse the moving wake shadow',()=>{
  const scene=new Scene(),sunlit={value:1},wear=snowWear(),sun=new Vector3(22,8.6,-88);
  snowSpray(scene,sun,true,false,sunlit,wear);
  const [mist,chips]=scene.children.map(mesh=>mesh.material);
  assert.equal(scene.children.length,2);
  sunlit.value=.13;
  for(const material of [mist,chips]){
    assert.ok(material.lights);
    const u=material.uniforms;
    assert.equal(u.sunlit.value,.13);
    assert.ok(u.sun.value.equals(sun.clone().normalize()));
    assert.ok(u.directionalShadowMap&&u.directionalShadowMatrix&&u.hemisphereLights);
  }
  wear.update({x:-10,z:113,time:1,snowSession:2});
  assert.equal(mist.uniforms.wakeMap.value,wear.map);
  assert.equal(mist.uniforms.mistOrigin.value,wear.mist);
  const arcade=new Scene();
  snowSpray(arcade,sun,false,true);
  assert.ok(!arcade.children[0].material.defines.MIST_SHADE);
});

test('the mobile wake retains glints and a translucent sheet with a smaller particle budget',t=>{
  t.mock.method(Math,'random',()=>.56);
  const ready=kit.ready;
  try{
    kit.ready=true;
    const full=wake(),mobile=wake({phone:true}),hard=wake({powder:false,firm:1});
    assert.ok(full.fog.instanceCount>mobile.fog.instanceCount);
    assert.ok(mobile.ice.drawRange.count<full.ice.drawRange.count);
    assert.ok(hard.ice.drawRange.count<mobile.ice.drawRange.count);
    for(const {fog,ice} of [full,mobile]){
      const {shape}=fog.attributes;
      const charge=Array.from({length:fog.instanceCount},(_,i)=>shape.getZ(i));
      assert.ok(charge.some(n=>n>0)&&charge.includes(0));
      const {motion}=ice.attributes;
      assert.ok(motion.getX(0)<0&&motion.getZ(0)<0);
      assert.ok(motion.array.every(Number.isFinite));
    }
  }finally{kit.ready=ready;}
});

test('on takeoff the airborne fraction drifts in the wind after the heavier fragments settle',t=>{
  t.mock.method(Math,'random',()=>.65);
  const {fog,ice,draw}=wake();
  for(let i=0;i<37;i++)draw({air:2});
  assert.equal(ice.drawRange.count,0);
  assert.ok(fog.instanceCount>0);
  const at=fog.attributes.centre.getX(0);
  draw();
  assert.ok(fog.attributes.centre.getX(0)>at);
  for(let i=0;i<80;i++)draw();
  assert.equal(fog.instanceCount,0);
});

test('a hard carve on a groomed piste raises a standing wall of snow, a gentle one does not',t=>{
  t.mock.method(Math,'random',()=>.5);
  const wall=(edge,phone,reduced)=>{
    const {draw,fog,shadow}=wake({powder:false,firm:.3,phone,reduced});
    draw({edge,speed:19,yaw:edge*.3,slip:0});
    for(let i=0;i<150;i++)draw();
    const {centre,powder}=fog.attributes;
    let packed=0;
    for(let i=0;i<fog.instanceCount;i++){
      packed=Math.max(packed,powder.getY(i));
      assert.ok(Number.isFinite(centre.getX(i)+centre.getY(i)));
    }
    return {packed,count:fog.instanceCount,shade:shadow().mass};
  };
  for(const phone of [false,true]){
    const hard=wall(1,phone),soft=wall(.1,phone);
    assert.ok(hard.packed>.4&&soft.packed===0,JSON.stringify([hard,soft]));
    assert.ok(hard.count>=soft.count);
    assert.ok(hard.shade>2*soft.shade);
    assert.equal(wall(1,phone,true).packed,0,'reduced motion');
  }
});
