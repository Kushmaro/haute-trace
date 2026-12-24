import { glassView } from './horizon.js';
import { cloudLayer } from './atmosphere.js';
import { MathUtils } from './vendor/three.module.js';

// Loose snow catches along cuffs and binding straps. Impacts, air and
// fast open runs shake it off. Keep the amount on the pose for rewind.
export function snowPickup(run,dt){
  const coating=run.coating||0;
  if(run.rewinding||!dt)return coating;
  const snow=run.snow, loose=snow?.loose||0;
  const speed=Math.min(1,run.speed/12);
  const throwUp=.36+Math.min(1,Math.abs(run.edge||0)+2*Math.abs(run.slip||0));
  const pickup=run.ride||run.air||run.rail?0:
    speed*throwUp*(run.powder?.76:.018+.17*loose)+.5*loose*(run.landing||0);
  const shed=.034+.11*speed+(run.air?.46:0)+.76*(run.rebound||0);
  const rate=pickup+shed;
  return MathUtils.lerp(coating,pickup/rate,1-Math.exp(-dt*rate));
}

// Keep the procedural crust in the Blender mesh's rest coordinates, so
// the snow sticks to folds as knees bend. Never tint other riders' gear.
export function coatedMaterial(source,weather){
  const material=source.clone();
  material.userData={shared:true};
  material.customProgramCacheKey=()=>source.customProgramCacheKey()+
    (weather.noise?.userData.range?'-powder-glass':'-powder');
  material.onBeforeCompile=(shader,renderer)=>{
    source.onBeforeCompile(shader,renderer);
    if(weather.noise){
      Object.assign(shader.uniforms,weather.noise.userData.sky);
      glassView(shader,weather.noise);
    }
    shader.uniforms.coating=weather.coating;
    shader.uniforms.sunlit=weather.sunlit;
    shader.uniforms.snowField=weather.slope;
    shader.uniforms.grain={value:weather.noise};
    shader.uniforms.elapsed=weather.noise?.userData.elapsed;
    shader.vertexShader='varying vec4 cloth;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      cloth=vec4(position,normal.y);`);
    shader.fragmentShader=`
      // A cuff can span many screen pixels per shadow texel.
      // Interpolate the PCF footprint only on the wearer.
      #ifdef SHADOWMAP_TYPE_PCF
        #undef SHADOWMAP_TYPE_PCF
        #define SHADOWMAP_TYPE_PCF_SOFT
      #endif
      varying vec4 cloth;
      uniform float coating,sunlit,elapsed;
      uniform vec4 snowField;
      uniform sampler2D grain;
      ${cloudLayer}
    `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      vec2 thread=vec2(cloth.x+.51*cloth.z,cloth.y+.71*cloth.z-.23*cloth.x);
      float flake=texture2D(grain,thread*.47).r;
      float clump=texture2D(grain,thread*.103).r;
      float crust=texture2D(grain,thread*.036).r;
      float upward=smoothstep(-.08,.88,cloth.w);
      float gather=.29*flake+.43*clump+.28*crust+.16*upward;
      float hem=1.-smoothstep(.18,.73,cloth.y);
      // The board sheds loose powder from both tips. It builds up
      // against the binding cups, pants cuffs and upward-facing folds.
      float toe=(1.-smoothstep(.055,.15,cloth.y))*smoothstep(.36,.74,abs(cloth.z));
      float dust=smoothstep(.66,1.03,gather+coating*(.068+.295*hem-.17*toe))*
        smoothstep(.0,.58,coating)*(.21+.55*hem+.18*upward);
      dust*=smoothstep(-.64,-.10,cloth.w)*(1.-smoothstep(.83,1.34,cloth.y));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.64,.77,.94)*(.61+.45*flake),dust);
      roughnessFactor=mix(roughnessFactor,.88,dust);
    `).replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
      metalnessFactor*=1.-dust;`).replace('#include <opaque_fragment>',`
      // The mountain screens direct light, while the slope still fills in
      // the shadow side of the rider and the underside of the sleeves.
      vec3 upNormal=normal*mat3(viewMatrix);
      float fieldView=.5-.5*dot(upNormal,snowField.xyz);
      float slopeSun=sunlit*smoothstep(-.04,.63,dot(snowField.xyz,skySun));
      vec3 skyFill=mix(vec3(.26,.46,.82),vec3(.31,.30,.68),sundown);
      vec3 snowLight=mix(vec3(.86,.91,1.),vec3(1.,.58,.36),sundown);
      vec3 field=mix(skyFill,snowLight,slopeSun)*snowField.w;
      vec3 bounce=field*(.045+.25*fieldView);
      outgoingLight-=(reflectedLight.directDiffuse+reflectedLight.directSpecular)*(1.-sunlit);
      outgoingLight-=(reflectedLight.indirectDiffuse+reflectedLight.indirectSpecular)
        *(.36*(1.-snowField.w)+.16*fieldView*(1.-sunlit));
      outgoingLight+=bounce*(diffuseColor.rgb+.055);
      // The soft shell catches skylight along the ridges of the cloth.
      // Let the roughness atlas distinguish it from buckles and plastics.
      vec3 eyeRay=normalize(vViewPosition);
      float rim=pow(1.-clamp(dot(eyeRay,normal),0.,1.),3.);
      float fibre=smoothstep(.46,.72,roughnessFactor)*(1.-metalnessFactor)*(1.-dust);
      float upper=smoothstep(-.35,.86,upNormal.y);
      vec3 sky=mix(vec3(.26,.55,.92),vec3(.31,.36,.78),sundown);
      vec3 surround=mix(field,sky,upper);
      outgoingLight*=1.-fibre*(.10-.12*upper);
      outgoingLight+=rim*surround*(.029+fibre*.106)*(.54+.46*sunlit);
      #if NUM_DIR_LIGHTS > 0
        float glancing=pow(max(0.,dot(-eyeRay,directionalLights[0].direction)),2.);
        vec3 sunset=directionalLights[0].color*sunlit;
        float warmth=smoothstep(-.21,.36,dot(normal,directionalLights[0].direction));
        outgoingLight+=rim*sunset*glancing*(.022+.109*fibre)*warmth;
      #endif
      #ifdef REFLECT_RANGE
        // Mirror the same ridges as the chalet windows in the copper lens.
        if(roughnessFactor<.26 && metalnessFactor>.24){
          vec3 point=cameraPosition-vViewPosition*mat3(viewMatrix);
          vec3 reflected=reflect(-eyeRay,normal)*mat3(viewMatrix);
          vec3 slope=mountainReflection(point,reflected,skySun,sundown);
          outgoingLight+=slope*(.31+diffuseColor.rgb)*.64;
        }
      #endif
      #include <opaque_fragment>
      // Tag the wearer for speedPass. Fixed-point targets clamp to opaque.
      gl_FragColor.a=2.;`);
  };
  return material;
}
