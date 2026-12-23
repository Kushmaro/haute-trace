import * as T from './vendor/three.module.js';
import { makeScenery } from './scenery.js';
import { kit, model } from './kit.js';
import { rampHeight, randomSeed } from './course.js';
import { alpineSnow } from './alpine.js';

const red = '#ed3215', blue = '#0355c7', navy = '#092749';
const light = '#fffcf0';

function texture(w,h,draw) {
  const canvas = document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  draw(canvas.getContext('2d'));
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

export function snowMaterial() {
  const map = texture(512,512,ctx=>{
    const rand = randomSeed(15);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0,0,512,512);
    for(let i=0;i<512;i+=5) {
      ctx.fillStyle='rgba(78,128,178,.075)';
      ctx.fillRect(i,0,1.3,512);
    }
    for(let i=0;i<15500;i++){
      ctx.fillStyle='rgba(48,85,130,'+rand()*.16+')';
      ctx.fillRect(rand()*512,rand()*512,.6+rand()*1.25,rand()**3*9+.5);
    }
  });
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.anisotropy=4;
  return new T.MeshLambertMaterial({map, vertexColors:true});
}

function terrain(c,start,material) {
  const verts=[],colors=[],index=[],uv=[],piste=[];
  const color=new T.Color(), track=new T.Color(0xf7fbff), bank=new T.Color(0xb9d7f0);
  const cols = 90;
  for(let i=0;i<=60;i++){
    const s=start+i*2;
    for(let j=0;j<=cols;j++){
      const side=j-cols/2;
      const d=side*1.35+Math.sign(side)*Math.max(0,Math.abs(side)-23)**2*.18;
      const x=c.center(s)+d;
      verts.push(x,c.ground(x,s),-s);
      let h=Math.abs(d)-c.width;
      const mix=h>=0?.23+.17*Math.sin(x*.31+s*.067)+.13*Math.cos(s*.26)+.2*Math.min(1,h/40)
        :.11+.065*Math.sin(x*.71-s*.086)+.04*Math.sin(s*.37)+.15*(Math.abs(d)%7<1?1:0);
      color.copy(track).lerp(bank, mix);
      colors.push(color.r,color.g,color.b);
      uv.push(d/15,s/15);
      piste.push(d,s,T.MathUtils.smoothstep(-h,-2,3),0);
      const n=i*(cols+1)+j;
      if(i && j) index.push(n-cols-2,n-cols-1,n-1,n-1,n-cols-1,n);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('piste',new T.Float32BufferAttribute(piste,4));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new T.Mesh(geo,material);
  mesh.receiveShadow = true;
  return mesh;
}

function batch(group,geometry,material,items,shadows=true) {
  const mesh = new T.InstancedMesh(geometry,material,items.length);
  const item = new T.Object3D();
  items.forEach(([x,y,z,w,h,d,yaw=0,pitch=0,roll=0,color],i)=>{
    item.position.set(x,y,z);
    item.rotation.set(pitch,yaw,roll);
    item.scale.set(w,h,d);
    item.updateMatrix();
    mesh.setMatrixAt(i,item.matrix);
    if(color) mesh.setColorAt(i,new T.Color(color));
  });
  mesh.castShadow=shadows;
  mesh.receiveShadow=true;
  group.add(mesh);
  return mesh;
}

function kicker(c,r,group,boxes) {
  const vertices=[],colors=[];
  const face=(v,color)=>{
    const col=new T.Color(color);
    for (const n of [0,1,2,2,3,0]) {
      vertices.push(...v[n]);
      colors.push(col.r,col.g,col.b);
    }
  };
  const at=(d,s,up=true)=>{
    const x=r.x+d;
    return [x,c.ground(x,s)+(up?rampHeight(r,x,s)+.06:-.3),-s];
  };
  for(let i=0; i<10; i++) {
    const s=r.s-10+i;
    for(let d=-4.4;d<4;d+=2.2)
      face([at(d,s),at(d+2.2,s),at(d+2.2,s+1),at(d,s+1)],i===9?'#ffbd23':'#9ddaff');
    for(let d of [-4.4,4.4])
      face([at(d,s),at(d,s+1),at(d,s+1,false),at(d,s,false)],navy);
  }
  face([at(-4.4,r.s),at(4.4,r.s),at(4.4,r.s,false),at(-4.4,r.s,false)],navy);
  for(let offset of [2.4, 5.2]) for(let side of [-1,1]){
    let v=[[0,0],[2.65*side,1.5],[2.65*side,2.4],[0,.9]].map(([d,z])=>at(d,r.s-z-offset));
    v.forEach(p=>p[1]+=.09);
    face(v,navy);
  }
  for(let side of [-1,1]) {
    const [x,y,z]=at(side*4.4,r.s);
    boxes.push([x,y-1,z,.17,4.2,.17,0,0,0,'#ffb20e']);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  group.add(new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})));
}

