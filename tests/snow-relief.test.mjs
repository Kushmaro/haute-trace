import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, MeshLambertMaterial } from '../dist/vendor/three.module.js';
import { terrainTile } from '../dist/terrain.js';
import { snowRelief } from '../dist/snow-relief.js';

function mountain({small=false,shaped=false}={}){
  const ground=(x,z)=>2000+.0625*x-.125*z;
  const world={ground,snow:()=>.625,water:()=>false,nearest:()=>null,area:()=>null};
  if(shaped){
    world.landforms=()=>[{x:22,z:22,radius:5,dx:1,dz:0,width:4,length:4,powder:shaped==='powder',
      kind:shaped==='powder'?'pillow':'lip'}];
    world.relief=(x,z)=>Math.max(0,1.3-.16*((x-22)**2+(z-22)**2));
    world.surface=(x,z)=>ground(x,z)+.625+world.relief(x,z);
  }
  const scene=new Scene(),material=new MeshLambertMaterial();
  const tiles=new Map(),tileAt=(x,z)=>{
    const a=400*Math.floor(x/400),b=400*Math.floor(z/400),key=a+','+b;
    if(!tiles.has(key))tiles.set(key,terrainTile(world,()=>.46,a,b,4));
    return tiles.get(key);
  };
  const trail=snowRelief(scene,material,tileAt,small);
  const run={x:22,z:22,board:true,yaw:0,speed:14,slip:0,edge:1,sink:.18,time:1,
    snow:{loose:.82},snowSession:2,powder:true};
  function draw(change){
    Object.assign(run,change);
    return trail.update(run);
  }
  const visible=()=>scene.children.filter(m=>m.visible);
  const sample=(x,z)=>{
    const values=[];
    for(const mesh of visible()){
      const {position,normal}=mesh.geometry.attributes;
      const n=Math.sqrt(position.count);
      const i=(x-position.getX(0))*(n-1)/4,j=(z-position.getZ(0))*(n-1)/4;
      if(i<0||j<0||i>=n||j>=n)continue;
      const k=i+j*n;
      values.push([position.getY(k)-ground(x,z)-.625,normal.getX(k),normal.getZ(k)]);
    }
    return values;
  };
  return {scene,material,tileAt,draw,visible,sample};
}

for(const small of [true,false])test((small?'Phone':'Desktop')+' · the board compresses a channel and throws a bank onto the loaded side',()=>{
  const {draw,sample,visible,material}=mountain({small});
  const penetration=draw();
  assert.ok(penetration>.12&&penetration<.18);
  assert.equal(visible().length,1);
  const [mesh]=visible();
  assert.equal(mesh.material,material);
  assert.ok(mesh.receiveShadow);
  const floor=sample(22,22)[0][0],outside=sample(21.625,22)[0][0],inside=sample(22.375,22)[0][0];
  assert.ok(floor<-.12&&outside>.04&&outside>inside);
  assert.ok(Math.abs(sample(21.875,22)[0][1])>.35);
  assert.equal(sample(21,22)[0][0],0);
  draw({snowSession:1,edge:-1,time:2});
  assert.ok(sample(22.375,22)[0][0]>sample(21.625,22)[0][0]);
});

test('a pair of skis cuts distinct troughs on either side of the centre ridge',()=>{
  const {draw,sample}=mountain();
  assert.ok(draw({board:false})>.13);
  assert.ok(sample(21.875,22)[0][0]<-.13);
  assert.ok(sample(22.125,22)[0][0]<-.13);
  assert.ok(sample(22,22)[0][0]>-.03);
});

test('the moving bow wave falls away on takeoff, leaving the cut and banks in place',()=>{
  for(const small of [true,false]){
    const {draw,sample}=mountain({small});
    draw();
    const crest=()=>sample(21.625,21.875)[0][0];
    const wave=crest(),floor=sample(22,22)[0][0];
    draw({time:2,air:.1});
    assert.ok(crest()>.04&&crest()<wave-.04);
    assert.equal(sample(22,22)[0][0],floor);
    draw({time:3,air:0,snowSession:3,edge:0,landing:1});
    assert.ok(sample(21.5,22)[0][0]>.05&&sample(22.5,22)[0][0]>.05);
  }
});

test('two-metre powder mounds retain the original triangles under a cut and across rewind',()=>{
  const {draw,tileAt,sample}=mountain({shaped:'powder'});
  const tile=tileAt(22,22),before=tile.index.array.slice();
  const cut=draw();
  const changed=tile.index.array.reduce((count,k,i)=>count+(before[i]!==k),0);
  assert.ok(changed>6&&changed<=24);
  assert.ok(Math.abs(sample(22,22)[0][0]+cut-1.3)<.001);
  // Halfway down a 2 m facet the inset interpolates the drawn endpoints.
  assert.ok(Math.abs(sample(23,22)[0][0]-.98)<.001);
  draw({time:0,rewinding:true});
  assert.deepEqual(tile.index.array,before);
});

