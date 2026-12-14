// Friend races in free ride. Anyone in a room picks a lift base below them as
// the finish. Everyone who joins lines up at the start, counts down together
// and races down any line they like. Each rider times their own run, so a
// slow connection never costs anyone time.
import { cleanName } from './net.js';

export const COUNTDOWN=15;   // seconds from the call to the start
export const FINISH=40;      // metres from the lift base: you can board the lift from 45 m
const {hypot,sin,cos,atan2,round,ceil}=Math;

export const raceId=()=>Math.random().toString(36).slice(2,8);

// Lift bases a race could end at: clearly below the start and a real run away.
export function finishOptions(world,x,z,altitude,limit=4){
  return world.lifts.map((lift,index)=>{
    if(lift.underground)return null;
    const [fx,fz]=lift.points[0], distance=hypot(fx-x,fz-z), drop=altitude-world.ground(fx,fz);
    return distance>180 && distance<3600 && drop>45 ? {lift:index,name:lift.name||'Lift '+(index+1),fx,fz,distance,drop} : null;
  }).filter(Boolean).sort((a,b)=>a.distance-b.distance).slice(0,limit);
}

// Riders line up side by side behind the start, alternating left and right.
export function slot(race,n){
  const side=n%2?1:-1, row=ceil(n/2);
  const yaw=race.yaw, across=side*row*3.2, back=row*1.5;
  return {x:race.x+cos(yaw)*across-sin(yaw)*back,z:race.z+sin(yaw)*across+cos(yaw)*back,yaw};
}

export const raceTime=t=>{
  const cs=round(t*100);
  return Math.floor(cs/6000)+':'+((cs%6000)/100).toFixed(2).padStart(5,'0');
};

export class Race {
  constructor(call,now){
    Object.assign(this,{id:call.id,by:cleanName(call.by)||'Rider',resort:call.resort,x:+call.x,z:+call.z,
      yaw:+call.yaw,lift:call.lift|0,name:String(call.name||'Lift').slice(0,40),fx:+call.fx,fz:+call.fz});
    this.startAt=now+Math.max(0,Math.min(COUNTDOWN,+call.startsIn||0));
    this.riders=new Map();   // name -> {time|null}
    this.joined=false;this.finished=null;
  }
  static valid(call){
    return call && typeof call.id==='string' && typeof call.resort==='string' &&
      ['x','z','yaw','fx','fz','startsIn'].every(k=>Number.isFinite(call[k])) && Number.isInteger(call.lift);
  }
  call(now,by){
    return {t:'start',id:this.id,by,resort:this.resort,x:this.x,z:this.z,yaw:this.yaw,lift:this.lift,
      name:this.name,fx:this.fx,fz:this.fz,startsIn:Math.max(0,this.startAt-now)};
  }
  countdown(now){return Math.max(0,this.startAt-now);}
  open(now){return now<this.startAt;}
  elapsed(now){return Math.max(0,now-this.startAt);}
  left(x,z){return hypot(this.fx-x,this.fz-z);}
  add(name){
    name=cleanName(name)||'Rider';
    if(!this.riders.has(name))this.riders.set(name,{time:null});
    return this.riders.size-1;
  }
  result(name,time){
    name=cleanName(name)||'Rider';
    if(!Number.isFinite(time)||time<=0||time>3600)return false;
    const r=this.riders.get(name)||{time:null};
    if(r.time!==null)return false;
    r.time=time;
    this.riders.set(name,r);
    return true;
  }
  // Check the finish once per frame. Returns the time on the frame you cross.
  cross(run,now){
    if(!this.joined||this.finished!==null||this.open(now)||run.ride)return null;
    if(this.left(run.x,run.z)>FINISH)return null;
    this.finished=this.elapsed(now);
    return this.finished;
  }
  place(name){
    const time=this.riders.get(cleanName(name)||'Rider')?.time;
    if(time===null||time===undefined)return 0;
    return 1+[...this.riders.values()].filter(r=>r.time!==null&&r.time<time).length;
  }
  standings(){
    return [...this.riders].map(([name,{time}])=>({name,time}))
      .sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||a.name.localeCompare(b.name));
  }
  done(){return [...this.riders.values()].every(r=>r.time!==null);}
  heading(){return atan2(this.fx-this.x,this.z-this.fz);}
}

export const ordinal=n=>n+(['th','st','nd','rd'][n%100>10&&n%100<14?0:n%10]||'th');
