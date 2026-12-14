// Ride with friends. Browsers find each other through public Nostr relays
// (Trystero) and then stream rider state to each other over WebRTC, so the
// game stays a set of static files with no server of its own.
const APP='haute-trace.free-ride';
const RATE=1/12;            // seconds between state messages
const DELAY=.14;            // render remote riders this far in the past
const STALE=6;              // seconds without a message before a rider disappears
const palette=[0x7d3cff,0x00a86b,0xf2b705,0xe83e8c,0x1f6fff,0x00b3b3,0xff7a00,0x6b8e23];
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const roomCode=()=>Array.from({length:5},()=>alphabet[Math.floor(Math.random()*alphabet.length)]).join('');
export const cleanCode=code=>String(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12);
export const cleanName=name=>String(name||'').replace(/\s+/g,' ').trim().slice(0,16);
export const inviteLink=code=>location.origin+location.pathname+'?ride='+encodeURIComponent(code);

const round=(v,d=100)=>Math.round(v*d)/d;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const lerp=(a,b,t)=>a+(b-a)*t;
const angle=(a,b,t)=>a+wrap(b-a)*t;
const numeric=['x','z','alt','speed','edge','tuck','brake','air','spin','flip','cork','grip','crash','lt'];
const angular=['yaw','heading'];

// One message describes the rider fully, so a late joiner never waits for a
// separate hello and a dropped packet never leaves a stale name or board.
export function snapshot(run,resort,name){
  if(!run?.free)return {n:name,r:null};
  const lift=run.ride?run.course.lifts.indexOf(run.ride.lift):-1;
  return {n:name,r:resort,b:run.board?1:0,
    x:round(run.x),z:round(run.z),alt:round(run.altitude),yaw:round(run.yaw,1000),heading:round(run.heading??run.yaw,1000),
    speed:round(run.speed),edge:round(run.edge??run.turn),tuck:round(run.tuck),brake:round(run.brakeAmount??+run.brake),
    air:round(run.air),spin:round(run.spin,1000),flip:round(run.flip,1000),cork:round(run.cork||0,1000),grip:round(run.grip||0),
    crash:round(run.crash),gd:run.grabDir||'',td:run.trickDir||'',l:lift,lt:round(run.ride?.t||0,10000)};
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
  for(const k of numeric)out[k]=lerp(a[k],b[k],t);
  for(const k of angular)out[k]=angle(a[k],b[k],t);
  return out;
}

export class Crew {
  constructor({onChange=()=>{},onNotice=()=>{},onRace=()=>{},onPeer=()=>{}}={}){
    Object.assign(this,{onChange,onNotice,onRace,onPeer,room:null,code:'',name:'Rider',riders:new Map(),sent:0,status:'offline'});
    addEventListener('pagehide',()=>this.leave());
  }
  get size(){return [...this.riders.values()].filter(r=>r.name).length;}
  async join(code,name){
    code=cleanCode(code);
    if(!code)throw Error('Enter a room code');
    this.leave();
    this.name=cleanName(name)||'Rider';
    this.code=code;
    this.status='connecting';
    this.onChange();
    const {joinRoom}=await import('./vendor/trystero.js');
    if(this.code!==code)return;
    const room=this.room=joinRoom({appId:APP,identity:'none'},'ride-'+code);
    const action=room.makeAction('rider');
    this.send=data=>action.send(data).catch(()=>{});
    action.onMessage((data,{userId})=>this.receive(userId,data));
    const race=room.makeAction('race');
    this.sendRace=data=>race.send(data).catch(()=>{});
    race.onMessage(data=>{ if(data && typeof data==='object')this.onRace(data); });
    room.onUserJoin(({userId})=>{
      this.riders.set(userId,this.riders.get(userId)||{id:userId,samples:[],color:this.color(userId)});
      this.sent=0;
      this.onPeer(userId);
      this.onChange();
    });
    room.onUserLeave(({userId})=>{
      const r=this.riders.get(userId);
      this.riders.delete(userId);
      if(r?.name)this.onNotice(r.name+' left');
      this.onChange();
    });
    room.onError?.(()=>{});
    this.status='online';
    this.onChange();
  }
  leave(){
    const room=this.room;
    this.room=null;this.send=null;this.sendRace=null;this.riders.clear();this.status='offline';
    room?.leave().catch(()=>{});
    this.onChange();
  }
  color(id){
    let h=0;
    for(const c of id)h=(h*31+c.charCodeAt(0))>>>0;
    return palette[h%palette.length];
  }
  receive(id,data){
    if(!data || typeof data!=='object')return;
    const rider=this.riders.get(id)||{id,samples:[],color:this.color(id)};
    this.riders.set(id,rider);
    const name=cleanName(data.n)||'Rider';
    const fresh=!rider.name;
    rider.name=name;
    rider.board=!!data.b;
    rider.resort=typeof data.r==='string'?data.r:null;
    rider.heard=performance.now()/1000;
    if(rider.resort){
      const sample={at:rider.heard,l:-1,gd:'',td:''};
      for(const k of [...numeric,...angular])sample[k]=Number.isFinite(data[k])?data[k]:0;
      sample.l=Number.isInteger(data.l)?data.l:-1;
      sample.gd=typeof data.gd==='string'?data.gd.slice(0,12):'';
      sample.td=typeof data.td==='string'?data.td.slice(0,12):'';
      const last=rider.samples.at(-1);
      if(last && last.l!==sample.l)rider.samples=[];
      rider.samples.push(sample);
      if(rider.samples.length>12)rider.samples.shift();
    }else rider.samples=[];
    if(fresh){this.onNotice(name+' joined');this.onChange();}
  }
  // Called every frame. Throttles itself to the send rate.
  publish(run,resort,now=performance.now()/1000){
    if(!this.send || now-this.sent<RATE)return;
    this.sent=now;
    this.send(snapshot(run,resort,this.name));
  }
  // Remote riders on this resort, each blended to the render time.
  visible(resort,now=performance.now()/1000){
    const out=[];
    for(const r of this.riders.values()){
      if(!r.name || r.resort!==resort || now-r.heard>STALE)continue;
      const state=blend(r.samples,now-DELAY);
      if(state)out.push({id:r.id,name:r.name,board:r.board,color:r.color,state});
    }
    return out;
  }
  list(){
    return [...this.riders.values()].filter(r=>r.name).map(r=>({id:r.id,name:r.name,resort:r.resort,
      state:r.samples.at(-1)||null}));
  }
}
