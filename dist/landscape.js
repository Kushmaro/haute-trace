import * as T from './vendor/three.module.js';
import { landscapeModels, footprintGeometry } from './scenery.js';
import { randomSeed } from './course.js';
import { kit, model } from './kit.js';
import { facadeGeometry, facadeSite, villageMaterial } from './facade.js';
import { addLandmarks } from './landmarks.js';
import { glade, protectedSnow, woodland } from './woodland.js';
import { applyMountainAir } from './atmosphere.js';

// Phones and tablets keep the shorter view; desktops see about a third further.
export const phone=!!globalThis.matchMedia?.('(pointer:coarse)').matches;
const tile=144, horizon=phone?2200:3000, local=740;

function blockedEdge(test,x,z,angle,w,d){
  const u=Math.cos(angle),v=Math.sin(angle);
  return test(x+w*u,z-w*v)||test(x-w*u,z+w*v)||test(x+d*v,z+d*u)||test(x-d*v,z-d*u);
}

// A sparse set of tall trees, exposed ridges and villages remains visible in
// the valley. The denser understory is only generated close to the rider.
function populate(world,i,j,distant,sun) {
  const seed=Math.imul(i,73856093)^Math.imul(j,19349663);
  const random=randomSeed(seed+(distant?1757:0));
  const points=[];
  for(let row=0;row<12;row++) for(let col=0;col<12;col++) {
    const canopy=col%3===(seed>>>3)%3 && row%3===(seed>>>8)%3;
    if(canopy!==distant) continue;
    const x=i*tile+col*12+2+random()*8, z=j*tile+row*12+2+random()*8;
    const y=world.ground(x,z);
    const grove=.49+.29*Math.cos(x*.033+z*.019)+.26*Math.sin(z*.049-x*.015)
      +.15*Math.sin(x*.117+z*.081);
    const cover=world.treeCover?.(x,z);
    const below=y<(world.forest?2270:2170)+grove*114-random()*181 || cover>.08&&y<2410;
    // Let measured openings stay open. Only use the procedural tree line
    // by itself when the canopy survey didn't load.
    const density=cover==null?grove*(world.forest?1.12:.84):cover*(.84+.47*grove);
    const forest=below && random()<density;
    if(!forest && below && random()>.06) continue;
    const dx=world.ground(x+6,z)-world.ground(x-6,z);
    const dz=world.ground(x,z+6)-world.ground(x,z-6);
    const slope=Math.hypot(dx,dz)/12;
    if(slope<.01) continue;

    const angle=Math.atan2(-dx,-dz);
    const variation=random();
    const range=distant ? 1200+variation*(horizon-1200) : 248+variation**2*(local-248);
    function add(kind,x,y,z,scale,rotation,reach) {
      const point={kind,x,y,z,scale,look:null,angle:rotation,range:reach**2,
        close:(79+variation*39)**2, middle:(244+variation*121)**2};
      if(kind==='crag'||kind==='rock'){
        // Keep a small exposed lip. On steep cuts the stone must grow out
        // of the slope or its base hangs in mid-air above the lower face.
        point.angle=angle+(rotation-angle)*Math.max(.22,1-slope);
        point.tilt=Math.max(0,Math.atan(slope)-.30);
        // Embed the ribs in the cliff. Convert the desired depth
        // measured normal to the rock face to a vertical offset.
        const wall=T.MathUtils.smoothstep(slope,.46,1.7);
        point.y-=scale*stretch(point)*wall*(.45+.53*variation)*Math.sqrt(1+slope*slope);
        // A shelf on a steep face sheds much of its cap. Even the flat
        // tops of broken blocks receive little sun on a north-facing wall.
        const facing=(sun.y-(sun.x*dx+sun.z*dz)/12)/Math.sqrt(1+slope*slope);
        point.sun=.12+.88*T.MathUtils.smoothstep(facing,-.1,.29);
        point.bare=T.MathUtils.smoothstep(slope,.46,.91);
      }
      points.push(point);
    }
    if(forest && slope<1.04) {
      // Warp the centres of family groups across the slope. Keep their
      // radii small enough that neighbouring trunks can't coincide.
      const a=i*tile+col*12+6,b=j*tile+row*12+6;
      const cx=cover==null?x:a+5.5*Math.sin(b*.049)+.15*(x-a);
      const cz=cover==null?z:b+6.5*Math.cos(a*.037)+.15*(z-b);
      const scale=(distant?1.28:.88)+random()*.94+.31*(cover||0);
      function plant(u,v,size,reach){
        const kind=size<.8||random()<.48?'fir':'pine',rotation=random()*6.28;
        if(cover!=null&&(glade(u,v)||!world.treeCover(u,v))||protectedSnow(world,u,v))return;
        const height=world.ground(u,v);
        if(height<2410)add(kind,u,height,v,size,rotation,reach);
      }
      plant(cx,cz,scale,range);
      // In mapped woods, mix second-growth firs with the tall canopy.
      // Only the parent needs to survive to the longest draw distances.
      if(distant&&cover!=null)continue;
      const count=cover==null?(grove>.58?1:0):Math.floor(3+2*cover+random());
      const bearing=random()*6.28;
      for(let n=0;n<count;n++){
        const angle=bearing+(n+.24*random())*6.28/count,r=3.45+.8*random();
        const size=n%2?.43+.39*random():.85+.69*random();
        const reach=Math.min(range,137+100*size+random()*64);
        plant(cx+r*Math.cos(angle),cz+r*Math.sin(angle),size,reach);
      }
    } else {
      // Strata form long broken bands on steep faces and taper into scree.
      const seam=.34*Math.sin(.056*y+.035*x)+.22*Math.cos(.029*z-.023*x);
      const exposure=.7*Math.min(slope,1.08)+seam-(below?.43:0);
      if(exposure<.61 || protectedSnow(world,x,z) || cover>0&&glade(x,z)) continue;
      if(exposure>.75 && slope>.39) {
        const size=(distant?3.7:2)+3.6*(exposure-.75)+random()*1.9;
        if(!blockedEdge(world.cleared,x,z,angle,2.2*size,1.3*size))
          add('crag',x,y,z,size,angle+.6*(random()-.5),range);
      } else if(!distant) {
        add('rock',x,y,z,.53+random()*1.7,angle+random()-.5,Math.min(range,490));
      }
    }
  }
  return points;
}

