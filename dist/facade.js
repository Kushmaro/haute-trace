// Dresses the mapped building outlines with the alpine façade kit: stone base,
// plaster and timber floors, balconies, and a pitched roof under thick snow.
// A lighter port of footprint() and pitched() in models/src/build.py. Every
// panel picks a 3 m cell from the 4 x 4 building sheet.
import * as T from './vendor/three.module.js';
import { randomSeed } from './course.js';
import { oursons } from './landmarks.js';
import { applyMountainAir } from './atmosphere.js';
import { glassView } from './horizon.js';

const PLANK=0, BEAM=1, STONE=2, PLASTER=3, SNOW=4, WINDOW=6, DARK_WINDOW=7, DOOR=8, DARK_DOOR=9, RAIL=10, SHOP=13, SHUTTER=14;
const {min,max,abs,ceil,round,floor,hypot}=Math;
const white=[1,1,1], shadow=[.55,.5,.48], tones=[[.95,.95,.95],[1,.93,.84],[.87,.82,.76]];
// Arc 1950's coloured lime-rendered blocks, ochre, brick red and sage.
const village=[[1,.61,.22],[.74,.34,.19],[.59,.66,.47],[.98,.83,.62]];
const shutters=[[.62,.10,.07],[.13,.30,.20],[.20,.33,.50]];

