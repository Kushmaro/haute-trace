import { linePoint } from './park-lines.js';

// The tops of the six-metre Blender jibs follow the same grade as their
// approach. A close, straight ride-on catches without an assist button.
export function railAt(run,x,z,assist){
  if(run.speed<2.5)return;
  const lane=run.course.parkAt?.(x,z);
  if(!lane)return;
  const {line,s,u}=lane;
  const f=line.features.find(p=>(p.kind==='box'||p.kind==='rail')&&s>=p.start&&s<p.s+2.55);
  if(!f||f===run.lastRail)return;
  const angle=run.heading-line.yaw;
  if(Math.cos(angle)<(assist?.84:.95))return;
  const reach=(f.kind==='box'?.38:.16)+(assist?.45:0);
  if(Math.abs(u)>reach)return;
  // Absorb the small roll at the entrance. A deliberate ollie still flies
  // over the approach and can land on the metal from above.
  if(s<f.s-3)return run.air?undefined:{approach:true};
  const y=f.floor+f.h+f.pitch*(s-f.s);
  if(!run.air&&Math.abs(run.course.surface(x,z)-y)>.14)return;
  return {line,f,s,y,distance:0,points:0,offset:u/reach*.44+Math.sin(angle)*.65};
}

function style(run,dir){
  const side=dir.endsWith('left')?-1:dir.endsWith('right')?1:
    !run.board&&run.rail.f.kind==='rail'?1:0;
  const end=dir.startsWith('up')?1:dir.startsWith('down')?-1:0;
  const tip=end>0?'Nose':'Tail';
  const name=side ? end?tip+'slide':run.board?'Boardslide':'Ski slide' : end?tip+' press':'50-50';
  return {name,side,end};
}

export function lockRail(run,hit,keys){
  const {line,s,offset}=hit;
  run.rail=hit;
  hit.tuck=run.tuck;
  run.railPhase=(s-hit.f.s+3)/6;
  hit.dir=keys.railDir||(Math.abs(run.slide)===1?(run.slide<0?'left':'right'):keys.trickDir||'');
  hit.style=style(run,hit.dir);
  run.clearAir();
  run.clearPress();
  run.balance=offset;
  run.brake=false;
  run.tuck=run.brakeAmount=0;
  run.charge=run.turn=run.edge=run.slip=run.lift=run.stride=0;
  run.wasGround=run.gv=undefined;
  run.previousJump=!!keys.jump;
  run.yaw=run.heading=line.yaw;
  Object.assign(run,linePoint(line,s));
  run.locate();
}

export function rideRail(run,keys,dt){
  const r=run.rail,{f,line}=r;
  const dir=keys.railDir||keys.trickDir;
  if(dir&&dir!==r.dir){r.style=style(run,dir);r.dir=dir;}
  const {name,side,end}=r.style;
  const blend=1-Math.exp(-dt*11);
  run.grind+=(1-run.grind)*blend;
  run.slide+=Math.max(-dt*5.8,Math.min(dt*5.8,(side-run.slide)*blend));
  run.press+=(end-run.press)*blend;
  // An off-centre catch and a press both pull towards the edge. A short
  // counter-steer recovers balance, while holding it too long tips you off.
  run.pressTime=end?run.pressTime+dt:0;
  run.balance+=dt*(run.balance*(1.35+run.pressDifficulty)+(keys.steer||0)*3.25+side*.37+end*.31);
  if(Math.abs(run.balance)>1)return run.fall();
  const grade=Math.hypot(1,f.pitch);
  run.speed=Math.max(1,run.speed-dt*(9.81*f.pitch/grade+(f.kind==='rail'?.48:.93)));
  const ds=Math.min(f.s+3-r.s,run.speed*dt/grade);
  r.s+=ds;
  // Keep the last phase through the release, including a pop midway.
  run.railPhase=(r.s-f.s+3)/6;
  r.distance+=ds*grade;
  r.points+=ds*grade*(20+10*Math.abs(side)+8*Math.abs(end));
  Object.assign(run,linePoint(line,r.s));
  run.locate();
  const pop=keys.jump&&!run.previousJump;
  run.previousJump=!!keys.jump;
  if(!pop&&r.s<f.s+3)return;
  if(r.distance>.45){
    const points=Math.round(r.points);
    run.chain={name:[run.chain?.name,name].filter(Boolean).join(' + '),points:(run.chain?.points||0)+points};
  }
  run.lastRail=f;
  run.rail=null;
  run.launch(pop?3.9:1.55,0,-f.pitch);
}
