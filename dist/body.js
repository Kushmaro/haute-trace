// Retarget the blended action and contact pose onto Blender's skinned riders.
import * as T from './vendor/three.module.js';
import { kit } from './kit.js';
import { coatedMaterial } from './snow-coat.js';
import { airflow, billow, clothShadow, hangScarf, nodPom, wearMaterial, windPace, windy } from './clothes.js';

const V=()=>new T.Vector3(), Q=()=>new T.Quaternion();
const sides=['L','R'];

// Joint positions in the rider's own frame, read from the rig after pose().
function frame(rig,out){
  const {torso,head,limbs}=rig, qt=torso.quaternion;
  out.torso.compose(torso.position,qt,torso.scale);
  out.turn.copy(qt);
  head.updateMatrix();
  out.head.multiplyMatrices(out.torso,head.matrix);
  limbs.forEach(({gear,boot,thigh,shin,sleeve,glove,pole},i)=>{
    const g=i?1:-1, o=out[sides[i]];
    o.hip.set(.109*g,0,0).applyQuaternion(rig.pelvis).add(torso.position);
    o.shoulder.set(.218*g,.437,0).applyQuaternion(qt).add(torso.position);
    o.knee.copy(thigh.position);o.ankle.copy(shin.position);
    o.elbow.copy(sleeve.position);o.hand.copy(glove.position);o.grip=glove.grip;
    o.gear.compose(gear.position,gear.quaternion,gear.scale);
    if(boot){boot.updateMatrix();o.boot.copy(boot.matrix);}
    if(pole)o.pole.set(0,1,0).applyQuaternion(pole.quaternion);
  });
  return out;
}
const limb=()=>({hip:V(),shoulder:V(),knee:V(),ankle:V(),elbow:V(),hand:V(),pole:V(),gear:new T.Matrix4(),boot:new T.Matrix4()});
const blank=()=>({torso:new T.Matrix4(),head:new T.Matrix4(),turn:Q(),L:limb(),R:limb()});

const a=V(),b=V(),c=V(),d=V(),e=V(),one=new T.Vector3(1,1,1),swing=Q(),rot=Q(),q=Q(),q2=Q(),m=new T.Matrix4();
// The smallest extra turn that points an already turned limb along its new direction.
function aim(out,before,from0,to0,from1,to1){
  a.subVectors(to0,from0).applyQuaternion(before).normalize();
  b.subVectors(to1,from1).normalize();
  return out.multiplyQuaternions(swing.setFromUnitVectors(a,b),before);
}
function about(bone,turn,p0,p1){
  bone.compose(c.copy(p0).applyQuaternion(turn).negate().add(p1),turn,one);
}
// The rig's limbs lengthen for a far reach, so stretch the bone along its own
// axis until it meets the next joint.
const stretch=new T.Matrix4();
function span(bone,turn,p0,p1,end0,end1){
  a.subVectors(end0,p0);
  const length=a.length(), k=end1.distanceTo(p1)/length-1;
  const {x,y,z}=a.divideScalar(length);
  stretch.set(1+k*x*x,k*x*y,k*x*z,0, k*x*y,1+k*y*y,k*y*z,0, k*x*z,k*y*z,1+k*z*z,0, 0,0,0,1);
  bone.compose(p1,turn,one).multiply(stretch).multiply(m.makeTranslation(-p0.x,-p0.y,-p0.z));
}
// Which way a knee points, square to the line from hip to ankle.
function kneeBend(out,o){
  d.subVectors(o.hip,o.ankle).normalize();
  out.copy(o.knee).addScaledVector(o.hip,-.5).addScaledVector(o.ankle,-.5);
  return out.addScaledVector(d,-out.dot(d)).normalize();
}

let rest;
export function setRest(rig){
  rest=frame(rig,blank());
  rest.torsoInverse=rest.torso.clone().invert();
  rest.headInverse=rest.head.clone().invert();
  rest.turnInverse=rest.turn.clone().invert();
  for(const s of sides){
    const o=rest[s];
    o.gearInverse=o.gear.clone().invert();
    // The mitten axes match handframe() in the Blender generator. The
    // skier's pole runs along the row of knuckles in the shared rest pose.
    o.side=s==='L'?-1:1;
    o.fore=V().subVectors(o.hand,o.elbow).normalize();
    o.fingers=o.fore.clone().projectOnPlane(o.pole).normalize();
    o.normal=V().crossVectors(o.pole,o.fingers);
    o.bind=Q().setFromRotationMatrix(m.makeBasis(o.normal,o.pole,o.fingers)).invert();
    o.normal.multiplyScalar(-o.side);
    o.knuckle=o.hand.clone().addScaledVector(o.normal,.016).addScaledVector(o.fingers,.026);
    o.thumb=o.hand.clone().addScaledVector(o.pole,.042).addScaledVector(o.normal,-.014).addScaledVector(o.fingers,-.008);
  }
}
export const hasRest=()=>!!rest;

