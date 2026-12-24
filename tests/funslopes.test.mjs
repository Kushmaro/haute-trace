import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeResort } from '../dist/resort.js';
import { Scene, Vector3, Raycaster } from '../dist/vendor/three.module.js';
import { FUN_SLOPES, funProps, slalomClock } from '../dist/funslopes.js';

// The real Tignes network on a flat mountain: the fun slopes follow their hosts.
const data=JSON.parse(readFileSync(new URL('../dist/data/tignes.json',import.meta.url),'utf8'));
const heights=new Int16Array(901*901).fill(2100);
const world=makeResort('tignes',data,heights);
const slope=name=>world.pistes.find(p=>p.name===name);
const near=(p,[x,z])=>Math.min(...p.points.map(([a,b])=>Math.hypot(a-x,b-z)));

test('Tignes gets its two real fun slopes, from the real lifts, and nowhere else does', () => {
  const heroes=slope('Animaux Super-Héros'), kastle=slope('Kästle Race Track');
  assert.ok(heroes&&kastle);
  const lift=name=>world.lifts.find(l=>l.name===name).points;
  // Animaux Super-Héros leaves from the top of the Bollin chairlift.
  assert.ok(near(heroes,lift('Bollin').at(-1))<60,'from the Bollin top');
  // Kästle sits at the foot of Palafour, at the bottom of the Anémone piste.
  assert.ok(near(kastle,lift('Palafour')[0])<120,'at the foot of Palafour');
  assert.ok(heroes.park==='fun'&&kastle.park==='fun');
  assert.equal(world.pistes.filter(p=>p.fun).length,2,'added once');
  makeResort('tignes',data,heights);
  assert.equal(data.pistes.filter(p=>p.fun).length,2,'a second build adds nothing');
  assert.deepEqual(Object.keys(FUN_SLOPES),['tignes']);
});

test('the fun slopes run beside their hosts, never on top of them', () => {
  for(const p of world.pistes.filter(p=>p.fun)){
    let clear=0;
    for(const [x,z] of p.points){
      const path=world.nearest(x,z,60);
      if(path.piste===p)clear++;
    }
    assert.ok(clear/p.points.length>.9,p.name+' is its own track '+clear+'/'+p.points.length);
  }
});

test('whoops rise and fall, and the slope winds', () => {
  const p=slope('Animaux Super-Héros'), [a,b]=p.fun.whoops[0];
  // Height above the bare ground on the slope's centre line, a distance down it.
  const at=along=>{
    const i=p.at.findIndex(v=>v>=along), t=(along-p.at[i-1])/(p.at[i]-p.at[i-1]);
    const [x0,z0]=p.points[i-1],[x1,z1]=p.points[i], x=x0+(x1-x0)*t, z=z0+(z1-z0)*t;
    return world.surface(x,z)-world.ground(x,z);
  };
  // Inside the whoops the snow swells well above the plain groomed track.
  const lift=[];
  for(let s=a+1;s<b-1;s+=1.5)lift.push(at(s));
  assert.ok(Math.max(...lift)>.35&&Math.min(...lift)<.05&&at(a-15)<.05,'whoops '+lift.map(v=>v.toFixed(2)));
  const bent=p.points.some((_,i)=>i>2&&Math.abs(p.bends[i])>.02);
  assert.ok(bent,'the slope bends');
});

test('the parallel slalom times you from the start banner to the line and keeps your best', () => {
  const p=slope('Kästle Race Track'), {start,finish}=p.fun.slalom, clock=slalomClock(p,p.fun.slalom);
  const at=(along,across=0)=>{
    const i=p.at.findIndex(v=>v>=along), [x,z]=p.points[i], [a,b]=p.points[i+1]||p.points[i-1];
    const yaw=Math.atan2(a-x,z-b);
    return {x:x+Math.cos(yaw)*across,z:z+Math.sin(yaw)*across};
  };
  // Ride down at 10 m/s, drifting a little out of the lane halfway.
  const descend=(speed,drift=0)=>{
    const events=[];
    for(let t=0,s=start-3;s<finish+6;t+=.05,s+=speed*.05){
      const e=clock.step({...at(s,s>70&&s<80?drift:0),time:t,speed,air:0});
      if(Object.keys(e).length)events.push({...e,t});
    }
    return events;
  };
  const first=descend(10,p.width+4);
  assert.deepEqual(first.map(e=>Object.keys(e).filter(k=>k!=='t'&&k!=='best')[0]),['start','finish']);
  const time=first[1].finish;
  assert.ok(Math.abs(time-(finish-start)/10)<.6,'about '+(finish-start)/10+' s, got '+time);
  assert.equal(clock.best,time);
  descend(8);
  assert.equal(clock.best,time,'a slower run keeps the best');
  // Back at the top mid-run (the map, or R): the clock starts again from the banner.
  clock.step({...at(start+30),time:100,speed:10,air:0});
  clock.step({...at(start+2),time:101,speed:10,air:0});
  assert.equal(clock.running,101);
  // Leaving the course for the next piste ends the run without a time.
  const off=[];
  for(let t=0,s=start-3;s<finish+6;t+=.05,s+=.5){
    const e=clock.step({...at(s,s>60?40:0),time:t,speed:10,air:0});
    if(Object.keys(e).length)off.push(e);
  }
  assert.ok(off.some(e=>e.dnf)&&!off.some(e=>e.finish!==undefined));
});

test('all five padded tunnels meet the real snow on both flanks and leave the riding line open',t=>{
  const grid=readFileSync(new URL('../dist/data/tignes-elevation.bin',import.meta.url));
  const map=makeResort('tignes',JSON.parse(readFileSync(new URL('../dist/data/tignes.json',import.meta.url))),
    new Int16Array(grid.buffer,grid.byteOffset,grid.byteLength/2));
  // Isolate tunnel meshes without constructing the slalom banner canvas.
  map.parks=map.parks.filter(p=>p.fun).map(p=>({...p,fun:{theme:p.fun.theme,tunnels:p.fun.tunnels}}));
  globalThis.document={};
  t.after(()=>{delete globalThis.document;});
  const scene=new Scene();
  funProps(map,scene);
  scene.updateMatrixWorld();
  const arches=scene.children[0].children;
  assert.equal(arches.length,5);
  const widths=map.parks.flatMap(p=>p.fun.tunnels.map(()=>p.width));
  arches.forEach((arch,i)=>{
    const w=widths[i];
    function distance(x,z,y,side){
      const o=arch.localToWorld(new Vector3(x,0,z));
      o.y=map.surface(o.x,o.z)+y;
      const d=new Vector3(side,side?0:1,0).transformDirection(arch.matrixWorld);
      return new Raycaster(o,d).intersectObject(arch)[0]?.distance;
    }
    for(const z of [-3.6,-1.2,0,1.2,3.6]){
      assert.ok(distance(0,z,.05,0)>4.4,'open crown');
      for(const side of [-1,1]){
        const x=side*(w-.2);
        assert.ok(distance(x,z,.08,side)<1.5,'skirt reaches the snow');
        assert.ok(distance(x,z,.05,0)>1.85,'full width clears the rider');
      }
    }
    assert.ok(arch.castShadow&&arch.receiveShadow);
    assert.ok(arch.geometry.index.count/3<5500);
    assert.equal(arch.material,arches[0].material);
  });
});
