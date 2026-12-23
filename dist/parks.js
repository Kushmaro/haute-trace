// The snow on top of the elevation model. Groomed pistes are packed down
// below the loose snow either side, with the groomer's low berm along the
// edge, and the real terrain parks get their shapes: table-top kickers in
// the snow parks, rollers and banked turns on the boardercross runs.
// Every shape is zero or higher, so the detailed park ribbon always sits on
// top of the coarser terrain tiles underneath it.
import { buildLines, lineHeight } from './park-lines.js';
import { crossShape } from './boardercross.js';
const {abs,exp,floor,hypot,sin,atan2,PI}=Math;
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const smooth=t=>t*t*(3-2*t);
const wrap=a=>atan2(sin(a),Math.cos(a));

export const SNOW={depth:.42,berm:.14};

// OpenStreetMap tags these as piste:type=snow_park; the names say which kind.
export function parkKind(piste){
  if(piste.fun)return 'fun';
  const name=piste.name||'';
  if(/border|boarder|cross/i.test(name))return 'cross';
  if(/park/i.test(name)&&!/rod[eé]o/i.test(name))return 'park';
  return null;
}

// Lengths and signed curvature (radians per metre) along each park line.
export function prepareParks(world){
  world.parks=[];
  for(const piste of world.pistes){
    const kind=parkKind(piste);
    if(!kind||piste.points.length<2)continue;
    const p=piste.points, at=[0];
    for(let i=1;i<p.length;i++)at.push(at[i-1]+hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]));
    const yaw=i=>atan2(p[i+1][0]-p[i][0],p[i][1]-p[i+1][1]);
    const bends=p.map((_,i)=>i&&i<p.length-1?wrap(yaw(i)-yaw(i-1))/Math.max(4,(at[i+1]-at[i-1])/2):0);
    Object.assign(piste,{park:kind,at,bends,length:at.at(-1)});
    world.parks.push(piste);
    if(piste.sources?.[0]==='way/367871544'){
      const {x,z,yaw}=parkPoint(piste,0);
      world.sparkEntrance={piste,x,z,dx:sin(yaw),dz:-Math.cos(yaw),start:-22,end:46,portal:parkPoint(piste,20)};
    }
  }
  world.parkAt=buildLines(world);
}

export function parkPoint(piste,along,across=0){
  const {at,points}=piste;
  let i=1;
  while(i<at.length-1&&at[i]<along)i++;
  const [x,z]=points[i-1],[a,b]=points[i],yaw=atan2(a-x,z-b),s=along-at[i-1];
  return {x:x+s*sin(yaw)+across*Math.cos(yaw),z:z-s*Math.cos(yaw)+across*sin(yaw),yaw};
}

function bendAt(piste,along){
  const {at,bends}=piste;
  let i=1;
  while(i<at.length-1&&at[i]<along)i++;
  const t=clamp((along-at[i-1])/Math.max(1e-6,at[i]-at[i-1]),0,1);
  return bends[i-1]+(bends[i]-bends[i-1])*t;
}

// A table-top: a take-off that steepens to the lip, a flat deck, then the landing.
export function kicker(s,size){
  const ramp=3.2*size, deck=2.5+1.5*size, land=size/.42;
  if(s<0||s>ramp+deck+land)return 0;
  if(s<ramp)return size*(s/ramp)**1.7;
  if(s<ramp+deck)return size;
  return size*(1-(s-ramp-deck)/land);
}

// Height of the park features above the groomed piste at a point on it.
export function parkShape(piste,along,across){
  const w=piste.width, side=abs(across);
  const inside=smooth(clamp((w-side)/3,0,1));
  if(piste.park==='park'){
    // The mapped ways connect the lift, entrance and freestyle lines.
    if(piste.sources)return 0;
    // Kickers down the middle every 48 m, small, medium and large in turn.
    const k=floor((along-25)/48), s=along-25-k*48;
    if(k<0||along>piste.length-30)return 0;
    const lane=smooth(clamp((4.5-side)/1.5,0,1));
    return kicker(s,[1.1,1.6,2.1][k%3])*lane*inside;
  }
  if(piste.park==='fun'){
    // Fun slope: runs of whoops where the slope says, and every bend banked.
    let h=0;
    for(const [a,b] of piste.fun.whoops||[])if(along>a&&along<b)h=.42*sin(PI*(along-a)/4.5)**2;
    h*=smooth(clamp((w-side)/2,0,1));
    const bend=bendAt(piste,along), out=-across*Math.sign(bend);
    if(out>0)h+=clamp(abs(bend)*22,0,1)*1.3*clamp(out/w,0,1)**1.4*clamp((w+2-side)/2,0,1);
    return h;
  }
  const course=crossShape(piste,along,across,bendAt(piste,along));
  if(course!==null)return course;
  // Generic boardercross for courses without a mapped layout.
  let h=0;
  const k=floor((along-20)/70), s=along-20-k*70;
  if(k>=0&&along<piste.length-20){
    if(s<27)h=.6*sin(PI*s/9)**2;
    else if(s>=33)h=kicker(s-33,.9);
  }
  h*=inside;
  const bend=bendAt(piste,along), out=-across*Math.sign(bend);
  if(out>0){
    const bank=clamp(abs(bend)*28,0,1)*1.5*clamp(out/w,0,1)**1.5;
    h+=bank*clamp((w+2-side)/2,0,1);
  }
  return h;
}

// Install world.snow (loose snow above the elevation model) and world.surface
// (what you actually ride on: elevation, snow and park shapes).
export function snowLayer(world){
  const {depth,berm}=SNOW;
  const entry=world.sparkEntrance;
  function layer(x,z,shapes){
    const lane=world.parkAt(x,z);
    if(lane)return shapes?lineHeight(lane.line,lane.s,lane.u,world.ground(x,z)):0;
    // Bank snow against the downhill side of the SPARK tunnel so the
    // passage is level across the skis on the steep traverse.
    if(shapes&&entry){
      const {x:a,z:b,dx,dz,start,end}=entry;
      const s=(x-a)*dx+(z-b)*dz, u=(z-b)*dx-(x-a)*dz;
      if(s>start&&s<end&&u>-15&&u<5){
        const fill=world.ground(x-(5-u)*dz,z+(5-u)*dx)-world.ground(x,z);
        const reach=smooth(clamp((s-start)/20,0,1))*smooth(clamp((end-s)/20,0,1));
        return Math.max(0,fill)*reach*smooth(clamp((u+15)/10,0,1));
      }
    }
    const area=world.area(x,z);
    if(area?.name==='Snow Park')return 0;
    const path=world.nearest(x,z,24);
    if(path&&path.piste.surface!=='backcountry'){
      const d=path.distance-path.piste.width;
      if(d<4){
        let y=depth*smooth(clamp((d+1)/5,0,1))+(d>-2?berm*exp(-(((d-.6)/.9)**2)):0);
        if(shapes&&path.piste.park){
          const across=(x-path.x)*Math.cos(path.yaw)+(z-path.z)*sin(path.yaw);
          y+=parkShape(path.piste,path.along,across);
        }
        return y;
      }
    }
    if(area||world.houseAt?.(x,z,5))return 0;
    return depth;
  }
  world.snow=(x,z)=>layer(x,z,false);
  world.surface=(x,z)=>world.ground(x,z)+layer(x,z,true);
}