// The back boot in its binding, as rider.js mounts it.
const strapped=new T.Matrix4().makeRotationY(-Math.PI/2-.24).setPosition(0,0,.29);
const now=blank(), k0=V(), k1=V(), axis=V();

// Reuse the boarder's spare pole bones for the deck tips. Its mittens
// bend independently of the sewn cuffs. Ski gloves stay on the poles.
const mount=.40, tipWeight=z=>Math.min(1,(Math.abs(z)-mount)/.42);
const beltLine=.035;
// The exported vertex colours say how the wind moves each point. Add the part
// and the joint that carries the wind, and keep three.js from tinting with them.
function setDrape(geometry,joints,parts){
  const {color,position}=geometry.attributes, drape=new T.BufferAttribute(new Float32Array(position.count*4),4);
  for(let i=0;i<position.count;i++)drape.setXYZW(i,color.getX(i),color.getY(i),color.getZ(i),joints.indexOf('wind'));
  geometry.groups.forEach(({start,count},g)=>{
    if(parts?.[g])for(let i=start;i<start+count;i++)drape.setZ(geometry.index.getX(i),parts[g]);
  });
  geometry.setAttribute('drape',drape);
  geometry.deleteAttribute('color');
  billow(geometry);
}
// Helmet first, then the jacket and the rest, then the pack and buff that a
// scarf replaces. Any outfit is then one run of the index.
function sortParts(geometry){
  const {index,groups}=geometry, [jacket,rider,helmet,buff,pack]=groups, from=index.array.slice();
  let at=0;
  for(const g of [helmet,jacket,rider,pack,buff]){
    index.array.set(from.subarray(g.start,g.start+g.count),at);
    g.start=at;at+=g.count;
  }
  geometry.groups=[jacket,{start:rider.start,count:rider.count+pack.count+buff.count,materialIndex:1},{...helmet,materialIndex:1}];
  geometry.userData.bare=rider.count;
}
function wearing(geometry,hat,scarf){
  if(!hat&&!scarf)return geometry;
  const {variants={}}=geometry.userData, key=+!!hat+2*!!scarf;
  geometry.userData.variants=variants;
  if(!variants[key]){
    const [jacket,rest,helmet]=geometry.groups, g=variants[key]=new T.BufferGeometry();
    Object.assign(g.attributes,geometry.attributes);
    g.index=geometry.index;
    g.groups=[jacket,{...rest,count:scarf?geometry.userData.bare:rest.count},...(hat?[]:[helmet])];
    const start=hat?jacket.start:0;
    g.setDrawRange(start,g.groups[1].start+g.groups[1].count-start);
    g.userData.kit=true;
  }
  return variants[key];
}
function weightRider(geometry,joints,board){
  if(geometry.userData.flex)return;
  setDrape(geometry,joints);
  sortParts(geometry);
  const {position,skinIndex,skinWeight}=geometry.attributes;
  const deck=joints.indexOf('gearL'), nose=joints.indexOf('poleL'), tail=joints.indexOf('poleR');
  const torso=joints.indexOf('torso'), pelvis=joints.indexOf('pelvis');
  const pack=joints.indexOf('pack'), hood=joints.indexOf('hood');
  const left=joints.indexOf('handL'), right=joints.indexOf('handR');
  const mitt=s=>[joints.indexOf('palm'+s),joints.indexOf('digits'+s),joints.indexOf('thumb'+s)];
  const mittL=mitt('L'),mittR=mitt('R');
  const hem=joints.indexOf('hem'), folds=[];
  function gather(name,from,to,sleeve){
    const axis=V().subVectors(to,from);
    axis.divideScalar(axis.lengthSq());
    folds[joints.indexOf(name)]={from,axis,sleeve,joint:joints.indexOf(name+'Fold')};
  }
  for(const s of sides){
    const o=rest[s];
    gather('fore'+s,o.elbow,o.hand,true);
    gather('shin'+s,o.knee,o.ankle,false);
  }
  const jacket=new Uint8Array(position.count),fabric=geometry.groups[0];
  for(let i=fabric.start;i<fabric.start+fabric.count;i++)jacket[geometry.index.getX(i)]=1;
  for(let i=0;i<position.count;i++){
    // Work in the Blender chest frame. Pin the straps against the jacket
    // and the front of the hood at the neck. Leave the sleeves to arm IK.
    if(skinIndex.getX(i)===torso&&skinWeight.getX(i)===1){
      const {y,z}=a.fromBufferAttribute(position,i).applyMatrix4(rest.torsoInverse);
      const w=jacket[i]?T.MathUtils.smoothstep(y,.31,.456)*T.MathUtils.smoothstep(z,.04,.16):
        T.MathUtils.smoothstep(z,.108,.19);
      if(w){
        skinIndex.setY(i,jacket[i]?hood:pack);
        skinWeight.setXY(i,1-w,w);
      }
    }
    const index=skinIndex.getX(i);
    // Gather the fabric above the boots and between elbow and glove. Use
    // the free weight slot, leaving both the wrist seal and the boot fixed.
    const slot=folds[index]?0:1, fold=folds[skinIndex.getComponent(i,slot)];
    if(fold&&skinWeight.getW(i)===0){
      const t=a.fromBufferAttribute(position,i).sub(fold.from).dot(fold.axis);
      const smooth=T.MathUtils.smoothstep;
      const pinch=fold.sleeve?smooth(t,.11,.39)*(1-smooth(t,.46,.68)):smooth(t,.46,.97);
      const w=skinWeight.getComponent(i,slot);
      if(pinch&&w){
        skinIndex.setW(i,fold.joint);
        skinWeight.setW(i,pinch*w).setComponent(i,slot,(1-pinch)*w);
      }
    }
    const skirt=jacket[i]&&a.fromBufferAttribute(position,i).applyMatrix4(rest.torsoInverse).y<beltLine;
    if(!board){
      if(skirt)for(let k=0;k<3;k++)if(skinIndex.getComponent(i,k)===torso)skinIndex.setComponent(i,k,hem);
      continue;
    }
    if(index===left||index===right){
      // Softly blend from the wrist seam through the palm to the thumb
      // web and insulated finger pouch. Share these weights in both views.
      const o=index===left?rest.L:rest.R;
      const [palm,digits,opposed]=index===left?mittL:mittR;
      const p=a.fromBufferAttribute(position,i).sub(o.hand);
      const x=p.dot(o.normal), y=p.dot(o.pole), z=p.dot(o.fingers);
      const smooth=T.MathUtils.smoothstep;
      const flex=smooth(p.dot(o.fore),-.075,-.014);
      // A plane between the two opposed tips keeps the thumb's leather
      // from stretching towards the index as the hand opens.
      const web=.76*(y-.050)-.36*(x+.0395)-.53*(z-.036);
      const thumb=flex*smooth(y,.016,.047)*smooth(-x,.002,.023)*smooth(web,-.003,.003);
      const fingers=(flex-thumb)*smooth(z+.42*Math.max(0,-x),.006,.043);
      skinIndex.setXYZW(i,index,palm,digits,opposed);
      skinWeight.setXYZW(i,1-flex,flex-thumb-fingers,fingers,thumb);
      continue;
    }
    // The exported rig has a single trunk. Split the vest from the hips,
    // feathering through the waist. The packer leaves the fourth slot free.
    const belt=1-T.MathUtils.smoothstep(position.getY(i),.99,1.30);
    if(belt&&skinWeight.getW(i)===0)for(let k=0;k<3;k++){
      if(skinIndex.getComponent(i,k)!==torso)continue;
      const w=skinWeight.getComponent(i,k);
      skinIndex.setW(i,skirt?hem:pelvis);
      skinWeight.setW(i,belt*w).setComponent(i,k,(1-belt)*w);
      break;
    }
    const z=position.getZ(i);
    if(skinIndex.getX(i)!==deck || Math.abs(z)<=mount)continue;
    const w=tipWeight(z);
    skinIndex.setY(i,z<0?nose:tail);
    skinWeight.setXY(i,1-w,w);
  }
  geometry.userData.flex=true;
}

