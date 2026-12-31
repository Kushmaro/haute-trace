import * as T from './vendor/three.module.js';
import { kit } from './kit.js';
import { grain, snowAt } from './snow-conditions.js';

export const TRACK={segments:1600,step:.7,gap:3};
export function tracks(scene,driftAt=()=>0,snowTopAt,sun=new T.Vector3(-64,42,-32),wear){
  // Share one extra draw across the whole crowd. A busy slope should
  // never shorten the player's own trail or change their rewind history.
  const player=trackBuffer(scene,driftAt,snowTopAt,sun,wear,false);
  let crowd;
  return (run,spray)=>{
    player(run);
    if(run.riders?.length)crowd??=trackBuffer(scene,driftAt,snowTopAt,sun,wear,true);
    crowd?.(run,spray);
  };
}

// Each cut has a compressed floor, two raised shoulders and feathered edges.
// Keep the floors first in the buffer, followed by both banks of every cut.
// Oldest cuts make way for new ones without reallocating the geometry.
function trackBuffer(scene,driftAt,snowTopAt,sun,wear,crowd){
  const segments=crowd?2048:TRACK.segments, banks=segments*8;
  const positions=new Float32Array(segments*24*3), profile=new Float32Array(positions.length);
  const index=new Uint16Array(segments*2*30);
  for(let q=0,i=0;q<segments*2;q++){
    const b=banks+q*8, c=q*4;
    const start=[b+1,b,c,c+1,b+2,b+3], end=[b+5,b+4,c+2,c+3,b+6,b+7];
    for(let j=0;j<5;j++){
      index.set([start[j],start[j+1],end[j],start[j+1],end[j+1],end[j]],i);
      i+=6;
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('profile',new T.BufferAttribute(profile,3).setUsage(T.DynamicDrawUsage));
  geo.setIndex(new T.BufferAttribute(index,1));
  geo.setDrawRange(0,0);
  // Blend as dst * (1 - alpha + rgb). Both the blue occlusion in a cut
  // and the glancing light on its lip inherit tree shadows and the sun.
  const contact=new T.Vector2();
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:{contact:{value:contact},radius:{value:wear?.relief?.radius||0}},transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4,
    blending:T.CustomBlending,blendSrc:T.DstColorFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor,
    vertexShader:`
      uniform vec2 contact;
      uniform float radius;
      attribute vec3 profile;
      varying vec3 cut;
      varying vec2 ground;
      varying float fade;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        cut=profile;
        ground=position.xz;
        float distanceXZ=length(contact-ground);
        fade=smoothstep(.53,1.14,distanceXZ)*(1.-smoothstep(42.,130.,-mv.z));
        if(cut.y<0.){
          fade*=smoothstep(radius*.71,radius,distanceXZ);
          cut.y=-cut.y;
        }
      }`,
    fragmentShader:`
      varying vec3 cut;
      varying vec2 ground;
      varying float fade;
      float flake(vec2 p){
        vec3 h=fract(mod(floor(p).xyx,251.)*vec3(.1031,.1030,.0973));
        h+=dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z)-.5;
      }
      void main(){
        // Break up the outer crust into small clumps fixed in the snow.
        // A ski groove is only a few pixels wide beyond the next turn.
        // Average the fine corrugations there to avoid sparkling outlines.
        float detail=1.-smoothstep(.06,.68,fwidth(cut.x));
        float grain=(.41*flake(ground*16.)+.71*flake(ground*72.))*detail;
        float a=abs(cut.x)+grain*.23*smoothstep(.55,1.4,abs(cut.x));
        float comb=cos(28.*a+sin(11.*a))*.047+cos(57.*a)*.032;
        float packed=.30+.70*smoothstep(.64,.99,a)+comb*detail;
        float trough=packed*(1.-smoothstep(.97,1.4,a));
        float glint=smoothstep(1.23,1.51,a)*(1.-smoothstep(1.51,1.83,a));
        float flank=sign(cut.x)*cut.z*(smoothstep(1.04,1.87,a)*2.-1.);
        float rim=smoothstep(.97,1.49,a)*(1.-smoothstep(1.46,2.,a));
        float w=fade*cut.y*(1.+grain*.54);
        vec3 change=-vec3(.56,.42,.25)*trough+rim*(flank*.5+glint*vec3(.31,.28,.25));
        gl_FragColor=vec4((vec3(.6)+change)*w,.6*w);
      }`
  }));
  mesh.frustumCulled=false;
  mesh.renderOrder=1;
  scene.add(mesh);
  const light=sun.clone().normalize(), when=new Float64Array(segments);
  let last=null,riders=new WeakMap(),next=0,time=0,session;
  return (run,spray)=>{
    contact.set(run.x,run.z);
    const {position,profile}=geo.attributes;
    position.clearUpdateRanges();
    profile.clearUpdateRanges();
    // Changing the weather also changes the height of every drift.
    // Old cuts would hang above the new surface or sink out of sight.
    if(session!==run.snowSession){
      session=run.snowSession;
      geo.setDrawRange(0,0);
      when.fill(0);
      next=0;
      last=null;
      if(crowd)riders=new WeakMap();
    }
    let erased=0;
    while(when[(next+segments-1)%segments]>run.time){
      next=(next+segments-1)%segments;
      positions.fill(0,next*24,next*24+24);
      positions.fill(0,banks*3+next*48,banks*3+next*48+48);
      when[next]=0;
      erased++;
    }
    if(erased){
      if(!when[(next+segments-1)%segments]){
        next=0;
        geo.setDrawRange(0,0);
      }
      // Rewind typically removes just one or two pairs of grooves. Keep
      // both uploads local, splitting the ranges at the end of the ring.
      const eraseRange=(start,count)=>{
        position.addUpdateRange(start*24,count*24);
        position.addUpdateRange(banks*3+start*48,count*48);
      };
      eraseRange(next,Math.min(erased,segments-next));
      if(next+erased>segments)eraseRange(0,next+erased-segments);
    }
    if(time>run.time||run.rewinding){
      last=null;
      if(crowd)riders=new WeakMap();
    }
    time=run.time??0;
    if(!run.rewinding){
      if(crowd){
        // Traffic is sorted and respawned dynamically. Key on the actual
        // rider, never their index, to keep separate lines across a merge.
        for(const rider of run.riders){
          const d2=(rider.x-run.x)**2+(rider.z-run.z)**2;
          if(d2>88**2||rider.speed<1.5||rider.crash||rider.stopped)riders.delete(rider);
          else riders.set(rider,cut(run,rider,riders.get(rider),d2<42**2?spray:null));
        }
      }else last=run.air||run.ride||run.rail||run.speed<1.5||run.crash?null:cut(run,run,last);
    }
    if(position.updateRanges.length)position.needsUpdate=true;
    if(profile.updateRanges.length)profile.needsUpdate=true;
  };
  function cut(state,rider,last,spray){
    const {course:c}=state;
    const {x,z,board}=rider;
    if(!last)return {x,z};
    const d=Math.hypot(x-last.x,z-last.z);
    if(d<TRACK.step)return last;
    if(d>TRACK.gap)return {x,z};
    const nx=-(z-last.z)/d, nz=(x-last.x)/d;
    const lightAcross=nx*light.x+nz*light.z;
    let run=state;
    if(crowd){
      // Body orientation anticipates the bend. Its angle to the actual
      // travel vector indicates how far the tails slide out of the turn.
      const {speed,yaw,turn}=rider, piste=rider.path.piste;
      const slip=T.MathUtils.clamp(nx*Math.sin(yaw)-nz*Math.cos(yaw),-.34,.34);
      run={course:c,x,z,board,piste,speed,yaw,turn,edge:turn,slip,heading:Math.atan2(nz,nx),
        free:true,powder:piste.surface==='backcountry',snowSession:state.snowSession,
        carving:Math.abs(slip)<.07&&Math.abs(turn)>.15};
      run.snow=snowAt(run);
    }
    const loose=run.powder?.7+.3*(run.snow?.loose||0):.55*(run.snow?.loose||0);
    const firm=run.snow?.firm||0, slip=run.slip||0;
    const skid=Math.min(1,Math.abs(slip)*2.7+Math.abs(run.butterSpin||0)*4);
    const load=Math.min(1,Math.abs(run.edge||0)+skid+(run.landing||0)*.62);
    const outside=-Math.sign(Math.abs(slip)>.045?slip:run.edge||0);
    // Let long tracks retain the depth changes as the deck planes over
    // a thin patch or ploughs into a drift below a landing.
    const buried=run.powder?T.MathUtils.smoothstep(run.sink??.18,.015,.24):0;
    const deep=run.powder?loose*(.45+.73*buried):0;
    const relief=!crowd&&wear?.relief&&!run.piste?.park&&(!run.powder||run.sink>.008);
    const half=board?(.14+.13*loose)*(run.carving?.48+.3*deep:1)+.32*skid:.044+.041*loose+.03*skid;
    const base=snowTopAt&&!run.piste?.park&&(run.powder||!run.piste?.features)?snowTopAt:
      (u,v)=>(c.surface||c.ground)(u,v)+driftAt(u,v);
    const join=last.board===run.board&&last.slot!==undefined&&when[last.slot]===last.time;
    const lipWidth=(.033+.042*load+.094*loose+.088*deep)*(board?1:.51);
    for(let l=0;l<2;l++){
      const q=next*2+l, floor=q*4, lip=banks+q*8;
      if(l&&run.board){
        positions.fill(0,floor*3,floor*3+12);
        positions.fill(0,lip*3,lip*3+24);
        continue;
      }
      const off=run.board?0:l?.13:-.13;
      // Reuse every vertex at the join. A switch of edge or snow type
      // shouldn't leave a hole (or a double-dark triangle) behind.
      if(join){
        const prev=last.slot*2+l;
        for(const a of [positions,profile]){
          a.copyWithin(floor*3,prev*12+6,prev*12+12);
          a.copyWithin(lip*3,banks*3+prev*24+12,banks*3+prev*24+24);
        }
      }
      for(let end=join?1:0;end<2;end++){
        const point=end?run:last;
        for(let side=0;side<2;side++){
          const sign=side?1:-1;
          const pressure=1+sign*outside*load*.6;
          const density=Math.min(1,.43+.28*load+.28*loose-.23*firm)*Math.sqrt(pressure)*(crowd?.89:1);
          // Powder breaks in blocks along the loaded rail. The two
          // inside ridges between the skis only have half a gap each.
          const inner=!board&&side!==l;
          const rough=.95+(.16+.18*deep)*Math.sin(point.x*15.3-point.z*8.2+sign);
          const rise=(.007+.012*load+.063*loose+.051*deep)*(1-.59*firm)*pressure*rough*(inner?.45:1)*
            (run.powder?.36+.64*buried:1);
          const width=Math.min(lipWidth*pressure*rough,inner?.13-half:Infinity);
          const mark=(i,delta,height,across)=>{
            const offset=off+sign*(half+delta),u=point.x+nx*offset,v=point.z+nz*offset;
            positions.set([u,base(u,v)+height,v],i*3);
            profile.set([sign*across,relief?-density:density,lightAcross],i*3);
          };
          mark(floor+end*2+side,0,.03,1);
          mark(lip+end*4+side*2,width*(.42-.14*deep),.03+rise,1.5);
          mark(lip+end*4+side*2+1,width,.008,2);
        }
      }
    }
    // Sample one pressure footprint per metre, independent of how far
    // the rider travelled in a rendered frame. The first is centred at .5 m.
    let stamp=last.stamp??.5;
    if(wear)for(;stamp<d;stamp++){
      wear.stamp(last.x+nz*stamp,last.z-nx*stamp,Math.max(.25,half+(board?0:.13)+lipWidth),load,time);
    }
    if(spray){
      if(run.powder)run.altitude=(c.surface||c.ground)(x,z);
      spray(run,base(x,z));
    }
    for(const attr of Object.values(geo.attributes)){
      attr.addUpdateRange(next*24,24);
      attr.addUpdateRange(banks*3+next*48,48);
    }
    geo.setDrawRange(0,Math.max(geo.drawRange.count,(next+1)*60));
    const end={x,z,board,slot:next,time,stamp:wear?stamp-d:undefined};
    when[next]=time;
    next=(next+1)%segments;
    return end;
  }
}

