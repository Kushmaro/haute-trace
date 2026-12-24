import { clamp } from './course.js';
import { Quaternion, Vector3 } from './vendor/three.module.js';

// Keep the eye on the rider's side of the slope normal. Never rotate it
// with the skis through a flip or a switch landing. The gaze stays on the exit.
export function helmetEye(run,y,yaw,grade,rise,reduced,lookPitch=0,deckPitch=grade,arc=run.edge??run.turn){
  const {speed,time,air,board}=run;
  const {sin,cos,min,abs,atan2}=Math;
  const moving=min(1,speed/8),edge=(run.edge??run.turn)*moving;
  const stride=run.stride||0,step=sin(run.cadence||0)*stride;
  const onSnow=1-min(1,air*2),load=run.chargePose??run.charge;
  const rough=.005+.024*(run.snow?.rough||0);
  const vibration=reduced?0:moving*onSnow*rough*(.54*sin(time*37)+.26*sin(time*63));
  const compression=reduced?0:.22*run.landing-.043*run.rebound+.035*abs(step);
  const height=rise-.16*load-.125*run.tuck-.06*abs(edge)-compression+vibration;
  const lateral=reduced?0:edge*.21-.065*step+.10*run.balance;
  // Lean over the bindings when glancing down at the tips.
  // Keep the eye ahead of the waist as the deck tips over a lip.
  // The horizon follows the longer slope to soften each bump.
  const overEdge=board&&!reduced?.11*edge*edge:0;
  const back=(board?.20:.13)-overEdge+.34*min(0,lookPitch)-clamp(grade-deckPitch,0,.30)*onSnow;
  const pitch=clamp(grade,-.85,.56)*(.36+.64*onSnow);
  const rear=back*cos(pitch)+height*sin(pitch);
  const x=run.x+cos(yaw)*lateral-sin(yaw)*rear;
  const z=(run.free?run.z:-run.s)+sin(yaw)*lateral+cos(yaw)*rear;
  const eyeY=y+air+height*cos(pitch)-back*sin(pitch);
  // Look farther down the fall line as speed picks up. Keep the horizon
  // above the landing in view even on a steep black run.
  const landing=atan2(air,Math.max(9,speed*.62));
  // Spot the landing as the board drops, keeping a clear view of the
  // approach while rising. Never pitch the head with the board's spin.
  const drop=reduced?.42:.33+.26*clamp(-run.vy/10,0,1);
  let aim=clamp(grade*.82-.325+.05*moving-drop*landing,-.69,.13);
  const spot=run.start?.view;
  if(spot&&speed<2&&Math.hypot(run.x-spot.x,run.z-spot.z)<4){
    const [a,b]=run.start.points[0];
    const angle=atan2((spot.target??y+2)-eyeY,Math.hypot(a-x,b-z));
    aim+=(clamp(angle,-.3,.29)-aim)*(1-speed/2)*Math.max(0,cos(yaw-spot.yaw));
  }
  const lead=reduced?0:.062*edge+.092*arc*moving+.055*run.balance-.06*run.wind;
  // Glance down at a sustained hold and lift the gaze as the legs open
  // to spot the landing. Leave the eye level through flips and off-axis tricks.
  const hold=board&&!reduced&&!run.flip&&!run.cork?
    min(run.grip||0,(run.grab??.32)/.32,air/.95,1-(run.spot||0)):0;
  const glance=min(.115,.75+aim)*hold*hold*(3-2*hold);
  return {x,y:eyeY,z,yaw:yaw+lead,pitch:aim,glance};
}

export function setEye(camera,eye,look,lean){
  camera.position.set(eye.x,eye.y,eye.z);
  const yaw=look?.yaw||0,pitch=look?.pitch||0;
  const glance=(eye.glance||0)*clamp(1-Math.hypot(yaw,pitch)/.105,0,1);
  camera.rotation.set(clamp(eye.pitch+pitch-glance,-1.42,1.3),-eye.yaw-yaw,-lean*Math.cos(yaw),'YXZ');
}

const hand=new Vector3(),elbow=new Vector3(),normal=new Vector3(),bend=new Quaternion();

