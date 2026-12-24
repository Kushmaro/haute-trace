import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from '../dist/vendor/three.module.js';
import { atmosphere, alpineSnow } from '../dist/alpine.js';
import { cloudShadow, cloudVolume } from '../dist/atmosphere.js';
import { facadeGeometry, villageMaterial } from '../dist/facade.js';
import { createLandscape, snowShade } from '../dist/landscape.js';
import { makeScenery } from '../dist/scenery.js';
import { kit, readGLB, release } from '../dist/kit.js';

test('the 3D cloud field tiles in all directions without regenerating voxels on resort changes',()=>{
  const first=cloudVolume(),other=cloudVolume();
  assert.notEqual(first,other);
  const {data,width,height,depth}=first.image;
  assert.equal(data,other.image.data);
  assert.equal(data.length,width*height*depth);
  assert.ok(data.some(v=>v>240)&&data.some(v=>v<20));
  for(const key of ['wrapS','wrapT','wrapR'])assert.equal(first[key],T.RepeatWrapping);
  for(const stride of [1,width,width*height]){
    let delta=0;
    for(let i=0;i<data.length;i++)if(Math.floor(i/stride)%width===0){
      delta+=Math.abs(data[i]-data[i+(width-1)*stride]);
    }
    assert.ok(delta/(width*width)<24);
  }
  first.dispose();other.dispose();
});

for(const [name,light,evening] of [
  ['day',new T.Vector3(-64,34,-32),false],
  ['sunset',new T.Vector3(22,8.6,-88),true]
]){
  test(name+' · cloud shadows travel with the wind, project along the sun and retrace through rewind',()=>{
    let clear=false,partial=false,covered=false,moved=false;
    for(const z of [-3800,-1800,1800,3800])for(let x=-6000;x<6000;x+=79){
      const sample=(t,dx=0,dz=0,d=0)=>cloudShadow(x+dx+light.x*d,2356+light.y*d,z+dz+light.z*d,t,light);
      const start=sample(0);
      assert.ok(start>=0&&start<=.72);
      if(!start)clear=true;
      else if(start===.72)covered=true;
      else partial=true;
      if(Math.abs(sample(32)-start)>.35)moved=true;
      assert.ok(Math.abs(start-sample(0,0,0,27))<1e-10);
      assert.ok(Math.abs(start-sample(15,180,63))<1e-10);
      assert.equal(sample(0),start);
    }
    assert.ok(clear&&partial&&covered&&moved);
  });

  test(name+' · snow, sky and chalet walls see the same cloud field and clock',()=>{
    const scene=new T.Scene();
    scene.fog=new T.FogExp2(0x99bce0,.00009);
    const noise=atmosphere(scene,light,evening);
    const sky=scene.children[0].material.uniforms;
    let closed=0;
    sky.cloudCells.value.addEventListener('dispose',()=>closed++);
    const source=new T.MeshStandardMaterial();
    for(const material of [alpineSnow(noise,{}),villageMaterial(source,evening,noise)]){
      const shader={uniforms:{},vertexShader:'',fragmentShader:''};
      material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.grain.value,noise);
      assert.equal(shader.uniforms.elapsed,sky.elapsed);
      assert.equal(shader.uniforms.sundown.value,Number(evening));
      assert.ok(shader.uniforms.skySun.value.distanceTo(light.clone().normalize())<1e-10);
      material.dispose();
    }
    scene.children[0].geometry.dispose();
    scene.children[0].material.dispose();
    source.dispose();
    noise.dispose();
    assert.equal(closed,1);
  });
}

test('distant chalet and apartment batches keep ridge cover, moving clouds and snow bounce without an atlas',()=>{
  const scene=new T.Scene(),light=new T.Vector3(-64,34,-32);
  scene.fog=new T.FogExp2(0x99bce0,.00009);
  const noise=atmosphere(scene,light,false),shade=snowShade(light);
  const houses=[8,16].map(w=>({x:700,z:w,w,d:6,height:10,c:1,s:0,radius:12}));
  const world={houses,ground:()=>1800};
  const update=createLandscape(world,scene,makeScenery(),shade,(_x,_z,y)=>y===1800?.75:.25,noise);
  const batches=x=>{
    update({x,z:0});
    return scene.children.filter(m=>m.isInstancedMesh&&m.count);
  };
  const middle=batches(300),far=batches(0);
  assert.equal(middle.length,2);
  assert.equal(far.length,2);
  assert.ok(far.every(mesh=>!middle.includes(mesh)));
  for(const mesh of [...middle,...far]){
    assert.deepEqual([...mesh.instanceColor.array.slice(0,2)],[.75,.25]);
    const shader={...T.ShaderLib.lambert,uniforms:{}};
    mesh.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.elapsed,noise.userData.elapsed);
    assert.match(shader.fragmentShader,/cloudShadow\(point\)/);
    assert.match(shader.fragmentShader,/snow\*bounce/);
    assert.doesNotMatch(shader.fragmentShader,/vMapUv/);
  }
  release(scene);
  noise.dispose();
  shade.map.dispose();
});

