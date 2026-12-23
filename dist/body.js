// Puts the sculpted skier and snowboarder on the game's own articulated rig.
// rider.js still decides every pose. This turns its joint positions into bone
// matrices, the same maths as models/src/posing.py.
import * as T from './vendor/three.module.js';
import { kit } from './kit.js';

const V=()=>new T.Vector3(), Q=()=>new T.Quaternion();
const sides=['L','R'];

// Joint positions in the rider's own frame, read from the rig after pose().
function frame(rig,out){
  const {torso,head,limbs}=rig, qt=torso.quaternion;
  out.torso.compose(torso.position,qt,torso.scale);
  out.turn.copy(qt);
  head.updateMatrix();
  out.head.multiplyMatrices(out.torso,head.matrix);
  limbs.forEach(({gear,thigh,shin,sleeve,glove,pole},i)=>{
    const g=i?1:-1, o=out[sides[i]];
    o.hip.set(.109*g,0,0).applyQuaternion(qt).add(torso.position);
    o.shoulder.set(.218*g,.437,0).applyQuaternion(qt).add(torso.position);
    o.knee.copy(thigh.position);o.ankle.copy(shin.position);
    o.elbow.copy(sleeve.position);o.hand.copy(glove.position);
    o.gear.compose(gear.position,gear.quaternion,gear.scale);
    if(pole)o.pole.set(0,1,0).applyQuaternion(pole.quaternion);
  });
  return out;
}
const limb=()=>({hip:V(),shoulder:V(),knee:V(),ankle:V(),elbow:V(),hand:V(),pole:V(),gear:new T.Matrix4()});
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
  for(const s of sides)rest[s].gearInverse=rest[s].gear.clone().invert();
}
export const hasRest=()=>!!rest;

const now=blank(), k0=V(), k1=V(), axis=V();
function skin(rig,bones,board){
  const B=frame(rig,now), A=rest;
  bones.torso.multiplyMatrices(B.torso,A.torsoInverse);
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
    }
    about(bones['hand'+s],q2,o.hand,n.hand);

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

    if(board)bones['gear'+s].copy(n.gear);
    else{
      bones['gear'+s].multiplyMatrices(n.gear,o.gearInverse);
      about(bones['pole'+s],q.setFromUnitVectors(o.pole,n.pole),o.hand,n.hand);
    }
  }
}

// The helmet camera sees the skis or board alone: triangles that follow the gear.
const gearOnly={};
function equipment(kind,geometry,joints){
  if(gearOnly[kind])return gearOnly[kind];
  const {skinIndex,skinWeight}=geometry.attributes, ids=joints.flatMap((j,i)=>j.startsWith('gear')?[i]:[]);
  const follows=v=>{let w=0;for(let i=0;i<4;i++)if(ids.includes(skinIndex.array[v*4+i]))w+=skinWeight.array[v*4+i];return w>.99;};
  const part=new T.BufferGeometry(), keep=[], {array}=geometry.index, first=geometry.groups[1];
  Object.assign(part.attributes,geometry.attributes);
  for(let i=first.start;i<first.start+first.count;i+=3)if(follows(array[i])&&follows(array[i+1])&&follows(array[i+2]))keep.push(array[i],array[i+1],array[i+2]);
  part.setIndex(keep);
  part.userData.kit=true;
  return gearOnly[kind]=part;
}

const jackets=new Map();
function jacketMaterial(kind,color){
  const key=kind+color;
  if(!jackets.has(key)){
    const material=kit.materials[kind+'_jacket'].clone();
    material.color.set(color);
    material.userData.kit=true;
    jackets.set(key,material);
  }
  return jackets.get(key);
}

const identity=new T.Matrix4(), bounds=new T.Sphere(new T.Vector3(0,.8,0),2.3);
export function createBody(board,jacket){
  const kind=board?'rider_board':'rider_ski', joints=kit.joints[kind], bones={};
  const skeleton=new T.Skeleton(joints.map(name=>{
    const bone=new T.Bone();
    bones[name]=bone.matrixWorld;
    return bone;
  }),joints.map(()=>identity));
  const group=new T.Group(), materials=[jacketMaterial(kind,jacket),kit.materials[kind]];
  const add=(geometry,material)=>{
    const mesh=new T.SkinnedMesh(geometry,material);
    mesh.bindMode=T.DetachedBindMode;
    mesh.bind(skeleton,identity);
    mesh.boundingSphere=bounds;
    mesh.visible=false;
    group.add(mesh);
    return mesh;
  };
  const levels=['','_lod1','_lod2'].map(l=>add(kit.meshes[kind+l].geometry,materials));
  const gear=add(equipment(kind,levels[0].geometry,joints),kit.materials[kind]);
  let level=0;
  levels[0].visible=true;
  return {
    group,
    update:rig=>skin(rig,bones,board),
    paint(color){const m=jacketMaterial(kind,color);for(const mesh of levels)mesh.material=[m,kit.materials[kind]];},
    lod(distance){
      const next=distance<13?0:distance<42?1:2;
      if(next===level)return;
      levels[level].visible=false;
      levels[level=next].visible=true;
    },
    show(body,skis){levels[level].visible=body;gear.visible=!body&&skis;},
  };
}