function finish(c,group,boxes) {
  const y=c.base(c.length), x=c.center(c.length), z=-c.length;
  for(let side of [-1,1]){
    boxes.push([x+side*15,y+2,z,1.1,9,1.1,0,0,0,navy]);
    boxes.push([x+side*15,y+1,z,1.6,3,1.6,0,0,0,red]);
  }
  const map=texture(2048,200,ctx=>{
    ctx.fillStyle=navy;
    ctx.fillRect(0,0,2048,200);
    ctx.fillStyle=light;
    ctx.textAlign='center';
    ctx.font='146px Anton, sans-serif';
    ctx.fillText('FINISH',1024,164);
    for(let i=0;i<40;i++) if(i<14 || i>=26) for(let j=0;j<4;j++)
      if((i+j)%2===0) ctx.fillRect(i*51.2,j*50,51.2,50);
  });
  const sign=new T.Mesh(new T.PlaneGeometry(31,3),new T.MeshBasicMaterial({map}));
  sign.position.set(x,y+5.6,z+.57);
  group.add(sign);
}

function buildLift(c,models,material,parent) {
  const towers=[],cabins=[],lines=[];
  const side=c.forest?-1:1;
  for(let s=-45;s<c.length+150;s+=78){
    const x=c.center(s)+side*(c.width+9);
    towers.push([x,c.ground(x,s),-s,1,1,1]);
  }
  const look=name=>kit.ready?model(name):{geometry:models[name],material};
  const pylon=look('pylon'), cabin=look('gondola');
  batch(parent,pylon.geometry,pylon.material,towers);
  function hook(t,lane) {
    const i=Math.min(Math.floor(t),towers.length-2), f=t-i, a=towers[i], b=towers[i+1];
    return [a[0]+(b[0]-a[0])*f+lane*3, a[1]+(b[1]-a[1])*f+11-4*f*(1-f), a[2]+(b[2]-a[2])*f];
  }
  for(let lane of [-1,1]) for(let i=0;i<towers.length-1;i++){
    for(let j=0;j<8;j++) lines.push(...hook(i+j/8,lane), ...hook(i+(j+1)/8,lane));
    cabins.push({lane, t:i+(lane===1?.59:.16)});
  }
  const cables=new T.BufferGeometry();
  cables.setAttribute('position',new T.Float32BufferAttribute(lines,3));
  parent.add(new T.LineSegments(cables,new T.LineBasicMaterial({color:navy})));
  const cars=new T.InstancedMesh(cabin.geometry,cabin.material,cabins.length);
  cars.frustumCulled=false;
  cars.castShadow=true;
  parent.add(cars);
  const matrix=new T.Matrix4();
  return time=>{
    const n=towers.length-1;
    cabins.forEach(({lane,t},i)=>{
      const u=((t+lane*time*.073)%n+n)%n;
      const [x,y,z]=hook(u,lane);
      cars.setMatrixAt(i,matrix.makeTranslation(x,y,z));
    });
    cars.instanceMatrix.needsUpdate=true;
  };
}

export function buildMountain(c,parent,noise) {
  const snow=noise?alpineSnow(noise):snowMaterial();
  const models=makeScenery();
  const modelMat=new T.MeshLambertMaterial({vertexColors:true});
  const plain=new T.MeshLambertMaterial();
  const cube=new T.BoxGeometry();
  const chunks=[];
  for(let start=-30;start<c.length+180;start+=120){
    const group=new T.Group();
    group.add(terrain(c,start,snow));
    const boxes=[], objects={};
    const inside = item=>item.s>=start && item.s<start+120;
    for(let o of c.objects.filter(inside)) {
      const {x,s,scale,rot,kind}=o;
      (objects[kind] ||= []).push([x,c.ground(x,s)-.12,-s,scale,scale,scale,rot]);
    }
    const detail=[];
    for(const [kind,items] of Object.entries(objects)) {
      if(!kit.ready){batch(group,models[kind],modelMat,items);continue;}
      const name=kind==='rock'?'rock_a':kind;
      for(const level of ['','_lod1']){
        const {geometry,material}=model(name+level);
        detail.push({mesh:batch(group,geometry,material,items),near:!level});
      }
    }
    for(let s=start;s<start+120 && s<c.length;s+=24) for(let side of [-1,1]) {
      const x=c.center(s)+side*c.width, y=c.ground(x,s);
      boxes.push([x,y+.65,-s,.12,2,.12,0,0,0,navy],[x,y+1.53,-s,.15,.46,.15,0,0,0,red]);
    }
    c.gates.forEach((g,i)=>{
      if(!inside(g)) return;
      const color=i%2 ? blue:red;
      for(let side of [-1,1]){
        const x=g.x+side*c.gateWidth, y=c.ground(x,g.s), z=-g.s;
        boxes.push([x,y+1.3,z,.14,3.55,.14,0,0,0,color],
          [x+side*.82,y+2.27,z,1.62,1.25,.075,0,0,0,color],
          [x+side*1.6,y+1.25,z,.075,3.46,.075,0,0,0,color],
          [x,y+.27,z,.2,1.1,.2,0,0,0,color]);
        for(let k=0;k<3;k++) boxes.push([x+side*(.5+k*.32),y+2.27,z+.055,.16,.68,.02,0,0,-.35,light]);
      }
    });
    c.ramps.filter(inside).forEach(r=>kicker(c,r,group,boxes));
    if(inside({s:c.length})) finish(c,group,boxes);
    if(boxes.length) batch(group,cube,plain,boxes);
    chunks.push({start,group,detail});
    parent.add(group);
  }
  const updateLift=buildLift(c,models,modelMat,parent);
  return (s,time)=>{
    for(let chunk of chunks) {
      chunk.group.visible = s>chunk.start-320 && s<chunk.start+151;
      for(const {mesh,near} of chunk.detail) mesh.visible = near===(s>chunk.start-45);
    }
    updateLift(time);
  };
}