// Footprints (in model units) and heights of what you can hit. Rocks and
// crags are domes: lower toward their edge, so a small hop clears a low one.
const tops={rock:1.2,crag:1.41,pine:7,fir:7};
const trunkRadius=.46,rockRadius=2.1;
export function obstacleTop(p,x,z) {
  const dx=(x-p.x)/p.scale, dz=(z-p.z)/p.scale;
  if(p.kind==='pine'||p.kind==='fir')
    return dx*dx+dz*dz<trunkRadius**2?p.y-.08+tops[p.kind]*p.scale:-Infinity;
  if(dx*dx+dz*dz>rockRadius**2)return -Infinity;
  // A tilted dome projects to an ellipse. Solve its upper surface at
  // (x,z) in the same cross-slope and fall-line axes the mesh uses.
  const crag=p.kind==='crag', xRadius=crag?2.1:1.04, zRadius=crag?.91:1.04;
  const h=tops[p.kind]*stretch(p);
  const c=Math.cos(p.angle||0),s=Math.sin(p.angle||0);
  const u=dx*c-dz*s,v=dx*s+dz*c;
  const up=Math.cos(p.tilt||0),out=Math.sin(p.tilt||0);
  const depth2=(zRadius*up)**2+(h*out)**2;
  const margin=1-(u/xRadius)**2-v*v/depth2;
  if(margin<=0)return -Infinity;
  const drop=v*(h*h-zRadius*zRadius)*up*out/depth2;
  return p.y-.08+p.scale*(h*zRadius*Math.sqrt(margin/depth2)+drop);
}
// Crags are drawn squashed or stretched; everything else at its model height.
const stretch=p=>p.kind==='crag'?.61+.23*Math.sin(p.x*3.71+p.z):1;

