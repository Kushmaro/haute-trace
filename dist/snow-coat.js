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

// A close cuff can span many screen pixels per shadow texel. Interpolate
// Three's PCF footprint only on the wearer, leaving the snow map alone.
export function smoothRiderShadows(shader){
  shader.fragmentShader=`
    #ifdef SHADOWMAP_TYPE_PCF
      #undef SHADOWMAP_TYPE_PCF
      #define SHADOWMAP_TYPE_PCF_SOFT
    #endif
  `+shader.fragmentShader;
}

// Keep the procedural crust in the Blender mesh's rest coordinates, so
// the snow sticks to folds as knees bend. Never tint other riders' gear.
export function coatedMaterial(source,weather){
  const material=source.clone();
  material.userData={shared:true};
  material.customProgramCacheKey=()=>source.customProgramCacheKey()+'-powder';
  material.onBeforeCompile=(shader,renderer)=>{
    source.onBeforeCompile(shader,renderer);
    smoothRiderShadows(shader);
    shader.uniforms.coating=weather.coating;
    shader.uniforms.sunlit=weather.sunlit;
    shader.uniforms.snowGrain={value:weather.noise};
    shader.vertexShader='varying vec4 cloth;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      cloth=vec4(position,normal.y);`);
    shader.fragmentShader=`
      varying vec4 cloth;
      uniform float coating,sunlit;
      uniform sampler2D snowGrain;
    `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      vec2 thread=vec2(cloth.x+.51*cloth.z,cloth.y+.71*cloth.z-.23*cloth.x);
      float flake=texture2D(snowGrain,thread*.47).r;
      float clump=texture2D(snowGrain,thread*.103).r;
      float crust=texture2D(snowGrain,thread*.036).r;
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
      vec3 bounce=vec3(.091,.134,.192)*(.55+.45*sunlit)*(1.-.7*upNormal.y);
      outgoingLight-=(reflectedLight.directDiffuse+reflectedLight.directSpecular)*(1.-sunlit);
      outgoingLight+=bounce*(diffuseColor.rgb+.055);
      #include <opaque_fragment>`);
  };
  return material;
}