// The original 169 cm all-mountain shape has 9 cm more nose than tail.
// Shorten it to equal ends for the twin, or widen and rock up the powder nose.
const twinNose=new T.Vector3(1,1,.786),twinTail=new T.Vector3(1,1,.96);
const powderNose=new T.Vector3(1.16,1,1.17);
function bendTip(matrix,z,angle,size,twist){
  if(!angle&&!twist&&size===one)return matrix.identity();
  matrix.makeRotationX(angle).scale(size);
  if(twist)matrix.multiply(m.makeRotationZ(twist));
  a.set(0,0,z);
  matrix.setPosition(b.copy(a).sub(c.copy(a).applyMatrix4(matrix)));
}

export function shapeDeck(deck,type,nose,tail,twist=0){
  const twin=type==='freestyle',powder=type==='powder';
  bendTip(deck.nose??=new T.Matrix4(),-mount,nose+(powder?.15:0),twin?twinNose:powder?powderNose:one,twist);
  bendTip(deck.tail??=new T.Matrix4(),mount,-tail,twin?twinTail:one,-twist);
}

// A grabbing hand follows the same weighted vertex as the edge beneath it.
export function deckPoint(deck,point){
  if(Math.abs(point.z)>mount){
    point.lerp(a.copy(point).applyMatrix4(point.z<0?deck.nose:deck.tail),tipWeight(point.z));
  }
}

