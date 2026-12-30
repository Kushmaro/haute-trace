// Ride with friends. Browsers find each other through public Nostr relays
// (Trystero) and then stream rider state to each other over WebRTC, so the
// game stays a set of static files with no server of its own.
import { moves } from './freestyle.js';
import { JACKETS, cleanLook, outfit } from './rider.js';

const APP='haute-trace.free-ride';
const RATE=1/12;            // seconds between state messages
const DELAY=.14;            // render remote riders this far in the past
const STALE=6;              // seconds without a message before a rider disappears
const QUIET=1.5;            // seconds without a message before a rider shows as reconnecting
// Relays used to find each other. Everyone shuffles the same public list the
// same way, so a client on Trystero's default of 5 still shares the first 5;
// the extra 3 keep a room working while a few public relays are down.
export const RELAYS=8;
const palette=[0x7d3cff,0x00a86b,0xf2b705,0xe83e8c,0x1f6fff,0x00b3b3,0xff7a00,0x6b8e23];
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const direction=d=>typeof d==='string' && Object.hasOwn(moves,d) ? d : '';
// Quick calls on keys 1 to 4. Only the index travels, so nobody can put text on your screen.
export const SHOUTS=['Hey!','Follow me','Wait up','Race you!'];
const HEARD=4;              // seconds a shout stays over the rider

export const roomCode=()=>Array.from({length:5},()=>alphabet[Math.floor(Math.random()*alphabet.length)]).join('');
export const cleanCode=code=>String(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12);
export const cleanName=name=>String(name||'').replace(/\s+/g,' ').trim().slice(0,16);
export const inviteLink=code=>location.origin+location.pathname+'?ride='+encodeURIComponent(code);

const round=(v,d=100)=>Math.round(v*d)/d;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const lerp=(a,b,t)=>a+(b-a)*t;
const angle=(a,b,t)=>a+wrap(b-a)*t;
const poseMin={grind:0,slide:-1,press:-1,balance:-1,tweak:-1,stance:0,landing:0,rebound:0,charge:0,spot:0,pop:0,wind:-1,
  flex:0,release:0,butter:0,butterSpin:-1,popFoot:-1,crashSide:-1,slam:0,catchTurn:-1};
const numeric=['x','z','alt','speed','edge','tuck','brake','air','spin','flip','cork','grip','crash','lt','stride'];
const continuous=[...numeric,...Object.keys(poseMin)];
// How a rider is moving themselves along: skating, a board's scoot, or walking uphill.
const GAITS=['skate','scoot','walk'];
const angular=['yaw','heading'];

// Older clients omit these poses. A missing or malformed value is neutral.
function poseState(data){
  const pose={switchStance:+(data.switchStance===true||data.switchStance===1),goofy:data.goofy===true,
    boardType:['powder','freestyle'].includes(data.boardType)?data.boardType:'all-mountain'};
  for(const k in poseMin){
    const v=k==='charge'?data.chargePose??data.charge:data[k];
    pose[k]=Number.isFinite(v)?round(Math.max(poseMin[k],Math.min(1,v))):0;
  }
  return pose;
}

// One message describes the rider fully, so a late joiner never waits for a
// separate hello and a dropped packet never leaves a stale name or board.
export function snapshot(run,resort,name,said=null){
  const shout=said?{sh:said.i,sq:said.seq}:{};
  if(!run?.free)return {n:name,r:null,...shout};
  const lift=run.ride?run.course.lifts.indexOf(run.ride.lift):-1;
  const look=cleanLook(run.look);
  return {n:name,r:resort,b:run.board?1:0,j:look.jacket??-1,p:look.pants??-1,h:look.helmet??-1,d:look.deck??-1,ha:look.hat??-1,sc:look.scarf??-1,
    x:round(run.x),z:round(run.z),alt:round(run.altitude),yaw:round(run.yaw,1000),heading:round(run.heading??run.yaw,1000),
    speed:round(run.speed),edge:round(run.edge??run.turn),tuck:round(run.tuck),brake:round(run.brakeAmount??+run.brake),
    air:round(run.air),spin:round(run.spin,1000),flip:round(run.flip,1000),cork:round(run.cork||0,1000),grip:round(run.grip||0),
    crash:round(run.crash),stride:round(run.stride||0),ga:run.gait||'',gd:run.grabDir||'',td:run.trickDir||'',l:lift,lt:round(run.ride?.t||0,10000),
    reverse:!!run.ride?.reverse,...poseState(run),...shout};
}

// Where a friend is on the map: a lift rider is where their chair is, not where they boarded.
export function placeOf(world,s){
  const lift=s.l>=0?world.lifts[s.l]:null;
  if(lift?.at){const p=lift.at(s.lt,s.reverse);return {x:p.x,z:p.z,yaw:p.yaw,lift};}
  return {x:s.x,z:s.z,yaw:s.heading,lift:null};
}

