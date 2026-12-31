import * as T from './vendor/three.module.js';
import { addRange, hasAlps, join, matchRange, survey } from './horizon.js';
import { spindrift } from './weather.js';
import { makeScenery } from './scenery.js';
import { alpineSnow, reliefShadows, mountainMaps } from './alpine.js';
import { snowWear } from './snow-wear.js';
import { snowGrid, snowRelief } from './snow-relief.js';
import { instanceSelection } from './instance-selection.js';
import { createLandscape, phone, snowShade } from './landscape.js';
import { buildLifts } from './lifts.js';
import { createVenues, labelSprite } from './venue-view.js';
import { colors, residences } from './atlas.js';
import { wallDistance } from './footprints.js';
import { clamp } from './course.js';
import { SNOW } from './parks.js';
import { signView } from './sign-view.js';
import { driftScale } from './snow-conditions.js';
import { parkSigns } from './park-signs.js';
import { parkCulling } from './funslopes.js';
import { freestyleLines } from './park-view.js';
import { tileSize as size } from './terrain-features.js';

const nearStep=4, rings=phone?6:8;   // 20 m tiles out to 2.6 or 3.4 km, then horizon strips
const {floor,cos,sin,hypot}=Math;

// Where a triangle straddles two runs, its texture coordinates can turn
// inside out, or jump hundreds of metres in one cell. Fade the grooming
// at all three corners so adjacent triangles also ease into worn snow.
export function groomingMask(piste,faces,step){
  const mask=new Float32Array(piste.length/4).fill(1);
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i]*4,b=faces[i+1]*4,c=faces[i+2]*4;
    if(!(piste[a+2]||piste[b+2]||piste[c+2]))continue;
    const x=piste[b]-piste[a],y=piste[b+1]-piste[a+1];
    const u=piste[c]-piste[a],v=piste[c+1]-piste[a+1];
    const area=(x*v-y*u)/(step*step);
    const perimeter2=x*x+y*y+u*u+v*v+(x-u)**2+(y-v)**2;
    const strain=Math.max(Math.abs(area-1),perimeter2/(4*step*step)-1);
    const weight=1-T.MathUtils.smoothstep(strain,.2,.65);
    if(weight<1)for(let k=i;k<i+3;k++)mask[faces[k]]=Math.min(mask[faces[k]],weight);
  }
  return mask;
}

// Wind loads broad, broken ridges on top of loose snow. Keep the extra
// depth out of the surface used for jump trajectories and collisions.
function drift(x,z,loose){
  const cover=T.MathUtils.smoothstep(loose,.23,SNOW.depth);
  if(!cover)return 0;
  const swell=sin(.15*x+.24*z+1.6*sin(.14*x-.08*z));
  const ridge=cos(.26*x-.12*z+.9*sin(.21*z+.05*x));
  return cover*(.11+.30*(.5+.5*swell)**2+.17*(.5+.5*ridge));
}

// Sample the same diagonal as the terrain triangles under the skis.
function triangleHeight(field,u,v,n,stride,channel,grid){
  const i=floor(u),j=floor(v),k=i+n*j;
  const y=p=>field[(grid?grid[p]:p)*stride+channel];
  const a=u-i,b=v-j,x=y(k+1),z=y(k+n);
  return a+b<=1?y(k)*(1-a-b)+x*a+z*b:y(k+n+1)*(a+b-1)+z*(1-a)+x*(1-b);
}

export function driftHeight(field,u,v,n=Math.sqrt(field.length)){
  return triangleHeight(field,u,v,n,1,0);
}

