import * as T from './vendor/three.module.js';
import { colors } from './atlas.js';
import { signposts } from './signposts.js';

const navy='#092439',white='#fffcf2';
function lettering(c,text,x,y,size,width,align='left',font='Anton'){
  c.textAlign=align;
  c.font=(font==='Barlow'?'800 ':'')+size+'px '+font+', sans-serif';
  c.fillText(text,x,y,width);
}
function circle(c,x,y,r,color){
  c.fillStyle=color;
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
}
function arrow(c,x,y,angle){
  c.save();
  c.translate(x,y);
  c.rotate(angle);
  c.strokeStyle=white;c.lineWidth=19;c.lineJoin='round';
  c.beginPath();c.moveTo(0,55);c.lineTo(0,-51);c.moveTo(-48,-4);c.lineTo(0,-53);c.lineTo(48,-4);c.stroke();
  c.restore();
}
function plate(c,y,height,color){
  c.fillStyle=white;c.beginPath();c.roundRect(2,y+2,1020,height-4,9);c.fill();
  c.fillStyle=color;c.beginPath();c.roundRect(9,y+9,1006,height-18,6);c.fill();
  for(const x of [24,1000])for(const v of [y+24,y+height-24]){
    circle(c,x,v,6,'#15263380');circle(c,x,v-2,4,'#cbd2d6');
  }
}
function paint(c,s,resort,altitude){
  const h=c.canvas.height;
  c.textBaseline='middle';
  if(s.kind==='disc'){
    const color=colors[s.piste.level];
    circle(c,192,192,192,white);
    circle(c,192,192,181,color);
    c.fillStyle=white;
    lettering(c,s.piste.name.toUpperCase(),192,95,51,277,'center');
    lettering(c,s.number,192,212,155,240,'center');
    lettering(c,'SIM',192,320,26,105,'center','Barlow');
    for(const x of [38,346])circle(c,x,192,5,'#dfecf0');
  }else if(s.kind==='crossing'){
    c.fillStyle='#ffae18';c.fillRect(0,0,1024,h);
    c.fillStyle='#191e22';
    for(let i=0;i<1050;i+=66)for(const y of [0,h-24]){
      c.beginPath();c.moveTo(i,y);c.lineTo(i+33,y);c.lineTo(i+13,y+24);c.lineTo(i-20,y+24);c.fill();
    }
    c.lineJoin='round';c.lineWidth=17;c.strokeStyle='#191e22';
    c.beginPath();c.moveTo(151,57);c.lineTo(274,273);c.lineTo(28,273);c.closePath();c.stroke();
    c.beginPath();c.moveTo(106,159);c.lineTo(196,244);c.moveTo(196,159);c.lineTo(106,244);c.stroke();
    lettering(c,'CROISEMENT',308,121,125,675);
    lettering(c,'RALENTIR   /   SLOW',312,240,65,667,'left','Barlow');
  }else if(s.kind==='gate'){
    plate(c,0,h,navy);
    c.fillStyle='#116ec3';c.fillRect(36,28,186,h-56);
    c.fillStyle=white;
    lettering(c,s.code,129,h/2,58,161,'center');
    lettering(c,'ACCÈS    /    '+resort,260,55,39,700,'left','Barlow');
    lettering(c,s.lift.name.toUpperCase(),257,150,107,715);
  }else{
    c.fillStyle=navy;c.fillRect(0,0,1024,94);
    c.fillStyle=white;
    lettering(c,resort,31,49,56,636);
    lettering(c,altitude+' m',990,50,54,300,'right','Barlow');
    s.rows.forEach(({piste,arrow:angle,destination},i)=>{
      const y=98+i*190,left=angle<0;
      plate(c,y,187,colors[piste.level]);
      c.fillStyle=white;
      const x=left?197:51;
      lettering(c,piste.name.toUpperCase(),x,y+(destination?73:96),destination?92:114,776);
      if(destination)lettering(c,destination,x+2,y+146,47,764,'left','Barlow');
      arrow(c,left?98:926,y+94,angle);
    });
  }
  // Narrow sheen along the rolled metal lip.
  const wash=c.createLinearGradient(0,0,0,h);
  wash.addColorStop(0,'#ffffff2b');wash.addColorStop(.28,'#ffffff00');wash.addColorStop(1,'#00173218');
  c.fillStyle=wash;c.fillRect(0,0,c.canvas.width,h);
}

// Four metres of net, with a little slack between the poles.
function netting(){
  const c=document.createElement('canvas');
  c.width=512;c.height=128;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#ff420e';
  for(let i=0;i<512;i+=12)ctx.fillRect(i,0,2,128);
  for(let i=0;i<128;i+=12)ctx.fillRect(0,i,512,2);
  ctx.fillRect(0,0,512,8);ctx.fillRect(0,122,512,6);
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  const geo=new T.PlaneGeometry(4,1,8);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++)p.setY(i,p.getY(i)-.12*(1-(p.getX(i)/2)**2));
  return [geo,new T.MeshBasicMaterial({map,side:T.DoubleSide,alphaTest:.35})];
}

