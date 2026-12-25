import { lightMap } from './relief-map.js';
import { RiderMotion } from './freestyle.js';
import { boardTurn, unwindButter } from './snowboard.js';
import { snowAt } from './snow-conditions.js';
import { railAt, lockRail, rideRail } from './grind.js';
import { clamp } from './course.js';
import { prepareLifts } from './lifts.js';
import { chalets, placeVenues, venueRows } from './venues.js';
import { areaTest, wallDistance, firstWall, blocksLine } from './footprints.js';
import { slopeTraffic } from './traffic.js';
import { parkPoint, prepareParks, snowLayer } from './parks.js';
import { addFunSlopes } from './funslopes.js';
import { naturalTerrain } from './terrain-features.js';

export const resorts={
  tignes:{name:'Tignes', first:'Double M'},
  'val-disere':{name:'Val d’Isère', first:'Olympique', network:'tignes'},
  'les-arcs':{name:'Les Arcs', first:'Aiguille Rouge', forest:true}
};
// The display boundary follows the Tovière–Fresse ridge. Both sides share
// the same terrain, lift indices and multiplayer room.
export function areaAt(id,x,z){
  if(id==='tignes'&&z>-1800&&x>1600+clamp((z-500)*.28,0,430))return 'val-disere';
  return id;
}
export const areaStart=(world,id)=>id==='val-disere'?world.lifts.find(l=>l.name===resorts[id].first):world.start;
const loaded=new Map();

// Fractional tree cover in 20 m cells. Centre texels between the elevation
// samples so grove placement agrees with the distant canopy in the shader.
export function treeSurvey(buffer,width){
  if(!buffer||buffer.byteLength*4!==width*900)return;
  const bits=new Uint8Array(buffer),pixels=new Uint8Array(width*900);
  for(let i=0;i<pixels.length;i++)pixels[i]=85*((bits[i>>2]>>((i&3)*2))&3);
  function treeCover(x,z){
    const u=clamp(x/20+449.5,0,width-1), v=clamp(z/20+449.5,0,899);
    const i=Math.min(width-2,Math.floor(u)),j=Math.min(898,Math.floor(v)),a=u-i,b=v-j,k=i+j*width;
    return ((pixels[k]*(1-a)+pixels[k+1]*a)*(1-b)
      +(pixels[k+width]*(1-a)+pixels[k+width+1]*a)*b)/255;
  }
  treeCover.pixels=pixels;
  return treeCover;
}

export async function loadResort(id) {
  id=resorts[id]?.network||id;
  if(!loaded.has(id)) {
    const read=async (file,type='json')=>{
      const response=await fetch('./data/'+file);
      if(!response.ok) throw Error('Map unavailable');
      return response[type]();
    };
    loaded.set(id, Promise.all([read(id+'.json'),read(id+'-elevation.bin','arrayBuffer'),
      read(id+'-buildings.json'),read('lakes.json'),read(id+'-venues.json').catch(()=>[]),read(id+'-lift-details.json').catch(()=>({})),
      read(id+'-woodland.bin','arrayBuffer').catch(()=>null),read('off-piste.json').catch(()=>({})),
      lightMap(id).catch(()=>null)])
      .then(([data,grid,buildings,lakes,venues,details,cover,tracks,hillLight])=>{
        const heights=new Int16Array(grid);
        const treeCover=treeSurvey(cover,heights.length/901-1);
        return makeResort(id,{...data,lifts:withDetails(data.lifts,details),buildings,lakes:lakes[id],venues,treeCover,hillLight,offPiste:tracks[id]},heights);
      })
      .catch(error=>{loaded.delete(id);throw error;}));
  }
  return loaded.get(id);
}

// Seats, bubbles and grips from OpenStreetMap (tools/lift_details.py), keyed by the lift's way.
export function withDetails(lifts,details){
  return lifts.map(lift=>Object.assign({},...(lift.sources||[]).map(s=>details[s]||{}),lift));
}

const {sin,cos,hypot,floor,atan2,abs,exp,min,PI}=Math;
const wrap=a=>atan2(sin(a),cos(a));
const cell=(x,z)=>floor(x/80)+512*floor(z/80);
const outside=(world,x,z)=>x< -8900||x>world.east-100||abs(z)>8900;
// Riders join a lift a few metres behind and beside its base.
function queue({points:[[x,z],[a,b]]}){
  const yaw=atan2(a-x,z-b);
  return [x-18*sin(yaw)+2.8*cos(yaw),z+18*cos(yaw)+2.8*sin(yaw),yaw];
}

