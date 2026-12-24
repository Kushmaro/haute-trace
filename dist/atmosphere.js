import { MathUtils, Data3DTexture, RedFormat, LinearFilter, RepeatWrapping } from './vendor/three.module.js';
import { randomSeed } from './course.js';
import { grain } from './snow-conditions.js';

// Project the sun's ray up to the moving cloud base. The same field lights
// the sky, both terrain surveys, village facades and the rider's equipment.
const ceiling=5300, wind=12, scale=.00044,seed=11;
export function cloudShadow(x,y,z,elapsed,light){
  const reach=(ceiling-y)/light.y;
  const u=(x+light.x*reach-wind*elapsed)*scale+seed;
  const v=(z+light.z*reach-wind*.35*elapsed)*scale+seed;
  const density=grain(u,v)+.54*grain(1.7*u+1.6*v,1.7*v-1.6*u)+.28*grain(5.2*u+18,5.2*v+18);
  return .72*MathUtils.smoothstep(density,.045,.36);
}

export const cloudLayer=`
  uniform vec3 skySun;
  uniform float sundown;
  vec2 cloudUV(vec3 point,vec3 ray){
    vec2 sampleAt=point.xz+ray.xz*(${ceiling}.-point.y)/max(.022,ray.y);
    return (sampleAt-vec2(${wind}.,${wind*.35})*elapsed)*${scale}+${seed}.;
  }
  float vapour(vec2 p){return texture2D(grain,p/256.).r-.5;}
  float cloudField(vec2 p){
    return vapour(p)+.54*vapour(mat2(1.7,-1.6,1.6,1.7)*p)+.28*vapour(5.2*p+18.);
  }
  float cloudShadow(vec3 point){
    return .72*smoothstep(.045,.36,cloudField(cloudUV(point,skySun)));
  }
`;

// Periodic cellular noise, one value per voxel. Reuse the CPU volume across
// resorts and give each renderer a texture with its own lifetime.
const width=64;
let voxels;
function billows(){
  const rng=randomSeed(319),sites=new Float32Array(8*8*8*3);
  for(let i=0;i<sites.length;i++)sites[i]=.11+.78*rng();
  const data=new Uint8Array(width**3).fill(255);
  // Splat each site's distance only over the sphere it can influence.
  for(let i=0;i<sites.length/3;i++){
    const x=(i%8+sites[3*i])*8,y=((i>>3)%8+sites[3*i+1])*8,z=((i>>6)+sites[3*i+2])*8;
    for(let k=Math.floor(z)-8;k<=z+8;k++)for(let j=Math.floor(y)-8;j<=y+8;j++){
      const d=(j-y)**2+(k-z)**2;
      if(d>=64)continue;
      const offset=((k&63)*64+(j&63))*64;
      for(let u=Math.floor(x)-8;u<=x+8;u++){
        const index=offset+(u&63);
        data[index]=Math.min(data[index],4*(d+(u-x)**2));
      }
    }
  }
  for(let i=0;i<data.length;i++)data[i]=255-16*Math.sqrt(data[i]);
  return data;
}

export function cloudVolume(){
  const volume=new Data3DTexture(voxels??=billows(),width,width,width);
  volume.format=RedFormat;
  volume.minFilter=volume.magFilter=LinearFilter;
  volume.wrapS=volume.wrapT=volume.wrapR=RepeatWrapping;
  volume.needsUpdate=true;
  return volume;
}

export const cloudBank=`
  uniform highp sampler3D cloudCells;
  uniform int samples;
  float lobe(vec3 q){
    return texture(cloudCells,q).r-.47;
  }
  // Integrate a broken layer above the same 5300 m plane that casts shade
  // onto the snow. Sample along the sun to light protruding tops and edges.
  vec4 cumulus(vec3 ray,vec2 origin,float forward){
    float h=max(.065,ray.y);
    vec3 travel=ray*(.205/h);
    vec3 shade=mix(vec3(.185,.29,.45),vec3(.21,.105,.214),sundown);
    vec3 sun=mix(vec3(1.,.96,.89),vec3(1.,.42,.155),sundown);
    vec3 color=vec3(0.);
    float transmitted=1.;
    // At a shallow angle adjacent samples span hundreds of metres. Fade
    // unresolved octaves, then stagger the ray positions within each slice.
    float reach=h*float(samples);
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float phase=.5+(jitter-.5)*(.29-.18*smoothstep(.72,3.8,reach));
    float close=smoothstep(.40,1.48,reach);
    float detail=smoothstep(1.26,3.72,reach);
    travel.xz*=.30+.7*close;
    float fringe=vapour(origin*9.+elapsed*.012);
    float curl=(vapour(origin*29.+fringe)+.52*vapour(origin*73.+fringe))*smoothstep(.085,.29,h);
    for(int i=0;i<14;i++){
      if(i>=samples||transmitted<.018)break;
      float t=(float(i)+phase)/float(samples);
      vec3 p=vec3(origin.x,0.,origin.y)+travel*(t-.18);
      vec3 q=p*vec3(.39,.91,.39);
      float billow=lobe(q)+(.16+.35*close)*lobe(2.46*q+1.7)+.35*detail*lobe(6.71*q+.27);
      float weather=cloudField(p.xz)+.119*fringe+.084*curl;
      float profile=.117+.51*t*t+.14*exp(-15.*t);
      float density=smoothstep(-.092,.27,weather+.34*billow-profile);
      if(density<.001)continue;
      float sunDepth=cloudField(p.xz+skySun.xz*.113)+.32*lobe(q+skySun*vec3(.045,.1,.045))-profile-.11*t;
      float light=exp(-7.3*max(0.,sunDepth));
      float dim=1.-exp(-density*2.7/reach);
      // Dense cores occlude the blue sky. Sparse, backlit ice crystals
      // on the windward rim scatter an additional narrow forward lobe.
      float silver=forward*forward*forward*(1.-density);
      vec3 scatter=shade*(.34+.87*t-.10*density)
        +sun*light*(.44+1.12*t+.58*forward+1.42*silver);
      color+=transmitted*dim*scatter;
      transmitted*=1.-dim;
    }
    return vec4(color,transmitted);
  }
`;

