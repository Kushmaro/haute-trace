// Save the local rider, never the resort, other players or live settings.
// The rail cursor moves each step; its line and feature are immutable.
function capture(run){
  const {course,start,signal,traffic,riders,riderCount,look,board,goofy,boardType,snowSession,
    piste,snow,rail,rewinding,...pose}=run;
  pose.rail=rail?{...rail}:null;
  return pose;
}

function restore(run,pose){
  Object.assign(run,pose);
  if(pose.rail)run.rail={...pose.rail};
  run.locate();
}

export class Practice {
  frames=[];
  marker=null;
  active=false;
  elapsed=0;

  record(run){
    const {frames}=this;
    if(run.ride){frames.length=0;return;}
    if(frames.length&&run.time-frames.at(-1).time<1/60-.0001)return;
    frames.push(capture(run));
    while(frames[0].time<run.time-15)frames.shift();
  }

  rewind(run,dt){
    const {frames}=this;
    if(run.ride||!frames.length)return false;
    if(!this.active){
      this.active=true;
      this.origin=this.cursor=run.time;
    }
    this.cursor=Math.max(frames[0].time,this.cursor-dt*2);
    while(frames.length>1&&frames.at(-1).time>this.cursor)frames.pop();
    restore(run,frames.at(-1));
    run.rewinding=true;
    this.elapsed=this.origin-run.time;
    return true;
  }

  mark(run){
    if(this.active||run.ride||run.crash||run.air||run.rail)return false;
    this.marker=capture(run);
    return true;
  }

  retry(run){
    if(!this.marker||run.ride||this.active)return false;
    restore(run,this.marker);
    this.frames.length=0;
    return true;
  }

  resume(run,jump){
    this.active=false;
    run.rewinding=false;
    // Releasing rewind midway through the wind-up mustn't trigger a jump.
    if(!jump&&(run.charge||run.hop)){
      if(run.hop){run.hop=false;run.loadAtTakeoff=0;}
      run.lipLoad=0;
      run.charge=0;
      run.previousJump=false;
      run.trickDir=run.grabDir='';
    }
  }
}
