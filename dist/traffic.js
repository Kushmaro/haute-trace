import * as T from './vendor/three.module.js';
import { clamp, randomSeed } from './course.js';
import { createRider, snowContact } from './rider.js';

export const maxRiders=32;
const {sin,cos,hypot,atan2,atan,min,max}=Math;
const jackets=[0x006fc4,0xffbc16,0xbd245b,0x04a589,0xff5620,0x6445bf,0x80b725,0xdbe8ed];

// Parameterise the actual piste in metres. Only reverse a line if its endpoints
// are mapped uphill. A route can include short, nearly flat traverses.
function route(world,piste){
  let points=piste.points;
  const drop=world.ground(...points[0])-world.ground(...points.at(-1));
  if(drop<0)points=points.slice().reverse();
  const segments=[];
  let length=0;
  for(let i=1;i<points.length;i++){
    const [x,z]=points[i-1],[a,b]=points[i], d=hypot(a-x,b-z);
    if(!d)continue;
    segments.push({x,z,dx:(a-x)/d,dz:(b-z)/d,start:length,end:length+d});
    length+=d;
  }
  if(length<35 || Math.abs(drop)<1)return;
  const xs=points.map(p=>p[0]), zs=points.map(p=>p[1]);
  return {segments,length,width:piste.width,piste,left:min(...xs),right:max(...xs),top:min(...zs),bottom:max(...zs)};
}

// Find the stretch of each nearby piste that passes the player.
function nearby(routes,x,z){
  const paths=[];
  for(const path of routes){
    if(x<path.left-180||x>path.right+180||z<path.top-180||z>path.bottom+180)continue;
    let distance=180,along;
    for(const s of path.segments){
      const u=x-s.x,v=z-s.z;
      const t=clamp(s.dx*u+s.dz*v,0,s.end-s.start);
      const d=hypot(u-t*s.dx,v-t*s.dz);
      if(d<distance){distance=d;along=s.start+t;}
    }
    if(along!==undefined)paths.push({path,along,distance});
  }
  return paths.sort((a,b)=>a.distance-b.distance);
}

function sample(path,s){
  const a=path.segments.find(p=>p.end>=s)||path.segments.at(-1);
  const t=clamp(s,a.start,a.end)-a.start;
  return {x:a.x+a.dx*t,z:a.z+a.dz*t};
}

// Look ahead through bends and limit each carve to the snow before a wall.
function line(world,r,s){
  const p=sample(r.path,s), a=sample(r.path,s-5), b=sample(r.path,s+5);
  const angle=atan2(b.x-a.x,a.z-b.z);
  const wave=sin(s/r.radius+r.phase);
  const offset=clamp(r.lane+r.amplitude*wave+r.avoid,2-r.path.width,r.path.width-2);
  const side=Math.sign(offset), dx=side*cos(angle),dz=side*sin(angle);
  const w=world.clearDistance(p.x,p.z,dx,dz,Math.abs(offset),1.2);
  const x=p.x+dx*w,z=p.z+dz*w;
  if(world.houseAt(x,z,.85)||world.water(x,z)||world.obstacle?.(x,z))return p;
  return {x,z};
}