test('mapped stone footings follow the snowline along a sloping facade',()=>{
  const house={x:0,z:0,height:13,rings:[[[-9,-6],[9,-6],[9,6],[-9,6]]]};
  const world={id:'tignes',ground:x=>1800+.15*x};
  const geometry=facadeGeometry(world,[house]);
  const {color,position,uv}=geometry.attributes;
  const rows=new Map();
  for(let i=0;i<position.count;i++){
    const tile=Math.floor(uv.getX(i)*4)+4*Math.floor((1-uv.getY(i))*4);
    if(tile!==2)continue;
    const y=position.getY(i), row=rows.get(y)||[];
    row.push([position.getX(i),color.getX(i)]);
    rows.set(y,row);
  }
  // The uphill end of a shared stone course sits deeper in the snow.
  assert.ok([...rows.values()].some(row=>
    row.find(([x])=>x===-9)?.[1]>row.find(([x])=>x===9)?.[1]+.1));
  geometry.dispose();
});

test('stone contact interpolates to the surveyed snowline on both village meshes',()=>{
  const house={x:0,z:0,height:13,rings:[[[-9,-6],[9,-6],[9,6],[-9,6]]]};
  const world={id:'tignes',ground:(x,z)=>1800+.15*x+.07*z};
  for(const far of [false,true]){
    const geometry=facadeGeometry(world,[house],far,()=>.6);
    const {position,uv,ridge}=geometry.attributes;
    let underground=false,exposed=false;
    for(let i=0;i<position.count;i++){
      const tile=Math.floor(uv.getX(i)*4)+4*Math.floor((1-uv.getY(i))*4);
      if(tile!==2)continue;
      const height=position.getY(i)-world.ground(position.getX(i),position.getZ(i));
      const clearance=(ridge.getY(i)*255-128)*.25;
      assert.ok(Math.abs(clearance-height)<.126);
      assert.equal(ridge.getX(i),.6);
      if(clearance<0)underground=true;
      if(clearance>1.3)exposed=true;
    }
    assert.ok(underground&&exposed);
    geometry.dispose();
  }
});

test('far crags shed snow on steep walls and shield direct sunlight on back slopes',t=>{
  const saved={...kit},meshes={},materials={};
  t.after(()=>Object.assign(kit,saved));
  for(const name of ['rocks','trees','buildings']){
    const file=readFileSync(new URL('../dist/models/'+name+'.glb',import.meta.url));
    Object.assign(meshes,readGLB(file.buffer.slice(file.byteOffset,file.byteOffset+file.length)).meshes);
  }
  for(const mesh of Object.values(meshes))for(const m of mesh.materials)materials[m]??=new T.MeshLambertMaterial();
  Object.assign(kit,{meshes,materials,ready:true});
  const scene=new T.Scene(),light=new T.Vector3(-64,34,0),shade=snowShade(light);
  scene.fog=new T.FogExp2(0x99bce0,.00009);
  const noise=atmosphere(scene,light,false);
  const world={houses:[],ground:(x,z)=>2800+Math.abs(x)*(z>0?.95:.48),
    cleared:(x,z)=>Math.abs(z)<60||Math.abs(z)>360||Math.abs(x)<800||Math.abs(x)>1100};
  createLandscape(world,scene,makeScenery(),shade,()=>0,noise)({x:0,z:0});
  let sheltered=false,lit=false,mellow=false;
  for(const mesh of scene.children.filter(m=>m.isInstancedMesh&&m.count)){
    const shader={...T.ShaderLib.lambert,uniforms:{}};
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader,/reflectedLight.directDiffuse\*=.84\*sunlight/);
    for(let i=0;i<mesh.count;i++){
      const x=mesh.instanceMatrix.array[i*16+12],z=mesh.instanceMatrix.array[i*16+14];
      const sun=mesh.instanceColor.getX(i),bare=mesh.instanceColor.getY(i);
      if(z<0){assert.ok(bare<.1);mellow=true;continue;}
      assert.equal(bare,1);
      if(x<0){assert.ok(sun<.2);sheltered=true;}
      else {assert.equal(sun,1);lit=true;}
    }
  }
  assert.ok(sheltered&&lit&&mellow);
  release(scene);
  noise.dispose();
  shade.map.dispose();
});

test('outcrop shadows beyond the camera map are cast downhill from the sun, with a solid contact core',()=>{
  const shade=snowShade(new T.Vector3(-3,1,0));
  const {data,width}=shade.map.image;
  const sample=x=>data[(0-shade.origin.y)*width+x-shade.origin.x];
  shade.clear(0,0);
  shade.stamp({kind:'rock',x:84.5,z:.5,scale:2},84**2);
  assert.equal(sample(84),255);
  assert.equal(sample(79),0);
  assert.ok(sample(90)>0&&sample(90)<sample(84));
  assert.equal(sample(95),0);
  shade.map.dispose();
});

test('a shadow stays the same length across a landscape refresh near the player',()=>{
  const shade=snowShade(new T.Vector3(-10,1,0));
  const {data,width}=shade.map.image;
  for(const kind of ['crag','fir']){
    const shape={kind,x:58.5,z:.5,scale:kind==='crag'?6.5:1};
    const values=[0,24,48].map(x=>{
      shade.clear(x,0);
      shade.stamp(shape,(shape.x-x)**2);
      return data[-shade.origin.y*width+78-shade.origin.x];
    });
    assert.ok(values[0]>0);
    assert.equal(new Set(values).size,1);
  }
  shade.map.dispose();
});
