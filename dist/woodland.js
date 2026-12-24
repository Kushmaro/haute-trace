import * as T from './vendor/three.module.js';
import { randomSeed } from './course.js';
import { cloudLayer, mountainAir } from './atmosphere.js';
import { forecourt } from './landmarks.js';

// Between the nearby 3D trees and the distant forest floor, resolve a
// continuous canopy. Each stand uses one draw, with one quad per crown.
// The measured cover controls density, not the height of individual trees.
const span=600;

// Two crossing sets of winding, roughly 9 m gaps. Use mountain coordinates
// so the skier can follow the same opening through tile and LOD boundaries.
export function glade(x,z){
  const u=.91*x+.415*z,v=.91*z-.415*x;
  const a=u+9*Math.sin(v*.034)+8*Math.cos(u*.015-v*.012);
  const b=v+8*Math.sin(u*.039)+11*Math.cos(v*.016+u*.013);
  return Math.abs(a-63*Math.round(a/63))<4.8 || Math.abs(b-79*Math.round(b/79))<4.6;
}

export function protectedSnow(world,x,z){
  return world.cleared(x,z)||forecourt(world,x,z);
}

export function treeStand(world,i,j,shadeAt,phone){
  const {pixels}=world.treeCover, stride=world.columns-1;
  const first=i*span/20+450,row=j*span/20+450;
  const random=randomSeed(Math.imul(i,83492791)^Math.imul(j,19349663)^5017);
  const points=[],sun=[];
  let low=Infinity,high=-Infinity;
  for(let z=0;z<span/20;z++)for(let x=0;x<span/20;x++){
    const cover=pixels[first+x+(row+z)*stride];
    if(!cover)continue;
    const count=Math.floor(cover*(phone?3.6:7.8)/255+random());
    for(let n=0;n<count;n++){
      const u=i*span+(x+random())*20,v=j*span+(z+random())*20;
      const y=world.ground(u,v);
      if(y>2410||glade(u,v)||protectedSnow(world,u,v))continue;
      const height=(9+random()*11)*(1-.43*T.MathUtils.smoothstep(y,1850,2360));
      points.push(u,y-1.6,v,random()<.63?height:-height);
      sun.push(Math.round(255*(1-shadeAt(u,v,y+.72*height))));
      low=Math.min(low,y-3);high=Math.max(high,y+height);
    }
  }
  if(!sun.length)return null;
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  geo.setAttribute('stem',new T.InstancedBufferAttribute(new Float32Array(points),4));
  geo.setAttribute('exposure',new T.InstancedBufferAttribute(new Uint8Array(sun),1,true));
  geo.instanceCount=sun.length;
  geo.boundingSphere=new T.Sphere(new T.Vector3((i+.5)*span,(low+high)*.5,(j+.5)*span),
    Math.hypot(span*.5+6,(high-low)*.5,span*.5+6));
  return geo;
}

export function woodland(world,scene,noise,shadeAt,maps,phone){
  if(!world.treeCover?.pixels||!maps.conifer_far)return;
  const end=phone?2250:3450;
  const material=new T.ShaderMaterial({
    uniforms:{...noise.userData.sky,elapsed:noise.userData.elapsed,grain:{value:noise},
      crowns:{value:maps.conifer_far},cutout:{value:maps.conifer_far_alpha},
      haze:{value:scene.fog.color},density:{value:scene.fog.density}},
    vertexShader:`
      attribute vec4 stem;
      attribute float exposure;
      varying vec2 tex;
      varying vec3 pos;
      varying float sun;
      void main(){
        vec2 delta=cameraPosition.xz-stem.xz;
        float range=length(delta);
        float fade=smoothstep(185.,535.,range)*(1.-smoothstep(${end-875}.,${end}.,range));
        if(fade<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
        float scale=abs(stem.w)*fade;
        vec2 right=vec2(delta.y,-delta.x)/range;
        pos=stem.xyz;
        pos.xz+=right*(position.x*.63*scale);
        pos.y+=(uv.y-.1)*scale*1.23;
        tex=vec2(.5*uv.x+(stem.w<0.?.5:0.),1.-uv.y);
        sun=exposure;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }
    `,
    fragmentShader:`
      varying vec2 tex;
      varying vec3 pos;
      varying float sun;
      uniform vec3 haze;
      uniform float density,elapsed;
      uniform sampler2D grain,crowns,cutout;
      ${cloudLayer}
      ${mountainAir}
      void main(){
        float coverage=texture2D(cutout,tex).r;
        if(coverage<.21)discard;
        vec3 base=texture2D(crowns,tex).rgb;
        float edge=fract(tex.x*2.)*2.-1.;
        vec3 right=vec3(viewMatrix[0].x,0.,viewMatrix[2].x);
        float lit=sun*(1.-cloudShadow(pos))*(.5+.55*edge*dot(skySun,right));
        vec3 warm=mix(vec3(1.,.83,.64),vec3(1.,.42,.16),sundown);
        vec3 light=vec3(.17,.28,.53)+warm*max(0.,lit)*1.48;
        vec3 color=base*light*(1.-.72*tex.y);
        gl_FragColor=vec4(airLight(color,pos,haze,density),1.);
        #include <colorspace_fragment>
      }
    `
  });
  const loaded=new Map();
  let lastX=Infinity,lastZ=Infinity,stands=0;
  return (x,z)=>{
    if((x-lastX)**2+(z-lastZ)**2<120**2)return;
    lastX=x;lastZ=z;
    const visible=new Set(),range=end+120+span*.71;
    for(let j=Math.max(-15,Math.floor((z-range)/span));j<Math.min(15,(z+range)/span);j++){
      for(let i=Math.max(-15,Math.floor((x-range)/span));i<Math.min(world.east/span,(x+range)/span);i++){
        if(((i+.5)*span-x)**2+((j+.5)*span-z)**2>range**2)continue;
        const key=i+128*j;
        visible.add(key);
        if(loaded.has(key))continue;
        const geo=treeStand(world,i,j,shadeAt,phone);
        const patch=geo&&new T.Mesh(geo,material);
        if(patch){scene.add(patch);stands++;}
        loaded.set(key,patch);
      }
    }
    for(const [key,patch] of loaded)if(!visible.has(key)){
      if(patch){
        patch.geometry.dispose();scene.remove(patch);
        if(!--stands)material.dispose();
      }
      loaded.delete(key);
    }
  };
}
