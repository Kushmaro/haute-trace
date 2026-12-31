import { groundDrift, snowfall } from './weather.js';
import { cloudShadow } from './atmosphere.js';
import { snowPickup } from './snow-coat.js';
import { Graphics } from './graphics.js';
import { lens, paceAt, speedPass } from './speed.js';
import { helmetEye, setEye, poseArms } from './helmet.js';
import { forearms } from './body.js';
import { inTunnel, liftEye } from './lifts.js';
import { atmosphere, snowNoise } from './alpine.js';
import { createTunnel } from './tunnel.js';
import * as T from './vendor/three.module.js';
import { createRider, snowContact, outfit, jacketSleeves } from './rider.js';
import { createTraffic } from './traffic.js';
import { funProps } from './funslopes.js';
import { buildTerrain } from './terrain.js';
import { phone } from './landscape.js';
import { buildMountain } from './mountain.js';
import { rampHeight } from './course.js';
import { kit, loadKit, release } from './kit.js';
import { tracks, snowSpray } from './snow-contact.js';
export { TRACK, tracks } from './snow-contact.js';

const tau=2*Math.PI;
const aerialLift=type=>/chair|gondola|cable_car|mixed_lift/.test(type||'');
const ease=(a,b,speed,dt)=>a+(b-a)*(1-Math.exp(-speed*dt));

// The oncoming air and gravity as the turned, tumbling rider feels them.
const upright=new T.Quaternion(), feel={flow:new T.Vector3(),down:new T.Vector3()};
function wind(pivot,s){
  const heading=s.heading??s.yaw;
  upright.copy(pivot.quaternion).invert();
  feel.flow.set(-Math.sin(heading),0,Math.cos(heading)).applyQuaternion(upright);
  feel.down.set(0,-1,0).applyQuaternion(upright);
  return feel;
}

const flightWeight=air=>T.MathUtils.smoothstep(air,0,1.85);

// Spin around the local slope normal. This keeps both edges on the snow
// in switch and across a sloping box, even on a steep fall line.
export function orientRider(pivot,s,pitch,roll,ground){
  const rise=flightWeight(s.air);
  pivot.rotation.set(pitch*(1-rise),-s.yaw,roll*(1-rise),'YXZ');
  if(ground!==undefined){
    // At touchdown the pivot is 83 cm up the slope normal. Ease towards
    // that point before contact instead of jumping downhill in one frame.
    pivot.position.set(s.x,ground+s.air+.86*rise,s.z);
    pivot.translateY(.83*(1-rise));
  }
  pivot.rotateY(-tau*(s.spin+(s.butterSpin||0)+(s.catchTurn||0)+(s.slide||0)*.25));
  pivot.rotateX(s.flip*tau);
  pivot.rotateZ(s.cork||0);
  // Change the leading foot inside the flip. Rotating that foot first
  // would turn a frontflip into a backflip when riding switch.
  if(s.switchStance)pivot.rotateY(Math.PI);
}

// Estimate the centre of mass from the posed joints so the knees can pull
// the board towards the jacket without making the head orbit the boots.
// Lump 65% of the weight 28 cm above the hips and the rest at the joints.
const mass=new T.Vector3(),shovel=new T.Vector3();
export function centerFlight({group,rig},air){
  group.position.set(0,-.83,0);
  if(!air)return;
  const {torso,limbs}=rig;
  mass.set(0,.28,0).applyQuaternion(torso.quaternion).add(torso.position).multiplyScalar(.65);
  for(const {sleeve,glove,thigh,shin} of limbs){
    mass.addScaledVector(sleeve.position,.025).addScaledVector(glove.position,.015);
    mass.addScaledVector(thigh.position,.065).addScaledVector(shin.position,.07);
  }
  // Give control back to the base of the deck near either snow contact.
  group.position.lerp(mass.multiply(group.scale).negate(),flightWeight(air));
}

function freestylePose(s){
  // A small natural hop keeps the trick loaded. Save the ollie animation
  // until the rider releases, or the roller turns into a real jump.
  return {charge:s.chargePose??s.charge,wind:s.wind,pop:s.hop?0:s.pop,spot:s.spot,landing:s.landing,rebound:s.rebound,
    crashProgress:s.crash?1-s.crash:0,crashSide:s.crashSide,slam:s.slam,landingGrade:s.landingGrade,catchTurn:s.catchTurn,
    switchStance:s.stance,reversed:!!s.switchStance,tweak:s.tweak,grind:s.grind,slide:s.slide,press:s.press,balance:s.balance,
    railPhase:s.railPhase,railTuck:s.rail?.tuck,fromRail:!!s.lastRail,
    steer:s.turn,inclination:s.inclination,pump:s.pump,lip:s.lip,impact:s.impact,touchdownAge:s.time-s.touchdown,
    goofy:!!s.goofy,boardType:s.boardType,flex:s.flex,release:s.release,slip:s.slip,butter:s.butter,butterSpin:s.butterSpin,popFoot:s.popFoot,
    spin:s.spin,flip:s.flip,rotations:s.rotations};
}

// Bake the sky and snowy lower hemisphere once for this sun and weather.
// The panorama fills the reflection horizon even when the real DEM is loaded.
function reflections(renderer,light=new T.Vector3(-64,34,-32),evening=false,storm=false){
  const room=new T.Scene();
  room.fog=new T.FogExp2(evening?0xf9cfbd:0xdce9fc);
  const noise=atmosphere(room,light,evening,true);
  if(storm)room.children[0].material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <colorspace_fragment>',`
      vec3 overcast=mix(vec3(.39,.50,.68),vec3(.69,.78,.89),smoothstep(-.4,.75,n.y));
      gl_FragColor.rgb=mix(gl_FragColor.rgb,overcast,.88);
      #include <colorspace_fragment>`);
  };
  const maker=new T.PMREMGenerator(renderer), target=maker.fromScene(room,.02,.1,12000);
  maker.dispose();
  noise.dispose();
  release(room);
  return target;
}

