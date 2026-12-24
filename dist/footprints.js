// All coordinates here are metres in the resort's x,z plane.
export function contains(points,x,z){
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [a,b]=points[i], [c,d]=points[j];
    if((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}

// A piste can have hundreds of edges and span kilometres. Bin just the
// edges a horizontal ray could cross, keeping the same half-open endpoints
// and arithmetic as contains() for samples that land exactly on a boundary.
export function areaTest(points){
  const rows=new Map();
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [a,b]=points[i], [c,d]=points[j];
    if(b===d)continue;
    const last=Math.ceil(Math.max(b,d)/20);
    for(let k=Math.floor(Math.min(b,d)/20);k<last;k++){
      if(!rows.has(k))rows.set(k,[]);
      rows.get(k).push(a,b,c-a,d);
    }
  }
  return (x,z)=>{
    const row=rows.get(Math.floor(z/20));
    if(!row)return false;
    let inside=false;
    for(let i=0;i<row.length;i+=4){
      const b=row[i+1], d=row[i+3];
      if((b>z)!==(d>z) && x<row[i+2]*(z-b)/(d-b)+row[i])inside=!inside;
    }
    return inside;
  };
}

function distance2(x,z,a,b,dx,dz){
  const u=x-a,v=z-b;
  const t=Math.max(0,Math.min(1,(u*dx+v*dz)/(dx*dx+dz*dz||1)));
  return (u-t*dx)**2+(v-t*dz)**2;
}

// Interior rings are open courtyards, including for collisions and spawning.
export function wallDistance(h,x,z){
  if(!h.detailed){
    const u=(x-h.x)*h.c-(z-h.z)*h.s, v=(x-h.x)*h.s+(z-h.z)*h.c;
    return Math.hypot(Math.max(0,Math.abs(u)-h.w),Math.max(0,Math.abs(v)-h.d));
  }
  if(contains(h.rings[0],x,z) && !h.rings.some((ring,i)=>i && contains(ring,x,z)))return 0;
  let best=Infinity;
  for(const ring of h.rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[j], [u,v]=ring[i];
    best=Math.min(best,distance2(x,z,a,b,u-a,v-b));
  }
  return Math.sqrt(best);
}

// First wall hit along a finite ray. Route clearance also checks each corner
// against the segment, since a line can pass close without crossing a wall.
export function firstWall(h,x,z,dx,dz,limit,clearance=0){
  let best=limit;
  for(const ring of h.rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[j], [u,v]=ring[i], ex=u-a, ez=v-b;
    if(clearance && distance2(a,b,x,z,dx*limit,dz*limit)<clearance**2)return 0;
    const det=dx*ez-dz*ex;
    if(!det)continue;
    const t=((a-x)*ez-(b-z)*ex)/det, s=((a-x)*dz-(b-z)*dx)/det;
    if(t>=0 && t<best && s>=0 && s<=1)best=t;
  }
  return best;
}

export function blocksLine(h,{x,z,dx,dz},clearance){
  return wallDistance(h,x,z)<clearance || wallDistance(h,x+dx,z+dz)<clearance ||
    firstWall(h,x,z,dx,dz,1,clearance)<1;
}
