// Friend races in free ride. Anyone in a room picks a lift base below them as
// the finish. Everyone who joins lines up at the start, counts down together
// and races down any line they like. Each rider times their own run, so a
// slow connection never costs anyone time.
import { cleanName } from './net.js';

export const COUNTDOWN=15;   // seconds from the call to the start
export const FINISH=40;      // metres from the lift base: you can board the lift from 45 m
export const TOP_SPEED=40;   // m/s, above the rider's 39 m/s cap: no real run beats the straight line at this speed
export const ME='me';        // this device's key in the standings; peers are keyed by their stable user ID
const {hypot,sin,cos,atan2,round}=Math;

export const raceId=()=>Math.random().toString(36).slice(2,8);

// Lift bases a race could end at: clearly below the start and a real run away.
export function finishOptions(world,x,z,altitude,limit=4){
  return world.lifts.map((lift,index)=>{
    if(lift.underground)return null;
    const [fx,fz]=lift.points[0], distance=hypot(fx-x,fz-z), drop=altitude-world.ground(fx,fz);
    return distance>180 && distance<3600 && drop>45 ? {lift:index,name:lift.name||'Lift '+(index+1),fx,fz,distance,drop} : null;
  }).filter(Boolean).sort((a,b)=>a.distance-b.distance).slice(0,limit);
}

// A ride can be reused for a race or a jump to a friend only while the scene is
// live on that mountain. From the menu the view is disposed and must be rebuilt.
export const resumable=(state,run,course,world,scene)=>
  !!(scene && run?.free && course===world && (state==='riding'||state==='paused'));

// Every client counts the same clear spots. Fill another row when the
// street is narrow and never put a rider on the far side of a wall.
export function slot(race,n=race.slot,world){
  const {x,z,yaw}=race, c=cos(yaw),s=sin(yaw);
  for(let row=0;row<=9;row++)for(const col of row?[1,-1,0,2,-2,3,-3]:[0,1,-1,2,-2,3,-3]){
    const dx=c*col*3.2-s*row*3, dz=s*col*3.2+c*row*3, d=hypot(dx,dz);
    if(world && (world.houseAt(x+dx,z+dz,1) ||
      d && world.clearDistance(x,z,dx/d,dz/d,d)<d))continue;
    if(n--===0)return {x:x+dx,z:z+dz,yaw};
  }
  return null;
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
    this.slot=call.slot??0;  // The host starts in the centre.
    this.slots=new Map();
    this.riders=new Map();   // user ID -> {name, time|null}
    this.joined=false;this.finished=null;this.withdrawn=false;this.dismissed=false;
    this.minTime=hypot(this.fx-this.x,this.fz-this.z)/TOP_SPEED;
  }
  static valid(call){
    return call && typeof call.id==='string' && typeof call.resort==='string' &&
      Number.isSafeInteger(call.slot) && call.slot>0 &&
      ['x','z','yaw','fx','fz','startsIn'].every(k=>Number.isFinite(call[k])) && Number.isInteger(call.lift);
  }
  // Reserve a position in each invitation. Guests can join simultaneously,
  // before they have received any of the other riders' messages.
  invite(id,now){
    if(!this.slots.has(id))this.slots.set(id,this.slots.size+1);
    return {t:'start',id:this.id,by:this.by,slot:this.slots.get(id),resort:this.resort,x:this.x,z:this.z,yaw:this.yaw,lift:this.lift,
      name:this.name,fx:this.fx,fz:this.fz,startsIn:Math.max(0,this.startAt-now)};
  }
  countdown(now){return Math.max(0,this.startAt-now);}
  open(now){return !this.withdrawn && !this.dismissed && now<this.startAt;}
  elapsed(now){return Math.max(0,now-this.startAt);}
  left(x,z){return hypot(this.fx-x,this.fz-z);}
  // Keyed by ID so two riders called Sam keep their own time.
  add(id,name){
    id=String(id);
    if(!this.riders.has(id))this.riders.set(id,{name:cleanName(name)||'Rider',time:null});
  }
  remove(id){
    if(this.riders.get(String(id))?.time===null)return this.riders.delete(String(id));
    return false;
  }
  result(id,time,name){
    id=String(id);
    if(!Number.isFinite(time)||time<this.minTime||time>3600)return false;
    const r=this.riders.get(id)||{name:cleanName(name)||'Rider',time:null};
    if(r.time!==null)return false;
    r.time=time;
    this.riders.set(id,r);
    return true;
  }
  // Moving by map, Go to, restart or resort change ends your run.
  withdraw(){
    if(!this.joined||this.finished!==null)return false;
    this.joined=false;this.withdrawn=true;
    this.riders.delete(ME);
    return true;
  }
  dismiss(){
    if(this.withdrawn||this.finished!==null)this.dismissed=true;
  }
  // Check the finish once per frame. Returns the time on the frame you cross.
  cross(run,now){
    if(!this.joined||this.finished!==null||this.open(now)||run.ride)return null;
    if(this.left(run.x,run.z)>FINISH||this.elapsed(now)<this.minTime)return null;
    this.finished=this.elapsed(now);
    return this.finished;
  }
  place(id){
    const time=this.riders.get(String(id))?.time;
    if(time===null||time===undefined)return 0;
    return 1+[...this.riders.values()].filter(r=>r.time!==null&&r.time<time).length;
  }
  standings(){
    return [...this.riders].map(([id,{name,time}])=>({id,name,time}))
      .sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||a.name.localeCompare(b.name));
  }
  done(){return [...this.riders.values()].every(r=>r.time!==null);}
  heading(){return atan2(this.fx-this.x,this.z-this.fz);}
}

export const ordinal=n=>n+(['th','st','nd','rd'][n%100>10&&n%100<14?0:n%10]||'th');
