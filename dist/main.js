import { FreeRide, loadResort, resorts, liftName } from './resort.js';
import { mountAtlas, drawRadar, colors } from './atlas.js';
import { makeCourse, Run, trails } from './course.js';
import { trailMap } from './map.js';
import { MountainAudio } from './audio.js';
import { View } from './view.js';
import { record, playback } from './ghost.js';

const $ = id => document.getElementById(id);
const audio = new MountainAudio();
const panel = $('panel');
const keys = new Set();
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

let index=prefs.index??0, board=!!prefs.board, course;
let run, view, mode=0, state='home', previous=0, countdown=0, noticeUntil=0, back;
let samples, best;
let resortId=prefs.resort||'tignes';
const paused=()=>state==='paused';
const active=()=>state==='countdown'||state==='riding';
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
}
function dismiss() { panel.close(); }
$('dismiss').onclick=()=>back();
panel.oncancel=e=>{e.preventDefault();back();};
panel.onclick=e=>{if(e.target===panel) back();};
const action = (id,name) => '<button class="slant action" id="'+id+'">'+name+'</button>';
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
  $('pick').onclick=()=>{choose(i,board);start(preview);};
  $('records').onclick=()=>records(i);
}
$('trail').onclick=()=>mountainMap();
function mapCredits(id){
  const official=id==='tignes'?'https://www.tignes.net/ski/domaine-skiable/plan-des-pistes':
    'https://www.lesarcs.com/fr/guide-pratique-les-arcs/domaines-et-remontees-mecaniques';
  return `<div class="credits"><a href="${official}" target="_blank" rel="noopener">Official resort map ↗</a> · Routes from <a href="https://www.openskidata.org/" target="_blank" rel="noopener">OpenSkiData</a> /
    <a href="https://openskimap.org/" target="_blank" rel="noopener">OpenSkiMap.org</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL),
    <a href="https://skimap.org/" target="_blank" rel="noopener">Skimap.org</a>, <a href="https://whosonfirst.org/" target="_blank" rel="noopener">Who’s On First</a>, © <a href="https://mapterhorn.com/" target="_blank" rel="noopener">Mapterhorn</a> ·
    Terrain © <a href="https://www.data.gouv.fr/datasets/rge-alti-r" target="_blank" rel="noopener">IGN RGE ALTI®</a> ·
    Download <a href="./data/tignes.json" download>Tignes</a> / <a href="./data/les-arcs.json" download>Les Arcs</a> data.
    For gameplay only. Routes and elevation are approximate.</div>`;
}

async function mountainMap(id=resortId){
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
  try {world=await loadResort(id);}
  catch{target.textContent='Map download failed. Select a resort to retry.';return;}
  if(!target.isConnected||!panel.open)return;
  const live=riding && run.course===world;
  mountAtlas(target,world,live?run:null,feature=>start(world,feature),leave);
}

async function startFree(){
  const button=$('start');
  button.disabled=true;
  const label=button.lastChild;
  label.textContent='Loading…';
  let world;
  try{world=await loadResort(resortId);}
  catch{
    if(!panel.open)modal('Map unavailable','<p>Check your connection and try again.</p>',dismiss);
    return;
  }
  finally{button.disabled=false;label.textContent='Free ride';}
  if(state==='home'&&!panel.open)start(world);
}

function rideLift(){
  if(!run?.free||state!=='riding'||(!run.station&&!run.ride)||run.air||run.crash)return;
  clearKeys();run.boardLift();view.reset();hud();
}

let radarTime=-1;
function freeHud(){
  const {piste,station,ride,altitude}=run;
  const lift=ride?.lift||station;
  const standing=!run.speed&&!ride&&!run.crash;
  const available=!!lift&&!run.air&&!run.crash;
  const name=ride?liftName(course,ride.lift):piste?piste.name||'On piste':'Off piste';
  $('location').textContent=name;
  $('where').style.borderColor=ride?'#ffbf30':colors[piste?.level]||'#f5f5f5';
  $('elevation').textContent=Math.round(altitude)+' m';
  $('area').textContent=course.name+(ride?' · '+Math.floor(ride.t*100)+'%':'');
  $('progress').hidden=!ride;
  if(ride)$('distance').style.width=ride.t*100+'%';
  $('board-lift').hidden=!available;
  if(available)$('board-label').textContent=ride?'Skip to top':'Ride '+liftName(course,lift);
  $('push').hidden=!standing;
  $('combo').textContent=run.score?fmt(run.score)+' PTS':'';
  $('hints').style.opacity=available?0:standing||run.time<10?1:0;
  touch[3].textContent=standing?'Push':'Tuck';
  document.body.classList.toggle('on-lift',!!ride);
  if(run.time>=radarTime){
    drawRadar($('radar'),course,run);
    radarTime=run.time+.09;
  }
}
$('board-lift').onclick=rideLift;
$('mini').onclick=map;
$('push').onclick=()=>{if(state==='riding')run.speed=6;};


