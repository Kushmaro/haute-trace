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
  const trick=keys.has('Trick'),grab=keys.has('Grab');
  const usingArrows=trick||grab;
  const dir=direction(x,y);
  return {
    steer:down('D')-down('A') || (usingArrows?0:x),
    tuck:!!(down('W')||!usingArrows&&y<0),
    brake:!!(down('S')||!usingArrows&&y>0),
    jump:keys.has('Space'),flip:down('Back')-down('Front'),
    boost:keys.has('Boost'),carve:keys.has('Carve'),
    trickDir:pads.Trick || (trick?dir:''),
    grabDir:pads.Grab || (grab?dir:''),
    grab
  };
}

export class RiderMotion {
  clearMoves(){
    this.trickDir=this.grabDir='';
    this.grab=this.spin=this.flip=this.rotationTime=this.grip=0;
    this.cork=0;
  }

  get moveName(){
    const names=[];
    if(this.trickDir)names.push(moves[this.trickDir][1]);
    else{
      if(this.spin)names.push('360');
      if(this.flip)names.push(this.flip>0?'Backflip':'Frontflip');
    }
    if(this.grabDir)names.push(moves[this.grabDir][this.board?2:3]);
    else if(this.grab)names.push(this.board?'Indy':'Safety');
    return names.join(' + ');
  }

  arm(keys){
    if(!this.air && !this.charge)return;
    // A small grace period lets two sequential arrow presses make a diagonal.
    if(keys.trickDir && (!this.air || this.rotationTime<.12)){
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
    if(!keys.jump && this.previousJump && this.charge){
      this.launch(this.free?4.1+this.charge*2.6:4.5+this.charge*3.1,0,grade);
    }
    this.previousJump=!!keys.jump;
  }

  launch(v,height,grade=0){
    this.flightSpeed=this.speed/Math.hypot(1,grade);
    this.vy=v-grade*this.flightSpeed;
    this.air=height+.01;
    this.charge=this.airTime=this.grab=this.spin=this.flip=this.rotationTime=this.grip=this.cork=0;
    this.natural=false;
    this.signal('jump');
  }

  inAir(dt,keys,steer,groundChange=0){
    this.airTime+=dt;
    const gravity=this.free?9.81:12;
    this.air+=this.vy*dt-gravity*.5*dt*dt-groundChange;
    this.vy-=gravity*dt;
    this.arm(keys);
    const dir=this.trickDir;
    if(dir){
      this.rotationTime+=dt;
      const side=dir.endsWith('left')?-1:dir.endsWith('right')?1:0;
      const diagonal=side && dir.includes('-');
      const duration=diagonal?.92:side?.68:.76;
      const f=Math.min(1,this.rotationTime/duration);
      // Open the body for takeoff and landing, rotate fastest while tucked.
      const turn=f*f*(3-2*f);
      this.spin=side*turn;
      this.flip=dir==='up'?-turn:dir.startsWith('down')?turn:0;
      this.cork=dir.startsWith('up-')?side*Math.sin(turn*Math.PI)*1.24:0;
    }else if(keys.flip || this.flip){
      // Q/E remain quick flip shortcuts, with a spin if carving into the flip.
      if(!this.flip){
        this.flip=keys.flip*.001;
        if(steer)this.spin=steer*.001;
      }
      const advance=(x,rate)=>Math.sign(x)*Math.min(1,Math.abs(x)+rate*dt);
      this.spin=advance(this.spin,1.52);
      this.flip=advance(this.flip,1.26);
    }
    if(this.grabDir || keys.grab)this.grab+=dt;
    this.grip=Math.min(1,this.grab*6,this.air*1.9);
    if(this.air>0)return;
    this.air=this.grip=0;
    const unfinished=n=>Math.abs(n)>.015 && Math.abs(n)<.94;
    if(unfinished(this.spin)||unfinished(this.flip)||Math.abs(this.cork)>.2)return this.fall();
    if(Math.abs(this.spin)<.94)this.spin=0;
    if(Math.abs(this.flip)<.94)this.flip=0;
    if(!this.spin&&!this.flip)this.trickDir='';
    if(this.grab<.12){this.grab=0;this.grabDir='';}
    const count=Number(!!this.spin)+Number(!!this.flip)+Number(!!this.grab);
    if(count){
      const points=150*count*count+(this.trickDir.startsWith('up-')?150:0);
      this.score+=points;
      this.signal('trick',this.moveName+'  +'+points);
    }else if(!this.natural||this.airTime>.3)this.signal('land');
    this.natural=false;
    this.clearMoves();
  }
}
