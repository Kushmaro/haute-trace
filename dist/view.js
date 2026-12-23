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

const tau=2*Math.PI;
const aerialLift=type=>/chair|gondola|cable_car|mixed_lift/.test(type||'');
const ease=(a,b,speed,dt)=>a+(b-a)*(1-Math.exp(-speed*dt));

// Spin around the local slope normal. This keeps both edges on the snow
// in switch and across a sloping box, even on a steep fall line.
function orientRider(pivot,s,pitch,roll){
  const rise=Math.min(1,s.air*2);
  pivot.rotation.set(pitch*(1-rise*.7),-s.yaw,roll*(1-rise),'YXZ');
  pivot.rotateY(-tau*(s.spin+(s.butterSpin||0)+(s.catchTurn||0)+(s.switchStance?.5:0)+(s.slide||0)*.25));
  pivot.rotateX(s.flip*tau);
  pivot.rotateZ(s.cork||0);
}

function freestylePose(s){
  return {charge:s.chargePose??s.charge,wind:s.wind,pop:s.pop,spot:s.spot,landing:s.landing,rebound:s.rebound,
    crashProgress:s.crash?1-s.crash:0,crashSide:s.crashSide,slam:s.slam,landingGrade:s.landingGrade,catchTurn:s.catchTurn,
    switchStance:s.stance,reversed:!!s.switchStance,tweak:s.tweak,grind:s.grind,slide:s.slide,press:s.press,balance:s.balance,
    goofy:!!s.goofy,boardType:s.boardType,flex:s.flex,release:s.release,slip:s.slip,butter:s.butter,butterSpin:s.butterSpin,popFoot:s.popFoot};
}

// A small sky for goggles, helmets and steel edges to reflect.
function reflections(renderer){
  const room=new T.Scene();
  room.fog=new T.FogExp2(0xdce9fc);
  const noise=atmosphere(room,new T.Vector3(-64,42,-32),false);
  const maker=new T.PMREMGenerator(renderer), target=maker.fromScene(room,.02,.1,12000);
  maker.dispose();
  noise.dispose();
  release(room);
  return target;
}

// The tips plane higher at speed, while the rider still cuts through the drift.
function immersion(bank,speed,boardType){
  const pace=Math.min(1,speed/22);
  const sink=T.MathUtils.smoothstep(bank,0,.11)*(.30-.18*pace)+bank*(.61-.23*pace);
  return boardType==='powder'?sink*(1-.38*pace):sink;
}

// The snow leaves the ski tail with some forward momentum, then flies
// outwards from the loaded edge. A skid digs out more snow than a clean carve.
function wake(run,y){
  const {x,speed,turn,slip=0,course}=run, z=run.free?run.z:-run.s;
  const yaw=run.yaw+tau*(run.butterSpin||0),u=Math.sin(yaw),v=Math.cos(yaw);
  const load=Math.abs(run.edge??turn)*.54+Math.abs(slip)*2.1+(run.brakeAmount??+run.brake)*.84+
    Math.abs(run.catchTurn||0)*5+.46*(run.butter||0);
  const spray=run.snowSession?1+.35*run.snow.loose-.64*run.snow.firm:1;
  const edge=Math.min(1,load*spray)*Math.min(1,speed/10);
  const side=Math.abs(slip)>.045?-Math.sign(slip):Math.abs(turn)>.1?-Math.sign(turn):0;
  // Fit a tangent plane once at the boots, so spray follows the slope even
  // on a steep traverse. Spray breaks out at the top of the loose snow.
  const h=run.free?(course.surface||course.ground):(x,z)=>course.ground(x,-z);
  const dx=(h(x+1,z)-h(x-1,z))*.5, dz=(h(x,z+1)-h(x,z-1))*.5;
  const rise=dx*v+dz*u, pitch=dx*u-dz*v;
  const deep=run.powder?T.MathUtils.smoothstep(y-run.altitude,0,.4):0;
  return {x,z,y,u,v,rise,pitch,edge,side,deep};
}