// The modelled villages and measured facades use the same atlas. Only the
// glass in occupied bays emits light. Window bars and snowy sills stay dark.
export function villageMaterial(source,evening,noise){
  const material=source.clone();
  material.userData={shared:true};
  material.onBeforeCompile=shader=>{
    applyMountainAir(shader,noise);
    if(source.map)glassView(shader,noise);
    shader.uniforms.roomLight={value:evening?1.04:.29};
    shader.vertexShader=`
      varying float shadow, clearance;
      #ifndef USE_INSTANCING
        attribute vec2 ridge;
      #endif
    `+shader.vertexShader.replace('#include <color_vertex>',`#include <color_vertex>
      #ifdef USE_INSTANCING
        shadow=0.;
        clearance=position.y*instanceMatrix[1].y;
        #ifdef USE_INSTANCING_COLOR
          // Red and green hold the amount of shade at the base and roof.
          shadow=mix(instanceColor.r,instanceColor.g,smoothstep(.0,13.,position.y));
          float timber=instanceColor.b;
          vColor.rgb=color.rgb*mix(vec3(.52,.61,.72),vec3(1.12,.91,.72),timber);
          vColor.rgb*=mix(vec3(.45,.55,.68),vec3(1.),smoothstep(-.4,2.,position.y));
        #endif
      #else
        shadow=ridge.x;
        clearance=(ridge.y*255.-128.)*.25;
      #endif`);
    shader.fragmentShader=`
      varying float shadow, clearance;
      uniform float roomLight;
    `+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        // The narrow contact band follows the snowline even when a wall
        // is drawn as a single panel with both bottom corners underground.
        float contact=1.-smoothstep(-.16,1.28,clearance);
        diffuseColor.rgb*=1.-vec3(.46,.38,.26)*contact;`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        vec2 cell=vec2(vMapUv.x,1.-vMapUv.y)*4.;
        float panel=floor(cell.x)+4.*floor(cell.y);
        bool windowPane=panel==6.||panel==7.||panel==8.||panel==9.||panel==13.;
        // The coverage map doubles as a glass mask. Restoring window
        // transparency here would make the opaque walls behind it show.
        float glazing=windowPane?1.-smoothstep(.77,.94,diffuseColor.a):0.;
        vec2 du=dFdx(cell),dv=dFdy(cell);
        float span=max(length(du),length(dv));
        float clear=glazing*(1.-smoothstep(.075,.32,span));
        roughnessFactor=mix(roughnessFactor,.19,clear);
        vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
        float area=du.x*dv.y-dv.x*du.y;
        if(glazing>0.){
          // Project back to the middle of this bay so both panes and
          // all triangles in one room share a stable light and tint.
          vec2 uv=fract(cell)-.5;
          vec3 center=-vViewPosition;
          if(abs(area)>1.e-10)center-=((uv.x*dv.y-uv.y*dv.x)*dx+(uv.y*du.x-uv.x*du.y)*dy)/area;
          center=cameraPosition+center*mat3(viewMatrix);
          float occupancy=.5+.5*sin(dot(center,vec3(1.18,2.89,1.25)));
          if(panel==6.||panel==8.||panel==13.){
            // Some bays have a reversed plan. Mirror only the interior
            // in the glass, keeping the exterior joinery unchanged.
            vec3 room=sampledDiffuseColor.rgb;
            vec3 across=normalize(vNormal)*mat3(viewMatrix);
            float bay=dot(center.xz,vec2(across.z,-across.x))+center.y;
            float reverse=smoothstep(-.08,.08,sin(bay*1.04));
            if(reverse*clear>.005){
              vec2 plan=vMapUv-vec2(uv.x*.5,0.);
              vec3 opposite=textureGrad(map,plan,-.25*du,-.25*dv).rgb;
              room=mix(room,opposite,reverse);
              diffuseColor.rgb=mix(diffuseColor.rgb,room*vColor.rgb,clear);
            }
            float warm=smoothstep(.028,.56,room.r-room.b);
            vec3 tint=mix(vec3(.94,.38,.14),vec3(1.,.72,.42),occupancy);
            totalEmissiveRadiance+=tint*roomLight*warm*glazing*(.14+1.08*occupancy);
            diffuseColor.rgb*=1.-glazing*(.67-.52*occupancy);
          }
        }`)
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        vec3 point=cameraPosition-vViewPosition*mat3(viewMatrix);
        float sunlight=(1.-shadow)*(1.-cloudShadow(point));
        reflectedLight.directDiffuse*=sunlight;
        reflectedLight.directSpecular*=sunlight;
        // Eaves and walls face the snowfield. Vary reflected skylight
        // with orientation so the roofs stay bright and the timber reads.
        float bounce=clamp(.5-.5*(normal*mat3(viewMatrix)).y,0.,1.);
        vec3 snow=mix(vec3(.48,.63,.94),vec3(.62,.44,.47),sundown);
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*snow*bounce*(.12+.17*sunlight);
        #ifdef REFLECT_RANGE
          if(clear>.008){
            vec3 eye=normalize(vViewPosition);
            vec3 ray=reflect(-eye,normal)*mat3(viewMatrix);
            float fresnel=.14+.74*pow(1.-clamp(dot(eye,normal),0.,1.),4.);
            vec3 ridge=mountainReflection(point,ray,skySun,sundown);
            reflectedLight.indirectSpecular+=ridge*fresnel*clear;
            totalEmissiveRadiance*=1.-fresnel*clear;
          }
        #endif`);
  };
  return material;
}

