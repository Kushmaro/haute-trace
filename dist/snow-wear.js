import * as T from './vendor/three.module.js';

// Each passage crushes some of the flutes and packs the loose surface.
// The fine groove lives in snow-contact. This coarser layer builds up under
// crossing lines, including other skiers, without changing simulation grip.
const span=96, size=256, scale=size/span, capacity=16384;
export function snowWear(){
  // The final 64 rows carry a short-lived 16 m shadow patch. Sampling
  // the existing atlas keeps spray off the terrain's texture-unit budget.
  const patch=64, data=new Uint8Array(size*(size+patch)), loads=new Uint32Array(size*size);
  const map=new T.DataTexture(data,size,size+patch,T.RedFormat);
  map.magFilter=map.minFilter=T.LinearFilter;
  const origin=new T.Vector2(), mist=new T.Vector2(), history=new Float64Array(capacity*5);
  let first=0,last=0,ride,session,shadows=false;
  function draw(i,sign=1,rebuild=false){
    const u=(history[i]-origin.x)*scale-.5, v=(history[i+1]-origin.y)*scale-.5;
    const r=history[i+2], gain=history[i+3];
    const left=Math.max(0,Math.ceil(u-r)),right=Math.min(size-1,u+r);
    const top=Math.max(0,Math.ceil(v-r)),bottom=Math.min(size-1,v+r);
    if(left>right||top>bottom)return;
    if(!rebuild)map.needsUpdate=true;
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      const falloff=1-((x-u)**2+(y-v)**2)/(r*r);
      if(falloff>0){
        const k=x+y*size;
        // Keep the full pressure even after saturation for exact undo.
        loads[k]+=sign*Math.round(gain*falloff*falloff);
        data[k]=Math.min(255,loads[k]);
      }
    }
  }
  return {
    map,origin,mist,
    shadow(x,z,radius,opacity){
      const u=(x-mist.x)*4-.5,v=(z-mist.y)*4-.5,r=radius*4;
      const left=Math.max(1,Math.ceil(u-r)),right=Math.min(patch-2,u+r);
      const top=Math.max(1,Math.ceil(v-r)),bottom=Math.min(patch-2,v+r);
      if(left>right||top>bottom)return;
      if(!shadows){
        map.needsUpdate=true;
        shadows=true;
      }
      for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
        const d=1-((u-i)**2+(v-j)**2)/(r*r);
        const k=i+(size+j)*size;
        if(d>0)data[k]+=Math.round((255-data[k])*opacity*d*d);
      }
    },
    stamp(x,z,width,pressure,time){
      const i=last++%capacity*5;
      if(last-first>capacity){draw(i,-1);first++;}
      history[i]=x;history[i+1]=z;
      history[i+2]=(.53+width)*scale;
      history[i+3]=29+52*pressure;
      history[i+4]=time;
      draw(i);
    },
    update(run){
      mist.set(Math.round(run.x*4)/4-8,Math.round(run.z*4)/4-8);
      if(shadows){
        data.fill(0,size*size);
        map.needsUpdate=true;
        shadows=false;
      }
      const restart=ride!==run||session!==run.snowSession;
      if(restart){
        first=last=0;
        ride=run;session=run.snowSession;
      }
      while(last>first&&history[(last-1)%capacity*5+4]>run.time){
        draw(--last%capacity*5,-1);
      }
      if(!restart&&Math.abs(run.x-origin.x-span/2)<12&&Math.abs(run.z-origin.y-span/2)<12)return;
      // Rebuild only on rewind or when we leave the middle 24 m. Snap to
      // whole texels so a run's imprints remain fixed across every recenter.
      origin.set(Math.round(run.x*scale)/scale-span/2,Math.round(run.z*scale)/scale-span/2);
      data.fill(0);loads.fill(0);
      for(let j=first;j<last;j++)draw(j%capacity*5,1,true);
      map.needsUpdate=true;
    }
  };
}
