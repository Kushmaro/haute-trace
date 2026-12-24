import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import { instanceSelection } from '../dist/instance-selection.js';

function setup(casts=true) {
  const mesh=new T.InstancedMesh(new T.BoxGeometry(.4,.4,.4),new T.MeshBasicMaterial(),6);
  mesh.castShadow=casts;
  const camera=new T.PerspectiveCamera(42,1,.08,100);
  const sun=new T.DirectionalLight();
  sun.position.set(0,20,.01);
  sun.updateMatrixWorld();
  const {capture,draw}=instanceSelection();
  function load(...positions) {
    mesh.visible=positions.length>0;
    mesh.count=positions.length;
    positions.forEach(([x,z],i)=>{
      mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,z));
      mesh.setColorAt(i,new T.Color(x,z,1));
    });
    capture(mesh);
  }
  function show(yaw=0) {
    camera.rotation.y=yaw;
    camera.updateMatrixWorld();
    draw(camera,sun);
  }
  function depths() {
    return Array.from({length:mesh.count},(_,i)=>{
      const m=mesh.instanceMatrix.array.subarray(i*16+12,i*16+15);
      assert.deepEqual([...mesh.instanceColor.array.subarray(i*3,i*3+3)],[m[0],m[2],1]);
      return m[2];
    });
  }
  return {mesh,load,show,depths};
}

test('camera turns keep original tints, distant scenery and offscreen casters',()=>{
  const {mesh,load,show,depths}=setup();
  load([20,1],[0,3],[0,-15],[0,-3]);
  show();
  assert.deepEqual(depths(),[-3,-15]);
  mesh.onBeforeShadow();
  assert.ok(depths().includes(3)&&depths().includes(-3));
  mesh.onAfterShadow();
  assert.deepEqual(depths(),[-3,-15]);
  show(Math.PI);
  assert.deepEqual(depths(),[3]);
  show();
  assert.deepEqual(depths(),[-3,-15]);
});

test('a shared glass and paint batch retains its ordering',()=>{
  const {mesh,load,show,depths}=setup();
  mesh.material=[mesh.material,new T.MeshBasicMaterial({transparent:true})];
  load([20,1],[0,3],[0,-15],[0,-3]);
  show();
  assert.deepEqual(depths(),[1,3,-15,-3]);
});

test('shadow-only slots survive and refreshed batches restore visibility',()=>{
  const {mesh,load,show,depths}=setup();
  load([0,2]);
  show();
  assert.ok(mesh.visible&&mesh.castShadow);
  assert.equal(mesh.count,0);
  mesh.onBeforeShadow();
  assert.deepEqual(depths(),[2]);
  mesh.onAfterShadow();
  assert.equal(mesh.count,0);
  load([20,-5]);
  show();
  assert.equal(mesh.visible,false);
  load();
  show();
  assert.equal(mesh.visible,false);
  load([0,-3],[0,-4]);
  show();
  assert.ok(mesh.visible&&mesh.castShadow);
  assert.deepEqual(depths(),[-3,-4]);
});

test('visibility changes within one patch only upload new prefixes',()=>{
  const {mesh,load,show,depths}=setup(false);
  load([0,4],[0,-3],[0,-2]);
  show();
  assert.deepEqual(depths(),[-3,-2]);
  const v=mesh.instanceMatrix.version;
  show();
  assert.equal(mesh.instanceMatrix.version,v);
  show(Math.PI);
  assert.deepEqual(depths(),[4]);
  assert.deepEqual(mesh.instanceMatrix.updateRanges,[{start:0,count:16}]);
  assert.deepEqual(mesh.instanceColor.updateRanges,[{start:0,count:3}]);
  load([0,-4],[0,-5],[0,-6]);
  show(Math.PI);
  assert.equal(mesh.visible,false);
  show();
  assert.deepEqual(depths(),[-4,-5,-6]);
});
