import { keyNames, moves, padDirection, readControls } from './freestyle.js';
import { gamepad } from './gamepad.js';
import { boards } from './snowboard.js';
import { Practice } from './rewind.js';
import { helmetLook } from './helmet-look.js';
import { FreeRide, loadResort, resorts, areaAt, areaStart, liftName } from './resort.js';
import { inTunnel, liftKind } from './lifts.js';
import { mountAtlas, drawRadar, colors } from './atlas.js';
import { makeCourse, Run, trails } from './course.js';
import { loadAlps } from './horizon.js';
import { graphics } from './graphics.js';
import { loadKit } from './kit.js';
import { trailMap } from './map.js';
import { MountainAudio } from './audio.js';
import { View, riderPreview } from './view.js';
import { maxRiders } from './traffic.js';
import { LOOKS, outfit, cleanLook } from './rider.js';
import { record, playback } from './ghost.js';
import { Crew, roomCode, cleanCode, cleanName, inviteLink, placeOf, SHOUTS } from './net.js';
import { terraceMix } from './venues.js';
import { snowAt } from './snow-conditions.js';
import { Race, raceId, finishOptions, slot, raceTime, ordinal, resumable, COUNTDOWN, ME } from './race.js';

const $ = id => document.getElementById(id);
const audio = new MountainAudio();
function loading(text,part){
  const bar=$('loading');
  bar.hidden=part>=1;
  bar.firstChild.textContent=text;
  bar.style.setProperty('--part',part);
  bar.setAttribute('aria-valuenow',Math.round(part*100));
}
// The models arrive with the map. Without them the built-in shapes still work.
const loadRide=async id=>(await Promise.all([loadResort(id),loadKit(),loadAlps()]))[0];
const panel = $('panel');
const keys = new Set(), pads={Trick:'',Grab:'',Grind:''};
const touch = [...document.querySelectorAll('#touch button')];
const timeText = t => {
  const cs=Math.round(t*100);
  return Math.floor(cs/6000)+':'+((cs%6000)/100).toFixed(2).padStart(5,'0');
};
const km = c => (c.length/1000).toFixed(2)+' km';
const fmt = score => score.toLocaleString('en-US');
const recordKey = (i,b)=>i+'-'+(b?'board':'ski');
let prefs={};
try { prefs=JSON.parse(localStorage.getItem('haute-trace')) || {}; } catch {}
function save() {
  try { localStorage.setItem('haute-trace',JSON.stringify(prefs)); } catch {}
}

if(!Object.hasOwn(graphics,prefs.quality))prefs.quality='auto';
let index=prefs.index??0, board=!!prefs.board, course;
let run, view, mode=0, state='home', previous=0, countdown=0, noticeUntil=0, back;
let samples, best;
let practice=new Practice();
if(!Object.hasOwn(boards,prefs.boardType))prefs.boardType='all-mountain';
function boardSetup(r){
  r.boardType=prefs.boardType;
  r.goofy=r.board&&!!prefs.goofy;
}
let resortId=prefs.resort||'tignes';
let riderCount=Number.isInteger(prefs.riders)?Math.max(0,Math.min(maxRiders,prefs.riders)):12;
const conditions=['Freshly groomed','Tracked afternoon','Fresh snowfall'];
let snowSession=Number.isInteger(prefs.snow)&&conditions[prefs.snow]?prefs.snow:0;
function applySnow(r){
  r.snowSession=snowSession;
  r.snow=snowAt(r);
}
// Fetch the models and the chosen resort while the main menu is up.
Promise.allSettled([loadKit(part=>loading(part<1?'Loading riders and scenery…':'Loading '+resorts[resortId].name+'…',part*.7)),loadResort(resortId),loadAlps()])
  .then(()=>{if(state==='home'&&!$('start').disabled)loading('',1);});
const paused=()=>state==='paused';
const active=()=>state==='countdown'||state==='riding';
const lookAround=helmetLook($('race'),()=>active()&&mode===1&&!inTunnel(run.ride));
function choose(i,b) {
  index=prefs.index=i;
  board=prefs.board=b;
  document.body.classList.toggle('board',board);
  $('skis').setAttribute('aria-pressed',!b);
  $('board').setAttribute('aria-pressed',b);
  const resort=resorts[resortId];
  $('resort').textContent=resort.name;
  $('route').textContent=resort.first+'  ·  Mountain map';
  $('trail').setAttribute('aria-label','Mountain map, '+resort.name+', choose resort or start point');
  save();
}
choose(index,board);
$('skis').onclick=()=>choose(index,false);
$('board').onclick=()=>choose(index,true);

