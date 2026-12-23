import * as T from './vendor/three.module.js';
import { makeScenery } from './scenery.js';
import { alpineSnow, reliefShadows } from './alpine.js';
import { createLandscape, phone, snowShade } from './landscape.js';
import { buildLifts } from './lifts.js';
import { createVenues, labelSprite } from './venue-view.js';
import { colors, residences } from './atlas.js';
import { wallDistance } from './footprints.js';
import { clamp } from './course.js';
import { SNOW } from './parks.js';
import { parkSigns } from './park-signs.js';
import { freestyleLines } from './park-view.js';

const size=400, nearStep=4, rings=phone?6:8;   // 20 m tiles out to 2.6 or 3.4 km, then horizon strips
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
export function driftHeight(field,u,v){
  const n=Math.sqrt(field.length), i=floor(u),j=floor(v),k=i+n*j;
  const a=u-i,b=v-j;
  return a+b<=1?field[k]*(1-a-b)+field[k+1]*a+field[k+n]*b:
    field[k+n+1]*(a+b-1)+field[k+n]*(1-a)+field[k+1]*(1-b);
}

// Near tiles subdivide the same 20 m height cells as distant tiles.
// Both resolutions meet at every edge without skirts or vertical seams.
export function terrainTile(world,shadeAt,left,top,step,edge=-1){
  const horizon=edge>=0;
  const n=horizon?261:size/step+1, rows=horizon?65:n;
  const verts=new Float32Array(n*rows*3), sunlight=new Float32Array(n*rows);
  const tints=new Float32Array(n*rows*3), normals=new Float32Array(n*rows*3);
  const piste=new Float32Array(n*rows*4);
  const faces=new Uint16Array((n-1)*(rows-1)*6);
  const snow=new T.Color(0xf5faff), shade=new T.Color(0xb6cde3);
  const tint=new T.Color(), height=world.ground, near=!horizon&&step<20;
  // Loose snow above the elevation model (groomed pistes sit lower). Far tiles
  // sample it at their 20 m vertices; near tiles everywhere, except along their
  // edges, which follow the same 20 m samples so neighbouring tiles always meet.
  const loose=new Float32Array(n*rows), banks=new Float32Array(n*rows), at20=(x,z)=>world.snow?.(x,z)||0;
  if(!horizon||world.snow)for(let j=0,k=0;j<(horizon?1:rows);j++)for(let i=0;i<n;i++,k++){
    if(horizon){
      const depth=(rings+.5)*size,side=(i-130)*depth/130;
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
    let x=left+i*step,z=top+j*step;
    if(horizon){
      // The four outer strips share the 20 m seam, then widen towards the horizon.
      const depth=(rings+.5)*size+j*90,side=(i-130)*depth/130;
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
      if(powder>.2 && world.area(x,z))powder=.10;
    }
    const rock=world.water(x,z)?-1:clamp((.91-inv)*3.3+noise*.27,0,1)*powder*1.46;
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
  return geo;
}

function markers(world,scene){
  const points=[];
  const hotels=[];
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
    let s=0,next=23;
    for(let i=1;i<line.length;i++){
      const [x,z]=line[i-1],[a,b]=line[i], len=hypot(a-x,b-z);
      for(;next<s+len;next+=31){
        if(world.sparkEntrance?.piste===piste&&next<30)continue;
        const t=(next-s)/len, yaw=Math.atan2(a-x,z-b);
        for(const side of [-1,1]){
          const px=x+(a-x)*t,pz=z+(b-z)*t,dx=side*cos(yaw),dz=side*sin(yaw);
          const edge=world.clearDistance(px,pz,dx,dz,width,.75);
          if(edge<2)continue;
          const u=px+dx*edge,v=pz+dz*edge;
          if(world.parkAt(u,v))continue;
          const sign=edge===width&&side===1&&piste.name&&(next-23)%248===0&&piste.park!=='park';
          points.push({x:u,z:v,y:piste.park?world.surface(u,v):world.ground(u,v),piste,yaw,right:side===1,sign});
        }
      }
      s+=len;
    }
  }
  const poles=new T.InstancedMesh(new T.CylinderGeometry(.045,.054,2.4,8),new T.MeshLambertMaterial(),points.length);
  const bands=new T.InstancedMesh(new T.CylinderGeometry(.049,.05,.22,8),new T.MeshLambertMaterial({color:0xffffff}),points.length);
  // French marking: the poles on the right-hand edge, looking downhill, have an orange top.
  const caps=new T.InstancedMesh(new T.CylinderGeometry(.048,.049,.32,8),new T.MeshLambertMaterial({color:0xff6a00}),points.length);
  poles.frustumCulled=bands.frustumCulled=caps.frustumCulled=false;
  poles.castShadow=true;
  scene.add(poles,bands,caps);
  const labels=new Map(), matrix=new T.Matrix4(), tint=new T.Color();
  function label(piste){
    if(labels.has(piste))return labels.get(piste);
    const canvas=document.createElement('canvas');
    canvas.width=512;canvas.height=96;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,512,96);
    ctx.fillStyle=colors[piste.level];ctx.fillRect(5,5,502,86);
    ctx.textAlign='center';ctx.fillStyle='white';ctx.font='58px Anton, sans-serif';
    ctx.fillText(piste.name.toUpperCase(),256,71,454);
    ctx.fillStyle='#ced6da';
    for(const x of [15,497])for(const y of [16,80]){
      ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();
    }
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    const mesh=new T.Mesh(new T.BoxGeometry(3.24,.62,.06),new T.MeshLambertMaterial({color:0x9caab2}));
    mesh.castShadow=true;
    const face=new T.Mesh(new T.PlaneGeometry(3.2,.6),new T.MeshLambertMaterial({map,emissiveMap:map,emissive:0x767676}));
    face.position.z=.031;
    mesh.add(face);
    scene.add(mesh);labels.set(piste,mesh);
    return mesh;
  }
  let cx=Infinity,cz=Infinity;
  return ({x,z})=>{
    if((x-cx)**2+(z-cz)**2<18**2)return;
    cx=x;cz=z;
    for(const tag of hotels)tag.visible=hypot(tag.position.x-x,tag.position.z-z)<450;
    let n=0, m=0;
    for(const mesh of labels.values())mesh.visible=false;
    for(const p of points){
      const d=(p.x-x)**2+(p.z-z)**2;
      if(d>390**2)continue;
      poles.setMatrixAt(n,matrix.makeTranslation(p.x,p.y+.95,p.z));
      poles.setColorAt(n,tint.set(colors[p.piste.level]));
      bands.setMatrixAt(n++,matrix.makeTranslation(p.x,p.y+1.5,p.z));
      if(p.right)caps.setMatrixAt(m++,matrix.makeTranslation(p.x,p.y+1.99,p.z));
      if(p.sign && d<135**2){
        const mesh=label(p.piste);
        mesh.position.set(p.x-.08*sin(p.yaw),p.y+2.28,p.z+.08*cos(p.yaw));
        mesh.rotation.y=-p.yaw;mesh.visible=true;
      }
    }
    poles.count=bands.count=n;caps.count=m;
    if(n)poles.instanceColor.needsUpdate=true;
    poles.instanceMatrix.needsUpdate=bands.instanceMatrix.needsUpdate=caps.instanceMatrix.needsUpdate=true;
  };
}