// Interpolate between the two messages around the render time. Discrete
// fields (trick names, lift, board) come from the newer one.
export function blend(samples,at){
  if(!samples.length)return null;
  let i=samples.length-1;
  while(i>0 && samples[i-1].at>at)i--;
  const b=samples[i], a=samples[i-1];
  if(!a || at>=b.at){
    // Past the newest message: carry the rider forward briefly along their line.
    const ahead=Math.min(.2,Math.max(0,at-b.at));
    const out={...b};
    if(b.l<0 && !b.crash){out.x+=Math.sin(b.heading)*b.speed*ahead;out.z-=Math.cos(b.heading)*b.speed*ahead;}
    return out;
  }
  const t=Math.min(1,Math.max(0,(at-a.at)/Math.max(1e-3,b.at-a.at)));
  const out={...b};
  // Lift rides and respawns jump; never slide a rider across the mountain.
  if(a.l!==b.l || Math.hypot(b.x-a.x,b.z-a.z)>60)return out;
  for(const k of continuous)out[k]=lerp(a[k]??0,b[k]??0,t);
  for(const k of angular)out[k]=angle(a[k],b[k],t);
  if(a.butterSpin&&a.switchStance!==b.switchStance){
    out.butterSpin-=Math.sign(a.butterSpin)*.5*(1-t);
    out.press=lerp(-a.press,b.press,t);
  }
  // Landing clears the turn counters. Express the last airborne pose in
  // the new stance and finish the small remaining angle without rewinding.
  if(a.spin&&!b.spin){
    const spin=a.spin+((a.switchStance||0)-(b.switchStance||0))*.5;
    out.spin=(spin-Math.round(spin))*(1-t);
  }
  if(a.flip&&!b.flip)out.flip=(a.flip-Math.round(a.flip))*(1-t);
  return out;
}

