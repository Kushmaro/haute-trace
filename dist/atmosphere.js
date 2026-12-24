import { MathUtils } from './vendor/three.module.js';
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
    float optical=density*(range-86.)*(.46+.47*aerosol);
    float low=1.-smoothstep(1630.,3000.,point.y);
    float sunward=pow(forward,7.);
    vec3 high=mix(vec3(.076,.27,.54),vec3(.138,.09,.248),sundown);
    vec3 air=mix(high,haze,.79*smoothstep(.22,2.38,optical));
    vec3 warm=mix(vec3(1.,.96,.89),vec3(1.,.42,.12),sundown);
    // Narrow forward scattering keeps the sun bright without washing out
    // several kilometres of shaded forest underneath it.
    float halo=.0038/(1.009-forward);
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
