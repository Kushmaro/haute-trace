// Retarget the blended action and contact pose onto Blender's skinned riders.
import * as T from './vendor/three.module.js';
import { kit } from './kit.js';
import { coatedMaterial } from './snow-coat.js';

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
    o.elbow.copy(sleeve.position);o.hand.copy(glove.position);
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
  for(const s of sides)rest[s].gearInverse=rest[s].gear.clone().invert();
}
export const hasRest=()=>!!rest;

// The back boot in its binding, as rider.js mounts it.
const strapped=new T.Matrix4().makeRotationY(-Math.PI/2-.24).setPosition(0,0,.29);
const now=blank(), k0=V(), k1=V(), axis=V();

// Both Blender rigs have the same skeleton. Add two attachment points to
// the single trunk, and use the boarder's spare pole bones for the tips.
const mount=.40, tipWeight=z=>Math.min(1,(Math.abs(z)-mount)/.42);
function weightRider(geometry,joints,board){
  if(geometry.userData.flex)return;
  const {position,skinIndex,skinWeight}=geometry.attributes;
  const deck=joints.indexOf('gearL'), nose=joints.indexOf('poleL'), tail=joints.indexOf('poleR');
  const torso=joints.indexOf('torso'), pelvis=joints.indexOf('pelvis');
  const pack=joints.indexOf('pack'), hood=joints.indexOf('hood');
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
    if(!board)continue;
    // The exported rig has a single trunk. Split the vest from the hips,
    // feathering through the waist. The packer leaves the fourth slot free.
    const belt=1-T.MathUtils.smoothstep(position.getY(i),.99,1.30);
    if(belt&&skinWeight.getW(i)===0)for(let k=0;k<3;k++){
      if(skinIndex.getComponent(i,k)!==torso)continue;
      const w=skinWeight.getComponent(i,k);
      skinIndex.setW(i,pelvis);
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

function skin(rig,bones,board,state){
  const B=frame(rig,now), A=rest;
  bones.torso.multiplyMatrices(B.torso,A.torsoInverse);
  // On contact the pack carries on down, then recoils against the straps.
  // Evaluate the damped response from simulation time for exact rewind.
  const {touchdownAge:t,impact=0,time=0,speed=0,turn=0,pop=0,wind=0,reduced=false}=state;
  const hit=t>=0&&t<.62?impact*Math.sin(t*29)*Math.exp(-t*7):0;
  const pace=reduced?0:T.MathUtils.smoothstep(speed,3,26);
  const air=pace*(.011+.005*Math.sin(time*12.3)+.003*Math.sin(time*19.7));
  const sway=(board&&state.goofy?-1:1)*(.012*turn*pace+.017*wind);
  bones.pack.multiplyMatrices(B.torso,m.makeTranslation(sway,-.041*hit-.012*pop,.01*pop)).multiply(A.torsoInverse);
  bones.hood.multiplyMatrices(B.torso,m.makeTranslation(-.45*sway,air-.035*hit,.54*air+.012*pop)).multiply(A.torsoInverse);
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
}

// Extract first-person pieces using their original Blender bone weights.
const firstPerson={};
function limbs(kind,geometry,joints,partName){
  const key=kind+partName;
  if(firstPerson[key])return firstPerson[key];
  const {skinIndex,skinWeight,position}=geometry.attributes;
  const keep=new Uint8Array(position.count),board=kind==='rider_board',sleeve=partName.startsWith('fore');
  for(let v=0;v<keep.length;v++){
    let weight=0;
    for(let i=4*v;i<4*v+4;i++){
      const joint=joints[skinIndex.array[i]];
      const visible=partName==='legs'?/^(gear|shin|thigh)/.test(joint)||board&&joint.startsWith('pole'):
        sleeve?joint===partName:joint==='hand'+partName||!board&&joint==='pole'+partName;
      if(visible)weight+=skinWeight.array[i];
    }
    keep[v]=weight>(sleeve?.16:.015);
  }
  const part=new T.BufferGeometry(), indices=[], {array}=geometry.index;
  Object.assign(part.attributes,geometry.attributes);
  const g=geometry.groups[sleeve?0:1];
  for(let i=g.start;i<g.start+g.count;i+=3){
    if(keep[array[i]]&&keep[array[i+1]]&&keep[array[i+2]])indices.push(array[i],array[i+1],array[i+2]);
  }
  part.setIndex(indices);
  if(sleeve){
    // Fit the sculpted folds and original fabric UVs into the helmet rig's
    // wrist-to-elbow span. The first 13.5 cm are covered by the glove.
    const {hand,elbow}=rest[partName.at(-1)];
    const axis=a.subVectors(elbow,hand), length=axis.length();
    const align=q.setFromUnitVectors(axis.normalize(),b.set(0,1,0));
    const cloth=part.toNonIndexed();
    cloth.deleteAttribute('skinIndex');
    cloth.deleteAttribute('skinWeight');
    cloth.translate(-hand.x,-hand.y,-hand.z).applyQuaternion(align);
    cloth.translate(0,-.135,0).scale(1,1/(length-.135),1);
    // The exported sleeve is bent around the elbow. Ease that bend out
    // before stretching it and tuck the cut edge into the upper arm.
    const p=cloth.attributes.position;
    for(let i=0;i<p.count;i++){
      const y=p.getY(i), roll=T.MathUtils.smoothstep(y,-.05,1);
      const x=p.getX(i)-(partName==='foreL'?1:-1)*.014*roll;
      const z=p.getZ(i)-.039*roll;
      const r=Math.hypot(x,z);
      const radius=.068+.024*roll+.25*(r-.06-.022*roll);
      const cuff=T.MathUtils.smoothstep(y,-.11,.04);
      const scale=radius*cuff*(1-T.MathUtils.smoothstep(y,.79,1.13))/Math.max(.01,r);
      p.setXYZ(i,x*scale,Math.max(-.11,y),z*scale);
    }
    cloth.userData.kit=true;
    return firstPerson[key]=cloth;
  }
  part.userData.kit=true;
  return firstPerson[key]=part;
}

// Rigid grips share the Blender mesh's vertices and UVs.
// The wrist is the local pivot, so the fingers stay wrapped around the pole.
export function forearms(board,weather){
  const kind=board?'rider_board':'rider_ski';
  const arms=new T.Group();
  for(const s of sides){
    const geometry=limbs(kind,kit.meshes[kind].geometry,kit.joints[kind],s);
    const glove=kit.materials[kind];
    const arm=new T.Group(),mesh=new T.Mesh(geometry,weather?coatedMaterial(glove,weather):glove);
    mesh.position.copy(rest[s].hand).negate();
    arm.wrist=rest[s].elbow.clone().sub(rest[s].hand).normalize();
    arm.sleeve=color=>{
      const cloth=limbs(kind,kit.meshes[kind].geometry,kit.joints[kind],'fore'+s);
      const shell=jacketMaterial(kind,color);
      return new T.Mesh(cloth,weather?coatedMaterial(shell,weather):shell);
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
    const material=kit.materials[kind+'_jacket'].clone();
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
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{tint,change});
      shader.fragmentShader='uniform sampler2D tint;uniform vec3 change[3];\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        { vec3 part=texture2D(tint,vMapUv).rgb;
          diffuseColor.rgb=max(vec3(0.),diffuseColor.rgb+part.r*change[0]+part.g*change[1]+part.b*change[2]); }`);
    };
    material.customProgramCacheKey=()=>'outfit';
    material.userData.kit=true;
    outfits.set(key,material);
  }
  return outfits.get(key);
}

const frozen=new Map();
const identity=new T.Matrix4(), bounds=new T.Sphere(new T.Vector3(0,.8,0),2.3);
export function createBody(board,look,weather){
  const kind=board?'rider_board':'rider_ski', bones={};
  const joints=[...kit.joints[kind]];
  if(board)joints.push('pelvis');
  joints.push('pack','hood');
  const skeleton=new T.Skeleton(joints.map(name=>{
    const bone=new T.Bone();
    bones[name]=bone.matrixWorld;
    return bone;
  }),joints.map(()=>identity));
  const group=new T.Group();
  const materials=[jacketMaterial(kind,look.jacket),outfitMaterial(kind,look)];
  if(weather)for(let i=0;i<materials.length;i++)materials[i]=coatedMaterial(materials[i],weather);
  const rest=materials[1];
  const add=(geometry,material)=>{
    const mesh=new T.SkinnedMesh(geometry,material);
    mesh.bindMode=T.DetachedBindMode;
    mesh.bind(skeleton,identity);
    mesh.boundingSphere=bounds;
    mesh.visible=false;
    group.add(mesh);
    return mesh;
  };
  const levels=['','_lod1','_lod2'].map(l=>{
    const {geometry}=kit.meshes[kind+l];
    weightRider(geometry,joints,board);
    return add(geometry,materials);
  });
  const gear=add(limbs(kind,levels[0].geometry,joints,'legs'),rest);
  let level=0;
  levels[0].visible=true;
  return {
    group,
    update:(rig,state={})=>skin(rig,bones,board,state),
    paint(color){const m=jacketMaterial(kind,color);for(const mesh of levels)mesh.material=[m,rest];},
    lod(distance){
      const next=distance<13?0:distance<42?1:2;
      if(next===level)return;
      levels[level].visible=false;
      levels[level=next].visible=true;
    },
    show(body,equipment){
      levels[level].material=body?materials:shadowOnly;
      levels[level].visible=body||levels[level].castShadow;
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