const palm=Q(), wrist=Q(), toEdge=Q(), radial=V(), across=V(), down=V();
function mitten(bones,s,turn,hand,grip,state,deck,shape){
  const o=rest[s],side=o.side;
  const touch=T.MathUtils.smoothstep(grip,.42,.98);
  palm.copy(turn);
  if(grip>0){
    // Follow the tipped deck. Fingers curl below the metal edge, with the
    // thumb on top. At the ends the wrist rolls over the upturned shovel.
    const dir=state.grabDir||'right';
    if(dir==='up'||dir==='down'){
      radial.set(0,.69,dir==='up'?-1:1).transformDirection(dir==='up'?shape.nose:shape.tail);
    }else radial.set(dir.endsWith('left')?-1:1,.09,0);
    radial.transformDirection(deck).multiplyScalar(-side);
    down.set(0,-1,0).transformDirection(deck).projectOnPlane(radial).normalize();
    across.crossVectors(down,radial);
    toEdge.setFromRotationMatrix(m.makeBasis(radial,across,down)).multiply(o.bind);
    // Pronation rolls the whole cuff. Flexion starts at the heel of the
    // palm, leaving the sleeve axis and the wrist's IK contact unchanged.
    a.copy(o.fore).applyQuaternion(toEdge);
    b.copy(o.fore).applyQuaternion(turn);
    swing.setFromUnitVectors(b,a);
    wrist.copy(swing).invert().multiply(toEdge);
    // If a spin takes the edge directly behind the forearm, relax the
    // wrist instead of snapping between opposite half-turns.
    const roll=T.MathUtils.smoothstep(Math.abs(turn.dot(wrist)),0,.34);
    turn.slerp(wrist,roll*T.MathUtils.smoothstep(grip,.04,.96));
    palm.identity().slerp(swing,touch).multiply(turn);
  }
  about(bones['hand'+s],turn,o.hand,hand);
  const base=bones['palm'+s],digits=bones['digits'+s],thumb=bones['thumb'+s];
  about(base,palm,o.hand,hand);
  // Open on approach, then cup the board on contact. A loaded crouch
  // tightens both hands slightly. Everything is a function of this pose.
  const load=Math.max(state.chargePose??state.charge??0,state.landing||0);
  const curl=(-.64+.28*load-.15*Math.sin(Math.PI*grip))*(1-touch)+.13*touch;
  about(digits,q.setFromAxisAngle(o.pole,side*curl),o.knuckle,o.knuckle);
  digits.premultiply(base);
  q.setFromAxisAngle(o.pole,side*(-.13+.35*touch));
  q.premultiply(swing.setFromAxisAngle(o.normal,side*(.12-.36*touch)));
  about(thumb,q,o.thumb,o.thumb);
  thumb.premultiply(base);
}

function shiftFold(matrix,base,from,to,amount){
  a.subVectors(to,from).setLength(amount);
  matrix.copy(base).setPosition(a.add(b.setFromMatrixPosition(base)));
}