function builder(shadeAt,ground){
  const position=[],normal=[],uv=[],color=[],index=[],ridge=[];
  // Bake ridge cover as each building is assembled over several frames.
  // A sunlit roof can emerge while the stone base is still in shade.
  function vertex(x,y,z){
    position.push(x,y,z);
    if(shadeAt)ridge.push(round(shadeAt(x,z,y)*255),255);
  }
  let n=0;
  const cell=(tile,u,v)=>uv.push((tile%4)/4+.0012+.2476*u,1-(floor(tile/4)/4+.0012+.2476*v));
  // The rectangle o + aU + bV, facing U x V. `top` darkens the upper edge under an eave.
  function quad(o,U,V,tile,tint=white,w=1,h=1,top=1,from=0){
    const x=U[1]*V[2]-U[2]*V[1],y=U[2]*V[0]-U[0]*V[2],z=U[0]*V[1]-U[1]*V[0],l=hypot(x,y,z)||1;
    for(const [a,b] of [[0,0],[1,0],[1,1],[0,1]]){
      vertex(o[0]+U[0]*a+V[0]*b,o[1]+U[1]*a+V[1]*b,o[2]+U[2]*a+V[2]*b);
      normal.push(x/l,y/l,z/l);
      cell(tile,from+a*w,b*h);
      let k=b?top:1;
      // Wall footings occlude the adjacent snow. Darken the reciprocal
      // contact on the stone too, following the slope along each wall.
      if(tile===STONE){
        const i=position.length-3;
        const height=position[i+1]-ground(position[i],position[i+2]);
        // Signed quarter metres in the second byte of the ridge attribute.
        if(shadeAt)ridge[ridge.length-1]=max(0,min(255,128+round(height*4)));
        k*=.48+.52*T.MathUtils.smoothstep(height,-.6,2.1);
      }
      color.push(tint[0]*k,tint[1]*k,tint[2]*k);
    }
    index.push(n,n+1,n+2,n,n+2,n+3);
    n+=4;
  }
  // Rings of points joined into one smooth blanket of snow.
  function blanket(rings,cap){
    const start=n, m=rings[0].length, sum=new Float32Array((rings.length*m)*3);
    const at=(i,j)=>i*m+j%m, P=rings.flat(), faces=[];
    for(let i=0;i<rings.length-1;i++)for(let j=0;j<m;j++)
      faces.push([at(i,j),at(i,j+1),at(i+1,j+1)],[at(i,j),at(i+1,j+1),at(i+1,j)]);
    for(const [a,b,c] of cap)faces.push([a,b,c].map(k=>(rings.length-1)*m+k));
    const a=new T.Vector3(),b=new T.Vector3();
    for(const f of faces){
      const [p,q,r]=f.map(k=>P[k]);
      a.set(q[0]-p[0],q[1]-p[1],q[2]-p[2]).cross(b.set(r[0]-p[0],r[1]-p[1],r[2]-p[2]));
      for(const k of f){sum[k*3]+=a.x;sum[k*3+1]+=a.y;sum[k*3+2]+=a.z;}
      index.push(...f.map(k=>k+start));
    }
    P.forEach((p,k)=>{
      const l=hypot(sum[k*3],sum[k*3+1],sum[k*3+2])||1;
      vertex(...p);
      normal.push(sum[k*3]/l,sum[k*3+1]/l,sum[k*3+2]/l);
      cell(SNOW,.5+.4*Math.sin(p[0]*.35),.5+.4*Math.sin(p[2]*.35));
      color.push(1,1,1);
    });
    n+=P.length;
  }
  function done(){
    const geometry=new T.BufferGeometry();
    function pack(list,type,size,scale){
      const data=new type(list.length);
      for(let i=0;i<list.length;i++)data[i]=round(min(1,list[i])*scale);
      return new T.BufferAttribute(data,size,true);
    }
    geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
    geometry.setAttribute('normal',pack(normal,Int8Array,3,127));
    geometry.setAttribute('uv',pack(uv,Uint16Array,2,65535));
    geometry.setAttribute('color',pack(color,Uint8Array,3,255));
    if(shadeAt)geometry.setAttribute('ridge',new T.Uint8BufferAttribute(ridge,2,true));
    geometry.setIndex(index);
    return geometry;
  }
  return {quad,blanket,done};
}