function tool(id,icon,label) {
  $(id).querySelector('use').setAttribute('href','#'+icon);
  $(id).setAttribute('aria-label',label);
  $(id).title=label;
}
function mute(value) {
  prefs.mute=value;
  audio.mute(value);
  tool('volume',value?'muted':'sound',value?'Enable sound':'Mute sound');
  save();
}
mute(!!prefs.mute);
$('volume').onclick=()=>mute(!prefs.mute);
if(!document.fullscreenEnabled) $('full').hidden=true;
$('full').onclick=async()=>{
  if(document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
document.addEventListener('fullscreenchange',()=>tool('full',document.fullscreenElement?'shrink':'expand',document.fullscreenElement?'Exit full screen':'Full screen'));
window.addEventListener('pointerdown',()=>audio.unlock());
document.addEventListener('click',e=>{ if(e.target.closest('button')) audio.play('click'); },true);
function modal(title,html,close,wide=false) {
  back=close;
  $('content').innerHTML='<h2 id="modal-title">'+title+'</h2>'+html;
  panel.classList.toggle('wide',wide);
  if(!panel.open) panel.showModal();
  panel.scrollTop=0;
  // Open on the main action so Enter does the obvious thing.
  ($('content').querySelector('.action')||$('content').querySelector('input'))?.focus({preventScroll:true});
}
function dismiss() { panel.close(); }
$('dismiss').onclick=()=>back();
panel.oncancel=e=>{e.preventDefault();back();};
panel.onclick=e=>{if(e.target===panel) back();};
const action = (id,name,key) => '<button class="slant action" id="'+id+'"'+(key?' data-hotkey="'+key+'"':'')+'>'+name+'</button>';
const row = (label,value)=>'<div class="record">'+label+'<b>'+value+'</b></div>';

function selectTrail(i=index) {
  const preview=makeCourse(i);
  const list=trails.map((t,j)=> (j%2?'':'<h3>'+t.resort+'</h3>')+
    '<button data-id="'+j+'" class="trail-row '+(i===j?'selected':'')+'" aria-pressed="'+(i===j)+'" style="--color:'+t.color+'"><span><b>'+t.name+'</b><small>'+t.level+'</small></span><span>'+km(t)+'</span></button>').join('');
  modal('Arcade races','<p>Fictional gate courses · <button id="records">View records</button></p><div class="trail-layout"><div class="trail-list">'+list+'</div><div class="map">'+trailMap(preview)+'</div></div>'+
    '<div class="legend"><b>'+preview.name+'</b><span>'+preview.gates.length+' gates</span><span>'+preview.ramps.length+' jumps</span></div>'+action('pick','Start race'),dismiss,true);
  for(const button of panel.querySelectorAll('[data-id]')) button.onclick=()=>{
    selectTrail(+button.dataset.id);
    panel.querySelector('.selected').focus({preventScroll:true});
  };
  $('pick').onclick=async()=>{$('pick').disabled=true;await loadKit();if(!$('pick')?.isConnected)return;choose(i,board);launch(preview);};
  $('records').onclick=()=>records(i);
}
$('trail').onclick=()=>mountainMap();
function mapCredits(id){
  const official=id==='val-disere'?'https://www.valdisere.com/live/plan-des-pistes/':
    id==='tignes'?'https://www.tignes.net/ski/domaine-skiable/plan-des-pistes':
    'https://www.lesarcs.com/fr/guide-pratique-les-arcs/domaines-et-remontees-mecaniques';
  return `<div class="credits"><a href="${official}" target="_blank" rel="noopener">Official resort map ↗</a> · Routes from <a href="https://www.openskidata.org/" target="_blank" rel="noopener">OpenSkiData</a> /
    <a href="https://openskimap.org/" target="_blank" rel="noopener">OpenSkiMap.org</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL),
    <a href="https://skimap.org/" target="_blank" rel="noopener">Skimap.org</a>, <a href="https://whosonfirst.org/" target="_blank" rel="noopener">Who’s On First</a>, © <a href="https://mapterhorn.com/" target="_blank" rel="noopener">Mapterhorn</a> ·
    Terrain © <a href="https://www.data.gouv.fr/datasets/rge-alti-r" target="_blank" rel="noopener">IGN RGE ALTI®</a> ·
    <a href="./data/alps.txt" target="_blank" rel="noopener">Copernicus terrain and ESA WorldCover credits</a> ·
    Buildings and lakes © <a href="https://www.data.gouv.fr/datasets/bd-topo-r" target="_blank" rel="noopener">IGN BD TOPO®</a> ·
    Download <a href="./data/tignes.json" download>Tignes – Val d’Isère</a> / <a href="./data/les-arcs.json" download>Les Arcs</a> / <a href="./data/off-piste.json" download>off-piste</a> data.
    For gameplay only. Routes, signs and elevation are approximate. SIM numbers are game markers only.</div>`;
}

const ridingArea=()=>areaAt(course.id,run.x,run.z);
async function mountainMap(id=paused()&&run.free?ridingArea():resortId){
  const riding=paused(), leave=riding?resume:dismiss;
  const tabs=Object.entries(resorts).map(([key,{name}])=>
    '<button data-resort="'+key+'" aria-pressed="'+(key===id)+'">'+name+'</button>').join('');
  modal('Mountain map','<div class="switcher">'+tabs+'</div><div id="atlas">Loading terrain…</div>'+mapCredits(id),leave,true);
  const target=$('atlas');
  for(const button of panel.querySelectorAll('[data-resort]'))button.onclick=()=>{
    if(!riding){resortId=prefs.resort=button.dataset.resort;choose(index,board);}
    mountainMap(button.dataset.resort);
  };
  let world;
  try {world=await loadRide(id);}
  catch{target.textContent='Map download failed. Select a resort to retry.';return;}
  if(!target.isConnected||!panel.open)return;
  const live=riding && run.course===world;
  const mates=crew.room?{list:()=>crew.visible(world.id).map(o=>({id:o.id,name:o.name,color:o.color,...placeOf(world,o.state)})),go:goTo}:null;
  mountAtlas(target,world,live?run:null,feature=>launch(world,feature),leave,mates,id);
}

async function startFree(){
  const button=$('start');
  button.disabled=true;
  const label=button.lastChild;
  label.textContent='Loading…';
  if($('loading').hidden)loading('Loading '+resorts[resortId].name+'…',.03);
  try{
    let world;
    try{world=await loadRide(resortId);}
    catch{
      if(!panel.open)modal('Map unavailable','<p>Check your connection and try again.</p>',dismiss);
      return;
    }
    if(state==='home'&&!panel.open)await launch(world,areaStart(world,resortId));
  }
  finally{button.disabled=false;label.textContent='Free ride';loading('',1);}
}
// From the main menu, build the scene behind the loading bar before the run starts.
async function launch(selected,feature){
  if(state!=='home'){start(selected,feature);return;}
  dismiss();
  if(!openView())return;
  state='loading';
  $('home').inert=true;
  // Carry on from where the download left the bar.
  const from=$('loading').hidden?0:$('loading').getAttribute('aria-valuenow')/100;
  try{
    await view.prepare(newRun(selected,feature),outfit(board,myLook()),mode,
      part=>loading('Preparing '+(selected.free?selected.name:selected.resort)+'…',from+(1-from)*part));
    // A friend's race or invite can start another run meanwhile.
    if(state==='loading')start(selected,feature);
    else view.fresh=null;
  }
  finally{
    if(state==='loading')state='home';
    $('home').inert=false;
    loading('',1);
  }
}

// The lift prompt and R must agree, especially after a crash near a station.
function liftAvailable(){
  return run?.free&&state==='riding'&&!practice.active&&!run.air&&!run.crash&&
    (!!run.ride||!!run.station&&!(race?.joined&&race.finished===null));
}
function rideLift(){
  if(!liftAvailable())return;
  practice.frames.length=0;
  clearKeys();run.boardLift();view.reset();hud();
}

let radarTime=-1;
// The hint bar shows the few keys that matter right now.
const k=(...keys)=>keys.map(x=>'<kbd>'+x+'</kbd>').join('');
const arcadeHints=$('hints').innerHTML;
let hintHtml='',usingController=false;
// What Shift does right now: skate on skis, scoot on a board, walk when facing uphill.
const shiftName=()=>run.uphill?'Walk':run.board?'Scoot':'Skate';
function hints(standing,available){
  const html=usingController&&run.crash?k('D-pad ↓')+' Recover':
    usingController&&run.piste?.features&&!$('grind').hidden?k('X')+' + right stick Grind'+k('Left stick')+' Balance'+k('A')+' Pop off':
    usingController&&!available?k('A')+' Jump'+k('Right stick')+' Trick'+k('LT','RT')+' Grab'+k('B')+' Brake':
    run.crash?k('R')+' Back to the piste':
    available?k('R')+' Ride the lift'+k('←','→')+' Carve':
    run.piste?.features&&!$('grind').hidden?k('↑')+' Push'+k('E')+' + arrows Grind'+k('←','→')+' Balance'+k('Space')+' Pop off':
    run.piste?.features?k('↑')+' Tuck'+k('Space')+' Jump'+k('Q')+' + arrows Trick'+k('W')+' + arrows Grab':
    standing?k('↑')+' Push off'+k('Shift')+' '+shiftName()+k('←','→')+' Turn'+(run.piste?k('M')+' Map':k('R')+' Back to piste'):
    !run.piste?k('←','→')+' Carve'+k('Space')+' Jump'+k('R')+' Back to piste':
    run.board&&run.time>14?k('Q')+' Trick'+k('W')+' Grab'+k('E')+' Press'+k('Space')+' Pop'+k('⌫')+' Rewind':
    run.time<40?k('←','→')+' Turn'+k('V')+' Hold to carve'+k('Shift')+' '+shiftName()+k('↓')+' Brake':
    k('←','→')+' Carve'+k('↓')+' Brake'+k('Space')+' Jump'+k('Esc')+' Menu';
  if(html!==hintHtml){hintHtml=html;$('hints').innerHTML=html;}
  const contextual=standing||available||run.crash||run.piste?.features||!run.piste;
  $('hints').style.opacity=contextual||run.time<5||run.time>=14&&run.time<19?1:0;
}

// First rides: short tips, one at a time, each shown once (Show the tips again resets them).
const touchUI=()=>matchMedia('(max-width:860px),(pointer:coarse)').matches;
const tips=[
  {id:'sidehit',when:()=>run.board&&run.speed>5&&run.piste===course.start&&course.landforms?.(run.x,run.z)?.some(p=>{
    const dx=p.x-run.x,dz=p.z-run.z;
    const along=dx*p.dx+dz*p.dz,across=dz*p.dx-dx*p.dz;
    return p.kind==='lip'&&along>38&&along<92&&across>2&&across<19&&
      Math.sin(run.heading)*p.dx-Math.cos(run.heading)*p.dz>.8;
  }),text:'Look for a snow lip on the right. Ride over it or release Jump near the crest for more air.'},
  {id:'butter',when:()=>board&&run.speed>5&&!run.piste?.park&&run.time>12,
    keys:'Hold E with ↑ or ↓ to press. Tap ← or → to stay in the green. Hold a direction to butter.',
    touch:'Drag Press up or down. Tap the turn buttons to stay in the green. Hold a turn to butter.',
    controller:'Hold X and move the right stick up or down to press. Nudge the left stick to balance or hold it to butter.'},
  {id:'push',when:()=>!run.speed&&!run.ride&&run.time>1.5,keys:()=>run.board?'Press ↑ or hold Shift to scoot: your back foot comes out and pushes. Facing uphill, Shift walks.':'Press ↑ to push off, or hold Shift to skate and pick up speed fast. Facing uphill, Shift walks.',
    touch:()=>run.board?'Tap Push or hold Scoot to get going: your back foot pushes. Facing uphill it becomes Walk.':'Tap Push to get going. Hold Skate to pick up speed fast. Facing uphill it becomes Walk.'},
  {id:'carve',when:()=>run.speed>8&&run.time>4,keys:'← → to turn. Hard turns skid and slow you down. Hold V to lock your edges and carve clean, keeping your speed.',touch:'Hold ‹ › to turn. Hard turns skid and slow you down. Hold Carve while you turn to lock your edges and keep your speed.'},
  {id:'brake',when:()=>run.speed>24,keys:'Going fast? Hold ↓ to brake.',touch:'Going fast? Hold Brake.'},
  {id:'lift',when:()=>liftAvailable()&&!run.ride,keys:'Press R to board the lift. Press R again to skip to the top.',touch:'You are at a lift. Tap Ride to go up.'},
  {id:'powder',when:()=>!run.piste&&!liftAvailable()&&run.speed>4&&run.time>6,keys:'Keep your turns smooth to float through powder. Ride over a snow lip for air. R returns you to a piste.',touch:'Keep your turns smooth to float through powder. Ride over a snow lip for air.'},
  {id:'jump',when:()=>run.time>35&&run.piste,keys:'Hold Space to charge a jump. Use Q with arrows for tricks or W with arrows for grabs.',touch:'Hold Jump to charge, then drag Trick or Grab for a trick.'},
  {id:'map',when:()=>run.time>60,keys:'M opens the mountain map. Pick any lift or piste to go there.',touch:'Tap the map to go to any lift or piste.'},
  {id:'shout',when:()=>crew.size>0&&run.time>8,keys:'Keys 1 to 4 (or the Shout button) call your friends: Hey, Follow me, Wait up, Race you. M shows where they are.',touch:'Tap Shout under the friends chip to call your crew. The map shows where they are.'},
  {id:'friends',when:()=>run.time>90&&crew.status==='offline',keys:'Press F to ride with friends, then J to race them.',touch:'Pause, then Ride with friends to invite people.'},
  {id:'fun',when:()=>run.piste?.park==='fun',text:()=>run.piste.fun.slalom?
    'The real Kästle race track: race the parallel slalom against the clock, then the tunnels and bells below.':
    'The real Animaux Super-Héros slope: bends, whoops and tunnels, with the mountain animals watching from the side.'},
  {id:'grind',when:()=>!!run.piste?.features&&!$('grind').hidden,keys:'Hold E with ← or → to slide, ↑ or ↓ to press. Release E to balance with ← or →. Tap Space to pop off.',
    controller:'Hold X and aim the right stick sideways to slide or up and down to press. Tap A to pop off.',
    touch:'Ride down the middle. Drag Grind sideways to slide or up and down to press. Tap Jump to pop off.'},
  {id:'park',when:()=>!!run.piste?.park&&run.piste.park!=='fun',text:()=>run.piste.park==='park'?
    'Pick a line by its colour and size. Ride straight over the blue lip to take off, then try a trick or grab.':
    'Follow the gates on '+run.piste.name+'. Ride the banked turns and carry speed over the rollers.'},
  {id:'venue',when:()=>venueNear(),text:()=>{const v=venueNear();return v.kind==='party'?v.name+' · Après-ski terrace. Open Places on the map to visit the other stages.':v.name+' · '+(v.kind==='bar'?'Bar':'Mountain restaurant')+' in '+resorts[ridingArea()].name+'.';}},
];
let tipUntil=0,tipNext=0,venueCheck=0,venueSeen=null;
function venueNear(){
  if(run.time>=venueCheck){
    venueCheck=run.time+1;
    venueSeen=course.venues?.find(v=>v.kind!=='park'&&Math.hypot((v.terrace??v).x-run.x,(v.terrace??v).z-run.z)<70)||null;
  }
  return venueSeen;
}
function coach(){
  const box=$('coach'), now=clock();
  if(now<tipUntil)return;
  box.hidden=true;
  if(now<tipNext||state!=='riding'||race?.joined||!$('aerial').hidden||$('callout').textContent)return;
  const seen=prefs.tips||=[];
  const tip=tips.find(t=>!seen.includes(t.id)&&(!usingController||t.controller||t.text)&&t.when());
  if(!tip)return;
  seen.push(tip.id);save();
  const line=tip.text||(usingController?tip.controller:touchUI()?tip.touch:tip.keys);
  $('coach-text').textContent=typeof line==='function'?line():line;
  box.hidden=false;
  tipUntil=now+7;tipNext=now+13;
}
$('coach').onclick=()=>{tipUntil=0;$('coach').hidden=true;};

// A new personal top speed is announced once you slow down from it.
let towersPassed=0, fastest=0;
function topSpeed(){
  const kmh=run.speed*3.6, best=Math.max(prefs.topSpeed||60,fastest);
  if(!run.ride&&kmh>best+1)fastest=kmh;
  else if(fastest&&kmh<fastest-12){
    prefs.topSpeed=Math.round(fastest);save();fastest=0;
    signal('trick','Top speed '+prefs.topSpeed+' km/h','Your fastest yet');
  }
}

function freeHud(){
  const {piste,station,ride,altitude}=run;
  const lift=ride?.lift||station;
  const standing=!run.speed&&!ride&&!run.crash&&!run.air&&!run.charge;
  const available=liftAvailable();
  const spot=run.start.view;
  const visiting=spot&&Math.hypot(run.x-spot.x,run.z-spot.z)<16;
  const name=ride?liftName(course,ride.lift):visiting?run.start.name.split(' · ')[0]:piste?piste.name||'On piste':'Off piste';
  $('location').textContent=name;
  $('where').style.borderColor=ride?'#ffbf30':colors[piste?.level]||'#f5f5f5';
  $('elevation').textContent=Math.round(altitude)+' m';
  if(ride){
    // What you are riding, from the real lift data, and how long to the top.
    const kind=liftKind(ride.lift);
    const capacity=kind.cabin?' · '+kind.seats+' people':kind.seats?' · '+kind.seats+' seats':'';
    const remaining=Math.ceil((1-ride.t)*ride.seconds);
    $('area').textContent=kind.code+(touchUI()?'':capacity)+' · '+remaining+(ride.lift.bidirectional?' s to arrival':' s to the top');
    const passed=ride.lift.towers?.filter(t=>t<ride.t).length||0;
    if(passed>towersPassed&&!inTunnel(ride))audio.play('tower');
    towersPassed=passed;
  }else{
    const area=visiting&&run.start.area||resorts[ridingArea()].name;
    $('area').textContent=area+' · '+(visiting?run.start.kind:run.snow.label);
    towersPassed=0;
  }
  if(!practice.active)topSpeed();
  $('progress').hidden=!ride;
  if(ride)$('distance').style.width=ride.t*100+'%';
  $('board-lift').hidden=!available;
  if(available)$('board-label').textContent=ride?(lift.bidirectional?'Skip ride':'Skip to top'):'Ride '+liftName(course,lift);
  $('push').hidden=!standing;
  $('combo').textContent=[run.switchStance?'Switch':'',run.score?fmt(run.score)+' PTS':''].filter(Boolean).join(' · ');
  hints(standing,available);
  if(ride||mode===1||practice.active||visiting&&standing)$('coach').hidden=true;
  else coach();
  touch[3].textContent=standing?'Push':'Tuck';
  const shiftKey=$('touch').querySelector('[data-key="Boost"]'), gait=shiftName();
  if(shiftKey.textContent!==gait){shiftKey.textContent=gait;shiftKey.setAttribute('aria-label','Hold to '+gait.toLowerCase());}
  document.body.classList.toggle('on-lift',!!ride);
  if(run.time>=radarTime){
    const marks=view.others.map(o=>({...placeOf(course,o.state),color:o.color}));
    if(race && !race.dismissed && race.resort===course.id && (race.joined||race.open(clock())))marks.push({x:race.fx,z:race.fz,color:0xffffff,finish:true});
    drawRadar($('radar'),course,run,marks);
    radarTime=run.time+.09;
  }
}
$('board-lift').onclick=rideLift;

// Ride with friends: a shared room code puts everyone on the same mountain.
const crew=new Crew({onChange:crewHud,onNotice:text=>notice(text,'Ride with friends'),onRace,
  onPeer:inviteRider,onPeerLeave:removeRider,onLeave:leaveRace,onShout:(name,text)=>notice(name+': '+text,'Shout back with 1 to 4')});
// Keys 1 to 4 shout to the room; you see your own shout as a callout too.
function shout(i){
  if(!crew.room||!crew.size||!crew.shout(i))return;
  if(state==='riding'&&run)signal('click','You: '+SHOUTS[i],'Sent to '+crew.size+(crew.size>1?' friends':' friend'));
}
const clock=()=>performance.now()/1000;
const myName=()=>cleanName(prefs.name)||'Rider';
function notice(text,sub){
  if(state==='riding'&&run)signal('click',text,sub);
  crewHud();
}

// Friend races: one rider calls a race to a lift base below them, everyone who
// joins lines up at the start and the countdown runs on every device.
let race=null, lastCount=0;
function inviteRider(id){
  const now=clock();
  if(race?.slot===0 && race.open(now))crew.sendRace(race.invite(id,now),id);
}
function removeRider(id){
  if(race?.remove(id))showResults(true);
}
// Messages are keyed by the sender's stable user ID; names are display text.
function onRace(m,from){
  const now=clock();
  if(typeof from!=='string'||!from)return;
  if(m.t==='start'){
    if(!Race.valid(m)||race?.id===m.id)return;
    if(race?.joined && race.finished===null && !race.open(now))return;
    race=new Race(m,now);
    race.add(from,m.by);
    notice(race.by+' called a race to '+race.name,'Press J to join · starts in '+Math.ceil(race.countdown(now))+' s');
    return;
  }
  if(!race||m.id!==race.id)return;
  if(m.t==='join'){race.add(from,m.name);showResults(true);}
  else if(m.t==='leave')removeRider(from);
  else if(m.t==='result' && race.result(from,+m.time,m.name)){
    notice(race.riders.get(from).name+' finished '+ordinal(race.place(from)),raceTime(+m.time));
    showResults(true);
  }
}
// Any jump that isn't skiing (map start, Go to, restart, resort change, menu)
// ends your run in a race that has started or is counting down.
function withdraw(){
  if(!race?.withdraw())return;
  crew.sendRace?.({t:'leave',id:race.id});
  lastCount=0;
  // After the move: start() clears the callout as it builds the new scene.
  setTimeout(()=>notice('You left the race','Moving ends your run'),0);
}
function callRace(option){
  withdraw();
  callRaceFrom({...option,resort:course.id,x:run.x,z:run.z,yaw:Math.atan2(option.fx-run.x,run.z-option.fz)});
}
async function joinRace(){
  const pending=race;
  if(!pending?.open(clock())||pending.joined)return;
  let world;
  try{world=await loadRide(pending.resort);}catch{return;}
  if(race!==pending||!race.open(clock())||race.joined)return;
  const p=slot(race,race.slot,world);
  if(!p)return notice('No room at the start','Try a wider starting area');
  if(!resumable(state,run,course,world,view?.scene)){
    await launch(world);
    if(course!==world||race!==pending||!race.open(clock())||race.joined)return;
  }
  race.add(ME,myName());
  race.joined=true;lastCount=0;
  practice=new Practice();
  $('callout').textContent=$('sub').textContent='';noticeUntil=0;
  run.place(p.x,p.z,p.yaw);
  view.reset();
  crew.sendRace?.({t:'join',id:race.id,name:myName()});
  if(panel.open)resume();
}
function leaveRace(){
  if(!race)return;
  if(race.joined&&race.finished===null)crew.sendRace?.({t:'leave',id:race.id});
  race=null;
  lastCount=0;
  resultsOpen=false;
}
function raceMenu(){
  const options=finishOptions(course,run.x,run.z,run.altitude);
  const list=options.map((o,i)=>'<button class="trail-row" data-finish="'+i+'" data-hotkey="'+(i+1)+'"><span><b></b><small>'+
    Math.round(o.drop)+' m drop</small></span><span>'+(o.distance/1000).toFixed(1)+' km</span></button>').join('');
  modal('Race friends','<p>Pick a lift base below you as the finish. Everyone in your room gets '+COUNTDOWN+' seconds to join, then you all start together from here. Any line counts.</p>'+
    (options.length?'<div class="trail-list">'+list+'</div>':'<p class="caption">No lift base below you within 3.5 km. Ride a lift up first.</p>')+
    (crew.status==='offline'?'<p class="caption">You are not in a room, so this is a race against the clock. Open Ride with friends to invite people.</p>':''),pauseMenu);
  panel.querySelectorAll('[data-finish]').forEach(b=>{
    const o=options[+b.dataset.finish];
    b.querySelector('b').textContent=o.name;
    b.onclick=()=>callRace(o);
  });
}
let resultsOpen=false;
function showResults(refresh=false){
  if(refresh && !(resultsOpen && $('race-results')))return;
  if(!race)return;
  if(!refresh){clearKeys();state='paused';audio.update({active:false});}
  resultsOpen=true;
  const close=()=>{resultsOpen=false;resume();};
  const rematch=race.finished!==null||race.done()||race.withdrawn;
  modal('Race to '+race.name.replace(/[<&>]/g,''),'<div id="race-results"></div>'+
    (rematch?action('rematch','Rematch','R'):action('race-close','Keep riding'))+
    '<div class="actions">'+(rematch?'<button id="race-new" class="secondary" data-hotkey="N">New race</button>':'')+
    '<button id="race-leave" class="secondary">'+(rematch?'Keep riding':'Leave race')+'</button></div>',close);
  const box=$('race-results');
  race.standings().forEach((r,i)=>{
    const row=document.createElement('div'), pos=document.createElement('b'), who=document.createElement('span'), t=document.createElement('span');
    row.className='standing'+(r.id===ME?' me':'');
    pos.textContent=r.time===null?'–':String(i+1);
    who.textContent=r.name;
    t.textContent=r.time===null?'racing…':raceTime(r.time);
    if(r.time!==null && i)t.append(Object.assign(document.createElement('small'),{textContent:'  +'+(r.time-race.standings()[0].time).toFixed(2)}));
    row.append(pos,who,t);
    box.append(row);
  });
  if(rematch)$('rematch').onclick=()=>{
    const old=race;
    resultsOpen=false;
    race=null;
    callRaceFrom(old);
  };
  else $('race-close').onclick=close;
  if(rematch)$('race-new').onclick=()=>{resultsOpen=false;race.dismiss();raceMenu();};
  $('race-leave').onclick=()=>{if(rematch)race.dismiss();else leaveRace();close();};
}
function callRaceFrom(old){
  const now=clock();
  race=new Race({id:raceId(),by:myName(),resort:old.resort,x:old.x,z:old.z,yaw:old.yaw,lift:old.lift,
    name:old.name,fx:old.fx,fz:old.fz,startsIn:COUNTDOWN},now);
  for(const id of crew.riders.keys())inviteRider(id);
  joinRace();
}
let raceLabel='';
function raceHud(){
  const chip=$('race-chip'), now=clock();
  let text='', call=false;
  if(race && run?.free && !race.dismissed){
    const holding=race.joined&&race.open(now);
    if(!race.joined && race.open(now)){text='🏁 '+race.by+': race to '+race.name+' · '+Math.ceil(race.countdown(now))+' s · J to join';call=true;}
    else if(holding)text='🏁 Starts in '+Math.ceil(race.countdown(now))+' s';
    else if(race.joined && race.finished===null)text='🏁 '+raceTime(race.elapsed(now))+' · '+Math.round(race.left(run.x,run.z))+' m to '+race.name;
    else if(race.finished!==null && now-race.startAt-race.finished<45)text='🏁 '+ordinal(race.place(ME))+' · '+raceTime(race.finished);
    else if(!race.joined && race.elapsed(now)>600)race=null;
  }
  if(text!==raceLabel){raceLabel=text;$('race-text').textContent=text;}
  chip.hidden=!text;
  chip.classList.toggle('call',call);
}
$('race-chip').onclick=()=>{
  if(race && !race.joined && race.open(clock()))joinRace();
  else if(race){ if(active())pauseMenu(); showResults(); }
};
function raceFrame(){
  if(!race?.joined)return false;
  const now=clock();
  if(race.open(now)){
    const n=Math.ceil(race.countdown(now));
    if(n!==lastCount && n<=5)signal('count',String(n),'Race to '+race.name);
    lastCount=n;
    run.speed=0;
    return true;
  }
  if(lastCount){lastCount=0;signal('start','Go!','Race to '+race.name);}
  const time=race.cross(run,now);
  if(time!==null){
    race.result(ME,time);
    crew.sendRace?.({t:'result',id:race.id,name:myName(),time});
    audio.play('finish');
    signal('trick','Finish · '+raceTime(time),ordinal(race.place(ME))+' · Race to '+race.name);
    setTimeout(()=>{ if(race?.finished===time && state==='riding')showResults(); },2200);
  }
  return false;
}
function crewHud(){
  const chip=$('crew-chip'), live=crew.status!=='offline';
  chip.hidden=!live;
  const health=crew.health();
  chip.classList.toggle('alone',health!=='live');
  chip.classList.toggle('trouble',health==='lost'||health==='no-internet');
  $('crew-text').textContent={connecting:'Connecting…','no-internet':'No internet · rejoins by itself',
    lost:'Reconnecting…',live:(crew.size+1)+' riding · '+crew.code}[health]||'Room '+crew.code+' · waiting';
  // Shouts sit next to the chip while someone can hear them.
  const bar=$('shout-bar'), open=health==='live';
  bar.hidden=!open;
  if(!open)bar.classList.remove('open');
  const list=$('crew-list');
  if(list)fillCrew(list);
}
function fillCrew(list){
  list.replaceChildren();
  for(const f of crew.list()){
    const row=document.createElement('div'), dot=document.createElement('i'), text=document.createElement('span');
    row.className='mate';
    dot.style.background='#'+crew.color(f.id).toString(16).padStart(6,'0');
    const where=f.resort?resorts[areaAt(f.resort,f.state?.x,f.state?.z)]?.name||f.resort:'In the menu';
    text.append(f.name);
    const small=document.createElement('small');
    small.textContent=where+(f.state?.l>=0?' · on a lift':'')+(f.lost?' · reconnecting':'');
    text.append(small);
    row.append(dot,text);
    if(f.resort&&f.state){
      const go=document.createElement('button');
      go.textContent='Go to';
      go.onclick=()=>goTo(f.id);
      row.append(go);
    }
    list.append(row);
  }
  if(!list.children.length){
    const empty=document.createElement('p');
    empty.className='caption';
    empty.textContent=crew.status==='online'?'Nobody else is here yet. Send them the invite link.':'';
    list.append(empty);
  }
}
function friends(){
  const leave=paused()?pauseMenu:dismiss, live=crew.status!=='offline';
  modal('Ride with friends','<p>Everyone with the same room code rides the same mountain and sees each other live. Free ride only.</p>'+
    '<label class="field">Your name<input id="crew-name" maxlength="16" autocomplete="nickname" enterkeyhint="next"></label>'+
    '<label class="field">Room code<input id="crew-code" maxlength="12" autocapitalize="characters" spellcheck="false" enterkeyhint="go"></label>'+
    '<div id="crew-status" class="caption"></div><div id="crew-list"></div>'+
    action('crew-join','Join and ride')+
    '<div class="actions"><button id="crew-copy" class="secondary" data-hotkey="C">Copy invite link</button>'+
    (live?'<button id="crew-leave" class="secondary" data-hotkey="L">Leave room</button>':'<button id="crew-new" class="secondary" data-hotkey="N">New code</button>')+'</div>'+
    (live&&crew.size&&paused()?'<div class="shouts">'+SHOUTS.map((t,i)=>'<button class="secondary" data-shout="'+i+'" data-hotkey="'+(i+1)+'">'+t+'</button>').join('')+'</div>':''),leave);
  for(const b of panel.querySelectorAll('[data-shout]'))b.onclick=()=>{shout(+b.dataset.shout);resume();};
  const name=$('crew-name'), code=$('crew-code'), status=$('crew-status');
  name.value=prefs.name||'';
  code.value=crew.code||prefs.room||roomCode();
  if(!name.value)name.focus();
  fillCrew($('crew-list'));
  const say=text=>{status.textContent=text;};
  // One button does the obvious thing: join and go riding, back to riding if
  // you are already in this room, or switch when you typed another code.
  const button=$('crew-join'), label=()=>{
    const here=crew.status!=='offline'&&cleanCode(code.value)===crew.code;
    button.textContent=here?(paused()?'Back to riding':'Ride with them'):crew.status!=='offline'?'Switch room':'Join and ride';
  };
  label();
  code.oninput=label;
  async function join(){
    const n=cleanName(name.value), c=cleanCode(code.value);
    if(!n){say('Add your name so friends know who you are.');name.focus();return;}
    if(!c){say('Enter a room code.');code.focus();return;}
    prefs.name=n;prefs.room=c;save();
    if(crew.status==='online'&&crew.code===c&&crew.name===n){ride(false);return;}
    say('Joining room '+c+'…');
    button.disabled=true;
    let joined;
    try{joined=await crew.join(c,n);}
    catch{ if(status.isConnected)say('Could not connect. Check your connection and try again.'); return; }
    finally{button.disabled=false;}
    // A Leave or another join while this one loaded cancels it quietly.
    if(!joined||crew.code!==c||crew.status!=='online'||!status.isConnected)return;
    ride(true);
  }
  button.onclick=join;
  code.onkeydown=e=>{if(e.key==='Enter')join();};
  name.onkeydown=e=>{if(e.key==='Enter')code.focus();};
  $('crew-copy').onclick=async()=>{
    const c=cleanCode(code.value)||roomCode(), link=inviteLink(c);
    code.value=c;
    try{
      if(navigator.share&&matchMedia('(pointer:coarse)').matches)await navigator.share({title:'Haute Trace',text:'Ride with me in Haute Trace',url:link});
      else{await navigator.clipboard.writeText(link);say('Invite link copied.');}
    }catch{say(link);}
  };
  if(live)$('crew-leave').onclick=()=>{crew.leave();if($('crew-name'))friends();};
  else $('crew-new').onclick=()=>{code.value=roomCode();};
}
// Out of the dialog and onto the slope. Someone who just joined lands next to
// a friend who is already riding, so an invite link puts you side by side.
function ride(arriving){
  if(paused()){resume();if(arriving)meet();return;}
  dismiss();
  startFree().then(meet);
}
async function meet(){
  for(let i=0;i<16;i++){
    const f=crew.list().find(r=>r.resort&&r.state);
    if(f){
      if(!active()&&!paused())return;
      await goTo(f.id);
      notice('Riding with '+f.name,'Shout with 1 to 4');
      return;
    }
    await new Promise(r=>setTimeout(r,250));
  }
}
// Your rider: skis or a board (mid-ride in a free ride) and colours for the
// jacket, pants, headwear, scarf and skis or board, with a turning preview. Everything
// applies at once, and friends see the new rider with their next message.
const myLook=()=>cleanLook(prefs.look);
function riderMenu(){
  const swap=!run||run.free||!paused();
  const hex=c=>'#'+c.toString(16).padStart(6,'0');
  const parts=[['jacket','Jacket'],['pants','Pants'],['hat','Beanie'],['helmet','Helmet'],['scarf','Scarf'],['deck','']];
  modal('Your rider','<div class="outfit"><canvas id="rider-preview" aria-hidden="true"></canvas><div>'+
    (swap?'<div class="sport"><button id="rider-skis" class="secondary">Skier</button><button id="rider-board" class="secondary">Snowboarder</button></div>':
      '<p class="caption">You can switch between skis and a board in a free ride.</p>')+
    '<div id="board-setup" hidden><div class="sport feet" role="group" aria-label="Leading foot">'+
    '<button data-foot="left">Regular<small>Left foot first</small></button><button data-foot="right">Goofy<small>Right foot first</small></button></div>'+
    '<div class="sport shapes" role="group" aria-label="Snowboard type">'+
    Object.entries(boards).map(([id,d])=>'<button data-shape="'+id+'">'+d.name+'</button>').join('')+
    '</div><p id="board-feel"></p></div></div></div>'+
    '<div class="wardrobe">'+parts.map(([part,name])=>'<div><p class="caption" id="label-'+part+'">'+name+'</p><div class="swatches">'+LOOKS[part].map((c,i)=>
      c<0?part==='hat'?'':'<button class="swatch bare" data-part="'+part+'" data-pick="'+i+'" aria-label="No '+part+'"></button>':
      '<button class="swatch" data-part="'+part+'" data-pick="'+i+'" aria-label="'+(name||'Deck')+' colour '+(i+1)+'" style="background:'+hex(c)+'"></button>').join('')+'</div></div>').join('')+'</div>'+
    action('rider-done',paused()?'Back to riding':'Done'),()=>{close();(paused()?pauseMenu:dismiss)();},swap);
  const preview=riderPreview($('rider-preview'));
  function close(){preview.stop();}
  const mark=()=>{
    const look=outfit(board,myLook());
    for(const b of panel.querySelectorAll('[data-part]'))b.setAttribute('aria-pressed',LOOKS[b.dataset.part][+b.dataset.pick]===look[b.dataset.part]&&(b.dataset.part!=='helmet'||look.hat<0));
    $('label-deck').textContent=board?'Board':'Skis';
    if(swap){$('rider-skis').setAttribute('aria-pressed',!board);$('rider-board').setAttribute('aria-pressed',board);}
    $('board-setup').hidden=!board||!swap;
    for(const b of panel.querySelectorAll('[data-foot]'))b.setAttribute('aria-pressed',(b.dataset.foot==='right')===!!prefs.goofy);
    for(const b of panel.querySelectorAll('[data-shape]'))b.setAttribute('aria-pressed',b.dataset.shape===prefs.boardType);
    $('board-feel').textContent={
      'all-mountain':'Balanced flex for linked carves and side hits.',
      freestyle:'Soft twin for presses, quick spins and riding switch.',
      powder:'Wide nose for float in deep snow and longer turns.'
    }[prefs.boardType];
    preview.show(board,look,board&&swap&&!!prefs.goofy,prefs.boardType);
  };
  const apply=()=>{
    // Mid-ride the rider changes now; from the menu the next ride starts dressed.
    if(run&&paused()){
      if(run.free){
        if(run.board!==board)practice=new Practice();
        if(run.board!==board||run.goofy!==(board&&!!prefs.goofy)||run.boardType!==prefs.boardType){
          practice.frames.length=0;
          run.butter=run.butterSpin=run.flex=run.release=0;
          if(!run.rail){run.clearPress();run.press=run.balance=0;}
        }
        run.board=board;
        boardSetup(run);
      }
      run.look=myLook();
      if(view?.scene)view.dress(run.board,outfit(run.board,myLook()));
    }
    save();mark();
  };
  // An unpicked jacket follows the sport; picked colours stay.
  if(swap)for(const [id,b] of [['rider-skis',false],['rider-board',true]])$(id).onclick=()=>{choose(index,b);apply();};
  for(const b of panel.querySelectorAll('[data-foot]'))b.onclick=()=>{prefs.goofy=b.dataset.foot==='right';apply();};
  for(const b of panel.querySelectorAll('[data-shape]'))b.onclick=()=>{prefs.boardType=b.dataset.shape;apply();};
  for(const b of panel.querySelectorAll('[data-part]'))b.onclick=()=>{
    prefs.look={...myLook(),[b.dataset.part]:+b.dataset.pick};
    // A helmet colour puts the helmet on in place of the beanie.
    if(b.dataset.part==='helmet')prefs.look.hat=LOOKS.hat.indexOf(-1);
    apply();
  };
  $('rider-done').onclick=()=>{close();(paused()?resume:dismiss)();};
  panel.addEventListener('close',close,{once:true});
  mark();
}
async function goTo(id){
  const f=crew.list().find(r=>r.id===id);
  if(!f?.resort||!f.state)return;
  let world;
  try{world=await loadRide(f.resort);}catch{return;}
  const {x,z,heading}=f.state;
  const spot=world.behind(x,z,heading);
  if(!spot)return;
  withdraw();
  if(!resumable(state,run,course,world,view?.scene)){
    await launch(world);
    if(course!==world||!active())return;
  }
  run.place(spot.x,spot.z,heading);
  practice=new Practice();
  view.reset();
  if(panel.open)resume();
}
$('friends').onclick=friends;
$('crew-chip').onclick=()=>{if(active())pauseMenu();friends();};
// The shout bar: one tap opens the four calls, a second sends one without pausing.
{
  const bar=$('shout-bar');
  bar.append(...SHOUTS.map((text,i)=>{
    const b=document.createElement('button');
    b.className='say';b.innerHTML='<kbd>'+(i+1)+'</kbd>';b.append(text);
    b.onclick=()=>{shout(i);bar.classList.remove('open');};
    return b;
  }));
  $('shout-open').onclick=()=>bar.classList.toggle('open');
}
{
  const invited=cleanCode(new URLSearchParams(location.search).get('ride'));
  // An invite link with your name already saved joins straight away.
  if(invited){prefs.room=invited;save();history.replaceState(null,'',location.pathname);friends();if(prefs.name)$('crew-join').click();}
}
$('mini').onclick=map;
$('push').onclick=()=>{if(state==='riding')run.speed=6;};


function help(){
  const controls=[['Turn','← →'],['Hold for a clean carve','V'],['Push or tuck','↑'],[board?'Scoot with the back foot, or walk uphill':'Skate to speed up, or walk uphill','Shift'],['Brake','↓'],['Charge, release to jump','Space'],['Trick + arrows','Q'],['Grab + arrows','W'],['Grind or press + arrows','E'],['Ride lift, skip or recover','R'],['Camera or map','C','M'],['Pause','Esc'],['Ride with friends or race them','F','J'],['Shout to friends','1–4'],['This guide','H']];
  controls.push(['Rewind in Free Ride','Backspace'],['Set marker / retry','N','Enter']);
  const guide=controls.map(([name,...buttons])=>'<div class="control">'+name+'<span>'+buttons.map(s=>'<kbd>'+s+'</kbd>').join('')+'</span></div>').join('');
  const table=Object.values(moves).map(([arrow,trick,deck,skis])=>
    '<tr><td>'+arrow+'</td><td>'+trick+'</td><td>'+(board?deck:skis)+'</td></tr>').join('');
  const leave=paused()?pauseMenu:dismiss;
  modal('How to play',`<div class="play-guide">
    <div><p>Push off and steer across the slopes. Hold ↑ over flat ground. Yellow dots on your map mark lift bases. Within 45 m, press R when the lift prompt appears. Press R again to skip to the top. Elsewhere, R returns you to the piste.</p>
    ${guide}<p>Press C or tap the camera for helmet view. Drag across the snow or hold [ or ] to look around without steering. Release to look ahead again. Press C again for close, wide and chase views.</p></div>
    <div><h3>Practise a line</h3>
    <p>Hold Backspace, the rewind button or D-pad up to go back up to 15 seconds. Release to ride. Set a marker with N and press Enter to retry at the same speed. Both options are in Pause. On a controller, use Select and click the right stick. Practice is off on lifts and during races.</p>
    ${board?'<h3>On snow</h3><p>Choose your front foot and board in Your rider. Hold Carve and Brake together to sideslip. Hold E + ↑ for a nose press or E + ↓ for a tail press. On a phone, drag Press. On a controller, hold X and use the right stick. For a nollie, jump off the loaded nose.</p><p>Keep the white marker in the green. Tap ← or → to correct your balance, or hold to butter. Use the turn buttons on a phone or the left stick on a controller. The longer you hold the press, the faster you tip. Release the press before the marker hits either end to ride out cleanly.</p><p>Tuck into the front of a roller and release Tuck on the back to pump it. For air, release Jump as you reach the lip. Steer to finish a rotation. Hold Brake just before a hard landing to absorb it.</p>':''}
    <h3>In the air</h3>
    <p>Hold Space to crouch, release to jump. Tap ← or → in the air for a 180 and ride out switch. Tap Q with arrows for one rotation, or hold to keep spinning while you have height.</p>
    <table><thead><tr><th>Arrows</th><th>Q · Trick</th><th>W · Grab</th></tr></thead><tbody>${table}</tbody></table>
    <p>Tap Q + ←, then hold W + ↑ for a left 360 with a nose grab. Hold a sideways or diagonal grab to tweak it. Release early to open up for landing.</p>
    <h3>Rails and boxes</h3>
    <p>Ride straight down the middle or hold E to help lock on. Add ← or → for a slide, ↑ or ↓ for a press, or combine them. You can also jump on sideways with a 90 or 270. Release E and tap ← or → to keep the marker centred. Space pops you off. Land the whole combo to score.</p>
    <p><b>Touch</b> · Drag Trick, Grab or Grind in any direction. Hold and release Jump for air, or tap Jump on a rail.</p>
    <p><b>Controller</b> · Left stick to ride, A to jump, right stick to spin or flip. Triggers grab, bumpers tweak. Hold X to grind. Aim grabs and slides with the right stick. B brakes, Y changes camera and Start pauses. In helmet view, hold the D-pad left or right to look around.</p>
    <h3>With friends</h3>
    <p>Press F, or With friends on the main menu, and send the invite link. Everyone with the same room code rides the same mountain. Press J to race: pick a lift below you as the finish, and everyone gets 15 seconds to join. Keys 1 to 4 shout Hey, Follow me, Wait up or Race you. Friends show on the map (M) and the minimap, and an arrow at the edge of the screen points to anyone out of sight. Tap a friend on the map to go to them.</p>
    <h3>On the mountain</h3>
    <p>Open the mountain map and choose Pistes to start on an Alpha Park line in Tignes or a SPARK line in Les Arcs. Follow the colour and size signs for jumps, rails and boxes. Boardercross gates mark the banked turns. The layouts approximate the resorts’ seasonal builds.</p>
    <p>Choose <b>Powder</b> for an open bowl or a run through the trees. Green shading shows forest cover. Take a wind lip head on for air or carve around its lower shoulder. The drops and snow features are simulated for play.</p>
    <p>In Tignes, try Animaux Super-Héros off the Bollin chair at Val Claret or the Kästle race track at the foot of Palafour for a timed parallel slalom. Ride over a low rock fast and it pops you up. Piste poles are the run's colour, and the ones on your right going down have an orange top.</p>
    <p>Follow the coloured arrows at forks. Round SIM markers count down the run. Sign positions and numbers are reconstructed for practice. Always use the resort’s own signs on the mountain.</p>
    <p>Choose Places on the map to visit village landmarks and après-ski terraces. In Settings, change the simulated snow to practise on firm patches or deeper powder.</p></div>
    </div>`+action('okay','Got it')+'<div class="actions"><button id="tips-again" class="secondary">Show the tips again</button></div>',leave,true);
  $('okay').onclick=leave;
  $('tips-again').onclick=()=>{prefs.tips=[];save();$('tips-again').textContent='Tips will show on your next ride';};
}

$('help').onclick=help;
$('settings').onclick=settings;
function settings(){
  const leave=paused()?pauseMenu:dismiss;
  modal('Settings',`<div class="snow-choice">
    <label for="quality">Graphics</label>
    <select id="quality" aria-describedby="graphics-note">${Object.entries(graphics).map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')}</select>
    <p id="graphics-note">Auto adjusts resolution as you ride. Ultra prioritizes fine detail and extends the shadow range.</p>
    </div><div class="snow-choice">
    <label for="conditions">Free Ride snow</label>
    <select id="conditions" aria-describedby="snow-note">${conditions.map((name,i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select>
    <p id="snow-note"></p>
    </div><div class="density">
    <label for="riders">Nearby riders</label><output for="riders" id="rider-count"></output>
    <input id="riders" type="range" min="0" max="${maxRiders}" value="${riderCount}" aria-describedby="rider-hint">
    <div class="density-scale"><span>Off</span><span>Busy · ${maxRiders}</span></div>
    <p id="rider-hint">Up to this many skiers and snowboarders share nearby pistes in Free Ride. Friends are counted separately.</p>
    </div>`+action('done','Done'),leave);
  const slider=$('riders'), output=$('rider-count');
  const quality=$('quality');
  quality.value=prefs.quality;
  quality.onchange=()=>{
    prefs.quality=quality.value;
    view?.setGraphics(quality.value);
    if(paused())view.draw(run,0,mode);
    save();
  };
  const snow=$('conditions');
  const describe=()=>$('snow-note').textContent=[
    'Crisp corduroy, reliable edges and powder beyond the piste.',
    'Scraped patches reduce grip. Chopped snow slows you down and shakes the skis.',
    'A soft cover hides some grooming and deepens the drifts away from the piste.'
  ][snowSession]+' Simulated conditions.';
  snow.value=snowSession;
  describe();
  snow.onchange=()=>{
    snowSession=prefs.snow=+snow.value;
    if(paused()&&run.free){
      applySnow(run);
      view.draw(run,0,mode);
    }
    describe();save();
  };
  output.value=riderCount||'Off';
  slider.oninput=()=>{
    riderCount=prefs.riders=slider.valueAsNumber;
    if(paused()&&run.free)run.setRiders(riderCount);
    output.value=riderCount||'Off';
    save();
  };
  $('done').onclick=leave;
}
$('arcade').onclick=()=>selectTrail();
$('rider').onclick=riderMenu;
function records(selected){
  modal('Records','<p>Your highest score and fastest time on this device.</p>'+
    trails.map((t,i)=>'<h3>'+t.resort+' · '+t.name+'</h3>'+[false,true].map(b=>{
      const r=prefs[recordKey(i,b)];
      return row(b?'Snowboarder':'Skier',r?fmt(r.score)+' pts  ·  '+timeText(r.time):'—');
    }).join('')).join('')+action('done','Back'),()=>selectTrail(selected));
  $('done').onclick=back;
}

function clearKeys(){
  lookAround.reset();
  keys.clear();
  pads.Trick=pads.Grab=pads.Grind='';
  touch.forEach(button=>button.classList.remove('pressed'));
}
function home(){
  withdraw();
  dismiss(); clearKeys(); state='home';
  audio.update({active:false});
  document.body.classList.remove('playing','free','on-lift');
  $('home').hidden=false; $('race').hidden=true;
  view?.dispose();
}
function openView(){
  try { view??=new View($('game'),$('sky'),prefs.quality); }
  catch { modal('Graphics unavailable','<p>Enable WebGL 2 and hardware acceleration in your browser, then reload to ride.</p>',dismiss); }
  return !!view;
}
function newRun(course,feature){
  const run=course.free?new FreeRide(course,board,signal,feature):new Run(course,board,signal);
  if(run.free){boardSetup(run);applySnow(run);run.setRiders(riderCount);}
  run.look=myLook();
  return run;
}
function start(selected,feature) {
  withdraw();
  course=selected;
  dismiss(); clearKeys();
  if(!openView())return;
  if(view.fresh===course)view.fresh=null;
  else if(!view.scene || run?.course!==course || run.board!==board) view.load(course,board,outfit(board,myLook()));
  else view.reset();
  view.dress(board,outfit(board,myLook()));
  run=newRun(course,feature);
  practice=new Practice();
  tipUntil=0;
  $('coach').hidden=true;
  $('hints').style.opacity='';
  samples=[];
  best=!run.free && prefs[recordKey(index,board)]?.samples;
  if(run.free){
    radarTime=-1;
    resortId=prefs.resort=ridingArea();
    choose(index,board);
  }else{
    record(samples,run);
    $('hints').innerHTML=hintHtml=arcadeHints;
  }
  $('home').hidden=true; $('race').hidden=false;
  document.body.classList.add('playing');
  document.body.classList.toggle('free',!!run.free);
  document.body.classList.remove('on-lift');
  $('progress').hidden=false;
  $('callout').textContent=$('sub').textContent='';
  touch[3].textContent='Tuck';
  document.activeElement?.blur();
  state=run.free?'riding':'countdown'; countdown=run.free?0:3; previous=performance.now(); noticeUntil=0;
  if(!run.free)signal('count','3',course.resort+'  /  '+course.name);
  hud();
  view.draw(run,0,mode);
}
$('start').onclick=startFree;
function resume(){
  dismiss(); clearKeys(); document.activeElement?.blur();
  state=countdown>0?'countdown':'riding'; previous=performance.now();
}
function pauseMenu(){
  if(!active()&&!paused())return;
  if(practice.active)finishPractice(false);
  clearKeys(); state='paused'; audio.update({active:false});
  modal('Paused','<p>'+(run.free?resorts[ridingArea()].name+' · Free ride':course.resort+' · '+course.name)+' · '+(board?'Snowboarder':'Skier')+'</p>'+
    action('resume','Resume','Esc')+'<div class="actions">'+(run.free?'<button id="crew-open" class="secondary" data-hotkey="F">'+(crew.status==='offline'?'Ride with friends':'Friends ('+crew.size+')')+'</button>'+
      (race&&!race.joined&&race.open(clock())?'<button id="race-join" class="secondary" data-hotkey="J">Join race</button>':
       race&&!race.dismissed&&(race.joined||race.withdrawn)?'<button id="race-view" class="secondary" data-hotkey="J">'+(race.finished===null&&!race.withdrawn?'Race standings':'Race results')+'</button>':
       '<button id="race-call" class="secondary" data-hotkey="J">Race friends</button>'):'')+'<button id="restart" class="secondary" data-hotkey="R">Restart</button><button id="run-map" class="secondary" data-hotkey="M">Open map</button><button id="controls" class="secondary" data-hotkey="H">How to play</button><button id="rider-open" class="secondary" data-hotkey="K">Your rider</button><button id="quit" class="secondary" data-hotkey="Q">Main menu</button></div>'+
    (canPractice()?'<div class="actions"><button id="set-marker" class="secondary" data-hotkey="N">Set marker</button><button id="retry" class="secondary" data-hotkey="Enter">Retry from marker</button></div>':'')+
    (run.free?'<button id="run-settings" class="record"><span>Settings</span><b>'+conditions[snowSession]+'</b></button>':'')+
    (best?'<button id="toggle-ghost" class="record" data-hotkey="G">Personal best ghost <b>'+(prefs.hideGhost?'Off':'On')+'</b></button>':''),resume);
  if($('set-marker')){
    $('set-marker').disabled=!!(run.air||run.rail||run.crash);
    $('retry').disabled=!practice.marker;
    $('set-marker').onclick=()=>{resume();marker(false);};
    $('retry').onclick=()=>{resume();marker(true);};
  }
  if(best) $('toggle-ghost').onclick=()=>{
    prefs.hideGhost=!prefs.hideGhost;
    $('toggle-ghost').lastChild.textContent=prefs.hideGhost?'Off':'On';
    save();
  };
  $('resume').onclick=resume; $('restart').onclick=()=>start(course,run.start); $('quit').onclick=home;
  $('run-map').onclick=map; $('controls').onclick=help; $('rider-open').onclick=riderMenu;
  if(run.free){
    $('crew-open').onclick=friends;
    $('run-settings').onclick=settings;
    if($('race-join'))$('race-join').onclick=joinRace;
    if($('race-view'))$('race-view').onclick=()=>showResults();
    if($('race-call'))$('race-call').onclick=raceMenu;
  }
}
function map(){
  if(!paused()) pauseMenu();
  if(run.free)return mountainMap();
  modal(course.name,'<div class="map">'+trailMap(course,run)+'</div><div class="legend"><span>'+Math.round(course.length-run.s)+' m left</span><span>'+run.hits+'/'+course.gates.length+' gates</span></div>'+action('resume','Resume'),pauseMenu);
  $('resume').onclick=resume;
}
$('stop').onclick=pauseMenu;
function finish() {
  state='finished'; clearKeys(); audio.update({active:false});
  const key=recordKey(index,board), old=prefs[key];
  const high=!old||run.score>old.score, fast=!old||run.time<old.time;
  prefs[key]={score:Math.max(run.score,old?.score||0),time:Math.min(run.time,old?.time||Infinity),
    samples:fast ? samples : best};
  save();
  modal('Finish','<div class="caption">'+course.resort+'  /  '+course.name+'</div><p class="total">'+fmt(run.score)+' pts</p>'+
    (high||fast?'<p class="caption">'+(high?'New high score':'New fastest time')+'</p>':'')+
    row('Time',timeText(run.time))+row('Gates',run.hits+' / '+course.gates.length)+row('Speed bonus','+'+fmt(run.bonus))+
    row('Top speed',Math.round(run.topSpeed*3.6)+' km/h')+row('Falls',run.falls)+
    action('again','Ride again')+'<div class="actions"><button class="secondary" id="quit">Main menu</button><button class="secondary" id="other">Change trail</button></div>',home);
  $('again').onclick=()=>start(course); $('quit').onclick=home; $('other').onclick=()=>{home();selectTrail();};
}
// Phones buzz on impacts. Android only; other browsers have no vibrate().
const buzz={land:18,trick:[20,40,30],crash:[70,40,90]};
// Stamp a trick's name on screen as the rider lands. The grade follows, and points count up in size.
function slam(impact){
  const hit=(id,from,delay,duration)=>$(id).animate([{scale:from,opacity:0},{scale:.96,opacity:1,offset:.62},{scale:1,opacity:1}],
    {duration,delay,fill:'backwards',easing:'cubic-bezier(.3,.7,.3,1)'});
  hit('callout',1.35+.4*Math.min(1,impact),0,260);
  hit('sub',1.5,130,240);
  $('combo').animate([{scale:1},{scale:1.22,offset:.35},{scale:1}],{duration:340,delay:90,easing:'ease-out'});
}
function signal(name,text='',sub=''){
  // Only a scored landing arrives without its own second line.
  const landed=name==='trick'&&!sub;
  if(text==='Summit'&&sub==='Tovière')sub='Creux → Val d’Isère';
  if(text==='Summit'&&sub==='Tommeuses')sub='Henri → Val Claret';
  if(name==='crash'&&canPractice())sub=usingController?'Hold D-pad up to rewind':touchUI()?'Hold the rewind arrow to retry':'Hold Backspace to rewind';
  if((name==='land'||name==='trick')&&!sub&&run.touchdown===run.time){
    audio.play('land',run.impact);
    sub=run.landingGrade+(run.switchStance?' · Switch':'');
    if(name==='trick')audio.play(name);
  }
  else audio.play(name);
  if(buzz[name]&&touchUI()&&!run?.ride)navigator.vibrate?.(buzz[name]);
  if(name==='finish') return finish();
  if(!text)return;
  $('messages').classList.toggle('notice',name!=='count'&&name!=='start');
  $('messages').classList.toggle('long',text.length>22);
  $('callout').textContent=text;
  $('sub').textContent=sub;
  if(landed&&!reduceMotion.matches)slam(run.impact||0);
  noticeUntil=run.time+(name==='trick'?1.65:.96);
}
function changeCamera(){
  if(inTunnel(run?.ride))return;
  lookAround.reset();
  mode=(mode+1)%4;
  if(state==='riding')signal('click',['Chase','Helmet','Close','Wide'][mode],mode===1?
    usingController?'D-pad left or right to look around':touchUI()?'Drag to look around':'Drag or hold [ ] to look around':'');
}
$('view').onclick=changeCamera;
function canPractice(){
  return run.free&&!run.ride&&!(race?.joined&&race.finished===null);
}
function finishPractice(jump){
  practice.resume(run,jump);
  run.snow=snowAt(run);
  fastest=noticeUntil=tipUntil=tipNext=venueCheck=0;
  radarTime=-1;
  $('sub').textContent=$('callout').textContent='';
  $('scrub').hidden=true;
  $('race').classList.remove('rewinding');
}
function marker(retry){
  if(!canPractice()||practice.active)return;
  if(retry){
    if(!practice.retry(run))return signal('click','No marker','Press N on snow to mark your line');
    run.rewinding=true;
    view.fun?.(run,0);
    finishPractice(false);
    view.reset();
  }else if(practice.mark(run)){
    signal('click','Marker set',usingController?'Click right stick to retry':touchUI()?'Retry from the pause menu':'Enter to retry');
  }else signal('click','Land first','Set a marker while on snow');
}
const rewindButton=$('rewind');
rewindButton.onpointerdown=e=>{
  e.preventDefault();
  rewindButton.setPointerCapture(e.pointerId);
  keys.add('Rewind');
};
rewindButton.onlostpointercapture=()=>keys.delete('Rewind');

const canPress=()=>run.free&&run.board&&!run.piste?.features;
function hud(){
  $('race').classList.toggle('helmet',mode===1);
  $('race').classList.toggle('rewinding',practice.active);
  rewindButton.hidden=!canPractice();
  $('scrub').hidden=!practice.active;
  if(practice.active){
    $('rewound').textContent='−'+practice.elapsed.toFixed(1)+' s';
    $('scrub').style.setProperty('--back',Math.min(100,practice.elapsed/15*100)+'%');
  }
  $('view').hidden=inTunnel(run.ride);
  if(run.time>noticeUntil) { $('callout').textContent=''; $('sub').textContent=''; }
  $('charge').style.width=run.charge*100+'%';
  // Little hops off rollers don't need the air panel; real airs and charges do.
  const rail=run.rail;
  const grindButton=$('grind');
  const pressable=canPress();
  if(!grindButton.classList.contains('pressed')){
    grindButton.hidden=!(pressable||rail||run.piste?.features?.some(f=>f.kind==='box'||f.kind==='rail'));
    const label=pressable?'Press':'Grind';
    if(grindButton.textContent!==label){
      grindButton.textContent=label;
      grindButton.setAttribute('aria-label',pressable?'Drag up for nose press or down for tail press':'Drag to slide or press on a rail');
    }
  }
  const butter=pressable&&run.pressTime>0&&!run.air;
  const preparing=!!rail||butter||run.charge>0||run.air>0&&(!run.natural||run.airTime>.3||run.trickDir||run.grabDir);
  $('aerial').hidden=!preparing;
  const meter=$('balance');
  meter.hidden=!rail&&!butter;
  if(!meter.hidden){
    const target=.32-.20*run.pressDifficulty;
    meter.style.setProperty('--lean',50+run.balance*50+'%');
    meter.style.setProperty('--target',target*50+'%');
    meter.dataset.tap=run.balance>target?'left':run.balance< -target?'right':'';
    meter.setAttribute('aria-valuenow',Math.round(run.balance*100));
  }
  if(rail){
    $('move').textContent=rail.style.name+' · '+rail.f.kind;
    $('hang').textContent=rail.distance.toFixed(1)+' m';
  }else if(butter&&!run.charge){
    $('move').textContent=(run.pressInput>0?'Nose':'Tail')+(run.pressPivot?' butter':' press');
    $('hang').textContent=run.pressTime.toFixed(1)+' s';
  }else if(preparing){
    const pop=run.popFoot||Math.sign(run.press);
    const jump=run.free&&run.board&&(!run.air||run.popFoot)?pop>0?'Nollie':'Ollie':run.air?'Airborne':'Release to jump';
    $('move').textContent=[run.chain?.name,run.moveName].filter(Boolean).join(' + ')||jump;
    $('hang').textContent=run.air?run.airTime.toFixed(1)+' s':Math.round(run.charge*100)+'%';
  }
  $('hints').hidden=preparing;
  $('speedometer').style.setProperty('--velocity',Math.min(100,run.speed*3)+'%');
  $('speedometer').dataset.pace=run.speed>=100/3.6?'fast':run.speed>=80/3.6?'quick':'';
  $('clock').textContent=timeText(run.time);
  $('speed').textContent=Math.round(run.speed*3.6);
  const engage=run.free&&board&&!run.air&&!run.rail&&!run.crash&&!run.ride&&!butter&&run.speed>3;
  const edge=(run.edge>0)!==(run.goofy!==run.switchStance)?'Toe':'Heel';
  $('edge-label').textContent=!engage?'':run.sideslip?'Sideslip':run.brake?run.powder?'Slash':'Speed check':Math.abs(run.slip)>.15?run.powder?'Slash':'Skid':
    Math.abs(run.edge)>.26?edge+(run.carving?' carve':' edge'):'';
  if(run.free)return freeHud();
  $('gates').textContent=run.hits+'/'+course.gates.length;
  $('score').textContent=fmt(run.score);
  $('distance').style.width=run.s*100/course.length+'%';
  $('combo').textContent=run.streak<2?'':Math.min(5,run.streak)+'× STREAK';
  $('hints').style.opacity=run.time>7?0:1;
}

function press(key){
  usingController=false;
  if(race?.joined && race.open(clock()))return;
  if(key==='RideOrRecover'){
    if(state!=='riding'||practice.active)return;
    if(liftAvailable())return rideLift();
    run.recover();view.reset();
    return;
  }
  if(run.free && !run.speed && !run.ride && !run.crash && !run.air &&
     (key==='Boost'||key==='Up'&&!keys.has('Trick')&&!keys.has('Grab')&&!keys.has('Grind')))run.speed=4;
  keys.add(key);
  if(key==='Space' && state==='riding' && !run.air && !run.rail && !run.crash && !run.ride && (run.free||run.speed>=5)){
    run.previousJump=true; run.charge=Math.max(run.charge,.01);
  }
  run.arm(readControls(keys,pads));
}

// Menus: a letter clicks the button that shows it (data-hotkey), and the
// arrows move between buttons. Typing in a field is left alone.
function menuKey(e){
  if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||$('atlas')||e.repeat)return false;
  const shown=[...panel.querySelectorAll('button,input,a[href]')].filter(b=>!b.disabled&&b.offsetParent!==null);
  const hot=shown.find(b=>b.dataset.hotkey && b.dataset.hotkey!=='Esc' && b.dataset.hotkey.toUpperCase()===e.key.toUpperCase());
  if(hot){hot.click();return true;}
  const step={ArrowDown:1,ArrowRight:1,ArrowUp:-1,ArrowLeft:-1}[e.key];
  if(!step)return false;
  const i=shown.indexOf(document.activeElement);
  shown[i<0?0:(i+step+shown.length)%shown.length]?.focus();
  return true;
}
window.addEventListener('keydown',e=>{
  if(panel.open && e.code==='KeyM' && $('atlas') && !e.repeat && e.target.tagName!=='SELECT'){back();return;}
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(panel.open){ if(menuKey(e))e.preventDefault(); return; }
  audio.unlock();
  if(state==='home'){
    const focused=document.activeElement!==document.body;
    if(e.code==='Enter'&&!focused) startFree();
    else if(e.code==='ArrowLeft'||e.code==='ArrowRight') choose(index,e.code==='ArrowRight');
    else if(e.code==='KeyM')mountainMap();
    else if(e.code==='KeyK')riderMenu();
    else if(e.code==='KeyH')help();
    else if(e.code==='KeyF')friends();
    else if(e.code==='KeyA')$('arcade').click();
    return;
  }
  if(!active())return;
  if(e.code==='Enter'&&canPractice())e.preventDefault();
  if(keyNames[e.code]){
    e.preventDefault();
    if(!e.repeat)press(keyNames[e.code]);
  }
  if(e.repeat)return;
  if(e.code==='Escape'||e.code==='KeyP'){
    e.preventDefault();
    pauseMenu();
  }
  if(e.code==='KeyC')changeCamera();
  if(e.code==='KeyF'&&run.free){pauseMenu();friends();}
  if(e.code==='KeyH'){pauseMenu();help();}
  // J joins an open call, otherwise opens Race friends.
  if(e.code==='KeyJ'&&run.free){
    if(race&&!race.joined&&race.open(clock()))joinRace();
    else if(!race?.joined||race.finished!==null){pauseMenu();raceMenu();}
  }
  if(e.code==='KeyM')map();
  if(state==='riding'&&(e.code==='KeyN'||e.code==='Enter'))marker(e.code==='Enter');
  if(/^Digit[1-4]$/.test(e.code)&&run.free)shout(+e.code[5]-1);
});
window.addEventListener('keyup',e=>keys.delete(keyNames[e.code]));
for(const button of touch){
  // The left thumb steers independently while the other one aims a press.
  const key=({Left:'TouchLeft',Right:'TouchRight'})[button.dataset.key]||button.dataset.key, pad=key in pads;
  let origin;
  button.onpointerdown=e=>{
    e.preventDefault();button.setPointerCapture(e.pointerId);
    if(pad)origin=[e.clientX,e.clientY];
    if(!pad||key==='Grind')press(key);
    button.classList.add('pressed');
  };
  if(pad)button.onpointermove=e=>{
    if(!origin)return;
    pads[key]=padDirection(e.clientX-origin[0],e.clientY-origin[1]);
    button.textContent=moves[pads[key]]?.[0]||key;
    run.arm(readControls(keys,pads));
  };
  button.onlostpointercapture=()=>{
    keys.delete(key);
    if(pad){
      if(origin && key!=='Grind' && !pads[key])run.arm(key==='Grab'?{grabDir:'right'}:{trickDir:'left'});
      origin=null;pads[key]='';button.textContent=key;
    }
    button.classList.remove('pressed');
  };
}
window.addEventListener('blur',()=>{if(active())pauseMenu();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&active())pauseMenu();});

