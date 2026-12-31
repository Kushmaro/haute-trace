// Loose clothing in the wind. Everything here follows from the current pose and
// the simulation clock, so a rewind plays the same flutter backwards.
import * as T from './vendor/three.module.js';

// The scarf tails: length in metres and segments, as in models/src/rider_wear.py.
export const tails={A:{length:.88,segments:8},B:{length:.66,segments:7}};
const top=1.3, knot=new T.Vector3(-.048,.522,.096);

const V=()=>new T.Vector3();
const smooth=T.MathUtils.smoothstep;
// How hard the air pulls: a breath at walking pace, all of it at racing speed.
export const windPace=speed=>smooth(speed||0,1.5,24);

// Which way the air and gravity pull, in the rider's own mirrored frame.
export function airflow(out,state,mirror=1){
  if(state.flow)out.flow.copy(state.flow);
  else out.flow.set(Math.sin(state.slip||0),0,Math.cos(state.slip||0));
  if(state.down)out.down.copy(state.down);
  else out.down.set(0,-1,0);
  out.flow.x*=mirror;out.down.x*=mirror;
  return out;
}

// --- Fabric: a vertex shader that fills the lee side, presses the windward side
// flat and runs ripples downwind. `drape` holds how loose the cloth is, how far it
// streams back, which part it is (1 lining, 2 hat, 3 scarf) and the joint that
// carries this rider's wind: direction and strength in its last column, time beside them.
// `puff` is the way it billows. On a scarf tail the second value is the distance down it.
const fabric=`
attribute vec4 drape;
attribute vec3 puff;
vec3 gust(vec3 p,vec3 out_,mat3 axes,inout vec3 n){
  mat4 air=getBoneMatrix(drape.w);
  vec3 wind=air[3].xyz;
  float pace=length(wind),t=air[0].w,loose=drape.x*pace;
  if(pace<.001||drape.x+drape.y<.002)return vec3(0.);
  if(drape.z>2.5&&drape.y>0.){
    // A tail bends as one sheet, so both faces move along its flat side.
    // Waves run down it and grow towards the free end, whose edges curl.
    float u=position.x/.05,s=1.3-position.y,free=pace*drape.y*(.3+.7*drape.y);
    float b1=16.*s-14.3*t+.9*u,b2=33.*s-25.1*t-1.5*u,cup=sin(5.*s-6.7*t);
    float h=free*(.024*sin(b1)+.010*sin(b2)+.013*(u*u-.4)*cup);
    float across=free*20.*(.0216*cos(b1)-.015*cos(b2)+.026*u*cup);
    float down=free*(.384*cos(b1)+.33*cos(b2)+.065*(u*u-.4)*cos(5.*s-6.7*t));
    n=normalize(n-dot(n,axes[2])*(axes[0]*across-axes[1]*down));
    return axes[2]*h;
  }
  vec3 to=wind/pace,side=normalize(cross(to,vec3(.13,1.,.07)));
  float face=drape.z>.5&&drape.z<1.5?-1.:1.;
  float lee=dot(out_,to);
  // Three ripples of different lengths, all travelling downwind.
  vec3 k1=to*15.+vec3(0.,9.,0.)+side*4.,k2=to*31.-vec3(0.,13.,0.)+side*9.,k3=to*52.+vec3(0.,21.,0.)-side*17.;
  float a1=dot(k1,p)-13.1*t,a2=dot(k2,p)-23.7*t,a3=dot(k3,p)-37.3*t;
  float sway=.5+.5*sin(5.3*t+3.*p.y)*sin(2.1*t+1.7);
  float flap=loose*(.55+.45*smoothstep(-.9,.3,lee))*(.6+.6*pace);
  float h=flap*(.0165*sin(a1)+.0085*sin(a2)+.0036*sin(a3));
  vec3 slope=flap*(.0165*cos(a1)*k1+.0085*cos(a2)*k2+.0036*cos(a3)*k3);
  n*=face;
  n=normalize(n-.85*(slope-n*dot(slope,n)))*face;
  float fill=smoothstep(-.15,.95,lee)*(.034+.020*sway)-.013*smoothstep(.1,.9,-lee);
  float stream=drape.y*pace*(.086+.030*sin(9.7*t-22.*p.y)+.014*sin(17.3*t+31.*p.x));
  vec3 lift=vec3(0.,1.,0.)*drape.y*pace*(.030+.020*sin(12.1*t+19.*p.x));
  // The skirt trails and lifts behind, but the legs hold the windward side.
  float trail=loose*smoothstep(-.55,.45,lee)*(.075+.050*sway);
  return out_*(h+loose*fill)+to*(stream+trail)+vec3(0.,.42*trail,0.)+side*drape.y*pace*.018*sin(14.*t+26.*p.y)+lift;
}`;
// Smooth the outward direction across seams, and between a shell and its lining,
// so that edges which touch stay together while they flap.
export function billow(geometry){
  const {position,normal,drape}=geometry.attributes, {array}=geometry.index, n=position.count;
  const ids=new Map(), id=new Uint32Array(n);
  for(let i=0;i<n;i++){
    const key=Math.round(position.getX(i)*2e4)+','+Math.round(position.getY(i)*2e4)+','+Math.round(position.getZ(i)*2e4);
    if(!ids.has(key))ids.set(key,ids.size);
    id[i]=ids.get(key);
  }
  let from=new Float32Array(ids.size*3);
  for(let i=0;i<n;i++){
    const face=drape.getZ(i)>.5&&drape.getZ(i)<1.5?-1:1;
    for(let k=0;k<3;k++)from[id[i]*3+k]+=face*normal.getComponent(i,k);
  }
  for(let pass=0;pass<4;pass++){
    const to=from.slice();
    for(let t=0;t<array.length;t+=3)for(let j=0;j<3;j++){
      const a=id[array[t+j]]*3, b=id[array[t+(j+1)%3]]*3, c=id[array[t+(j+2)%3]]*3;
      for(let k=0;k<3;k++)to[a+k]+=.5*(from[b+k]+from[c+k]);
    }
    for(let i=0;i<to.length;i+=3){
      const l=Math.hypot(to[i],to[i+1],to[i+2])||1;
      to[i]/=l;to[i+1]/=l;to[i+2]/=l;
    }
    from=to;
  }
  const puff=new Float32Array(n*3);
  for(let i=0;i<n;i++)puff.set(from.subarray(id[i]*3,id[i]*3+3),i*3);
  geometry.setAttribute('puff',new T.BufferAttribute(puff,3));
}
const skinned='boneMatX*skinWeight.x+boneMatY*skinWeight.y+boneMatZ*skinWeight.z+boneMatW*skinWeight.w';
function blow(shader){
  const lit=shader.vertexShader.includes('#include <skinnormal_vertex>')&&!shader.vertexShader.includes('vHighPrecisionZW');
  shader.vertexShader=shader.vertexShader.replace('#include <skinning_pars_vertex>',`#include <skinning_pars_vertex>
    #ifdef USE_SKINNING
    ${fabric}
    #endif`);
  // Shadow passes have no lit normal to bend, so they start from the bare one.
  const bend=n=>`
    #ifdef USE_SKINNING
      mat4 worn=${skinned};
      vec3 clothNormal=${n};
      vec3 blown=gust((worn*vec4(position,1.)).xyz,normalize(mat3(worn)*puff),mat3(worn),clothNormal);
    #endif`;
  shader.vertexShader=lit?
    shader.vertexShader.replace('#include <skinnormal_vertex>',`#include <skinnormal_vertex>${bend('normalize(objectNormal)')}
      #ifdef USE_SKINNING
        objectNormal=clothNormal;
      #endif`).replace('#include <skinning_vertex>',`#include <skinning_vertex>
      #ifdef USE_SKINNING
        transformed+=blown;
      #endif`):
    shader.vertexShader.replace('#include <skinning_vertex>',`#include <skinning_vertex>${bend('normalize(mat3(worn)*normal)')}
      #ifdef USE_SKINNING
        transformed+=blown;
      #endif`);
}
// Let the wind move a material. `change` can alter the shader further.
export function windy(material,name='',change){
  material.onBeforeCompile=shader=>{blow(shader);change?.(shader);};
  material.customProgramCacheKey=()=>'windy'+name;
  return material;
}
// Shadows have to flap with the cloth, or it would shade itself.
export const clothShadow=windy(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}),'-shadow');
clothShadow.userData.kit=true;