// One façade from a to b, with the outside on its right-hand side.
function wall({quad},a,b,far){
  const length=hypot(b[0]-a[0],b[1]-a[1]), u=[(b[0]-a[0])/length,(b[1]-a[1])/length];
  const p=(x,y,o=0)=>[a[0]+u[0]*x-u[1]*o,y,a[1]+u[1]*x+u[0]*o];
  const along=w=>[u[0]*w,0,u[1]*w], up=h=>[0,h,0], out=o=>[-u[1]*o,0,u[0]*o];
  const panel=(l,r,y,t,o,tile,tint,top)=>quad(p(l,y,o),along(r-l),up(t-y),tile,tint,1,1,top);
  // Split into 3 m bays so boards and stones keep their size.
  function cover(y,t,tile,tint,shade=1){
    if(t-y<.02)return;
    const n=far?1:max(1,ceil(length/3-.02)), m=far?1:max(1,ceil((t-y)/3-.02)), w=length/n, h=(t-y)/m;
    for(let i=0;i<n;i++)for(let j=0;j<m;j++)
      quad(p(i*w,y+j*h),along(w),up(h),tile,tint,min(1,w/3),min(1,h/3),j===m-1?shade:1,(i*.37+j*.21)%max(1-w/3,1e-6));
  }
  function bar(l,r,y,t,o0,o1,tile,tint){
    panel(l,r,y,t,o1,tile,tint);
    if(far)return;
    quad(p(l,t,o1),along(r-l),out(o0-o1),tile,tint);
    quad(p(l,y,o0),along(r-l),out(o1-o0),tile,tint.map(v=>v*.6));
  }
  function balcony(l,r,y,depth){
    bar(l,r,y-.18,y,0,depth,PLANK,shadow);
    if(far)return panel(l,r,y+.04,y+1.06,depth-.04,PLANK,[.8,.75,.7]);
    const n=max(1,round((r-l)/2.4)), w=(r-l)/n;
    for(let i=0;i<n;i++){
      panel(l+i*w,l+(i+1)*w,y+.04,y+.98,depth-.04,RAIL,white);
      quad(p(l+(i+1)*w,y+.04,depth-.05),along(-w),up(.94),RAIL,shadow);
    }
    for(const x of [l,r])for(const [from,to] of [[depth-.04,0],[0,depth-.04]])
      quad(p(x,y+.04,from),out(to-from),up(.94),RAIL);
    bar(l,r,y+.98,y+1.06,depth-.12,depth+.03,BEAM,white);
    panel(l,r,y+1.06,y+1.19,depth+.03,SNOW,white);
    quad(p(l,y+1.19,depth+.03),along(r-l),out(-.18),SNOW,white);
  }
  return {length,p,panel,cover,bar,balcony};
}

const area=r=>r.reduce((s,[x,z],i)=>{const [a,b]=r[(i+1)%r.length];return s+x*b-a*z;},0)/2;
function crosses(a,b,c,d){
  const side=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  return side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0;
}

