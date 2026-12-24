import * as T from './vendor/three.module.js';
import { kit, model } from './kit.js';
import { parkPoint } from './parks.js';
import { crossGates } from './boardercross.js';
import { linePoint } from './park-lines.js';
import { colors } from './atlas.js';

function sign(w,h,draw,resolution=1024){
  const canvas=document.createElement('canvas');
  const scale=resolution/Math.max(w,h);
  canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
  const ctx=canvas.getContext('2d');
  ctx.scale(scale,scale);ctx.textBaseline='middle';
  draw(ctx);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,alphaTest:.3,side:T.DoubleSide}));
}

function entrance(world,piste,s,across=0,turn=0){
  const {x,z,yaw}=parkPoint(piste,s,across), group=new T.Group();
  group.position.set(x,world.surface(x,z),z);
  group.rotation.y=turn-yaw;
  return group;
}

function spark(world,piste){
  const portal=entrance(world,piste,20);
  const footing=new T.MeshLambertMaterial({color:0x29303c});
  const block=(x,y,w,h,d,material)=>{
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),material);
    mesh.position.set(x,y,0);
    portal.add(mesh);
  };
  const corner=parkPoint(piste,17,3.5);
  portal.position.y=world.surface(corner.x,corner.z)+.35;
  if(kit.ready){
    const {geometry,material}=model('spark_tunnel');
    portal.add(new T.Mesh(geometry,material));
    for(const side of [-1,1])block(4*side,-1.3,.95,.8,5.84,footing);
  }else{
    const timber=new T.MeshLambertMaterial({color:0xad7447});
    for(const side of [-1,1])block(4*side,-.75,1,10.5,6,timber);
    block(0,5.17,9,1.34,6,footing);
  }
  const title=sign(4.5,.78,ctx=>{
    ctx.fillStyle='white';ctx.font='italic 900 .82px Arial, sans-serif';
    ctx.fillText('SPARK',.12,.42,2.85);
    ctx.font='bold .19px Arial, sans-serif';ctx.fillText('L E S  A R C S',3.08,.44,1.27);
  });
  title.position.set(0,5.17,3.012);portal.add(title);
  return portal;
}

function alpha(world,piste){
  const group=new T.Group(), dark=new T.MeshLambertMaterial({color:0x152438});
  const mast=new T.Mesh(new T.CylinderGeometry(.035,.05,4.5,8),dark);
  const banner=sign(1.05,3.6,ctx=>{
    ctx.fillStyle='#ff4a19';ctx.fillRect(0,0,1.05,3.6);
    ctx.fillStyle='#0c243d';ctx.beginPath();
    ctx.lineTo(0,.29);ctx.lineTo(1.05,0);ctx.lineTo(1.05,2.97);ctx.lineTo(0,3.26);ctx.fill();
    ctx.fillStyle='white';ctx.textAlign='center';ctx.font='900 .2px Arial, sans-serif';
    ctx.fillText('TIGNES',.525,3.36,.9);
    ctx.translate(.55,1.64);ctx.rotate(-Math.PI/2);
    ctx.font='italic .69px Anton, Impact, sans-serif';ctx.fillText('ALPHA PARK',0,0,2.49);
  });
  for(const side of [-1,1]){
    const base=entrance(world,piste,163,side*5.8,-side*.22);
    const pole=mast.clone(),cloth=banner.clone();
    pole.position.set(-side*.54,1.95,0);
    cloth.position.y=2.33;
    base.add(pole,cloth);group.add(base);
  }
  const route=entrance(world,piste,15,4.6,-.26);
  const face=sign(3.2,.82,ctx=>{
    ctx.fillStyle='#0c243d';ctx.fillRect(0,0,3.2,.82);
    ctx.fillStyle='#ff4a19';ctx.fillRect(0,0,.8,.82);
    ctx.strokeStyle='white';ctx.lineWidth=.077;
    ctx.beginPath();ctx.moveTo(.4,.68);ctx.lineTo(.4,.16);
    ctx.moveTo(.17,.39);ctx.lineTo(.4,.16);ctx.lineTo(.63,.39);ctx.stroke();
    ctx.fillStyle='white';ctx.font='italic .52px Anton, Impact, sans-serif';ctx.fillText('ALPHA PARK',.94,.43,2.01);
  });
  face.position.set(0,2.06,.062);
  mast.scale.y=.7;mast.position.y=.99;
  route.add(mast,face);group.add(route);
  return group;
}

