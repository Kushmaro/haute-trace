import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../dist/vendor/three.module.js';
import { RiderMotion, moves } from '../dist/freestyle.js';
import { createRider } from '../dist/rider.js';
import { deckPoint } from '../dist/body.js';
import { FreeRide } from '../dist/resort.js';
import { orientRider } from '../dist/view.js';

const forward=o=>new Vector3(0,0,-1).transformDirection(o.matrixWorld);

test('all eight grips approach from above the deck, including switch and full tweaks',()=>{
  const {rig,pose,equipment:[deck]}=createRider(true);
  for(const grabDir of Object.keys(moves))for(const tweak of [-1,0,1])
    for(const boardType of ['all-mountain','freestyle','powder'])for(const switchStance of [0,1]){
      for(let i=1;i<=16;i++){
        pose({speed:18,air:3,airTime:.6,grabDir,tweak,boardType,switchStance,grab:i/16});
        const {sleeve,glove}=rig.limbs.find(l=>l.glove.grip);
        const toDeck=p=>p.clone().sub(deck.position).applyQuaternion(deck.quaternion.clone().invert());
        const elbow=toDeck(sleeve.position),hand=toDeck(glove.position);
        assert.ok(elbow.y>.025&&hand.y>.025,grabDir);
        if(i===16){
          assert.ok(elbow.y>hand.y+.10,grabDir);
          if(grabDir==='up'||grabDir==='down'){
            const tip=grabDir==='up'?new Vector3(0,.13,-.86):new Vector3(0,.11,.77);
            deckPoint(deck,tip);
            assert.ok(hand.distanceTo(tip)<.003,grabDir);
          }else assert.ok(hand.y<.07&&Math.abs(hand.x)>.13,grabDir);
          assert.ok(glove.position.distanceTo(sleeve.position)<.36,grabDir);
        }
      }
    }
});

test('the eyes lead the edge and stay on the exit as a carve releases',()=>{
  const {group,pose,rig,equipment:[deck]}=createRider(true);
  for(const goofy of [false,true])for(const switchStance of [0,1])for(const side of [-1,1]){
    group.rotation.y=Math.PI*switchStance;
    const gaze=(turn,steer)=>{
      pose({goofy,switchStance,turn,steer,flex:Math.abs(turn),speed:18});
      group.updateMatrixWorld(true);
      return forward(rig.head).x*side;
    };
    assert.ok(gaze(0,side)>.12);
    assert.equal(Math.abs(deck.rotation.z),0);
    assert.ok(gaze(side*.95,side)>.15);
    assert.ok(rig.torso.quaternion.angleTo(rig.pelvis)>.1);
    assert.ok(gaze(side*.85,0)>.09);
  }
});

test('preloading a spin keeps both gloves clear of the bent knees',()=>{
  const {rig,pose}=createRider(true);
  for(const switchStance of [0,1])for(const charge of [.5,.75,1])for(const wind of [-1,-.5,0,.5,1]){
    pose({speed:14,switchStance,wind:wind*charge,charge,flex:.55*charge});
    for(const {glove,thigh} of rig.limbs)assert.ok(glove.position.distanceTo(thigh.position)>.18);
  }
});

test('ollies extend before retraction, with the wrists following through after the legs',()=>{
  const {rig,pose,equipment:[deck]}=createRider(true);
  for(const switchStance of [false,true]){
    const run=Object.assign(new RiderMotion(),{board:true,free:true,speed:18,charge:1,time:0,signal(){}});
    run.clearMoves();
    run.switchStance=switchStance;
    run.stance=+switchStance;
    run.launch(5,0);
    let extension=0,extensionAt,reach=0,reachAt,previous;
    for(let i=0;i<24;i++){
      pose({...run,switchStance:run.stance,charge:run.chargePose});
      const height=rig.torso.position.y-deck.position.y;
      if(height>extension){extension=height;extensionAt=run.time;}
      const wrists=rig.limbs.map(({glove})=>glove.position.clone().sub(rig.torso.position));
      for(const [j,w] of wrists.entries()){
        if(w.y>reach){reach=w.y;reachAt=run.time;}
        if(previous)assert.ok(w.distanceTo(previous[j])<.21);
      }
      previous=wrists;
      for(let j=0;j<3;j++){
        run.time+=1/180;
        run.settle(1/180);
        run.inAir(1/180,{},0);
      }
    }
    assert.ok(extension>.9&&extensionAt>.08&&extensionAt<.2);
    assert.ok(reachAt>extensionAt+.02);
    assert.ok(extension-(rig.torso.position.y-deck.position.y)>.25);
  }
});

