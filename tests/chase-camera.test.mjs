import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, HemisphereLight, Matrix4, PerspectiveCamera, Vector3, Vector4 } from '../dist/vendor/three.module.js';
import { View, landingJolt, orientRider } from '../dist/view.js';
import { FreeRide } from '../dist/resort.js';
import { Run, makeCourse } from '../dist/course.js';
import { createRider } from '../dist/rider.js';

// Exercise the real follow rig, including projection, without a WebGL context.
function scene({aspect=1.6,reduced=false,ground=()=>2200}={}){
  const start={points:[[0,0],[0,-500]]};
  const course={start,ground,surface:ground,nearest:()=>null,area:()=>start,houseAt:()=>false,lifts:[],
    clearDistance:(x,z,dx,dz,limit)=>limit};
  const run=new FreeRide(course,true);
  run.speed=15;
  const camera=new PerspectiveCamera(57,aspect,.08,70000);
  const view=Object.assign(Object.create(View.prototype),{camera,reduced,contact:{},mountain:{driftAt:()=>0},
    graphics:{reset(){}},rider:{show(){}},noise:{userData:{elapsed:{}}},pass:{render(){}}});
  view.reset();
  function draw(mode=0,dt=1/60){
    const {x,z,heading}=run;
    const y=ground(x,z);
    const sample=d=>ground(x+d*Math.sin(heading),z-d*Math.cos(heading));
    view.follow(run,dt,mode,y,Math.atan((sample(10)-sample(-10))/20),heading);
    camera.updateMatrixWorld();
    return new Vector3(x,y+run.air+.8,z).project(camera);
  }
  return {run,camera,draw,view};
}

test('a change of chase lens or snow surface discards the old image for one frame',()=>{
  const {view,run,draw}=scene();
  const intervals=[];
  view.pass.render=(...args)=>intervals.push(args.at(-1));
  run.snowSession=0;
  draw();draw();draw(2);draw(2);draw(3);draw(3);
  run.snowSession=1;
  draw(3);draw(3);
  assert.deepEqual(intervals,[0,1/60,0,1/60,0,1/60,0,1/60]);
});

test('fresh snowfall diffuses the light even with motion disabled and restores it when clear',()=>{
  const {view,run,draw}=scene({reduced:true});
  view.sun={intensity:7.3,shadow:{intensity:1}};
  run.course.forest=true;
  const sky=new HemisphereLight(0x8cafff,0xefccd0,1.12),whiteout={value:0};
  view.noise.userData.sky={whiteout};
  view.weather={sky,noise:view.noise,direct:view.sun.intensity,ambient:sky.intensity};
  for(let i=0;i<2;i++){
    run.snowSession=2;
    draw();draw();
    assert.ok(view.sun.intensity<5&&sky.intensity>1.3);
    assert.ok(view.sun.shadow.intensity<.5);
    assert.ok(whiteout.value===1&&sky.groundColor.b>sky.groundColor.r);
    run.snowSession=i;
    draw();
    assert.deepEqual([view.sun.intensity,sky.intensity,view.sun.shadow.intensity],[7.3,1.12,1]);
    assert.deepEqual([whiteout.value,sky.color.getHex(),sky.groundColor.getHex()],[0,0x8cafff,0xefccd0]);
  }
});

test('frontflips dive down the line and corks tip to the same side in switch',()=>{
  const pivot=new Group();
  for(const yaw of [-1.4,0,.84])for(const direction of [-1,1]){
    const attitude=(switchStance,flip,cork)=>{
      orientRider(pivot,{yaw,switchStance,air:2,spin:0,flip,cork},0,0);
      return new Vector3(0,1,0).applyQuaternion(pivot.quaternion);
    };
    const normal=attitude(false,direction*.25,0),reverse=attitude(true,direction*.25,0);
    const travel=new Vector3(Math.sin(yaw),0,-Math.cos(yaw));
    assert.ok(travel.dot(normal)*direction<-.99&&normal.distanceTo(reverse)<.001);
    const tilt=direction*1.1;
    assert.ok(attitude(false,0,tilt).distanceTo(attitude(true,0,tilt))<.001);
  }
});

test('branch clearance follows the airborne rider and switches off inside the helmet',()=>{
  const {run,view,camera,draw}=scene({ground:(x,z)=>2650+.33*z});
  const target=new Vector4();
  view.noise.userData.sight={value:target};
  run.x=4362;run.z=-1737;run.air=1.5;
  for(const mode of [0,2,3]){
    draw(mode);
    const expected=new Vector3(run.x,run.course.ground(run.x,run.z)+run.air+.8,run.z).sub(camera.position);
    assert.ok(expected.distanceTo(target)<1e-6);
    assert.ok(Math.abs(target.w-expected.length())<1e-6);
  }
  draw(1);
  assert.equal(target.w,0);
});

