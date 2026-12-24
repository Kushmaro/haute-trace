import * as T from './vendor/three.module.js';

// A shared Copernicus GLO-30 grid centred at 6.91 E, 45.51 N. See ELEVATION.md.
const width=1025, lat=45.51, scale=111320, east=scale*Math.cos(lat*Math.PI/180);
export const join=8000;
let loading, heights;
export const hasAlps=()=>!!heights;

export function loadAlps(){
  return loading??=fetch('./data/alps.bin').then(async response=>{
    if(!response.ok)throw Error(response.statusText);
    const grid=new Uint16Array(await response.arrayBuffer());
    if(grid.length!==width*width)throw Error('Incomplete elevation grid');
    heights=grid;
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

const lighting=`
  uniform vec3 sun,haze;
  uniform float dusk,density;
  float n(vec2 p){return texture2D(grain,p/256.).r-.5;}
  vec3 distantLight(vec3 pos){
    vec2 p=pos.xz;
    float range=length(pos-cameraPosition);
    vec2 d=vec2(65.,0.);
    float h=ground(p);
    vec2 slope=vec2(ground(p-d.xy)-ground(p+d.xy),ground(p-d.yx)-ground(p+d.yx));
    vec3 normal=normalize(vec3(slope.x,130.,slope.y));
    // Shadow across a cirque, including ridges beyond either local map.
    float shadow=0.;
    for(float t=290.;t<6200.;t*=2.6){
      float rise=ground(p+sun.xz*t)-h-sun.y*t;
      shadow=max(shadow,smoothstep(-42.,120.,rise));
    }
    // Wind-driven bands of snow and exposed, fractured rock bedding.
    vec2 fold=vec2(.73*p.x+.58*p.y,.18*p.x-.15*p.y-pos.y);
    float strata=n(fold*.022)+.58*n(fold*.09)+.26*n(fold*.26);
    // Broken ridge crests and deeply scored couloirs. Mix the
    // horizontal footprint with the outcrop to avoid vertical streaks.
    float rib=n(p*.024+strata);
    float fissure=n(p*.086+.62*rib);
    float rock=smoothstep(.065,.30,1.-normal.y+.18*strata+.23*rib+.14*fissure);
    normal=normalize(normal+vec3(rib,.6*strata,fissure)*(.14+.24*rock));
    float forest=1.-smoothstep(1530.,2230.,h+220.*strata);
    vec3 base=mix(vec3(.79,.87,.96),vec3(.115,.133,.16),.95*rock);
    base=mix(base,vec3(.106,.145,.162),.83*forest);
    vec3 warm=mix(vec3(1.,.79,.53),vec3(1.,.48,.21),dusk);
    float light=max(0.,dot(normal,sun))*(1.-shadow*.94);
    vec3 sky=mix(vec3(.25,.33,.51),vec3(.19,.24,.46),dusk);
    vec3 color=base*(sky+warm*mix(1.48,2.32,dusk)*light)*(1.+.38*strata);
    // A cool inversion below the summits, then a long, clear sightline.
    // Match the near-field haze at the join and thin it over the peaks.
    float valley=(1.-smoothstep(1650.,2700.,h+235.*n(p*.003)))*.23;
    float depth=min(range,7200.)+.18*max(0.,range-7200.);
    float mist=1.-exp(-density*density*depth*depth);
    float edge=max(abs(offset(p).x),abs(offset(p).y));
    mist=mix(mist,1.,smoothstep(46500.,51100.,edge));
    vec3 air=mix(haze,mix(vec3(.57,.74,.92),vec3(.86,.47,.44),dusk),smoothstep(8500.,38000.,range)*.58);
    return mix(color,air,mix(mist,1.,valley));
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
      sun:{value:light.clone().normalize()},haze:{value:scene.fog.color},
      dusk:{value:Number(!!world.forest)},density:{value:scene.fog.density}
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
      ${lighting}
      void main(){
        gl_FragColor=vec4(distantLight(pos),1.);
        #include <colorspace_fragment>
      }
    `
  });
  material.addEventListener('dispose',()=>dem.dispose());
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
      .replace('#include <premultiplied_alpha_fragment>',`
        vec2 delta=abs(snowPos.xz-tileCentre.xz);
        float blend=smoothstep(${join-1100}.,${join}.,max(delta.x,delta.y));
        if(blend>0.)gl_FragColor.rgb=mix(gl_FragColor.rgb,distantLight(snowPos),blend);
        #include <premultiplied_alpha_fragment>`);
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