export class Crew {
  // `load` resolves to Trystero; tests pass a stand-in so they never touch the network.
  constructor({onChange=()=>{},onNotice=()=>{},onRace=()=>{},onPeer=()=>{},onPeerLeave=()=>{},onLeave=()=>{},onShout=()=>{},
    load=()=>import('./vendor/trystero.js')}={}){
    Object.assign(this,{onChange,onNotice,onRace,onPeer,onPeerLeave,onLeave,onShout,load,room:null,code:'',name:'Rider',riders:new Map(),sent:0,swept:0,
      status:'offline',error:'',attempt:0,said:null,seq:0});
    globalThis.addEventListener?.('pagehide',()=>this.leave());
    for(const e of ['online','offline'])globalThis.addEventListener?.(e,()=>this.onChange());
  }
  // One rule for the list, the count, Go to and the slope: a rider is here
  // while their messages keep arriving.
  live(r,now=performance.now()/1000){return !!r?.name && now-r.heard<=STALE;}
  count(now=performance.now()/1000){return [...this.riders.values()].filter(r=>this.live(r,now)).length;}
  get size(){return this.count();}
  // What the room feels like right now, for the chip: offline, connecting,
  // no-internet, waiting (nobody else yet), lost (everyone went quiet) or live.
  health(now=performance.now()/1000){
    if(this.status!=='online')return this.status;
    if(globalThis.navigator?.onLine===false)return 'no-internet';
    const here=[...this.riders.values()].filter(r=>this.live(r,now));
    if(!here.length)return 'waiting';
    return here.every(r=>now-r.heard>QUIET)?'lost':'live';
  }
  async join(code,name){
    code=cleanCode(code);
    if(!code)throw Error('Enter a room code');
    this.leave();
    const attempt=this.attempt;   // leave() moved it on; a later leave or join moves it again
    this.name=cleanName(name)||'Rider';
    this.code=code;
    this.status='connecting';this.error='';
    this.onChange();
    let room;
    try{
      const {joinRoom}=await this.load();
      if(attempt!==this.attempt)return false;
      room=joinRoom({appId:APP,identity:'none',relayConfig:{redundancy:RELAYS}},'ride-'+code);
    }catch(error){
      if(attempt!==this.attempt)return false;
      this.status='offline';this.error=error?.message||'Connection failed';
      this.onChange();
      throw error;
    }
    this.room=room;
    const current=()=>this.room===room;
    const action=room.makeAction('rider'), race=room.makeAction('race');
    this.send=data=>action.send(data).catch(()=>{});
    this.sendRace=(data,target)=>race.send(data,{target}).catch(()=>{});
    action.onMessage((data,{userId})=>{ if(current())this.receive(userId,data); });
    race.onMessage((data,{userId})=>{ if(current() && data && typeof data==='object')this.onRace(data,userId); });
    room.onUserJoin(({userId})=>{
      if(!current())return;
      this.riders.set(userId,this.riders.get(userId)||{id:userId,samples:[],color:this.color(userId)});
      this.sent=0;
      this.onPeer(userId);
      this.onChange();
    });
    room.onUserLeave(({userId})=>{
      if(!current())return;
      const r=this.riders.get(userId);
      this.riders.delete(userId);
      this.onPeerLeave(userId);
      if(r?.name)this.onNotice(r.name+' left');
      this.onChange();
    });
    room.onError?.(error=>{
      if(!current())return;
      this.error=error?.message||String(error?.code||'Connection problem');
      this.onNotice('Connection problem · '+this.error);
    });
    this.status='online';
    this.onChange();
    return true;
  }
  leave(){
    const room=this.room;
    this.onLeave();  // Withdraw from the old race while its channel is still available.
    this.attempt++;
    this.room=null;this.send=null;this.sendRace=null;this.riders.clear();this.status='offline';
    room?.leave().catch(()=>{});
    this.onChange();
  }
  color(id){
    let h=0;
    for(const c of id)h=(h*31+c.charCodeAt(0))>>>0;
    return palette[h%palette.length];
  }
  receive(id,data,now=performance.now()/1000){
    if(!data || typeof data!=='object')return;
    const rider=this.riders.get(id)||{id,samples:[],color:this.color(id)};
    this.riders.set(id,rider);
    const name=cleanName(data.n)||'Rider', was=rider.key, fresh=!this.live(rider,now);
    rider.name=name;
    rider.board=!!data.b;
    // Their own jacket if they picked one from the list, else a colour from their id.
    const look=cleanLook({jacket:data.j,pants:data.p,helmet:data.h,deck:data.d,hat:data.ha,scarf:data.sc});
    rider.color=look.jacket!==undefined?JACKETS[look.jacket]:this.color(id);
    rider.outfit={...outfit(rider.board,look),jacket:rider.color};
    rider.resort=typeof data.r==='string'?data.r:null;
    rider.heard=now;
    // The newest shout rides along in every message; a new number means a new shout.
    // A rider who was away (or just arrived) only shows shouts made after this moment.
    const seq=Number.isInteger(data.sq)?data.sq:0;
    if(!fresh && seq!==rider.seq && SHOUTS[data.sh]){
      rider.shout={text:SHOUTS[data.sh],at:now};
      this.onShout(name,SHOUTS[data.sh],id);
    }
    rider.seq=seq;
    if(rider.resort){
      const sample={at:now,reverse:data.reverse===true,...poseState(data)};
      for(const k of [...numeric,...angular])sample[k]=Number.isFinite(data[k])?data[k]:0;
      sample.l=Number.isInteger(data.l)?data.l:-1;
      // Only directions the rider model can pose. Anything else is neutral.
      sample.gd=direction(data.gd);
      sample.td=direction(data.td);
      sample.ga=GAITS.includes(data.ga)?data.ga:'';
      const last=rider.samples.at(-1);
      if(last && last.l!==sample.l)rider.samples=[];
      rider.samples.push(sample);
      if(rider.samples.length>12)rider.samples.shift();
    }else rider.samples=[];
    // Redraw lists only when something they show changes, never per position.
    rider.key=[name,rider.board,Object.values(rider.outfit).join(','),rider.resort,rider.samples.at(-1)?.l>=0].join('|');
    if(fresh && !was)this.onNotice(name+' joined');
    if(fresh || rider.key!==was)this.onChange();
  }
  // Called every frame. Throttles itself to the send rate and notices riders
  // that went quiet, so the list and count drop them at the same moment.
  publish(run,resort,now=performance.now()/1000){
    if(now-this.swept>1){
      this.swept=now;
      let changed=false;
      for(const r of this.riders.values()){
        const quiet=!!r.name && !this.live(r,now), lost=!quiet && now-r.heard>QUIET;
        if(quiet!==!!r.quiet){r.quiet=quiet;changed=true;}
        if(lost!==!!r.lost){r.lost=lost;changed=true;}
      }
      const health=this.health(now);
      if(health!==this.felt){this.felt=health;changed=true;}
      if(changed)this.onChange();
    }
    if(!this.send || now-this.sent<RATE)return;
    this.sent=now;
    this.send(snapshot(run,resort,this.name,this.said));
  }
  // Send one of the quick calls. It goes out with the next message, within a twelfth of a second.
  shout(i,now=performance.now()/1000){
    if(!SHOUTS[i]||!this.room||now-(this.said?.at??-9)<1)return false;
    this.said={i,seq:++this.seq,at:now};
    this.sent=0;
    return true;
  }
  // Remote riders on this resort, each blended to the render time.
  visible(resort,now=performance.now()/1000){
    const out=[];
    for(const r of this.riders.values()){
      if(!this.live(r,now) || r.resort!==resort)continue;
      const state=blend(r.samples,now-DELAY);
      const say=r.shout && now-r.shout.at<HEARD ? r.shout.text : '';
      if(state)out.push({id:r.id,name:r.name,board:r.board,color:r.color,outfit:r.outfit,state,say,lost:now-r.heard>QUIET});
    }
    return out;
  }
  list(now=performance.now()/1000){
    return [...this.riders.values()].filter(r=>this.live(r,now)).map(r=>({id:r.id,name:r.name,resort:r.resort,
      state:r.samples.at(-1)||null,lost:now-r.heard>QUIET,color:r.color}));
  }
}
