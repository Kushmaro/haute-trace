import { lightMap } from './relief-map.js';
import * as T from './vendor/three.module.js';
import { cloudLayer, mountainAir } from './atmosphere.js';

// A shared Copernicus GLO-30 grid centred at 6.91 E, 45.51 N. See ELEVATION.md.
const width=1025, lat=45.51, scale=111320, east=scale*Math.cos(lat*Math.PI/180);
export const join=8000;
let loading, heights, relief;
export const hasAlps=()=>!!heights;

export function loadAlps(){
  return loading??=Promise.all([fetch('./data/alps.bin'),lightMap('alps').catch(()=>null)]).then(async ([response,image])=>{
    if(!response.ok)throw Error(response.statusText);
    const grid=new Uint16Array(await response.arrayBuffer());
    if(grid.length!==width*width)throw Error('Incomplete elevation grid');
    heights=grid;
    relief=image;
  }).catch(error=>{
    console.warn('Distant elevations unavailable. Using the panorama.',error);
    loading=null;
  });
}

// Keep the small change in east-west scale between the two map projections.
function projection(id){
  const [lon,north]=id==='les-arcs'?[6.81,45.565]:[6.9,45.46];
  return new T.Vector3((lon-6.91)*east,(lat-north)*scale,east/(scale*Math.cos(north*Math.PI/180)));
}

// Continue the local survey beyond its edge. At the seam with the outer
// mesh, match the GPU's linear interpolation exactly. Never touch physics.
export function rangeGround(world){
  const ref=projection(world.id);
  return (x,z)=>{
    const u=512+(x*ref.z+ref.x)/100,v=512+(z+ref.y)/100;
    const i=Math.floor(u),j=Math.floor(v),k=i+width*j,a=u-i,b=v-j;
    const top=heights[k]*(1-a)+heights[k+1]*a;
    const bottom=heights[k+width]*(1-a)+heights[k+width+1]*a;
    return top*(1-b)+bottom*b;
  };
}

// Split each side in two so its bounding sphere misses the camera.
// Unseen slopes can then be culled. Collapse alternate vertices
// along the outside edge so the next, coarser ring shares the same line.
function strip(inner,outer,step,left,right){
  const w=right-left,h=outer-inner;
  const geo=new T.PlaneGeometry(w,h,w/step,h/step).rotateX(-Math.PI/2).translate((left+right)/2,0,(inner+outer)/2);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    if(z===outer)p.setX(i,Math.floor(x/(step*2))*step*2);
    if(x===outer)p.setZ(i,Math.floor(z/(step*2))*step*2);
  }
  geo.computeBoundingSphere();
  // Heights are fetched in the vertex shader.
  geo.boundingSphere.center.y=2500;
  geo.boundingSphere.radius=Math.hypot(geo.boundingSphere.radius,2500);
  return geo;
}

const elevation=`
  uniform sampler2D dem;
  uniform vec3 ref;
  vec2 offset(vec2 p){return p*vec2(ref.z,1.)+ref.xy;}
  // Store the two bytes of each elevation in RG. Interpolation commutes
  // with unpacking, so this also works without float texture filtering.
  float ground(vec2 p){
    vec2 uv=.5+offset(p)/102500.;
    return dot(texture2D(dem,uv).rg,vec2(255.,65280.));
  }
`;