// Ballistic fragments are sharper and settle faster than the fine mist.
function powder(scene) {
  const count=560, flakes=new Float32Array(count*3), grains=new Float32Array(count*2);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(flakes,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('grain',new T.BufferAttribute(grains,2).setUsage(T.DynamicDrawUsage));
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{height:{value:1}},
    vertexShader:`attribute vec2 grain; uniform float height; varying float opacity;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        float px=grain.x*.5*height*projectionMatrix[1][1]/max(.1,-mv.z);
        opacity=grain.y*smoothstep(.55,1.9,-mv.z)*min(1.,px);
        gl_PointSize=clamp(px,1.,9.);
      }`,
    fragmentShader:`varying float opacity;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float a=1.-smoothstep(.15,1.,dot(p,p));
        gl_FragColor=vec4(mix(vec3(1.3,1.25,1.15),vec3(.23,.41,.69),smoothstep(-.13,.53,p.y)),opacity*a);
        #include <colorspace_fragment>
      }`});
  const particles=new T.Points(geo,material);
  particles.onBeforeRender=renderer=>{material.uniforms.height.value=renderer.domElement.height;};
  particles.frustumCulled=false;
  particles.renderOrder=3;
  scene.add(particles);
  const velocity=Array.from({length:count},()=>new T.Vector3());
  let n=0, debt=0;
  return (run,y,dt)=>{
    if(run.rewinding){particles.visible=false;grains.fill(0);return;}
    const {speed,air,ride,crash,powder}=run;
    if(!air&&!ride&&!crash&&!run.rail&&speed>2){
      const w=wake(run,y), force=w.edge+(powder?.42+.36*w.deep:0);
      debt+=Math.min(1450,speed*(6+force*57))*dt;
      for(;debt>=1;debt--){
        n=(n+1)%count;
        const side=w.side||((n&1)?1:-1);
        const offset=side*((run.board?.09:.17)+Math.random()*.06);
        const back=.22+Math.random()*.52;
        flakes[3*n]=w.x+offset*w.v-back*w.u;
        flakes[3*n+1]=w.y+.055+w.rise*offset-w.pitch*back;
        flakes[3*n+2]=w.z+offset*w.u+back*w.v;
        const out=side*(.35+Math.random()*(.65+force*7.7));
        const forward=speed*(.16+Math.random()*.45);
        const lift=(.25+Math.random()*.75)*(.55+force*4.55);
        velocity[n].set(w.v*out+w.u*forward,lift+w.pitch*forward+w.rise*out,w.u*out-w.v*forward);
        grains[2*n]=.009+.035*Math.random()**3;
        grains[2*n+1]=1;
      }
    }
    const drag=Math.exp(-1.9*dt);
    let active=false;
    for(let i=0;i<count;i++){
      if(grains[2*i+1]<=0)continue;
      active=true;
      const v=velocity[i];
      v.multiplyScalar(drag);v.y-=9.81*dt;
      flakes[3*i]+=v.x*dt;
      flakes[3*i+1]+=v.y*dt;
      flakes[3*i+2]+=v.z*dt;
      grains[2*i+1]=Math.max(0,grains[2*i+1]-dt*1.95);
    }
    particles.visible=active;
    geo.attributes.position.needsUpdate=geo.attributes.grain.needsUpdate=active;
  };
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
  let rider=null, frame=0, alive=true, shown=null, shine;
  scene.environmentIntensity=.62;
  const draw=t=>{
    if(!alive)return;
    const w=canvas.clientWidth||240, h=canvas.clientHeight||200;
    if(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio())){
      renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    }
    if(rider)rider.group.rotation.y=Math.PI+.6*Math.sin(t/1400);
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
      rider.pose({speed:8,time:.6,turn:.35,goofy,boardType});
      scene.add(rider.group);
    },
    stop(){if(!alive)return;alive=false;cancelAnimationFrame(frame);shine?.dispose();renderer.dispose();renderer.forceContextLoss?.();}
  };
}