// The tips plane higher at speed, while the rider still cuts through the drift.
function immersion(bank,speed,boardType){
  const pace=T.MathUtils.smoothstep(speed,1,18);
  const sink=T.MathUtils.smoothstep(bank,0,.11)*(.23-.18*pace)+bank*(.49-.305*pace);
  return boardType==='powder'?sink*(1-.38*pace):sink;
}

// A small turntable of your rider for the Your rider screen. It has its own
// renderer, so it works from the main menu before any mountain is loaded;
// stop() frees it when the screen closes.
export function riderPreview(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(30,1,.1,20);
  const sun=new T.DirectionalLight(0xfff1de,2.4);sun.position.set(-2,4,3);
  scene.add(sun,new T.HemisphereLight(0xc6deff,0xd3deff,1.7));
  camera.position.set(0,1.25,4.3);camera.lookAt(0,.78,0);
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let rider=null, stance=null, frame=0, alive=true, shown=null, shine;
  scene.environmentIntensity=.62;
  const draw=t=>{
    if(!alive)return;
    const w=canvas.clientWidth||240, h=canvas.clientHeight||200;
    if(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio())){
      renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    }
    if(rider){
      rider.group.rotation.y=Math.PI+.6*Math.sin(t/1400);
      // Ride from a glide up to full speed and back, so the clothes show both.
      if(!still)rider.pose({...stance,time:t/1000,speed:13-10*Math.cos(t/2600)});
    }
    renderer.render(scene,camera);
    frame=requestAnimationFrame(draw);
  };
  frame=requestAnimationFrame(draw);
  return {
    show(board,look,goofy,boardType){
      shown=[board,look];
      if(!kit.ready)loadKit().then(ok=>{if(ok&&alive&&shown[0]===board&&shown[1]===look)this.show(board,look,goofy,boardType);});
      if(rider){scene.remove(rider.group);release(rider.group);}
      if(kit.ready)scene.environment=(shine ||= reflections(renderer)).texture;
      rider=createRider(board,look.jacket,look);
      stance={speed:8,time:.6,turn:.35,goofy,boardType};
      rider.pose(stance);
      scene.add(rider.group);
    },
    stop(){if(!alive)return;alive=false;cancelAnimationFrame(frame);shine?.dispose();renderer.dispose();renderer.forceContextLoss?.();}
  };
}

// Lets the page draw and respond. A hidden page gets no animation frames.
const breath=()=>new Promise(done=>{
  requestAnimationFrame(()=>setTimeout(done));
  setTimeout(done,120);
});

// A touchdown drops the lens, then springs it back once, in metres. It follows
// from the time since landing, so a rewind passes through the same jolt.
export function landingJolt(age,impact=0){
  return age>=0&&age<.6?.21*impact*Math.exp(-age*8)*Math.sin(age*17):0;
}