// A skid drives a dense sheet of snow across the board. The loose wake
// travelling with the rider follows the direction of motion even in a skid.
function wake(run,y){
  const {x,speed,turn,slip=0,course}=run,z=run.free?run.z:-run.s;
  const yaw=run.yaw+2*Math.PI*(run.butterSpin||0), u=Math.sin(yaw),v=Math.cos(yaw);
  const heading=run.heading??run.yaw, fx=Math.sin(heading),fz=-Math.cos(heading);
  const loose=run.snow?.loose??(run.powder?.68:0),firm=run.snow?.firm||0;
  const lean=run.edge??turn??0;
  const skid=Math.min(1,Math.abs(Math.sin(slip))*2.2);
  const load=Math.abs(lean)*.54+skid+(run.brakeAmount??+!!run.brake)*.84+
    Math.abs(run.catchTurn||0)*5+.46*(run.butter||0)+.89*(run.landing||0);
  const pace=Math.min(1.09,speed/12);
  const edge=Math.min(1,load*(1+.35*loose))*(1-.64*firm)*pace;
  const side=Math.abs(slip)>.045?-Math.sign(slip):Math.abs(lean)>.1?-Math.sign(lean):0;
  const h=run.free?(course.surface||course.ground):(x,z)=>course.ground(x,-z);
  const dx=(h(x+1,z)-h(x-1,z))*.5,dz=(h(x,z+1)-h(x,z-1))*.5;
  const depth=run.powder?T.MathUtils.smoothstep(y-run.altitude,0,.4):0;
  const cloud=(loose*(run.powder?.67:.4)+depth*.3+Math.min(.36,run.sink||0))*pace;
  // Dense pockets break away in short bursts along a carve.
  const pack=1+.57*grain(x*.93,z*.93)+.25*grain(x*3.1,z*3.1);
  // A flat board parts a deep drift in two low waves. As an edge sets,
  // the same volume accelerates up the outside wall of the turn.
  const lift=run.powder?T.MathUtils.smoothstep(edge,.05,.68):1;
  const force=Math.min(1.66,(edge+cloud*(.32+.68*lift))*pack);
  // On packed snow only speed and a set edge can tear out a standing wall
  // of snow. It hangs behind the turn where powder would roll away.
  const tail=run.powder?0:T.MathUtils.smoothstep(edge,.24,.74)*T.MathUtils.smoothstep(speed,6,17);
  return {x,z,y,u,v,fx,fz,dx,dz,edge,side,skid,cloud,lift,force,tail};
}

