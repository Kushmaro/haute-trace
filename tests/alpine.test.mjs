import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Scene, MeshBasicMaterial, ShaderLib } from '../dist/vendor/three.module.js';
import { alpineSnow, reliefShadows, snowNoise } from '../dist/alpine.js';
import { kit } from '../dist/kit.js';
import { driftHeight, groomingMask, terrainTile, terrainTiles } from '../dist/terrain.js';
import { SNOW } from '../dist/parks.js';

test('bank transmission shares the sun and snow maps, and highlights use the shadowed light before fog',t=>{
  const saved={...kit};
  t.after(()=>Object.assign(kit,saved));
  const banks={},cuts={},groomed={};
  Object.assign(kit,{ready:true,maps:{snow_banks:banks,snow_cuts:cuts,snow_groomed_normal:groomed}});
  for(const [sun,evening] of [[new Vector3(-64,34,-32),false],[new Vector3(22,8.6,-88),true]]){
    const noise=snowNoise(sun,evening);
    const material=alpineSnow(noise,{});
    const shader={...ShaderLib.lambert,uniforms:{}};
    material.onBeforeCompile(shader);
    const {uniforms,fragmentShader}=shader;
    assert.equal(uniforms.banks.value,banks);
    assert.equal(uniforms.cuts.value,cuts);
    assert.equal(uniforms.groomed.value,groomed);
    assert.equal(uniforms.skySun,noise.userData.sky.skySun);
    assert.equal(uniforms.sundown.value,Number(evening));
    assert.match(fragmentShader,/readSurface\(banks,[^,]*skySun/);
    assert.match(fragmentShader,/#include <lights_fragment_begin>.*directLight\.color.*outgoingLight=airLight/s);
    material.dispose();
    noise.dispose();
  }
});

test('moving across a corner swaps complete terrain rings and keeps the shared snow intact',()=>{
  const scene=new Scene(),material=new MeshBasicMaterial(),range={position:new Vector3()};
  const map={ground:(x,z)=>2000+.15*x-.02*z,water:()=>false,nearest:()=>null,area:()=>null};
  const {tiles,stream}=terrainTiles(map,scene,()=>0,material,material,range);
  stream(200,200);
  const count=scene.children.length,shared=tiles.get('1,1,true');
  let removed=0;
  tiles.get('-1,-1,true').geometry.addEventListener('dispose',()=>removed++);
  for(let i=0;i<300;i++)stream(395+i%10,399);
  assert.equal(removed,0);
  assert.equal(scene.children.length,count);
  stream(448,448);
  assert.equal(removed,1);
  assert.equal(tiles.get('1,1,true'),shared);
  assert.equal(tiles.size,count);
  assert.equal(scene.children.length,count);
  assert.deepEqual(range.position.toArray(),[600,0,600]);
  const next=tiles.get('2,2,true').geometry;
  assert.ok(next.boundingSphere,'neighbour was prepared before crossing');
  assert.deepEqual(next.attributes.position.array,terrainTile(map,()=>0,800,800,4).attributes.position.array);
  stream(-3020,1830);
  assert.equal(scene.children.length,count);
  assert.ok(tiles.has('-8,4,true'));
  assert.equal(tiles.has('1,1,true'),false);
});

test('a steep powder field holds snow above its rock while a vertical face sheds it',()=>{
  const field=slope=>terrainTile({ground:x=>2800+slope*x,snow:()=>SNOW.depth,
    water:()=>false,nearest:()=>null,area:()=>null},()=>0,0,0,4);
  const bank=field(Math.tan(36*Math.PI/180)),cliff=field(3);
  const depths=bank.attributes.drift.array;
  assert.ok(depths.every(depth=>depth>.08));
  assert.ok(cliff.attributes.drift.array.every(depth=>depth===0));
  bank.dispose();
  cliff.dispose();
});

test('powder banks meet across tiles and stay off packed snow, water and cliffs', () => {
  const world = {
    ground: x => 2400 + Math.max(0, x - 280) * 2,
    snow: x => x >= 20 && x < 80 ? 0 : SNOW.depth,
    water: x => x > 200 && x < 240,
    nearest: () => null, area: () => null
  };
  const tile = left => terrainTile(world, () => 0, left, 0, 4).attributes.drift.array;
  const east = tile(0), west = tile(-400);
  for (let i = 0; i < 101; i++) {
    const row = i * 101;
    assert.ok(east[row] > 0);
    assert.equal(west[row + 100], east[row]);
    assert.equal(east[row + 10], 0);
    assert.equal(east[row + 55], 0);
    assert.equal(east[row + 90], 0);
  }
  const bank = east.slice(25, 50);
  assert.ok(Math.min(...bank) > 0 && Math.max(...bank) - Math.min(...bank) > .2);
});

test('lift queues and exits flatten the drifts on both sides of a tile boundary',()=>{
  const world={ground:()=>2000,snow:()=>SNOW.depth,water:()=>false,area:()=>null,nearest:()=>null};
  const tile=x=>terrainTile(world,()=>0,x,0,4).attributes;
  const bare=tile(0);
  world.lifts=[{points:[[0,200],[0,80]],at:t=>({x:0,z:t?80:200,yaw:0})}];
  const left=tile(-400),right=tile(0);
  assert.deepEqual(right.position.array,bare.position.array);
  for(let j=0;j<=100;j++){
    const k=j*101;
    assert.equal(right.drift.getX(k),left.drift.getX(k+100));
    assert.equal(right.piste.getZ(k),left.piste.getZ(k+100));
  }
  for(const z of [64,80,200,216,220]){
    const row=z/4*101;
    assert.equal(right.drift.getX(row+1),0);
    assert.ok(right.piste.getZ(row+1)>.9);
    assert.equal(right.drift.getX(row+6),bare.drift.getX(row+6));
    assert.ok(right.drift.getX(row+3)>0&&right.drift.getX(row+3)<bare.drift.getX(row+3));
  }
  assert.equal(right.drift.getX(35*101+1),bare.drift.getX(35*101+1));
});

test('drift heights follow both terrain triangles through a non-planar cell', () => {
  const field = [.1, .2, .4, .1];
  assert.ok(Math.abs(driftHeight(field, .25, .25) - .2) < 1e-6);
  assert.ok(Math.abs(driftHeight(field, .75, .75) - .2) < 1e-6);
  assert.ok(Math.abs(driftHeight(field, .25, .75) - .35) < 1e-6);
});

test('grooming fades at a folded or stretched trail junction', () => {
  const mask = along => Array.from(groomingMask([
    0, 0, 1, 0,   4, 0, 1, 0,
    0, -4, 1, 0,  4, along, 1, 0
  ], [0, 2, 1, 1, 2, 3], 4));
  assert.deepEqual(mask(-4), [1, 1, 1, 1]);
  assert.deepEqual(mask(4), [1, 0, 0, 0]);
  assert.deepEqual(mask(-200), [1, 0, 0, 0]);
});

for (const [resort, sun, x, z] of [
  ['Tignes', new Vector3(-64, 42, -32), 40, 20],
  ['Les Arcs', new Vector3(22, 8.6, -88), -20, 80]
]) {
  test(`${resort} · a ridge shades the ground away from the sun`, () => {
    const ridge=resort==='Tignes'?12000:0;
    const world = { columns:resort==='Tignes'?1201:901, ground: (x, z) => x === ridge && z === 0 ? 200 : 0 };
    const noise=snowNoise(sun);
    const shade = reliefShadows(world, sun, noise);
    assert.equal(shade(ridge+x, z, 0), 1);
    assert.equal(shade(ridge-x, -z, 0), 0);
    assert.equal(shade(ridge+x, z, 210), 0);
    const floor=noise.userData.lightFloor;
    const at=(x,z)=>floor.image.data[(450+z/20)*world.columns+450+x/20]*16;
    assert.equal(at(ridge-x,-z),0);
    const height=at(ridge+x,z);
    assert.ok(height>0&&height<200);
    assert.equal(shade(ridge+x,z,height-26),1);
    assert.equal(shade(ridge+x,z,height+8),0);
    let disposed=0;
    floor.addEventListener('dispose',()=>disposed++);
    noise.dispose();
    assert.equal(disposed,1);
  });
}
test('the snow shader defines every helper it calls when the detailed models fail to load',t=>{
  const ready=kit.ready;
  t.after(()=>{kit.ready=ready;});
  kit.ready=false;
  const noise=snowNoise(new Vector3(-64,34,-32),false),material=alpineSnow(noise,{});
  const shader={...ShaderLib.lambert,uniforms:{}};
  material.onBeforeCompile(shader);
  assert.ok(!material.defines?.SCULPTED);
  // Drop the blocks the compiler skips without the SCULPTED define.
  const live=[],stack=[];
  for(const line of shader.fragmentShader.split('\n')){
    const word=line.trim();
    if(/^#if/.test(word))stack.push(word!=='#ifdef SCULPTED');
    else if(/^#else/.test(word)&&!stack.at(-1))stack[stack.length-1]=true;
    else if(/^#endif/.test(word))stack.pop();
    else if(stack.every(Boolean))live.push(line);
  }
  const code=live.join('\n');
  for(const name of ['facets','bend','readSurface','cutHeight','gradients']){
    assert.ok(!code.includes(name+'(')||new RegExp('(float|vec3|mat2) '+name+'\\(').test(code),name);
  }
  material.dispose();
  noise.dispose();
});
