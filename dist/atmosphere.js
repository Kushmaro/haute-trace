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

// More aerosols below the inversion. Integrate along the line of sight,
// keeping sunlit peaks clearer than the low passes directly beneath them.
export const mountainAir=`
  vec3 airLight(vec3 radiance,vec3 point,vec3 haze,float density){
    vec3 ray=point-cameraPosition;
    float range=max(.01,length(ray));
    float low=1.-smoothstep(1480.,2730.,point.y+190.*vapour(point.xz*.0025));
    float fromValley=1.-smoothstep(1450.,2700.,cameraPosition.y);
    float forward=max(.0,dot(ray/range,skySun));
    float halo=.009/(1.025-forward);
    float path=range*(.62+.42*fromValley+.42*low);
    float scatter=1.-exp(-density*(path+.28*max(0.,path-10600.)));
    float mist=low*smoothstep(480.,4900.,range);
    vec3 blue=mix(vec3(.12,.29,.57),vec3(.115,.122,.275),sundown);
    vec3 air=mix(blue,haze,smoothstep(900.,24500.,range)*.88);
    vec3 bright=mix(vec3(.92,.93,.96),vec3(1.,.51,.23),sundown);
    air+=bright*(halo+.085*forward*forward);
    vec3 valley=mix(haze,bright,.22+.38*halo);
    return mix(mix(radiance,air,scatter),valley,mist*.33);
  }
`;
