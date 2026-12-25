import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scene, Vector3 } from '../dist/vendor/three.module.js';
import { makeScenery } from '../dist/scenery.js';
import { createLandscape } from '../dist/landscape.js';
import { areaAt, FreeRide, makeResort, treeSurvey } from '../dist/resort.js';
import { release } from '../dist/kit.js';

const read=file=>readFileSync(new URL('../dist/data/'+file,import.meta.url));
const tracks=JSON.parse(read('off-piste.json'));
const ways={
  tignes:[256863936,245660040],
  'val-disere':[52876754,52876760,56681460,1484652450,228825819],
  'les-arcs':[1101226944,220869851]
};

for(const id of ['tignes','les-arcs']){
  const grid=read(id+'-elevation.bin');
  const heights=new Int16Array(grid.buffer,grid.byteOffset,grid.byteLength/2);
  const world=makeResort(id,{...JSON.parse(read(id+'.json')),offPiste:tracks[id],
    treeCover:treeSurvey(read(id+'-woodland.bin'),heights.length/901-1),
    buildings:JSON.parse(read(id+'-buildings.json')),venues:JSON.parse(read(id+'-venues.json')),
    lakes:JSON.parse(read('lakes.json'))[id]
  },heights);

  test(id+' · off-piste ways stay distinct from pistes and follow the mapped terrain',()=>{
    for(const area of id==='tignes'?['tignes','val-disere']:[id]){
      const local=world.offPiste.filter(r=>areaAt(id,...r.points[0])===area);
      assert.deepEqual(local.map(r=>r.sources).sort(),ways[area].map(n=>['way/'+n]).sort());
    }
    if(id==='tignes'){
      const route=world.offPiste.find(r=>r.name==='Envers de Cugnaï');
      assert.deepEqual(route.sources,['way/52876760']);
      assert.ok(world.pistes.some(p=>p.name==='Cugnaï'&&p.sources[0]==='way/30708204'));
    }
    for(const {points,name,sources,kind} of world.offPiste){
      assert.equal(kind,sources[0]==='way/1101226944'?'Ski tour descent':'Off-piste',name);
      assert.equal(areaAt(id,...points[0]),areaAt(id,...points[Math.floor(points.length/2)]),name);
      assert.ok(world.ground(...points[0])>world.ground(...points.at(-1)),name);
      for(let i=1;i<points.length;i++){
        const [x,z]=points[i-1],[a,b]=points[i],steps=Math.ceil(Math.hypot(a-x,b-z));
        for(let j=0;j<=steps;j++){
          const u=x+(a-x)*j/steps,v=z+(b-z)*j/steps;
          assert.ok(u> -9000&&u<world.east&&Math.abs(v)<9000,name);
          assert.ok(!world.water(u,v)&&!world.houseAt(u,v,1),name);
        }
      }
    }
  });

  test(id+' · off-piste launches clear the first ten seconds of a straight tuck',t=>{
    const scene=new Scene(),shade={clear(){},stamp(){},building(){}};
    t.after(()=>release(scene));
    const noise={userData:{sky:{skySun:{value:new Vector3(-.6,.7,-.3)}}}};
    const update=createLandscape(world,scene,makeScenery(),shade,()=>0,noise);
    for(const start of world.offPiste){
      const run=new FreeRide(world,true,()=>{},start),[[x,z],[a,b]]=start.points;
      assert.deepEqual([run.x,run.z],[x,z],start.name);
      assert.equal(run.yaw,Math.atan2(a-x,z-b),start.name);
      for(let i=0;i<1200;i++){
        update(run);
        run.step(1/120,{tuck:true});
      }
      assert.equal(run.falls,0,start.name);
      assert.ok(Math.hypot(run.x-x,run.z-z)>50,start.name);
    }
  });
}