function drift(grade=0){
  const {run,view}=scene({ground:(x,z)=>2200+grade*z});
  const mountain=Object.assign(()=>{},{driftAt:()=>.4,snowTopAt:(x,z)=>2200.48+grade*z,shadeAt:()=>0});
  Object.assign(view,{mountain, weather:{coating:{},sunlit:{}}, lightOffset:new Vector3(-64,34,-32),
    pass:{adaptLight(){}}, pivot:new Group(), rider:createRider(true), drawCrew(){},drawGate(){},spray(){},aimSun(){},follow(){}});
  view.pivot.add(view.rider.group);
  const draw=air=>{
    run.air=air;
    view.drawFree(run,1/60,0);
    return view.pivot.position.y;
  };
  return {run,draw,rider:view.rider,view};
}

test('snow bounce keeps the slope normal independent of the canopy shade',()=>{
  const {draw,view}=drift(.48),field=new Vector4();
  view.weather.slope={value:field};
  for(const shade of [1,0,.4]){
    view.noise.userData.shelter=()=>shade;
    draw(0);
    assert.ok(new Vector3(field.x,field.y,field.z).distanceTo(new Vector3(0,1,-.48).normalize())<1e-8);
    assert.equal(field.w,1-.76*shade);
  }
});

test('the contact patch stays under the pitched deck in a press and switches off in flight',()=>{
  const {run,draw,rider,view}=drift(.28);
  const baseFrame={value:new Matrix4()},nearBoard={value:false};
  view.noise.userData.deck={baseFrame,nearBoard};
  for(const press of [-1,1]){
    Object.assign(run,{butter:1,press,butterSpin:.31});
    draw(0);
    assert.ok(nearBoard.value);
    const tip=new Vector3(.12,.01,press*.6);
    const local=rider.equipment[0].localToWorld(tip.clone()).applyMatrix4(baseFrame.value);
    assert.ok(local.distanceTo(tip)<1e-6);
  }
  draw(2);
  assert.equal(nearBoard.value,false);
});

test('a steep landing brings the deck under the body before the last airborne frame',()=>{
  for(const grade of [-.35,.27,.54]){
    const {run,draw,rider}=drift(grade);
    run.spot=1;
    const deck=rider.equipment[0];
    let prev;
    for(let i=14;i>=0;i--){
      const height=i*.11;
      draw(height);
      const point=deck.getWorldPosition(new Vector3());
      point.y-=height;
      if(prev)assert.ok(prev.distanceTo(point)<.12);
      if(i===0)assert.ok(Math.abs(point.z)<.01);
      prev=point;
    }
  }
});

test('crossing the painted piste boundary neither drops the deck nor kicks it upwards',()=>{
  const {run,draw}=drift();
  run.speed=5;
  const start=draw(0);
  run.powder=true;
  assert.ok(Math.abs(draw(0)-start)<.06);
  for(let i=0;i<60;i++)draw(0);
  const deep=draw(0);
  assert.ok(start-deep>.2);
  run.powder=false;
  assert.ok(Math.abs(draw(0)-deep)<.06);
  for(let i=0;i<60;i++)draw(0);
  assert.ok(Math.abs(draw(0)-start)<.002);
});

test('a jump from a deep drift follows the deck smoothly back into the snow',()=>{
  const {run,draw}=drift();
  run.speed=18;
  run.powder=true;
  const start=draw(0);
  assert.ok(Math.abs(draw(.02)-start)<.075,'takeoff');
  for(let i=0;i<60;i++)draw(2);
  const before=draw(.02),touch=draw(0);
  assert.ok(Math.abs(touch-before)<.075,'touchdown');
  assert.ok(Math.abs(touch-start)<.015,'same snow depth');
});

test('switch changes shoulders smoothly on landing, independent of trick rotation',()=>{
  for(const goofy of [false,true])for(const aspect of [1.6,.46]){
    const {run,camera,draw}=scene({aspect});
    run.goofy=goofy;
    const initial=draw().x,offset=camera.position.x;
    assert.ok(Math.abs(offset)>.15);
    for(let i=0;i<60;i++){
      run.air=2*Math.sin(i*Math.PI/60);
      run.spin=i/60;
      assert.equal(Math.sign(draw().x),Math.sign(initial));
    }
    run.spin=run.air=0;
    run.switchStance=true;
    for(let i=0;i<90;i++){
      const last=camera.rotation.y,person=draw();
      assert.ok(Math.abs(camera.rotation.y-last)<.024);
      assert.ok(Math.abs(person.x)<.3&&Math.abs(person.y)<.7);
    }
    assert.ok(Math.abs(camera.position.x+offset)<.04);
  }
});