const snow=$('flurry').getContext('2d');
const flakes=Array.from({length:95},()=>[Math.random(),Math.random(),Math.random()*1.7+.35]);
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
function resize(){
  snow.canvas.width=innerWidth; snow.canvas.height=innerHeight;
  view?.resize();
  if(view?.scene&&!active()&&state!=='loading')view.draw(run,0,mode);
}
window.addEventListener('resize',resize);
resize();
function flurry(t){
  if(reduceMotion.matches)return;
  snow.clearRect(0,0,innerWidth,innerHeight);
  snow.fillStyle='#fffcf2aa';
  snow.beginPath();
  for(let [x,y,r] of flakes){
    const px=(x*innerWidth+t*.018*r+Math.sin(y*12+t*.0009)*6)%innerWidth;
    const py=(y*innerHeight+t*.028*r)%innerHeight;
    snow.moveTo(px+r,py);
    snow.arc(px,py,r,0,Math.PI*2);
  }
  snow.fill();
}
let controllerIndex,controllerButtons=0;
window.addEventListener('gamepadconnected',e=>{
  if(e.gamepad.mapping==='standard'){controllerIndex=e.gamepad.index;controllerButtons=0;}
});
window.addEventListener('gamepaddisconnected',e=>{
  if(controllerIndex===e.gamepad.index){controllerIndex=undefined;usingController=false;}
});

