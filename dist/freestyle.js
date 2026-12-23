// Directions run clockwise from the nose of the board or the ski tips.
export const moves = {
  up:           ['↑','Frontflip','Nose','Nose'],
  'up-right':   ['↗','Right cork 360','Slob','Right mute'],
  right:        ['→','Right 360','Indy','Right safety'],
  'down-right': ['↘','Right backflip 360','Tindy','Right tail'],
  down:         ['↓','Backflip','Tail','Tail'],
  'down-left':  ['↙','Left backflip 360','Stalefish','Left tail'],
  left:         ['←','Left 360','Melon','Left safety'],
  'up-left':    ['↖','Left cork 360','Method','Left mute']
};

export function direction(x,y){
  return [y<0?'up':y>0?'down':'',x<0?'left':x>0?'right':''].filter(Boolean).join('-');
}

export function padDirection(x,y){
  if(Math.hypot(x,y)<10)return '';
  const angle=Math.round(Math.atan2(x,-y)*4/Math.PI);
  return Object.keys(moves)[(angle+8)%8];
}

// Keep WASD independent of the arrows, so holding W for speed doesn't turn
// a left-arrow grab into an upper-left grab.
export function readControls(keys,pads){
  const down=k=>+keys.has(k);
  const x=down('Right')-down('Left'),y=down('Down')-down('Up');
  const trick=keys.has('Trick'),grab=keys.has('Grab'),grind=keys.has('Grind');
  const usingArrows=trick||grab||grind;
  const dir=direction(x,y);
  return {
    steer:down('D')-down('A') || (usingArrows?0:x),
    tuck:!!(down('W')||!usingArrows&&y<0),
    brake:!!(down('S')||!usingArrows&&y>0),
    jump:keys.has('Space'),flip:down('Back')-down('Front'),
    boost:keys.has('Boost'),carve:keys.has('Carve'),
    grind,railDir:pads.Grind || (grind?dir:''),
    trick:trick||!!pads.Trick,
    trickDir:pads.Trick || (trick?dir:''),
    grabDir:pads.Grab || (grab?dir:''),
    grab:grab||!!pads.Grab
  };
}

const clamp=n=>Math.min(1,Math.max(0,n));
const smooth=t=>t*t*(3-2*t);
const sideOf=dir=>dir.endsWith('left')?-1:dir.endsWith('right')?1:0;

// Accelerate into the tuck, carry angular momentum, then open to spot the
// landing. Extending a spin changes only the end of the constant-rate phase.
function rotation(t,end){
  const ease=.15;
  if(t>=end)return 1;
  const distance=t<ease?t*t/(2*ease):t>end-ease?end-ease-(end-t)**2/(2*ease):t-ease/2;
  return distance/(end-ease);
}

export class RiderMotion {
  clearMoves(){
    this.clearAir();
    this.airTime=0;
    this.catchTurn=0;
    this.switchStance=false;
    this.stance=this.impact=this.landing=this.rebound=this.wind=0;
    this.rail=this.chain=this.lastRail=null;
    this.slide=this.balance=this.press=this.grind=0;
    this.landingGrade='';
    this.touchdown=undefined;
  }

  clearAir(){
    this.trickDir=this.grabDir='';
    this.grab=this.spin=this.flip=this.rotationTime=this.grip=0;
    this.cork=this.pop=this.spot=this.tweak=this.tweakTime=0;
    this.loadAtTakeoff=0;
    this.rotations=1;
    this.halfTurn=false;
  }

  get chargePose(){
    return this.charge+this.loadAtTakeoff*smooth(clamp(1-this.airTime/.085));
  }

  // The legs take the hit over the first tenth of a second and release
  // more slowly. Keep this motion after the scoring state has been cleared.
  settle(dt){
    const t=this.time-this.touchdown;
    if(t>=0){
      this.landing=this.impact*smooth(clamp(t/.095))*smooth(clamp((.41-t)/.315));
      if(!this.air)this.spot=smooth(clamp(1-t/.095));
      this.rebound=this.impact*smooth(clamp((t-.19)/.19))*smooth(clamp((.62-t)/.24));
      this.catchTurn*=Math.exp(-dt*17);
    }
    if(!this.charge)this.wind*=Math.exp(-dt*12);
    if(!this.rail){
      const release=Math.exp(-dt*16);
      this.grind*=release;this.slide*=release;this.press*=release;this.balance*=release;
    }
    const switching=Math.round(Math.abs(this.spin)*2)%2&&this.spot;
    this.stance+=((this.switchStance?1-switching:switching)-this.stance)*(1-Math.exp(-dt*15));
  }

