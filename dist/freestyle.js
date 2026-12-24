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

export const keyNames={ArrowLeft:'Left',ArrowRight:'Right',ArrowUp:'Up',ArrowDown:'Down',
  KeyQ:'Trick',KeyW:'Grab',KeyE:'Grind',KeyR:'RideOrRecover',Space:'Space',
  ShiftLeft:'Boost',ShiftRight:'Boost',KeyV:'Carve',Backspace:'Rewind'};

// Arrows aim moves. During a press on snow, a horizontal arrow also pivots
// the board. On a rail, release Grind to balance without changing style.
export function readControls(keys,pads,pressable=false){
  const down=k=>+keys.has(k);
  const x=down('Right')-down('Left'),y=down('Down')-down('Up');
  const trick=keys.has('Trick'),grab=keys.has('Grab'),grind=keys.has('Grind');
  const usingArrows=trick||grab||grind;
  const butter=pressable&&grind&&y!==0&&!trick&&!grab;
  const counter=pressable&&grind&&(keys.has('Left')&&keys.has('Right')||keys.has('TouchLeft')&&keys.has('TouchRight'));
  const dir=direction(x,y);
  return {
    steer:down('TouchRight')-down('TouchLeft') || (!usingArrows||butter?x:0),
    tuck:!usingArrows&&y<0,
    brake:!usingArrows&&y>0,
    jump:keys.has('Space'),tweak:grab?x:0,
    boost:keys.has('Boost'),carve:keys.has('Carve'),
    grind,counter,railDir:pads.Grind || (grind?dir:''),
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
    this.clearPress();
    this.airTime=0;
    this.catchTurn=0;
    this.switchStance=false;
    this.stance=this.impact=this.landing=this.rebound=this.wind=0;
    this.rail=this.chain=this.lastRail=null;
    this.slide=this.balance=this.press=this.grind=this.railPhase=0;
    this.landingGrade='';
    this.touchdown=undefined;
  }

  clearPress(){
    this.pressInput=this.pressFoot=this.pressTime=0;
    this.pressSteer=this.pressSteerTime=this.pressPivot=0;
  }

  get pressDifficulty(){
    return Math.min(1,this.pressTime/10);
  }

  clearAir(){
    this.trickDir=this.grabDir='';
    this.grab=this.spin=this.flip=this.grip=this.grabInput=0;
    this.rotationTime=this.poseTime=this.landingTime=0;
    this.cork=this.pop=this.spot=this.tweak=this.tweakTime=0;
    this.loadAtTakeoff=this.popFoot=this.coil=this.lipLoad=0;
    this.heldSteer=this.trim=this.brace=0;
    this.hop=false;
    this.rotations=1;
    this.halfTurn=false;
  }

  get chargePose(){
    if(this.hop)return this.loadAtTakeoff;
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
      this.catchTurn*=Math.exp(-dt*(this.landingGrade==='Saved'?10:17));
    }
    if(!this.charge)this.wind*=Math.exp(-dt*12);
    if(!this.rail){
      const release=Math.exp(-dt*16);
      this.grind*=Math.exp(-dt*10);
      // Unwind through the hips. Limit the deck's angular speed as the
      // rail ends, then let the last few degrees ease back into line.
      this.slide-=Math.sign(this.slide)*Math.min(Math.abs(this.slide)*(1-release),dt*5.8);
      if(!this.pressTime)this.balance*=release;
      if(!this.butter||this.air)this.press*=this.lastRail?Math.exp(-dt*10):release;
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

  fall(reason='Wipeout'){
    this.signal('crash',reason);
    this.falls++;
    this.crash=1;
    this.air=this.charge=this.streak=0;
    this.clearMoves();
    this.speed*=.3;
  }

  jumpInput(dt,keys,grade=0,lipGrade=grade){
    const board=this.free&&this.board;
    if(keys.jump)this.charge=Math.min(1,this.charge+dt*1.65);
    this.arm(keys);
    this.wind+=(sideOf(this.trickDir)*this.charge-this.wind)*(1-Math.exp(-dt*12));
    // Holding a carve over a roller shouldn't start a 180. A fresh tap in
    // the air still should, even when the rider takes off on an edge.
    this.heldSteer=board&&Math.abs(keys.steer)>.55?Math.sign(keys.steer):0;
    // The tail is still on the ramp when the bindings cross the crest.
    this.lipLoad=board&&this.charge?Math.max(0,grade-lipGrade,this.lipLoad-dt*3):0;
    if(!keys.jump && this.previousJump && this.charge){
      if(board){
        const pace=clamp(this.speed/13), lip=this.lip||0;
        if(this.lipLoad)lipGrade=grade-this.lipLoad;
        const snap=this.boardType==='freestyle'?.18:this.boardType==='powder'?-.14:0;
        // Spring off the loaded end. On a steep kicker much of the upward
        // velocity is already coming from the face under the bindings.
        const spring=2.03+snap+.30*(this.flex||0)+(this.press>0?.12:.26)*(this.butter||0)+pace*(.49+.64*lip);
        const rise=this.lipLoad*this.speed;
        const impulse=(.98+.23*pace+spring*this.charge)/Math.hypot(1,.18*rise);
        this.launch(impulse,0,lipGrade);
      }else this.launch(this.free?4.1+this.charge*2.6:4.5+this.charge*3.1,0,grade);
    }
    this.previousJump=!!keys.jump;
  }

  takeoff(){
    this.loadAtTakeoff=this.charge;
    this.hop=this.board&&this.natural&&this.charge>0;
    if(this.free&&this.board&&this.charge){
      this.popFoot=this.press>.2?1:-1;
      this.coil=this.wind;
    }
    this.clearPress();
    this.charge=this.airTime=0;
    this.pop=1;
  }

  launch(v,height,grade=0){
    this.flightSpeed=this.speed/Math.hypot(1,grade);
    this.vy=v-grade*this.flightSpeed;
    this.air=height+.01;
    this.natural=false;
    this.takeoff();
    this.signal('jump');
  }

  inAir(dt,keys,steer,groundChange=0,toRail=false){
    const board=this.free&&this.board;
    // Let a rider finish extending just as the tail leaves a roller.
    if(this.hop&&this.airTime<.09&&!keys.jump){
      this.vy+=this.loadAtTakeoff*1.65;
      this.natural=false;
      this.signal('jump');
    }
    this.airTime+=dt;
    const gravity=this.free?9.81:12;
    this.air+=this.vy*dt-gravity*.5*dt*dt-groundChange;
    this.vy-=gravity*dt;
    // Predict the time to the local landing plane, not a fixed animation
    // duration. A steep downslope leaves more time to finish a rotation.
    const relative=this.vy-groundChange/dt;
    const remaining=(relative+Math.sqrt(relative*relative+2*gravity*Math.max(0,this.air)))/gravity;
    // Keep a trick loaded across a small hop on the approach. A roller
    // shouldn't spend the charge or start a spin the rider can't finish.
    if(this.hop&&(!keys.jump||this.air>.32))this.hop=false;
    if(this.hop){
      this.pop=0;
      if(this.air<=0){
        this.charge=this.loadAtTakeoff;
        this.wind=this.coil;
        this.air=this.airTime=this.loadAtTakeoff=this.popFoot=this.lipLoad=0;
        this.natural=this.hop=false;
      }
      return;
    }
    this.pop=1-smooth(clamp(this.airTime/(this.popFoot>0?.15:.18)));
    this.spot=1-smooth(clamp((remaining-.045)/.29));
    if(board){
      if(Math.abs(steer)<.3)this.heldSteer=0;
      this.brace+=((keys.brake?this.spot:0)-this.brace)*(1-Math.exp(-dt*18));
    }
    this.arm(keys);
    if(!this.trickDir&&!this.flip&&!keys.flip&&!keys.grab&&!this.grabDir&&!keys.grind&&Math.abs(steer)>.55&&Math.sign(steer)!==this.heldSteer&&remaining>.38){
      this.trickDir=steer<0?'left':'right';
      this.rotations=.5;
      this.halfTurn=true;
    }
    const dir=this.trickDir;
    if(dir){
      const side=sideOf(dir);
      // The wind-up only helps in its original direction. Opening the arms
      // slows the turn, but keeps the single-rotation tap assist.
      const wound=side?Math.max(0,side*this.coil):.5*this.loadAtTakeoff;
      const open=keys.trickDir===dir?0:smooth(clamp((this.rotationTime-.1)/.32));
      const rate=board?1+.36*wound+.1*this.loadAtTakeoff-.16*open:1;
      const previous=this.rotationTime;
      this.rotationTime+=dt*rate;
      const diagonal=side && dir.includes('-');
      const period=(diagonal?.92:side?.68:.76)-.15;
      let end=.15+this.rotations*period;
      const extra=side&&!dir.startsWith('down')?.5:1;
      if(!this.halfTurn&&keys.trickDir===dir&&this.rotations<3&&
        previous<end-.16&&this.rotationTime>=end-.16&&remaining*rate>extra*period+.19){
        this.rotations+=extra;
        end+=extra*period;
      }
      // On a big kicker the rider can stretch a single rotation out over
      // the flight. Reserve the last quarter second to open and spot.
      // Keep the input clock for holds, corrections and judging short jumps.
      const duration=this.landingTime&&!toRail&&this.air>0?this.landingTime-this.airTime:remaining;
      const room=Math.max(0,duration-.26);
      const step=board&&!this.halfTurn&&keys.trickDir!==dir ?
        Math.max(dt*.31,(end-this.poseTime)*dt/(dt+room)) : dt*rate;
      this.poseTime=Math.min(this.rotationTime,this.poseTime+step);
      if(!room)this.poseTime=this.rotationTime;
      const progress=rotation(this.poseTime,end),turn=progress*this.rotations;
      this.spin=side*turn;
      // Spot the nearest ride-out. Steering into a miss can bring the feet
      // back by up to 23° across the final third of a second.
      if(board&&side&&(this.spot||this.trim)){
        const finish=side*this.rotations*rotation(this.rotationTime+remaining*rate,end);
        const error=Math.round(finish*2)/2-finish;
        const save=steer*error>0&&!keys.grind?steer*Math.min(.064,Math.abs(error)):0;
        this.trim+=(save*this.spot-this.trim)*(1-Math.exp(-dt*18));
        this.spin+=this.trim;
      }
      this.flip=dir==='up'?-turn:dir.startsWith('down')?turn:0;
      this.cork=dir.startsWith('up-')?side*1.24*smooth(clamp(this.poseTime/.41))*smooth(clamp((end-this.poseTime)/.18)):0;
    }else if(keys.flip || this.flip){
      // A direct flip input carries the turn at takeoff into the flip.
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
      // Input and scoring remain immediate. Let a snowboarder finish the
      // pop before pulling the knees up, then unwind over a longer arc
      // unless the other hand needs to catch the board straight away.
      this.grabInput=Math.min(clamp(this.grabInput+dt*(hold?7:-9)),1-this.spot);
      if(board){
        const lift=smooth(clamp((this.airTime-.055)/.225));
        const rate=hold?4.6:changing?-9:-4.3;
        this.grip=Math.min(clamp(this.grip+dt*rate),lift,1-this.spot,changing?this.grabInput:1);
      }else this.grip=this.grabInput;
      if(changing&&!this.grabInput)this.grabDir=keys.grabDir;
      if(hold)this.grab+=dt;
      const tweak=keys.tweak||(keys.flip?0:steer);
      this.tweak+=(tweak*this.grabInput-this.tweak)*(1-Math.exp(-dt*13));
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
    const offset=this.spin-quarters/4, yawError=Math.abs(offset),tilt=Math.abs(this.flip-flips);
    // Bracing softens the impact but won't save an inverted board.
    const impact=velocity*(1-(toRail?0:.18*this.brace));
    if(yawError>.105||tilt>.073||Math.abs(this.cork)>.32||impact>19)return this.fall();
    this.catchTurn=offset;
    if(quarters%2){this.slide=quarters%2;this.grind=1;}
    if(half%2)this.switchStance=!this.switchStance;
    this.spin=quarters/4;this.flip=flips;
    if(this.trickDir)this.rotations=Math.max(Math.abs(this.spin),Math.abs(this.flip));
    if(!this.spin&&!this.flip)this.trickDir='';
    if(this.grab<.12){this.grab=0;this.grabDir='';}
    const shaky=yawError>.045||tilt>.034||Math.abs(this.slip||0)>.46;
    const saved=!toRail&&Math.abs(this.trim)>.035&&Math.abs(offset-this.trim)>.045;
    const heavy=impact>10.5;
    this.landingGrade=saved?'Saved':shaky?'Skidded':heavy?'Heavy landing':
      velocity>=7&&this.brace>.55&&!toRail?'Absorbed':impact<4?'Soft landing':'Stomped';
    this.impact=clamp(impact/10+(shaky?.3:0))*(toRail?.5:1);
    this.touchdown=this.time;
    this.speed*=saved?.88:shaky?.77:heavy?.89:1;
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
      points=Math.round(points*(saved?.78:shaky?.6:heavy?.85:1));
      this.score+=points;
      this.signal('trick',name+'  +'+points);
      this.chain=null;
    }else if(!this.natural||this.airTime>.3)this.signal('land');
    this.natural=false;
    this.clearAir();
    this.spot=1;
  }
}