export function slopeTraffic(world){
  const routes=world.pistes.map(p=>route(world,p)).filter(Boolean);
  const random=randomSeed(world.id==='tignes'?335:952);
  const riders=[];
  let paths=[],cx=Infinity,cz=Infinity,serial=0,retry=0,previousCount=0;
  function spawn(run,initial){
    for(let i=0;i<24 && paths.length;i++){
      const primary=i<4 && paths[0].distance<45 && (riders.length<3 || serial%2===0);
      const {path,along}=paths[primary?0:Math.floor(random()**2*paths.length)];
      const gap=initial && primary && riders.length<4 ? 15+riders.length*11+random()*5 : 20+random()*165;
      const behind=along>35 && (along+gap>path.length-20 || random()<.3);
      const s=clamp(along+(behind?-gap:gap),0,path.length-20);
      const spread=min(9,path.width*.65);
      const r={path,s,avoid:0,board:serial%3===1,jacket:jackets[serial%jackets.length],
        size:.88+random()*.17,lane:(random()-.5)*spread,amplitude:spread*(.22+.26*random()),
        radius:6+random()*8,phase:random()*Math.PI*2,speed:5+random()*7};
      const {x,z}=line(world,r,s);
      const distance=hypot(x-run.x,z-run.z);
      if(distance<10||distance>240||riders.some(o=>hypot(o.x-x,o.z-z)<7))continue;
      if(world.water(x,z)||world.obstacle?.(x,z))continue;
      if(!initial && distance<55 && (x-run.x)*sin(run.heading)-(z-run.z)*cos(run.heading)>0 && s>1)continue;
      const next=line(world,r,s+3);
      if(world.ground(next.x,next.z)>world.ground(x,z)+.45)continue;
      serial++;
      riders.push({...r,x,z,yaw:atan2(next.x-x,z-next.z),turn:0,pace:r.speed});
      return true;
    }
    return false;
  }
  return (run,dt,count)=>{
    if(count!==previousCount){retry=0;previousCount=count;}
    if(riders.length>count)riders.length=count;
    if(!count)return riders;
    const distance=hypot(cx-run.x,cz-run.z);
    const initial=distance>250 || !riders.length && retry<=0;
    if(distance>250)riders.length=0;
    if(distance>25){
      cx=run.x;cz=run.z;paths=nearby(routes,cx,cz);retry=0;
      const current=paths.findIndex(p=>p.path.piste===run.piste && p.distance<20);
      if(current>0)paths.unshift(...paths.splice(current,1));
    }
    for(let i=riders.length-1;i>=0;i--){
      const r=riders[i];
      if(r.s>=r.path.length || hypot(r.x-run.x,r.z-run.z)>275){riders.splice(i,1);continue;}
      if(!dt)continue;
      // Yield to slower traffic in front. Steer to the open side before
      // reaching the other rider, then ease back into the original carve.
      const u=sin(r.yaw),v=cos(r.yaw);
      let avoid=0,limit=18;
      for(let j=-1;j<riders.length;j++){
        if(j===i || j<0 && (run.ride||run.air>2))continue;
        const other=j<0?run:riders[j];
        const dx=other.x-r.x,dz=other.z-r.z;
        const ahead=dx*u-dz*v, across=dx*v+dz*u;
        if(ahead<0 || ahead>13 || Math.abs(across)>3)continue;
        const shift=(across<0?1:-1)*(3-Math.abs(across));
        if(Math.abs(shift)>Math.abs(avoid))avoid=shift;
        if(ahead<7 && Math.abs(across)<1.9)limit=min(limit,other.speed+ahead-4);
      }
      r.avoid+=(avoid-r.avoid)*(1-Math.exp(-2.2*dt));
      const next=line(world,r,r.s+5);
      const grade=(world.ground(r.x,r.z)-world.ground(next.x,next.z))/5;
      const target=clamp(min(r.pace+grade*10,limit),1,18);
      r.speed+=clamp(target-r.speed,-8*dt,2.4*dt);
      r.s+=r.speed*dt/hypot(1,grade);
      const p=line(world,r,r.s);
      const d=hypot(p.x-r.x,p.z-r.z);
      // Limit lateral velocity when a narrowing street cuts off a turn.
      const k=min(1,r.speed*dt*1.25/(d||1));
      const x=r.x+(p.x-r.x)*k,z=r.z+(p.z-r.z)*k;
      if(world.houseAt(x,z,.6)||world.water(x,z)||world.obstacle?.(x,z)){
        riders.splice(i,1);continue;
      }
      const yaw=atan2(next.x-x,z-next.z);
      const delta=atan2(sin(yaw-r.yaw),cos(yaw-r.yaw));
      r.yaw+=clamp(delta,-1.7*dt,1.7*dt);
      r.turn+=(clamp(delta*4,-.78,.78)-r.turn)*(1-Math.exp(-7*dt));
      r.x=x;r.z=z;
    }
    retry-=dt;
    if(retry<=0){
      while(riders.length<count && spawn(run,initial)){}
      retry=.4;
    }
    return riders;
  };
}

// A single articulated model per sport supplies the transforms for every
// instance. Draw calls depend on the number of moving parts, not the crowd.
export function createTraffic(world,scene){
  const update=slopeTraffic(world);
  const models=[false,true].map(board=>{
    const model=createRider(board,0xffffff,true), parts=[];
    const contact=snowContact(board);
    model.group.add(contact);
    model.group.traverse(part=>{
      if(!part.isMesh)return;
      const mesh=new T.InstancedMesh(part.geometry,part.material,maxRiders);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled=false;
      mesh.castShadow=part!==contact;
      mesh.count=0;
      scene.add(mesh);
      parts.push({mesh,part});
    });
    return {...model,parts};
  });
  const color=new T.Color();
  return (run,dt,count)=>{
    for(const model of models)for(const {mesh} of model.parts)mesh.count=0;
    for(const r of update(run,dt,count)){
      const {x,z,yaw,speed,turn}=r;
      if(hypot(x-run.x,z-run.z)<1.7 && !run.ride)continue;
      const {group,pose,parts}=models[+r.board];
      const u=sin(yaw)*2,v=cos(yaw)*2;
      const pitch=atan((world.ground(x+u,z-v)-world.ground(x-u,z+v))/4);
      const roll=atan((world.ground(x+v,z+u)-world.ground(x-v,z-u))/4*cos(pitch));
      group.position.set(x,world.ground(x,z)+.05,z);
      group.rotation.set(pitch,-yaw,roll,'YXZ');
      group.scale.setScalar(r.size);
      pose({time:run.time+r.phase,speed,turn,bank:roll,tuck:clamp((speed-11)/9,0,.7)});
      group.updateMatrixWorld(true);
      color.setHex(r.jacket);
      for(const {mesh,part} of parts){
        if(part.name==='Jacket'||part.name==='Sleeve')mesh.setColorAt(mesh.count,color);
        mesh.setMatrixAt(mesh.count++,part.matrixWorld);
      }
    }
    for(const model of models)for(const {mesh} of model.parts){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  };
}