// Aerosol density falls exponentially with altitude. Integrate over the
// sightline instead of tinting a whole mountain with the colour at its foot.
export const mountainAir=`
  vec3 airLight(vec3 radiance,vec3 point,vec3 haze,float density){
    vec3 ray=point-cameraPosition;
    float range=max(.01,length(ray));
    if(range<86.)return radiance;
    float forward=max(.0,dot(ray/range,skySun));
    float falloff=ray.y*.00087;
    float column=abs(falloff)<.002 ? 1.-.5*falloff : (1.-exp(-falloff))/falloff;
    float aerosol=exp((2200.-cameraPosition.y)*.00087)*column;
    float optical=density*(range-86.)*(.45+.39*aerosol);
    float low=1.-smoothstep(1630.,3000.,point.y);
    float sunward=pow(forward,7.);
    vec3 high=mix(vec3(.062,.226,.503),vec3(.111,.071,.202),sundown);
    vec3 air=mix(high,haze,.85*smoothstep(.35,2.24,optical));
    vec3 warm=mix(vec3(1.,.96,.89),vec3(1.,.42,.12),sundown);
    // Narrow forward scattering keeps the sun bright without washing out
    // several kilometres of shaded forest underneath it.
    float halo=.0032/(1.009-forward);
    air+=warm*(halo+.134*sunward)*smoothstep(800.,7800.,range);
    vec3 beta=mix(vec3(.77,.96,1.26),vec3(1.13,1.08,.98),sundown);
    vec3 transmittance=exp(-optical*beta);
    vec3 color=mix(air,radiance,transmittance);
    // Wind tears the upper edge of an inversion into bright drifting
    // filaments. Project onto its altitude so they pass in front of cliffs.
    if(low>0. && range>450.){
      float layer=mix(2030.,1860.,sundown);
      float t=clamp((cameraPosition.y-layer)/max(80.,-ray.y),.08,1.);
      vec2 at=(cameraPosition.xz+ray.xz*t-vec2(4.,1.4)*elapsed)*.00165;
      float cloud=vapour(at)+.48*vapour(2.84*at+31.)+.19*vapour(at*9.);
      float inside=1.-smoothstep(layer-290.,layer+175.,point.y-cloud*370.);
      float fog=inside*(.27+.63*smoothstep(-.17,.54,cloud))*smoothstep(450.,4300.,range);
      vec3 fogLight=mix(vec3(.48,.69,.93),vec3(.29,.25,.49),sundown);
      fogLight+=warm*sunward*(.11+.31*sundown);
      color=mix(color,fogLight,fog*(1.-smoothstep(1.1,2.5,optical)));
    }
    return color;
  }
`;

// Standard materials normally use a different fog equation. Apply this one
// in linear light so a tree and its hillside disappear at the same rate.
export function applyMountainAir(shader,noise){
  Object.assign(shader.uniforms,noise.userData.sky,{grain:{value:noise},elapsed:noise.userData.elapsed});
  shader.fragmentShader=`
    uniform sampler2D grain;
    uniform float elapsed;
    ${cloudLayer}
    ${mountainAir}
  `+shader.fragmentShader
    .replace('#include <opaque_fragment>',`
      #ifdef FOG_EXP2
        outgoingLight=airLight(outgoingLight,cameraPosition-vViewPosition*mat3(viewMatrix),fogColor,fogDensity);
      #endif
      #include <opaque_fragment>`)
    .replace('#include <fog_fragment>','');
}
