import * as T from './vendor/three.module.js';
import { randomSeed } from './course.js';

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
      dusk:{value:Number(!!evening)},haze:{value:scene.fog.color}},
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
      float cloud(vec2 p){return texture2D(grain,p/256.).r;}
      void main(){
        vec3 n=normalize(ray);
        float h=max(.0,n.y);
        float glow=max(.0,dot(n,sun));
        vec3 high=mix(vec3(.008,.139,.522),vec3(.045,.089,.29),dusk);
        vec3 edge=mix(haze,vec3(1.,.51,.255),dusk*.68);
        vec3 sky=mix(edge,high,1.-exp(-h*7.9));
        vec2 p=vec2(n.x,n.z*2.)*4./(.06+h);
        float w=cloud(p)*.52+cloud(p*2.15)*.27+cloud(p*5.)*.13+cloud(p*12.)*.08;
        float mist=smoothstep(.55,.79,w)*smoothstep(.0,.16,h)*.47;
        sky=mix(sky,mix(vec3(1.),vec3(.96,.64,.59),dusk),mist);
        sky+=vec3(1.,.87,.67)*(pow(glow,12.)*.23+pow(glow,180.)*.54+smoothstep(.99979,.99990,glow));
        gl_FragColor=vec4(mix(haze,sky,smoothstep(-.05,.08,n.y)),1.);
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

export function alpineSnow(noise){
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:noise};
    shader.vertexShader='attribute vec4 piste; varying vec4 pisteInfo; varying vec3 snowPos;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n pisteInfo=piste; snowPos=position;');
    shader.fragmentShader=`
      uniform sampler2D grain;
      varying vec4 pisteInfo;
      varying vec3 snowPos;
      float noiseAt(vec2 st){return texture2D(grain,st/256.).r-.5;}
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 p=snowPos.xz;
      float depth=length(vViewPosition);
      vec2 rockUV=vec2(p.x+p.y*.47,snowPos.y*1.9-p.y*.08);
      float drift=noiseAt(p*.073)*.30+noiseAt(p*.24)*.17+noiseAt(p*1.27)*.11;
      float rock=noiseAt(rockUV*.13)+.58*noiseAt(rockUV*.7)+.25*noiseAt(rockUV*2.2);
      float crag=smoothstep(.08,.51,pisteInfo.w+rock*.27);
      float powder=1.-max(0.,pisteInfo.z);
      diffuseColor.rgb*=1.+powder*drift;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.235,.31)*(.68+rock*.72),crag);
      if(depth<100.){
        float x=pisteInfo.x, along=pisteInfo.y;
        float grainy=noiseAt(p*39.)*.37+noiseAt(p*10.4)*.17+noiseAt(p*4.)*.1;
        float nearSnow=1.-smoothstep(40.,100.,depth);
        // Long, fine groomer grooves, broken by the curved cuts of earlier turns.
        float stable=1.-smoothstep(.25,1.3,fwidth(x));
        float ridges=cos(x*79.)*.072*(1.-smoothstep(.018,.079,fwidth(x)));
        float lines=sin(x*4.72+noiseAt(p*.61)*.12)*.029;
        float cut=abs(mod(x+2.2*sin(along*.139)+.65*sin(along*.224),7.4)-3.7);
        float trench=abs(cut-.167);
        float rut=exp(-trench*20.)-.38*exp(-abs(trench-.11)*22.);
        float piste=(ridges+lines-.23*rut)*stable*max(0.,pisteInfo.z);
        if(pisteInfo.z<-.5){
          float moguls=sin(along*1.93+sin(x*1.62)*1.5)*cos(x*1.61+drift)*.23;
          piste=moguls*stable*(-pisteInfo.z);
        }
        // Crystals catch the sun at some angles only, so they twinkle as you move.
        float facet=noiseAt(p*53.+vViewPosition.xy*.35);
        float glint=smoothstep(.366,.435,grainy)+smoothstep(.40,.46,facet)*(1.-smoothstep(6.,32.,depth))*1.3;
        diffuseColor.rgb*=1.+nearSnow*(grainy+piste+drift*.19+glint*.65);
      }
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