// Trace a reflected view out of a window against the same elevations as
// the horizon. Only resolved panes need this, never the whole building.
export function glassView(shader,noise){
  const survey=noise.userData.range;
  if(!survey)return;
  Object.assign(shader.uniforms,survey);
  // Place the reflection after the shared cloud functions. Windows,
  // cabins and goggles see the same drifting cloud bank as the slope.
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',elevation+`
    #define REFLECT_RANGE
    uniform float whiteout;
    vec3 mountainReflection(vec3 point,vec3 ray,vec3 sun,float evening){
      vec3 horizon=mix(vec3(.58,.8,1.),vec3(1.,.43,.22),evening);
      vec3 blue=mix(vec3(.018,.19,.56),vec3(.113,.084,.31),evening);
      vec3 color=mix(blue,horizon,exp(-max(0.,ray.y)*6.));
      float cover=smoothstep(.03,.38,cloudField(cloudUV(point,ray)))*smoothstep(.02,.23,ray.y);
      color=mix(color,mix(vec3(.82,.89,.98),vec3(.86,.47,.36),evening),cover*.87);
      float crest=-1.;
      vec2 ridge=point.xz;
      for(float t=220.;t<14500.;t*=1.53){
        vec2 p=point.xz+ray.xz*t;
        float rise=(ground(p)-point.y)/t;
        if(rise>crest){crest=rise;ridge=p;}
      }
      vec2 stepSun=sun.xz*78.;
      float slope=(ground(ridge-stepSun)-ground(ridge+stepSun))/156.;
      vec3 shade=mix(vec3(.058,.096,.18),vec3(.06,.046,.138),evening);
      float beam=1.-cloudShadow(vec3(ridge.x,ground(ridge),ridge.y));
      vec3 snow=mix(shade,horizon,beam*smoothstep(-.17,.5,slope+sun.y*.43));
      color=mix(snow,color,smoothstep(crest-.012,crest+.012,ray.y));
      color=mix(color,shade*2.7,1.-smoothstep(-.27,-.04,ray.y));
      return mix(color,vec3(.38,.47,.62)+.19*ray.y,whiteout*.81);
    }
    #include <common>
  `);
}

const lighting=`
  uniform vec3 haze;
  uniform float density;
  #ifdef ALPENGLOW
  uniform sampler2D crests;
  #endif
  float n(vec2 p){return texture2D(grain,p/256.).r-.5;}
  vec3 distantLight(vec3 pos){
    vec2 p=pos.xz;
    vec3 sun=skySun;
    float dusk=sundown;
    float edge=max(abs(offset(p).x),abs(offset(p).y));
    vec3 warm=mix(vec3(1.,.79,.53),vec3(1.,.48,.21),dusk);
    vec3 sky=mix(vec3(.215,.312,.51),vec3(.19,.24,.46),dusk);
    float beam=1.-cloudShadow(pos);
    // Wind-driven bands of snow and exposed, fractured rock bedding.
    vec2 fault=vec2(n(p*.0047),n(p*.0082+35.));
    float rib=n(p*.024+fault),fissure=n(p*.086+.62*rib);
    float strata=n(p*.013+.45*fault+pos.y*.003)+.58*rib+.26*fissure;
    vec2 d=vec2(65.,0.);
    vec2 slope=vec2(ground(p-d.xy)-ground(p+d.xy),ground(p-d.yx)-ground(p+d.yx));
    vec3 normal=normalize(vec3(slope.x,130.,slope.y));
    float rock=smoothstep(.075,.25,1.-normal.y+.145*strata+.18*rib+.102*fissure);
    // Deep couloirs have a lit and sheltered side, even in the smoother
    // 100 m survey. Keep their colour integrated with the near rocks.
    vec3 fold=vec3(rib+.64*fault.x,.6*strata,fissure+.52*fault.y);
    normal=normalize(normal+fold*(.17+.38*rock));
    float forest=1.-smoothstep(1530.,2230.,pos.y+220.*strata);
    vec3 base=mix(vec3(.79,.87,.96),vec3(.083,.103,.139),.95*rock);
    base=mix(base,vec3(.106,.145,.162),.83*forest);
    vec3 energy=vec3(0.);
    float detail=0.;
    #ifdef ALPENGLOW
      // Sky, daylight and evening irradiance reflected from each 32 m
      // patch of snow or stone. Break up the mask at fractured ridgelines.
      vec2 ridge=offset(p)+fault*27.+vec2(rib,fissure)*16.;
      vec3 field=texture2D(crests,.5+ridge/65536.).rgb;
      detail=1.-smoothstep(27800.,32100.,edge);
      float sunlit=mix(field.g,field.b,dusk);
      float textureLight=clamp(1.+.65*dot(fold,sun),.48,1.52);
      energy=sky*(.22+.78*field.r)+warm*mix(1.46,2.44,dusk)*sunlit*beam*textureLight;
      base=mix(base,sqrt(base*vec3(.78,.87,.96)),detail*(1.-field.r)*.6);
    #endif
    if(detail<1.){
      // Outside the detailed field or while using the survey on its own.
      float shadow=0.,h=ground(p);
      for(float t=290.;t<6200.;t*=2.6){
        float rise=ground(p+sun.xz*t)-h-sun.y*t;
        shadow=max(shadow,smoothstep(-42.,120.,rise));
      }
      float light=max(0.,dot(normal,sun))*(1.-shadow*.94)*beam;
      energy=mix(sky+warm*mix(1.48,2.32,dusk)*light,energy,detail);
    }
    vec3 color=base*energy*(1.+.38*strata);
    vec3 lit=airLight(color,pos,haze,density);
    return mix(lit,haze,smoothstep(46500.,51100.,edge));
  }
`;

// Terrain in world space gives real motion parallax through saddles, on
// lifts and when crossing from one valley to another. Geometry is static.
// Each time the map pages in 400 m tiles, advance all rings by the same
// whole number of samples so the peaks stay fixed in world coordinates.
export function addRange(world,scene,light,grain,phone){
  const dem=new T.DataTexture(new Uint8Array(heights.buffer),width,width,T.RGFormat);
  dem.minFilter=dem.magFilter=T.LinearFilter;
  dem.needsUpdate=true;
  const material=new T.ShaderMaterial({
    uniforms:{
      dem:{value:dem},grain:{value:grain},ref:{value:projection(world.id)},
      skySun:{value:light.clone().normalize()},sundown:{value:Number(!!world.forest)},elapsed:grain?.userData.elapsed,
      haze:{value:scene.fog.color},density:{value:scene.fog.density}
    },
    vertexShader:elevation+`
      varying vec3 pos;
      void main(){
        pos=(modelMatrix*vec4(position,1.)).xyz;
        pos.y=ground(pos.xz);
        // The Earth's curvature takes about 100 m off a 36 km sightline.
        vec2 delta=cameraPosition.xz-pos.xz;
        pos.y-=max(0.,dot(delta,delta)-1.4e8)/12742000.;
        gl_Position=projectionMatrix*(viewMatrix*vec4(pos,1.));
      }
    `,
    fragmentShader:elevation+`
      varying vec3 pos;
      uniform sampler2D grain;
      uniform float elapsed;
      ${cloudLayer}
      ${mountainAir}
      ${lighting}
      void main(){
        gl_FragColor=vec4(distantLight(pos),1.);
        #include <colorspace_fragment>
      }
    `
  });
  if(relief){
    const crests=new T.Texture(relief);
    crests.flipY=false;
    crests.needsUpdate=true;
    material.defines.ALPENGLOW=1;
    material.uniforms.crests={value:crests};
    material.addEventListener('dispose',()=>crests.dispose());
  }
  material.addEventListener('dispose',()=>dem.dispose());
  if(grain)grain.userData.range={dem:material.uniforms.dem,ref:material.uniforms.ref};
  const group=new T.Group();
  let inner=join,step=100;
  for(const outer of phone?[8800,16800,40000]:[12000,24000,48000]){
    const halves=[strip(inner,outer,step,-inner,0),strip(inner,outer,step,0,outer)];
    for(const geometry of halves)for(let i=0;i<4;i++){
      const mesh=new T.Mesh(geometry,material);
      mesh.rotation.y=i*Math.PI/2;
      group.add(mesh);
    }
    inner=outer;step*=2;
  }
  scene.add(group);
  return group;
}

// Crossfade to the same normals, cast shadows and aerial perspective as
// the outer rings while the local mesh blends into the Copernicus data.
export function matchRange(near,group){
  near.defines={...near.defines,...group.children[0].material.defines};
  const configure=near.onBeforeCompile;
  near.onBeforeCompile=shader=>{
    configure(shader);
    Object.assign(shader.uniforms,group.children[0].material.uniforms,{tileCentre:{value:group.position}});
    // Hardware interpolation of the RG channels can round differently
    // from JS. Read both copies of the shared edge with the same sampler.
    const shared=elevation+'uniform vec3 tileCentre;\n';
    shader.vertexShader=shared+shader.vertexShader.replace('#include <project_vertex>',`
      vec2 fromTile=abs(position.xz-tileCentre.xz);
      if(max(fromTile.x,fromTile.y)>=${join}.)transformed.y=ground(position.xz);
      #include <project_vertex>`);
    shader.fragmentShader=shader.fragmentShader
      .replace('void main() {',shared+lighting+'void main() {')
      .replace('#include <opaque_fragment>',`
        vec2 delta=abs(snowPos.xz-tileCentre.xz);
        float blend=smoothstep(${join-1100}.,${join}.,max(delta.x,delta.y));
        if(blend>0.)outgoingLight=mix(outgoingLight,distantLight(snowPos),blend);
        #include <opaque_fragment>`);
  };
  return near;
}

// Retain the IGN elevations inside the playable bounds. Fade to the outer
// survey over the last kilometre of the horizon strips, or sooner wherever
// the IGN grid runs out (in particular beyond the Pissaillas glacier).
export function survey(world){
  const outer=rangeGround(world);
  const local=(x,z)=>{
    const over=Math.max(-9000-x,x-world.east,Math.abs(z)-9000);
    if(over<=0)return world.ground(x,z);
    if(over>=180)return outer(x,z);
    return T.MathUtils.lerp(world.ground(x,z),outer(x,z),T.MathUtils.smoothstep(over,0,180));
  };
  return {...world,ground:local,stripHeight:(cx,cz)=>(x,z)=>{
    const d=Math.max(Math.abs(x-cx),Math.abs(z-cz));
    if(d<=join-1100)return local(x,z);
    return T.MathUtils.lerp(local(x,z),outer(x,z),T.MathUtils.smoothstep(d,join-1100,join));
  }};
}
