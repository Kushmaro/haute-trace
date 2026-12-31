import * as T from './vendor/three.module.js';
import { clamp, randomSeed } from './course.js';
import { createRider, snowContact, dress, LOOKS } from './rider.js';
import { kit } from './kit.js';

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

function blocked(world,x,z){
  return world.houseAt(x,z,.6)||world.water(x,z)||world.obstacle?.(x,z);
}

// Keep shoulders apart without pushing a rider through a wall.
function push(world,r,dx,dz){
  if(blocked(world,r.x+dx,r.z+dz))return false;
  r.x+=dx;r.z+=dz;
  return true;
}

const spacing=.9;
function contacts(world,riders,run,from,dt){
  for(let i=0;i<riders.length;i++){
    const r=riders[i];
    for(let j=0;j<i;j++){
      const other=riders[j], x=r.x-other.x,z=r.z-other.z;
      if(x*x+z*z>=spacing*spacing)continue;
      const d=hypot(x,z), split=(spacing-d)/2;
      const dx=d?split*x/d:split,dz=d?split*z/d:0;
      push(world,r,dx,dz);
      push(world,other,-dx,-dz);
    }
    if(!from || run.ride || run.crash || run.air>1.65*r.size)continue;
    // Sweep the two moving bodies relative to each other. Use the normal at
    // first contact so a fast glancing pass doesn't count as a head-on hit.
    const x=from.x-r.prevX,z=from.z-r.prevZ;
    const vx=run.x-r.x-x,vz=run.z-r.z-z;
    const a=vx*vx+vz*vz,b=x*vx+z*vz,c=x*x+z*z-spacing*spacing;
    const disc=b*b-a*c;
    if(c>0 && (b>=0 || disc<0))continue;
    const t=c<=0?0:(-b-Math.sqrt(disc))/a;
    if(t>1)continue;
    const dx=x+t*vx,dz=z+t*vz,d=hypot(dx,dz);
    const nx=d?dx/d:cos(run.heading),nz=d?dz/d:sin(run.heading);
    const closing=-(vx*nx+vz*nz)/dt;
    const overlap=spacing-((run.x-r.x)*nx+(run.z-r.z)*nz);
    if(overlap<=0)continue;
    const share=run.speed>0 && run.immune<=0 ? .5 : 1;
    const moved=push(world,r,-nx*overlap*share,-nz*overlap*share);
    const back=overlap*(moved?1-share:1);
    if(back)push(world,run,nx*back,nz*back);
    if(closing>5 && run.speed>1 && run.immune<=0 && !r.crash){
      run.fall();
      // Transfer some momentum along the contact normal, then skid to a stop.
      const kick=min(9,closing*.4);
      r.slideX=-nx*kick;r.slideZ=-nz*kick;
      r.fallSide=nx*cos(r.yaw)+nz*sin(r.yaw)>.2?1:-1;
      r.speed=0;r.turn=0;r.crash=1.3;
    }else if(closing>0){
      // Dampen the incoming component and keep the tangential glide.
      const impulse=min(closing*.65,run.speed);
      const u=sin(run.heading)*run.speed+nx*impulse;
      const v=-cos(run.heading)*run.speed+nz*impulse;
      if(run.speed && u*u+v*v>.01)run.heading=atan2(u,-v);
      run.speed=min(run.speed,hypot(u,v));
      if(run.air)run.flightSpeed=min(run.flightSpeed,run.speed);
      if(!r.crash)r.speed=clamp(r.speed-closing*.45*(sin(r.yaw)*nx-cos(r.yaw)*nz),0,18);
    }
    run.locate();
  }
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
      riders.push({...r,x,z,yaw:atan2(next.x-x,z-next.z),turn:0,brake:0,pace:r.speed,crash:0});
      return true;
    }
    return false;
  }
  return (run,dt,count,from)=>{
    if(count!==previousCount){retry=0;previousCount=count;}
    if(riders.length>count){
      const distance=r=>hypot(r.x-run.x,r.z-run.z);
      riders.sort((a,b)=>distance(a)-distance(b));
      riders.length=count;
    }
    if(!count)return riders;
    const distance=hypot(cx-run.x,cz-run.z);
    const initial=distance>250 || !riders.length && retry<=0;
    if(distance>25){
      cx=run.x;cz=run.z;paths=nearby(routes,cx,cz);retry=0;
      const current=paths.findIndex(p=>p.path.piste===run.piste && p.distance<20);
      if(current>0)paths.unshift(...paths.splice(current,1));
    }
    for(let i=riders.length-1;i>=0;i--){
      const r=riders[i];
      const range=hypot(r.x-run.x,r.z-run.z);
      if(range>275 || range>150 && r.stopped){riders.splice(i,1);continue;}
      if(!dt)continue;
      r.prevX=r.x;r.prevZ=r.z;
      if(r.crash){
        const dx=r.slideX*dt,dz=r.slideZ*dt;
        if(push(world,r,dx,dz)){
          r.s=clamp(r.s+dx*sin(r.yaw)-dz*cos(r.yaw),0,r.path.length);
          const drag=Math.exp(-4*dt);
          r.slideX*=drag;r.slideZ*=drag;
        }else r.slideX=r.slideZ=0;
        r.crash=max(0,r.crash-dt);
        continue;
      }
      if(r.s>=r.path.length){
        r.speed=0;r.turn=0;r.stopped=true;
        continue;
      }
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
      const target=clamp(min(r.pace+grade*10,limit,Math.sqrt(12*(r.path.length-r.s))),1,18);
      const change=clamp(target-r.speed,-8*dt,2.4*dt);
      r.speed+=change;
      r.brake+=(clamp(-change/dt/5-.1,0,.8)-r.brake)*(1-Math.exp(-6*dt));
      const s=min(r.path.length,r.s+r.speed*dt/hypot(1,grade));
      const p=line(world,r,s);
      const d=hypot(p.x-r.x,p.z-r.z);
      // Limit lateral velocity when a narrowing street cuts off a turn.
      const k=min(1,r.speed*dt*1.25/(d||1));
      const x=r.x+(p.x-r.x)*k,z=r.z+(p.z-r.z)*k;
      if(blocked(world,x,z)){
        r.speed=0;r.turn=0;r.stopped=true;
        continue;
      }
      const yaw=atan2(next.x-x,z-next.z);
      const delta=atan2(sin(yaw-r.yaw),cos(yaw-r.yaw));
      const swing=clamp(delta,-1.7*dt,1.7*dt);
      r.yaw+=swing;
      // Lean until gravity balances the pull of the turn.
      r.turn+=(clamp(1.25*atan(r.speed*swing/(9.81*dt)),-.85,.85)-r.turn)*(1-Math.exp(-5*dt));
      r.x=x;r.z=z;r.s=s;r.stopped=false;
    }
    if(dt)contacts(world,riders,run,from,dt);
    retry-=dt;
    if(retry<=0){
      while(riders.length<count && spawn(run,initial)){}
      retry=.4;
    }
    return riders;
  };
}