function frame(now) {
  requestAnimationFrame(frame);
  const dt=Math.max(0,Math.min(.1,(now-previous)/1000));
  previous=now;
  if(crew.room)crew.publish(run&&(active()||paused())?run:null,course?.id);
  if(state==='home'){if(!panel.open)flurry(now);return;}
  let controller;
  if(controllerIndex!==undefined){
    controller=gamepad(navigator.getGamepads()[controllerIndex],controllerButtons);
    controllerButtons=controller.buttons;
    if(controller.pause){
      if(active())pauseMenu();
      else if(paused()&&$('resume'))resume();
      return;
    }
  }
  if(!active())return;
  const input=readControls(keys,pads,canPress()&&!run.rail&&!run.air);
  if(controller){
    for(const [key,value] of Object.entries(controller.input))if(value){
      input[key]=value;
      usingController=true;
    }
    if(controller.camera){usingController=true;changeCamera();}
    if(controller.recover&&state==='riding'&&!practice.active){run.recover();view.reset();}
    if(controller.mark||controller.retry){usingController=true;marker(controller.retry);}
  }
  if(countdown>0){
    const n=Math.ceil(countdown);
    countdown-=dt;
    if(countdown<=0){ state='riding';signal('start','Go!'); }
    else if(n!==Math.ceil(countdown))signal('count',Math.ceil(countdown),course.resort+'  /  '+course.name);
  } else {
    const holding=run.free&&raceFrame();
    const allowed=canPractice();
    const reversing=allowed&&(keys.has('Rewind')||controller?.rewind)&&practice.rewind(run,dt);
    if(!reversing&&practice.active)finishPractice(input.jump);
    if(allowed&&!reversing)practice.record(run);
    if(reversing){
      radarTime=-1;
      run.snow=snowAt(run);
    }
    const steps=holding||reversing?0:Math.ceil(dt*90);
    for(let i=0;i<steps;i++)run.step(dt/steps,input);
    audio.update({active:active()&&!reversing,speed:run.speed,board,brake:run.brake,air:run.air,turn:run.turn,carve:!!run.carving,ride:!!run.ride,powder:run.powder,
      helmet:mode===1,edge:run.edge,gait:run.gait,stride:run.stride,cadence:run.cadence,slip:run.slip,butter:run.butter,
      grind:run.rail?.f.kind||'',slide:run.slide,balance:run.balance,
      firm:run.snow?.firm,loose:run.snow?.loose,
      ...(run.free?terraceMix(course,run.x,run.z,-view.camera.rotation.y):{}),
      glance:mode===1?view.look?.yaw:0});
    if(!run.free)record(samples,run);
    hud();
  }
  view.others=run.free&&crew.room?crew.visible(course.id):[];
  view.race=run.free&&!race?.dismissed?race:null;
  raceHud();
  const ghost=best && !prefs.hideGhost && playback(best,run.time,course);
  view.look=lookAround.update(dt,controller?.glance);
  view.adapt(dt);
  view.draw(run,dt,mode,ghost);
  funSlope(view.fun?.(run,dt));
  edges();
}
// Bells ring as you pass them; the Kästle parallel slalom times you to the line.
function funSlope(e){
  if(!e)return;
  if(e.bell)audio.play('bell');
  if(e.start)signal('gate','Parallel slalom','Go!');
  if(e.dnf)signal('miss','Missed the finish');
  if(e.finish!==undefined){
    const best=e.best===null||e.finish<e.best;
    signal(best?'trick':'gate',e.finish.toFixed(2)+' s',best?(e.best===null?'Parallel slalom':'Best on the slalom'):'Best '+e.best.toFixed(2)+' s');
  }
}
requestAnimationFrame(frame);

