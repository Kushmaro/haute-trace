import * as T from './vendor/three.module.js';

// Perce-Neige cab view. The camera rides in train coordinates and repeating
// details pass the windscreen, independent of the surface relief overhead.
export function createTunnel(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.05,110);
  scene.background=new T.Color(0x07121d);
  scene.fog=new T.FogExp2(scene.background,.032);
  const headlight=new T.PointLight(0xfff0cc,53,28);
  headlight.position.set(0,.35,-5);
  scene.add(camera,headlight,new T.AmbientLight(0xbcdcff,1.05));
  const lit=color=>new T.MeshLambertMaterial({color});
  const flat=color=>new T.MeshBasicMaterial({color});
  const shell=new T.Mesh(new T.CylinderGeometry(2.42,2.42,108,36,1,true),
    new T.MeshLambertMaterial({side:T.BackSide,color:0x677886}));
  shell.rotation.x=Math.PI/2;
  shell.position.z=-51;
  scene.add(shell);

  const bands=[];
  function repeat(geometry,material,x,y,spacing){
    const mesh=new T.InstancedMesh(geometry,material,Math.ceil(100/spacing)+1);
    for(let i=0;i<mesh.count;i++)mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,-i*spacing));
    bands.push({mesh,spacing});
    scene.add(mesh);
  }
  const box=(w,h,d)=>new T.BoxGeometry(w,h,d);
  function beam(parent,material,x,y,z,w,h,d){
    const part=new T.Mesh(box(w,h,d),material);
    part.position.set(x,y,z);
    parent.add(part);
    return part;
  }
  const steel=lit(0xa6bac4),iron=lit(0x283642),stripe=lit(0xe19129);
  repeat(new T.TorusGeometry(2.36,.063,5,32),iron,0,0,4);
  repeat(box(2.55,.14,.24),iron,0,-1.62,1.2);
  beam(scene,lit(0x49505b),0,-1.8,-49,3.55,.25,102);
  beam(scene,iron,0,-1.44,-49,.064,.068,102);
  for(const s of [-1,1]){
    beam(scene,steel,.8*s,-1.49,-49,.12,.15,102);
    beam(scene,iron,2.23*s,-.6,-49,.1,.26,102);
    beam(scene,stripe,2.17*s,-.55,-49,.025,.052,102);
    repeat(box(.1,.45,.12),steel,2.19*s,-.6,4);
    repeat(box(.15,.16,3),flat(0xffefd0),2.02*s,1.02,22);
    repeat(box(.12,.2,.26),flat(0x72ccff),1.48*s,-1.51,8);
  }
  // Keep the sill and window pillars just inside the edges on narrow screens.
  const cab=new T.Group();
  camera.add(cab);
  const rubber=flat(0x111d29),yellow=flat(0xf5ae26);
  for(const s of [-1,1]){
    beam(cab,rubber,.686*s,0,-1,.115,1.55,.08).rotation.z=.055*s;
    beam(cab,yellow,.66*s,0,-.96,.032,1.55,.035).rotation.z=.055*s;
  }
  beam(cab,rubber,0,.735,-1,1.5,.18,.09);
  beam(cab,rubber,0,-.677,-1,1.5,.21,.24);
  beam(cab,yellow,0,-.562,-.964,1.5,.025,.1);
  beam(cab,flat(0x2f4554),0,-.543,-.866,.65,.1,.12);
  for(let i=0;i<11;i++)beam(cab,flat(i<8?0x64d4ce:0x49616c),i*.044-.218,-.524,-.802,.033,.014,.01);
  return {scene,camera,update(t,aspect){
    const distance=t*3507;
    for(const {mesh,spacing} of bands)mesh.position.z=distance%spacing;
    camera.aspect=aspect;
    camera.updateProjectionMatrix();
    cab.scale.x=aspect;
    camera.position.y=.006*Math.sin(distance*.37);
    camera.rotation.y=.035*Math.sin(t*Math.PI*4);
  }};
}