// The far rock GLBs are flat-shaded and have no UVs. Share a little of
// each ridge normal with adjacent faces, then project the same fractured
// schist as the terrain. Preserve the baked snow load on the upper ledges.
function rockFace(name,material){
  const geometry=kit.meshes[name+'_lod2'].geometry.clone();
  geometry.userData={};
  const {position,normal}=geometry.attributes, joined=new Map(), p=new T.Vector3(), n=new T.Vector3();
  const sums=[];
  for(let i=0;i<position.count;i++){
    const key=p.fromBufferAttribute(position,i).toArray().join(',');
    if(!joined.has(key))joined.set(key,new T.Vector3());
    sums.push(joined.get(key).add(n.fromBufferAttribute(normal,i)));
  }
  for(let i=0;i<position.count;i++){
    n.fromBufferAttribute(normal,i).lerp(sums[i].normalize(),.64).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  return {geometry,material};
}

// A branch can pass between the boom and rider at full speed. Dissolve
// just the foreground obstruction instead of snapping the camera forward.
// The shadow pass and the other side of the tree remain intact.
function clearSight(shader,noise){
  shader.uniforms.sight=noise.userData.sight;
  shader.fragmentShader='uniform vec4 sight;\n'+shader.fragmentShader
    .replace('#include <opaque_fragment>',`
      if(vViewPosition.z<sight.w+1.4 && sight.w>.01){
        vec3 axis=mat3(viewMatrix)*sight.xyz/sight.w;
        float along=-dot(vViewPosition,axis);
        float gap=sight.w-along;
        float offset=length(vViewPosition+axis*along);
        float radius=.61+.57*clamp(along/sight.w,0.,1.);
        float fade=(1.-smoothstep(radius,radius+.8,offset))*smoothstep(-1.,-.36,gap);
        float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(fade>dither)discard;
      }
      #include <opaque_fragment>`);
}

function rockMaterial(noise){
  const material=new T.MeshLambertMaterial({vertexColors:true});
  material.onBeforeCompile=shader=>{
    applyMountainAir(shader,noise);
    clearSight(shader,noise);
    shader.uniforms.cliff={value:kit.maps.cliff_color};
    shader.uniforms.relief={value:kit.maps.cliff_normal};
    const seam='varying vec3 ledge; varying float cover, sunlight;\n';
    shader.vertexShader=seam+shader.vertexShader.replace('#include <color_vertex>',`#include <color_vertex>
      ledge=(instanceMatrix*vec4(position,1.)).xyz;
      cover=color.r;
      sunlight=1.;
      #ifdef USE_INSTANCING_COLOR
        sunlight=instanceColor.r;
        cover*=1.-.43*instanceColor.g;
      #endif
      vColor.xyz=vec3(1.);`);
    shader.fragmentShader=seam+'uniform sampler2D cliff,relief;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec2 face=vec2(ledge.x*.76+ledge.z*.65,-ledge.y+.21*ledge.x-.14*ledge.z)/14.;
        vec3 stone=texture2D(cliff,face).rgb;
        vec2 split=texture2D(relief,face).xy-.5;
        float cap=smoothstep(.42,.75,cover+split.y*.64+.59*(stone.r-.12));
        cap*=smoothstep(.22,.77,(normal*mat3(viewMatrix)).y);
        diffuseColor.rgb*=mix(stone*vec3(.54,.62,.74),vec3(.7,.82,.96),cap);
        normal=normalize(normal+mat3(viewMatrix)*vec3(split.x*.76,split.y,split.x*.65)*(1.-.84*cap));
      `).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        reflectedLight.directDiffuse*=.84*sunlight*(1.-cloudShadow(ledge));
        reflectedLight.indirectDiffuse*=mix(vec3(.76,.89,1.13),vec3(1.),sunlight);
      `);
  };
  return material;
}

