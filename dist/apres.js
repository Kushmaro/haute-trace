import * as T from './vendor/three.module.js';
import { createRider } from './rider.js';

const {sin,cos,PI}=Math;
const shells=[0xf43221,0x126ed4,0xffac04,0x10ac92,0xee3f89,0x14384c,0xfa6e12,0x8c4ad4,0xf5ebdf];
const helmets=[0xf4eddb,0x28334b,0x1e8294,0x343b53,0xfdfdfd,0xfe8120];

// Pose the game's lightweight skier rig without skis or poles. A single set
// of instance buffers carries the entire crowd, including the DJ on the riser.
export function danceCrew(parent){
  const {group,rig}=createRider(false,0xffffff,{simple:true});
  const {torso,head,limbs}=rig;
  const dancers=[{x:0,z:-2.45,y:.85,yaw:PI,size:1}];
  for(let row=0;row<3;row++)for(let col=0;col<8;col++){
    const i=row*8+col, x=(col-3.5)*1.03+.16*sin(i*1.72);
    dancers.push({x,y:.13,z:-.18+row*1.06+.21*cos(i*3.1),
      yaw:Math.atan2(-x,3+row)+.51*sin(i*2.9)+(i%6===0?2.36:0),size:.95+.075*sin(i*3.57)});
  }
  const parts=[torso,head,...limbs.flatMap(l=>[l.thigh,l.shin,l.boot,l.sleeve,l.glove])];
  const batches=parts.map(part=>{
    const mesh=new T.InstancedMesh(part.geometry,part.material,dancers.length);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1.3,0),6);
    const color=new T.Color();
    dancers.forEach((_,i)=>{
      if(part===head)mesh.setColorAt(i,color.set(helmets[i%helmets.length]));
      if(part===torso||part.name==='Sleeve'||part.name.endsWith('glove'))
        mesh.setColorAt(i,color.set(i?shells[i%shells.length]:0xeff4ff));
    });
    parent.add(mesh);
    return mesh;
  });
  const a=new T.Vector3(),b=new T.Vector3(),axis=new T.Vector3(),up=new T.Vector3(0,1,0);
  function segment(part,from,to){
    axis.subVectors(to,from);
    part.position.copy(from);
    part.scale.y=axis.length();
    part.quaternion.setFromUnitVectors(up,axis.normalize());
  }
  return beats=>{
    for(const [i,p] of dancers.entries()){
      const phase=i*1.79, t=beats*PI, sway=sin(t*.5+phase), bounce=cos(2*t+.45*sin(phase));
      const lift=.86+.065*bounce, shift=.085*sway;
      group.position.set(p.x,p.y,p.z);
      group.scale.setScalar(p.size);
      group.rotation.y=p.yaw;
      torso.position.set(shift,lift,.06);
      torso.rotation.set(-.14+.07*bounce,.19*sway,.1*sway,'YXZ');
      head.rotation.set(.13-.18*bounce,.3*sin(phase+t*.38),-.12*sway);
      for(const {side:s,gear,thigh,shin,sleeve,glove} of limbs){
        gear.position.set(s*.185,0,.06*s);
        gear.rotation.set(0,-s*.14,0);
        // Keep the boots planted as the knees take the downbeat.
        const knee=Math.sqrt(.416**2-((lift-.18)/2)**2);
        a.set(.162*s+shift/2,(lift+.18)/2,-knee+s*.035);
        segment(thigh,a,b.set(.109*s+shift,lift,.06));
        segment(shin,b.set(.185*s,.18,s*.06),a);
        a.set(.216*s,.437,0).applyQuaternion(torso.quaternion).add(torso.position);
        // Some arms pump, others sway at shoulder height. The DJ keeps the
        // left hand on the mixer, cuing the crowd with the right.
        const raised=sin(t*.245+phase+s*1.8)>(i%4===0?-.6:.05);
        const reach=i?raised?1.12+.32*bounce:-.74+.23*sway:s<0?-1.24:1.04+.48*sway;
        b.set(.31*s*cos(reach),.31*sin(reach),-.125).add(a);
        segment(sleeve,b,a);
        if(!i&&s<0)a.set(-.28+.09*sway,1,-.41);
        else a.set(s*.08*sway,.35*sin(reach+.73),-.35*cos(reach+.73)).add(b);
        segment(glove,a,b);
      }
      group.updateMatrixWorld(true);
      parts.forEach((part,j)=>batches[j].setMatrixAt(i,part.matrixWorld));
    }
    for(const batch of batches)batch.instanceMatrix.needsUpdate=true;
  };
}

function marquee(name,resort,accent){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=192;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#101828';ctx.fillRect(0,0,1024,192);
  ctx.strokeStyle='#'+accent.toString(16).padStart(6,'0');
  ctx.lineWidth=7;ctx.strokeRect(9,9,1006,174);
  ctx.fillStyle='#fff9e6';ctx.textAlign='center';
  ctx.font='98px Anton, sans-serif';
  ctx.fillText(name.toUpperCase(),512,114,920);
  ctx.font='800 32px Barlow, sans-serif';
  ctx.fillText(resort,512,161);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return new T.Mesh(new T.PlaneGeometry(6.7,1.25),new T.MeshBasicMaterial({map:texture}));
}