// The hands balance against the loaded edge. A glance turns only the head,
// leaving the gloves, pole grips and deck in the direction of travel.
export function poseArms(group,run,eye,lean,aspect,reduced,rig){
  const {board,air,speed,tuck}=run;
  const {min,sin}=Math;
  const turn=(run.edge??run.turn)*min(1,speed/7);
  const jump=min(1,air*2),stride=(run.stride||0)*sin(run.cadence||0);
  const load=run.chargePose+run.landing;
  const narrow=clamp((1.1-aspect)/.65,0,1);
  group.position.set(eye.x,eye.y,eye.z);
  group.rotation.set(eye.seated?0:eye.pitch,-eye.yaw,-lean,'YXZ');
  const offset=eye.seated?.212:(board?.281:.265)+.035*tuck;
  group.chest.rotation.x=-eye.pitch;
  group.chest.position.set(0,offset*sin(eye.pitch),offset*Math.cos(eye.pitch));
  group.chest.updateMatrix();
  for(let i=0;i<2;i++){
    const arm=group.children[i],s=i?1:-1;
    if(eye.seated){
      arm.position.set(s*.192,-.414,-.374);
      arm.rotation.set(.76,s*.27,s*.13,'YXZ');
      arm.curl?.(0,run);
      arm.fit();
      continue;
    }
    const trailing=board?(!!i!==!!run.goofy?1-run.stance:run.stance):0;
    const plant=board?0:s*stride;
    const limb=board&&rig&&!run.flip&&!run.cork&&rig.limbs[run.goofy?1-i:i];
    const grip=limb?limb.glove.grip:0;
    const counter=limb?(run.grip||0)-grip:0;
    // Keep the grips in the narrower field of a portrait phone.
    const spread=(board?.56:.53)*(1-.55*narrow)+.04*trailing-(.26-.16*narrow)*tuck
      +(board?.035:.22)*jump+.1*run.grind+.06*(run.brakeAmount??+run.brake);
    const swing=reduced?0:.012*sin(3*run.time+s)+.022*min(1,speed/9)*sin(5*run.time+s);
    const depth=(board?.59+.045*jump-.055*trailing-.03*s*turn:.55-.061*s*turn+.08*plant)+.065*narrow+.038*tuck;
    const width=.83*aspect*depth;
    const lift=board?-.395-.05*s*turn-.052*load-.09*trailing+.035*jump+.055*counter:-.36-.064*s*turn-.067*load+.056*plant;
    // Leave room for the speed readout and touch controls in portrait.
    const clearance=(board?.158:i?.136:.197)*narrow;
    arm.position.set(clamp(s*spread-.085*turn,-width,width),Math.max(-.82*depth,lift+clearance+.052*tuck+swing),-depth);
    arm.rotation.set(1+.12*s*turn-.1*plant-.19*tuck,s*(.63+.42*tuck),s*(.24+.17*jump),'YXZ');
    // The board and its grip rotate under the fixed gaze. Follow the posed
    // joints in world space, including switch, spin, the goofy mirror and flex.
    if(grip){
      const {glove,sleeve}=limb;
      group.worldToLocal(glove.getWorldPosition(hand));
      group.worldToLocal(sleeve.getWorldPosition(elbow));
      // The stabilized eye stays higher than the crouched rig. Bring the
      // elbow out to the side and back toward the helmet-view shoulder.
      elbow.lerp(arm.position,.64);
      elbow.y-=.23;
      elbow.z+=.24;
      // A low elbow can otherwise cut through the deck as a held edge
      // rolls. Lift the forearm clear of the active topsheet.
      limb.gear.updateWorldMatrix(true,false);
      normal.set(0,1,0).transformDirection(limb.gear.matrixWorld).applyQuaternion(bend.copy(group.quaternion).invert());
      elbow.sub(hand);
      elbow.addScaledVector(normal,Math.max(0,.42*elbow.length()-elbow.dot(normal)));
      arm.position.lerp(hand,grip);
      arm.quaternion.slerp(bend.setFromUnitVectors(arm.wrist,elbow.normalize()),grip);
    }
    if(board){
      // Roll about the sewn cuff before hooking the fingers over the edge.
      const roll=1.1+.11*s*turn-.15*trailing+.12*jump+.15*tuck;
      arm.rotateOnAxis(arm.wrist,s*(roll+(1.8-roll)*grip));
      arm.curl(grip,run,limb?.gear);
    }
    arm.fit(grip);
  }
}