// Keep the atlas cutouts and normals from the Blender materials. Mountain
// shadow affects only sunlight. Snow around the base still bounces sky light
// back into the lower branches and under overhanging ledges.
function hillside(source,noise){
  const tree=source!==kit.materials.rocks;
  const needles=source===kit.materials.Needles||source===kit.materials.FarTree;
  const material=source.clone();
  material.userData={shared:true};
  material.customProgramCacheKey=()=>source.uuid+'-slope';
  material.onBeforeCompile=shader=>{
    source.onBeforeCompile(shader);
    applyMountainAir(shader,noise);
    clearSight(shader,noise);
    if(!tree&&!phone){
      shader.uniforms.cliff={value:kit.maps.cliff_color};
      shader.uniforms.relief={value:kit.maps.cliff_normal};
      shader.fragmentShader='uniform sampler2D cliff,relief;\n'+shader.fragmentShader;
    }
    shader.vertexShader='varying vec2 ridgeLight;\n'+shader.vertexShader
      .replace('#include <color_vertex>',`
        #include <color_vertex>
        ridgeLight=vec2(1.);
        #ifdef USE_INSTANCING_COLOR
          ridgeLight=instanceColor.rg;
          vColor.rgb/=max(instanceColor.rgb,vec3(.001));
        #endif`);
    shader.fragmentShader='varying vec2 ridgeLight;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 point=cameraPosition-vViewPosition*mat3(viewMatrix);
        vec3 upNormal=normal*mat3(viewMatrix);
        ${tree?'':`
          // A tilted snow cap sheds snow where its face becomes a wall.
          float wall=1.-ridgeLight.y;
          float bright=smoothstep(.22,.74,diffuseColor.b);
          float shed=(1.-smoothstep(.06+.62*wall,.68+.31*wall,upNormal.y))*bright;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.108,.122),shed*.97);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.23,.31,.44),wall);`}
        ${tree||phone?'':`
          // Run the terrain grain across exposed blocks at the same
          // scale in world space, blending two planes along the corners.
          vec2 a=vec2(point.x,-point.y+.18*point.z)/3.3;
          vec2 b=vec2(point.z,-point.y-.26*point.x)/3.3;
          float crossSlope=smoothstep(.19,.82,abs(upNormal.x));
          vec3 mineral=mix(texture2D(cliff,a).rgb,texture2D(cliff,b).rgb,crossSlope);
          vec2 ac=texture2D(relief,a).xy-.5;
          vec2 bc=texture2D(relief,b).xy-.5;
          vec3 split=mix(vec3(ac,0.),vec3(0.,bc.yx),crossSlope);
          float detail=1.-.94*(bright-shed);
          vec3 vein=vec3(.52)+min(mineral*2.7,vec3(1.38));
          diffuseColor.rgb*=mix(vec3(1.),vein,detail);
          normal=normalize(normal+mat3(viewMatrix)*split*(.13+.96*detail));`}
      `).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        float beam=ridgeLight.x*(1.-cloudShadow(point));
        ${needles?`
          #if NUM_DIR_LIGHTS > 0
            // Thin needles transmit a little sun through the crown. The
            // shadowed light already includes occlusion by nearer boughs.
            float back=smoothstep(-.15,.85,-dot(normal,directLight.direction));
            float through=max(0.,-dot(geometryViewDir,directLight.direction));
            float green=1.-smoothstep(.10,.43,diffuseColor.b);
            vec3 tint=mix(vec3(.029,.032,.039),diffuseColor.rgb*vec3(.69,1.,.48),green);
            reflectedLight.directDiffuse+=directLight.color*tint*back*(.086+.31*through*through);
          #endif`:''}
        reflectedLight.directDiffuse*=beam;
        reflectedLight.directSpecular*=beam;
        float underneath=.5-.5*upNormal.y;
        vec3 bounce=mix(vec3(.39,.60,.91),vec3(.6,.39,.45),sundown);
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*bounce*(.13+.16*beam)*underneath;
      `);
  };
  return material;
}

// Every kind has one or more looks, each with a near, middle and far model.
function makeLooks(models,material,rock) {
  const looks={};
  for(const [kind,levels] of Object.entries(landscapeModels(models)))
    looks[kind]=[levels.map(geometry=>({geometry,material}))];
  if(!kit.ready) return looks;
  const levels=(name,far)=>[model(name),model(name+'_lod1'),far||model(name+'_lod2')];
  const chalet=looks.chalet[0][2], block=looks.residence[0][2];
  return {
    pine:[levels('pine')], fir:[levels('fir'),levels('sapling',model('fir_lod2'))],
    rock:['rock_a','rock_b','rock_c'].map(n=>levels(n,rockFace(n,rock))),
    crag:['crag_a','crag_b'].map(n=>levels(n,rockFace(n,rock))),
    chalet:[levels('chalet',chalet)], residence:[levels('residence',block),levels('hotel',block)],
  };
}
// The same spot always shows the same look.
const vary=(x,z)=>Math.abs(Math.sin(x*12.9898+z*78.233)*43758.5453)%1;

// Soft shelter beneath rocks and trees, and diffuse shadows beyond the
// camera's sharp shadow map. Rasterize only when we repopulate the landscape.
// One texel per metre, snapped to the world so shadows stay put as we ski.
export function snowShade(light){
  const size=512, pixels=new Uint8Array(size*size), origin=new T.Vector2();
  const map=new T.DataTexture(pixels,size,size,T.RedFormat);
  map.magFilter=map.minFilter=T.LinearFilter;
  const length=Math.hypot(light.x,light.z), u=-light.x/length, v=-light.z/length;
  // Sweep each wall in the direction opposite the sun. Rasterizing
  // individual parallelograms retains inner courtyards and recessed wings.
  function project(h,sunlight){
    const reach=Math.min(65,h.height*length/light.y);
    const dx=u*reach,dz=v*reach;
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    for(const [x,z] of h.rings[0]){
      x0=Math.min(x0,x);x1=Math.max(x1,x);
      z0=Math.min(z0,z);z1=Math.max(z1,z);
    }
    x0=Math.floor(x0+Math.min(0,dx)-4);z0=Math.floor(z0+Math.min(0,dz)-4);
    const w=Math.ceil(x1+Math.max(0,dx)+4)-x0,d=Math.ceil(z1+Math.max(0,dz)+4)-z0;
    const mask=new Uint8Array(w*d);
    for(const ring of h.rings)for(let k=0;k<ring.length;k++){
      const [x,z]=ring[k],[a,b]=ring[(k+1)%ring.length];
      const ex=a-x,ez=b-z,len=Math.hypot(ex,ez);
      if(len<.1)continue;
      const nx=ex/len,nz=ez/len;
      const cx=x+.5*ex-x0-.5,cz=z+.5*ez-z0-.5;
      const left=Math.max(0,Math.floor(cx-Math.abs(ex)*.5+Math.min(0,dx)-4));
      const right=Math.min(w-1,cx+Math.abs(ex)*.5+Math.max(0,dx)+4);
      const top=Math.max(0,Math.floor(cz-Math.abs(ez)*.5+Math.min(0,dz)-4));
      const bottom=Math.min(d-1,cz+Math.abs(ez)*.5+Math.max(0,dz)+4);
      const across=Math.abs(nx*dz-nz*dx)*.5, width=Math.abs(u*ez-v*ex)*.5;
      for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
        const px=i-cx,pz=j-cz;
        const side=Math.abs(px*nz-pz*nx),end=Math.max(0,Math.abs(px*nx+pz*nz)-len*.5);
        const contact=Math.max(0,1-(side*side+end*end)/16);
        const edge=Math.max(Math.abs((px-dx*.5)*nz-(pz-dz*.5)*nx)-across,
          Math.abs(px*v-pz*u)-width);
        const cast=sunlight*Math.max(0,Math.min(1,.5-edge*.23))*.83;
        const p=i+w*j;
        mask[p]=Math.max(mask[p],255*Math.max(contact,cast));
      }
    }
    return {x0,z0,w,d,mask,sunlight};
  }
  function projectPoint(p){
    const tree=p.kind==='pine'||p.kind==='fir';
    const radius=p.scale*(tree?2.75:p.kind==='rock'?1.7:2.6);
    const height=p.scale*tops[p.kind]*stretch(p);
    // The landscape is refreshed in 24 m steps. Keep the shadow in
    // world space through those steps and soften it in the snow shader.
    const reach=Math.min(32,height*length/light.y);
    const x0=Math.floor(p.x-.5-radius+Math.min(0,reach*u));
    const z0=Math.floor(p.z-.5-radius+Math.min(0,reach*v));
    const w=Math.floor(p.x-.5+radius+Math.max(0,reach*u))-x0+1;
    const d=Math.floor(p.z-.5+radius+Math.max(0,reach*v))-z0+1;
    const ink=new Uint32Array(w*d),x=p.x-x0-.5,z=p.z-z0-.5;
    let count=0;
    for(let j=0;j<d;j++)for(let i=0;i<w;i++){
      const a=i-x,b=j-z, along=a*u+b*v, across=a*v-b*u;
      const t=Math.max(0,Math.min(along,reach));
      // Taper the outline of each crown towards its tip. Ground
      // contact stays dense even when the sun is behind the ridge.
      const s=t/(1+reach);
      const width=tree?radius*(1-.79*s*s):radius;
      const r2=((along-t)**2+across**2)/width**2;
      // Skip empty texels in the long diagonal cast of an evening sun.
      // Pack the 512-wide map offset above the 8-bit shadow intensity.
      if(r2<1)ink[count++]=((j*size+i)<<8)|((1-r2)*(1-.46*s)*255);
    }
    return {x0,z0,w,d,ink,count};
  }
  // Static sun, static scenery. Cache only the previous neighbourhood,
  // then copy the overlapping stamps as the 512 m map scrolls.
  let previous,current=new Map();
  return {
    map,origin,
    // Sample at texel centres like the terrain shader. The rider stays
    // well inside this map, which moves in 24 m steps around the board.
    shelter(x,z){
      const u=x-origin.x-.5,v=z-origin.y-.5;
      const i=Math.floor(u),j=Math.floor(v),t=u-i,q=v-j,k=i+j*size;
      return ((pixels[k]*(1-t)+pixels[k+1]*t)*(1-q)
        +(pixels[k+size]*(1-t)+pixels[k+size+1]*t)*q)/255;
    },
    clear(x,z){
      previous=current;current=new Map();
      pixels.fill(0);
      origin.set(Math.floor(x)-size/2,Math.floor(z)-size/2);
      map.needsUpdate=true;
    },
    building(h,sunlight){
      let cached=previous.get(h);
      if(!cached||cached.sunlight!==sunlight)cached=project(h,sunlight);
      current.set(h,cached);
      const {x0,z0,w,d,mask}=cached;
      const x=x0-origin.x,z=z0-origin.y;
      const start=Math.max(0,-x),end=Math.min(w,size-x),last=Math.min(d,size-z);
      for(let j=Math.max(0,-z);j<last;j++){
        const row=(j+z)*size+x,src=j*w;
        for(let i=start;i<end;i++)pixels[row+i]=Math.max(pixels[row+i],mask[src+i]);
      }
    },
    stamp(p){
      const cached=previous.get(p)||projectPoint(p);
      current.set(p,cached);
      const {x0,z0,w,d,ink,count}=cached;
      const x=x0-origin.x,z=z0-origin.y,start=x+z*size;
      const clip=x<0||x+w>size||z<0||z+d>size;
      for(let j=0;j<count;j++){
        const entry=ink[j],off=entry>>>8;
        if(clip){
          const col=x+(off%size),row=z+Math.floor(off/size);
          if(col<0||col>=size||row<0||row>=size)continue;
        }
        pixels[start+off]=Math.max(pixels[start+off],entry&255);
      }
    },
  };
}

// The resort stays cached after the player changes mountains. Keep the
// collision list independent of the scene and its terrain buffers.
function installObstacles(world){
  // The rider and passing skiers check contacts every physics step. Index
  // the full footprint so trunks at cell edges are hittable from either side.
  const cells=new Map(),cell=x=>Math.floor(x/16);
  // What you would hit at (x,z) flying at height y: its top and kind, or null.
  // What stops you at a point, if you are lower than its top. obstacle(x,z)
  // is the same test for anyone on the snow, whatever their height.
  world.obstacleAt=(x,z,y=-Infinity)=>{
    if(world.houseAt(x,z))return {top:Infinity,kind:'house'};
    const nearby=cells.get(cell(x)+2048*cell(z));
    if(nearby)for(const p of nearby){
      const top=obstacleTop(p,x,z);
      if(y<top)return {top,kind:p.kind};
    }
    return null;
  };
  world.obstacle=(x,z)=>world.obstacleAt(x,z);
  return {
    clear:()=>cells.clear(),
    add(p){
      const r=p.scale*(p.kind==='pine'||p.kind==='fir'?trunkRadius:rockRadius);
      for(let i=cell(p.x-r);i<=cell(p.x+r);i++)for(let j=cell(p.z-r);j<=cell(p.z+r);j++){
        const key=i+2048*j;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(p);
      }
    }
  };
}

export function createLandscape(world,scene,models,shade,shadeAt,noise,capture) {
  noise.userData.shelter=shade.shelter;
  const stands=woodland(world,scene,noise,shadeAt,kit.maps,phone);
  const sun=noise.userData.sky.skySun.value;
  const material=new T.MeshLambertMaterial({vertexColors:true});
  const rock=kit.ready?rockMaterial(noise):null;
  const lit=new Map();
  function slopeMaterial(source){
    if(!kit.ready||source===rock)return source;
    if(Array.isArray(source))return source.map(slopeMaterial);
    if(!lit.has(source))lit.set(source,hillside(source,noise));
    return lit.get(source);
  }
  const buildings=kit.ready?villageMaterial(kit.materials.Buildings,world.forest,noise):null;
  // The untextured silhouettes share the village lighting and instance data.
  const silhouettes=villageMaterial(material,world.forest,noise);
  const batches={}, matrix=new T.Matrix4();
  const budgets=phone?{pine:[140,860,3500],fir:[182,1120,4400],rock:[110,390,310],
    crag:[96,420,2100],chalet:[110,640,2400],residence:[60,420,1800]}:
    {pine:[140,860,6000],fir:[182,1120,7600],rock:[110,390,310],
    crag:[96,420,3400],chalet:[110,640,3400],residence:[60,420,2600]};
  // Sculpted trees switch to cards sooner, so the cards need room for more.
  if(kit.ready){budgets.pine[2]+=1700;budgets.fir[2]+=2000;}
  const shrink=kit.ready?{pine:.22,fir:.22}:{};
  for(const [kind,looks] of Object.entries(makeLooks(models,material,rock))) {
    const house=kind==='chalet'||kind==='residence';
    batches[kind]=looks.map(levels=>levels.map(({geometry,material},lod)=>{
      const surface=material===kit.materials.Buildings?buildings:house?silhouettes:slopeMaterial(material);
      const mesh=new T.InstancedMesh(geometry,surface,budgets[kind][lod]);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      // Compile the coloured instance variant even if this LOD starts empty.
      mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(3*mesh.count),3).setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled=false;
      mesh.castShadow=mesh.receiveShadow=lod===0;
      mesh.count=0;
      scene.add(mesh);
      return mesh;
    }));
  }
  const meshes=Object.values(batches).flat(2);
  const neighbourhoods=new Map(), simple=[];
  const custom=addLandmarks(world,scene,buildings,shadeAt);
  for(const house of world.houses){
    if(custom.has(house))continue;
    // Narrow annexes and long apartment blocks need their own bays. Keep
    // the surveyed outline instead of stretching a door across several rooms.
    if(!house.detailed){
      const {w,d,height}=house, block=w>11||d>9||height>12;
      const sx=w/(block?12:4.8),sy=height/(block?15:6.6),sz=d/(block?7:3.6);
      if(!kit.ready||height<22&&Math.max(sx,sy,sz)<=2.8*Math.min(sx,sy,sz)){
        simple.push({house,block,sx,sy,sz});
        continue;
      }
    }
    const block=kit.ready?200:400;
    const key=Math.floor(house.x/block)+512*Math.floor(house.z/block);
    if(!neighbourhoods.has(key))neighbourhoods.set(key,[]);
    neighbourhoods.get(key).push(house);
  }
  const villages=[];
  for(const houses of neighbourhoods.values()){
    if(kit.ready){
      const far=new T.Mesh(facadeGeometry(world,houses,true,shadeAt),buildings);
      scene.add(far);
      villages.push({houses,far,near:null});
      continue;
    }
    const mesh=new T.Mesh(footprintGeometry(world,houses),material);
    mesh.castShadow=mesh.receiveShadow=true;
    scene.add(mesh);
  }
  // Balconies, shutters and rounded snow only exist near the rider.
  function finish(v) {
    v.near=new T.Mesh(v.site.done(),buildings);
    v.site=null;
    v.near.castShadow=v.near.receiveShadow=true;
    scene.add(v.near);
    show(v);
  }
  function show(v) {
    const close=!!v.near && v.distance<480;
    if(v.near) v.near.visible=close;
    v.far.visible=!close;
  }
  function dress(x,z,jumped) {
    for(const v of villages) v.distance=Math.min(...v.houses.map(h=>Math.hypot(h.x-x,h.z-z)));
    villages.sort((a,b)=>a.distance-b.distance);
    for(const v of villages) {
      if(v.near && v.distance>900) {
        v.near.geometry.dispose();
        scene.remove(v.near);
        v.near=null;
      }
      // Arriving by map or lift: the closest buildings can't wait.
      if(jumped && !v.near && v.distance<150) while(!construct(v)){}
      show(v);
    }
  }
  function construct(v) {
    v.site ||= Object.assign(facadeSite(world,false,shadeAt),{next:0});
    v.site.walls ||= v.site.build(v.houses[v.site.next++]);
    if(!v.site.walls.next().done)return false;
    v.site.walls=null;
    if(v.site.next<v.houses.length) return false;
    finish(v);
    return true;
  }
  // Skiing towards a village: a few buildings per frame, nearest first.
  function keepBuilding() {
    const v=villages.find(v=>!v.near && v.distance<440);
    if(!v) return;
    const start=performance.now();
    while(!construct(v) && performance.now()-start<2){}
  }
  // Give distant foliage and outcrops the same cool ridge shadows as
  // the ground below. Treetops can extend past a shadow boundary.
  const tint=new T.Color();
  const nearby=installObstacles(world);
  // Query detailed snow only as the rider approaches. Doing this for the
  // distant canopy would generate several kilometres of jump tiles at boot.
  function settle(p){
    const {x,z,scale,angle,kind}=p,clear=world.powderClearance;
    if(clear?.(x,z))return false;
    if(clear&&(kind==='crag'||kind==='rock')){
      const w=kind==='crag'?2.2:1.04;
      if(blockedEdge(clear,x,z,angle,w*scale,1.3*scale))return false;
    }
    const rise=world.relief?.(x,z);
    if(rise){p.y+=rise;p.look=null;}
    return true;
  }
  // The chosen asset and mountain lighting are fixed for a point's lifetime.
  function appearance(p){
    // The small understory reaches the same pixel size sooner.
    const near=shrink[p.kind]?shrink[p.kind]*Math.min(1,p.scale*p.scale):1;
    const looks=batches[p.kind], u=vary(p.x,p.z);
    const variant=p.kind==='fir'?(p.scale<.8||u<.1?1:0):Math.floor(u*looks.length);
    const c=p.scale*Math.cos(p.angle), s=p.scale*Math.sin(p.angle);
    const height=stretch(p), up=Math.cos(p.tilt||0), out=Math.sin(p.tilt||0);
    const dim=shadeAt(p.x,p.z,p.y+.6*tops[p.kind]*p.scale*height);
    return {near,variant:variant%looks.length,c,s,height,up,out,dim};
  }
  let lastX=Infinity,lastZ=Infinity,patches=new Map();
  return ({x,z})=>{
    keepBuilding();
    stands?.(x,z);
    if((lastX-x)**2+(lastZ-z)**2<24**2) return;
    const jumped=(lastX-x)**2+(lastZ-z)**2>60**2;
    lastX=x;
    lastZ=z;
    nearby.clear();
    shade.clear(x,z);
    for(const mesh of meshes) mesh.count=0;
    dress(x,z,jumped);
    for(const h of world.houses){
      if(Math.abs(x-h.x)>315+h.radius||Math.abs(z-h.z)>315+h.radius)continue;
      shade.building(h,1-shadeAt(h.x,h.z,world.ground(h.x,h.z)+h.height));
    }

    for(const {house,block,sx,sy,sz} of simple){
      const {x:a,z:b,c,s,height}=house;
      const distance=(x-a)**2+(z-b)**2;
      if(distance>(phone?3600:5200)**2)continue;
      const looks=block?batches.residence:batches.chalet;
      const levels=looks[Math.floor(vary(a,b)*looks.length)];
      let lod=distance<120**2?0:distance<(phone?550:650)**2?1:2;
      while(lod<3 && levels[lod].count===levels[lod].instanceMatrix.count)lod++;
      if(lod===3)continue;
      const mesh=levels[lod];
      const y=world.ground(a,b);
      const bottom=shadeAt(a,b,y),top=shadeAt(a,b,y+height);
      mesh.setColorAt(mesh.count,tint.setRGB(bottom,top,vary(b,a)));
      matrix.set(c*sx,0,s*sz,a, 0,sy,0,y, -s*sx,0,c*sz,b, 0,0,0,1);
      mesh.setMatrixAt(mesh.count++,matrix);
    }

    // Drop patches beyond the horizon and spend the instance budget nearest first.
    const visible=new Map(), order=[];
    for(let j=Math.floor((z-horizon)/tile);j<=Math.floor((z+horizon)/tile);j++)
      for(let i=Math.floor((x-horizon)/tile);i<=Math.floor((x+horizon)/tile);i++) {
        const distance=(x-(i+.5)*tile)**2+(z-(j+.5)*tile)**2;
        if(distance>(horizon+103)**2) continue;
        const key=i+512*j;
        const patch=patches.get(key)||{outer:populate(world,i,j,true,sun)};
        if(distance<(local+103)**2) patch.inner ||= populate(world,i,j,false,sun);
        else if(distance>(local+tile)**2) patch.inner=null;
        visible.set(key,patch);
        order.push({distance,patch});
      }
    patches=visible;
    order.sort((a,b)=>a.distance-b.distance);
    for(const {patch} of order) for(const points of [patch.outer,patch.inner]) {
      if(!points) continue;
      for(const p of points) {
        const d=(x-p.x)**2+(z-p.z)**2;
        if(d>p.range) continue;
        if(d<300**2 && !(p.planted??=settle(p)))continue;
        const {near,variant,c,s,height,up,out,dim}=p.look ||= appearance(p);
        const levels=batches[p.kind][variant];
        let lod=d<p.close*near?0:d<p.middle*near?1:2;
        // Never lose a collidable trunk just because the detailed batch filled.
        while(lod<3 && levels[lod].count===levels[lod].instanceMatrix.count)lod++;
        if(lod===3)continue;
        const mesh=levels[lod];
        matrix.set(c,s*out*height,s*up,p.x,
                   0,p.scale*up*height,-p.scale*out,p.y-.08,
                   -s,c*out*height,c*up,p.z, 0,0,0,1);
        // Far rocks use bare slope weight. Nearby stone uses the tilt of its cap.
        if(mesh.material===rock)tint.setRGB((1-dim)*(p.sun??1),p.bare??0,0);
        else if(kit.ready)tint.setRGB(Math.max(.001,(1-dim)*(p.sun??1)),1-.99*T.MathUtils.smoothstep(p.tilt||0,.25,.83),1);
        else tint.setRGB(1-.69*dim,1-.49*dim,1-.19*dim);
        mesh.setColorAt(mesh.count,tint);
        mesh.setMatrixAt(mesh.count++,matrix);
        if(d<254**2)shade.stamp(p);
        if(d<p.close) nearby.add(p);
      }
    }
    for(const mesh of meshes) {
      mesh.visible=mesh.count>0;
      capture?.(mesh);
      if(mesh.visible) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);
        mesh.instanceMatrix.needsUpdate=true;
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0,mesh.count*3);
        mesh.instanceColor.needsUpdate=true;
      }
    }
  };
}