// Intersect the mapped shorelines with 10 m rows once. Both scenery and the
// terrain mesh can then sample the same shoreline without testing polygons.
function waterMask(lakes){
  const mask=new Uint8Array(1801*1801);
  for(const {points} of lakes){
    const rows=points.map(p=>p[1]/10);
    const end=Math.min(901,Math.max(...rows));
    for(let j=Math.max(-900,Math.ceil(Math.min(...rows)));j<end;j++){
      const cross=[];
      for(let i=0,k=points.length-1;i<points.length;k=i++){
        if((rows[i]>j)===(rows[k]>j))continue;
        const x=points[i][0]+(points[k][0]-points[i][0])*(j-rows[i])/(rows[k]-rows[i]);
        cross.push(Math.ceil(x/10));
      }
      cross.sort((a,b)=>a-b);
      const row=(j+900)*1801+900;
      for(let k=0;k<cross.length;k+=2)mask.fill(1,row+Math.max(-900,cross[k]),row+Math.min(901,cross[k+1]));
    }
  }
  return (x,z)=>abs(x)<=9000&&abs(z)<=9000&&mask[(900+Math.round(z/10))*1801+900+Math.round(x/10)];
}

export function makeResort(id,data,heights) {
  addFunSlopes(id,data);
  const world={id,buildings:[],lakes:[],...resorts[id],...data,venues:[],free:true};
  world.water=waterMask(world.lakes);
  world.start=data.pistes.find(p=>p.name===world.first);
  // A map trace gives a starting view without creating a groomed corridor or traffic.
  for(const route of world.offPiste||[]){
    const [[x,z],[a,b]]=route.points;
    route.view={x,z,yaw:atan2(a-x,z-b)};
  }
  // Grid origin is 9 km northwest of the projection centre. Rows point south.
  const columns=world.columns=heights.length/901;
  world.east=(columns-1)*20-9000;
  world.ground=(x,z)=>{
    const u=clamp(x/20+450,0,columns-1), v=clamp(z/20+450,0,900);
    const i=Math.min(columns-2,floor(u)), j=Math.min(899,floor(v)), k=j*columns+i;
    const a=heights[k]+(heights[k+1]-heights[k])*(u-i);
    const b=heights[k+columns]+(heights[k+columns+1]-heights[k+columns])*(u-i);
    return a+(b-a)*(v-j);
  };

  prepareLifts(world);
  // Expand each cell by the widest groomed corridor so nearby queries need one lookup.
  const paths=new Map(), cables=new Map(), polygons=new Map(), segments=[];
  function insert(grid,item,x0,z0,x1,z1){
    for(let i=floor(x0/80);i<=floor(x1/80);i++) for(let j=floor(z0/80);j<=floor(z1/80);j++){
      const key=i+512*j;
      if(!grid.has(key)) grid.set(key,[]);
      grid.get(key).push(item);
    }
  }
  for(const area of data.areas){
    const xs=area.points.map(p=>p[0]), zs=area.points.map(p=>p[1]);
    const box=[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
    insert(polygons,{area,test:areaTest(area.points)},...box);
  }
  for(const line of [...data.pistes,...data.lifts]){
    if(line.underground)continue;
    const {points,type,level}=line;
    if(!type) line.width=line.track||({novice:19,easy:17,intermediate:15,freeride:6})[level]||12;
    let along=0;
    for(let i=1;i<points.length;i++){
      if(i>line.portalIndex)break;
      const [x,z]=points[i-1],[a,b]=points[i], dx=a-x, dz=b-z, len2=dx*dx+dz*dz;
      if(!len2)continue;
      const segment={x,z,dx,dz,len2,along,piste:line,yaw:atan2(dx,-dz)};
      along+=Math.sqrt(len2);
      if(!type)segments.push(segment);
      insert(type?cables:paths,segment,Math.min(x,a)-32,Math.min(z,b)-32,Math.max(x,a)+32,Math.max(z,b)+32);
    }
  }
  function nearest(lines,x,z,limit){
    let best=null, dist=limit*limit;
    if(!lines)return null;
    for(const s of lines){
      const t=clamp(((x-s.x)*s.dx+(z-s.z)*s.dz)/s.len2,0,1);
      const a=s.x+t*s.dx,b=s.z+t*s.dz;
      const d=(x-a)**2+(z-b)**2;
      if(d<=dist){
        best={piste:s.piste,x:a,z:b,yaw:s.yaw,distance:Math.sqrt(d),along:s.along+t*Math.sqrt(s.len2)};
        dist=d;
      }
    }
    return best;
  }
  world.nearest=(x,z,limit=32)=>nearest(limit>32?segments:paths.get(cell(x,z)),x,z,limit);
  world.area=(x,z)=>polygons.get(cell(x,z))?.find(item=>item.test(x,z))?.area;
  const stops=new Map(), queues=new Map();
  // Village carpets and tows have no station building to keep clear.
  for(const lift of data.lifts){
    const reach=['magic_carpet','rope_tow'].includes(lift.type)?5:9;
    for(const [x,z] of [lift.points[0],lift.points.at(-1)])insert(stops,{x,z,reach},x-32,z-32,x+32,z+32);
    const [x,z]=queue(lift);
    insert(queues,[x,z],x,z,x,z);
  }
  const atTerminal=(x,z,r)=>stops.get(cell(x,z))?.some(p=>(p.x-x)**2+(p.z-z)**2<r*r);
  const corridor=(x,z)=>{
    const path=world.nearest(x,z,24);
    return !!(path && path.distance<path.piste.width+5 || world.area(x,z) ||
      nearest(cables.get(cell(x,z)),x,z,12) || atTerminal(x,z,32));
  };
  function near(grid,{x,z,w,d}){
    const r=hypot(w,d)+2, found=new Set();
    for(let i=floor((x-r)/80);i<=floor((x+r)/80);i++) for(let j=floor((z-r)/80);j<=floor((z+r)/80);j++)
      for(const item of grid.get(i+512*j)||[])found.add(item);
    return [...found];
  }
  // Keep the entire footprint. Only omit actual conflicts with a mapped
  // centreline, station or boarding position, never an estimated piste edge.
  const blocks=new Map();
  world.houses=[];
  world.houseAt=(x,z,margin=0)=>blocks.get(cell(x,z))?.some(h=>
    abs(x-h.x)<=h.radius+margin && abs(z-h.z)<=h.radius+margin && wallDistance(h,x,z)<=margin);
  world.wallContact=(x,z,r)=>{
    const nearby=blocks.get(cell(x,z));
    if(!nearby)return;
    for(const h of nearby){
      if(abs(x-h.x)>h.radius+r||abs(z-h.z)>h.radius+r)continue;
      const gap=wallDistance(h,x,z);
      if(gap>=r)continue;
      // The gradient of clearance points out of the building, including
      // at corners and inside courtyards. Span a full physics step.
      const m=.32;
      const dx=wallDistance(h,x+m,z)-wallDistance(h,x-m,z);
      const dz=wallDistance(h,x,z+m)-wallDistance(h,x,z-m);
      const n=hypot(dx,dz);
      if(!n)continue;
      const signed=gap||wallDistance(h,x+m*dx/n,z+m*dz/n)-m;
      const shift=(r-signed)/n;
      return {x:x+dx*shift,z:z+dz*shift};
    }
  };
  const addHouse=([x,z,width,depth,angle,height,outline])=>{
    const w=width/2,d=depth/2,c=cos(angle),s=sin(angle),radius=hypot(w,d)+.2;
    const detailed=Array.isArray(outline);
    const rings=detailed?outline:[[[-w,-d],[w,-d],[w,d],[-w,d]].map(([u,v])=>[x+c*u+s*v,z-s*u+c*v])];
    const h={x,z,w,d,c,s,height,angle,radius,rings,detailed,venue:outline===true};
    if(
      near(paths,h).some(line=>blocksLine(h,line,1.5)) ||
      near(cables,h).some(line=>blocksLine(h,line,['magic_carpet','rope_tow'].includes(line.piste.type)?3:8)) ||
      near(stops,h).some(p=>wallDistance(h,p.x,p.z)<p.reach) ||
      near(queues,h).some(([a,b])=>wallDistance(h,a,b)<1.5)
    )return;
    world.houses.push(h);
    const r=radius+32;
    insert(blocks,h,x-r,z-r,x+r,z+r);
  };
  world.buildings.forEach(addHouse);
  // Restaurants and bars whose building is gone get a chalet beside the run.
  const venues=venueRows(id,data.venues);
  chalets(world,venues,(x,z)=>world.water(x,z)||corridor(x,z)).forEach(addHouse);
  // The building index includes a 32 m halo, longer than the widest piste
  // half-width or camera arm. Stop at the first wall, even across a courtyard.
  world.clearDistance=(x,z,dx,dz,limit,margin=0)=>{
    const nearby=blocks.get(cell(x,z));
    if(!nearby)return limit;
    let reach=limit+margin;
    for(const h of nearby){
      if((x-h.x)**2+(z-h.z)**2>(reach+h.radius)**2)continue;
      reach=firstWall(h,x,z,dx,dz,reach);
    }
    return Math.max(0,reach-margin);
  };
  world.pisteWidth=(path,x,z)=>path.distance<.001?path.piste.width:
    world.clearDistance(path.x,path.z,(x-path.x)/path.distance,(z-path.z)/path.distance,path.piste.width,.75);
  world.behind=(x,z,heading)=>{
    for(const angle of [0,.8,-.8,1.57,-1.57,Math.PI]){
      const dx=-sin(heading+angle),dz=cos(heading+angle);
      const d=world.clearDistance(x,z,dx,dz,6,1);
      if(d>=2 && !world.houseAt(x+d*dx,z+d*dz,.9))return {x:x+d*dx,z:z+d*dz};
    }
    return world.nearest(x,z,32);
  };
  world.cleared=(x,z)=>world.water(x,z)||world.houseAt(x,z,1.3)||corridor(x,z)||!!world.parkAt(x,z);
  // Sample actual lines around the terminal. Prefer a nearby downhill exit
  // with enough space behind the rider for the chase camera.
  world.exit=(lift,reverse=false)=>{
    const [a,b]=lift.points.at(reverse?0:-1);
    let best,score=Infinity;
    for(let r=14;r<=62;r+=8)for(let k=0;k<24;k++){
      const angle=k*Math.PI/12;
      const path=world.nearest(a+r*sin(angle),b-r*cos(angle),7);
      if(!path)continue;
      const {x,z,yaw,piste}=path, dx=sin(yaw), dz=-cos(yaw);
      if(atTerminal(x,z,11)||atTerminal(x-dx*6,z-dz*6,7))continue;
      const drop=world.ground(x,z)-world.ground(x+dx*18,z+dz*18);
      // Opposite sides of Tovière share a crest. Face Creux on the way
      // into Val and the short connector to Henri on the way back.
      const link=lift.name==='Tovière'&&piste.name==='Creux'||
        lift.name==='Tommeuses'&&piste.sources?.includes('way/330283961');
      const cost=hypot(x-a,z-b)+(piste.name?0:8)-clamp(drop,-5,2)*9-(link?90:0);
      if(cost<score){score=cost;best=path;}
    }
    if(best){
      const {x,z,yaw}=best;
      const ahead=angle=>world.ground(x+18*sin(angle),z-18*cos(angle));
      // On a crest, turn across the width of the same piste to avoid a short uphill start.
      if(ahead(yaw)>world.ground(x,z)){
        for(const offset of [-.35,.35,-.65,.65]){
          if(ahead(yaw+offset)<ahead(best.yaw))best.yaw=yaw+offset;
        }
      }
      return best;
    }
    const yaw=atan2(world.ground(a-8,b)-world.ground(a+8,b),world.ground(a,b+8)-world.ground(a,b-8));
    return {x:a+16*sin(yaw),z:b-16*cos(yaw),yaw};
  };
  prepareParks(world);
  // The portal is rendered by the park kit. Only the two timber walls
  // belong in the collision and camera index, leaving a 7 m passage.
  if(world.sparkEntrance)for(const side of [-4,4]){
    const {piste}=world.sparkEntrance, {x,z}=parkPoint(piste,20,side);
    const ring=[[17,-.5],[17,.5],[23,.5],[23,-.5]].map(([s,u])=>{
      const p=parkPoint(piste,s,side+u);
      return [p.x,p.z];
    });
    insert(blocks,{x,z,rings:[ring],detailed:true,radius:3.1},x-36,z-36,x+36,z+36);
  }
  snowLayer(world);
  // Use existing buildings beside the park for the viewing terraces.
  world.venues=placeVenues(world,world.parkLodge?[...venues,world.parkLodge]:venues);
  // Keep the stage and dancers clear of trees, passing riders and the camera.
  for(const v of world.venues)if(v.kind==='party'){
    const {x,z,radius}=v.terrace,r=radius+32;
    insert(blocks,v.terrace,x-r,z-r,x+r,z+r);
  }
  naturalTerrain(world,(x,z,r,piste)=>{
    const box={x,z,w:r,d:r};
    if(world.water(x,z)||world.houseAt(x,z,r+3)||world.parkAt(x,z))return false;
    if(near(stops,box).some(p=>hypot(x-p.x,z-p.z)<r+55))return false;
    if(nearest(near(cables,box),x,z,r+6))return false;
    const other=near(paths,box).filter(e=>e.piste!==piste);
    return !nearest(other,x,z,r+18);
  });
  return world;
}

export const liftName=(world,lift)=>lift.name||'Lift '+(world.lifts.indexOf(lift)+1);

export class FreeRide extends RiderMotion {
  constructor(course,board,signal=()=>{},start=course.start){
    super();
    Object.assign(this,{course,board,signal,free:true,time:0,falls:0,score:0,topSpeed:0,start,
      boardType:'all-mountain',goofy:false,coating:0});
    this.riders=[];
    if(start.view){
      const {x,z,yaw}=start.view;
      this.place(x,z,yaw);
    }else if(start.type){
      this.place(...queue(start));
      this.station=start;
    }else{
      const [[x,z],[a,b]]=start.points;
      this.place(x,z,atan2(a-x,z-b));
      this.piste=start;
    }
  }
  place(x,z,yaw){
    this.clearMoves();
    Object.assign(this,{x,z,yaw,heading:yaw,speed:0,crash:0,crashSide:1,slam:0,immune:1,rewinding:false,air:0,vy:0,grab:0,spin:0,flip:0,
      turn:0,edge:0,slip:0,brake:false,brakeAmount:0,tuck:0,gait:'',stride:0,cadence:0,charge:0,previousJump:false,previousTurn:0,ride:null,station:null,
      natural:false,lift:0,liftV:0,wasGround:undefined,gv:undefined,sink:undefined,
      flex:0,release:0,inclination:0,checkSide:this.goofy?1:-1,sideslip:false,butter:0,butterSpin:0,lip:0,pump:0});
    this.locate();
    this.snow=snowAt(this);
  }
  locate(){
    const {course:c,x,z}=this;
    const path=c.nearest(x,z);
    this.piste=c.parkAt?.(x,z)?.line || (path && path.distance<=c.pisteWidth(path,x,z) ? path.piste : c.area(x,z));
    if(this.piste && c.houseAt(x,z))this.piste=null;
    this.powder=!this.piste||this.piste.surface==='backcountry';
    this.altitude=(c.surface||c.ground)(x,z)+this.air;
    if(this.station && this.speed===0)return;
    let closest=45**2;
    this.station=null;
    for(const lift of c.lifts){
      const [a,b]=lift.points[0], d=(a-x)**2+(b-z)**2;
      if(d<closest){ this.station=lift; closest=d; }
      if(lift.bidirectional){
        const [u,v]=lift.points.at(-1), back=(u-x)**2+(v-z)**2;
        if(back<closest){ this.station=lift; closest=back; }
      }
    }
  }
  recover(){
    if(this.ride)return;
    const {x,z,yaw}=this.course.nearest(this.x,this.z,Infinity);
    this.place(x,z,yaw);
  }
  fall(reason){
    this.crashSide=Math.sign(this.pressTime&&this.balance||this.slip||this.spin||this.edge)||1;
    this.slam=clamp((this.speed+abs(this.vy))/27,.22,1);
    this.butter=this.butterSpin=this.flex=this.release=0;
    super.fall(reason);
  }
  boardLift(){
    if(this.ride){this.unload();return;}
    if(!this.station||this.air||this.crash)return;
    const lift=this.station;
    const [a,b]=lift.points.at(-1);
    const reverse=!!lift.bidirectional&&hypot(this.x-a,this.z-b)<45;
    this.place(...lift.points.at(reverse?-1:0),lift.at(0,reverse).yaw);
    this.ride={lift,reverse,t:0,seconds:clamp(lift.length/52,7,55)};
    this.travel(0);
  }
  travel(dt){
    const r=this.ride;
    r.t=Math.min(1,r.t+dt/r.seconds);
    const {x,y,z,yaw}=r.lift.at(r.t,r.reverse);
    Object.assign(this,{x,z,yaw,heading:yaw,altitude:y});
    if(r.t>=1)this.unload();
  }
  unload(){
    const {lift,reverse}=this.ride;
    const {x,z,yaw}=this.course.exit(lift,reverse);
    this.place(x,z,yaw);
    this.signal('land',lift.bidirectional?'Arrived':'Summit',liftName(this.course,lift));
  }
  setRiders(count){
    this.riderCount=count;
    if(count)this.traffic??=slopeTraffic(this.course);
    if(this.traffic)this.riders=this.traffic(this,0,count);
  }
  step(dt,keys){
    const {x,z,ride,crash}=this;
    this.move(dt,keys);
    if(this.riderCount)this.traffic(this,dt,this.riderCount,ride||crash?null:{x,z});
  }
  move(dt,keys){
    this.time+=dt;
    this.settle(dt);
    if(this.ride)return this.travel(dt);
    const {course:c,board,x,z}=this;
    const steer=keys.steer||0;
    this.immune-=dt;
    if(this.crash){
      this.crash=Math.max(0,this.crash-dt);
      if(board&&this.speed){
        // A caught edge throws the legs across the line. Slide to rest,
        // stopping at the first wall or obstacle instead of passing through it.
        const u=x+sin(this.heading)*dt*this.speed,v=z-cos(this.heading)*dt*this.speed;
        if(outside(c,u,v)||c.obstacleAt?.(u,v,this.altitude)||c.houseAt(u,v))this.speed=0;
        else{
          this.x=u;this.z=v;
          this.yaw+=this.crashSide*this.slam*this.crash*dt*3.4;
          this.speed=Math.max(0,this.speed-dt*(this.powder?14:10));
          this.locate();
        }
      }
      if(!this.crash)this.place(this.x,this.z,this.yaw);
      return;
    }
    if(this.rail)return rideRail(this,keys,dt);
    // The skis point along yaw; the rider travels along heading. On a hard pivot
    // the two split and the skis skid, scrubbing speed. A patient edge at speed
    // keeps them together, which is a carve.
    // Slope comes from the mountain. The loose snow beside a groomed piste is
    // not a hill, but in the air and in the parks the shaped snow is what counts.
    const flying=this.air>0;
    const height=(flying||this.piste?.park)&&c.surface||c.ground;
    const surface=a=>height(x+a*sin(this.heading),z-a*cos(this.heading));
    const grade=(surface(-5)-surface(5))/10;
    // Measure the face immediately under the bindings, separately from
    // the broader fall line. A sharp cell edge in the survey isn't a lip.
    const relief=!flying&&!this.piste?.park&&c.relief?.(x,z);
    let lipGrade=grade;
    if(relief){
      const dx=.72*sin(this.heading),dz=-.72*cos(this.heading);
      lipGrade+=(c.relief(x-dx,z-dz)-c.relief(x+dx,z+dz))/1.44;
    }else if(!flying&&this.piste?.park)lipGrade=(surface(-.72)-surface(.72))/1.44;
    this.lip=clamp((grade-lipGrade)*3,0,1);
    let catchOnLanding;
    if(flying){
      const ds=this.flightSpeed*dt;
      // A kicker can fall away and rise again underneath a single jump.
      // Once per trick, intersect the flight arc with the run ahead so the
      // animation doesn't speed up and stall over every change of grade.
      if(board&&!this.hop&&!this.landingTime&&(this.trickDir||keys.trickDir)){
        const height=surface(0)+this.air;
        let last=this.air;
        for(let t=.0625;t<=4;t+=.0625){
          const gap=height+this.vy*t-4.905*t*t-surface(this.flightSpeed*t);
          if(gap<=0){
            this.landingTime=this.airTime+t+.0625*gap/(last-gap);
            break;
          }
          last=gap;
        }
        this.landingTime||=this.airTime+4;
      }
      const hit=railAt(this,x+sin(this.heading)*ds,z-cos(this.heading)*ds,keys.grind);
      if(hit&&this.vy<hit.f.pitch*this.flightSpeed&&this.altitude+this.vy*dt-4.905*dt*dt<=hit.y)
        catchOnLanding=hit;
      this.inAir(dt,keys,steer,(catchOnLanding?.y??surface(ds))-surface(0),!!catchOnLanding);
      this.edge*=exp(-dt*3);
      this.inclination*=exp(-dt*3);
      this.flex*=exp(-dt*9);this.release*=exp(-dt*9);
      this.butter*=exp(-dt*12);this.butterSpin=unwindButter(this.butterSpin,dt);
    }
    else{
      const snow=this.snow=snowAt(this);
      this.brake=!!keys.brake;
      const brakeTarget=this.brake?(board?keys.brakePressure??1:1):0;
      this.brakeAmount+=(brakeTarget-this.brakeAmount)*(1-exp(-dt*9));
      // On a park lane the cross-slope sample can hit an adjacent jump.
      const rx=cos(this.heading), rz=sin(this.heading);
      const lateral=this.piste?.features?0:(height(x-rx*5,z-rz*5)-height(x+rx*5,z+rz*5))/10;
      const lock=keys.carve&&!keys.brake?2.6:1;
      const resistance=(this.powder?.8:this.piste.surface==='mogul'?1.1:0)+snow.drag;
      const boardFriction=board?boardTurn(this,keys,dt,lateral,resistance):0;
      if(this.pressTime&&abs(this.balance)>=1)return this.fall('Lost balance');
      if(!board){
        // Edges bite in over a fraction of a second and let go a little faster.
        const engage=steer && steer*this.turn>=0;
        const rate=engage?5.4:9;
        // A locked carve can't be steered tighter than the sidecut allows at speed.
        const reach=lock>1?clamp(.45+9/Math.max(1,this.speed),.45,1):1;
        this.turn+=(steer*reach-this.turn)*(1-exp(-dt*rate));
        this.carving=!!keys.carve&&!keys.brake&&this.speed>6&&abs(this.turn)>.15;
        const yawRate=this.turn*1.75/(1+.031*this.speed);
        this.yaw+=yawRate*dt;
        if(this.speed<3)this.heading=this.yaw;
        else{
          const drift=lateral*.22*Math.max(0,1-abs(this.turn)*3)*dt;
          this.yaw+=drift; this.heading+=drift;
          // Holding the carve key locks the edges: the skis follow their own line,
          // so the turn costs almost no speed, but you can't pivot hard.
          // Without it a hard turn at speed lets the tails wash out into a skid.
          const grip=6.6*(1+this.speed/15)*(lock>1?1.2-.45*abs(this.turn):1.2-.78*abs(this.turn))*lock*snow.grip;
          this.heading+=wrap(this.yaw-this.heading)*(1-exp(-dt*grip));
        }
        this.slip=wrap(this.yaw-this.heading);
        const lateralG=this.speed*yawRate/9.81;
        // A carve lays the rider over on high edges; a skid stays flatter and upright.
        const tilt=this.carving?1.3:.85;
        const lean=clamp((this.turn*.7+(lateralG*1.6-this.turn*.7)*min(1,this.speed/12))*tilt,-tilt,tilt);
        this.edge+=(lean-this.edge)*(1-exp(-dt*7));
      }
      // Shift is how each sport gets itself moving. On skis it skates: strong
      // V-strides from a standstill that stop helping by about 30 km/h. A board
      // can't skate, so the back foot comes out of its binding and scoots, the
      // same push as ↑. Faster than that, Shift is the same as a tuck. Facing
      // uphill from a near stop, it walks: a herringbone on skis, a trudge with
      // the board on one foot.
      const shift=keys.boost&&!keys.brake;
      // Facing uphill Shift never pushes harder than a walk: carried up a rise
      // faster than walking pace, you coast until you slow to it.
      // Judge the climb on the mountain, not the snow on it: the step up from a
      // groomed piste into powder is not a hill.
      const rise=(c.ground(x+5*sin(this.heading),z-5*cos(this.heading))-c.ground(x-5*sin(this.heading),z+5*cos(this.heading)))/10;
      const climb=rise>.04&&!this.powder, pace=(board?1:1.5)*clamp(1.35-rise,.3,1);
      this.uphill=climb&&this.speed<pace+.3;
      const walk=shift&&this.uphill?pace:0;
      const push=keys.tuck||board&&shift&&!climb;
      const skate=shift&&!climb&&!board?Math.max(0,14-1.6*this.speed)*(this.powder?.5:1):0;
      this.gait=walk?'walk':skate>.5?'skate':board&&push&&!keys.brake&&this.speed<5.5?'scoot':'';
      // Strides set their own rhythm: quick on skis, choppier on the board, slow uphill.
      this.stride+=((this.gait?1:0)-this.stride)*(1-exp(-dt*6));
      this.cadence=(this.cadence+dt*2*PI*(walk?1.1:board?1.5:1.25))%(2*PI);
      // A scoot or a climb stands you up; a tuck, a skate or Shift at speed folds you down.
      const glide=(keys.tuck||keys.boost&&!climb)&&!walk;
      const folding=glide&&!keys.brake&&this.gait!=='scoot';
      this.tuck+=((folding?1:0)-this.tuck)*(1-exp(-dt*5));
      const scrub=board?boardFriction:resistance+abs(sin(this.slip))*(3+this.speed*.5);
      const drag=.32+abs(this.turn)*(lock>1?.12:.5)+scrub+this.speed**2*(.009-.004*this.tuck);
      // A push sustains a slow traverse over flats and small uphill DEM steps.
      // Pump a roller by drawing the knees up on the face, then extending
      // on the back. A sustained tuck absorbs the crest instead.
      if(relief&&glide&&!this.brake)this.pump=Math.max(this.pump,this.lip);
      const pushOff=relief&&!glide&&!this.brake?this.pump*clamp((lipGrade-grade)*7,0,1):0;
      this.pump*=exp(-dt*(pushOff?10:1.6));
      const slope=relief?lipGrade:grade;
      const accel=10*slope/hypot(1,slope)-drag+pushOff*15+(this.brake?0:(glide?1.6:0)+(push?Math.max(0,12-2*this.speed):0)+skate);
      const braking=board?0:20*this.brakeAmount*(1-.2*snow.firm);
      if(walk)this.speed+=(walk-this.speed)*(1-exp(-dt*4));
      else if(this.speed||!this.brake&&(push||skate))this.speed=clamp(this.speed+dt*((this.brake&&!board?0:accel)-braking),0,39);
      this.jumpInput(dt,keys,grade,lipGrade);
    }
    this.topSpeed=Math.max(this.speed,this.topSpeed);
    if(!this.speed&&!this.air&&!flying)return;
    const ds=flying?this.flightSpeed*dt:this.speed*dt/hypot(1,relief?lipGrade:grade);
    this.x+=sin(this.heading)*ds;
    this.z-=cos(this.heading)*ds;
    if(outside(c,this.x,this.z)){
      this.recover();this.signal('click','Map edge','Back on piste');return;
    }
    this.locate();
    let approach=false;
    if(!this.air&&!this.crash){
      const rail=flying?catchOnLanding:railAt(this,this.x,this.z,keys.grind);
      if(rail?.approach){approach=true;this.lift=0;}
      else if(rail){
        this.butter=this.butterSpin=this.flex=this.release=this.inclination=0;
        return lockRail(this,rail,keys);
      }
      if(!flying)this.lastRail=null;
    }
    const lane=this.piste?.features&&c.parkAt?.(this.x,this.z);
    const shaped=this.piste?.park&&(!lane||lane.line.features.some(f=>lane.s>=f.start&&lane.s<=f.end));
    const snow=shaped?this.altitude:c.relief?.(this.x,this.z);
    if(flying||this.air||approach||(!shaped&&!snow)){
      this.wasGround=this.gv=undefined;
      this.lift=0;
    }else this.contact(dt,grade,snow,!shaped);
    // Rocks, trees and buildings stop you only if you are lower than their top.
    // Ride fast over a low rock and it pops you into the air instead.
    const hit=this.immune<=0 && this.air<1.6 &&
      (c.obstacleAt?c.obstacleAt(this.x,this.z,this.altitude):c.obstacle?.(this.x,this.z)&&{top:Infinity});
    if(hit){
      if(hit.kind==='rock'&&!this.air&&this.speed>7&&hit.top-this.altitude<1.1)
        this.launch(Math.min(6.5,1.5+this.speed*.2),hit.top-this.altitude,grade);
      else{
        // The collision sample is inside the obstacle. Stand up on the last clear step.
        this.fall();
        this.x=x;this.z=z;this.speed=0;
        this.locate();
      }
    }
  }
  // While on the snow, follow a ballistic rider alongside the ground. Over a
  // lip or the crest of a roller the snow drops away faster than you fall and
  // you take off. Separations under 12 cm (the 20 m elevation grid has small
  // kinks) let you settle back without leaving the ground.
  contact(dt,grade,ground,roller){
    if(this.wasGround!==undefined&&dt>0&&!this.crash){
      // Until now you moved with the snow; from here you only fall.
      const gv=(ground-this.wasGround)/dt;
      if(!this.lift)this.liftV=this.gv??gv;
      this.liftV-=(9.81+(roller?7*this.tuck+6*this.pump:0))*dt;
      this.lift+=(this.liftV-gv)*dt;
      this.gv=gv;
      if(this.lift<=0)this.lift=0;
      else if(this.lift>.12&&this.speed>5){
        this.flightSpeed=this.speed/hypot(1,grade);
        this.vy=this.liftV-(roller?grade*this.flightSpeed:0);
        this.air=this.lift;
        this.natural=true;
        this.lift=0;
        this.takeoff();
        this.altitude+=this.air;
        this.wasGround=this.gv=undefined;
        return;
      }
    }
    this.wasGround=ground;
  }
}
