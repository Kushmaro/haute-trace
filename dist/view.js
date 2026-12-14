import * as T from './vendor/three.module.js';
import { createRider } from './rider.js';
import { buildTerrain } from './terrain.js';
import { buildMountain } from './mountain.js';
import { rampHeight } from './course.js';

const tau=2*Math.PI;
const ease=(a,b,speed,dt)=>a+(b-a)*(1-Math.exp(-speed*dt));

function powder(scene) {
  const count=240, flakes=new Float32Array(count*3);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(flakes,3));
  const sprite=document.createElement('canvas');
  sprite.width=sprite.height=32;
  const ctx=sprite.getContext('2d');
  const fade=ctx.createRadialGradient(16,16,1,16,16,16);
  fade.addColorStop(0,'white');fade.addColorStop(.35,'#ffffffcd');fade.addColorStop(1,'#ffffff00');
  ctx.fillStyle=fade;ctx.fillRect(0,0,32,32);
  const particles=new T.Points(geo,new T.PointsMaterial({map:new T.CanvasTexture(sprite),size:.24,transparent:true,opacity:.64,depthWrite:false}));
  particles.frustumCulled=false;
  scene.add(particles);
  const velocity = Array.from({length:count},()=>new T.Vector3());
  const up=new T.Vector3(0,1,0);
  let n=0;
  return (run,y,dt)=>{
    const {x,s,speed,turn,air,brake,crash}=run;
    const intensity=Math.abs(turn)+(brake?.8:0)+crash;
    const amount=air || speed<2 ? 0 : (190+intensity*690)*dt;
    for(let i=0;i<amount;i++){
      n=(n+1)%count;
      const side=Math.abs(turn)<.1?(i%2?1:-1):-Math.sign(turn);
      const dx=side*(.04+Math.random()*.24),dz=.1+Math.random()*speed*dt;
      const a=run.free?run.yaw:0;
      flakes[3*n]=x+dx*Math.cos(a)-dz*Math.sin(a);
      flakes[3*n+1]=y+.1;
      flakes[3*n+2]=(run.free?run.z:-s)+dx*Math.sin(a)+dz*Math.cos(a);
      velocity[n].set(side*(.35+Math.random()*(1.1+intensity*5)),(1.6+intensity*3.6)*Math.random(),Math.random()*1.7).applyAxisAngle(up,-a);
    }
    for(let i=0;i<count;i++){
      const v=velocity[i];
      v.y-=13*dt;
      flakes[3*i]+=v.x*dt;
      flakes[3*i+1]+=v.y*dt;
      flakes[3*i+2]+=v.z*dt;
    }
    geo.attributes.position.needsUpdate=true;
    particles.visible=run.time>.06;
  };
}

export class View {
  constructor(canvas,sky) {
    this.sky=sky;
    this.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=T.PCFShadowMap;
    this.camera=new T.PerspectiveCamera(57,1,.08,360);
    this.resize();
  }