const breeze={flow:V(),down:V()};
function skin(rig,bones,board,state,wear){
  const B=frame(rig,now), A=rest;
  bones.torso.multiplyMatrices(B.torso,A.torsoInverse);
  // On contact the pack carries on down, then recoils against the straps.
  // Evaluate the damped response from simulation time for exact rewind.
  const {touchdownAge:t,impact=0,time=0,speed=0,turn=0,pop=0,wind=0,reduced=false}=state;
  const hit=t>=0&&t<.62?impact*Math.sin(t*29)*Math.exp(-t*7):0;
  const pace=reduced?0:T.MathUtils.smoothstep(speed,3,26);
  const puff=pace*(.011+.005*Math.sin(time*12.3)+.003*Math.sin(time*19.7));
  const sway=(board&&state.goofy?-1:1)*(.012*turn*pace+.017*wind);
  bones.pack.multiplyMatrices(B.torso,m.makeTranslation(sway,-.041*hit-.012*pop,.01*pop)).multiply(A.torsoInverse);
  bones.hood.multiplyMatrices(B.torso,m.makeTranslation(-.45*sway,puff-.035*hit,.54*puff+.012*pop)).multiply(A.torsoInverse);
  bones.head.multiplyMatrices(B.head,A.headInverse);
  rot.multiplyQuaternions(B.turn,A.turnInverse);
  for(const s of sides){
    const o=A[s],n=B[s];
    aim(q,rot,o.shoulder,o.elbow,n.shoulder,n.elbow);
    span(bones['arm'+s],q,o.shoulder,n.shoulder,o.elbow,n.elbow);
    aim(q2,q,o.elbow,o.hand,n.elbow,n.hand);
    span(bones['fore'+s],q2,o.elbow,n.elbow,o.hand,n.hand);
    if(!board){
      a.copy(o.pole).applyQuaternion(q2);
      q2.premultiply(swing.setFromUnitVectors(a,n.pole));
      about(bones['hand'+s],q2,o.hand,n.hand);
    }else mitten(bones,s,q2,n.hand,n.grip,state,n.gear,rig.limbs[0].gear);

    // Turn each thigh about its own length until the knee patch faces forwards.
    aim(q,rot,o.hip,o.knee,n.hip,n.knee);
    axis.subVectors(n.knee,n.hip).normalize();
    kneeBend(k0,o).applyQuaternion(q);
    k0.addScaledVector(axis,-k0.dot(axis)).normalize();
    kneeBend(k1,n);
    k1.addScaledVector(axis,-k1.dot(axis)).normalize();
    q.premultiply(swing.setFromAxisAngle(axis,Math.atan2(e.crossVectors(k0,k1).dot(axis),k0.dot(k1))));
    span(bones['thigh'+s],q,o.hip,n.hip,o.knee,n.knee);
    aim(q2,q,o.knee,o.ankle,n.knee,n.ankle);
    span(bones['shin'+s],q2,o.knee,n.knee,o.ankle,n.ankle);
    // Each side catches the air at a different phase. On impact the
    // sleeves fall towards the wrists and the pants bunch above the boots.
    const ripple=pace*(.73*Math.sin(17.6*time+o.side)+.27*Math.sin(27.5*time-o.side));
    shiftFold(bones['fore'+s+'Fold'],bones['fore'+s],n.elbow,n.hand,
      reduced?0:.005*ripple+.010*hit-.004*pop);
    shiftFold(bones['shin'+s+'Fold'],bones['shin'+s],n.ankle,n.knee,
      reduced?0:.004*ripple+.015*hit+.009*(state.charge||0));

    if(board){
      // The front bone carries the deck. The back one is that boot, which steps out to push.
      bones['gear'+s].copy(n.gear);
      if(s==='R')bones.gearR.multiply(n.boot).multiply(m.copy(strapped).invert());
    }
    else{
      bones['gear'+s].multiplyMatrices(n.gear,o.gearInverse);
      about(bones['pole'+s],q.setFromUnitVectors(o.pole,n.pole),o.hand,n.hand);
    }
  }
  if(board){
    const deck=rig.limbs[0].gear;
    bones.pelvis.compose(rig.torso.position,rig.pelvis,one).multiply(A.torsoInverse);
    bones.poleL.multiplyMatrices(bones.gearL,deck.nose);
    bones.poleR.multiplyMatrices(bones.gearL,deck.tail);
  }
  // Hinge the drop tail along the lumbar belt. This shear is exactly
  // zero on the sewn edge and strongest at the bottom of the jacket.
  const gust=pace*(.58+.28*Math.sin(time*15.1)+.14*Math.sin(time*23.4));
  airflow(breeze,state,board&&state.goofy?-1:1);
  const pull=windPace(speed);
  const lift=reduced?0:.020*gust-.058*hit+.058*pop;
  const drag=reduced?0:.034*pop;
  const lean=reduced?0:2.6*sway;
  m.set(1,-lean,0,beltLine*lean, 0,1-lift,0,beltLine*lift, 0,-drag,1,beltLine*drag, 0,0,0,1);
  bones.hem.copy(board?bones.pelvis:bones.torso).multiply(A.torso).multiply(m).multiply(A.torsoInverse);
  const {flow}=breeze;
  bones.wind.set(0,0,0,flow.x*pull, 0,0,0,flow.y*pull, 0,0,0,flow.z*pull, reduced?0:time,0,0,1);
  if(!wear)return;
  wear.torso.copy(bones.torso);
  wear.head.copy(bones.head);
  wear.wind.copy(bones.wind);
  nodPom(wear.pom,B.head,A.headInverse,breeze,state);
  hangScarf(wear,B.torso,breeze,state);
}