// A hipped roof on any outline: offset every wall inwards, lift it and cover it in snow.
function roof(kit,ring,top,seed,far,fitted){
  const r=ring.filter((p,i)=>hypot(p[0]-ring.at(i-1)[0],p[1]-ring.at(i-1)[1])>.8), n=r.length;
  if(n<3)return;
  const unit=(a,b)=>{const l=hypot(b[0]-a[0],b[1]-a[1])||1;return [-(b[1]-a[1])/l,(b[0]-a[0])/l];};
  const lean=r.map((p,i)=>{
    const a=unit(r.at(i-1),p), b=unit(p,r[(i+1)%n]), m=[a[0]+b[0],a[1]+b[1]], k=m[0]**2+m[1]**2;
    return k<.35?a:[m[0]*2/k,m[1]*2/k];
  });
  const offset=t=>r.map((p,i)=>[p[0]+lean[i][0]*t,p[1]+lean[i][1]*t]);
  const valid=q=>q.every((p,i)=>{
    const e=q[(i+1)%n], a=r[i], b=r[(i+1)%n];
    if((e[0]-p[0])*(b[0]-a[0])+(e[1]-p[1])*(b[1]-a[1])<=0)return false;
    for(let j=i+2;j<n;j++)if((j+1)%n!==i && crosses(p,e,q[j],q[(j+1)%n]))return false;
    return true;
  });
  let inset=4.2;
  while(inset>.4 && !valid(offset(-inset)))inset*=.8;
  const rise=3.4*inset/4.2, over=.8, eave=top-over*rise/inset*.6, edge=offset(over);
  for(let i=0;i<n;i++){
    const a=edge[i],b=edge[(i+1)%n],c=r[i],d=r[(i+1)%n];
    kit.quad([a[0],eave-.25,a[1]],[b[0]-a[0],0,b[1]-a[1]],[0,.27,0],BEAM);
    if(!far)kit.quad([c[0],eave-.2,c[1]],[d[0]-c[0],0,d[1]-c[1]],[(a[0]+b[0]-c[0]-d[0])/2,0,(a[1]+b[1]-c[1]-d[1])/2],PLANK,shadow);
  }
  const snow=.55, wave=(x,z)=>.12*Math.sin(x*.71+seed)*Math.cos(z*.63);
  const profile=far?[[over+.1,0],[over-.1,snow],[-inset,snow+rise]]:
    [[over+.04,-.1],[over+.12,snow*.5],[over-.02,snow*.85],[over-.45,snow+.25],[-inset*.55,snow+rise*.62+.35],[-inset,snow*.9+rise+.3]];
  const rings=profile.map(([t,y])=>{
    const q=offset(t), row=[];
    for(let i=0;i<n;i++){
      const a=q[i],b=q[(i+1)%n],m=far?1:max(1,floor(hypot(r[(i+1)%n][0]-r[i][0],r[(i+1)%n][1]-r[i][1])/2.4));
      for(let k=0;k<m;k++){const x=a[0]+(b[0]-a[0])*k/m,z=a[1]+(b[1]-a[1])*k/m;row.push([x,eave+y+(far?0:wave(x,z)),z]);}
    }
    return row;
  });
  // Walls run clockwise seen from above, so the cap must turn the same way.
  const last=rings.at(-1);
  const cap=T.ShapeUtils.triangulateShape(last.map(p=>new T.Vector2(p[0],p[2])),[]).map(([a,b,c])=>{
    const [p,q,s]=[last[a],last[b],last[c]];
    return (q[2]-p[2])*(s[0]-p[0])-(q[0]-p[0])*(s[2]-p[2])>0?[a,b,c]:[a,c,b];
  });
  kit.blanket(rings,cap);
  if(fitted&&inset>=3.3)dormers(kit,r,top,seed);
}

// Timber dormers on the broad roof planes, laid out from the longest
// eave. Their backs disappear beneath the existing blanket of snow.
function dormers(kit,ring,top,seed){
  let a,b,L=0;
  for(let i=0;i<ring.length;i++){
    const c=ring.at(i-1),d=ring[i],length=hypot(d[0]-c[0],d[1]-c[1]);
    if(length>L){a=c;b=d;L=length;}
  }
  if(L<12.5||L>48)return;
  const {p,panel,bar}=wall(kit,a,b,false);
  const u=(b[0]-a[0])/L,v=(b[1]-a[1])/L;
  const span=(x,y,z)=>[x*u-z*v,y,x*v+z*u];
  const y=top+2.06, n=L>19?2:1;
  for(let j=0;j<n;j++){
    const x=(j+1)*L/(n+1);
    panel(x-1,x+1,top+.4,y+.03,-.17,PLANK,white,.56);
    bar(x-.79,x+.79,top+.99,top+1.12,-.17,-.05,BEAM,white);
    panel(x-.65,x+.65,top+1.12,y-.11,-.145,(seed+j)%3?DARK_WINDOW:WINDOW);
    kit.quad(p(x,y-.57,-.18),span(1,.60,0),span(-1,.60,0),BEAM,shadow);
    for(const s of [-1,1]){
      const x0=s<0?x-1.21:x, level=s<0?y-.096:y+.63;
      const slope=span(1.21,-.726*s,0), back=span(0,0,-3.39);
      kit.quad(p(x0,level,.06),back,slope,PLANK,shadow);
      kit.quad(p(x0,level,.06),slope,[0,.13,0],BEAM);
      kit.quad(p(x0,level+.13,.06),slope,[0,.16,0],SNOW);
      kit.quad(p(x0,level+.29,.06),slope,back,SNOW);
      kit.quad(p(x+s,top+.35,s<0?-3.36:-.17),span(0,0,-3.19*s),[0,1.73,0],PLANK,shadow);
      kit.quad(p(x+1.21*s,y-.096,s<0?-3.33:.06),span(0,0,-3.39*s),[0,.29,0],SNOW);
    }
  }
  // A slate cap projects over the flue clear of the ridge.
  const x=seed%2?L-4.1:4.1, z=-2.64, h=top+4.41;
  if(L<14)return;
  for(const s of [-1,1]){
    kit.quad(p(x-.46*s,top+1,z+.41*s),span(.92*s,0,0),[0,3.41,0],STONE,white,.35,1,.65);
    kit.quad(p(x+.46*s,top+1,z+.41*s),span(0,0,-.82*s),[0,3.41,0],STONE,white,.35,1,.65);
    kit.quad(p(x-.58*s,h-.16,z+.54*s),span(1.16*s,0,0),[0,.16,0],BEAM,shadow);
    kit.quad(p(x+.58*s,h-.16,z+.54*s),span(0,0,-1.08*s),[0,.16,0],BEAM,shadow);
  }
  kit.quad(p(x-.58,h-.16,z+.54),span(0,0,-1.08),span(1.16,0,0),BEAM,shadow);
  kit.quad(p(x-.58,h,z+.54),span(1.16,0,0),span(0,0,-1.08),SNOW);
  kit.quad(p(x-.32,h+.015,z+.24),span(.64,0,0),span(0,0,-.48),BEAM,shadow);
}