test('packed corduroy takes a narrow edge, ice scratches lightly and fresh snow compresses further',()=>{
  const {draw,sample}=mountain();
  const bite=(firm,loose,session)=>{
    draw({powder:false,sink:0,snowSession:session,snow:{firm,loose}});
    return -sample(22.125,22)[0][0];
  };
  const packed=bite(0,0,0);
  assert.ok(packed>.015&&packed<.03);
  assert.ok(sample(21.875,22)[0][0]>0,'pushed snow collects under the raised edge');
  assert.ok(bite(1,0,1)<packed*.4);
  assert.ok(bite(0,.78,2)>packed);
});

test('terrain normals, height and drift stay joined at both a 4 m cell and a 400 m tile edge',()=>{
  const {draw,sample,visible}=mountain();
  for(const z of [4,400]){
    draw({x:0,z});
    const shared=sample(0,z);
    assert.equal(shared.length,4);
    assert.ok(shared[0][0]<-.13);
    for(const point of shared)assert.deepEqual(point,shared[0]);
    for(const mesh of visible()){
      const {position,drift}=mesh.geometry.attributes;
      for(let k=0;k<position.count;k++){
        if(position.getX(k)===0&&position.getZ(k)===z)assert.ok(drift.getX(k)>0);
      }
    }
  }
});

test('a two-metre frame step sweeps the tail, a teleport or airborne gap leaves fresh snow',()=>{
  for(const event of [{air:1},{ride:{}},{rail:{}},{crash:1},{piste:{park:'park'}}]){
    const {draw,sample}=mountain();
    draw();
    draw({z:20,time:2,...event});
    draw({z:19,time:3,air:0,ride:null,rail:null,crash:0,piste:null});
    assert.ok(!sample(22,20)[0]?.[0]);
    draw({z:17,time:4});
    assert.ok(sample(22,18)[0][0]<-.12);
    draw({z:13,time:5});
    assert.ok(!sample(22,15)[0]?.[0]);
  }
});

test('stepping back through an overlapping turn restores earlier cuts and the original shaped terrain',()=>{
  const {draw,tileAt,visible,sample}=mountain({shaped:true});
  const tile=tileAt(22,22),before=tile.index.array.slice();
  draw();
  assert.equal(visible().length,1);
  const delta=tile.index.array.reduce((count,k,i)=>count+(before[i]!==k),0);
  assert.ok(delta>6&&delta<=96,'the 32 triangles in the refined mogul cell are covered');
  const original=sample(22,22)[0];
  assert.ok(original[0]>1&&original[0]<1.3,'surveyed bump survives the contact patch');
  draw({time:2,x:22.125,yaw:Math.PI/2,sink:.32});
  assert.ok(sample(22,22)[0][0]<original[0]-.08);
  draw({time:1,x:22,rewinding:true});
  assert.deepEqual(sample(22,22)[0],original);
  draw({time:0});
  assert.equal(visible().length,0);
  assert.deepEqual(tile.index.array,before);
});

test('rewinding a run of packed turns restores the exact earlier edges across cell boundaries',()=>{
  const {draw,sample}=mountain();
  const mark={x:4,z:4,time:1,edge:1,powder:false,snow:{loose:0},sink:0};
  const early=draw(mark);
  const surface=()=>[3.75,3.875,4,4.125,4.25].map(x=>sample(x,4));
  const first=surface();
  for(let i=1;i<=180;i++){
    const yaw=.085*i;
    draw({x:4+2.2*Math.sin(yaw),z:4+2.2*(1-Math.cos(yaw)),yaw,
      edge:-1,snow:{loose:.8},time:1+i/30});
  }
  assert.notDeepEqual(surface(),first);
  assert.equal(draw({...mark,yaw:0,rewinding:true}),early);
  assert.deepEqual(surface(),first);
});

test('repeated cell replacement recycles a bounded mesh pool and fully restores an abandoned tile',()=>{
  const {scene,draw,tileAt,visible}=mountain();
  const tile=tileAt(0,0),before=tile.index.array.slice();
  for(let i=0;i<460;i++)draw({time:i/30,x:6+Math.sin(i*.071)*2,z:23-.9*i});
  assert.ok(scene.children.length<=9);
  assert.ok(visible().length>0);
  assert.deepEqual(tile.index.array,before);
  draw({snowSession:0,speed:0,powder:false,snow:{loose:0}});
  assert.equal(visible().length,0);
});