test('a fast rider sees the fall line beyond a crest before reaching it',()=>{
  for(const mode of [0,1]){
    const {run,camera,draw}=scene({ground:(x,z)=>2200+.5*Math.min(0,z+11)});
    run.speed=0;
    draw(mode);
    const idle=camera.rotation.x;
    run.speed=24;
    for(let i=0;i<90;i++)draw(mode);
    assert.ok(camera.rotation.x<idle-.035);
  }
});

test('a steep descent keeps the ridge above the horizon and the board above the controls',()=>{
  const {run,camera,draw}=scene({ground:(x,z)=>2200+.45*z});
  run.speed=14;
  draw();
  const ridge=new Vector3(0,2300,-1000).project(camera);
  const tail=new Vector3(0,2200+.45*.8,.8).project(camera);
  assert.ok(ridge.y>.45&&ridge.y<.96);
  assert.ok(tail.y>-.8);
});

test('the board clears the controls through a slow uphill traverse',()=>{
  const {run,camera,draw}=scene({ground:(x,z)=>2200-.17*z});
  for(let i=0;i<180;i++){
    run.speed=16-i/15;
    run.z-=run.speed/60;
    draw();
    const tail=new Vector3(0,run.course.ground(0,run.z+.82),run.z+.82).project(camera);
    assert.ok(tail.y>-.82);
  }
});

test('a high speed carve over rollers keeps the rider in frame and the camera above the slope',()=>{
  const ground=(x,z)=>2200+.36*z+.23*Math.sin(.53*z);
  for(const aspect of [1.6,.46])for(const fps of [30,60,120]){
    const {run,draw,camera}=scene({aspect,ground});
    run.speed=32;
    for(let i=0;i<4*fps;i++){
      const last=camera.rotation.x;
      run.edge=Math.cos(i/fps*3);
      run.heading+=run.edge*.42/fps;
      run.x+=Math.sin(run.heading)*30/fps;
      run.z-=Math.cos(run.heading)*30/fps;
      const body=draw(0,1/fps);
      const {x,y,z}=camera.position;
      assert.ok(y-ground(x,z)>.93);
      assert.ok(Math.abs(body.x)<.45&&Math.abs(body.y)<.65);
      if(i)assert.ok(Math.abs(camera.rotation.x-last)*fps<.95);
    }
  }
});

test('the chase camera absorbs a heavy landing without snapping its pitch at touchdown',()=>{
  const {run,draw,camera}=scene();
  draw();
  run.launch(11,0);
  let peak=0;
  for(let i=0;i<180;i++){
    const pitch=camera.rotation.x;
    run.step(1/60,{});
    const body=draw();
    peak=Math.max(peak,run.air);
    assert.ok(body.y>-.62&&body.y<.32);
    assert.ok(Math.abs(camera.rotation.x-pitch)<.004);
  }
  assert.ok(peak>6);
  assert.equal(run.landingGrade,'Heavy landing');
  assert.equal(run.air,0);
});

test('a big jump drops the lens and opens it out, then returns before touchdown',()=>{
  const fly=(v,options={},mode=0)=>{
    const {run,draw,camera}=scene(options);
    for(let i=0;i<60;i++)draw(mode);
    const frame=()=>({fov:camera.fov,above:camera.position.y-2200-run.air,back:Math.abs(camera.position.z-run.z)});
    const ground=frame();
    run.launch(v,0);
    let middle,last=ground;
    while(run.air>0){
      run.step(1/60,{});
      draw(mode);
      if(!middle&&run.vy<0)middle=frame();
      if(run.air>0)last=frame();
    }
    return {ground,middle,last};
  };
  const big=fly(11),hop=fly(3),still=fly(11,{reduced:true}),plain=fly(3,{reduced:true});
  assert.ok(big.middle.fov>big.ground.fov+5&&big.middle.back>big.ground.back+1.3,JSON.stringify(big));
  assert.ok(big.middle.above<big.ground.above-1.2);
  assert.ok(big.last.fov<big.ground.fov+3.5,JSON.stringify(big));
  assert.ok(hop.middle.fov<hop.ground.fov+1.5);
  assert.ok(Math.abs(still.middle.fov-still.ground.fov)<.01&&Math.abs(plain.middle.fov-plain.ground.fov)<.01);
});