function help() {
  const controls=[['Carve','← →','A D'],['Push / brake','↑ ↓','W S'],['Board lift / skip ride','E'],['Charge, release to jump','Space'],['Spin in the air','← →'],['Backflip / frontflip','Q E'],[board?'Indy grab':'Safety grab','X'],['Camera / map','C M'],['Recover / pause','R Esc']];
  const touchHint=matchMedia('(pointer:coarse)').matches || innerWidth<=860;
  const guide=controls.map(([name,...buttons])=>'<div class="control">'+name+'<span>'+buttons.map(s=>'<kbd>'+s+'</kbd>').join('')+'</span></div>').join('');
  const leave=paused()?pauseMenu:dismiss;
  modal('How to play','<p>Push off and steer anywhere. Hold ↑ to skate across flat sections. Brake to a stop and turn in place. Tap the map to find another piste or lift.</p>'+
    (touchHint?'<p>Hold a side button to turn. Hold Jump to charge, then release. Tap a direction in the air to spin or hold Jump for a grab.</p>':'')+
    guide+'<h3>In the air</h3><p>Release a charged jump at speed. Start a new turn to spin. Combine tricks and finish rotating before landing to score.</p><h3>Lifts</h3><p>Yellow dots on the small map are lift bases. Get within 45 m and tap Ride or press E. Exit automatically at the top or skip ahead.</p><h3>Arcade</h3><p>Race through pairs of flags on four fictional courses. Chain gates for up to 5× points and race your personal best ghost.</p>'+action('okay','Got it'),leave);
  $('okay').onclick=leave;
}
$('help').onclick=help;
$('arcade').onclick=()=>selectTrail();
function records(selected){
  modal('Records','<p>Your highest score and fastest time on this device.</p>'+
    trails.map((t,i)=>'<h3>'+t.resort+' · '+t.name+'</h3>'+[false,true].map(b=>{
      const r=prefs[recordKey(i,b)];
      return row(b?'Snowboarder':'Skier',r?fmt(r.score)+' pts  ·  '+timeText(r.time):'—');
    }).join('')).join('')+action('done','Back'),()=>selectTrail(selected));
  $('done').onclick=back;
}