// Extract first-person pieces using their original Blender bone weights.
const firstPerson={};
function limbs(kind,geometry,joints,partName){
  const key=kind+partName+geometry.groups[1].count;
  if(firstPerson[key])return firstPerson[key];
  const {skinIndex,skinWeight,position}=geometry.attributes;
  const keep=new Uint8Array(position.count),board=kind==='rider_board',jacket=partName==='jacket';
  const visible=joints.map(joint=>{
    if(partName==='legs')return /^(gear|shin|thigh)/.test(joint)||board&&joint.startsWith('pole');
    if(jacket)return /^(torso|arm|fore|hood|hem|pack|pelvis)/.test(joint);
    return joint==='hand'+partName||(!board?joint==='pole'+partName:
      joint==='palm'+partName||joint==='digits'+partName||joint==='thumb'+partName);
  });
  for(let v=0;v<keep.length;v++){
    let weight=0;
    for(let i=4*v;i<4*v+4;i++)if(visible[skinIndex.array[i]])weight+=skinWeight.array[i];
    keep[v]=weight>(jacket?.99:.015);
  }
  // The shell and hood use material zero. From the second material,
  // keep the sewn arm inserts and harness, excluding the pants.
  const part=new T.BufferGeometry(),{array}=geometry.index;
  Object.assign(part.attributes,geometry.attributes);
  const g=geometry.groups[1],count=jacket?geometry.groups[0].count:0;
  const indices=jacket?Array.from(array.subarray(geometry.groups[0].start,geometry.groups[0].start+count)):[];
  for(let i=g.start;i<g.start+g.count;i+=3){
    if(keep[array[i]]&&keep[array[i+1]]&&keep[array[i+2]])indices.push(array[i],array[i+1],array[i+2]);
  }
  if(jacket){
    part.addGroup(0,count,0);
    part.addGroup(count,indices.length-count,1);
  }
  part.setIndex(indices);
  part.userData.kit=true;
  return firstPerson[key]=part;
}

// One continuous skinned shell from cuff to cuff, sharing the Blender
// fabric, wrist and harness data with the main rider.
const localDeck=new T.Matrix4();
export function forearms(board,weather,look={}){
  const kind=board?'rider_board':'rider_ski';
  const arms=new T.Group(),joints=riderJoints(kind,board),bones={};
  const skeleton=makeSkeleton(joints,bones);
  weightRider(kit.meshes[kind].geometry,joints,board);
  bones.wind.makeTranslation(0,0,0);
  const worn=wearing(kit.meshes[kind].geometry,false,look.scarf>=0);
  const glove=kit.materials[kind];
  const material=weather?coatedMaterial(glove,weather):glove;
  arms.jacket=color=>{
    const cloth=limbs(kind,worn,joints,'jacket');
    const shell=jacketMaterial(kind,color);
    const mesh=new T.SkinnedMesh(cloth,[weather?coatedMaterial(shell,weather):shell,material]);
    mesh.bindMode=T.DetachedBindMode;
    mesh.bind(skeleton,identity);
    mesh.boundingSphere=bounds;
    mesh.receiveShadow=true;
    // Seat the collar below the eye and anchor the pack and waist to the torso.
    bones.torso.makeTranslation(0,-.73,0).multiply(rest.torsoInverse);
    for(const name of ['hood','pack','hem','pelvis','thighL','thighR'])bones[name]?.copy(bones.torso);
    return mesh;
  };
  for(const s of sides){
    const geometry=limbs(kind,kit.meshes[kind].geometry,joints,s);
    const arm=new T.Group(),mesh=board?new T.SkinnedMesh(geometry,material):new T.Mesh(geometry,material);
    if(board){
      mesh.bindMode=T.DetachedBindMode;
      mesh.bind(skeleton,identity);
      mesh.boundingSphere=bounds;
      arm.curl=(grip,state,deck)=>{
        if(grip){
          arm.updateWorldMatrix(true,false);
          localDeck.copy(arm.matrixWorld).invert().multiply(deck.matrixWorld);
        }
        mitten(bones,s,q2.identity(),rest[s].hand,grip,state,localDeck,deck);
      };
    }
    const o=rest[s],shoulder=o.shoulder.clone();
    mesh.position.copy(o.hand).negate();
    arm.wrist=o.elbow.clone().sub(o.hand).normalize();
    const seam=o.hand.clone().addScaledVector(arm.wrist,.135);
    arm.drape=(wrist,elbow,grip)=>{
      const chest=arms.chest;
      shoulder.copy(o.shoulder).applyMatrix4(bones.torso).applyMatrix4(chest.matrix);
      // The wrist rolls inside its gauntlet on a hold. Carry the
      // remaining twist up the sleeve without spinning the shoulder.
      q.copy(arm.quaternion).multiply(q2.setFromAxisAngle(arm.wrist,-.84*o.side*grip));
      aim(rot,q,o.elbow,o.shoulder,elbow,shoulder);
      const high=bones['arm'+s],low=bones['fore'+s];
      span(high,rot,o.elbow,elbow,o.shoulder,shoulder);
      span(low,q,seam,wrist,o.elbow,elbow);
      m.copy(chest.matrix).invert();
      high.premultiply(m);
      low.premultiply(m);
      bones['fore'+s+'Fold'].copy(low);
    };
    mesh.receiveShadow=true;
    arm.add(mesh);
    arms.add(arm);
  }
  return arms;
}
// Keep a complete rider silhouette in the sun's shadow map.
const shadowOnly=new T.MeshBasicMaterial({colorWrite:false,depthWrite:false});
shadowOnly.userData.kit=true;