export function facadeGeometry(world,houses,far=false,shadeAt){
  const site=facadeSite(world,far,shadeAt);
  for(const h of houses)site.add(h);
  return site.done();
}

// Add one building at a time, so the game can spread a village over many frames.
export function facadeSite(world,far=false,shadeAt){
  const kit=builder(shadeAt,world.ground);
  function* build(h){
    const seed=abs(floor(h.x*7+h.z*13)), random=randomSeed(seed), shutter=shutters[seed%3];
    const arc=world.id==='les-arcs'&&h.x>1250&&h.x<1430&&h.z>-1030&&h.z<-700;
    const hotel=world.id==='les-arcs'&&oursons(h);
    const tone=arc?village[h.x===1397.6?0:seed%village.length]:tones[seed%3];
    const wood=[[.57,.65,.72],[.86,.79,.71],[.77,.68,.59],[.62,.52,.45]][seed%4];
    const rings=h.rings.map((ring,k)=>{
      const open=ring.filter(([x,z],i)=>i<ring.length-1||x!==ring[0][0]||z!==ring[0][1]);
      return (area(open)>0)===(k===0)?open.slice().reverse():open;
    });
    const heights=rings.flat().map(([x,z])=>world.ground(x,z)), base=min(...heights)-2;
    const top=max(world.ground(h.x,h.z)+h.height,max(...heights)+3.4);
    const floors=Array.from({length:ceil((top-base)/3)},(_,k)=>top-3.3-3*k);
    for(const ring of rings)for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      if(hypot(b[0]-a[0],b[1]-a[1])<.3)continue;
      // One apartment block may need tens of thousands of vertices.
      // Let the approaching rider's scene builder stop between walls.
      if(!far&&i)yield;
      const w=wall(kit,a,b,far), L=w.length, high=max(world.ground(...a),world.ground(...b));
      const above=floors.filter(y=>y>=high-.9);
      const stone=min(top-3,(above.length?min(...above):floors[0])+3);
      const plaster=hotel?stone:top-stone>5.5?stone+3*max(1,round((top-stone)/3*.45)):stone;
      w.cover(base,stone,STONE,[.63,.69,.76],.68);
      w.cover(stone,plaster,PLASTER,tone);
      w.cover(plaster,top,PLANK,wood,.38);
      if(L<2.2)continue;
      w.bar(0,L,stone-.1,stone+.12,0,.14,BEAM,white);
      if(plaster>stone && !far)w.bar(0,L,plaster-.1,plaster+.1,0,.12,BEAM,white);
      const bays=max(1,floor(L/(hotel?3.6:2.9))), terrace=L>6;
      if(hotel&&terrace&&!far){
        // Deep timber loggias open onto the snow between the two wings.
        for(let j=0;j<=bays;j+=2){
          const x=L*j/bays;
          w.bar(x-.12,x+.12,stone,top,0,1.42,BEAM,white);
        }
      }
      for(const y of floors){
        let doors=0;
        for(let j=0;j<bays;j++){
          const x=L*(j+.5)/bays, lit=random()<(world.forest?.39:.18), [px,,pz]=w.p(x,0,.5), snow=world.ground(px,pz);
          if(y<snow-.75)continue;
          const open=(l,t,width,tile)=>{
            const a=x-width/2,b=x+width/2;
            if(!far&&(tile===WINDOW||tile===DARK_WINDOW)){
              // Recessed timber trim and a projecting snow-capped sill.
              w.panel(a-.09,b+.09,l-.06,t+.1,.018,BEAM,shadow);
              w.bar(a-.15,b+.15,l-.09,l+.01,.03,.20,BEAM,white);
              w.bar(a-.14,b+.14,l+.01,l+.075,.04,.19,SNOW,white);
            }
            w.panel(a,b,l,t,.03,tile,white,.73);
          };
          if(y<stone-1){
            if(y<snow+.55 && j===floor(bays/2) && bays>1)open(snow+.08,snow+2.28,2,SHOP);
            else open(y+.95,y+2.3,1.2,lit?WINDOW:DARK_WINDOW);
          }else if(terrace){open(y+.1,y+2.25,hotel?2.54:1.4,lit?DOOR:DARK_DOOR);doors++;}
          else{
            open(y+.9,y+2.25,1.15,lit?WINDOW:DARK_WINDOW);
            if(!far)for(const s of [-1,1])w.panel(x+s*.88-.27,x+s*.88+.27,y+.9,y+2.25,.06,SHUTTER,shutter);
          }
        }
        if(terrace && doors===bays && y>high+1.5){
          if(hotel&&!far){
            w.bar(.25,L-.25,y-.21,y,0,1.52,PLANK,shadow);
            w.bar(.25,L-.25,y+.95,y+1.02,1.40,1.50,BEAM,white);
            w.bar(.25,L-.25,y+1.02,y+1.1,1.4,1.5,SNOW,white);
            for(let i=0;i<2*bays;i++){
              const x=.25+(L-.5)*i/(2*bays), end=.25+(L-.5)*(i+1)/(2*bays);
              w.panel(x,end,y,y+.95,1.43,PLASTER,[.14,.24,.31],.68);
              w.panel(x,x+.05,y,y+.95,1.44,BEAM,shadow);
            }
          }else w.balcony(.3,L-.3,y,1.1);
        }
      }
    }
    if(rings.length===1)roof(kit,rings[0],top,seed,far,
      !far&&!arc&&!hotel&&top<2160&&h.detailed&&h.height>=6.2&&h.height<=19.7);
    else{
      // Buildings around a courtyard keep a flat snow roof.
      const points=rings.flat(), shape=rings.map(r=>r.map(([x,z])=>new T.Vector2(x,z)));
      const faces=T.ShapeUtils.triangulateShape(shape[0],shape.slice(1)).map(([a,b,c])=>{
        const [p,q,s]=[points[a],points[b],points[c]];
        return (q[1]-p[1])*(s[0]-p[0])-(q[0]-p[0])*(s[1]-p[1])>0?[a,b,c]:[a,c,b];
      });
      kit.blanket([points.map(([x,z])=>[x,top,z])],faces);
      for(const ring of rings)for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length];
        kit.quad([a[0],top-.35,a[1]],[b[0]-a[0],0,b[1]-a[1]],[0,.36,0],SNOW);
      }
    }
  }
  function add(h){
    const construction=build(h);
    while(!construction.next().done){}
  }
  return {add,build,done:kit.done};
}