export class View {
  constructor(canvas,sky,quality) {
    this.graphics=new Graphics(quality,phone);
    this.sky=sky;
    this.crew=new Map();
    this.others=[];
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:true,powerPreference:'high-performance'});
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=T.PCFShadowMap;
    this.camera=new T.PerspectiveCamera(57,1,.08,360);
    this.resize();
  }

  setGraphics(quality){
    this.graphics=new Graphics(quality,phone);
    if(this.scene){
      this.pass.dispose();
      this.pass=speedPass(this.renderer,this.lightOffset,this.graphics.tier,this.noise);
      this.sun.shadow.dispose();
      this.sun.shadow.map=null;
      this.configureShadows();
    }
    this.resize();
  }

  configureShadows(){
    const samples=this.noise?.userData.samples;
    if(samples)samples.value=[4,6,9,13][this.graphics.tier];
    if(this.noise?.userData.parallax)this.noise.userData.parallax.value=this.graphics.tier>=2;
    const {shadow}=this.sun;
    const resolution=Math.min(this.graphics.shadows,this.renderer.capabilities.maxTextureSize);
    const reach=[28,37,48,62][this.graphics.tier];
    shadow.mapSize.set(resolution,resolution);
    this.texel=2*reach/resolution;
    this.shadowRight=new T.Vector3().crossVectors(this.sun.up,this.lightOffset).normalize();
    this.shadowUp=new T.Vector3().crossVectors(this.lightOffset,this.shadowRight).normalize();
    Object.assign(shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:.1,far:220});
    shadow.camera.updateProjectionMatrix();
    shadow.normalBias=.014;
    shadow.bias=-.000032;
  }

  // Move the shadow projection by whole texels. A planted edge or a lift
  // cable then has the same coverage as the camera slides across a slope.
  aimSun(x,y,z){
    const target=this.sun.target.position.set(x,y,z);
    for(const axis of [this.shadowRight,this.shadowUp]){
      const cell=axis.dot(target)/this.texel;
      target.addScaledVector(axis,(Math.round(cell)-cell)*this.texel);
    }
    this.sun.position.copy(this.lightOffset).add(target);
  }

  adapt(dt){
    if(this.graphics.sample(dt))this.resize();
  }

  resize() {
    const ratio=this.graphics.ratio(innerWidth,innerHeight,window.devicePixelRatio);
    this.renderer.setDrawingBufferSize(innerWidth,innerHeight,ratio);
    this.camera.aspect=innerWidth/innerHeight;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    if(!this.scene) return;
    this.sun.shadow.dispose();
    this.pass.dispose();
    this.noise?.dispose();
    this.fresh=null;
    this.ghost=null;
    this.crew=new Map();
    this.gate=null;
    for(const scene of [this.scene,this.tunnel?.scene])release(scene);
    this.scene=this.mountain=this.tunnel=this.traffic=null;
    // At the menu, child nodes still point to their parent scene and
    // the snow effects hold terrain samplers. Release both references.
    this.sun=this.pivot=this.rider=this.arms=this.contact=null;
    this.pass=this.noise=this.weather=this.snowfall=this.blowing=this.spray=this.trail=this.fun=null;
  }

  environment(evening,storm){
    if(!kit.ready)return;
    const key=(evening?'evening':'day')+(storm?'-snow':'');
    if(this.skyKey!==key){
      this.shine?.dispose();
      this.shine=reflections(this.renderer,this.lightOffset,evening,storm);
      this.skyKey=key;
    }
    this.scene.environment=this.shine.texture;
    this.scene.environmentIntensity=storm?.48:.64;
  }

  load(c,board,look=outfit(board),storm=false) {
    this.dispose();
    const scene=this.scene=new T.Scene();
    scene.fog=new T.FogExp2(c.forest?0xb7abc3:0x99bce0,c.free?.000090:.0068);
    this.camera.far=c.free?70000:360;
    this.lightOffset=c.forest?new T.Vector3(22,8.6,-88):new T.Vector3(-64,34,-32);
    this.environment(!!c.forest,storm);
    this.noise=c.free||kit.ready?atmosphere(scene,this.lightOffset,c.forest,!c.free):snowNoise();
    this.noise.userData.sky.whiteout={value:Number(storm)};
    if(c.free)this.noise.userData.sight={value:new T.Vector4(0,0,0,0)};
    this.snowfall=c.free?snowfall(scene,c.forest,phone):null;
    this.blowing=c.free?groundDrift(scene,c.forest,phone):null;
    this.mountain=c.free?buildTerrain(c,scene,this.noise,this.lightOffset):buildMountain(c,scene,this.noise);
    this.pass=speedPass(this.renderer,this.lightOffset,this.graphics.tier,this.noise);
    const sun=this.sun=new T.DirectionalLight(c.forest?0xffb869:0xffe3bd,c.forest?7.3:4.65);
    sun.castShadow=true;
    if(c.free)scene.onBeforeRender=(_,scene,camera)=>this.mountain.select(camera,sun);
    this.configureShadows();
    const skyLight=new T.HemisphereLight(c.forest?0x8cafff:0x9ec8ff,c.forest?0xefccd0:0xdbeaff,c.forest?1.12:1.04);
    this.weather=c.free?{noise:this.noise,coating:{value:0},sunlit:{value:1},slope:{value:new T.Vector4()},
      sky:skyLight,direct:sun.intensity,ambient:skyLight.intensity}:null;
    scene.add(sun,sun.target,skyLight);
    this.pivot=new T.Group();
    this.dress(board,look);
    scene.add(this.pivot);
    this.spray=snowSpray(scene,this.lightOffset,c.forest,phone,this.weather?.sunlit,this.mountain?.wear,this.reduced);
    this.trail=c.free?tracks(scene,this.mountain.driftAt,this.mountain.snowTopAt,this.lightOffset,this.mountain.wear):null;
    this.fun=c.free?funProps(c,scene):null;
    this.sky.classList.toggle('forest',!!c.forest);
    this.reset();
  }

  // load() for the main menu: does everything the first frames of a run need in
  // short steps, so a loading bar can follow. Resolves to false if another scene
  // replaced this one meanwhile.
  async prepare(run,look,mode,report) {
    const {course:c,board}=run, {renderer,scene:before}=this;
    report(.03);
    await breath();
    if(this.scene!==before)return false;
    this.load(c,board,look,!!c.free&&run.snowSession===2);
    const {scene}=this, step=async part=>{report(part);await breath();return this.scene===scene;};
    if(!await step(.3))return false;
    if(c.free){
      this.mountain(run,mode===1);
      if(run.riders.length)(this.traffic=createTraffic(c,scene))(run);
    }else this.mountain(run.s,0);
    if(!await step(.45))return false;
    // Compile for the same target the scene will use during play.
    renderer.setRenderTarget(this.pass.frame);
    renderer.compile(scene,this.camera);
    if(c.free){
      // compile() skips depth passes. Warm the shadow materials for
      // terraces, trees, cabins and the helmet view before the first turn.
      const hidden=[], shadow=this.sun.shadow, normal=shadow.camera;
      scene.traverse(o=>{
        if(!o.visible&&(o.isGroup||o.castShadow)){
          hidden.push(o);
          o.visible=true;
        }
      });
      shadow.camera=new T.OrthographicCamera(-26000,26000,26000,-26000,-26000,26000);
      this.aimSun(run.x,run.altitude,run.z);
      this.rider.show(false,true);
      try{renderer.render(scene,this.camera);}
      finally{
        shadow.camera=normal;
        for(const o of hidden)o.visible=false;
      }
    }
    renderer.setRenderTarget(null);
    this.pass.compile();
    if(!await step(.55))return false;
    const textures=new Set();
    function queue(map){
      if(map?.isTexture && map.image && !map.isRenderTargetTexture)textures.add(map);
    }
    scene.traverse(o=>{
      for(const m of [o.material].flat()){
        for(const map of Object.values(m||{}))queue(map);
        // Spray atlases and other shader textures live in uniforms.
        if(m?.isShaderMaterial)for(const uniform of Object.values(m.uniforms))queue(uniform.value);
      }
    });
    let n=0, last=performance.now();
    for(const map of textures){
      renderer.initTexture(map);
      n++;
      if(performance.now()-last<12)continue;
      if(!await step(.55+.15*n/textures.size))return false;
      last=performance.now();
    }
    const {programs}=renderer.info;
    for(;;){
      const ready=programs.filter(p=>p.isReady()).length;
      if(ready===programs.length||renderer.getContext().isContextLost())break;
      if(!await step(.7+.22*ready/programs.length))return false;
    }
    // Linking can finish before the driver resolves the program's
    // uniforms and attributes. Pay that first-use cost on the menu.
    if(!renderer.getContext().isContextLost()){
      last=performance.now();
      for(const program of programs){
        program.getUniforms();
        if(performance.now()-last<12)continue;
        if(!await step(.92))return false;
        last=performance.now();
      }
    }
    if(!await step(.93))return false;
    this.draw(run,0,mode);
    this.reset();
    if(!await step(1))return false;
    this.fresh=c;
    return true;
  }

  reset() {
    this.graphics.reset();
    this.camYaw=0; this.lean=0; this.pace=0; this.camJump=0; this.loft=this.lofting=0;
    this.camPitch=0; this.camX=null; this.tilt=null;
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

  follow(run,dt,mode,y,refPitch,heading){
    const {x,air,ride,speed,course:c}=run, turn=run.edge??run.turn;
    const z=run.free?run.z:-run.s;
    const {camera}=this, {sin,cos,atan2,max,min}=Math;
    const {clamp,smoothstep}=T.MathUtils;
    const helmet=mode===1;
    const init=this.camX===null||this.onLift!==!!ride||this.helmet!==helmet||Math.hypot(x-this.camX,z-this.camZ)>12;
    const along=init?0:(x-this.camX)*sin(heading)-(z-this.camZ)*cos(heading);
    // Load builds as the edge bites. Follow the actual turn acceleration
    // (speed × angular velocity), so a skid doesn't pull the lens off line.
    const change=init?0:heading-this.lastHeading;
    const load=init||!dt||run.rewinding||!run.free?turn:
      .38*turn+.62*clamp(speed*atan2(sin(change),cos(change))/(10*dt),-1.2,1.2);
    this.lastHeading=heading;
    this.arc=init||ride||this.reduced?0:ease(this.arc,load*min(1,speed/7),5.5,dt);
    this.helmet=helmet;
    if(this.arms)this.arms.visible=helmet&&!run.crash;
    this.onLift=!!ride;
    this.camX=x;this.camZ=z;
    const delta=heading-this.camYaw;
    this.camYaw=init?heading:this.camYaw+ease(0,atan2(sin(delta),cos(delta)),helmet?16:this.reduced?10:6.8,dt);
    const u=sin(this.camYaw),v=cos(this.camYaw);
    this.rider.show(!helmet,!run.flip&&!run.cork&&!run.crash);
    const deck=run.free&&run.board&&this.noise.userData.deck;
    this.contact.visible=!deck&&!air&&!run.rail;
    const fast=ride?0:paceAt(speed);
    this.pace=init?fast:ease(this.pace,fast,4,dt);
    const strength=this.reduced?0:this.pace;
    let {back:desired,rise,fov}=lens(ride&&!helmet?0:mode,strength,camera.aspect<.87);
    // Read the surveyed slope ahead in the direction of travel. Individual
    // bumps and jump lips belong under the board, not in the horizon.
    const plane=Math.tan(refPitch);
    if(run.free&&!ride){
      const span=9+min(21,speed*.78);
      const ahead=c.ground(x+span*sin(heading),z-span*cos(heading));
      const grade=atan2(ahead-c.ground(x,z),span);
      const weight=run.piste?.features ? .77 : .66*smoothstep(speed,1,16);
      refPitch+=weight*clamp(grade-refPitch,-.36,.32);
    }
    this.camPitch=init?refPitch:ease(this.camPitch,refPitch,7,dt);
    if(helmet){
      const bank=ride||this.reduced?0:this.arc*.105+.07*run.balance;
      this.lean=init?bank:ease(this.lean,bank,7,dt);
      const eye=ride?liftEye(ride,run.altitude,this.mountain.driftAt(x,z)+(c.snow?.(x,z)||0)):
        helmetEye(run,y,this.camYaw,this.camPitch,rise,this.reduced,this.look?.pitch,this.tilt?.pitch,this.arc);
      if(run.free&&!ride)eye.y=max(eye.y,c.surface(eye.x,eye.z)+this.mountain.driftAt(eye.x,eye.z)+.48);
      setEye(camera,eye,this.look,this.lean);
      if(this.arms&&eye.cabin)this.arms.visible=false;
      if(this.arms?.visible)poseArms(this.arms,run,eye,this.lean,camera.aspect,this.reduced,this.rider.rig);
    }else if(ride){
      const size=[1,.72,.82,1.65][mode];
      const px=x-(9*u+6*v)*size,pz=z+(9*v-6*u)*size;
      camera.position.set(px,max((c.surface||c.ground)(px,pz)+2.2,run.altitude+3.1*size),pz);
      camera.lookAt(x+u*3,run.altitude+.9,z-v*3);
      this.lean=0;
    }else{
      // Follow off the leading shoulder, letting the board rotate across the
      // image. Ease back in line for aerials, narrow screens and village stops.
      const spot=run.start?.view;
      const travel=spot?smoothstep(Math.hypot(x-spot.x,z-spot.z),0,11):1;
      const stance=run.board?(run.goofy?-1:1)*(run.switchStance&&!this.reduced?-1:1):0;
      const wide=smoothstep(camera.aspect,.55,1.48);
      // Wait until the feet actually change places on landing. Two stages
      // give the shoulder transfer a soft start as well as a soft finish.
      this.shoulder=init?stance:ease(this.shoulder,stance,4.6,dt);
      const flight=this.reduced?0:smoothstep(air,.12,2.6);
      this.camJump=init?flight:ease(this.camJump,flight,6,dt);
      // A real jump drops the lens and opens it out, setting the rider
      // against the sky. Come back in good time to spot the landing.
      let loft=0;
      if(air>0&&!this.reduced&&mode!==3){
        const climb=run.free?run.vy-plane*(run.flightSpeed??speed):run.vy, gravity=run.free?9.81:12;
        const peak=air+max(0,climb)**2/(2*gravity);
        const left=(climb+Math.sqrt(climb*climb+2*gravity*air))/gravity;
        loft=smoothstep(peak,1.1,3.2)*smoothstep(left,.45,1.2);
      }
      // Two stages, so neither the lip nor the landing starts with a jerk.
      this.lofting=init?loft:ease(this.lofting,loft,3.5,dt);
      this.loft=init?loft:ease(this.loft,this.lofting,3.5,dt);
      let side=mode===0?travel*(.16+.84*wide)*(.335*this.shoulder+.035*this.arc)*
        (1-.58*this.camJump):0;
      // Timber balconies project beyond the surveyed walls. Ease to the
      // open shoulder as the boom approaches them, before shortening it.
      if(run.free&&travel>.01){
        const bx=x-u*desired*.72,bz=z+v*desired*.72;
        const wall=offset=>c.houseAt?.(bx+v*offset,bz+u*offset,3.3);
        const left=wall(-2.2),right=wall(2.2);
        if(left&&right)side=0;
        else if(left)side=min(side,this.reduced?0:-.19*travel);
        else if(right)side=max(side,this.reduced?0:.19*travel);
      }
      this.orbit=init?side:ease(this.orbit,side,5.2,dt);
      const bearing=this.camYaw+this.orbit,dx=-sin(bearing),dz=cos(bearing);
      // Keep the riding stance legible in the wide chase view. Leave
      // room to spot a landing and hold the village arrival framing.
      if(run.free&&mode===0&&!this.reduced){
        const close=travel*wide*(1-this.camJump)*smoothstep(this.pace,.015,.25);
        desired*=1-.10*close;
        rise*=1-.059*close;
      }
      desired+=.32*this.camJump+2.2*this.loft;
      fov+=1.1*this.camJump+7*this.loft;
      const clearance=run.free?c.clearDistance(x,z,dx,dz,desired,kit.ready?1.3:.4):desired;
      const back=this.back=init?clearance:min(clearance,ease(this.back,desired,7,dt));
      const px=x+dx*back,pz=z+dz*back;
      if(mode===3&&c.sparkEntrance){
        // Ease the high camera under the timber lintel.
        const portal=c.sparkEntrance.portal;
        rise-=1.6*(1-T.MathUtils.smoothstep(Math.hypot(px-portal.x,pz-portal.z),5,17));
      }
      // Roll further only once a fast carve is fully loaded.
      const bank=this.arc*(.036+.014*strength), loaded=this.reduced?0:.042*strength*this.arc*Math.abs(this.arc);
      this.lean=init?0:ease(this.lean,bank+loaded,6,dt);
      const dip=this.reduced?0:run.chargePose*.105+run.tuck*.085+.17*run.landing-.043*run.rebound;
      // Carry the camera along the fall line and ease out vertical errors.
      // In flight, tracking world altitude prevents the lip, knuckle and
      // touchdown from sending three separate jolts through the camera.
      const slope=Math.tan(this.camPitch);
      const followY=y+air-.88*this.camJump;
      this.camY=init?followY:clamp(ease(this.camY+along*slope,followY,12,dt),followY-.42,followY+.42);
      const ground=run.free?c.surface(px,pz)+this.mountain.driftAt(px,pz):c.ground(px,-pz);
      // Lower the boom over a steep roll so the skyline stays visible.
      // Recover the higher sight line for spotting an airborne landing.
      const skyline=run.free?smoothstep(-this.camPitch,.14,.475):0;
      const lower=mode===0 ? .077*skyline*(1-this.camJump) : 0;
      let py=this.camY+rise-(slope+lower)*back-dip-1.2*this.loft;
      // Round off the ground constraint over 20 cm. A hard clamp kicks
      // the horizon on the far side of a roller at high speed.
      const lift=ground+.94-py;
      py+=.5*(lift+Math.sqrt(lift*lift+.04));
      // Keep the shovel clear of the controls on flat run-outs and short climbs.
      const frame=mode===0&&run.free&&!this.reduced ? .224*travel*wide*smoothstep(this.camPitch,-.25,.12) : 0;
      const aim=this.camY-frame+.14*this.camJump-1.05*this.loft+rise*.63-dip+back*(.123*skyline+(run.free?.06:.026));
      let pitch=atan2(aim-py,back);
      // Frame tall village landmarks on arrival. Blend back to the normal
      // chase view as soon as the rider turns away or pushes off.
      if(mode===0&&spot?.target){
        const weight=(1-travel)*
          T.MathUtils.smoothstep(cos(this.camYaw-spot.yaw),.6,1);
        const [a,b]=run.start.points[0];
        py+=(max(ground+.94,y+1.6)-py)*weight;
        pitch+=(min(.275,atan2(spot.target-py,Math.hypot(a-px,b-pz)))-pitch)*weight;
        fov+=weight*12;
      }
      const jolt=this.reduced?0:landingJolt(run.time-run.touchdown,run.impact);
      fov+=30*Math.abs(jolt);
      camera.position.set(px,max(py-jolt,ground+.94),pz);
      const lead=mode===0?(.32+1.18*wide)*clamp(this.lean,-.05,.05):0;
      const bias=(this.orbit*(.20+.14*wide)-lead)*min(1,back/3);
      camera.rotation.set(pitch,-bearing+bias,-this.lean,'YXZ');
    }
    // Keep the focus relative to the lens even high on the far glacier.
    // In first person and on lifts the camera is free of the chase rig.
    const sight=this.noise.userData.sight?.value;
    if(sight){
      const {x:a,y:b,z:d}=camera.position;
      const h=y+air+.8;
      sight.set(x-a,h-b,z-d,helmet||ride?0:Math.hypot(x-a,h-b,z-d));
    }
    camera.fov=init?fov:ease(camera.fov,fov,10,dt);
    camera.updateProjectionMatrix();
    if(!run.free)this.sky.style.transform='translate3d('+(-this.camYaw*25)+'%, '+((this.camPitch+.3)*46+this.camJump*1.6)+'%, 0) rotate('+this.lean+'rad)';
    const storm=run.snowSession===2;
    // A snow cloud scatters sunlight across the sky. Soften distant
    // cast shadows while keeping the contact shadows under the board.
    if(this.weather&&this.weather.storm!==storm){
      this.weather.storm=storm;
      this.sun.intensity=this.weather.direct*(storm?.53:1);
      this.sun.shadow.intensity=storm?.31:1;
      this.weather.sky.intensity=this.weather.ambient*(storm?1.54:1);
      const evening=!!c.forest;
      this.environment(evening,storm);
      this.noise.userData.sky.whiteout.value=Number(storm);
      this.weather.sky.color.setHex(storm?0xb7d2f3:evening?0x8cafff:0x9ec8ff);
      this.weather.sky.groundColor.setHex(storm?0xc2d5ee:evening?0xefccd0:0xdbeaff);
    }
    const time=this.reduced?0:run.time;
    this.noise.userData.elapsed.value=time;
    this.snowfall?.(time,this.renderer.domElement.height,storm&&!this.reduced,camera.position);
    this.blowing?.(time,this.renderer.domElement.height,ride||this.reduced?0:speed,camera.position,
      (x,z)=>c.surface(x,z)+this.mountain.driftAt(x,z));
    const cut=init||run.rewinding||mode!==this.lastMode||run.snowSession!==this.lastSnow;
    this.lastMode=mode;
    this.lastSnow=run.snowSession;
    this.pass.render(this.scene,camera,strength,turn,helmet,storm,cut?0:dt);
  }

  // Friends in the same room. Each gets its own rider model and a name tag that
  // stays readable at any distance and shows through terrain, so you can find them.
  // Put a rider on the pivot, replacing the one there: switching sport or
  // jacket mid-ride swaps the model and keeps everything else.
  dress(board,look=outfit(board)){
    const key=board+':'+Object.values(look).join(',');
    if(this.rider && this.dressed===key)return;
    if(this.rider){
      if(this.arms){this.scene.remove(this.arms);release(this.arms);}
      this.pivot.remove(this.rider.group);
      release(this.rider.group);
    }
    this.rider=createRider(board,look.jacket,look,this.weather);
    if(kit.ready){
      this.arms=forearms(board,this.weather,look);
      jacketSleeves(this.arms,look.jacket);
      this.arms.visible=false;
      this.scene.add(this.arms);
    }
    this.rider.group.traverse(o=>{ if(o.isMesh) o.castShadow=o.receiveShadow=true; });
    this.contact=snowContact(board);
    this.rider.group.add(this.contact);
    this.rider.group.position.y=-.83;
    this.pivot.add(this.rider.group);
    this.dressed=key;
  }
  makeMate(o){
    const rider=createRider(o.board,o.color,o.outfit);
    rider.group.traverse(m=>{ if(m.isMesh) m.castShadow=true; });
    rider.group.position.y=-.83;
    const pivot=new T.Group();
    pivot.add(rider.group);
    const canvas=document.createElement('canvas');
    canvas.width=256;canvas.height=64;
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    const tag=new T.Sprite(new T.SpriteMaterial({map,depthTest:false,depthWrite:false,transparent:true,sizeAttenuation:false}));
    tag.renderOrder=10;
    tag.center.set(.5,0);
    this.scene.add(pivot,tag);
    return {rider,pivot,tag,canvas,map,board:o.board,look:Object.values(o.outfit||{}).join(),text:''};
  }
  dropMate(m){
    for(const o of [m.pivot,m.tag]){
      this.scene.remove(o);
      release(o);
    }
  }
  label(m,o,distance){
    const text=o.say?o.name+': '+o.say:o.lost?o.name+'  ·  reconnecting':o.name+(distance>40?'  ·  '+(distance<1000?Math.round(distance/10)*10+' m':(distance/1000).toFixed(1)+' km'):'');
    if(text===m.text)return;
    m.text=text;
    const ctx=m.canvas.getContext('2d');
    ctx.clearRect(0,0,256,64);
    ctx.font='800 30px Barlow, system-ui, sans-serif';
    const w=Math.min(250,ctx.measureText(text).width+28);
    ctx.fillStyle='#071323cc';
    ctx.beginPath();ctx.roundRect((256-w)/2,10,w,44,22);ctx.fill();
    ctx.fillStyle='#'+o.color.toString(16).padStart(6,'0');
    ctx.beginPath();ctx.arc((256-w)/2+18,32,7,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fffcf1';ctx.textBaseline='middle';ctx.textAlign='left';
    ctx.fillText(text,(256-w)/2+32,33,w-40);
    m.map.needsUpdate=true;
  }
  drawCrew(run,others=[]){
    const c=run.course, seen=new Set(), {atan}=Math, h=c.surface;
    const eye=this.camera.position;
    for(const o of others){
      seen.add(o.id);
      let m=this.crew.get(o.id);
      if(m && (m.board!==o.board||m.look!==Object.values(o.outfit||{}).join())){this.dropMate(m);m=null;}
      if(!m){m=this.makeMate(o);this.crew.set(o.id,m);}
      const s=o.state, {pivot,rider,tag}=m;
      let x=s.x, z=s.z, y=h(x,z)+.012, body=true;
      if(s.l>=0){
        const lift=c.lifts[s.l];
        if(!lift || s.lt>=lift.tunnelStart){pivot.visible=tag.visible=false;continue;}
        const p=lift.at(s.lt,s.reverse);
        x=p.x;z=p.z;y=p.y-.96;
        body=!aerialLift(lift.type) && lift.type!=='funicular';
        pivot.position.set(x,y+.83,z);
        pivot.rotation.set(0,-p.yaw,0,'YXZ');
        rider.pose({time:run.time,goofy:s.goofy});
        if(!body)y=p.y-2.4;
      }else{
        const fx=Math.sin(s.yaw), fz=-Math.cos(s.yaw);
        const pitch=atan((h(x+fx*3,z+fz*3)-h(x-fx*3,z-fz*3))/6);
        const roll=atan((h(x-fz*3,z+fx*3)-h(x+fz*3,z-fx*3))/6*Math.cos(pitch));
        // Friends sink into deep powder like you do (not the groomed edge berm), less when fast.
        const bank=s.air?0:this.mountain.driftAt(x,z);
        orientRider(pivot,s,pitch,s.grind>.1?0:roll,y+bank-immersion(bank,s.speed||0,o.board&&s.boardType));
        rider.pose({...freestylePose(s),...wind(pivot,s),reduced:this.reduced,time:run.time,turn:s.edge,tuck:s.tuck,brake:s.brake,air:s.air,grab:s.grip,bank:roll,slip:s.yaw-s.heading,
          grabDir:s.gd,trickDir:s.td,crash:Math.min(1,s.crash*3),speed:s.speed,
          gait:s.ga,stride:s.stride,cadence:run.time*2*Math.PI*(s.ga==='walk'?1.1:o.board?1.5:1.25)});
      }
      if(o.board)centerFlight(rider,s.l<0?s.air:0);
      const distance=Math.hypot(x-eye.x,z-eye.z);
      pivot.visible=body && distance<1800;
      rider.lod(distance);
      tag.visible=distance<6000;
      tag.position.set(x,y+s.air+2.15,z);
      tag.scale.set(.2,.05,1);
      this.label(m,o,distance);
    }
    for(const [id,m] of this.crew)if(!seen.has(id)){this.dropMate(m);this.crew.delete(id);}
  }

  // A chequered finish arch across the line from the start, at the lift base.
  drawGate(run){
    const race=this.race, want=race && race.resort===run.course.id ? race.id : null;
    if(this.gate?.id===want)return;
    if(this.gate){
      this.scene.remove(this.gate.group);
      this.gate.group.traverse(n=>{n.geometry?.dispose();n.material?.map?.dispose();n.material?.dispose();});
      this.gate=null;
    }
    if(!want)return;
    const c=run.course, group=new T.Group(), width=22;
    const across=race.heading()+Math.PI/2, ax=Math.sin(across), az=-Math.cos(across);
    const pole=new T.MeshLambertMaterial({color:0xff3914});
    const canvas=document.createElement('canvas');
    canvas.width=512;canvas.height=64;
    const ctx=canvas.getContext('2d');
    for(let i=0;i<32;i++)for(let j=0;j<4;j++){ctx.fillStyle=(i+j)%2?'#071323':'#fffcf1';ctx.fillRect(i*16,j*16,16,16);}
    ctx.fillStyle='#ff3914';ctx.fillRect(176,6,160,52);
    ctx.fillStyle='#fffcf1';ctx.font='400 40px Anton, Impact, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText('FINISH',256,34);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    let top=-Infinity;
    for(const side of [-1,1]){
      const x=race.fx+ax*side*width/2, z=race.fz+az*side*width/2, y=c.ground(x,z);
      const post=new T.Mesh(new T.CylinderGeometry(.16,.2,8.4,8),pole);
      post.position.set(x,y+4.2,z);
      group.add(post);
      top=Math.max(top,y+7.6);
    }
    const banner=new T.Mesh(new T.PlaneGeometry(width,2.75),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
    banner.position.set(race.fx,top,race.fz);
    banner.rotation.y=-race.heading();
    group.add(banner);
    this.scene.add(group);
    this.gate={id:want,group};
  }

  drawFree(run,dt,mode){
    const {yaw,ride,air,course:c}=run;
    // The collision point is at the bindings. Keep the deck and camera
    // pivot on the open side of a wall without moving the simulation.
    const wall=!ride&&!air&&!run.rail&&c.wallContact?.(run.x,run.z,.76);
    const focus=wall?Object.assign(Object.create(run),wall):run;
    const {x,z}=focus;
    if(inTunnel(ride)){
      this.tunnel ||= createTunnel();
      this.tunnel.update(ride.t,this.camera.aspect);
      this.camX=null;
      return this.renderer.render(this.tunnel.scene,this.tunnel.camera);
    }
    const {pivot}=this, {sin,cos,atan}=Math;
    this.mountain(run,mode===1);
    this.fun?.cull(run);
    this.weather.coating.value=run.coating=snowPickup(run,dt);
    const height=run.altitude+1;
    const shade=this.mountain.shadeAt(x,z,height);
    const cloud=cloudShadow(x,height,z,this.reduced?0:run.time,this.lightOffset);
    const light=(1-shade)*(1-cloud)*(run.snowSession===2?.71:1);
    this.weather.sunlit.value=light;
    if(this.weather.slope){
      // Sample the broad uphill plane, not individual ruts. A wall or tree
      // can shade that snow even when the helmet is in full sunlight.
      const {ground}=c;
      const slope=this.weather.slope.value;
      slope.set(ground(x-6,z)-ground(x+6,z),12,ground(x,z-6)-ground(x,z+6),0).normalize();
      slope.w=1-.76*this.noise.userData.shelter(x,z);
    }
    this.pass.adaptLight(light,dt,this.camX===null||this.reduced||run.rewinding);
    // In deep powder you ride in the snow, not on it, rising as you pick up speed.
    const h=c.surface, bank=this.mountain.driftAt(x,z);
    const snap=!this.tilt||Math.hypot(x-this.tilt.x,z-this.tilt.z)>12;
    const base=h(x,z), fx=sin(yaw), fz=-cos(yaw);
    // Keep the rigid section between the upturned tips in contact with
    // the rendered triangles. Allow soft snow to swallow the edges.
    const park=run.piste?.park, snow=this.mountain.snowTopAt;
    const top=park?Math.max(snow(x,z),base+bank):snow(x,z);
    // The map's piste boundary is sharp. The deck takes a fraction of a
    // second to settle in deeper snow and plane back out on the other side.
    const load=Math.min(1,Math.abs(run.edge||0)+2*Math.abs(run.slip||0)+(run.landing||0));
    const target=run.powder&&!ride&&!run.rail?immersion(bank,run.speed,run.board&&run.boardType)*(1+.12*load):0;
    if(run.sink===undefined||snap&&!run.rewinding||ride||run.rail)run.sink=target;
    else if(!run.rewinding)run.sink=ease(run.sink,target,8,dt);
    const cut=this.mountain.wear?.relief.update(run)||0;
    const depth=Math.max(run.sink,cut);
    let y=base;
    if(air<1.15&&!ride&&!run.rail){
      // Bridge the visual drift and the physics surface at both ends of a jump.
      // The bank can extend inside a mapped piste boundary.
      const deck=top-depth;
      y=T.MathUtils.lerp(deck,base,T.MathUtils.smoothstep(air,0,1.15));
    }
    const slope=d=>(h(x+fx*d,z+fz*d)-h(x-fx*d,z-fz*d))/(2*d);
    // The terrain is bilinear over a 20 m grid, so its slope jumps at cell edges.
    // Sample wider and ease the board's tilt so the rider rolls over them.
    // On a park feature, follow the snow under the ski tips and tails.
    // The wider terrain sample would reach across to the next takeoff.
    const span=run.piste?.features||c.relief?.(x,z) ? .8 : 3, rate=span<1?24:9;
    const rawPitch=atan(slope(span)), rawRoll=atan((h(x-fz*span,z+fx*span)-h(x+fz*span,z-fx*span))/(2*span)*cos(rawPitch));
    this.tilt=run.rail?{x,z,pitch:atan(run.rail.f.pitch),roll:0}:
      snap?{x,z,pitch:rawPitch,roll:rawRoll}:{x,z,pitch:ease(this.tilt.pitch,rawPitch,rate,dt),roll:ease(this.tilt.roll,rawRoll,rate,dt)};
    const {pitch,roll}=this.tilt;
    if(!ride&&!air&&!run.powder&&!run.rail){
      const along=(run.board?.58:.76)*cos(pitch);
      const touch=d=>{
        const a=x+d*fx,b=z+d*fz;
        const surface=park?Math.max(h(a,b),snow(a,b)):snow(a,b);
        return surface-d*Math.tan(pitch);
      };
      // Ignore a large step onto a bank, box or rail. These are resolved
      // by the simulation rather than lifting the rider on approach.
      y=Math.max(top,Math.min(top+.072,Math.max(touch(along),touch(-along))))-depth;
    }
    pivot.visible=!ride;
    // The Blender deck base is 6 mm above the rig origin. Let its low
    // edge bite under load, keeping the soft contact shadow on top.
    const bite=!air&&run.board&&!park&&!run.rail?.014+.015*load*(1-.72*(run.snow?.firm||0)):0;
    orientRider(pivot,focus,pitch,roll,y+.012-bite);
    if(this.contact.position)this.contact.position.y=bite;
    this.pose(run,mode);
    if(run.board)centerFlight(this.rider,run.hop?0:air);
    if(run.board&&air>0&&air<1.4&&run.piste?.features){
      // On a slow spin between adjacent kickers the centre can clear the
      // lip while one shovel still overlaps its neighbour's shoulder.
      const deck=this.rider.equipment[0];
      deck.updateWorldMatrix(true,false);
      let lift=0;
      for(const end of [-.59,.59]){
        const p=shovel.set(0,.01,end).applyMatrix4(deck.matrixWorld);
        lift=Math.max(lift,h(p.x,p.z)-p.y);
      }
      pivot.position.y+=Math.min(.10,lift);
    }
    const frame=this.noise.userData.deck;
    if(frame){
      frame.nearBoard.value=run.board&&!ride&&air<1.6;
      if(frame.nearBoard.value){
        const deck=this.rider.equipment[0];
        deck.updateWorldMatrix(true,false);
        frame.baseFrame.value.copy(deck.matrixWorld).invert();
      }
    }
    if(run.riders.length && !this.traffic)this.traffic=createTraffic(c,this.scene);
    this.traffic?.(run);
    this.drawCrew(run,this.others);
    this.drawGate(run);
    this.trail?.(focus,this.spray.crossing);
    this.spray(focus,top,dt);
    this.aimSun(x+fx*10,run.altitude-3,z+fz*10);
    this.follow(focus,dt,mode,y,atan(slope(10)),run.heading??yaw);
  }

  pose(run,mode){
    const {time,turn,brake,crash,speed,grip,grabDir,trickDir}=run;
    const air=run.hop?run.air*.25*T.MathUtils.smoothstep(run.airTime,0,.07):run.air;
    this.rider.pose({...freestylePose(run),...wind(this.pivot,run),helmet:mode===1,reduced:this.reduced,time,turn:run.edge??turn,tuck:run.tuck,brake:run.brakeAmount??+brake,air,bank:this.tilt?.roll,
      airTime:run.hop?undefined:run.airTime,loadAtTakeoff:run.loadAtTakeoff,
      grab:grip,grabDir,trickDir,crash:Math.min(1,crash*3),speed,gait:run.gait,stride:run.stride,cadence:run.cadence});
  }

  draw(run,dt,mode=0,ghost){
    if(run.free)return this.drawFree(run,dt,mode);
    const {course:c,s,x,turn,yaw,time,air}=run;
    const {pivot}=this;
    const ramp=c.ramps[run.nextRamp];
    const y=c.ground(x,s)+rampHeight(ramp,x,s);
    const grade=(c.ground(x,s+1)-c.ground(x,s-1))*.5;
    const roll=(c.ground(x+1,s)-c.ground(x-1,s))*.5;
    const pitch=Math.atan(grade)+(rampHeight(ramp,x,s)?(s-ramp.s+10)*.036:0);
    pivot.position.set(x,y+air+.86,-s);
    orientRider(pivot,run,pitch,Math.atan(roll));
    this.pose(run,mode);
    if(ghost && ghost.s>run.s-2 && Math.hypot(ghost.x-x,ghost.s-s)>1.65) this.drawGhost(ghost,run);
    else if(this.ghost) this.ghost.group.visible=false;
    this.spray(run,y,dt);
    this.mountain(s,time);
    const refPitch=Math.atan((c.base(s+16)-c.base(s-8))/24);
    const path=Math.atan((c.center(s+15)-c.center(s))/15);
    this.aimSun(x,y-4,-s-16);
    this.follow(run,dt,mode,mode===1?y:c.ground(x,s),refPitch,path+(mode===1?.44:.22)*turn);
  }
}