const jackets=new Map();
function jacketMaterial(kind,color){
  const key=kind+color;
  if(!jackets.has(key)){
    const material=windy(kit.materials[kind+'_jacket'].clone());
    material.color.set(color);
    material.userData.kit=true;
    jackets.set(key,material);
  }
  return jackets.get(key);
}

// Pants, helmet and deck share one texture. A mask says how much of each texel
// belongs to which, so a picked colour replaces the sculpted one and keeps its shading.
const sculpted={pants:0x1c2b46,helmet:0xf3efe4,deck:0xf0561f};
const outfits=new Map();
function outfitMaterial(kind,look){
  const parts=Object.keys(sculpted), key=kind+parts.map(p=>look[p]);
  if(parts.every(p=>look[p]===undefined))return kit.materials[kind];
  if(!outfits.has(key)){
    const material=kit.materials[kind].clone(), tint={value:kit.maps[kind+'_tint']};
    const change={value:parts.map(p=>{
      const from=new T.Color(sculpted[p]), to=new T.Color(look[p]??sculpted[p]);
      return new T.Vector3(to.r-from.r,to.g-from.g,to.b-from.b);
    })};
    windy(material,'-outfit',shader=>{
      Object.assign(shader.uniforms,{tint,change});
      shader.fragmentShader='uniform sampler2D tint;uniform vec3 change[3];\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        { vec3 part=texture2D(tint,vMapUv).rgb;
          diffuseColor.rgb=max(vec3(0.),diffuseColor.rgb+part.r*change[0]+part.g*change[1]+part.b*change[2]); }`);
    });
    material.userData.kit=true;
    outfits.set(key,material);
  }
  return outfits.get(key);
}

const frozen=new Map();
// Hat and hair come first in the index and the scarf last.
function wearables(geometry,joints,hat,scarf){
  const {parts={}}=geometry.userData, key=+hat+2*scarf;
  if(!geometry.attributes.drape)setDrape(geometry,joints,[2,0,3]);
  geometry.userData.parts=parts;
  if(!parts[key]){
    const g=parts[key]=new T.BufferGeometry(), split=geometry.groups[2].start;
    Object.assign(g.attributes,geometry.attributes);
    g.index=geometry.index;
    g.setDrawRange(hat?0:split,scarf&&hat?Infinity:hat?split:geometry.index.count-split);
    g.userData.kit=true;
  }
  return parts[key];
}
const identity=new T.Matrix4(), bounds=new T.Sphere(new T.Vector3(0,.8,0),2.3);
function riderJoints(kind,board){
  const joints=[...kit.joints[kind]];
  if(board)joints.push('pelvis','palmL','digitsL','thumbL','palmR','digitsR','thumbR');
  joints.push('wind','hem','foreLFold','foreRFold','shinLFold','shinRFold','pack','hood');
  return joints;
}
function makeSkeleton(joints,bones){
  return new T.Skeleton(joints.map(name=>{
    const bone=new T.Bone();
    bone.name=name;
    bones[name]=bone.matrixWorld;
    return bone;
  }),joints.map(()=>identity));
}
export function createBody(board,look,weather){
  const kind=board?'rider_board':'rider_ski', bones={}, wear={};
  const joints=riderJoints(kind,board),skeleton=makeSkeleton(joints,bones);
  const group=new T.Group();
  const coat=m=>weather?coatedMaterial(m,weather):m;
  const materials=[jacketMaterial(kind,look.jacket),outfitMaterial(kind,look)].map(coat);
  const rest=materials[1];
  const add=(geometry,material,skeleton)=>{
    const mesh=new T.SkinnedMesh(geometry,material);
    mesh.bindMode=T.DetachedBindMode;
    mesh.bind(skeleton,identity);
    mesh.boundingSphere=bounds;
    mesh.customDepthMaterial=clothShadow;
    mesh.visible=false;
    group.add(mesh);
    return mesh;
  };
  const steps=['','_lod1','_lod2'];
  const levels=steps.map(l=>{
    const {geometry}=kit.meshes[kind+l];
    weightRider(geometry,joints,board);
    return add(geometry,materials,skeleton);
  });
  const gear=add(limbs(kind,levels[0].geometry,joints,'legs'),rest,skeleton);
  // The hat and scarf, on their own joints. Made once somebody wears them.
  const extras=[];
  let wearJoints, wearSkeleton;
  let level=0, hat=-1, scarf=-1, seen=true, dye=null;
  const dressed=()=>hat>=0||scarf>=0;
  const show=()=>{
    levels.forEach((mesh,i)=>{mesh.visible=i===level&&(seen||mesh.castShadow);});
    extras.forEach((mesh,i)=>{
      mesh.visible=i===level&&dressed()&&(seen||mesh.castShadow);
      mesh.material=seen?dye:shadowOnly;
    });
  };
  const put=look=>{
    const next=[look.hat??-1,look.scarf??-1];
    if(next[0]===hat&&next[1]===scarf)return;
    [hat,scarf]=next;
    steps.forEach((l,i)=>{levels[i].geometry=wearing(kit.meshes[kind+l].geometry,hat>=0,scarf>=0);});
    if(dressed()){
      wearJoints ||= [...kit.joints.rider_wear,'wind'];
      wearSkeleton ||= makeSkeleton(wearJoints,wear);
      dye=coat(wearMaterial(kit.materials.rider_wear,hat,scarf));
      steps.forEach((l,i)=>{
        const geometry=wearables(kit.meshes['rider_wear'+l].geometry,wearJoints,hat>=0,scarf>=0);
        if(extras[i])extras[i].geometry=geometry;
        else{
          extras[i]=add(geometry,dye,wearSkeleton);
          extras[i].castShadow=levels[i].castShadow;
          extras[i].receiveShadow=levels[i].receiveShadow;
        }
      });
    }
    show();
  };
  put(look);
  show();
  return {
    group,
    wear:put,
    update:(rig,state={})=>skin(rig,bones,board,state,dressed()&&wear),
    paint(color,suit={}){const worn=[jacketMaterial(kind,color),outfitMaterial(kind,suit)];for(const mesh of levels)mesh.material=worn;},
    lod(distance){
      const next=distance<13?0:distance<42?1:2;
      if(next===level)return;
      level=next;
      show();
    },
    show(body,equipment){
      seen=body;
      levels[level].material=body?materials:shadowOnly;
      show();
      gear.visible=!body&&equipment;
      gear.castShadow=false;
    },
    // The current pose as a plain mesh, kept for every later call.
    freeze(l){
      const key=kind+l, mesh=levels[l];
      if(!frozen.has(key)){
        const {position,normal,skinIndex,skinWeight}=mesh.geometry.attributes, count=position.count;
        const geometry=new T.BufferGeometry(), p=new Float32Array(count*3), n=new Float32Array(count*3), blend=new T.Matrix4();
        for(let i=0;i<count;i++){
          blend.elements.fill(0);
          for(let k=0;k<4;k++){
            const w=skinWeight.getComponent(i,k), from=skeleton.bones[skinIndex.getComponent(i,k)].matrixWorld.elements;
            if(w)for(let j=0;j<16;j++)blend.elements[j]+=w*from[j];
          }
          a.fromBufferAttribute(position,i).applyMatrix4(blend).toArray(p,i*3);
          a.fromBufferAttribute(normal,i).transformDirection(blend).toArray(n,i*3);
        }
        geometry.setAttribute('position',new T.BufferAttribute(p,3));
        geometry.setAttribute('normal',new T.BufferAttribute(n,3));
        geometry.setAttribute('uv',mesh.geometry.attributes.uv);
        geometry.setIndex(mesh.geometry.index);
        for(const {start,count,materialIndex} of mesh.geometry.groups)geometry.addGroup(start,count,materialIndex);
        geometry.userData.kit=true;
        frozen.set(key,geometry);
      }
      return {geometry:frozen.get(key),material:materials};
    },
  };
}