// Fine crystals and billows drift in the same eastward wind.
const windX=1.32,windZ=.46;

// Sample the same moving shadows as the deck. A vertex sample per chip
// or fan corner keeps the shadow filter off large, overlapping billboards.
const sprayLight=`
  #include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
  #endif
  uniform float sunlit,scatter;
  uniform vec3 sun;
  varying vec3 beam,fill;
  float lightAt(vec3 point){
    float visibility=sunlit;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow s=directionalLightShadows[0];
      visibility*=getShadow(directionalShadowMap[0],s.shadowMapSize,s.shadowIntensity,
        s.shadowBias,s.shadowRadius,directionalShadowMatrix[0]*vec4(point,1.));
    #endif
    #if NUM_DIR_LIGHTS > 0
      beam=directionalLights[0].color*(scatter*visibility);
    #else
      beam=vec3(0.);
    #endif
    #if NUM_HEMI_LIGHTS > 0
      fill=.42*mix(hemisphereLights[0].skyColor,hemisphereLights[0].groundColor,.21);
    #else
      fill=vec3(.17,.26,.42);
    #endif
    return visibility;
  }`;

// Instanced sheets stay rooted at the loaded edge in world space, even
// when viewed from the side. The finer suspended snow rolls into billows.
// Quads avoid the GPU point-size ceiling on close, high-resolution views.
function plumes(scene,lighting,count,wear,focus){
  const {sun:{value:light},sunlit}=lighting;
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1,1,3));
  const attr=(name,size=4)=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(count*size),size).setUsage(T.DynamicDrawUsage);
    geo.setAttribute(name,a);
    return a;
  };
  const centre=attr('centre'),shape=attr('shape'),slope=attr('slope'),powder=attr('powder',2);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    defines:{...(kit.ready?{FLIPBOOK:1}:{}),...(wear?{MIST_SHADE:1}:{})},
    lights:true,uniforms:{...T.UniformsUtils.clone(T.UniformsLib.lights),...lighting,
      wakeMap:{value:wear?.map},mistOrigin:{value:wear?.mist},
      focus:{value:focus},fan:{value:kit.maps.spray_fan},fanAlpha:{value:kit.maps.spray_fan_alpha},
      puff:{value:kit.maps.spray_puff},puffAlpha:{value:kit.maps.spray_puff_alpha}},
    vertexShader:`
      ${sprayLight}
      attribute vec4 centre,shape,slope;
      // How far a billow curls, and how much of the packed base is in it.
      attribute vec2 powder;
      varying vec2 coord;
      varying float frame,fade,clearance,shimmer,packed;
      varying vec3 lane;
      uniform vec3 focus;
      #ifdef MIST_SHADE
        uniform sampler2D wakeMap;
        uniform vec2 mistOrigin;
      #endif
      void main(){
        float t=centre.w;
        bool sheet=shape.z!=0.;
        vec3 delta;
        vec2 st=uv;
        if(sheet){
          // The leading lip moves with the deck, the top curls back
          // towards the wake. Keep the thin, early frames tightly cropped.
          st*=min(1.,.53+1.6*t);
          vec2 offset=st-.095;
          float roll=offset.y*offset.y;
          vec2 curl=vec2(-slope.w,slope.z)*shape.w*roll*.76;
          vec2 flow=slope.zw*(offset.x*(1.-.45*roll)-.15*roll)+curl;
          delta=vec3(flow.x,dot(slope.xy,flow)+offset.y*shape.z,flow.y)*shape.x;
        }else{
          float s=sin(shape.w),c=cos(shape.w);
          vec2 offset=mat2(c,s,-s,c)*position.xy*shape.x;
          delta=vec3(offset*vec2(1.07,.89),0.)*mat3(viewMatrix);
        }
        vec3 point=centre.xyz+delta;
        vec4 mv=viewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*mv;
        // Taper only foreground mist crossing the follow camera's view
        // of the rider. Keep the low fan and snow beyond the rider intact.
        vec3 aim=(viewMatrix*vec4(focus,1.)).xyz;
        lane.xy=aim.xy*mv.z-mv.xy*aim.z;
        lane.z=smoothstep(2.,3.8,-aim.z)*smoothstep(.2,1.25,mv.z-aim.z);
        vec3 toEye=normalize(cameraPosition-centre.xyz);
        float forward=max(0.,dot(-toEye,sun));
        shimmer=.29*pow2(forward)+.71*pow4(pow2(forward));
        clearance=(sheet?0.:slope.z)+delta.y-dot(delta.xz,slope.xy);
        lightAt(point);
        // The projected wake stores the extinction of the entire column.
        // Follow this ray to the slope and attenuate the lower layers.
        #ifdef MIST_SHADE
          float incidence=sun.y-dot(sun.xz,slope.xy);
          if(incidence>.07){
            vec2 ground=point.xz-sun.xz*max(0.,clearance)/incidence;
            vec2 patchUV=clamp((ground-mistOrigin)/16.,.0078125,.9921875);
            float column=texture2D(wakeMap,patchUV*vec2(.25,.2)+vec2(0.,.8)).r;
            beam*=1.-column*.85*(1.-smoothstep(.0,shape.x*.56,clearance));
          }
        #endif
        // Keep the sun-facing side warm as the wind rolls each billow.
        beam*=1.+.72*clamp(dot(delta,sun)/shape.x,-.55,.55);
        // A compact blue foot gives way to a sunlit, translucent crest.
        // Only direct light makes the airborne crystals flash.
        float cap=smoothstep(.02,.58,clearance/shape.x);
        fill*=mix(vec3(1.),vec3(.76,.87,.96),powder.x*(1.-cap));
        shimmer+=powder.x*cap*(.14+.52*forward);
        packed=powder.y;
        fade=shape.y*smoothstep(.86,2.7,-mv.z);
        // The airborne billows provide volume when a fan is edge-on.
        // Fade out the sheet before it collapses into a bright line.
        if(sheet)fade*=smoothstep(.20,.64,abs(dot(vec2(-slope.w,slope.z),toEye.xz)));
        coord=vec2(st.x,1.-st.y);
        // Hold the dense, torn frames for longer in a packed wall of snow.
        float page=mix(t,t*(.34+.42*t),packed);
        frame=sheet?-(1.65+page*12.35):1.25+page*12.75;
      }`,
    fragmentShader:`
      varying vec2 coord;
      varying float frame,fade,clearance,shimmer,packed;
      varying vec3 lane;
      varying vec3 beam,fill;
      #ifdef FLIPBOOK
      uniform sampler2D fan,fanAlpha,puff,puffAlpha;
      vec4 sampleFrame(float f){
        vec2 p=(coord*.98+.01+vec2(mod(f,4.),floor(f/4.)))*.25;
        return frame<0.?vec4(texture2D(fan,p).rgb,texture2D(fanAlpha,p).r)
                        :vec4(texture2D(puff,p).rgb,texture2D(puffAlpha,p).r);
      }
      #endif
      void main(){
        float opacity=fade*smoothstep(-.052,.08,clearance);
        vec2 offset=lane.xy*gl_FragCoord.w*vec2(1.,.67)-vec2(0.,.105);
        opacity*=1.-.79*lane.z*(1.-smoothstep(.025,.56,dot(offset,offset)));
        if(opacity<.003)discard;
        // Stretched tall, a sheet would show the straight sides of its frame.
        if(frame<0.){
          float torn=.10*sin(coord.y*17.+coord.x*9.+frame)*coord.y;
          opacity*=mix(1.,smoothstep(.02,.26,coord.x+torn)*smoothstep(.0,.13,1.-coord.x+torn)*smoothstep(.0,.16,1.-coord.y),packed);
        }
        #ifdef FLIPBOOK
        float key=abs(frame),f=floor(key);
        vec4 c=mix(sampleFrame(f),sampleFrame(f+1.),key-f);
        float brightness=smoothstep(.03,.91,c.r);
        float density=c.a;
        #else
        vec2 p=coord*2.-1.;
        float brightness=1.-coord.y;
        float density=pow(max(0.,1.-dot(p,p)),2.);
        #endif
        // The flipbook carries simulated light penetration and density.
        // Thin crests transmit a bright rim, even when the fan is fading.
        float rim=shimmer*(1.-.86*density)*(.27+.66*brightness);
        vec3 snow=fill*(.84+.43*brightness)+beam*(.12+.92*brightness+rim);
        // White spray over white snow shows only by its shade. Let the thick
        // of the sheet hold back the sun, and light the torn edge.
        float core=packed*smoothstep(.12,.62,density)*(1.-.72*brightness);
        snow*=1.-core*vec3(.68,.50,.24);
        snow+=beam*packed*.42*smoothstep(.45,.85,brightness);
        gl_FragColor=vec4(snow,min(1.,opacity*density*(1.+.8*packed)));
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,material);
  mesh.frustumCulled=mesh.visible=false;
  mesh.renderOrder=2;
  scene.add(mesh);
  const pool=Array.from({length:count},()=>({age:1,life:0}));
  // Two cursors in one batch keep a busy piste from cutting short the
  // player's spray. Draw the other riders' sheets behind the local wake.
  const half=count/2;
  let next=0,traffic=0,fanSide=1,mistSide=1;
  function emit(run,w,fan,impact,opacity=1,other=false){
    const index=other?traffic++%half:half+next++%half;
    const p=pool[index];
    // A flat base parts the snow on both sides. Sheets and puffs arrive
    // at different rates, so alternate each stream independently.
    let side=(!impact&&w.side)||((index&1)?-1:1);
    if(run.powder&&!w.side&&!impact&&!other){
      if(fan)side=fanSide=-fanSide;
      else side=mistSide=-mistSide;
    }
    const power=impact||w.force;
    // The active edge sheds a continuous fan. In powder, the submerged
    // nose also peels snow outwards before the spray reaches the bindings.
    const bow=Math.random()<w.cloud*.37;
    // On touchdown the whole running length evacuates snow at once.
    const back=impact?(Math.random()-.5)*1.36:fan&&run.powder?-.46+Math.random()*.34:
      bow?-.54+Math.random()*.49:
      (.04+Math.random()*.61)*(1-w.skid)+w.skid*(Math.random()-.5)*1.24;
    const offset=side*((run.board?.15:.21)+(fan?.025:Math.random()*.19));
    p.x=w.x-w.u*back+w.v*offset;
    p.z=w.z+w.v*back+w.u*offset;
    p.y=w.y+(p.x-w.x)*w.dx+(p.z-w.z)*w.dz+.025;
    p.fan=fan;
    p.dx=w.dx;p.dz=w.dz;
    const swing=(Math.random()-.5)*(run.powder&&impact?2.36:.46+.85*w.skid);
    const a=side*Math.cos(swing),b=Math.sin(swing);
    p.u=w.v*a+w.u*b;p.v=w.u*a-w.v*b;
    const out=fan?.53+Math.random()*.47:.62+power*(1.12+Math.random()*2.45);
    const forward=run.speed*(fan?(run.powder&&!impact?.63:.45):.24+Math.random()*.28);
    p.vx=p.u*out+w.fx*forward;
    p.vz=p.v*out+w.fz*forward;
    p.vy=fan?0:(.62+Math.random()*1.23)*(.15+power*2.35+.83*w.skid);
    p.size=(fan?.66+power*1.46:.69+power*.93+w.cloud*.25)*(.85+Math.random()*.36);
    p.density=(fan?.77+w.edge*.12:impact?.74:.58+w.cloud*.12+.1*w.skid)*opacity;
    p.life=fan?.21+.075*power+Math.random()*.13:.63+Math.random()*.42+w.cloud*.34;
    p.curl=(.3+Math.random()*.56)*side;
    p.height=fan?.61+w.edge*.24+.21*Math.min(1,w.cloud)+Math.random()*.21:0;
    p.roll=run.powder?Math.min(1.25,w.cloud*(.54+.46*w.lift)+.42*impact):0;
    if(run.powder){
      if(!impact){
        p.height*=.46+.54*w.lift;
        p.density*=.62+.38*w.lift;
        // The shovel pushes a low bow wave. Lighter snow released from
        // the tail rises through it and hangs behind the rider.
        p.vy*=bow?.37:.56+.32*w.lift;
      }
      if(!fan){
        p.life+=.15*p.roll;
        p.curl*=1+1.6*p.roll;
      }
    }
    p.packed=w.calm?0:impact&&!run.powder?Math.min(1,impact):w.tail;
    if(p.packed){
      const k=p.packed;
      if(impact){
        // The base slaps flat, so packed snow leaves in a ring. The last
        // of it is carried on down the line of travel and hangs there.
        const turn=Math.random()*2*Math.PI,c=Math.cos(turn),s=Math.sin(turn);
        p.u=c;p.v=s;
        const throwOut=fan?1.6+2.6*k*Math.random():1.1+3.4*k*Math.random(),on=run.speed*(fan?.42:.3+.5*Math.random());
        p.vx=c*throwOut+w.fx*on;p.vz=s*throwOut+w.fz*on;
        p.size=fan?1+1.1*k*Math.random():.7+.8*k;
        p.life=fan?.42+.3*Math.random():.8+1.05*k*Math.random();
        p.height=fan?.26+.24*k*Math.random():0;
        p.density=fan?1:.5;
      }else if(fan){
        p.size*=1+.52*k;
        // The baked sheet only fills the foot of its frame.
        p.height*=1+k*(1.25+1.35*Math.random());
        p.life+=k*(.20+.16*Math.random());
      }else{
        // Fines shaken out of the wall stay over the cut as it moves on.
        const still=1-.62*k;
        p.vx=p.u*out*.7+w.fx*forward*still;p.vz=p.v*out*.7+w.fz*forward*still;
        p.vy*=1+1.1*k;
        p.size*=1+.38*k;
        p.life+=k*(.45+.6*Math.random());
        p.density*=1-.30*k;
      }
    }
    p.age=impact?p.life*.07:0;
    p.rise=fan?0:.09;
  }
  function advance(dt,clear){
    const drag=Math.exp(-2.6*dt);
    let active=0;
    for(let i=0;i<count;i++){
      const p=pool[i<half?(traffic+i)%half:half+(next+i)%half];
      if(clear)p.life=0;
      if(p.age>=p.life)continue;
      p.age+=dt;
      const t=p.age/p.life;
      if(t>=1)continue;
      p.vx*=drag;p.vz*=drag;
      // Fine snow is caught by the same eastward wind as the spindrift.
      if(!p.fan){p.vx+=(1-drag)*windX;p.vz+=(1-drag)*windZ;}
      p.x+=p.vx*dt;p.z+=p.vz*dt;
      p.y+=(p.dx*p.vx+p.dz*p.vz)*dt;
      if(!p.fan){
        p.vy=p.vy*drag-.94*dt;
        p.rise=Math.max(0,p.rise+p.vy*dt);
      }
      // The leading edge rolls out, up and back into the drifting wake.
      // Translate along the tangent plane so the plume and its shadow
      // stay together on the side of a bank.
      const arc=p.roll*4*t*(1-t);
      const out=p.fan?0:arc*(.98-1.6*t);
      const x=p.x+p.u*out,z=p.z+p.v*out,y=p.y+(p.dx*p.u+p.dz*p.v)*out;
      const rise=p.fan?0:p.rise+.39*arc;
      const height=p.height*(1+.18*arc);
      const radius=p.size*(p.fan?1:.51+1.19*Math.sqrt(t));
      const alpha=p.density*Math.min(1,.21+t*12)*(p.fan?Math.min(1,(1-t)*2.7):1-t);
      if(wear&&sunlit.value>.04){
        // Project the centre of the billow along the sun ray onto its
        // local slope. The actual receiving mesh supplies the last few cm.
        const incidence=light.y-p.dx*light.x-p.dz*light.z;
        if(incidence>.07){
          const spread=p.fan?radius*(.12+t*.32):0;
          const mid=p.fan?spread*height*.69:rise;
          const cast=mid/incidence;
          wear.shadow(x+p.u*spread-light.x*cast,z+p.v*spread-light.z*cast,
            .17+radius*.32+.29*mid,alpha*sunlit.value*(1-t)*(p.fan?.23:.18)*(1+.9*p.packed));
        }
      }
      centre.setXYZW(active,x,y+rise,z,t);
      shape.setXYZW(active,radius,alpha,height,p.curl*(.5+t));
      slope.setXYZW(active,p.dx,p.dz,p.fan?p.u:rise,p.v);
      powder.setXY(active,p.roll,p.packed);
      active++;
    }
    mesh.visible=!!active;
    geo.instanceCount=active;
    if(active)centre.needsUpdate=shape.needsUpdate=slope.needsUpdate=powder.needsUpdate=true;
  }
  return {emit,advance};
}

// The larger fragments fly on ballistic arcs. Retire them at the tangent
// plane of the slope and vary their glint as the crystals tumble.
function crystals(scene,lighting,local){
  const count=local+local/4;
  const geo=new T.BufferGeometry();
  const flakes=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  const grains=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  const motion=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',flakes);
  geo.setAttribute('grain',grains);
  geo.setAttribute('motion',motion);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,lights:true,uniforms:{
    ...T.UniformsUtils.clone(T.UniformsLib.lights),...lighting,height:{value:1}
  },
    vertexShader:`
      ${sprayLight}
      attribute vec3 grain,motion;
      uniform float height;
      varying float opacity,glint,clump,angle;
      varying vec3 streak,toLight;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        float px=abs(grain.x)*.5*height*projectionMatrix[1][1]/max(.1,-mv.z);
        opacity=grain.y*smoothstep(.55,1.9,-mv.z)*min(1.,px);
        clump=step(grain.x,0.);
        angle=grain.z;
        float visibility=lightAt(position);
        toLight=mat3(viewMatrix)*sun;
        glint=pow(.5+.5*cos(angle),14.)*(1.-.86*clump);
        // A short exposure catches slivers in flight. Project each
        // velocity into the eye plane so they follow the ballistic arc.
        vec3 speed=mat3(modelViewMatrix)*motion;
        vec2 axis=speed.xy+mv.xy*speed.z/max(.1,-mv.z);
        float stretch=min(1.,length(axis)*.103)*(1.-.88*clump);
        streak=vec3(normalize(axis+vec2(.0001,0.)),1.+stretch);
        gl_PointSize=clamp((px+glint*visibility*1.6)*streak.z,1.,9.+7.*clump);
      }`,
    fragmentShader:`
      varying float opacity,glint,clump,angle;
      varying vec3 streak,toLight,beam,fill;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        // Round the clumps in eye space. Their lit side follows the sun,
        // independently of the direction of their motion streak.
        vec3 n=vec3(p.x,-p.y,sqrt(max(0.,1.-dot(p,p))));
        float cosine=dot(n,toLight);
        p=vec2(dot(p,vec2(streak.x,-streak.y)),streak.z*dot(p,streak.yx));
        float radius=dot(p,p);
        if(clump>.5){
          float s=sin(angle),c=cos(angle);
          vec2 q=mat2(c,s,-s,c)*p;
          radius+=.42*q.x*q.x+.15*sin(q.y*8.)+.16*cos(q.x*13.+q.y*5.);
        }
        float a=1.-smoothstep(.15+.40*clump,1.,radius);
        float lit=mix(.76,.19+.92*max(0.,cosine),clump);
        float back=max(0.,-toLight.z)*(.39-.26*clump*n.z);
        vec3 snow=fill*(1.04+.27*n.y)+beam*(lit+back+1.31*glint);
        gl_FragColor=vec4(snow,opacity*a);
        #include <colorspace_fragment>
      }`
  });
  const points=new T.Points(geo,material);
  points.onBeforeRender=renderer=>{material.uniforms.height.value=renderer.domElement.height;};
  points.frustumCulled=points.visible=false;
  points.renderOrder=3;
  scene.add(points);
  const pool=Array.from({length:count},()=>({age:1}));
  let next=0,traffic=0;
  function emit(run,w,impact,other=false){
    const index=other?local+traffic++%(count-local):next++%local;
    const p=pool[index];
    const power=impact||w.force;
    const side=(!impact&&w.side)||((index&1)?-1:1);
    const offset=side*((run.board?.09:.17)+Math.random()*.06);
    const back=Math.random()<(impact?.5:w.cloud*.3)?-.38-Math.random()*.23:Math.random()*.72;
    p.x=w.x+offset*w.v-back*w.u;
    p.z=w.z+offset*w.u+back*w.v;
    p.y=w.y+(p.x-w.x)*w.dx+(p.z-w.z)*w.dz;
    const out=side*(.5+Math.random()*(.87+power*6.3));
    const forward=run.speed*(.32+Math.random()*.47);
    p.vx=w.v*out+w.fx*forward;
    p.vz=w.u*out+w.fz*forward;
    p.slope=w.dx*p.vx+w.dz*p.vz;
    p.vy=(.34+Math.random()*.66)*(.65+power*4.23);
    p.rise=.055;
    p.size=.0045+.023*Math.random()**3;
    // The lightest dry crystals lose momentum to the air and drift
    // with the billows while larger fragments settle ballistically.
    p.fine=run.powder&&w.cloud>.22&&p.size<.0055;
    p.wind=w.dx*windX+w.dz*windZ;
    // Larger fragments of packed snow tumble in a short arc under the
    // fine crystals. Encode the two profiles in one point batch.
    const crumb=!w.calm&&!run.powder&&Math.random()<(impact?.3:.10*w.tail);
    if(crumb)p.size=.0232+.011*Math.random();
    if(w.cloud>.22&&p.size>.023||crumb){
      p.size=-(.025+4.4*(p.size-.023));
      p.vy*=.48;
      p.vx*=.68;p.vz*=.68;p.slope*=.68;
    }
    p.age=0;
  }
  function advance(dt,clear){
    const drag=Math.exp(-1.9*dt),fine=Math.exp(-4.2*dt);
    let active=0;
    for(const p of pool){
      if(clear)p.age=1;
      const life=p.fine?.92:.57;
      if(p.age>life||p.rise<=0)continue;
      p.age+=dt;
      if(p.fine){
        p.vx=p.vx*fine+windX*(1-fine);
        p.vz=p.vz*fine+windZ*(1-fine);
        p.slope=p.slope*fine+p.wind*(1-fine);
        p.vy=p.vy*fine-.54*(1-fine);
      }else{
        p.vx*=drag;p.vz*=drag;p.slope*=drag;
        p.vy=p.vy*drag-9.81*dt;
      }
      p.x+=p.vx*dt;p.z+=p.vz*dt;
      p.y+=p.slope*dt;p.rise+=p.vy*dt;
      if(p.rise<=0)continue;
      flakes.setXYZ(active,p.x,p.y+p.rise,p.z);
      grains.setXYZ(active,p.size,Math.max(0,1-p.age/life),p.age*(p.size<0?15:39)+p.size*500);
      motion.setXYZ(active,p.vx,p.slope+p.vy,p.vz);
      active++;
    }
    points.visible=!!active;
    geo.setDrawRange(0,active);
    if(active)flakes.needsUpdate=grains.needsUpdate=motion.needsUpdate=true;
  }
  return {emit,advance};
}

export function snowSpray(scene,sun,evening,small,sunlit={value:1},wear,reduced=false){
  const focus=new T.Vector3();
  const lighting={sunlit,sun:{value:sun.clone().normalize()},scatter:{value:evening?.215:.25}};
  const mist=plumes(scene,lighting,small?132:320,wear,focus);
  const chips=crystals(scene,lighting,small?360:800);
  let puffs=0,sheets=0,flakes=0,airborne=0,crashed=false,time=0;
  const spray=(run,y,dt)=>{
    focus.set(run.x,y+(run.air||0)+.78,run.free?run.z:-run.s);
    const clear=run.rewinding||run.time<time;
    time=run.time;
    if(clear){
      airborne=puffs=sheets=flakes=0;
      crashed=run.crash>0;
    }else{
      const touchdown=run.air?0:run.powder?T.MathUtils.smoothstep(airborne,.07,.29):+(airborne>.16);
      airborne=run.air?airborne+dt:0;
      const impact=run.crash>0&&!crashed?1.26:touchdown*(.35+.83*(run.impact||0));
      crashed=run.crash>0;
      if(!run.ride&&!run.rail&&!run.air&&(impact||!crashed&&run.speed>2)){
        const w=wake(run,y),step=dt*(small?.62:1);
        // Reduced motion keeps to the light veil.
        if(reduced)w.tail=0;
        w.calm=reduced;
        flakes+=Math.min(1700,run.speed*(6+w.force*83))*step;
        const dust=Math.min(42,run.speed*(w.cloud*1.34+w.edge*.85+w.skid*1.02));
        const fan=!kit.ready||w.edge<.1&&w.cloud<.47?0:Math.min(35,10+(w.edge+w.cloud*.6)*run.speed*1.54);
        // Keep a thin, continuous veil on groomers. Divide the same snow
        // among more particles per metre to avoid separated bursts at speed.
        const spacing=run.powder?0:Math.min(55,run.speed*2.9);
        const thin=1-.6*w.tail;
        const dustRate=Math.max(dust,.73*spacing*thin),fanRate=Math.max(fan*thin,spacing*thin);
        puffs=dust?puffs+dustRate*step:0;
        sheets=fan?sheets+fanRate*step:0;
        for(;flakes>=1;flakes--)chips.emit(run,w,0);
        for(;puffs>=1;puffs--)mist.emit(run,w,false,0,Math.min(1,dust/dustRate));
        for(;sheets>=1;sheets--)mist.emit(run,w,true,0,Math.min(1,fan/fanRate));
        if(impact){
          const kick=impact*(.83+.47*w.cloud-.37*(run.snow?.firm||0));
          const plain=run.powder||reduced,burst=plain?1:small?1.5:2.6;
          for(let i=0;i<kick*13*burst;i++)mist.emit(run,w,kit.ready&&i%3===0,kick);
          for(let i=0;i<kick*115*(plain?1:1.7);i++)chips.emit(run,w,kick);
        }
      }
    }
    mist.advance(dt,clear);
    chips.advance(dt,clear);
  };
  // Emit on each new length of cut. Slower traffic leaves a fine veil
  // while a quick, loaded turn drives a sheet off the outside edge.
  spray.crossing=(rider,y)=>{
    const w=wake(rider,y);
    w.tail*=reduced?0:.55;w.calm=reduced;
    // Even on a flat base the tails shed a few crystals as speed builds.
    const wakeStrength=Math.max(w.force,.13*Math.min(1,rider.speed/11)*(1-rider.snow.firm));
    if(wakeStrength<.065)return;
    const fan=kit.ready&&w.edge>.21;
    mist.emit(rider,w,fan,0,Math.min(.83,wakeStrength*1.65),true);
    if(fan&&w.force>.42&&!small)mist.emit(rider,w,false,0,.68,true);
    for(let i=0;i<wakeStrength*(small?4:9);i++)chips.emit(rider,w,0,true);
  };
  return spray;
}