  get moveName(){
    const names=[];
    if(this.trickDir){
      let name=moves[this.trickDir][1];
      if(sideOf(this.trickDir))name=name.replace('360',String(this.rotations*360));
      else if(this.rotations>=2)name=(this.rotations===2?'Double ':'Triple ')+name.toLowerCase();
      names.push(name);
    }
    else{
      if(this.spin)names.push('360');
      if(this.flip)names.push(this.flip>0?'Backflip':'Frontflip');
    }
    if(this.grabDir)names.push(moves[this.grabDir][this.board?2:3]);
    else if(this.grab)names.push(this.board?'Indy':'Safety');
    if(this.tweakTime>.12)names[names.length-1]+=' tweak';
    return names.join(' + ');
  }

  arm(keys){
    if(this.rail||(!this.air && !this.charge))return;
    // A small grace period lets two sequential arrow presses make a diagonal.
    if(keys.trickDir && (!this.air || this.rotationTime<.12)){
      if(this.halfTurn){this.halfTurn=false;this.rotations=1;}
      if(!this.trickDir?.includes('-') || keys.trickDir.includes('-'))this.trickDir=keys.trickDir;
    }
    if(keys.grabDir && (!this.air || this.grab<.14)){
      if(!this.grabDir?.includes('-') || keys.grabDir.includes('-'))this.grabDir=keys.grabDir;
    }
  }

  fall(){
    this.signal('crash','Wipeout');
    this.falls++;
    this.crash=1;
    this.air=this.charge=this.streak=0;
    this.clearMoves();
    this.speed*=.3;
  }

  jumpInput(dt,keys,grade=0){
    if(keys.jump)this.charge=Math.min(1,this.charge+dt*1.65);
    this.arm(keys);
    this.wind+=(sideOf(this.trickDir)*this.charge-this.wind)*(1-Math.exp(-dt*12));
    if(!keys.jump && this.previousJump && this.charge){
      this.launch(this.free?4.1+this.charge*2.6:4.5+this.charge*3.1,0,grade);
    }
    this.previousJump=!!keys.jump;
  }

  launch(v,height,grade=0){
    this.flightSpeed=this.speed/Math.hypot(1,grade);
    this.vy=v-grade*this.flightSpeed;
    this.air=height+.01;
    this.loadAtTakeoff=this.charge;
    this.charge=this.airTime=0;
    this.pop=1;
    this.natural=false;
    this.signal('jump');
  }