// The hat, hair and scarf share one pale texture and one draw.
const dyed=new Map();
export function wearMaterial(source,hat,scarf){
  const key=hat+':'+scarf;
  if(!dyed.has(key)){
    const colour=c=>({value:new T.Color(c>=0?c:0xffffff)});
    const material=windy(source.clone(),'-wear',shader=>{
      Object.assign(shader.uniforms,{hatColor:colour(hat),scarfColor:colour(scarf)});
      shader.vertexShader='uniform vec3 hatColor,scarfColor;varying vec3 dye;\n'+shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
        dye=vec3(1.);
        #ifdef USE_SKINNING
          dye=drape.z>2.5?scarfColor:drape.z>1.5?hatColor:dye;
        #endif`);
      shader.fragmentShader='varying vec3 dye;\n'+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb*=dye;');
    });
    material.userData.kit=true;
    dyed.set(key,material);
  }
  return dyed.get(key);
}

// --- Scarf tails: a chain of joints from the knot. Each link hangs along the
// balance of gravity and drag, waves in the wind and slides over the back.
const p=V(),dir=V(),last=V(),normal=V(),wide=V(),local=V(),flow=V(),pull=V(),turn=new T.Quaternion(),lay=new T.Matrix4(),back=new T.Matrix4();
const mix=T.MathUtils.lerp;
// Keep a joint outside the parka. Its waist is narrow and its hem flares.
function clearBack(point,torso,skirt){
  local.copy(point).applyMatrix4(back);
  const {x,y,z}=local;
  if(y>.60||y<-.34)return;
  const low=smooth(-y,-.05,.26), high=smooth(y,.40,.60);
  // The hood lies behind the neck.
  const hood=smooth(y,.26,.36)*(1-smooth(y,.50,.58));
  const a=.232+.062*low-.10*high, b=.205+(.075+skirt)*low+.065*hood-.05*high, cz=.008+.03*low;
  const e=Math.hypot(x/a,(z-cz)/b);
  if(e>=1)return;
  // Slide out backwards rather than sideways, so a tail never flips round an arm.
  const out=cz+b*Math.sqrt(Math.max(0,1-(x/a)**2));
  local.z=mix(out,z,smooth(e,.9,1)*smooth(-z,-.02,.1));
  point.copy(local).applyMatrix4(torso);
}
export function hangScarf(bones,torso,air,state){
  const {time=0,speed=0,turn:lean=0,reduced=false,air:height=0,touchdownAge:t,impact=0,pop=0}=state;
  const pace=windPace(speed), drag=(speed/6.2)**2+(reduced?0:.05), on=reduced?0:1;
  const hit=t>=0&&t<.62?impact*Math.sin(t*17)*Math.exp(-t*6):0;
  back.copy(torso).invert();
  flow.copy(air.flow);
  let index=0;
  for(const name in tails){
    const {length,segments}=tails[name], link=length/segments, off=index++*2.3, side=off?1:-1;
    p.copy(knot);p.x+=side*.012;p.applyMatrix4(torso);
    // Leave the knot over the rim of the hood, with the flat side against the jacket.
    last.set(side*.10,-.02,.9).transformDirection(torso);
    normal.set(.12*side,.9,.05).transformDirection(torso);
    normal.addScaledVector(last,-normal.dot(last)).normalize();
    for(let i=0;i<=segments;i++){
      const u=i/segments;
      // The balance of weight and drag. The free end is lighter than the knot carries.
      pull.copy(air.down).multiplyScalar(1-.35*u*pace).addScaledVector(flow,drag*(.75+.5*u));
      wide.crossVectors(last,normal);
      // Slow swings at any speed, quick snaps once it streams. Fixed rates keep
      // the waves smooth while the speed changes.
      const grow=on*(.16+.84*u), swing=.10+.12*pace;
      const wave=grow*(swing*Math.sin(3.1*time-1.1*i*.6+off)+pace*(.34*Math.sin(11.7*time-.95*i+off)+.17*Math.sin(19.3*time-1.7*i+2*off)));
      const sweep=grow*(.07*Math.sin(2.3*time-.5*i+off)+pace*.36*Math.sin(6.3*time-.75*i+1.4+off));
      dir.copy(pull).normalize();
      dir.addScaledVector(normal,wave).addScaledVector(wide,sweep+side*(.09+.14*pace)*u-.10*lean*u);
      dir.addScaledVector(air.down,-.5*hit*u-.35*pop*u);
      dir.normalize().lerp(last,i?.30:.62).normalize();
      // Carry the flat side along the bend and let the wind roll it.
      turn.setFromUnitVectors(last,dir);
      normal.applyQuaternion(turn);
      normal.applyAxisAngle(dir,side*pace*(.13+on*.10*Math.sin(5.1*time-.7*i+off)));
      normal.addScaledVector(dir,-normal.dot(dir)).normalize();
      wide.crossVectors(normal,dir);              // local +x, with -y along the tail and +z off the back
      lay.makeBasis(wide,last.copy(dir).negate(),normal);
      last.copy(dir);
      const bone=bones['tail'+name+i].copy(lay);
      local.set(0,-(top-i*link),0).applyMatrix4(lay);
      bone.setPosition(local.add(p));
      const from=wide.copy(p);
      p.addScaledVector(dir,link);
      clearBack(p,torso,.05*pace);
      if(!height&&p.y<.03)p.y=.03;
      // The strip cannot stretch.
      p.sub(from).setLength(link);
      last.copy(p).divideScalar(link);
      p.add(from);
    }
  }
}

// The pompom nods on its stalk.
const stalk=V().set(0,.150,.045), nod=new T.Euler();
export function nodPom(bone,head,headInverse,air,state){
  const {time=0,speed=0,reduced=false,touchdownAge:t,impact=0,turn=0}=state, pace=windPace(speed);
  back.copy(head).invert();
  flow.copy(air.flow).transformDirection(back);
  const hit=t>=0&&t<.62?impact*Math.sin(t*26)*Math.exp(-t*7):0, shake=reduced?0:pace;
  nod.set(flow.z*.34*pace+shake*(.10*Math.sin(16.3*time)+.06*Math.sin(27.1*time))-.5*hit,0,-flow.x*.34*pace-.12*turn+shake*.09*Math.sin(13.7*time+1));
  bone.makeRotationFromEuler(nod);
  local.copy(stalk).applyMatrix4(bone);
  bone.setPosition(stalk.x-local.x,stalk.y-local.y,stalk.z-local.z).premultiply(head).multiply(headInverse);
}
