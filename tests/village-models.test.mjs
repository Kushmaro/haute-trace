import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from '../dist/vendor/three.module.js';
import { readGLB } from '../dist/kit.js';
import { facadeGeometry } from '../dist/facade.js';

const file=readFileSync(new URL('../dist/models/buildings.glb',import.meta.url));
const {meshes}=readGLB(file.buffer.slice(file.byteOffset,file.byteOffset+file.length));
const tile=(u,v)=>Math.floor(4*u)+4*Math.floor(4*(1-v));

test('each village triangle stays on one atlas panel for the window and rail shader',()=>{
  for(const [name,{geometry,materials}] of Object.entries(meshes)){
    assert.deepEqual(materials,['Buildings']);
    const {index,attributes:{uv}}=geometry;
    const panel=i=>tile(uv.getX(index.getX(i)),uv.getY(index.getX(i)));
    const cells=new Set();
    for(let i=0;i<index.count;i+=3){
      const id=panel(i);
      assert.equal(panel(i+1),id,name);
      assert.equal(panel(i+2),id,name);
      cells.add(id);
    }
    for(const id of [2,4,6,7,8,9])assert.ok(cells.has(id),name+' is missing panel '+id);
  }
});

for(const [name,width,depth,eave] of [['chalet',9.6,7.2,4],['residence',24,12.4,13],['hotel',24,12.4,13]]){
  test(name+' · snow blankets face uphill and keep their shape at both model levels',()=>{
    const material=new MeshBasicMaterial();
    const [near,mid]=['','_lod1'].map(id=>new Mesh(meshes[name+id].geometry,material));
    assert.ok(mid.geometry.index.count<near.geometry.index.count*.28);
    // A downward ray from a chairlift must see the snow including at the
    // middle of the roof. Backwards triangles would show the interior.
    for(let i=0;i<11;i++)for(let j=0;j<7;j++){
      const x=width*((i+.5)/11-.5), z=depth*((j+.5)/7-.5);
      const ray=new Raycaster(new Vector3(x,35,z),new Vector3(0,-1,0));
      const heights=[near,mid].map(mesh=>{
        const hit=ray.intersectObject(mesh)[0];
        assert.ok(hit?.point.y>eave,name+' at '+[x,z]);
        assert.equal(tile(hit.uv.x,hit.uv.y),4);
        return hit.point.y;
      });
      assert.ok(Math.abs(heights[0]-heights[1])<.32,name+' at '+[x,z]);
    }
  });
}

test('dormers on a surveyed eave face out of the snow and leave distant and custom roofs alone',()=>{
  function roof(detailed,far=false,x=0,z=0){
    const world={id:'les-arcs',ground:()=>0};
    const rings=[[[x-12,z+6],[x+12,z+6],[x+12,z-6],[x-12,z-6]]];
    const g=facadeGeometry(world,[{x,z,height:10,rings,detailed}],far);
    const mesh=new Mesh(g,new MeshBasicMaterial());
    mesh.position.set(-x,0,-z);
    mesh.updateMatrixWorld();
    return mesh;
  }
  const near=roof(true), plain=[roof(false),roof(true,true),roof(true,false,1223.8,-924.9)];
  for(const x of [-4,4]){
    const ray=new Raycaster(new Vector3(x,11.5,12),new Vector3(0,0,-1));
    const panel=mesh=>{
      const hit=ray.intersectObject(mesh)[0];
      return tile(hit.uv.x,hit.uv.y);
    };
    assert.ok([6,7].includes(panel(near)));
    for(const mesh of plain)assert.equal(panel(mesh),4);
    ray.set(new Vector3(x,20,5.6),new Vector3(0,-1,0));
    assert.equal(panel(near),4);
    assert.ok(ray.intersectObject(near)[0].point.y>12.7);
  }
});