function clearKeys(){
  keys.clear();
  touch.forEach(button=>button.classList.remove('pressed'));
}
function home(){
  dismiss(); clearKeys(); state='home';
  audio.update({active:false});
  document.body.classList.remove('playing','free','on-lift');
  $('home').hidden=false; $('race').hidden=true;
  view?.dispose();
}
function start(selected,feature) {
  course=selected;
  dismiss(); clearKeys();
  if(!view) {
    try { view=new View($('game'),$('sky')); }
    catch {
      modal('Graphics unavailable','<p>Enable WebGL 2 and hardware acceleration in your browser, then reload to ride.</p>',dismiss);
      return;
    }
  }
  if(!view.scene || run.course!==course || run.board!==board) view.load(course,board);
  else view.reset();
  run=course.free?new FreeRide(course,board,signal,feature):new Run(course,board,signal);
  samples=[];
  best=!run.free && prefs[recordKey(index,board)]?.samples;
  if(run.free){
    radarTime=-1;
    resortId=prefs.resort=course.id;
    choose(index,board);
  }else record(samples,run);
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
  clearKeys(); state='paused'; audio.update({active:false});
  modal('Paused','<p>'+(run.free?course.name+' · Free ride':course.resort+' · '+course.name)+' · '+(board?'Snowboarder':'Skier')+'</p>'+
    action('resume','Resume')+'<div class="actions"><button id="restart" class="secondary">Restart</button><button id="run-map" class="secondary">Open map</button><button id="controls" class="secondary">How to play</button><button id="quit" class="secondary">Main menu</button></div>'+
    (best?'<button id="toggle-ghost" class="record">Personal best ghost <b>'+(prefs.hideGhost?'Off':'On')+'</b></button>':''),resume);
  if(best) $('toggle-ghost').onclick=()=>{
    prefs.hideGhost=!prefs.hideGhost;
    $('toggle-ghost').lastChild.textContent=prefs.hideGhost?'Off':'On';
    save();
  };
  $('resume').onclick=resume; $('restart').onclick=()=>start(course,run.start); $('quit').onclick=home;
  $('run-map').onclick=map; $('controls').onclick=help;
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
function signal(name,text='',sub=''){
  audio.play(name);
  if(name==='finish') return finish();
  if(!text)return;
  $('messages').classList.toggle('notice',name!=='count'&&name!=='start');
  $('callout').textContent=text;
  $('sub').textContent=sub;
  noticeUntil=run.time+(name==='trick'?1.65:.96);
}
function changeCamera(){
  mode=(mode+1)%3;
  if(state==='riding')signal('click',['Chase','Close','Wide'][mode]);
}
$('view').onclick=changeCamera;
function hud(){
  if(run.time>noticeUntil) { $('callout').textContent=''; $('sub').textContent=''; }
  $('charge').style.width=run.charge*100+'%';
  touch[4].textContent=run.air?'Grab':'Jump';
  $('clock').textContent=timeText(run.time);
  $('speed').textContent=Math.round(run.speed*3.6);
  if(run.free)return freeHud();
  $('gates').textContent=run.hits+'/'+course.gates.length;
  $('score').textContent=fmt(run.score);
  $('distance').style.width=run.s*100/course.length+'%';
  $('combo').textContent=run.streak<2?'':Math.min(5,run.streak)+'× STREAK';
  $('hints').style.opacity=run.time>7?0:1;
}

const keyNames={ArrowLeft:'Left',KeyA:'Left',ArrowRight:'Right',KeyD:'Right',KeyW:'Up',ArrowUp:'Up',KeyS:'Down',ArrowDown:'Down',Space:'Space',KeyX:'Grab',KeyQ:'Back',KeyE:'Front'};
function press(key){
  if(run.free && key==='Front' && !run.air)return rideLift();
  if(run.free && key==='Up' && !run.speed && !run.ride && !run.crash)run.speed=4;
  keys.add(key);
  if(key==='Space' && state==='riding' && !run.air && !run.crash && run.speed>=5) {
    run.previousJump=true; run.charge=Math.max(run.charge,.01);
  }
}
window.addEventListener('keydown',e=>{
  if(panel.open && e.code==='KeyM' && $('atlas') && !e.repeat && e.target.tagName!=='SELECT'){back();return;}
  if(e.metaKey||e.ctrlKey||e.altKey||panel.open)return;
  audio.unlock();
  if(state==='home'){
    if(e.code==='Enter'&&document.activeElement===document.body) startFree();
    else if(e.code==='ArrowLeft'||e.code==='ArrowRight') choose(index,e.code==='ArrowRight');
    else if(e.code==='KeyM')mountainMap();
    return;
  }
  if(!active())return;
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
  if(e.code==='KeyM')map();
  if(e.code==='KeyR'&&state==='riding'){run.recover();view.reset();}
});
window.addEventListener('keyup',e=>keys.delete(keyNames[e.code]));
for(let button of touch){
  button.onpointerdown=e=>{
    e.preventDefault();button.setPointerCapture(e.pointerId);
    press(button.dataset.key);button.classList.add('pressed');
  };
  button.onlostpointercapture=()=>{keys.delete(button.dataset.key);button.classList.remove('pressed');};
}
window.addEventListener('blur',()=>{if(active())pauseMenu();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&active())pauseMenu();});

const snow=$('flurry').getContext('2d');
const flakes=Array.from({length:95},()=>[Math.random(),Math.random(),Math.random()*1.7+.35]);
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
function resize(){
  snow.canvas.width=innerWidth; snow.canvas.height=innerHeight;
  view?.resize();
  if(view?.scene&&!active())view.draw(run,0,mode);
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
function frame(now) {
  requestAnimationFrame(frame);
  const dt=Math.max(0,Math.min(.1,(now-previous)/1000));
  previous=now;
  if(state==='home'){if(!panel.open)flurry(now);return;}
  if(!active())return;
  const input={steer:+keys.has('Right')-keys.has('Left'),jump:keys.has('Space'),tuck:keys.has('Up'),
    brake:keys.has('Down'),flip:+keys.has('Back')-keys.has('Front'),grab:keys.has('Grab')||(run.air>0&&keys.has('Space'))};
  if(countdown>0){
    const n=Math.ceil(countdown);
    countdown-=dt;
    if(countdown<=0){ state='riding';signal('start','Go!'); }
    else if(n!==Math.ceil(countdown))signal('count',Math.ceil(countdown),course.resort+'  /  '+course.name);
  } else {
    const steps=Math.ceil(dt*90);
    for(let i=0;i<steps;i++)run.step(dt/steps,input);
    audio.update({active:active(),speed:run.speed,board,brake:run.brake,air:run.air,turn:run.turn});
    if(!run.free)record(samples,run);
    hud();
  }
  const ghost=best && !prefs.hideGhost && playback(best,run.time,course);
  view.draw(run,dt,mode,input.grab,ghost);
}
requestAnimationFrame(frame);