// Small trail boards on the approach leave a clear view of the takeoff.
function lineSigns(world,group){
  const pole=new T.Mesh(new T.CylinderGeometry(.043,.05,2,8),new T.MeshLambertMaterial({color:0x202935}));
  for(const line of world.parkLines){
    const [park,name]=line.name.split(' · ');
    const face=sign(1.48,.93,ctx=>{
      ctx.fillStyle='white';ctx.fillRect(0,0,1.48,.93);
      ctx.fillStyle=colors[line.level];ctx.fillRect(.025,.025,1.43,.88);
      ctx.fillStyle='white';ctx.textAlign='center';
      ctx.font='bold .14px Arial, sans-serif';ctx.fillText(park.toUpperCase(),.74,.19);
      ctx.font='italic .56px Anton, Impact, sans-serif';ctx.fillText(name.toUpperCase(),.74,.57,1.26);
    },384);
    const {x,z}=linePoint(line,9,-Math.min(line.width-.35,6.25));
    const post=pole.clone();
    post.rotation.y=-line.yaw+.18;
    post.position.set(x,world.surface(x,z)+.77,z);
    face.position.set(0,.84,.062);
    post.add(face);group.add(post);
  }
}

// Each triangular panel slopes to a short flexible stub on the racing side.
// Both poles seat independently on the banking. Batch the cloth and spars.
function gates(world,group){
  const vertices=[],colors=[],poles=[];
  const white=new T.Color(0xfafcff);
  for(const piste of world.parks){
    for(const [i,{along,across}] of crossGates(piste).entries()){
      const tint=new T.Color(i%2?0x0061df:0xf12c16), side=Math.sign(across);
      const {x,z,yaw}=parkPoint(piste,along,across);
      const c=Math.cos(yaw),s=Math.sin(yaw);
      const height=u=>world.surface(x+c*side*u,z+s*side*u);
      const lo=height(0), hi=height(1.55);
      poles.push([x,lo,z,.5,tint],[x+c*side*1.55,hi,z+s*side*1.55,1.72,tint]);
      const corner=(u,v,color)=>{
        const sag=.07*Math.sin(Math.PI*u);
        vertices.push(x+1.55*c*side*u-s*sag,lo+(hi-lo)*u+.17+(.21+1.23*u)*v-sag,z+1.55*s*side*u+c*sag);
        colors.push(color.r,color.g,color.b);
      };
      const stops=[0,.28,.55,.63,.67,.71,.75,.79,1];
      for(let j=1;j<stops.length;j++){
        const a=stops[j-1],b=stops[j],color=j===4||j===6?white:tint;
        corner(a,0,color);corner(b,0,color);corner(a,1,color);
        corner(b,0,color);corner(b,1,color);corner(a,1,color);
      }
    }
  }
  if(!poles.length)return;
  const cloth=new T.BufferGeometry();
  cloth.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  cloth.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  cloth.computeVertexNormals();
  const polesMesh=new T.InstancedMesh(new T.CylinderGeometry(.024,.031,1,6),new T.MeshLambertMaterial(),poles.length);
  const matrix=new T.Matrix4();
  poles.forEach(([x,y,z,h,tint],i)=>{
    polesMesh.setMatrixAt(i,matrix.makeScale(1,h+.25,1).setPosition(x,y+(h-.25)/2,z));
    polesMesh.setColorAt(i,tint);
  });
  group.add(polesMesh,new T.Mesh(cloth,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})));
}

export function parkSigns(world,scene){
  const group=new T.Group();
  for(const piste of world.parks){
    const way=piste.sources?.[0];
    if(way==='way/367871544')group.add(spark(world,piste));
    if(way==='way/56681499')group.add(alpha(world,piste));
  }
  lineSigns(world,group);
  gates(world,group);
  group.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
  scene.add(group);
  return group;
}