// Refine only the cells beneath snow formations, down to 1 m. Midpoints
// inherit the same drift, lighting and texture coordinates as their original
// triangle. Keep the regular vertices first for driftHeight under the rider.
function* shapeTerrain(geo,world,left,top,n,forms){
  const cells=new Uint8Array((n-1)**2);
  for(const p of forms){
    // Broad pillows need 2 m faces. Narrow spines and takeoffs need 1 m.
    const r=p.radius,depth=p.kind==='pillow'?1:2;
    for(let j=floor((p.z-top-r)/nearStep);j<=(p.z-top+r)/nearStep;j++)
      for(let i=floor((p.x-left-r)/nearStep);i<=(p.x-left+r)/nearStep;i++){
        const x=left+(i+.5)*nearStep-p.x,z=top+(j+.5)*nearStep-p.z;
        if(p.powder&&(Math.abs(x*p.dx+z*p.dz)>p.length+3||Math.abs(z*p.dx-x*p.dz)>p.width+3))continue;
        const k=i+j*(n-1);
        cells[k]=Math.max(cells[k],depth);
      }
  }
  const edges=new Map(), pairs=[], faces=[], base=geo.index.array;
  function midpoint(a,b){
    const key=Math.min(a,b)*(size+1)**2+Math.max(a,b);
    if(edges.has(key))return edges.get(key);
    const k=n*n+pairs.length/2;
    edges.set(key,k);
    pairs.push(a,b);
    return k;
  }
  function split(a,b,c,depth){
    if(!depth){faces.push(a,b,c);return;}
    const u=midpoint(a,b),v=midpoint(b,c),w=midpoint(c,a);
    split(a,u,w,depth-1);split(u,b,v,depth-1);
    split(w,v,c,depth-1);split(u,v,w,depth-1);
  }
  const offsets=geo.userData.faceOffsets=new Uint32Array(cells.length+1);
  for(let k=0,i=0;k<cells.length;k++,i+=6){
    split(base[i],base[i+1],base[i+2],cells[k]);
    split(base[i+3],base[i+4],base[i+5],cells[k]);
    offsets[k+1]=faces.length;
  }
  geo.setIndex(faces);
  yield;
  for(const [name,{array,itemSize:w}] of Object.entries(geo.attributes)){
    const values=new Float32Array(array.length+w*pairs.length/2);
    values.set(array);
    for(let i=0,k=array.length;i<pairs.length;i+=2){
      for(let j=0;j<w;j++)values[k++]=(values[pairs[i]*w+j]+values[pairs[i+1]*w+j])*.5;
    }
    geo.setAttribute(name,new T.BufferAttribute(values,w));
  }
  const {position,normal,color,piste}=geo.attributes,relief=world.relief;
  for(let k=0;k<position.count;k++){
    if(k%4096===4095)yield;
    const x=position.getX(k),z=position.getZ(k),height=relief(x,z);
    if(!height)continue;
    const y=position.getY(k)+height;
    position.setY(k,y+(world.surface(x,z)-y)*T.MathUtils.smoothstep(height,0,.1));
    const dx=relief(x-.5,z)-relief(x+.5,z),dz=relief(x,z-.5)-relief(x,z+.5);
    const nx=normal.getX(k)/normal.getY(k)+dx;
    const nz=normal.getZ(k)/normal.getY(k)+dz;
    const inv=1/Math.sqrt(1+nx*nx+nz*nz);
    normal.setXYZ(k,nx*inv,inv,nz*inv);
    // Wind softens the grooming over ridges. The sides see less reflected
    // light from the snow than the crest, especially on an overcast slope.
    const wind=T.MathUtils.smoothstep(height,.015,.44);
    const flank=T.MathUtils.smoothstep(Math.sqrt(dx*dx+dz*dz),.025,.284);
    if(piste.getZ(k)>0)piste.setZ(k,piste.getZ(k)*(1-.83*wind));
    color.setXYZ(k,color.getX(k)*(1-.53*flank),color.getY(k)*(1-.39*flank),color.getZ(k)*(1-.21*flank));
  }
}

// Near tiles subdivide the same 20 m height cells as distant tiles.
// Both resolutions meet at every edge without skirts or vertical seams.
export function terrainTile(world,shadeAt,left,top,step,edge=-1){
  const task=buildTile(world,shadeAt,left,top,step,edge);
  let result;
  do result=task.next();while(!result.done);
  return result.value;
}

