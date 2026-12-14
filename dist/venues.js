// Mountain restaurants and après-ski bars from OpenStreetMap (VENUES.md).
// Most sit in a building IGN already maps; the few without one get a chalet.
// Each gets a sign, and a terrace on the side facing down the slope when that
// side is clear of pistes, lifts, water and other buildings.
const {hypot,cos,sin,atan2,abs,max,PI}=Math;

export const REACH=12;            // metres from a building's walls to count as its venue
export const TERRACE={w:10,d:6};  // terrace size in metres, along and out from the wall

// A venue whose building is missing, or was cleared off a piste or lift
// station, gets a 12 × 9 m chalet on the nearest clear spot within 120 m.
// `blocked` covers pistes, lifts and water; houses are checked through world.
export function chalets(world,venues,blocked){
  const out=[], W=6, D=4.5;
  for(const [x,z] of venues){
    if(world.houses.some(h=>wallDistance(h,x,z)<REACH))continue;
    if(out.some(([a,b])=>hypot(x-a,z-b)<25))continue;
    found:for(let r=0;r<=120;r+=7)for(let k=0;k<(r?Math.ceil(r/2):1);k++){
      const t=k/(r?Math.ceil(r/2):1)*2*PI, a=x+r*cos(t), b=z+r*sin(t);
      const fall=atan2(world.ground(a-6,b)-world.ground(a+6,b),world.ground(a,b-6)-world.ground(a,b+6));
      const angle=((PI/2-fall)%PI+PI)%PI, c=cos(angle), s=sin(angle);
      const corners=[-1,0,1].flatMap(i=>[-1,0,1].map(j=>[a+c*W*i+s*D*j,b-s*W*i+c*D*j]));
      if(corners.some(([u,v])=>blocked(u,v)||world.houseAt(u,v,2)))continue;
      if(out.some(([u,v])=>hypot(a-u,b-v)<20))continue;
      out.push([Math.round(a*10)/10,Math.round(b*10)/10,W*2,D*2,angle,7,true]);
      break found;
    }
  }
  return out;
}

// Distance from a point to a house's walls, in the frame world.houseAt uses.
export function wallDistance(h,x,z){
  const u=(x-h.x)*h.c-(z-h.z)*h.s, v=(x-h.x)*h.s+(z-h.z)*h.c;
  return hypot(max(0,abs(u)-h.w),max(0,abs(v)-h.d));
}

export function placeVenues(world,rows=[]){
  const out=[], taken=new Set();   // one sign and terrace per building
  for(const [x,z,kind,name] of rows){
    // Its own building, else the chalet made for it (or for a neighbour).
    let house=null,best=Infinity;
    for(const h of world.houses){
      if(abs(h.x-x)>130||abs(h.z-z)>130||taken.has(h))continue;
      const d=wallDistance(h,x,z);
      if(d<best && (d<REACH||h.venue)){best=d;house=h;}
    }
    if(!house)continue;      // no clear spot near it: keep the runs open
    taken.add(house);
    const venue={x:house.x,z:house.z,kind,name,house,terrace:null,mapped:[x,z]};
    venue.y=world.ground(house.x,house.z);
    // The four walls, downhill first. Local u runs along (c,-s), v along (s,c).
    const g=[world.ground(house.x-6,house.z)-world.ground(house.x+6,house.z),
      world.ground(house.x,house.z-6)-world.ground(house.x,house.z+6)];
    const sides=[[house.c,-house.s,house.w,house.d],[-house.c,house.s,house.w,house.d],
      [house.s,house.c,house.d,house.w],[-house.s,-house.c,house.d,house.w]]
      .sort((a,b)=>(b[0]*g[0]+b[1]*g[1])-(a[0]*g[0]+a[1]*g[1]));
    for(const [ux,uz,out_,along] of sides){
      const reach=out_+TERRACE.d/2+.6, cx=house.x+ux*reach, cz=house.z+uz*reach;
      const half=Math.min(TERRACE.w,along*2)/2, px=-uz, pz=ux;
      const probes=[[0,0],[half,0],[-half,0],[0,TERRACE.d/2],[half,TERRACE.d/2],[-half,TERRACE.d/2]]
        .map(([a,b])=>[cx+px*a+ux*b,cz+pz*a+uz*b]);
      if(probes.some(([a,b])=>world.cleared(a,b)||world.obstacle?.(a,b)))continue;
      // Flat enough for a deck: under 2.5 m of fall across it.
      const heights=probes.map(([a,b])=>world.ground(a,b));
      if(max(...heights)-Math.min(...heights)>2.5)continue;
      // yaw turns local +z (the terrace front) to face out from the wall.
      venue.terrace={x:cx,z:cz,y:max(...heights),yaw:atan2(ux,uz),width:half*2,out:[ux,uz]};
      break;
    }
    out.push(venue);
  }
  return out;
}

// 0 to 1: how loud the nearest après-ski music is where the rider stands.
export function partyLevel(world,x,z){
  let level=0;
  for(const v of world.venues||[]){
    if(v.kind!=='party')continue;
    const d=Math.hypot(v.x-x,v.z-z);
    if(d<240)level=Math.max(level,(1-d/240)**2);
  }
  return level;
}
