import * as T from './vendor/three.module.js';
import { grain } from './snow-conditions.js';
import { tileSize } from './terrain-features.js';

const {abs,min,max,floor,round,sin,cos}=Math;
const {smoothstep}=T.MathUtils;
const cell=4, side=tileSize/cell, reach=3.96, footprint=1.54;

// Build a small lookup only when a track actually reaches a subdivided
// cell. Keep its original vertex indices while the inset hides those faces.
export function snowGrid(tile,slot){
  const offsets=tile.userData.faceOffsets;
  if(!offsets||offsets[slot+1]-offsets[slot]===6)return;
  const grids=tile.userData.snowGrids??=new Map();
  if(grids.has(slot))return grids.get(slot);
  const {position}=tile.attributes,indices=tile.index.array;
  const div=Math.sqrt((offsets[slot+1]-offsets[slot])/6),width=div+1;
  const grid=new Uint32Array(width**2);
  const x=position.getX(0)+slot%side*cell,z=position.getZ(0)+floor(slot/side)*cell;
  for(let i=offsets[slot];i<offsets[slot+1];i++){
    const k=indices[i],u=(position.getX(k)-x)*div/cell,v=(position.getZ(k)-z)*div/cell;
    grid[u+width*v]=k;
  }
  grids.set(slot,grid);
  return grid;
}

// Replace a touched cell with finer triangles. Inherit all attributes
// across the original diagonals, including the hidden drift and groomer
// coordinates used by the mountain shader.
function inset(scene,material,n){
  const stride=n+1, verts=stride**2, geo=new T.BufferGeometry();
  const index=new Uint16Array(n*n*6);
  for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k+=6){
    const q=i+j*stride;
    index.set([q,q+stride,q+1,q+1,q+stride,q+stride+1],k);
  }
  geo.setIndex(new T.BufferAttribute(index,1));
  const mesh=new T.Mesh(geo,material);
  mesh.frustumCulled=mesh.visible=false;
  mesh.receiveShadow=true;
  scene.add(mesh);
  const elevation=new Float32Array(verts),tint=new Float32Array(3*verts),base=new Float32Array(3*verts);
  const displaced=new Uint8Array(verts);
  let source,start,faces;
  function swap(){
    const idx=source.index;
    if(mesh.visible)idx.array.set(faces,start);
    else idx.array.fill(faces[0],start,start+faces.length);
    idx.addUpdateRange(start,faces.length);
    idx.needsUpdate=true;
    mesh.visible=!mesh.visible;
  }
  const patch={
    leave:swap,
    enter(tile,x,z){
      source=tile;
      displaced.fill(0);
      const {position}=tile.attributes;
      const slot=(x-position.getX(0))/cell+(z-position.getZ(0))/cell*side;
      // Landforms split a four-metre cell into either 2 m or 1 m faces.
      const offsets=tile.userData.faceOffsets;
      start=offsets?offsets[slot]:slot*6;
      faces=tile.index.array.slice(start,offsets?offsets[slot+1]:start+6);
      const grid=snowGrid(tile,slot)||[faces[0],faces[2],faces[1],faces[5]];
      const width=Math.sqrt(grid.length),div=width-1;
      for(const [name,attr] of Object.entries(tile.attributes)){
        const w=attr.itemSize, src=attr.array;
        if(!geo.attributes[name]){
          const a=new T.BufferAttribute(new Float32Array(verts*w),w);
          if(['position','normal','color'].includes(name))a.setUsage(T.DynamicDrawUsage);
          geo.setAttribute(name,a);
        }
        const dst=geo.attributes[name].array;
        for(let j=0,q=0;j<=n;j++)for(let i=0;i<=n;i++){
          const u=i*div/n,v=j*div/n, ix=min(div-1,floor(u)),iz=min(div-1,floor(v));
          const dx=u-ix,dz=v-iz,upper=dx+dz>1,k=ix+iz*width;
          const a=grid[upper?k+width+1:k]*w,b=grid[k+1]*w,c=grid[k+width]*w;
          const wb=upper?1-dz:dx,wc=upper?1-dx:dz;
          for(let t=0;t<w;t++)dst[q++]=src[a+t]*(1-wb-wc)+src[b+t]*wb+src[c+t]*wc;
        }
        geo.attributes[name].needsUpdate=true;
      }
      const attrs=geo.attributes;
      geo.boundingSphere=null;
      for(let i=0;i<verts;i++)elevation[i]=attrs.position.getY(i);
      tint.set(attrs.color.array);
      base.set(attrs.normal.array);
      swap();
    },
    shape(depth,k,row){
      const {position,normal,color}=geo.attributes;
      const slope=n/(2*cell);
      for(let j=0,q=0;j<=n;j++,k+=row){
        for(let i=0;i<=n;i++,q++){
          const p=k+i,d=depth[p],b=q*3;
          const dx=(depth[p-1]-depth[p+1])*slope;
          const dz=(depth[p-row]-depth[p+row])*slope;
          // A narrow cut moves only a few vertices in each 4 m cell.
          // Revisit old marks once so the bank returns to its original shape.
          const moved=!!(d||dx||dz);
          if(!moved&&!displaced[q])continue;
          displaced[q]=moved;
          const shade=min(1,max(-.21,-d*3.5)+.1*smoothstep(-d,.004,.018));
          position.setY(q,elevation[q]+d);
          normal.setXYZ(q,base[b]+base[b+1]*dx,base[b+1],base[b+2]+base[b+1]*dz);
          color.setXYZ(q,tint[b]*(1-.58*shade),tint[b+1]*(1-.41*shade),tint[b+2]*(1-.21*shade));
        }
      }
      position.needsUpdate=normal.needsUpdate=color.needsUpdate=true;
    }
  };
  return patch;
}