// The freestyle lines use individual quarter-metre grids. Follow the
// mapped bends with continuous ribbons for boardercross and fun slopes.
function parks(world,scene,noise,shade,shadeAt){
  const surface=alpineSnow(noise,shade);
  surface.polygonOffset=true;surface.polygonOffsetFactor=-1;surface.polygonOffsetUnits=-2;
  parkSigns(world,scene);
  const update=freestyleLines(world,scene,surface,shadeAt);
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
  }
  return update;
}

export function buildTerrain(world,scene,noise,light){
  const shade=snowShade(light), shadeAt=reliefShadows(world,light), models=makeScenery();
  shade.boots=new T.Vector4();
  const land=createLandscape(world,scene,models,shade,shadeAt);
  const lifts=buildLifts(world,scene,models), posts=markers(world,scene), venues=createVenues(world,scene);
  const tiles=new Map(), material=alpineSnow(noise,shade);
  material.addEventListener('dispose',()=>shade.map.dispose());
  const parkView=parks(world,scene,noise,shade,shadeAt);
  let ix,iz;
  function refresh(){
    const keep=new Set();
    for(let edge=0;edge<4;edge++){
      const key='sky'+ix+','+iz+','+edge;
      const geo=terrainTile(world,shadeAt,(ix+.5)*size,(iz+.5)*size,20,edge);
      const tile=new T.Mesh(geo,material);
      scene.add(tile);tiles.set(key,tile);keep.add(key);
    }
    for(let j=-rings;j<=rings;j++)for(let i=-rings;i<=rings;i++){
      const a=ix+i,b=iz+j, near=Math.max(Math.abs(i),Math.abs(j))<=1;
      const key=a+','+b+','+near;
      keep.add(key);
      if(tiles.has(key))continue;
      const tile=new T.Mesh(terrainTile(world,shadeAt,a*size,b*size,near?nearStep:20),material);
      tile.receiveShadow=near;
      scene.add(tile);
      tiles.set(key,tile);
    }
    for(const [key,tile] of tiles)if(!keep.has(key)){
      tile.geometry.dispose();scene.remove(tile);tiles.delete(key);
    }
  }
  function update(run){
    const a=floor(run.x/size),b=floor(run.z/size);
    if(a!==ix||b!==iz){ix=a;iz=b;refresh();}
    if(run.powder&&!run.air&&!run.ride)shade.boots.set(run.x,run.z,sin(run.yaw),-cos(run.yaw));
    else shade.boots.set(0,0,0,0);
    land(run);posts(run);lifts(run);venues(run);parkView(run);
  }
  update.driftAt=(x,z)=>{
    const a=floor(x/size),b=floor(z/size),tile=tiles.get(a+','+b+',true');
    return tile?driftHeight(tile.geometry.attributes.drift.array,(x-a*size)/nearStep,(z-b*size)/nearStep):0;
  };
  return update;
}