  resize() {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.7,Math.sqrt(2350000/(innerWidth*innerHeight))));
    this.renderer.setSize(innerWidth,innerHeight,false);
    this.camera.aspect=innerWidth/innerHeight;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    if(!this.scene) return;
    this.sun.shadow.dispose();
    this.ghost=null;
    const resources=new Set();
    this.scene.traverse(o=>{
      if(o.isInstancedMesh) o.dispose();
      if(o.geometry) resources.add(o.geometry);
      if(o.material) {
        resources.add(o.material);
        if(o.material.map) resources.add(o.material.map);
      }
    });
    resources.forEach(r=>r.dispose());
    this.scene=this.mountain=null;
  }

  load(c,board) {
    this.dispose();
    const scene=this.scene=new T.Scene();
    scene.fog=new T.FogExp2(c.forest?0xd4c0db:0xd3e6fb,c.free?.000235:.0068);
    this.camera.far=c.free?12500:360;
    this.mountain=c.free?buildTerrain(c,scene):buildMountain(c,scene);
    const sun=this.sun=new T.DirectionalLight(c.forest?0xffcca2:0xfff1de,c.forest?2.45:1.95);
    sun.castShadow=true;
    sun.shadow.mapSize.set(1536,1536);
    Object.assign(sun.shadow.camera,{left:-43,right:43,top:43,bottom:-43,near:.1,far:190});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias=.035;
    sun.shadow.bias=-.00015;
    scene.add(sun,sun.target,new T.HemisphereLight(c.forest?0xb6baf8:0xc9e1ff,0xd3deff,1.97));
    this.rider=createRider(board,board?0x008698:0xff3914);
    this.rider.group.traverse(o=>{ if(o.isMesh) o.castShadow=true; });
    this.pivot=new T.Group();
    this.rider.group.position.y=-.83;
    this.pivot.add(this.rider.group);
    scene.add(this.pivot);
    this.spray=powder(scene);
    this.sky.classList.toggle('forest',!!c.forest);
    this.reset();
  }

  reset() {
    this.camYaw=0; this.lean=0; this.camJump=0;
    this.camPitch=0; this.camX=null;
  }

  drawGhost(frame,run) {
    if(!this.ghost) {
      this.ghost=createRider(run.board);
      const mat=new T.MeshBasicMaterial({color:0x128cc4,transparent:true,opacity:.24,depthWrite:false});
      this.ghost.group.traverse(o=>{ if(o.isMesh) o.material=mat; });
      this.scene.add(this.ghost.group);
    }
    const {x,s,yaw,air,flip,spin}=frame;
    const c=run.course;
    const group=this.ghost.group;
    const ramp=c.ramps.find(r=>r.s>=s);
    const y=c.ground(x,s)+air+rampHeight(ramp,x,s);
    group.visible=true;
    group.position.set(x,y+.03,-s);
    group.rotation.set(-Math.atan(c.grade)+flip*tau,-yaw-spin*tau,0,'ZXY');
    this.ghost.pose(frame);
  }

  drawFree(run,dt,mode,grab){
    const {x,z,yaw,turn,ride,air,speed,crash,course:c}=run;
    const {camera,pivot,sun}=this, {sin,cos,atan2,atan,max}=Math;
    this.mountain(run);
    const y=c.ground(x,z), fx=sin(yaw), fz=-cos(yaw);
    const slope=d=>(c.ground(x+fx*d,z+fz*d)-c.ground(x-fx*d,z-fz*d))/(2*d);
    const pitch=atan(slope(2)), roll=atan((c.ground(x-fz*2,z+fx*2)-c.ground(x+fz*2,z-fx*2))*.25*cos(pitch));
    const trickRise=Math.min(1,air*2);
    pivot.visible=!ride;
    pivot.position.set(x,y+air+.87,z);
    pivot.rotation.set(pitch*(1-trickRise*.7)+run.flip*tau,-yaw-run.spin*tau,roll*(1-trickRise),'YXZ');
    if(!air){
      pivot.position.y=y+.05;
      pivot.translateY(.83);
    }
    this.rider.pose({time:run.time,turn,tuck:max(run.tuck,run.charge*.72),brake:+run.brake,air,
      grab:grab*trickRise,crash:Math.min(1,crash*3),speed});
    this.spray(run,y,dt);
    const init=this.camX===null||this.onLift!==!!ride||Math.hypot(x-this.camX,z-this.camZ)>12;
    this.onLift=!!ride;
    this.camX=x;this.camZ=z;
    const delta=yaw-this.camYaw;
    this.camYaw=init?yaw:this.camYaw+ease(0,atan2(sin(delta),cos(delta)),10,dt);
    const u=sin(this.camYaw),v=cos(this.camYaw);
    if(ride){
      const size=[1,.72,1.65][mode];
      const px=x-(9*u+6*v)*size,pz=z+(9*v-6*u)*size;
      camera.position.set(px,max(c.ground(px,pz)+2.2,run.altitude+3.1*size),pz);
      camera.lookAt(x+u*3,run.altitude+.9,z-v*3);
      this.lean=0;
    }else{
      const back=[6.15,3.8,10][mode],rise=[3.05,1.92,4.7][mode];
      const px=x-u*back,pz=z+v*back;
      const ref=atan(slope(10));
      this.camPitch=init?ref:ease(this.camPitch,ref,7,dt);
      this.camJump=init?0:ease(this.camJump,air*.66,9,dt);
      this.lean=ease(this.lean,turn*.043,5,dt);
      const py=max(c.ground(px,pz)+1.55,y+rise-this.camPitch*back+this.camJump);
      camera.position.set(px,py,pz);
      camera.rotation.set(atan2(y+rise*.66+this.camJump*1.12-py,back),-this.camYaw,-this.lean,'YXZ');
    }
    camera.fov=ease(camera.fov,(camera.aspect<.87?69:56)+speed*.26,5,dt);
    camera.updateProjectionMatrix();
    this.sky.style.transform='translate3d('+(-u*17)+'%, '+(Math.max(-.25,Math.min(.25,camera.rotation.x))*45)+'%,0) rotate('+this.lean+'rad)';
    sun.target.position.set(x+fx*10,run.altitude-3,z+fz*10);
    sun.position.set(c.forest?68:-56,c.forest?65:75,c.forest?-18:27).add(sun.target.position);
    this.renderer.render(this.scene,camera);
  }

  draw(run,dt,mode=0,grab=false,ghost) {
    if(run.free)return this.drawFree(run,dt,mode,grab);
    const {course:c,s,x,turn,yaw,time,board,air,speed,crash}=run;
    const {camera,renderer,pivot,rider,sun}=this;
    const ramp=c.ramps[run.nextRamp];
    const y=c.ground(x,s)+rampHeight(ramp,x,s);
    const grade=(c.ground(x,s+1)-c.ground(x,s-1))*.5;
    const roll=(c.ground(x+1,s)-c.ground(x-1,s))*.5;
    const pitch=Math.atan(grade)+(rampHeight(ramp,x,s)?(s-ramp.s+10)*.036:0);
    const trickRise=air ? Math.min(1,air*2):0;
    pivot.position.set(x,y+air+.86,-s);
    pivot.rotation.set(pitch*(1-trickRise*.7)+run.flip*tau,-yaw-run.spin*tau,Math.atan(roll),'ZXY');
    rider.pose({time,turn,tuck:Math.max(run.tuck,run.charge*.72),brake:+run.brake,air,
      grab:grab*trickRise,crash:Math.min(1,crash*3),speed});
    if(ghost && ghost.s>run.s-2 && Math.hypot(ghost.x-x,ghost.s-s)>1.65) this.drawGhost(ghost,run);
    else if(this.ghost) this.ghost.group.visible=false;
    this.spray(run,y,dt);
    this.mountain(s,time);

    const close=mode===1, far=mode===2;
    const back=far?10:close?3.9:6.25;
    const rise=far?4.7:close?1.86:2.99;
    const refPitch=Math.atan((c.base(s+16)-c.base(s-8))/24);
    const path=Math.atan((c.center(s+15)-c.center(s))/15);
    const init=this.camX===null;
    const cx=x-Math.sin(path)*back;
    this.camX=init?cx:ease(this.camX,cx,11,dt);
    this.camYaw=init?path:ease(this.camYaw,path+.22*turn,5,dt);
    this.camPitch=init?refPitch:ease(this.camPitch,refPitch,5,dt);
    this.camJump=ease(this.camJump,air*.66,9,dt);
    this.lean=ease(this.lean,turn*.042,4,dt);
    camera.position.set(this.camX, c.ground(x,s)+rise-Math.sin(refPitch)*back+this.camJump,-s+Math.cos(path)*back);
    camera.rotation.set(this.camPitch-(far?.13:.10)+this.camJump*.022,-this.camYaw,-this.lean,'YXZ');
    camera.fov=ease(camera.fov, (camera.aspect<.87 ? 69:56)+speed*.26,5,dt);
    camera.updateProjectionMatrix();
    this.sky.style.transform='translate3d('+(-this.camYaw*25)+'%, '+((this.camPitch+.3)*46+this.camJump*1.6)+'%, 0) rotate('+this.lean+'rad)';
    sun.target.position.set(x,y-4,-s-16);
    sun.position.set(c.forest?78:-56,c.forest?52:75,c.forest?-15:27).add(sun.target.position);
    renderer.render(this.scene,camera);
  }
}
