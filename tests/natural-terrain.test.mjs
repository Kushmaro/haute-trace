import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Mesh, Raycaster, Vector3 } from '../dist/vendor/three.module.js';
import { makeResort, FreeRide, areaAt, treeSurvey } from '../dist/resort.js';
import { terrainTile } from '../dist/terrain.js';
import { tileSize } from '../dist/terrain-features.js';
import { createRider } from '../dist/rider.js';
import { View } from '../dist/view.js';

// First right-hand side hit on Double M and Aiguille Rouge. Start 18 m uphill.
for(const [id,x,z,yaw] of [
  ['tignes',91.24,3165.48,.8805],
  ['les-arcs',2907.86,1339.59,.1576]
]){
  const read=file=>readFileSync(new URL('../dist/data/'+file,import.meta.url));
  const grid=read(id+'-elevation.bin');
  const world=makeResort(id,{...JSON.parse(read(id+'.json')),
    treeCover:treeSurvey(read(id+'-woodland.bin'),grid.byteLength/2/901-1),
    buildings:JSON.parse(read(id+'-buildings.json')),venues:JSON.parse(read(id+'-venues.json')),
    lakes:JSON.parse(read('lakes.json'))[id]
  },new Int16Array(grid.buffer,grid.byteOffset,grid.byteLength/2));
  const dx=Math.sin(yaw),dz=-Math.cos(yaw);
  const point=s=>[x+dx*s,z+dz*s];

  test(id+' · an open bowl and a glade in each area have two natural jumps from rest',()=>{
    for(const area of id==='tignes'?['tignes','val-disere']:[id]){
      const drops=world.powderStarts.filter(p=>areaAt(id,...p.points[0])===area);
      assert.equal(drops.length,2);
      assert.equal(drops.filter(p=>world.treeCover(...p.points[0])>.5).length,1);
      for(const start of drops){
        const run=new FreeRide(world,true,()=>{},start);
        const {x,z}=start.view;
        run.snowSession=2;
        let peak=0,jumps=0;
        while(run.time<22&&Math.hypot(run.x-x,run.z-z)<190){
          run.step(1/120,{tuck:Math.hypot(run.x-x,run.z-z)<16});
          assert.ok(run.powder,start.name);
          if(run.air)peak=Math.max(peak,run.air);
          else if(peak){
            if(peak>.8)jumps++;
            peak=0;
          }
        }
        assert.ok(run.time<22&&!run.air&&!run.falls,start.name);
        assert.equal(jumps,2,start.name);
      }
    }
  });

  test(id+' · powder features beyond the starts have clear runouts and respect the map',()=>{
    const kinds=new Set();
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
      const left=i*tileSize,top=j*tileSize;
      for(const p of world.landforms(left,top)||[]){
        if(!p.powder)continue;
        kinds.add(p.kind);
        assert.ok(!world.cleared(p.x,p.z));
        assert.ok(world.relief(p.x,p.z)>.6);
        assert.ok(p.x-p.radius>left&&p.z-p.radius>top);
        assert.ok(p.x+p.radius<left+tileSize&&p.z+p.radius<top+tileSize);
        if(p.kind==='windlip')for(let s=9;s<30;s+=2){
          const x=p.x+s*p.dx,z=p.z+s*p.dz;
          assert.ok(world.powderClearance(x,z));
          assert.equal(world.relief(x,z),0);
        }
      }
    }
    assert.deepEqual([...kinds].sort(),['pillow','spine','windlip']);
  });

  test(id+' · the visible powder crests agree with the surface under the bindings',()=>{
    for(const {view:{x,z}} of world.powderStarts){
      const origin=v=>Math.floor(v/tileSize)*tileSize;
      const mesh=new Mesh(terrainTile(world,()=>0,origin(x),origin(z),4));
      for(const p of world.landforms(x,z)){
        if(!p.powder||Math.hypot(p.x-x,p.z-z)>180)continue;
        for(const s of [-3,0,3]){
          const a=p.x+s*p.dx,b=p.z+s*p.dz,y=world.surface(a,b);
          const ray=new Raycaster(new Vector3(a,y+5,b),new Vector3(0,-1,0));
          const [hit]=ray.intersectObject(mesh);
          assert.ok(hit&&Math.abs(hit.point.y-y)<(p.kind==='pillow'?.17:.09),p.kind+' near '+a+', '+b);
        }
      }
    }
  });

  if(id==='tignes')test('Double M · holding Jump over a short roller keeps the hands loaded until release',()=>{
    const run=new FreeRide(world,true),rider=createRider(true),view={rider,pivot:rider.group};
    run.place(x,z,yaw);
    run.speed=6.5;
    let previous,hops=0;
    for(let i=0;i<210;i++){
      for(let j=0;j<2;j++)run.step(1/120,{jump:(run.x-x)*dx+(run.z-z)*dz>20});
      View.prototype.pose.call(view,run,0);
      const hands=rider.rig.limbs.map(l=>l.glove.position.clone());
      if(run.hop){
        hops++;
        hands.forEach((v,k)=>assert.ok(v.distanceTo(previous[k])<.1,'wrist snap on frame '+i));
      }
      previous=hands;
    }
    assert.ok(hops>0);
  });

  test(id+' · the side hit throws a fast board and lets a slow rider roll over',()=>{
    const crest=point(18), line=world.nearest(...crest);
    assert.equal(line.piste,world.start);
    assert.ok(world.relief(...crest)>1);
    assert.equal(world.relief(line.x,line.z),0);
    function ride(speed){
      const run=new FreeRide(world,true);
      run.place(x,z,yaw);
      run.speed=speed;
      let peak=0;
      for(let i=0;i<720&&(run.x-x)*dx+(run.z-z)*dz<36;i++){
        run.step(1/120,{});
        peak=Math.max(peak,run.air);
      }
      assert.equal(run.falls,0);
      assert.equal(run.air,0);
      return peak;
    }
    assert.equal(ride(5),0);
    assert.ok(ride(14)>.45);
  });

  test(id+' · the rendered lip matches the contact surface through takeoff and landing',()=>{
    const origin=v=>Math.floor(v/tileSize)*tileSize;
    const geo=terrainTile(world,()=>0,origin(x),origin(z),4);
    const mesh=new Mesh(geo);
    for(let s=10;s<=25;s++){
      const [u,v]=point(s),y=world.surface(u,v);
      const ray=new Raycaster(new Vector3(u,y+10,v),new Vector3(0,-1,0));
      const [hit]=ray.intersectObject(mesh);
      assert.ok(hit&&Math.abs(hit.point.y-y)<.065,'height at '+s+' m');
    }
  });

  test(id+' · a rider can absorb the first roller and pop from the second',()=>{
    const [a,b,angle]=id==='tignes'?[152.19,3098.22,.3789]:[2906.02,1278.91,-.3418];
    const run=new FreeRide(world,true);
    run.place(a,b,angle);
    run.speed=16;
    let peak=0;
    for(let i=0;i<480&&Math.hypot(run.x-a,run.z-b)<50;i++){
      run.step(1/120,{});
      if(Math.hypot(run.x-a,run.z-b)<29)assert.equal(run.air,0);
      peak=Math.max(peak,run.air);
    }
    assert.ok(peak>.25&&peak<1);
    assert.equal(run.falls,0);
  });

  if(id==='tignes')test('pumping the two Double M rollers carries speed and reduces airtime',()=>{
    function pump(timing){
      const r=new FreeRide(world,true);
      r.place(152.19,3098.22,.3789);
      const distance=()=>Math.hypot(r.x-152.19,r.z-3098.22);
      r.speed=16;
      let air=0;
      while(distance()<49&&r.time<5){
        const d=distance(),crest=d<29?18:39;
        r.step(1/120,{tuck:d>crest+timing-6&&d<crest+timing});
        air+=+(r.air>0);
      }
      assert.ok(distance()>=49);
      return {air,speed:r.speed};
    }
    const timed=pump(0),late=pump(6);
    assert.ok(timed.speed>late.speed+.5&&timed.air<late.air);
  });

  test(id+' · the extra terrain keeps lift exits and park lines clear',()=>{
    for(const lift of world.lifts){
      const {x,z}=world.exit(lift);
      assert.equal(world.relief(x,z),0,lift.name);
      assert.equal(world.relief(...lift.points[0]),0,lift.name);
    }
    for(const p of world.parkLines){
      for(let s=0;s<p.length;s+=3)for(const u of [-p.width,0,p.width])
        assert.equal(world.relief(p.x+s*p.fx-u*p.fz,p.z+s*p.fz+u*p.fx),0,p.name);
    }
  });

  if(id==='les-arcs')test('Bosses has staggered peaks and rideable troughs in its mogul field',()=>{
    const {x,z,dx,dz}=world.landforms(-1944,950).find(p=>p.kind==='bumps');
    assert.equal(world.nearest(x,z).piste.surface,'mogul');
    assert.ok(world.relief(x,z)>.35);
    assert.ok(world.relief(x+dx*3.4,z+dz*3.4)<.05);
    assert.ok(world.relief(x+dx*3.4-dz*2.5,z+dz*3.4+dx*2.5)>.3);
  });
}
