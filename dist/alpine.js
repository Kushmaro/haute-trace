import * as T from './vendor/three.module.js';
import { randomSeed } from './course.js';
import { kit } from './kit.js';

// One tile of noise supplies snow crystals, broken rock and high clouds.
export function atmosphere(scene,light,evening){
  const random=randomSeed(42), bytes=new Uint8Array(256*256);
  for(let i=0;i<bytes.length;i++)bytes[i]=random()*256;
  const noise=new T.DataTexture(bytes,256,256,T.RedFormat);
  noise.magFilter=T.LinearFilter;
  noise.minFilter=T.LinearMipmapLinearFilter;
  noise.generateMipmaps=true;
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.needsUpdate=true;
  const sky=new T.Mesh(new T.SphereGeometry(10000,40,22),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{sun:{value:light.clone().normalize()},grain:{value:noise},
      dusk:{value:Number(!!evening)},haze:{value:scene.fog.color},
      peaks:{value:kit.maps.panorama||null},peaksAlpha:{value:kit.maps.panorama_alpha||null}},
    defines:kit.ready?{PEAKS:1}:{},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform vec3 sun, haze;
      uniform sampler2D grain;
      uniform float dusk;
      #ifdef PEAKS
      uniform sampler2D peaks, peaksAlpha;
      #endif
      float cloud(vec2 p){return texture2D(grain,p/256.).r;}
      void main(){
        vec3 n=normalize(ray);
        float h=max(.0,n.y);
        float glow=max(.0,dot(n,sun));
        vec3 high=mix(vec3(.004,.098,.332),vec3(.027,.071,.222),dusk);
        vec3 edge=mix(haze,vec3(1.,.51,.255),dusk*.74);
        vec3 sky=mix(edge,high,1.-exp(-h*6.8));
        vec2 p=vec2(n.x+.4*n.z,n.z*2.6)*2.8/(.095+h);
        p+=vec2(.5,1.3)*cloud(p*.57);
        float w=cloud(p)*.52+cloud(p*2.15)*.27+cloud(p*5.)*.13+cloud(p*12.)*.08;
        float mist=smoothstep(.48,.82,w)*smoothstep(.0,.18,h)*.58;
        sky=mix(sky,mix(vec3(1.),vec3(.96,.64,.59),dusk),mist);
        sky+=vec3(1.,.87,.67)*(pow(glow,12.)*.23+pow(glow,180.)*.54+smoothstep(.99979,.99990,glow));
        gl_FragColor=vec4(mix(haze,sky,smoothstep(-.05,.08,n.y)),1.);
        #ifdef PEAKS
        // Ranges beyond the mapped terrain: a strip from 12 degrees below to 16.125 above the horizon.
        float elevation=clamp(cameraPosition.y-2450.,-900.,950.)/17500.;
        float lift=(asin(clamp(n.y,-1.,1.))+elevation+.20944)/.490874;
        if(lift>0. && lift<1.){
          vec2 at=vec2(.5+atan(n.x,-n.z)*.1591549,1.-lift);
          vec3 range=texture2D(peaks,at).rgb*mix(vec3(1.),vec3(1.13,.83,.8),dusk);
          range=mix(haze,range,smoothstep(.09,.65,lift)*.73);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,range,texture2D(peaksAlpha,at).r*smoothstep(.0,.2,lift));
        }
        #endif
        #include <colorspace_fragment>
      }`
  }));
  sky.frustumCulled=false;
  sky.renderOrder=999;
  scene.add(sky);
  return noise;
}

// Sweep the height field along the sunlight vector once. Even a distant
// ridgeline outside the camera shadow map can put a valley in shade.
export function reliefShadows(world,light){
  const field=new Float32Array(901*901);
  const sx=Math.sign(light.x),sz=Math.sign(light.z);
  const rise=40*light.y/Math.abs(light.x);
  for(let i=0;i<=900;i++){
    const u=sx>0?900-i:i;
    for(let v=0;v<=900;v++){
      const k=u+901*v;
      const h=world.ground((u-450)*20,(v-450)*20);
      field[k]=i<2||v+sz<0||v+sz>900?h:Math.max(h,field[k+2*sx+901*sz]-rise);
    }
  }
  return (x,z,y)=>{
    const u=Math.max(0,Math.min(899.999,x/20+450)),v=Math.max(0,Math.min(899.999,z/20+450));
    const a=u%1,b=v%1,k=Math.floor(u)+901*Math.floor(v);
    const top=(field[k]*(1-a)+field[k+1]*a)*(1-b)+(field[k+901]*(1-a)+field[k+902]*a)*b;
    return T.MathUtils.smoothstep(top-y,0,18);
  };
}

export function alpineSnow(noise,shade){
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  const {snow_groomed_normal:groomed,snow_powder_normal:drifts,cliff_color:cliff,cliff_normal:cliffRelief}=kit.maps;
  if(kit.ready)mat.defines={SCULPTED:1};
  mat.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:noise};
    shader.uniforms.shelter={value:shade.map};
    shader.uniforms.shelterOrigin={value:shade.origin};
    if(kit.ready)Object.assign(shader.uniforms,{groomed:{value:groomed},drifts:{value:drifts},cliff:{value:cliff},cliffRelief:{value:cliffRelief}});
    shader.vertexShader='attribute vec4 piste; varying vec4 pisteInfo; varying vec3 snowPos;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n pisteInfo=piste; snowPos=position;');
    shader.fragmentShader=`
      uniform sampler2D grain;
      uniform sampler2D shelter;
      uniform vec2 shelterOrigin;
      varying vec4 pisteInfo;
      varying vec3 snowPos;
      float noiseAt(vec2 st){return texture2D(grain,st/256.).r-.5;}
      #ifdef SCULPTED
      uniform sampler2D groomed, drifts, cliff, cliffRelief;
      float cragAmount=0.;
      // Bend a normal by a texture laid out along uv, using screen derivatives.
      vec3 bend(vec3 n,vec3 q0,vec3 q1,vec2 uv,vec2 slope){
        vec2 a=dFdx(uv),b=dFdy(uv);
        vec3 u=cross(q1,n)*a.x+cross(n,q0)*b.x, v=cross(q1,n)*a.y+cross(n,q0)*b.y;
        float size=max(dot(u,u),dot(v,v));
        return size==0.?n:normalize(n+(u*slope.x+v*slope.y)*inversesqrt(size));
      }
      #endif
    `+shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      #ifdef SCULPTED
      {
        vec2 q=snowPos.xz;
        float dist=length(vViewPosition), fade=1.-smoothstep(30.,140.,dist);
        float combed=groom*(1.-cragAmount);
        vec2 comb=texture2D(groomed,pisteInfo.xy/3.).xy*2.-1.;
        vec2 wind=texture2D(drifts,q/6.).xy*2.-1.+(texture2D(drifts,q/47.).xy*2.-1.)*.56;
        vec3 base=normal, q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition);
        normal=bend(base,q0,q1,q,wind*vec2(1.,-1.)*(.45-.25*max(0.,pisteInfo.z))*(1.-cragAmount)*max(fade,.12));
        normal=bend(normal,q0,q1,pisteInfo.xy,comb*vec2(1.,-1.)*.20*combed*fade);
        vec3 facing=abs(base*mat3(viewMatrix));
        float turn=smoothstep(.4,.6,facing.x/(facing.x+facing.z+.0001));
        vec2 faceX=vec2(snowPos.z,snowPos.y), faceZ=vec2(snowPos.x,snowPos.y);
        vec2 rx=texture2D(cliffRelief,vec2(faceX.x,-faceX.y)/24.).xy*2.-1., rz=texture2D(cliffRelief,vec2(faceZ.x,-faceZ.y)/24.).xy*2.-1.;
        normal=bend(normal,q0,q1,faceX,rx*cragAmount*turn);
        normal=bend(normal,q0,q1,faceZ,rz*cragAmount*(1.-turn));
      }
      #endif`).replace('#include <map_fragment>',`
      vec2 p=snowPos.xz;
      float depth=length(vViewPosition);
      vec2 rockUV=vec2(p.x+p.y*.47,snowPos.y*1.9-p.y*.08);
      float drift=noiseAt(p*.073)*.12+noiseAt(p*.24)*.067+noiseAt(p*1.27)*.038;
      // Suppress stretched corduroy at piste crossings and the ends of runs.
      vec2 dx=dFdx(p),dy=dFdy(p), u=dFdx(pisteInfo.xy), v=dFdy(pisteInfo.xy);
      float stretch=abs(u.x*v.y-u.y*v.x)/max(.000001,abs(dx.x*dy.y-dx.y*dy.x));
      float stable=1.-smoothstep(.19,.62,abs(stretch-1.));
      float groom=max(0.,pisteInfo.z)*stable*(1.-smoothstep(.013,.052,fwidth(pisteInfo.x)));
      groom*=smoothstep(-.47,.07,noiseAt(p*.32)+.33*noiseAt(p*1.1));
      float rock=noiseAt(rockUV*.13)+.58*noiseAt(rockUV*.7)+.25*noiseAt(rockUV*2.2);
      float crag=smoothstep(.14,.41,pisteInfo.w+rock*.26);
      float powder=1.-max(0.,pisteInfo.z);
      diffuseColor.rgb*=1.+powder*drift;
      #ifdef SCULPTED
      // Fractured strata seen from the side the face looks towards. A second,
      // larger copy hides the repeat across a whole mountainside.
      vec3 side=abs(normalize(vNormal)*mat3(viewMatrix));
      float turnX=smoothstep(.4,.6,side.x/(side.x+side.z+.0001));
      vec3 stone=mix(texture2D(cliff,vec2(p.x,-snowPos.y)/24.).rgb,texture2D(cliff,vec2(p.y,-snowPos.y)/24.).rgb,turnX);
      vec2 folds=vec2(p.x*.75+p.y*.55,-snowPos.y+.18*p.x-.15*p.y);
      vec3 broad=texture2D(cliff,folds/203.).rgb;
      // Broken outcrops interrupt the snow on steep flanks. Erode the edges
      // along the same bedding as the rock, down to sub-grid scales.
      float bedding=texture2D(cliffRelief,folds/203.).g-.5;
      float ledge=pisteInfo.w+rock*.24+bedding*.52+.16*noiseAt(folds/31.);
      crag=smoothstep(.16,.36,ledge)*smoothstep(.0,.09,pisteInfo.w);
      stone=mix(stone,broad,.14+.66*smoothstep(50.,750.,depth))*(.78+rock*.67);
      cragAmount=crag;
      diffuseColor.rgb=mix(diffuseColor.rgb,stone,crag);
      #else
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.235,.31)*(.68+rock*.72),crag);
      #endif
      if(depth<100.){
        float x=pisteInfo.x, along=pisteInfo.y;
        float grainy=noiseAt(p*39.)*.19+noiseAt(p*10.4)*.09+noiseAt(p*4.)*.05;
        float nearSnow=1.-smoothstep(40.,100.,depth);
        // Long, fine groomer grooves, broken by the curved cuts of earlier turns.
        float ridges=cos(x*104.72)*.042*groom;
        float lines=sin(x*1.61+noiseAt(p*.61)*.12)*.014;
        float cut=abs(mod(x+3.1*sin(along*.139)+.72*sin(along*.224+x*.18),11.4)-5.7);
        float trench=abs(cut-.167);
        float rut=exp(-trench*20.)-.38*exp(-abs(trench-.11)*22.);
        #ifdef SCULPTED
        ridges*=.4;
        #endif
        float piste=(ridges+lines-.19*rut)*stable*max(0.,pisteInfo.z);
        if(pisteInfo.z<-.5){
          float moguls=sin(along*1.93+sin(x*1.62)*1.5)*cos(x*1.61+drift)*.23;
          piste=moguls*stable*(-pisteInfo.z);
        }
        // Crystals catch the sun at some angles only, so they twinkle as you move.
        float facet=noiseAt(p*53.+vViewPosition.xy*.35);
        float glint=smoothstep(.41,.475,facet)*(1.-smoothstep(6.,32.,depth))*1.3;
        diffuseColor.rgb*=1.+nearSnow*(grainy+piste+drift*.18+glint*.38);
      }
      vec2 local=(p-shelterOrigin)/512.;
      float shade=texture2D(shelter,local).r*(1.-smoothstep(.38,.48,length(local-.5)));
      diffuseColor.rgb*=1.-shade*vec3(.52,.42,.29);
      if(pisteInfo.w<0.){
        float water=smoothstep(.15,.83,-pisteInfo.w);
        vec3 ice=vec3(.59,.83,.94)+drift*.28;
        vec3 reservoir=vec3(.025,.19,.28)*(1.+drift);
        diffuseColor.rgb=mix(diffuseColor.rgb,snowPos.y<1900.?reservoir:ice,water);
      }
    `);
  };
  return mat;
}
