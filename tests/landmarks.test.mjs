import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Matrix4, MeshLambertMaterial, Scene, Vector3 } from '../dist/vendor/three.module.js';
import { kit, readGLB } from '../dist/kit.js';
import { addLandmarks, oursons } from '../dist/landmarks.js';
import { makeResort } from '../dist/resort.js';

const read = name => readFileSync(new URL('../dist/'+name,import.meta.url));
const file = read('models/landmarks.glb');
kit.meshes = readGLB(file.buffer.slice(file.byteOffset,file.byteOffset+file.length)).meshes;
kit.materials.Buildings = new MeshLambertMaterial();

test('the village landmarks use the building atlas and keep their metre scale',()=>{
  for(const [name,height] of Object.entries({arc_horloge:33,oursons_lucarne:4,saint_jacques:34,transfiguration:22})){
    const {geometry,materials}=kit.meshes[name];
    assert.deepEqual(materials,['Buildings']);
    const {position,normal,uv}=geometry.attributes;
    for(const a of [position,normal,uv])assert.ok(a.array.every(Number.isFinite),name);
    assert.ok(geometry.index.array.every(i=>i<position.count),name);
    geometry.computeBoundingBox();
    assert.ok(Math.abs(geometry.boundingBox.max.y-height)<1,name);
  }
});

for(const id of ['tignes','les-arcs'])test(id+' · landmark models keep the surveyed walls and walkable gaps',()=>{
  const base='data/'+id, grid=read(base+'-elevation.bin');
  const data=JSON.parse(read(base+'.json'));
  data.buildings=JSON.parse(read(base+'-buildings.json'));
  const world=makeResort(id,data,new Int16Array(grid.buffer,grid.byteOffset,grid.byteLength/2));
  const houses=[...world.houses], scene=new Scene();
  kit.ready=false;
  assert.equal(addLandmarks(world,scene).size,0);
  assert.equal(scene.children.length,0);
  kit.ready=true;
  const replaced=addLandmarks(world,scene);
  assert.deepEqual(world.houses,houses);
  if(id==='tignes'){
    assert.equal(replaced.size,4);
    assert.deepEqual(scene.children.map(o=>o.name),['saint_jacques','transfiguration']);
    for(const h of replaced)assert.ok(world.houseAt(h.x,h.z));
    assert.ok(world.houseAt(732,-1023.9)); // detached campanile
  }else{
    assert.equal(replaced.size,0);
    const tower=scene.getObjectByName('arc_horloge'), hotel=houses.find(oursons);
    assert.ok(world.houseAt(tower.position.x,tower.position.z));
    const dormers=scene.getObjectByName('oursons_lucarne'), matrix=new Matrix4();
    assert.ok(dormers.count>0);
    for(let i=0;i<dormers.count;i++){
      dormers.getMatrixAt(i,matrix);
      const p=new Vector3(0,0,-1).applyMatrix4(matrix);
      assert.ok(world.houseAt(p.x,p.z));
      assert.ok(Math.abs(world.ground(hotel.x,hotel.z)+hotel.height-p.y)<.2);
    }
    assert.ok(!world.houseAt(1235,-938));
  }
});