test('a straight air keeps moving at its apex and rewinds without pose history',()=>{
  const {rig,pose}=createRider(true);
  const wrist=(airTime,reduced=false,grab=0)=>{
    pose({speed:18,air:3,airTime,reduced,grab,grabDir:'left'});
    return rig.limbs[0].glove.position.clone();
  };
  const peak=wrist(.52);
  assert.ok(peak.distanceTo(wrist(.92))>.06);
  assert.ok(peak.distanceTo(wrist(.52))<1e-8);
  assert.ok(wrist(.52,true).distanceTo(wrist(.92,true))<1e-8);
  assert.ok(wrist(.52,false,1).distanceTo(wrist(.92,false,1))<1e-8);
});

test('a held edge stays locked while the free arm sweeps past the apex',()=>{
  const {rig,pose}=createRider(true);
  for(const grabDir of Object.keys(moves)){
    const hands=(airTime,reduced=false)=>{
      pose({speed:19,air:3,grab:1,airTime,grabDir,reduced});
      const sorted=rig.limbs.slice().sort((a,b)=>b.glove.grip-a.glove.grip);
      return sorted.map(l=>l.glove.position.clone());
    };
    const [held,free]=hands(.52),[caught,back]=hands(1.25);
    assert.ok(held.distanceTo(caught)<1e-7,grabDir);
    assert.ok(free.distanceTo(back)>.10,grabDir);
    assert.ok(free.distanceTo(hands(.52)[1])<1e-7);
    assert.ok(hands(.52,true)[1].distanceTo(hands(1.25,true)[1])<1e-7);
  }
});

test('heavy impacts travel from the bindings to the knees before the torso rises',()=>{
  const {rig,pose}=createRider(true);
  const run=Object.assign(new RiderMotion(),{board:true,time:0,speed:14,signal(){}});
  run.clearMoves();
  run.land(12,false);
  let low=Infinity,bottom,prev,peak=0,pressure=0;
  for(let i=0;i<42;i++){
    run.time=i/60;
    run.settle(1/60);
    pose({...run,touchdownAge:run.time});
    const y=rig.torso.position.y;
    if(prev)assert.ok(Math.abs(y-prev)<.067);
    if(run.landing>peak){peak=run.landing;pressure=i;}
    if(y<low){low=y;bottom=i;}
    if(i===9)assert.ok(rig.limbs[1].glove.position.y>rig.limbs[0].glove.position.y+.22);
    prev=y;
  }
  assert.ok(bottom>pressure+2&&bottom<15);
  assert.ok(prev-low>.34);
});

test('the shoulders follow a fast edge change without snapping with the deck',()=>{
  const slope={start:{points:[[0,0],[0,-500]]},lifts:[],ground:()=>2100,nearest:()=>null,area:()=>null};
  const {rig,pose}=createRider(true);
  for(const goofy of [false,true]){
    const run=new FreeRide(slope,true);
    run.goofy=goofy;run.speed=21;
    let prev,edge,body;
    for(let i=0;i<180;i++){
      for(let j=0;j<3;j++)run.step(1/180,{steer:i<90?-1:1,carve:true});
      pose({...run,turn:run.edge,steer:run.turn});
      if(run.edge>0)edge??=i;
      if(run.inclination>0)body??=i;
      const hands=rig.limbs.map(l=>l.glove.position.clone());
      if(prev)hands.forEach((v,k)=>assert.ok(v.distanceTo(prev[k])<.17));
      prev=hands;
    }
    assert.ok(Math.abs(edge-body)<=3);
    assert.ok(run.inclination>1);
  }
});

test('frontflips lead with the shovel, then the rider sees the landing before the board levels',()=>{
  const {group,rig,pose,equipment:[deck]}=createRider(true);
  for(const switchStance of [0,1])for(const goofy of [false,true]){
    const state={speed:16,air:3,trickDir:'up',rotations:1,goofy,switchStance};
    pose({...state,airTime:.45,flip:-.23});
    group.rotation.set(0,Math.PI*switchStance,0);
    group.updateMatrixWorld(true);
    const nose=new Vector3(0,0,switchStance?1:-1).transformDirection(deck.matrixWorld);
    assert.ok(nose.y<-.12);
    pose({...state,airTime:1.28,flip:-.91});
    orientRider(group,{...state,yaw:0,spin:0,flip:-.91},0,0);
    group.updateMatrixWorld(true);
    const gaze=forward(rig.head);
    assert.ok(gaze.y<-.05&&gaze.z<-.83);
  }
});

test('spotting a jump carries the head over the leading foot even in switch',()=>{
  const {group,rig,pose}=createRider(true);
  for(const switchStance of [0,1])for(const goofy of [false,true]){
    group.rotation.y=Math.PI*switchStance;
    for(const [air,airTime,spot] of [[2,.5,0],[1,.9,.5],[.02,1.2,1],[0,1.23,1]]){
      pose({speed:14,switchStance,goofy,air,airTime,spot});
      group.updateMatrixWorld(true);
      const gaze=forward(rig.head);
      const head=rig.head.getWorldPosition(new Vector3()),hips=rig.torso.getWorldPosition(new Vector3());
      assert.ok(head.z<hips.z-.12);
      assert.ok(gaze.z<-.94&&gaze.y<-.18*spot);
    }
  }
});