// Tracks pressed into the snow behind free riders: two grooves for skis, one
// wide one for a board, deeper and darker in powder. They darken the snow
// beneath, so they read the same in sun and shade. A ring of quads, so the
// oldest track gives way to the newest.
export const TRACK={segments:1600,step:.7,gap:3};
export function tracks(scene,driftAt=()=>0){
  const {segments}=TRACK, quads=segments*2;
  const positions=new Float32Array(quads*12), colors=new Float32Array(quads*12), index=new Uint32Array(quads*6);
  for(let q=0;q<quads;q++)index.set([q*4,q*4+1,q*4+2,q*4+1,q*4+3,q*4+2],q*6);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('color',new T.BufferAttribute(colors,3).setUsage(T.DynamicDrawUsage));
  geo.setIndex(new T.BufferAttribute(index,1));
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,blending:T.MultiplyBlending,fog:false,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}));
  mesh.frustumCulled=false;
  // Vertex pairs span each groove from lip to lip. The packed centre is
  // shallower than the cuts at the edges, which fade into untouched snow.
  mesh.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying float across;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n across=float(gl_VertexID % 2)*2.-1.;');
    shader.fragmentShader='varying float across;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float edge=abs(across);
      float groove=(.44+.56*smoothstep(.35,.68,edge))*(1.-smoothstep(.68,1.,edge));
      diffuseColor.rgb=mix(vec3(1.),diffuseColor.rgb,groove);`);
  };
  mesh.renderOrder=1;
  scene.add(mesh);
  let last=null, next=0;
  const when=new Float64Array(segments);
  return run=>{
    const {x,z,course:c}=run;
    // Pull up tracks from the abandoned line, including on marker retry.
    let erased=false;
    while(when[(next+segments-1)%segments]>run.time){
      next=(next+segments-1)%segments;
      positions.fill(0,next*24,next*24+24);
      when[next]=0;
      erased=true;
    }
    if(erased){
      geo.attributes.position.clearUpdateRanges();
      geo.attributes.position.needsUpdate=true;
      last=null;
    }
    if(run.rewinding){last=null;return;}
    if(run.air||run.ride||run.rail||run.speed<1.5||run.crash){last=null;return;}
    if(!last){last={x,z};return;}
    const d=Math.hypot(x-last.x,z-last.z);
    if(d<TRACK.step)return;
    if(d>TRACK.gap){last={x,z};return;}
    const nx=-(z-last.z)/d, nz=(x-last.x)/d, deep=run.powder;
    // A skid smears the groove wide; a carve cuts thin, sharp lines.
    const smear=run.carving?.7:1+Math.min(2.5,Math.abs(run.slip||0)*7+Math.abs(run.butterSpin||0)*5);
    const lines=run.board?[[0,(deep?.33:.16)*Math.min(smear,2)]]:[[-.13,(deep?.125:.05)*smear],[.13,(deep?.125:.05)*smear]];
    const shade=deep?[.50,.61,.80]:run.carving?[.60,.69,.84]:[.68,.76,.88];
    for(let l=0;l<2;l++){
      const q=next*2+l, line=lines[l];
      if(!line){positions.fill(0,q*12,q*12+12);continue;}
      const [off,half]=line;
      let k=q*12;
      // Reuse both endpoints of the previous cut so turns cannot open
      // triangular gaps or double the darkening at segment joins.
      const join=last.board===run.board && last.slot!==undefined;
      if(join){
        const prev=last.slot*24+l*12+6;
        positions.copyWithin(k,prev,prev+6);
        colors.copyWithin(k,prev,prev+6);
        k+=6;
      }
      for(const {x:px,z:pz} of join?[run]:[last,run])for(const side of [-1,1]){
        const u=px+nx*(off+side*half), v=pz+nz*(off+side*half);
        positions[k]=u;positions[k+1]=(c.surface||c.ground)(u,v)+driftAt(u,v)+.03;positions[k+2]=v;
        colors.set(shade,k);
        k+=3;
      }
    }
    for(const name of ['position','color']){
      const attr=geo.attributes[name];
      attr.clearUpdateRanges();
      attr.addUpdateRange(next*24,24);
      attr.needsUpdate=true;
    }
    last={x,z,board:run.board,slot:next};
    when[next]=run.time;
    next=(next+1)%segments;
  };
}

// Soft clouds of powder: a rooster tail off-piste, puffs on hard edging and a
// burst when landing or crashing. Each puff grows and fades over its life.
function cloud(scene,evening){
  const count=260;
  const position=new Float32Array(count*3), size=new Float32Array(count), alpha=new Float32Array(count);
  const velocity=Array.from({length:count},()=>new T.Vector3()), life=new Float32Array(count), age=new Float32Array(count).fill(9);
  // Which flipbook a puff plays, and how far through it is: 0 for a cloud,
  // -1 or 1 for a sheet of snow thrown to the left or right of an edge.
  const sheet=new Float32Array(count), progress=new Float32Array(count), density=new Float32Array(count);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(position,3));
  geo.setAttribute('size',new T.BufferAttribute(size,1));
  geo.setAttribute('alpha',new T.BufferAttribute(alpha,1));
  geo.setAttribute('sheet',new T.BufferAttribute(sheet,1));
  geo.setAttribute('progress',new T.BufferAttribute(progress,1));
  const material=kit.ready?new T.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{scale:{value:600},fan:{value:kit.maps.spray_fan},fanAlpha:{value:kit.maps.spray_fan_alpha},
      puff:{value:kit.maps.spray_puff},tint:{value:new T.Color().setRGB(...(evening?[1.14,.90,.77]:[1.09,1.11,1.15]),T.LinearSRGBColorSpace)},puffAlpha:{value:kit.maps.spray_puff_alpha}},
    vertexShader:`attribute float size, alpha, sheet, progress; varying float fade, side, frame; uniform float scale;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); fade=alpha*smoothstep(1.2,3.8,-mv.z);
        if(fade<.001){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
        side=sheet; frame=abs(sheet)>.5?3.4+progress*10.6:1.5+progress*12.5;
        gl_PointSize=min(.86,size*projectionMatrix[1][1]/max(1.,-mv.z))*scale; gl_Position=projectionMatrix*mv;
        // Sort each sprite a little nearer, so the snow doesn't slice it in a straight line.
        vec4 nearer=projectionMatrix*(mv+vec4(0.,0.,min(size*.14,-mv.z*.5),0.)); gl_Position.z=nearer.z/nearer.w*gl_Position.w; }`,
    fragmentShader:`varying float fade, side, frame; uniform vec3 tint;
      uniform sampler2D fan, fanAlpha, puff, puffAlpha;
      void main(){
        vec2 p=gl_PointCoord;
        if(side<-.5)p.x=1.-p.x;
        p=(p*.98+.01)*.25;
        float f=floor(frame), g=min(f+1.,15.);
        vec2 a=p+vec2(mod(f,4.),floor(f/4.))*.25, b=p+vec2(mod(g,4.),floor(g/4.))*.25;
        bool thrown=abs(side)>.5;
        vec4 u=thrown?vec4(texture2D(fan,a).rgb,texture2D(fanAlpha,a).r):vec4(texture2D(puff,a).rgb,texture2D(puffAlpha,a).r);
        vec4 v=thrown?vec4(texture2D(fan,b).rgb,texture2D(fanAlpha,b).r):vec4(texture2D(puff,b).rgb,texture2D(puffAlpha,b).r);
        vec4 c=mix(u,v,frame-f);
        // Cool, dense interior and sunlit crystals along the outside of the plume.
        float light=smoothstep(.23,.98,c.r)*(1.-.55*smoothstep(.35,.91,gl_PointCoord.y));
        vec3 snow=mix(vec3(.27,.44,.69),tint,light);
        gl_FragColor=vec4(snow,c.a*fade);
        #include <colorspace_fragment>
      }`}):new T.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{scale:{value:600}},
    vertexShader:`attribute float size; attribute float alpha; varying float fade; uniform float scale;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); fade=alpha; gl_PointSize=min(.8,size*projectionMatrix[1][1]/max(1.,-mv.z))*scale; gl_Position=projectionMatrix*mv; }`,
    fragmentShader:`varying float fade;
      void main(){ vec2 p=gl_PointCoord-.5; float r=dot(p,p)*4.; if(r>1.)discard;
        // Lit tops, cool shaded undersides: white powder still reads against white snow.
        float soft=(1.-r)*(1.-r), lit=clamp(.5-p.y*1.6,0.,1.);
        gl_FragColor=vec4(mix(vec3(.66,.75,.88),vec3(1.),lit*(1.-r*.5)),soft*fade); }`});
  const points=new T.Points(geo,material);
  points.frustumCulled=false;
  points.renderOrder=2;
  scene.add(points);
  let n=0, debt=0, sheets=0, airborne=0, crashed=false;
  // Start at the buried edge. The fan atlas's origin is near the bottom
  // corner of each frame. Its top curls into a slower, drifting powder cloud.
  const emit=(run,w,fan,burst=false)=>{
    n=(n+1)%count;
    const side=(!burst&&w.side)||((n&1)?1:-1);
    const deep=run.powder, power=burst?1:w.edge;
    const reach=(1.+power*1.25+(deep?.54:0))*(.8+Math.random()*.38);
    const back=.26+Math.random()*.44;
    const out=side*(.13+(fan?.39*reach:Math.random()*(burst?1.1:.46)));
    sheet[n]=fan?side:0;
    position[3*n]=w.x-w.u*back+w.v*out;
    position[3*n+1]=w.y+w.rise*out-w.pitch*back+(fan?.41*reach:.19);
    position[3*n+2]=w.z+w.v*back+w.u*out;
    const launch=side*(.6+power*(1.9+Math.random()*2.2));
    const forward=run.speed*((fan?.4:.18)+.22*w.deep);
    const lift=(fan?.85:(.8+Math.random())*(.55+power*1.6))+.68*w.deep;
    velocity[n].set(w.v*launch+w.u*forward,lift+w.pitch*forward+w.rise*launch,w.u*launch-w.v*forward);
    size[n]=reach;
    density[n]=burst?.62:deep?.54+.32*w.deep:.38;
    life[n]=fan?.36+Math.random()*.15:.68+Math.random()*.55;
    age[n]=0;
  };
  return (run,y,dt,height)=>{
    if(run.rewinding){
      points.visible=false;
      age.fill(2);
      airborne=debt=sheets=0;
      crashed=false;
      return;
    }
    material.uniforms.scale.value=height*.5;
    const landing=airborne>.35&&!run.air;
    airborne=run.air?airborne+dt:0;
    const burst=landing||run.crash>0&&!crashed;
    crashed=run.crash>0;
    if(!run.ride&&!run.rail&&!run.air&&(burst||!run.crash&&run.speed>3)){
      const w=wake(run,y);
      const rate=(run.powder?16+run.speed*(1.2+w.deep):0)+w.edge*run.speed*.8;
      debt+=rate*dt;
      for(;debt>=1;debt--)emit(run,w,false);
      if(kit.ready){
        sheets=w.edge<.12?0:sheets+Math.min(43,12+w.edge*run.speed*1.6)*dt;
        for(;sheets>=1;sheets--)emit(run,w,true);
      }
      if(burst)for(let i=0;i<(run.crash?17:5+18*run.impact);i++)emit(run,w,false,true);
    }
    const drag=Math.exp(-2.2*dt);
    let active=false;
    for(let i=0;i<count;i++){
      age[i]+=dt;
      const t=age[i]/life[i];
      if(t>=1){alpha[i]=0;continue;}
      active=true;
      progress[i]=t;
      const v=velocity[i];
      v.multiplyScalar(drag);v.y-=(sheet[i]?3.1:.95)*dt;
      position[3*i]+=v.x*dt;position[3*i+1]+=v.y*dt;position[3*i+2]+=v.z*dt;
      if(sheet[i]){alpha[i]=.79*Math.min(1,t*10)*Math.min(1,(1-t)*2.5);continue;}
      size[i]=.6+2*Math.sqrt(t);
      alpha[i]=density[i]*(1-t)**1.5*Math.min(1,t*8);
    }
    points.visible=active;
    if(active)for(const name of ['position','size','alpha','sheet','progress'])geo.attributes[name].needsUpdate=true;
  };
}

// Lets the page draw and respond. A hidden page gets no animation frames.
const breath=()=>new Promise(done=>{
  requestAnimationFrame(()=>setTimeout(done));
  setTimeout(done,120);
});

export class View {
  constructor(canvas,sky) {
    this.sky=sky;
    this.crew=new Map();
    this.others=[];
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    this.pass.dispose();
    this.noise?.dispose();
    this.fresh=null;
    this.ghost=null;
    this.crew=new Map();
    this.gate=null;
    for(const scene of [this.scene,this.tunnel?.scene])release(scene);
    this.scene=this.mountain=this.tunnel=this.traffic=null;
  }

  load(c,board,look=outfit(board)) {
    this.dispose();
    const scene=this.scene=new T.Scene();
    if(kit.ready){
      scene.environment=(this.shine ||= reflections(this.renderer)).texture;
      scene.environmentIntensity=.64;
    }
    scene.fog=new T.FogExp2(c.forest?0xb7abc3:0x88b6e6,c.free?(phone?.000149:.000113):.0068);
    this.camera.far=c.free?(phone?12500:14000):360;
    this.lightOffset=c.forest?new T.Vector3(22,8.6,-88):new T.Vector3(-64,42,-32);
    this.pass=speedPass(this.renderer,this.lightOffset,phone);
    this.noise=c.free||kit.ready?atmosphere(scene,this.lightOffset,c.forest,!c.free):snowNoise();
    this.mountain=c.free?buildTerrain(c,scene,this.noise,this.lightOffset):buildMountain(c,scene,this.noise);
    const sun=this.sun=new T.DirectionalLight(c.forest?0xffb869:0xffefd7,c.forest?7.3:4.08);
    sun.castShadow=true;
    const resolution=phone?1536:3072;
    sun.shadow.mapSize.set(resolution,resolution);
    Object.assign(sun.shadow.camera,{left:-36,right:36,top:36,bottom:-36,near:.1,far:190});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias=.012;
    sun.shadow.bias=-.000036;
    scene.add(sun,sun.target,new T.HemisphereLight(c.forest?0x8cafff:0x8fc2ff,0xdbeaff,1.17));
    this.pivot=new T.Group();
    this.rider=null;   // a new scene gets a new rider
    this.arms=null;
    this.dress(board,look);
    scene.add(this.pivot);
    this.spray=powder(scene);
    this.trail=c.free?tracks(scene,this.mountain.driftAt):null;
    this.fun=c.free?funProps(c,scene):null;
    this.puffs=c.free||kit.ready?cloud(scene,c.forest):null;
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
    this.load(c,board,look);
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
    renderer.setRenderTarget(null);
    this.pass.compile();
    if(!await step(.55))return false;
    const textures=new Set();
    scene.traverse(o=>{
      for(const m of [o.material].flat())for(const map of Object.values(m||{}))
        if(map?.isTexture && map.image && !map.isRenderTargetTexture)textures.add(map);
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
    if(!await step(.93))return false;
    this.draw(run,0,mode);
    this.reset();
    if(!await step(1))return false;
    this.fresh=c;
    return true;
  }

  reset() {
    this.camYaw=0; this.lean=0; this.pace=0; this.camJump=0;
    this.camPitch=0; this.camX=null; this.tilt=null;
    this.flight=this.kick=0;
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
    const helmet=mode===1;
    const init=this.camX===null||this.onLift!==!!ride||this.helmet!==helmet||Math.hypot(x-this.camX,z-this.camZ)>12;
    this.helmet=helmet;
    if(this.arms)this.arms.visible=helmet&&!run.crash;
    this.onLift=!!ride;
    this.camX=x;this.camZ=z;
    const delta=heading-this.camYaw;
    this.camYaw=init?heading:this.camYaw+ease(0,atan2(sin(delta),cos(delta)),mode===1?16:10,dt);
    const u=sin(this.camYaw),v=cos(this.camYaw);
    this.rider.show(!helmet,!run.flip&&!run.cork&&!run.crash);
    this.contact.visible=!air&&!run.rail;
    if(this.flight>.3&&!air&&!ride&&!run.rail)this.kick=run.crash?.9:run.impact*.72;
    this.flight=air?(this.flight||0)+dt:0;
    this.kick=max(0,(this.kick||0)-dt*2.6);
    const thud=this.reduced?0:this.kick*this.kick;
    const fast=ride?0:paceAt(speed);
    this.pace=init?fast:ease(this.pace,fast,4,dt);
    const strength=this.reduced?0:this.pace;
    let {back:desired,rise,fov}=lens(ride&&!helmet?0:mode,strength,camera.aspect<.87);
    if(helmet){
      this.camPitch=init?refPitch:ease(this.camPitch,refPitch,7,dt);
      const bank=ride||this.reduced?0:turn*(run.carving?.14:.093)*min(1,speed/7)+.09*run.balance;
      this.lean=init?bank:ease(this.lean,bank,7,dt);
      const eye=ride?liftEye(ride,run.altitude,this.mountain.driftAt(x,z)+(c.snow?.(x,z)||0)):
        helmetEye(run,y,this.camYaw,this.camPitch,rise,this.reduced,this.look?.pitch,this.tilt?.pitch);
      if(run.free&&!ride)eye.y=max(eye.y,c.surface(eye.x,eye.z)+this.mountain.driftAt(eye.x,eye.z)+.48);
      setEye(camera,eye,this.look,this.lean);
      if(this.arms&&eye.cabin)this.arms.visible=false;
      if(this.arms?.visible)poseArms(this.arms,run,eye,this.lean,camera.aspect,this.reduced);
    }else if(ride){
      const size=[1,.72,.82,1.65][mode];
      const px=x-(9*u+6*v)*size,pz=z+(9*v-6*u)*size;
      camera.position.set(px,max((c.surface||c.ground)(px,pz)+2.2,run.altitude+3.1*size),pz);
      camera.lookAt(x+u*3,run.altitude+.9,z-v*3);
      this.lean=0;
    }else{
      // Sculpted roofs and balconies reach out past the walls.
      const back=run.free?c.clearDistance(x,z,-u,v,desired,kit.ready?1.3:.4):desired;
      const px=x-u*back,pz=z+v*back;
      if(mode===3&&c.sparkEntrance){
        // Ease the high camera under the timber lintel.
        const portal=c.sparkEntrance.portal;
        rise-=1.6*(1-T.MathUtils.smoothstep(Math.hypot(px-portal.x,pz-portal.z),5,17));
      }
      this.camPitch=init?refPitch:ease(this.camPitch,refPitch,7,dt);
      const followAir=max(air*.64,air-1.45);
      this.camJump=init?followAir:ease(this.camJump,followAir,13,dt);
      this.lean=ease(this.lean,turn*(this.reduced?0:.043+.046*strength),6,dt)+thud*.03*sin(run.time*41);
      const dip=run.charge*.16+run.tuck*.09+thud*.7;
      const bumps=this.reduced?0:.009+.055*(run.snow?.rough||0)*min(1,speed/9);
      const hum=strength*(air?0:bumps)*(sin(run.time*37)+.5*sin(run.time*62));
      const ground=run.free?c.surface(px,pz)+this.mountain.driftAt(px,pz):c.ground(px,-pz);
      let py=max(ground+.94,y+rise-Math.tan(this.camPitch)*back+this.camJump+hum-dip);
      // Keep the skyline in frame on steep descents without raising the camera.
      const skyline=run.free?T.MathUtils.smoothstep(-this.camPitch,.12,.58):0;
      const aim=y+rise*.66+this.camJump+min(.42,this.camJump*.14)-dip+back*(.13*skyline+(run.free?.062:.026));
      let pitch=atan2(aim-py,back);
      // Frame tall village landmarks on arrival. Blend back to the normal
      // chase view as soon as the rider turns away or pushes off.
      const spot=run.start?.view;
      if(mode===0&&spot?.target){
        const weight=(1-T.MathUtils.smoothstep(Math.hypot(x-spot.x,z-spot.z),0,11))*
          T.MathUtils.smoothstep(cos(this.camYaw-spot.yaw),.6,1);
        const [a,b]=run.start.points[0];
        py+=(max(ground+.94,y+1.6)-py)*weight;
        pitch+=(min(.275,atan2(spot.target-py,Math.hypot(a-px,b-pz)))-pitch)*weight;
        fov+=weight*12;
      }
      camera.position.set(px,py,pz);
      camera.rotation.set(pitch,-this.camYaw,-this.lean,'YXZ');
    }
    camera.fov=init?fov:ease(camera.fov,fov,10,dt);
    camera.updateProjectionMatrix();
    if(!run.free)this.sky.style.transform='translate3d('+(-this.camYaw*25)+'%, '+((this.camPitch+.3)*46+this.camJump*1.6)+'%, 0) rotate('+this.lean+'rad)';
    this.pass.render(this.scene,camera,strength,turn,helmet);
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
    this.rider=createRider(board,look.jacket,look);
    if(kit.ready){
      this.arms=forearms(board);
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
        pivot.position.set(x,y+s.air+.82,z);
        orientRider(pivot,s,pitch,s.grind>.1?0:roll);
        // Friends sink into deep powder like you do (not the groomed edge berm), less when fast.
        if(!s.air){
          const bank=this.mountain.driftAt(x,z);
          pivot.position.y=y+bank-immersion(bank,s.speed||0,o.board&&s.boardType);
          pivot.translateY(.83);
        }
        rider.pose({...freestylePose(s),time:run.time,turn:s.edge,tuck:s.tuck,brake:s.brake,air:s.air,grab:s.grip,bank:roll,slip:s.yaw-s.heading,
          grabDir:s.gd,trickDir:s.td,crash:Math.min(1,s.crash*3),speed:s.speed,
          gait:s.ga,stride:s.stride,cadence:run.time*2*Math.PI*(s.ga==='walk'?1.1:o.board?1.5:1.25)});
      }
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
    const {x,z,yaw,ride,air,course:c}=run;
    if(inTunnel(ride)){
      this.tunnel ||= createTunnel();
      this.tunnel.update(ride.t,this.camera.aspect);
      this.camX=null;
      return this.renderer.render(this.tunnel.scene,this.tunnel.camera);
    }
    const {pivot,sun}=this, {sin,cos,atan}=Math;
    this.mountain(run,mode===1);
    // In deep powder you ride in the snow, not on it, rising as you pick up speed.
    const h=c.surface, bank=this.mountain.driftAt(x,z);
    const snap=!this.tilt||Math.hypot(x-this.tilt.x,z-this.tilt.z)>12;
    const sink=air?0:(run.powder?immersion(bank,run.speed,run.board&&run.boardType):0)-bank;
    this.sink=snap?sink:ease(this.sink,sink,8,dt);
    const base=h(x,z), top=base+bank, y=base-this.sink, fx=sin(yaw), fz=-cos(yaw);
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
    pivot.visible=!ride;
    pivot.position.set(x,y+air+.87,z);
    orientRider(pivot,run,pitch,roll);
    if(!air){
      // The base of the skis or board rests on the snow (a centimetre clears the mesh).
      pivot.position.y=y+.012;
      pivot.translateY(.83);
    }
    this.pose(run,mode);
    if(run.riders.length && !this.traffic)this.traffic=createTraffic(c,this.scene);
    this.traffic?.(run);
    this.drawCrew(run,this.others);
    this.drawGate(run);
    this.spray(run,top,dt);
    this.trail?.(run);
    this.puffs?.(run,top,dt,this.renderer.domElement.height);
    sun.target.position.set(x+fx*10,run.altitude-3,z+fz*10);
    sun.position.copy(this.lightOffset).add(sun.target.position);
    this.follow(run,dt,mode,y,atan(slope(10)),run.heading??yaw);
  }

  pose(run,mode){
    const {time,turn,brake,air,crash,speed,grip,grabDir,trickDir}=run;
    this.rider.pose({...freestylePose(run),helmet:mode===1,time,turn:run.edge??turn,tuck:run.tuck,brake:run.brakeAmount??+brake,air,bank:this.tilt?.roll,
      grab:grip,grabDir,trickDir,crash:Math.min(1,crash*3),speed,gait:run.gait,stride:run.stride,cadence:run.cadence});
  }

  draw(run,dt,mode=0,ghost){
    if(run.free)return this.drawFree(run,dt,mode);
    const {course:c,s,x,turn,yaw,time,air}=run;
    const {pivot,sun}=this;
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
    this.puffs?.(run,y,dt,this.renderer.domElement.height);
    this.mountain(s,time);
    const refPitch=Math.atan((c.base(s+16)-c.base(s-8))/24);
    const path=Math.atan((c.center(s+15)-c.center(s))/15);
    sun.target.position.set(x,y-4,-s-16);
    sun.position.copy(this.lightOffset).add(sun.target.position);
    this.follow(run,dt,mode,mode===1?y:c.ground(x,s),refPitch,path+(mode===1?.44:.22)*turn);
  }
}