export function apresStage(world,venue,parent){
  const cocorico=venue.name==='Cocorico',arpette=venue.name==="L'Arpette";
  const accent=cocorico?0xff3e38:arpette?0xf9ac23:0xff4076;
  const town=cocorico?'TIGNES VAL CLARET':arpette?'LES ARCS   /   ARPETTE':world.id==='tignes'?'VAL D’ISÈRE   /   LA DAILLE':'ARC 1800   /   VILLARDS';
  const sign=marquee(venue.name,town,accent);
  sign.position.set(0,3.98,-1.34);parent.add(sign);

  // Batch the timber, mixer, speaker stacks, front rail and festoon lighting.
  const boards=[],speakers=[],bulbs=[],strips=[];
  const timber=0x875734, steel=0x222836;
  for(let i=0;i<30;i++)boards.push([i%3?0xad7850:0xa16f4a,0,.148,-2.9+i*.2,10,.028,.19]);
  // Slatted fascia below the deck, with posts running down into the snow.
  for(let i=0;i<16;i++)boards.push([i%3?0x764931:0x68422d,0,.04-i*.21,3.015,10,.195,.065]);
  for(let x=-5;x<=5;x+=2)boards.push([0x4c3426,x,-1.34,3.07,.15,3.05,.14]);
  boards.push([steel,0,.51,-1.99,8.35,.72,1.95],[steel,0,1.35,-1.76,2.4,1,.65],
    [0x070b14,0,1.89,-1.76,2.48,.1,.76],[0x131a29,0,4.65,-2.15,7.15,.14,1.65]);
  if(cocorico){
    for(let i=0;i<3;i++)boards.push([[0x1458a9,0xffffff,0xe8151f][i],(i-1)*2.38,4.76,-1.36,2.38,.14,.12]);
  }else if(arpette){
    // Two timber rafters and their snow caps.
    for(const s of [-1,1])boards.push([timber,1.9*s,5.08,-1.55,3.96,.29,.45,0,0,-.23*s],
      [0xf8fbff,1.9*s,5.27,-1.55,3.96,.13,.48,0,0,-.23*s]);
  }else{
    for(const s of [-1,1])for(let i=0;i<11;i++)
      boards.push([i%2?0xa3204f:0x6a1534,s*(3.52-.122*i),2.13,-2.82+.08*(i%2),.135,2.66,.14,0,0,-s*.145]);
  }
  strips.push([accent,0,1.68,-1.42,2.4,.08,.04],[accent,0,.76,-1,8.28,.05,.025]);
  for(let i=-9;i<=9;i++)boards.push([i%3?0x31394a:accent,i*.113,1.975,-1.7,.044,.08,.044]);
  for(let x=-5;x<=5;x++)boards.push([timber,x,.62,2.97,.1,1.05,.1]);
  for(const s of [-1,1]){
    boards.push([steel,3.4*s,2.64,-1.48,.12,4,.12],[steel,s*4.85,3.04,2.72,.085,5.84,.085]);
    for(let i=0;i<3;i++){
      const y=1.25+i*.76;
      boards.push([0x12161a,s*3.76,y,-1.66,.78,.745,.8]);
      speakers.push([0x778195,s*3.76,y,-1.247,.306,.306,.05],[0x090c13,s*3.76,y,-1.22,.254,.254,.065],
        [0x485063,s*3.76,y,-1.18,.117,.117,.04]);
    }
    for(let i=0;i<9;i++){
      const u=i/8;
      boards.push([steel,s*(3.46+1.39*u),4.52+1.26*u-.4*sin(PI*u),-1.45+4.17*u,.044,.044,.64,-.29+.28*cos(PI*u),s*.32]);
      bulbs.push([i%3?0xffdea7:accent,s*(3.46+1.39*u),4.41+1.26*u-.4*sin(PI*u),-1.45+4.17*u,.077,.096,.077]);
    }
    for(let i=0;i<4;i++)boards.push([timber,4.96*s,.6,i*1.53-2, .1,1,.1]);
  }
  boards.push([timber,0,1.1,2.97,10,.1,.14]);
  for(let i=-14;i<=14;i++){
    const x=i*.346,y=5.78-.43*cos(x*.324);
    boards.push([steel,x,y,2.72,.36,.038,.038,0,0,.185*sin(x*.324)]);
    bulbs.push([i%4?0xffda82:accent,x,y-.11,2.72,.069,.086,.069]);
  }
  const m=new T.MeshLambertMaterial(),glow=new T.MeshBasicMaterial({toneMapped:false});
  const matrix=new T.Object3D(),color=new T.Color();
  function batch(items,shape,mat){
    const mesh=new T.InstancedMesh(shape,mat,items.length);
    items.forEach(([tint,x,y,z,w,h,d,rx=0,ry=0,rz=0],i)=>{
      matrix.position.set(x,y,z);matrix.rotation.set(rx,ry,rz);matrix.scale.set(w,h,d);
      matrix.updateMatrix();mesh.setMatrixAt(i,matrix.matrix);mesh.setColorAt(i,color.set(tint));
    });
    parent.add(mesh);
  }
  const box=new T.BoxGeometry();
  batch(boards,box,m);
  batch(speakers,new T.CylinderGeometry(1,1,1,16).rotateX(PI/2),m);
  batch(bulbs,new T.SphereGeometry(1,8,6),glow);
  batch(strips,box,glow);
  const dance=danceCrew(parent);
  return beat=>{
    const brightness=1.6+.5*cos(beat*2*PI);
    glow.color.setScalar(brightness);
    dance(beat);
  };
}