  inAir(dt,keys,steer,groundChange=0,toRail=false){
    this.airTime+=dt;
    const gravity=this.free?9.81:12;
    this.air+=this.vy*dt-gravity*.5*dt*dt-groundChange;
    this.vy-=gravity*dt;
    // Predict the time to the local landing plane, not a fixed animation
    // duration. A steep downslope leaves more time to finish a rotation.
    const relative=this.vy-groundChange/dt;
    const remaining=(relative+Math.sqrt(relative*relative+2*gravity*Math.max(0,this.air)))/gravity;
    this.pop=1-smooth(clamp(this.airTime/.18));
    this.spot=1-smooth(clamp((remaining-.045)/.29));
    this.arm(keys);
    if(!this.trickDir&&!this.flip&&!keys.flip&&!keys.grab&&!this.grabDir&&!keys.grind&&Math.abs(steer)>.55&&remaining>.38){
      this.trickDir=steer<0?'left':'right';
      this.rotations=.5;
      this.halfTurn=true;
    }
    const dir=this.trickDir;
    if(dir){
      this.rotationTime+=dt;
      const side=sideOf(dir);
      const diagonal=side && dir.includes('-');
      const period=(diagonal?.92:side?.68:.76)-.15;
      let end=.15+this.rotations*period;
      const extra=side&&!dir.startsWith('down')?.5:1;
      if(!this.halfTurn&&keys.trickDir===dir&&this.rotations<3&&
        this.rotationTime>=end-.16&&this.rotationTime<end-.15+dt&&remaining>extra*period+.19){
        this.rotations+=extra;
        end+=extra*period;
      }
      const progress=rotation(this.rotationTime,end),turn=progress*this.rotations;
      this.spin=side*turn;
      this.flip=dir==='up'?-turn:dir.startsWith('down')?turn:0;
      this.cork=dir.startsWith('up-')?side*1.24*smooth(clamp(this.rotationTime/.41))*smooth(clamp((end-this.rotationTime)/.18)):0;
    }else if(keys.flip || this.flip){
      // Q/E remain quick flip shortcuts, with a spin if carving into the flip.
      this.rotationTime+=dt;
      const side=this.flip?Math.sign(this.spin):Math.sign(steer);
      this.spin=side*rotation(this.rotationTime,.68);
      this.flip=Math.sign(this.flip||keys.flip)*rotation(this.rotationTime,.79);
    }
    // A flick catches the edge briefly. Holding keeps the hand in place,
    // and changing hands releases the first grip before reaching again.
    if(this.grabDir||keys.grab||this.grab){
      const changing=keys.grabDir&&this.grabDir!==keys.grabDir&&this.grab>.14;
      const hold=!changing&&(keys.grab||keys.grabDir||this.grab<.34);
      this.grip=clamp(this.grip+dt*(hold?7:-9));
      this.grip=Math.min(this.grip,1-this.spot);
      if(changing&&!this.grip)this.grabDir=keys.grabDir;
      if(hold)this.grab+=dt;
      const tweak=keys.tweak||(keys.flip?0:steer);
      this.tweak+=(tweak*this.grip-this.tweak)*(1-Math.exp(-dt*13));
      if(Math.abs(this.tweak)>.5)this.tweakTime+=dt;
    }
    if(this.air>0)return;
    const slope=groundChange/(dt*(this.flightSpeed||this.speed||1));
    this.land(Math.max(0,-relative)/Math.hypot(1,slope),toRail);
  }

  land(velocity,toRail){
    this.air=0;
    // On metal, a flat 90 or 270 sets up a slide. On snow it catches an edge.
    const quarters=toRail?Math.round(this.spin*4):Math.round(this.spin*2)*2;
    const half=Math.trunc(quarters/2),flips=Math.round(this.flip);
    const yawError=Math.abs(this.spin-quarters/4),tilt=Math.abs(this.flip-flips);
    if(yawError>.105||tilt>.073||Math.abs(this.cork)>.32||velocity>19)return this.fall();
    this.catchTurn=this.spin-quarters/4;
    if(quarters%2){this.slide=quarters%2;this.grind=1;}
    if(half%2)this.switchStance=!this.switchStance;
    this.spin=quarters/4;this.flip=flips;
    if(this.trickDir)this.rotations=Math.max(Math.abs(this.spin),Math.abs(this.flip));
    if(!this.spin&&!this.flip)this.trickDir='';
    if(this.grab<.12){this.grab=0;this.grabDir='';}
    const shaky=yawError>.045||tilt>.034||Math.abs(this.slip||0)>.46;
    const heavy=velocity>10.5;
    this.landingGrade=shaky?'Skidded':heavy?'Heavy landing':velocity<4?'Soft landing':'Stomped';
    this.impact=clamp(velocity/10+(shaky?.3:0))*(toRail?.5:1);
    this.touchdown=this.time;
    this.speed*=shaky?.77:heavy?.89:1;
    const count=Number(!!quarters)+Number(!!flips)+Number(!!this.grab);
    let points=150*count*count+(this.trickDir.startsWith('up-')?150:0);
    if(quarters)points+=Math.round(75*(Math.abs(quarters)/2-2));
    if(flips)points+=200*(Math.abs(flips)-1);
    if(this.tweakTime>.12)points+=75;
    const name=[this.chain?.name,this.moveName].filter(Boolean).join(' + ');
    points+=this.chain?.points||0;
    if(toRail){
      if(points)this.chain={name,points};
    }else if(points){
      points=Math.round(points*(shaky?.6:heavy?.85:1));
      this.score+=points;
      this.signal('trick',name+'  +'+points);
      this.chain=null;
    }else if(!this.natural||this.airTime>.3)this.signal('land');
    this.natural=false;
    this.clearAir();
    this.spot=1;
  }
}