// Two thirds of the crowd wear a hat and half a scarf, always the same on one rider.
const crowdWear=r=>{
  const k=Math.floor((r.phase||0)*977+r.size*331);
  return {hat:k%3?LOOKS.hat[k%8]:-1,scarf:k%4<2?LOOKS.scarf[(k>>2)%8]:-1};
};

// A handful of outfits, so the crowd shares its materials. Riders in the first wear the defaults.
const suits=[[0,0,0],[1,1,1],[2,0,3],[5,4,6],[3,1,5],[4,7,2],[7,5,4]].map(([pants,helmet,deck])=>{
  const suit={};
  if(pants)suit.pants=LOOKS.pants[pants];
  if(helmet)suit.helmet=LOOKS.helmet[helmet];
  if(deck)suit.deck=LOOKS.deck[deck];
  return suit;
});
const crowdSuit=r=>suits[Math.floor((r.phase||0)*613+r.size*457)%suits.length];

// A single articulated model per sport supplies the transforms for every
// instance. Draw calls depend on the number of moving parts, not the crowd.
export function createTraffic(world,scene){
  const models=[false,true].map(board=>{
    const model=createRider(board,0xffffff,{simple:true}), parts=[], crowd=[];
    const contact=snowContact(board);
    model.group.add(contact);
    model.group.traverse(part=>{
      if(!part.isMesh || kit.ready && part!==contact)return;
      const mesh=new T.InstancedMesh(part.geometry,part.material,maxRiders);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled=false;
      mesh.castShadow=part!==contact;
      mesh.count=0;
      scene.add(mesh);
      parts.push({mesh,part});
    });
    // Sculpted riders share the rig but keep a skinned body each.
    const body=i=>{
      if(!crowd[i]){
        const b=crowd[i]=dress(model.rig,board,{jacket:0xffffff});
        b.group.matrixAutoUpdate=false;
        b.group.traverse(o=>{ if(o.isMesh)o.castShadow=o.receiveShadow=true; });
        scene.add(b.group);
      }
      return crowd[i];
    };
    return {...model,parts,crowd,body,used:0};
  });
  const color=new T.Color();
  return run=>{
    for(const model of models){
      model.used=0;
      for(const {mesh} of model.parts)mesh.count=0;
      for(const b of model.crowd)b.group.visible=false;
    }
    for(const r of run.riders){
      const {x,z,yaw,speed,turn}=r;
      const model=models[+r.board], {group,pose,parts}=model;
      const u=sin(yaw)*2,v=cos(yaw)*2;
      const h=world.surface||world.ground;
      const pitch=atan((h(x+u,z-v)-h(x-u,z+v))/4);
      const roll=atan((h(x+v,z+u)-h(x-v,z-u))/4*cos(pitch));
      group.position.set(x,h(x,z)+.05,z);
      group.rotation.set(pitch,-yaw,roll,'YXZ');
      group.scale.setScalar(r.size);
      const state={time:run.time+r.phase,speed,turn,bank:roll,crash:min(1,r.crash*3),fallSide:r.fallSide,
        tuck:clamp((speed-11)/9,0,.7)*(1-min(1,1.4*Math.abs(turn))),brake:r.brake||0,
        steer:turn,flex:min(1,1.3*Math.abs(turn))};
      pose(state);
      group.updateMatrixWorld(true);
      color.setHex(r.jacket);
      for(const {mesh,part} of parts){
        if(part.name==='Jacket'||part.name==='Sleeve')mesh.setColorAt(mesh.count,color);
        mesh.setMatrixAt(mesh.count++,part.matrixWorld);
      }
      if(!kit.ready)continue;
      const b=model.body(model.used++);
      b.group.visible=true;
      b.group.matrix.copy(group.matrix);
      b.paint(r.jacket,crowdSuit(r));
      b.lod(hypot(x-run.x,z-run.z)+4);
      b.wear(crowdWear(r));
      b.update(model.rig,state);
    }
    for(const model of models)for(const {mesh} of model.parts){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  };
}