test('on a steep slope or an arcade course a small hop leaves the big jump view alone',()=>{
  for(const grade of [.3,.7,1.2]){
    const {run,draw,view}=scene({ground:(x,z)=>2200+grade*z});
    run.speed=24;
    draw();
    // Leave the slope with only enough lift for a small roll.
    run.launch(3,0,grade);
    let peak=0;
    for(let i=0;i<240&&run.air>0;i++){
      const y=run.course.ground(run.x,run.z);
      run.z-=run.flightSpeed/60;
      run.inAir(1/60,{},0,run.course.ground(run.x,run.z)-y);
      draw();
      peak=Math.max(peak,view.loft);
    }
    assert.ok(peak<.1,grade+': '+peak);
  }
  const course=makeCourse(0),run=new Run(course,true),{view}=scene();
  run.s=200;run.speed=24;run.launch(6+24*.11,0);
  view.sky={style:{}};
  let last=0;
  for(let i=0;i<240&&run.air>0;i++){
    run.s+=24/60;
    run.inAir(1/60,{},0);
    view.follow(run,1/60,0,course.ground(run.x,run.s),Math.atan((course.ground(run.x,run.s+10)-course.ground(run.x,run.s-10))/20),0);
    if(run.air>0)last=view.loft;
  }
  assert.ok(last<.35,'arcade: '+last);
});

test('a landing jolts the lens in proportion to the impact, then settles, and rewinds exactly',()=>{
  const ages=Array.from({length:60},(_,i)=>i/100), peak=hit=>Math.max(...ages.map(t=>landingJolt(t,hit)));
  assert.equal(landingJolt(0,1),0);
  assert.equal(landingJolt(-1,1),0);
  assert.equal(landingJolt(.1),0);
  assert.ok(peak(1)>.08&&peak(1)<.15);
  assert.ok(Math.abs(peak(.4)-.4*peak(1))<1e-9);
  assert.ok(ages.filter(t=>t>.45).every(t=>Math.abs(landingJolt(t,1))<.006));
  assert.equal(landingJolt(.6,1),0);
});

test('jumping again straight after a hard landing does not snap the lens back up',()=>{
  // Compare with the same hop and no impact, which leaves only the jolt.
  const lens=impact=>{
    const {run,draw,camera}=scene(), out=[];
    draw();
    Object.assign(run,{time:5,touchdown:5,impact});
    for(let i=0;i<30;i++){
      run.time+=1/60;
      if(i===5)run.air=.14;
      draw();
      out.push(camera.position.y);
    }
    return out;
  };
  const still=lens(0), jolts=lens(1).map((y,i)=>still[i]-y);
  assert.ok(Math.max(...jolts)>.08);
  for(let i=1;i<jolts.length;i++)assert.ok(Math.abs(jolts[i]-jolts[i-1])<.05,jolts.join());
});

test('a loaded carve rolls the horizon further than a gentle one, up to a few degrees',()=>{
  const roll=edge=>{
    const {run,draw,camera}=scene();
    run.speed=30;
    for(let i=0;i<180;i++){run.edge=edge;run.heading+=edge*.42/60;draw();}
    return Math.abs(camera.rotation.z);
  };
  const soft=roll(.3), hard=roll(1);
  assert.ok(hard>2.5*soft&&hard>.05&&hard<.125,[soft,hard].join());
});

test('a grazing wall eases the boom over the open shoulder before a projecting balcony',()=>{
  for(const sign of [-1,1]){
    const {draw,run,camera}=scene();
    run.goofy=sign>0;
    run.course.houseAt=(x,z,r)=>Math.hypot(Math.max(0,1.9-sign*x),Math.max(0,z))<=r;
    let last;
    for(let i=0;i<110;i++){
      run.z=10-i*.2;
      const rider=draw();
      const x=sign*camera.position.x;
      if(i===0)assert.ok(x>1.3);
      if(last!==undefined)assert.ok(Math.abs(last-x)<.25);
      if(camera.position.z<0)assert.ok(1.9-x>1.6);
      assert.ok(Math.abs(rider.x)<.3&&Math.abs(rider.y)<.7);
      last=x;
    }
    assert.ok(last<-.6);
  }
});

test('releasing a building obstruction does not fling the camera back in one frame',()=>{
  const {draw,run,camera}=scene();
  draw();
  const radius=()=>Math.hypot(camera.position.x,camera.position.z);
  const full=radius(),clear=run.course.clearDistance;
  run.course.clearDistance=()=>2.8;
  draw();
  assert.ok(radius()<=2.80001);
  run.course.clearDistance=clear;
  draw();
  assert.ok(radius()>2.8&&radius()<3.15);
  for(let i=0;i<60;i++)draw();
  assert.ok(Math.abs(radius()-full)<.01);
});

test('reduced motion avoids shoulder sweeps, speed zoom and impact shake',()=>{
  for(const mode of [0,1]){
    const {draw,run,camera}=scene({reduced:true});
    draw(mode);
    const {fov}=camera,side=camera.position.x;
    Object.assign(run,{speed:31,edge:1,switchStance:true,landing:1,impact:1});
    for(let i=0;i<60;i++)draw(mode);
    assert.equal(camera.fov,fov);
    assert.equal(Math.abs(camera.rotation.z),0);
    assert.equal(camera.position.x,side);
  }
});