// Friends out of sight get an arrow at the edge of the screen pointing the way.
const pins=new Map();
function edges(){
  const box=$('mates'), cam=view.camera, seen=new Set();
  const w=innerWidth, h=innerHeight, m=46;
  for(const o of view.others){
    const p=placeOf(course,o.state);
    const v=cam.position.clone().set(p.x,course.ground(p.x,p.z)+2,p.z).applyMatrix4(cam.matrixWorldInverse);
    const behind=v.z>0, fx=cam.projectionMatrix.elements[0], fy=cam.projectionMatrix.elements[5];
    let sx=v.x*fx/-v.z, sy=v.y*fy/-v.z;
    if(!behind && Math.abs(sx)<.92 && Math.abs(sy)<.88)continue;
    // Behind you: point along the ground toward them, from the bottom of the screen.
    if(behind){sx=v.x;sy=-Math.abs(v.z)*.6-Math.abs(v.y);}
    // Keep clear of the controls along the bottom (touch buttons or the hint bar).
    const top=70, bottom=h-(touchUI()?200:120), cy=(top+bottom)/2;
    const ang=Math.atan2(-sy*h,sx*w), half=[w/2-m,(bottom-top)/2];
    const t=Math.min(half[0]/Math.abs(Math.cos(ang)||1e-6),half[1]/Math.abs(Math.sin(ang)||1e-6));
    let pin=pins.get(o.id);
    if(!pin){
      pin=document.createElement('div');pin.className='mate-pin';
      pin.innerHTML='<i></i><span></span>';
      box.append(pin);pins.set(o.id,pin);
    }
    seen.add(o.id);
    const d=Math.hypot(p.x-run.x,p.z-run.z);
    const text=o.name+' · '+(d<1000?Math.round(d/10)*10+' m':(d/1000).toFixed(1)+' km');
    if(pin.dataset.text!==text){pin.dataset.text=text;pin.lastChild.textContent=text;pin.style.setProperty('--mate','#'+o.color.toString(16).padStart(6,'0'));}
    pin.style.transform='translate('+(w/2+Math.cos(ang)*t)+'px,'+(cy+Math.sin(ang)*t)+'px) translate(-50%,-50%)';
    pin.firstChild.style.transform='rotate('+ang+'rad)';
  }
  for(const [id,pin] of pins)if(!seen.has(id)){pin.remove();pins.delete(id);}
}