// Yield between batches of rows so a fast lift can prepare the next valley
// without blocking a complete frame. Teleports use the same generator to
// completion, never exposing a partly tessellated slope.
function* buildTile(world,shadeAt,left,top,step,edge){
  const horizon=edge>=0;
  const depth0=(rings+.5)*size,half=depth0/20;
  const n=horizon?2*half+1:size/step+1, rows=horizon?65:n;
  const verts=new Float32Array(n*rows*3), sunlight=new Float32Array(n*rows);
  const tints=new Float32Array(n*rows*3), normals=new Float32Array(n*rows*3);
  const piste=new Float32Array(n*rows*4);
  const faces=new Uint16Array((n-1)*(rows-1)*6);
  const snow=new T.Color(0xf5faff), shade=new T.Color(0xb6cde3);
  const tint=new T.Color(), near=!horizon&&step<20;
  const height=horizon&&world.stripHeight?world.stripHeight(left,top):world.ground;
  // Loose snow above the elevation model (groomed pistes sit lower). Far tiles
  // sample it at their 20 m vertices; near tiles everywhere, except along their
  // edges, which follow the same 20 m samples so neighbouring tiles always meet.
  const loose=new Float32Array(n*rows), banks=new Float32Array(n*rows), at20=(x,z)=>world.snow?.(x,z)||0;
  if(!horizon||world.snow)for(let j=0,k=0;j<(horizon?1:rows);j++)for(let i=0;i<n;i++,k++){
    if(!i&&near&&j%10===9)yield;
    if(horizon){
      const depth=depth0,side=(i-half)*20;
      loose[k]=at20(left+[side,depth,-side,-depth][edge],top+[depth,-side,-depth,side][edge]);
      continue;
    }
    const x=left+i*step,z=top+j*step;
    if(!near||(i&&j&&i<n-1&&j<rows-1)){loose[k]=at20(x,z);continue;}
    const along=j===0||j===rows-1?x:z, a=floor(along/20)*20, t=(along-a)/20;
    const p=j===0||j===rows-1?[a,z,a+20,z]:[x,a,x,a+20];
    loose[k]=t?at20(p[0],p[1])*(1-t)+at20(p[2],p[3])*t:at20(p[0],p[1]);
  }
  for(let j=0,k=0,f=0;j<rows;j++)for(let i=0;i<n;i++,k++){
    if(!i&&(near||horizon)&&j%4===3)yield;
    let x=left+i*step,z=top+j*step;
    if(horizon){
      // The four outer strips share the 20 m seam, then widen towards the horizon.
      const depth=world.stripHeight?depth0+(join-depth0)*j/(rows-1):depth0+j*90;
      let side=(i-half)*depth/half;
      if(world.stripHeight&&j===rows-1)side=Math.round(side/100)*100;
      x=left+[side,depth,-side,-depth][edge];
      z=top+[depth,-side,-depth,side][edge];
    }
    const y=height(x,z)+loose[k];
    verts[k*3]=x;verts[k*3+1]=y;verts[k*3+2]=z;
    sunlight[k]=1-shadeAt(x,z,y);
    let dx=(height(x-6,z)-height(x+6,z))/12,dz=(height(x,z-6)-height(x,z+6))/12;
    if(near){dx+=(i>0&&i<n-1?loose[k-1]-loose[k+1]:0)/(2*step);dz+=(j>0&&j<rows-1?loose[k-n]-loose[k+n]:0)/(2*step);}
    const inv=1/Math.sqrt(1+dx*dx+dz*dz);
    normals[k*3]=dx*inv;normals[k*3+1]=inv;normals[k*3+2]=dz*inv;
    const noise=sin(x*.23+z*.044)*.07+cos(z*.14+x*.056)*.064+sin(x*.67+z*.4)*.06;
    let powder=.66+noise;
    if(!horizon && step<20){
      const lane=world.parkAt?.(x,z), path=!lane&&world.nearest(x,z,24);
      if(lane){
        powder=.07;
        piste.set([lane.u,lane.s,1,0],4*k);
      }else if(path){
        const width=world.pisteWidth(path,x,z);
        powder*=clamp((path.distance-width+3)/5,.08,1);
        piste[4*k]=(x-path.x)*cos(path.yaw)+(z-path.z)*sin(path.yaw);
        // Continue the grooming beyond endpoints instead of collapsing
        // an entire apron to one horizontal line in the texture.
        piste[4*k+1]=path.along+(x-path.x)*sin(path.yaw)-(z-path.z)*cos(path.yaw);
        const surface=path.piste.surface;
        const texture=surface==='mogul'?-1:surface==='backcountry'?0:1;
        piste[4*k+2]=texture*clamp((width-path.distance+1)/4,0,1);
      }
      if(powder>.2){
        const area=world.area(x,z);
        if(area){
          powder=.10;
          if(!path&&!area.surface)piste[4*k+2]=1;
        }
      }
    }
    // At full powder depth the wind slab bridges ledges up to about 36°.
    // The drift mesh and exposed rock must agree on where that layer ends.
    const fill=T.MathUtils.smoothstep(loose[k],.18,SNOW.depth);
    const rock=world.water(x,z)?-1:clamp((.91-.104*fill-inv)*3.3+noise*.27,0,1)*powder*1.46;
    piste[4*k+3]=rock;
    if(near&&rock>=0&&rock<.26){
      const depth=i&&j&&i<n-1&&j<rows-1?loose[k]:at20(x,z);
      banks[k]=drift(x,z,depth)*(1-T.MathUtils.smoothstep(rock,.04,.26));
    }
    // Glacial bowls receive less bounced light than exposed crests.
    const bowl=(height(x-70,z)+height(x+70,z)+height(x,z-70)+height(x,z+70)-4*y)/135;
    tint.copy(snow).lerp(shade,powder*.49).multiplyScalar(1-clamp(bowl,-.3,1)*.31).toArray(tints,k*3);
    if(i<n-1 && j<rows-1){
      faces[f++]=k;faces[f++]=k+n;faces[f++]=k+1;
      faces[f++]=k+1;faces[f++]=k+n;faces[f++]=k+n+1;
    }
  }
  // Traffic packs the 18 m approach to the gates and the unloading lane.
  // Fade back into the drifts beyond the apron. Only the extra wind slab
  // changes here, never the base elevation used for riding.
  if(near)for(const lift of world.lifts||[])for(let end=0;end<2;end++){
    const [x,z]=lift.points.at(end?-1:0),u=x-left,v=z-top;
    if(u<-36||v<-36||u>size+36||v>size+36)continue;
    const {yaw}=lift.at(end),c=cos(yaw),s=sin(yaw);
    for(let j=Math.max(0,Math.ceil((v-36)/step));j<n&&j*step<=v+36;j++){
      for(let i=Math.max(0,Math.ceil((u-36)/step));i<n&&i*step<=u+36;i++){
        const k=j*n+i,dx=i*step-u,dz=j*step-v;
        const along=(dx*s-dz*c)*(end?1:-1),side=dx*c+dz*s-2.8;
        const d=hypot(side,along-clamp(along,0,18));
        if(d>=14)continue;
        const packed=1-T.MathUtils.smoothstep(d,7,14);
        banks[k]*=1-packed;
        const a=4*k+2;
        if(piste[a]>=0)piste[a]=Math.max(piste[a],packed);
      }
    }
  }
  // Slope determines where snow collects, before the banks alter its normal.
  if(near)for(let j=1;j<rows-1;j++)for(let i=1;i<n-1;i++){
    const k=j*n+i;
    if(!banks[k])continue;
    const scale=normals[k*3+1]/(2*step);
    normals[k*3]+=(banks[k-1]-banks[k+1])*scale;
    normals[k*3+2]+=(banks[k-n]-banks[k+n])*scale;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('piste',new T.BufferAttribute(piste,4));
  geo.setAttribute('position',new T.BufferAttribute(verts,3));
  geo.setAttribute('normal',new T.BufferAttribute(normals,3));
  geo.setAttribute('color',new T.BufferAttribute(tints,3));
  geo.setAttribute('sunlight',new T.BufferAttribute(sunlight,1));
  geo.setAttribute('drift',new T.BufferAttribute(banks,1));
  geo.setAttribute('grooming',new T.BufferAttribute(near?groomingMask(piste,faces,step):new Float32Array(n*rows),1));
  geo.setIndex(new T.BufferAttribute(faces,1));
  const forms=near&&step===nearStep&&world.landforms?.(left,top);
  if(forms?.length)yield* shapeTerrain(geo,world,left,top,n,forms);
  return geo;
}

function markers(world,scene){
  const points=[],stakes=[];
  const hotels=[],signs=signView(world,scene);
  for(const [name,,[x,z]] of residences[world.id]||[]){
    const house=world.houses.find(h=>wallDistance(h,x,z)===0);
    if(!house)continue;
    const tag=labelSprite({name,kind:'hotel'});
    tag.position.set(x,world.ground(house.x,house.z)+house.height+4,z);
    hotels.push(tag);
    scene.add(tag);
  }
  for(const piste of world.pistes){
    const {points:line,width}=piste;
    let s=0,next=23,mark=0;
    for(let i=1;i<line.length;i++){
      const [x,z]=line[i-1],[a,b]=line[i], len=hypot(a-x,b-z);
      // Slim bamboo stakes fill the gaps between the poles.
      for(;next<s+len;next+=31/4,mark++){
        if(world.sparkEntrance?.piste===piste&&next<30)continue;
        const t=(next-s)/len, yaw=Math.atan2(a-x,z-b);
        for(const side of [-1,1]){
          const px=x+(a-x)*t,pz=z+(b-z)*t,dx=side*cos(yaw),dz=side*sin(yaw);
          const edge=world.clearDistance(px,pz,dx,dz,width,.75);
          if(edge<2)continue;
          const u=px+dx*edge,v=pz+dz*edge;
          if(world.parkAt(u,v)||signs.occupied(u,v))continue;
          // Where runs merge, don't fence off the middle of the other one.
          if(mark%4){
            const other=world.nearest(u,v,32);
            if(other&&other.piste!==piste&&other.distance<world.pisteWidth(other,u,v)-1)continue;
          }
          (mark%4?stakes:points).push({x:u,z:v,y:world.surface(u,v),piste,right:side===1});
        }
      }
      s+=len;
    }
  }
  const poles=new T.InstancedMesh(new T.CylinderGeometry(.045,.054,2.4,8),new T.MeshLambertMaterial(),points.length);
  const bands=new T.InstancedMesh(new T.CylinderGeometry(.049,.05,.22,8),new T.MeshLambertMaterial({color:0xffffff}),points.length);
  // French marking: the poles on the right-hand edge, looking downhill, have an orange top.
  const caps=new T.InstancedMesh(new T.CylinderGeometry(.048,.049,.32,8),new T.MeshLambertMaterial({color:0xff6a00}),points.length);
  // Only the nearest stakes are ever drawn, so upload no more than that.
  const near=Math.min(stakes.length,512);
  const canes=new T.InstancedMesh(new T.CylinderGeometry(.014,.018,1.35,5),new T.MeshLambertMaterial({color:0xc79b52}),near);
  const tips=new T.InstancedMesh(new T.CylinderGeometry(.021,.021,.2,6),new T.MeshLambertMaterial(),near);
  poles.frustumCulled=bands.frustumCulled=caps.frustumCulled=canes.frustumCulled=tips.frustumCulled=false;
  poles.castShadow=true;
  scene.add(poles,bands,caps,canes,tips);
  const matrix=new T.Matrix4(), tint=new T.Color();
  let cx=Infinity,cz=Infinity;
  return ({x,z})=>{
    if((x-cx)**2+(z-cz)**2<18**2)return;
    cx=x;cz=z;
    for(const tag of hotels)tag.visible=hypot(tag.position.x-x,tag.position.z-z)<450;
    let n=0, m=0;
    signs(x,z);
    for(const p of points){
      const d=(p.x-x)**2+(p.z-z)**2;
      if(d>390**2)continue;
      poles.setMatrixAt(n,matrix.makeTranslation(p.x,p.y+.95,p.z));
      poles.setColorAt(n,tint.set(colors[p.piste.level]));
      bands.setMatrixAt(n++,matrix.makeTranslation(p.x,p.y+1.5,p.z));
      if(p.right)caps.setMatrixAt(m++,matrix.makeTranslation(p.x,p.y+1.99,p.z));
    }
    poles.count=bands.count=n;caps.count=m;
    let k=0;
    for(const p of stakes){
      if((p.x-x)**2+(p.z-z)**2>130**2||k===near)continue;
      canes.setMatrixAt(k,matrix.makeTranslation(p.x,p.y+.5,p.z));
      tips.setColorAt(k,tint.set(colors[p.piste.level]));
      tips.setMatrixAt(k++,matrix.makeTranslation(p.x,p.y+1.08,p.z));
    }
    canes.count=tips.count=k;
    if(k)tips.instanceColor.needsUpdate=true;
    canes.instanceMatrix.needsUpdate=tips.instanceMatrix.needsUpdate=true;
    if(n)poles.instanceColor.needsUpdate=true;
    poles.instanceMatrix.needsUpdate=bands.instanceMatrix.needsUpdate=caps.instanceMatrix.needsUpdate=true;
  };
}

// The freestyle lines use individual quarter-metre grids. Follow the
// mapped bends with continuous ribbons for boardercross and fun slopes.
function parks(world,scene,noise,shade,shadeAt){
  const surface=alpineSnow(noise,shade);
  surface.polygonOffset=true;surface.polygonOffsetFactor=-1;surface.polygonOffsetUnits=-2;
  const details=[...parkSigns(world,scene).children];
  const update=freestyleLines(world,scene,surface,shadeAt,noise.userData.elapsed);
  for(const piste of world.parks||[]){
    const entry=world.sparkEntrance?.piste===piste?world.sparkEntrance:null;
    if(piste.park==='park'&&piste.sources&&!entry)continue;
    const start=entry?.start||0,end=entry?.end||piste.length;
    const {points:p,at,width}=piste, w=width+2, cols=Math.ceil(2*w)+1, rows=Math.ceil((end-start)*2)+1;
    const verts=new Float32Array(rows*cols*3), sunlight=new Float32Array(rows*cols), tints=new Float32Array(rows*cols*3);
    const marks=new Float32Array(rows*cols*4), faces=new Uint32Array((rows-1)*(cols-1)*6);
    let seg=1;
    for(let r=0,k=0,f=0;r<rows;r++){
      const s=Math.min(end,start+r*.5);
      while(seg<p.length-1&&at[seg]<s)seg++;
      const [x0,z0]=p[seg-1],[x1,z1]=p[seg], t=(s-at[seg-1])/Math.max(1e-6,at[seg]-at[seg-1]);
      const yaw=Math.atan2(x1-x0,z0-z1), cx=x0+(x1-x0)*t, cz=z0+(z1-z0)*t;
      for(let c=0;c<cols;c++,k++){
        const across=-w+c*2*w/(cols-1), x=cx+across*cos(yaw), z=cz+across*sin(yaw);
        verts.set([x,world.surface(x,z)+.006,z],k*3);
        sunlight[k]=1-shadeAt(x,z,verts[k*3+1]);
        tints.set([.97,.98,1],k*3);
        marks.set([across,s,clamp((width-Math.abs(across)+1)/4,0,1),0],k*4);
        if(r<rows-1&&c<cols-1)faces.set([k,k+1,k+cols,k+1,k+cols+1,k+cols],(f++)*6);
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('piste',new T.BufferAttribute(marks,4));
    geo.setAttribute('position',new T.BufferAttribute(verts,3));
    geo.setAttribute('color',new T.BufferAttribute(tints,3));
    geo.setAttribute('sunlight',new T.BufferAttribute(sunlight,1));
    geo.setAttribute('drift',new T.BufferAttribute(new Float32Array(rows*cols),1));
    geo.setAttribute('grooming',new T.BufferAttribute(new Float32Array(rows*cols).fill(1),1));
    geo.setIndex(new T.BufferAttribute(faces,1));
    geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,surface);
    mesh.receiveShadow=true;
    scene.add(mesh);
    details.push(mesh);
  }
  const cull=parkCulling(details);
  return run=>{cull(run);update(run);};
}

export function terrainTiles(map,scene,shadeAt,material,distant,range){
  let ix,iz,wx,wz,pending;
  const tiles=new Map(),staged=new Map();
  function plan(list,cx,cz){
    for(let edge=0;edge<4;edge++){
      list.set('sky'+cx+','+cz+','+edge,[(cx+.5)*size,(cz+.5)*size,20,edge]);
    }
    for(let j=-rings;j<=rings;j++)for(let i=-rings;i<=rings;i++){
      const a=cx+i,b=cz+j, near=Math.max(Math.abs(i),Math.abs(j))<=1;
      list.set(a+','+b+','+near,[a*size,b*size,near?nearStep:20,-1]);
    }
  }
  function* prepare(list){
    for(const [key,args] of list)if(!tiles.has(key)&&!staged.has(key)){
      const geometry=yield* buildTile(map,shadeAt,...args);
      geometry.computeBoundingSphere();
      staged.set(key,geometry);
      yield;
    }
  }
  function refresh(){
    const keep=new Map();
    plan(keep,ix,iz);
    if(range)range.position.set((ix+.5)*size,0,(iz+.5)*size);
    for(const [key,args] of keep){
      if(tiles.has(key))continue;
      const geo=staged.get(key)||terrainTile(map,shadeAt,...args);
      staged.delete(key);
      const tile=new T.Mesh(geo,args[3]>=0?distant:material);
      tile.receiveShadow=args[2]===nearStep;
      scene.add(tile);
      tiles.set(key,tile);
    }
    for(const [key,tile] of tiles)if(!keep.has(key)){
      tile.geometry.dispose();scene.remove(tile);tiles.delete(key);
    }
    wx=wz=undefined;
  }
  // Keep the resident ring while carving back and forth across a grid line.
  // Within 120 m of a boundary prebuild only its neighbours (three at a
  // corner). Staged geometry has never been uploaded or added to the scene.
  const offset=(u,k)=>u-(k+.5)*size;
  const centre=(u,k)=>Math.abs(offset(u,k))<size/2+40?k:floor(u/size);
  const side=(u,k)=>Math.abs(offset(u,k))>size/2-120?Math.sign(offset(u,k)):0;
  function stream(x,z){
    const a=centre(x,ix),b=centre(z,iz);
    if(a!==ix||b!==iz){ix=a;iz=b;refresh();}
    const dx=side(x,ix),dz=side(z,iz);
    if(dx!==wx||dz!==wz){
      wx=dx;wz=dz;
      const list=new Map();
      if(dx)plan(list,ix+dx,iz);
      if(dz)plan(list,ix,iz+dz);
      if(dx&&dz)plan(list,ix+dx,iz+dz);
      for(const key of staged.keys())if(!list.has(key))staged.delete(key);
      pending=list.size?prepare(list):null;
    }
    if(!pending)return;
    const until=performance.now()+2;
    do{
      if(pending.next().done){pending=null;break;}
    }while(performance.now()<until);
  }
  return {tiles,stream};
}

export function buildTerrain(world,scene,noise,light){
  const shade=snowShade(light), shadeAt=reliefShadows(world,light,noise), models=makeScenery();
  mountainMaps(world,noise);
  shade.boots=new T.Vector4();
  shade.wear=snowWear();
  shade.session={value:0};
  const {capture,draw}=instanceSelection();
  const land=createLandscape(world,scene,models,shade,shadeAt,noise,capture);
  const lifts=buildLifts(world,scene,models,capture,noise,shadeAt), posts=markers(world,scene), venues=createVenues(world,scene);
  spindrift(world,scene,noise,light);
  const range=hasAlps()?addRange(world,scene,light,noise,phone):null;
  const map=range?survey(world):world;
  const material=alpineSnow(noise,shade);
  const distant=range?matchRange(alpineSnow(noise,shade),range):material;
  const {tiles,stream}=terrainTiles(map,scene,shadeAt,material,distant,range);
  shade.wear.relief=snowRelief(scene,material,(x,z)=>
    tiles.get(floor(x/size)+','+floor(z/size)+',true')?.geometry,phone);
  material.addEventListener('dispose',()=>{shade.map.dispose();shade.wear.map.dispose();});
  const parkView=parks(world,scene,noise,shade,shadeAt);
  function update(run,helmet=false){
    shade.session.value=run.snowSession||0;
    shade.wear.update(run);
    stream(run.x,run.z);
    if(run.powder&&!run.air&&!run.ride)shade.boots.set(run.x,run.z,sin(run.yaw),-cos(run.yaw));
    else shade.boots.set(0,0,0,0);
    land(run);posts(run);lifts(run,helmet,update.driftAt);venues(run);parkView(run);
  }
  // The mapped ground is bilinear, while the actual drawn surface is
  // triangular. Match that mesh for cuts so they can't float or disappear.
  function sample(x,z,top){
    const a=floor(x/size),b=floor(z/size),tile=tiles.get(a+','+b+',true');
    if(!tile)return top?world.surface(x,z):0;
    const {position,drift}=tile.geometry.attributes;
    const u=(x-a*size)/nearStep,v=(z-b*size)/nearStep,n=size/nearStep+1;
    const bank=driftScale(shade.session.value)*driftHeight(drift.array,u,v,n);
    if(!top)return bank;
    const grid=snowGrid(tile.geometry,floor(u)+floor(v)*(n-1));
    if(!grid)return bank+triangleHeight(position.array,u,v,n,3,1);
    const div=Math.sqrt(grid.length)-1;
    return bank+triangleHeight(position.array,(u-floor(u))*div,(v-floor(v))*div,div+1,3,1,grid);
  }
  update.select=draw;
  update.wear=shade.wear;
  update.shadeAt=shadeAt;
  update.driftAt=(x,z)=>sample(x,z,false);
  update.snowTopAt=(x,z)=>sample(x,z,true);
  return update;
}
