import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FreeRide, makeResort } from '../dist/resort.js';
import { contains } from '../dist/footprints.js';
import { parkPoint } from '../dist/parks.js';
import { linePoint } from '../dist/park-lines.js';
import { freestyleLines } from '../dist/park-view.js';
import { kit, readGLB } from '../dist/kit.js';
import { Group, MeshLambertMaterial, Raycaster, Scene, Vector3 } from '../dist/vendor/three.module.js';
import { createRider } from '../dist/rider.js';
import { View } from '../dist/view.js';

const read = path => readFileSync(new URL('../dist/'+path,import.meta.url));
const file = read('models/park.glb');
kit.meshes = readGLB(file.buffer.slice(file.byteOffset,file.byteOffset+file.length)).meshes;
for (const {materials} of Object.values(kit.meshes)) for (const m of materials) kit.materials[m] ||= new MeshLambertMaterial();
kit.ready = true;
const lanes = f => f.kind==='double' ? [-3,3] : [0];

for (const id of ['tignes','les-arcs']) {
  const data = JSON.parse(read('data/'+id+'.json')), heights = read('data/'+id+'-elevation.bin');
  data.buildings = JSON.parse(read('data/'+id+'-buildings.json'));
  const world = makeResort(id,data,new Int16Array(heights.buffer,heights.byteOffset,heights.length/2));
  const lines = world.parkLines;

  test(`${id} · distinct freestyle lines sit in the mapped park and leave connectors clear`, () => {
    const park = world.areas.find(a=>a.name==='Snow Park');
    const lodge = world.venues.find(v=>v.kind==='park');
    assert.ok(lodge?.terrace && !world.parkAt(lodge.terrace.x,lodge.terrace.z));
    const features = lines.flatMap(l=>l.features);
    assert.equal(lines.length,id==='tignes' ? 7 : 6);
    const counts = ['roller','box','rail','table','double','hip','wall'].map(kind=>features.filter(f=>f.kind===kind).length);
    assert.deepEqual(counts,id==='tignes' ? [3,4,8,7,3,0,0] : [0,6,4,7,0,1,1]);
    for (const l of lines) for (const f of l.features) {
      const {x,z} = linePoint(l,f.s);
      assert.ok(contains(park.points,x,z) && !world.houseAt(x,z,1.3),l.name);
      for (const u of [-l.width+.25,0,l.width-.25]) {
        const p = linePoint(l,f.s,u);
        assert.equal(world.parkAt(p.x,p.z)?.line,l,l.name);
      }
    }
    for (const p of world.parks.filter(p=>p.park==='park')) for (let s=1;s<p.length;s+=2) {
      const {x,z} = parkPoint(p,s);
      if (world.parkAt(x,z)) continue;
      const raised = world.surface(x,z)-world.ground(x,z);
      const entry = world.sparkEntrance;
      if (entry && Math.hypot(entry.x-x,entry.z-z)<47) assert.ok(raised>=0 && raised<2.5,p.name);
      else assert.equal(raised,0,p.name);
    }
  });

  if (id==='les-arcs') test('SPARK has a level passage across the full width of the tunnel', () => {
    const portal=world.sparkEntrance.portal;
    for (const side of [-1,1]) {
      const wall=parkPoint(world.sparkEntrance.piste,20,side*4);
      assert.ok(world.houseAt(wall.x,wall.z));
      const limit=world.clearDistance(portal.x,portal.z,side*Math.cos(portal.yaw),side*Math.sin(portal.yaw),8);
      assert.ok(Math.abs(limit-3.5)<.01);
    }
    for (const s of [17,20,23]) {
      const heights = [-3.5,0,3.5].map(u=>{
        const {x,z} = parkPoint(world.sparkEntrance.piste,s,u);
        if (!u) assert.ok(!world.houseAt(x,z));
        return world.surface(x,z);
      });
      assert.ok(Math.max(...heights)-Math.min(...heights)<.01);
    }
  });

  test(`${id} · rendered snow, boxes and rails match the riding surface to a centimetre`, () => {
    const scene = new Scene();
    freestyleLines(world,scene,new MeshLambertMaterial(),()=>0);
    scene.updateMatrixWorld();
    for (const l of lines) for (const f of l.features) for (const u of lanes(f)) for (const d of [-2,0,2]) {
      const {x,z} = linePoint(l,f.s+d,u), y = world.surface(x,z);
      const ray = new Raycaster(new Vector3(x,y+5,z),new Vector3(0,-1,0));
      const hit = ray.intersectObject(scene)[0];
      assert.ok(hit && Math.abs(hit.point.y-y)<.01,`${l.name} ${f.kind} at ${f.s+d} m`);
    }
  });

  test(`${id} · holding tuck from a map start stays aligned with the first feature`, () => {
    for (const l of lines) {
      const run = new FreeRide(world,false,undefined,l), [x,z] = l.points[0];
      assert.equal(world.parkAt(x,z)?.line,l,l.name);
      let s=0;
      for (let i=0;i<900 && s<l.features[0].s;i++) {
        run.step(1/90,{tuck:true});
        s=(run.x-x)*l.fx+(run.z-z)*l.fz;
      }
      assert.ok(s>=l.features[0].s && Math.abs((run.z-z)*l.fx-(run.x-x)*l.fz)<.1,l.name);
    }
  });

  if(id==='tignes')test('a slow off-axis flip clears both shoulders between the L and XL ramps',()=>{
    const line=lines.find(l=>l.name.endsWith('L / XL')), lip=line.features[0].s;
    const run=new FreeRide(world,true,undefined,line), start=linePoint(line,lip-18);
    run.place(start.x,start.z,line.yaw);
    run.speed=9;
    run.setRiders(0);
    const rider=createRider(true,0,{simple:true}),pivot=new Group();
    pivot.add(rider.group);
    const mountain=Object.assign(()=>{},{driftAt:()=>0,snowTopAt:world.surface,shadeAt:()=>0});
    const view=Object.assign(Object.create(View.prototype),{rider,pivot,mountain,contact:{},noise:{userData:{}},
      weather:{coating:{},sunlit:{}},lightOffset:new Vector3(-64,34,-32),pass:{adaptLight(){}},
      drawCrew(){},drawGate(){},spray(){},aimSun(){},follow(){}});
    for(let i=0;i<220&&!run.score;i++){
      const jump=(run.x-line.x)*line.fx+(run.z-line.z)*line.fz<lip-1;
      for(let j=0;j<3;j++)run.step(1/180,{jump,trickDir:jump?'down-left':''});
      view.drawFree(run,1/60,0);
      for(const end of [-.59,.59]){
        const p=rider.equipment[0].localToWorld(new Vector3(0,.01,end));
        assert.ok(p.y>=world.surface(p.x,p.z)-.005);
      }
    }
    assert.ok(run.score&&!run.falls);
  });

  test(`${id} · time a tapped frontflip to the landing bank beyond the deck`,()=>{
    const line=lines.find(l=>l.name.endsWith('· M')), lip=line.features[0].s;
    const run=new FreeRide(world,true,undefined,line), start=linePoint(line,lip-18);
    run.place(start.x,start.z,line.yaw);
    run.speed=14;
    let flight=0,inverted,estimate;
    for(let i=0;i<540;i++){
      const jump=(run.x-line.x)*line.fx+(run.z-line.z)*line.fz<lip-1;
      run.step(1/120,{jump,trickDir:jump?'up':''});
      if(!run.air&&flight)break;
      if(run.air){
        flight=run.airTime;
        estimate||=run.landingTime;
        if(run.flip<=-.5)inverted??=flight;
      }
    }
    assert.ok(!run.air&&!run.falls&&run.score>0);
    assert.ok(Math.abs(estimate-flight)<.035);
    assert.ok(inverted>flight*.35&&inverted<flight*.55);
  });

  for (const board of [false,true]) test(`${id} · ${board?'board':'skis'} clear every jump without pressing jump`, () => {
    for (const l of lines) for (const f of l.features.filter(f=>f.ramp)) for (const u of lanes(f)) {
      const run = new FreeRide(world,board,undefined,l), start = linePoint(l,f.start-3,u);
      run.place(start.x,start.z,l.yaw);
      let peak=0, s=0;
      for (let i=0;i<450;i++) {
        if (!run.air) { run.speed=14; run.heading=run.yaw=l.yaw; }
        run.step(1/90,{tuck:true});
        s = (run.x-l.x)*l.fx+(run.z-l.z)*l.fz;
        if (s>=f.s && run.air && !peak) assert.ok(s<f.s+1,l.name+' takeoff at '+s);
        if (s>=f.s) peak=Math.max(peak,run.air);
        if (peak && !run.air) break;
      }
      assert.ok(peak>1 && !run.air && !run.falls && s>f.s+f.deck && s<f.end+15,`${l.name} ${f.s} m, landed at ${s}`);
    }
  });
}
