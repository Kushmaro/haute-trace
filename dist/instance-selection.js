import * as T from './vendor/three.module.js';

// The landscape may stay put while the camera turns. Keep the original LOD
// batch so drawing a subset never loses an off-screen tree or its shadow.
function selection(mesh) {
  const geo=mesh.geometry, casts=mesh.castShadow;
  if(!geo.boundingSphere)geo.computeBoundingSphere();
  const mat=new T.Matrix4(),sphere=new T.Sphere();
  let slots=0,count=0,matrices,tints,bounds,origin,common,eye,light;
  let main=0,depth=0,dirty=false;
  if(casts){
    mesh.onBeforeShadow=()=>{mesh.count=depth;};
    mesh.onAfterShadow=()=>{mesh.count=main;};
  }
  function capture(){
    count=main=depth=mesh.count;
    mesh.castShadow=casts;
    if(!count)return;
    if(count>slots){
      slots=2**Math.ceil(Math.log2(count));
      matrices=new Float32Array(16*slots);
      if(mesh.instanceColor)tints=new Float32Array(3*slots);
      bounds=new Float32Array(4*slots);
      origin=new Uint16Array(slots);
      common=new Uint16Array(slots);
      eye=new Uint16Array(slots);
      light=new Uint16Array(slots);
    }
    matrices.set(mesh.instanceMatrix.array.subarray(0,count*16));
    if(tints)tints.set(mesh.instanceColor.array.subarray(0,count*3));
    for(let i=0;i<count;i++){
      mat.fromArray(matrices,16*i);
      sphere.copy(geo.boundingSphere).applyMatrix4(mat);
      sphere.center.toArray(bounds,i*4);
      bounds[i*4+3]=sphere.radius+.02;
    }
    dirty=true;
  }
  function draw(view,sun) {
    if(!count)return;
    let both=0,camera=0,shadow=0;
    for(let i=0;i<count;i++){
      sphere.center.fromArray(bounds,i*4);
      sphere.radius=bounds[i*4+3];
      const a=view.intersectsSphere(sphere),b=casts&&sun.intersectsSphere(sphere);
      if(a&&b)common[both++]=i;
      else if(a)eye[camera++]=i;
      else if(b)light[shadow++]=i;
    }
    // A single uploaded instance buffer serves both passes. Draw the common
    // prefix plus the smaller exclusive set first, the union in the other pass.
    const short=shadow<camera, total=both+camera+shadow;
    main=short?total:both+camera;
    depth=short?both+shadow:total;
    mesh.visible=total>0;
    mesh.count=main;
    mesh.castShadow=casts&&depth>0;
    const second=short?light:eye,third=short?eye:light;
    const cut=both+Math.min(camera,shadow);
    let lo=total,hi=0;
    for(let i=0;i<total;i++){
      const src=i<both?common[i]:i<cut?second[i-both]:third[i-cut];
      if(!dirty&&origin[i]===src+1)continue;
      lo=Math.min(lo,i);hi=i+1;origin[i]=src+1;
      for(let j=0;j<16;j++)mesh.instanceMatrix.array[16*i+j]=matrices[16*src+j];
      if(tints)for(let j=0;j<3;j++)mesh.instanceColor.array[3*i+j]=tints[3*src+j];
    }
    if(dirty)origin.fill(0,total,count);
    dirty=false;
    if(hi>lo){
      upload(mesh.instanceMatrix,lo,hi);
      if(tints)upload(mesh.instanceColor,lo,hi);
    }
  }
  return {capture,draw};
}
function upload(a,lo,hi){
  a.clearUpdateRanges();
  a.addUpdateRange(lo*a.itemSize,(hi-lo)*a.itemSize);
  a.needsUpdate=true;
}

// Scene.onBeforeRender runs after camera and light transforms and before
// Three builds either pass. The same compact list survives both draws.
export function instanceSelection(){
  const batches=new Map(),pv=new T.Matrix4(),view=new T.Frustum();
  function capture(mesh){
    if(!batches.has(mesh)){
      const g=mesh.geometry;
      // Leave four-triangle tree cards alone and preserve transparency order.
      if(!mesh.count||(g.index?.count||g.attributes.position.count)<=24)return;
      if(Array.isArray(mesh.material)?mesh.material.some(m=>m.transparent):mesh.material.transparent)return;
      batches.set(mesh,selection(mesh));
    }
    batches.get(mesh).capture();
  }
  function draw(camera,sun){
    view.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    sun.shadow.updateMatrices(sun);
    const shadow=sun.shadow.getFrustum();
    for(const batch of batches.values())batch.draw(view,shadow);
  }
  return {capture,draw};
}
