import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from '../dist/vendor/three.module.js';
import { readGLB } from '../dist/kit.js';

function scenery(name){
  const f=readFileSync(new URL('../dist/models/'+name+'.glb',import.meta.url));
  return readGLB(f.buffer.slice(f.byteOffset,f.byteOffset+f.length)).meshes;
}

test('the six snowy boughs stay inside their own atlas tiles through both visible mesh levels',()=>{
  const trees=scenery('trees');
  for(const name of ['pine','fir','sapling']){
    const crown=[];
    for(const level of ['', '_lod1']){
      const {geometry:g,materials}=trees[name+level];
      assert.deepEqual(materials,['Needles','Bark']);
      assert.ok(g.index.count/3 < (level?700:4100));
      const {uv,position}=g.attributes, {start,count}=g.groups[0], tiles=new Set();
      const tile=i=>Math.floor(uv.getY(i)*3)*2+Math.floor(uv.getX(i)*2);
      let radius=0,top=0;
      for(let j=start;j<start+count;j+=3){
        const t=tile(g.index.getX(j));
        tiles.add(t);
        for(let k=0;k<3;k++){
          const i=g.index.getX(j+k);
          assert.equal(tile(i),t);
          top=Math.max(top,position.getY(i));
          radius=Math.max(radius,Math.hypot(position.getX(i),position.getZ(i)));
        }
      }
      assert.equal(tiles.size,6);
      assert.ok(top>6.9&&top<7.5);
      crown.push(radius);
    }
    assert.ok(Math.abs(crown[0]-crown[1])<.36,name);
  }
  for(const [name,left] of [['pine',0],['fir',.5]]){
    const {geometry:g}=trees[name+'_lod2'];
    assert.equal(g.index.count,12);
    const uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++)assert.ok(uv.getX(i)===left||uv.getX(i)===left+.5);
  }
});

test('the trunk and branch stubs wrap around the hidden bark strip without a stretched seam',()=>{
  const trees=scenery('trees');
  for(const name of ['pine','fir','sapling'])for(const level of ['', '_lod1']){
    const {geometry:g}=trees[name+level];
    const {start,count}=g.groups[1], {uv}=g.attributes;
    for(let i=start;i<start+count;i+=3){
      let min=Infinity,max=-Infinity;
      for(let j=0;j<3;j++){
        const k=g.index.getX(i+j),u=2048*uv.getX(k),v=2048*(1-uv.getY(k));
        assert.ok(u>=8&&u<=1288&&v>=584&&v<=728);
        min=Math.min(min,v);max=Math.max(max,v);
      }
      assert.ok(max-min<30,name+level);
    }
  }
});

test('each rock level has solid ledges, a common summit and a buried root',()=>{
  const rocks=scenery('rocks'),material=new MeshBasicMaterial();
  for(const name of ['crag_a','crag_b','rock_a','rock_b','rock_c']){
    const crag=name.startsWith('crag'), heights=[];
    for(const level of ['','_lod1','_lod2']){
      const {geometry:g}=rocks[name+level];
      const mesh=new Mesh(g,material);
      g.computeBoundingBox();
      assert.ok(g.boundingBox.min.y < -1.3);
      heights.push(g.boundingBox.max.y);
      if(level==='_lod2')assert.ok(g.index.count/3<=(crag?130:90));
      for(const x of [-.54,0,.54])for(const z of [-.36,0,.36]){
        const origin=new Vector3(x*(crag?2:1),3,z);
        const hit=new Raycaster(origin,new Vector3(0,-1,0)).intersectObject(mesh)[0];
        assert.ok(hit?.point.y>.15,name+level+' at '+origin.toArray());
      }
    }
    assert.ok(Math.max(...heights)-Math.min(...heights)<.18,name);
  }
});

test('the packed stone shells close over the cap and roots at every distance',()=>{
  for(const [name,{geometry:g}] of Object.entries(scenery('rocks'))){
    const p=g.attributes.position,edges=new Map();
    const points=Array.from({length:p.count},(_,i)=>[p.getX(i),p.getY(i),p.getZ(i)].join(','));
    for(let i=0;i<g.index.count;i+=3)for(let j=0;j<3;j++){
      const a=points[g.index.getX(i+j)],b=points[g.index.getX(i+(j+1)%3)];
      const key=a<b?a+':'+b:b+':'+a;
      edges.set(key,(edges.get(key)||0)+1);
    }
    for(const n of edges.values())assert.equal(n,2,name);
  }
});

test('exposed rock faces keep fine detail on the shared 2048-pixel atlas',()=>{
  const models=scenery('rocks');
  function density(g){
    const {position:p,uv}=g.attributes;
    const a=new Vector3(),b=new Vector3(),c=new Vector3();
    let surface=0,texture=0;
    for(let i=0;i<g.index.count;i+=3){
      const x=g.index.getX(i),y=g.index.getX(i+1),z=g.index.getX(i+2);
      const area=(uv.getX(y)-uv.getX(x))*(uv.getY(z)-uv.getY(x))
                -(uv.getX(z)-uv.getX(x))*(uv.getY(y)-uv.getY(x));
      assert.ok(area<0,'folded or collapsed rock UV');
      if(p.getY(x)+p.getY(y)+p.getY(z)<-.69)continue;
      a.fromBufferAttribute(p,x);b.fromBufferAttribute(p,y);c.fromBufferAttribute(p,z);
      surface+=b.sub(a).cross(c.sub(a)).length();
      texture-=area;
    }
    return 2048*Math.sqrt(texture/surface);
  }
  for(const name of ['crag_a','crag_b','rock_a','rock_b','rock_c']){
    const near=density(models[name].geometry),mid=density(models[name+'_lod1'].geometry);
    assert.ok(near>108&&mid>34&&near>mid*1.8,name);
  }
});