// One draw per visible printed face. Shafts, crash pads, readers and backs
// share geometry and instance buffers across all nearby junctions.
export function signView(world,scene){
  const entries=signposts(world);
  const metal=new T.MeshStandardMaterial({roughness:.65,metalness:.18});
  const shapes=[[new T.BoxGeometry(),metal],[new T.CylinderGeometry(.5,.5,1,10),metal],netting()];
  const batches=shapes.map(([g,material])=>{
    const mesh=new T.InstancedMesh(g,material,entries.length*2);
    mesh.castShadow=true;mesh.frustumCulled=false;
    scene.add(mesh);return mesh;
  });
  const matrix=new T.Matrix4(),scale=new T.Vector3(),color=new T.Color(),local=new T.Matrix4();
  const live=new Map();
  function show(s){
    const {x,z,yaw,kind}=s,disc=kind==='disc',fork=kind==='fork',gate=kind==='gate';
    const width=disc?1.13:fork?4.7:gate?5.15:3.26;
    const c=document.createElement('canvas');
    c.width=disc?384:1024;c.height=disc?384:fork?98+s.rows.length*190:gate?230:335;
    const h=width*c.height/c.width;
    const y=world.surface(x,z);
    const elevation=u=>world.surface(x+u*Math.cos(yaw),z+u*Math.sin(yaw))-y;
    const rise=disc?0:Math.max(0,elevation(width/2),elevation(-width/2));
    const bottom=disc?1.5:gate?2.54+rise:(fork?1.56:1.04)+Math.max(0,rise-.48);
    paint(c.getContext('2d'),s,world.name.toUpperCase(),Math.round(y));
    const map=new T.CanvasTexture(c);
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    const panel=new T.Mesh(disc?new T.CircleGeometry(width/2,36):new T.PlaneGeometry(width,h),
      new T.MeshBasicMaterial({map}));
    panel.position.set(x,y+bottom+h/2,z);
    panel.rotation.y=-yaw;
    panel.translateZ(.079);
    scene.add(panel);
    const parts=[];
    const block=(a,b,d,w,v,t,paint,cylinder=false)=>parts.push([a,b,d,w,v,t,paint,cylinder]);
    if(disc)block(0,bottom+h/2,0,width,width,.11,0x8996a3,2);
    else{
      block(0,bottom+h/2,0,width+.046,h+.05,.15,0x394857);
      block(0,bottom+h+.045,0,width+.08,.068,.2,0xe8f2f7);
    }
    for(const side of disc?[0]:[-1,1]){
      const u=side*width*(gate?.414:.34);
      const base=elevation(u);
      const height=bottom+h-.12;
      const size=disc?.084:gate?.22:.155;
      block(u,(height+base-.56)/2,-.12,size,height-base+.56,size,disc?colors[s.piste.level]:0x737e85,true);
      if(disc)continue;
      block(u,base+.5,-.12,.36,1.66,.36,gate?0x0d5792:0xec5114,true);
      block(u,base+1.17,-.12,.37,.09,.37,0xf0f1eb,true);
      if(gate){
        block(u-side*.19,base+1.25,0,.37,.55,.44,0x172738);
        block(u-side*.19,base+1.31,.23,.26,.12,.02,0xffbb29);
        block(u-side*.42,base+.89,.08,.56,.056,.056,0xb6bfc7);
      }
    }
    const nets=[];
    let prev;
    for(const [u,v] of s.net||[]){
      const a=(u-x)*Math.cos(yaw)+(v-z)*Math.sin(yaw),d=(v-z)*Math.cos(yaw)-(u-x)*Math.sin(yaw);
      const h=world.surface(u,v);
      block(a,h-y+.55,d,.084,1.94,.084,0xff4611,true);
      if(prev){
        const [px,py,pz]=prev,dx=(u-px)/4,dz=(v-pz)/4;
        // Shear the mesh along the slope and keep the posts vertical.
        nets.push(new T.Matrix4().set(dx,0,-dz,(u+px)/2,(h-py)/4,1,0,(h+py)/2+.85,dz,0,dx,(v+pz)/2,0,0,0,1));
      }
      prev=[u,h,v];
    }
    return {panel,parts,y,nets};
  }
  function update(x,z){
    for(const mesh of batches)mesh.count=0;
    for(const s of entries){
      const d=(s.x-x)**2+(s.z-z)**2;
      if(d>(s.kind==='disc'?100:165)**2){
        const old=live.get(s);
        if(old)old.panel.visible=false;
        continue;
      }
      if(!live.has(s))live.set(s,show(s));
      const {panel,parts,y,nets}=live.get(s);
      panel.visible=true;
      for(const m of nets)batches[2].setMatrixAt(batches[2].count++,m);
      local.makeRotationY(-s.yaw).setPosition(s.x,y,s.z);
      for(const [a,b,c,w,h,t,paint,cylinder] of parts){
        const mesh=batches[+!!cylinder];
        matrix.makeTranslation(a,b,c).scale(scale.set(w,h,t));
        if(cylinder===2)matrix.multiply(discRotation);
        mesh.setMatrixAt(mesh.count,matrix.premultiply(local));
        mesh.setColorAt(mesh.count++,color.set(paint));
      }
    }
    for(const mesh of batches)if(mesh.count){
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.instanceMatrix.needsUpdate=true;
    }
    for(const [s,{panel}] of live)if((s.x-x)**2+(s.z-z)**2>(s.kind==='disc'?125:190)**2){
      scene.remove(panel);panel.geometry.dispose();panel.material.map.dispose();panel.material.dispose();
      live.delete(s);
    }
  }
  // Keep the old edge poles from growing through the new panels. This
  // lookup is used only while placing poles at resort load.
  const taken=new Set();
  for(const s of entries){
    const r=s.kind==='disc'?1:3;
    for(let i=Math.floor(s.x-r);i<=s.x+r;i++)for(let j=Math.floor(s.z-r);j<=s.z+r;j++)taken.add(i+20000*j);
  }
  update.occupied=(x,z)=>taken.has(Math.floor(x)+20000*Math.floor(z));
  return update;
}
const discRotation=new T.Matrix4().makeRotationX(Math.PI/2);