// The surveyed surface still drives the simulation. A short continuous
// strip around the bindings displaces the visible surface under load.
// All cells share samples at their edges and a one-sample normal border.
export function snowRelief(scene,material,tileAt,small){
  const n=small?32:64, density=n/cell, row=n*3+3;
  const before=new Float32Array(2*n*n), depth=new Float32Array(row*row), touched=new Uint8Array(9);
  const active=new Map(), spare=[], history=[], cells=new Map();
  let ride,session,last,left,top,lastX,lastZ,lastWave,cut=0;

  // Store signed displacement only in cut cells. Save the previous values
  // at changed samples so undoing a tight turn never replays earlier laps.
  function pressCell(p,x,z,parts){
    const key=x+','+z;
    let c=cells.get(key),count=0;
    const u=(p.x-x)*density,v=(p.z-z)*density;
    const r=density*footprint;
    const i0=max(0,Math.ceil(u-r)),j0=max(0,Math.ceil(v-r));
    const i1=min(n-1,u+r),j1=min(n-1,v+r);
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const dx=(i-u)/density,dz=(j-v)/density;
      const along=p.fx*dx+p.fz*dz;
      if(abs(along)>.8)continue;
      const cross=p.fx*dz-p.fz*dx+p.shift;
      const gap=p.board?abs(cross):abs(abs(cross)-.13);
      const edge=p.outside*cross>0||(!p.outside&&p.powder>0);
      const shoulder=min(.63,p.width*(edge?1+p.load*.48:1-p.load*.26));
      if(gap>p.half+shoulder*1.35)continue;
      const weight=p.depth*(1-smoothstep(abs(along),.39,.8));
      const k=i+j*n,old=c?c.height[k]:0;
      let value;
      if(gap<p.half){
        value=-weight*(1-smoothstep(gap/p.half,.34+.14*p.powder,1));
        if(value>=old)continue;
      }else{
        if(old<0)continue;
        const X=p.x+dx,Z=p.z+dz;
        // The pushed-up lip shears into small plates. Displace their
        // crests as well as their tops so the bank breaks irregularly.
        const slab=grain(X*4.4,Z*4.4),lumps=grain(X*11,Z*11);
        const a=(gap-p.half)/shoulder;
        const crest=.28+slab*.24+lumps*.15;
        const bulk=smoothstep(a,0,crest)*(1-smoothstep(a,crest,.92+.42*slab));
        const spill=smoothstep(a,.47,.8)*(1-smoothstep(a,.8,1.35))*smoothstep(lumps,.025,.4);
        const block=bulk*(1+.97*slab+.41*lumps)+.46*spill;
        const pile=.26+(edge?.29:-.14)*p.load+p.powder*(.11+(edge?.16:0)*p.load);
        value=min(weight,.26)*block*pile;
        if(value<=old)continue;
      }
      if(!c){
        c={key,height:new Float32Array(n*n),refs:0};
        cells.set(key,c);
      }
      before[count++]=k;before[count++]=old;
      c.height[k]=value;
    }
    if(count){
      c.refs++;
      parts.push({c,delta:before.slice(0,count)});
    }
  }
  function press(p){
    const parts=[];
    for(let z=floor((p.z-footprint)/cell)*cell;z<=p.z+footprint;z+=cell)
      for(let x=floor((p.x-footprint)/cell)*cell;x<=p.x+footprint;x+=cell)
        pressCell(p,x,z,parts);
    if(parts.length)history.push({time:p.time,shift:p.shift,parts});
  }
  function release(record,undo){
    for(const {c,delta} of record.parts){
      if(!--c.refs)cells.delete(c.key);
      else if(undo)for(let i=0;i<delta.length;i+=2)c.height[delta[i]]=delta[i+1];
    }
  }
  // Taper only the displayed height at the transition to distant,
  // lighter track strips, retaining the pressure under the moving lens.
  function taper(x,z,bow){
    touched.fill(0);depth.fill(0);
    for(let v=0;v<3;v++)for(let u=0;u<3;u++){
      const a=left+u*cell,b=top+v*cell,c=cells.get(a+','+b);
      if(!c)continue;
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const d=c.height[i+j*n];
        if(!d)continue;
        const dx=a+i/density-x,dz=b+j/density-z;
        const k=1+u*n+i+(1+v*n+j)*row;
        depth[k]=d*(1-smoothstep(dx*dx+dz*dz,7,reach*reach));
        // A travelling swell builds beside the shovel, then falls back
        // into the deposited banks. It never writes into the cut history.
        if(bow&&d>0&&dx*dx+dz*dz<1.6){
          const along=dx*bow.fx+dz*bow.fz;
          const crest=.37-.62*abs(bow.fx*dz-bow.fz*dx);
          depth[k]+=min(.13,d)*bow.wave*(1-smoothstep(abs(along-crest),.03,.56));
        }
        if(!depth[k])continue;
        touched[u+3*v]=1;
        // Both cells use each displaced boundary point.
        if(u&&!i)touched[u-1+3*v]=1;
        if(v&&!j)touched[u+3*(v-1)]=1;
        if(u&&v&&!i&&!j)touched[u-1+3*(v-1)]=1;
      }
    }
  }
  return {
    radius:reach,
    update(run){
      const {x,z,time,board}=run;
      const start=history.at(-1);
      if(ride!==run||session!==run.snowSession){
        history.length=0;last=null;cells.clear();
        ride=run;session=run.snowSession;
      }
      while(history.length&&history.at(-1).time>time){
        release(history.pop(),true);last=null;
      }
      const loose=run.snow?.loose||0;
      let bow;
      if(!run.rewinding&&!run.air&&!run.ride&&!run.rail&&!run.crash&&!run.piste?.park&&
        (run.speed>1.5||run.powder||loose>.4)){
        const slip=run.slip||0,edge=run.edge||0;
        const load=min(1,abs(edge)+abs(slip)*2+.8*(run.landing||0));
        const firm=run.snow?.firm||0;
        // A tipped board leaves a narrow incision on the packed run.
        // As cover deepens, its whole base ploughs a wider trough.
        const packed=(.006+load*.019)*(1-.77*firm)+loose*(.019+.039*load);
        const squash=min(.38,max((run.sink||0)*(run.powder?.94:.86),run.powder?0:packed));
        const powder=run.powder?smoothstep(squash,.015,.14):0;
        const soft=smoothstep(squash,.018,.087);
        const narrow=(1-soft)*min(1,abs(edge))*(1-smoothstep(abs(slip),.06,.53));
        const yaw=run.yaw+Math.PI*2*(run.butterSpin||0);
        const outside=-Math.sign(abs(slip)>.045?slip:edge);
        const scour=powder*min(1,abs(slip)*2.7+.66*(run.landing||0));
        const head={x,z,time,board,load,fx:sin(yaw),fz:-cos(yaw),depth:squash,outside,powder,
          shift:board?outside*(load*.041+.062*narrow):0,
          half:(board?.154+.024*soft+.085*scour-(small?.04:.066)*narrow:.067+.035*soft)+squash*(board?.3:.13),
          width:(board?.13+.085*soft:.079+.043*soft)+squash*(board?.78:.4)+.06*scour};
        if(powder&&run.speed>2){
          head.wave=powder*smoothstep(run.speed,2,12)*(.45+.5*load);
          bow=head;
        }
        const distance=last?Math.hypot(x-last.x,z-last.z):0;
        if(!last||distance>.15||abs(head.depth-last.depth)>.015){
          // Full-pressure cells cover the 15 s practice window. The
          // lightweight track and wear layers retain the longer trail.
          while(history.length&&(history[0].time<time-16||history.length>4096)){
            release(history.shift(),false);
          }
          if(distance>.3&&distance<3){
            for(let i=1,n=Math.ceil(distance/.3);i<n;i++){
              press({...head,x:last.x+(x-last.x)*i/n,z:last.z+(z-last.z)*i/n});
            }
          }
          press(head);
          last=head;
        }
      }else last=null;
      if(!history.length&&!active.size)return 0;
      if(start===history.at(-1)&&lastX===x&&lastZ===z&&lastWave===bow?.wave)return cut;
      lastX=x;lastZ=z;lastWave=bow?.wave;
      left=floor(x/cell)*cell-cell;
      top=floor(z/cell)*cell-cell;
      taper(x,z,bow);
      for(const [key,patch] of active){
        const i=(patch.x-left)/cell,j=(patch.z-top)/cell;
        if(i>=0&&i<3&&j>=0&&j<3&&touched[i+j*3])continue;
        patch.leave();active.delete(key);spare.push(patch);
      }
      for(let k=0;k<9;k++)if(touched[k]){
        const i=k%3,j=floor(k/3);
        const a=left+i*cell,b=top+j*cell,key=a+','+b;
        let patch=active.get(key);
        if(!patch){
          const tile=tileAt(a,b);
          if(!tile)continue;
          patch=spare.pop()||inset(scene,material,n);
          patch.x=a;patch.z=b;
          patch.enter(tile,a,b);
          active.set(key,patch);
        }
        patch.shape(depth,i*n+1+(j*n+1)*row,row);
      }
      const k=1+round((x-left)*density)+(1+round((z-top)*density))*row;
      // Sample the loaded board edge or both ski bases, never the raised
      // ridge between the skis. A full hard-snow carve tips onto one edge.
      const offset=board?((last||history.at(-1))?.shift||0):.13;
      const q=round(cos(run.yaw)*offset*density)+round(sin(run.yaw)*offset*density)*row;
      cut=max(0,board?-depth[k-q]:-.5*(depth[k-q]+depth[k+q]));
      return cut;
    }
  };
}
