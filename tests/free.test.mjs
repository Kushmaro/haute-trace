import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeResort, FreeRide, liftName, areaAt, areaStart } from '../dist/resort.js';
import { liftKind } from '../dist/lifts.js';
import { snapshot, placeOf } from '../dist/net.js';
import { slot, finishOptions } from '../dist/race.js';
import { footprintGeometry } from '../dist/scenery.js';
import { contains } from '../dist/footprints.js';
import { Mesh, Raycaster, Vector3 } from '../dist/vendor/three.module.js';

const dt = 1/60;
function advance(run, seconds, keys = {}) {
  for (let i=0; i<seconds*60; i++) run.step(dt,keys);
}

for (const [id, first, altitude] of [['tignes','Double M',2822], ['les-arcs','Aiguille Rouge',3208]]) {
  const read = suffix => readFileSync(new URL('../dist/data/'+id+suffix,import.meta.url));
  const grid = read('-elevation.bin');
  const heights = new Int16Array(grid.buffer, grid.byteOffset, grid.byteLength/2);
  const columns=id==='tignes'?1201:901;
  const buildings=JSON.parse(read('-buildings.json'));
  const lakes=JSON.parse(readFileSync(new URL('../dist/data/lakes.json',import.meta.url)))[id];
  const venues=JSON.parse(read('-venues.json'));
  const world = makeResort(id, {...JSON.parse(read('.json')),buildings,lakes,venues}, heights);

  test(id+' · fast snow sampling keeps mapped boundaries and overlapping area priority',()=>{
    const areas=world.areas.map(area=>{
      const xs=area.points.map(p=>p[0]),zs=area.points.map(p=>p[1]);
      return {area,l:Math.min(...xs),r:Math.max(...xs),t:Math.min(...zs),b:Math.max(...zs)};
    });
    function check(x,z){
      const original=areas.find(a=>x>=a.l&&x<=a.r&&z>=a.t&&z<=a.b&&contains(a.area.points,x,z));
      assert.equal(world.area(x,z),original?.area);
    }
    for(const {area} of areas)for(const [x,z] of area.points){
      check(x,z);
      check(x+.01,z-.01);
      check(x-10,Math.floor(z/20)*20);
    }
  });

  test(id+' · surveyed walls leave a rideable lane along every mapped piste',()=>{
    assert.ok(world.houses.length>400);
    for(const house of world.houses){
      // The centre of an L-shaped block can be open snow.
      for(const [x,z] of house.rings[0])assert.ok(world.houseAt(x,z,.01));
    }
    for(const {points,name} of world.pistes)for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1],[u,v]=points[i];
      const steps=Math.ceil(Math.hypot(u-x,v-z));
      for(let j=0;j<=steps;j++){
        const t=steps?j/steps:0;
        assert.ok(!world.houseAt(x+t*(u-x),z+t*(v-z),1.45),name);
      }
    }
  });

  test(id+' · all mapped race starts have nine distinct positions outside walls',()=>{
    for(const piste of world.pistes){
      const [x,z]=piste.points[0];
      for(const {fx,fz} of finishOptions(world,x,z,world.ground(x,z))){
        const race={x,z,yaw:Math.atan2(fx-x,z-fz)}, positions=[];
        for(let i=0;i<9;i++){
          const p=slot(race,i,world);
          assert.ok(p && !world.houseAt(p.x,p.z,1),piste.name+' slot '+i);
          for(const q of positions)assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>2);
          positions.push(p);
        }
      }
    }
  });

  if(id==='les-arcs')test('Arc 1950 keeps its actual buildings and the hotel wings',()=>{
    const village=buildings.filter(([x,z])=>x>1250&&x<1430&&z>-1030&&z<-700);
    assert.ok(village.length>=19);
    for(const row of village)assert.ok(world.houses.some(h=>h.rings===row[6]));
    assert.ok(world.houseAt(1226,-908));
    assert.ok(world.houseAt(1255,-925));
    assert.ok(!world.houseAt(1235,-938)); // notch between wings
    assert.ok(!world.houseAt(1696.866,-640.015)); // Route des Lanchettes
    const r=new FreeRide(world,false);
    r.place(22.7163,1546.57,0); // Tuffes: real wall inside estimated width
    assert.ok(world.houseAt(r.x,r.z));
    assert.ok(!r.piste);
  });

  if(id==='les-arcs')test('skis and snowboard can follow all three sections of Rue de la Piste des Étoiles',()=>{
    const streets=world.pistes.filter(p=>p.name==='Rue de la Piste des Étoiles');
    assert.equal(streets.length,3);
    for(const piste of streets)for(const board of [false,true]){
      const run=new FreeRide({...world,obstacle:world.houseAt},board,undefined,piste);
      for(const [x,z] of piste.points.slice(1)){
        for(let i=0;i<60*20 && Math.hypot(x-run.x,z-run.z)>1.5;i++){
          const angle=Math.atan2(x-run.x,run.z-z)-run.yaw;
          const error=Math.atan2(Math.sin(angle),Math.cos(angle));
          const steer=Math.max(-1,Math.min(1,error*2.7));
          run.step(dt,{steer,brake:run.speed>4||Math.abs(error)>.68,tuck:run.speed<3.6});
          assert.ok(!world.houseAt(run.x,run.z,1));
        }
        assert.ok(Math.hypot(x-run.x,z-run.z)<=1.5);
      }
      assert.equal(run.falls,0);
    }
  });

  if(id==='tignes')test('Lavachet keeps the passage behind the start clear',()=>{
    const p=world.pistes.find(p=>p.name.startsWith('Chemin vers le Lavachet'));
    const r=new FreeRide(world,false,undefined,p);
    const friend=world.behind(r.x,r.z,r.yaw);
    assert.ok(!world.houseAt(friend.x,friend.z,1));
    assert.ok(!world.houseAt(1077.56,-1234.335));
  });

  if(id==='tignes')test('Tovière → Creux → Tommeuses → Henri is a continuous snowboard trip',()=>{
    const run=new FreeRide(world,true,undefined,world.lifts.find(l=>l.name==='Tovière'));
    const follow=points=>{
      for(const [x,z] of points){
        for(let i=0;i<60*90&&Math.hypot(x-run.x,z-run.z)>5;i++){
          const angle=Math.atan2(x-run.x,run.z-z)-run.yaw;
          const error=Math.atan2(Math.sin(angle),Math.cos(angle));
          const steer=Math.max(-1,Math.min(1,error*2.7));
          run.step(dt,{steer,brake:run.speed>8||Math.abs(error)>.73,tuck:run.speed<6,boost:run.speed<2.1});
        }
        assert.ok(Math.hypot(x-run.x,z-run.z)<=5);
      }
    };
    run.boardLift();
    run.step(run.ride.seconds,{});
    assert.equal(run.piste.name,'Creux');
    follow(run.piste.points.slice(1));
    assert.equal(areaAt(id,run.x,run.z),'val-disere');
    assert.equal(run.station.name,'Tommeuses');
    run.boardLift();
    run.step(run.ride.seconds,{});
    follow(run.piste.points.slice(1)); // summit connector
    follow(world.pistes.find(p=>p.name==='Henri').points);
    assert.equal(areaAt(id,run.x,run.z),'tignes');
    assert.equal(run.station.name,'Tufs');
    assert.equal(run.falls,0);
  });

  if(id==='tignes')test('Val village lifts, the Leissières return chair and the eastern glacier use the shared grid',()=>{
    const start=areaStart(world,'val-disere');
    assert.equal(start.name,'Olympique');
    assert.equal(liftKind(start).code,'3S');
    for(const name of ['Daille','Olympique','Laisinant','Fornet']){
      const [x,z]=world.lifts.find(l=>l.name===name).points[0];
      assert.equal(areaAt(id,x,z),'val-disere');
      assert.ok(world.houses.some(h=>h.detailed&&Math.hypot(h.x-x,h.z-z)<400));
    }
    const lift=world.lifts.find(l=>l.name==='Leissières');
    const run=new FreeRide(world,true,undefined,lift);
    for(const reverse of [false,true]){
      run.boardLift();
      assert.equal(run.ride.reverse,reverse);
      run.step(run.ride.seconds/4,{});
      const mate=placeOf(world,snapshot(run,id,'Rider'));
      assert.deepEqual([mate.x,mate.z,mate.yaw],[run.x,run.z,run.yaw]);
      run.boardLift(); // skip to the opposite terminal
      const [x,z]=lift.points.at(reverse?0:-1);
      assert.ok(Math.hypot(run.x-x,run.z-z)<45);
    }
    const glacier=new FreeRide(world,true,undefined,world.pistes.find(p=>p.name==='Pissaillas'));
    const top=glacier.altitude;
    advance(glacier,3,{tuck:true});
    assert.ok(glacier.x>11000&&top>3000&&glacier.altitude<top-1);
    assert.ok(glacier.speed>5);
    for(const line of [...world.pistes,...world.lifts])for(const [x,z] of line.points){
      assert.ok(x<world.east-100&&x> -8900&&Math.abs(z)<8900);
    }
  });

  test(id+' · lake outlines agree with local terrain heights',()=>{
    const coverage=new Map();
    for(let i=0;i<heights.length;i++){
      if(!world.water((i%columns-450)*20,(Math.floor(i/columns)-450)*20))continue;
      coverage.set(heights[i],(coverage.get(heights[i])||0)+1);
    }
    for(const lake of lakes.slice(0,2))assert.ok(coverage.get(lake.height)>20,lake.name);
  });

  test(id+' · real piste starts align with the east/south elevation grid', () => {
    const run = new FreeRide(world,false);
    assert.equal(run.start.name, first);
    assert.ok(Math.abs(run.altitude-altitude)<2);
    assert.equal(heights.length,columns*901);
    const k=450*columns+450;
    assert.equal(world.ground(0,0), heights[k]);
    assert.equal(world.ground(10,10), (heights[k]+heights[k+1]+heights[k+columns]+heights[k+columns+1])/4);
    for(const piste of world.pistes) {
      const start = new FreeRide(world,true,undefined,piste);
      assert.deepEqual([start.x,start.z], piste.points[0]);
      assert.equal(start.piste, piste);
      assert.ok(Number.isFinite(start.yaw));
      assert.ok(start.altitude>400 && start.altitude<4000);
      assert.ok(world.cleared(start.x,start.z));
    }
  });

  test(id+' · every lift boards, follows its route, and unloads at the top or when skipped', () => {
    for(const lift of world.lifts) for(const skip of [false,true]) {
      const events=[];
      const run = new FreeRide(world,skip,(...args)=>events.push(args),lift);
      assert.ok(!world.houseAt(run.x,run.z));
      run.boardLift();
      assert.equal(run.ride.lift,lift);
      assert.equal(run.ride.t,0);
      const mid = lift.at(.5);
      run.step(run.ride.seconds/2,{steer:1,brake:true});
      assert.deepEqual([run.x,run.altitude,run.z], [mid.x,mid.y,mid.z]);
      if(skip) run.boardLift();
      else run.step(run.ride.seconds/2,{});
      const [x,z] = lift.points.at(-1);
      assert.equal(run.ride,null);
      assert.ok(!world.houseAt(run.x,run.z));
      const offset=Math.hypot(run.x-x,run.z-z);
      assert.ok(offset>=11 && offset<=70, liftName(world,lift));
      assert.equal(run.altitude,world.surface(run.x,run.z));
      assert.equal(run.speed,0);
      assert.deepEqual(events,[['land',lift.bidirectional?'Arrived':'Summit',liftName(world,lift)]]);
    }
  });

  test(id+' · steer a mapped descent to its lift and ride back without relocating', () => {
    const name=id==='tignes'?'Bollin':'Combettes';
    const piste=world.pistes.find(p=>p.name===name);
    const run=new FreeRide(world,id==='les-arcs',undefined,piste);
    const start=run.altitude;
    for (const [x,z] of piste.points.slice(1)) {
      for (let frame=0;frame<60*90 && Math.hypot(x-run.x,z-run.z)>8;frame++) {
        const angle=Math.atan2(x-run.x,run.z-z)-run.yaw;
        const error=Math.atan2(Math.sin(angle),Math.cos(angle));
        const steer=Math.abs(error)>.07?Math.sign(error):0;
        run.step(dt,{steer,tuck:run.speed<7,brake:run.speed>10||Math.abs(error)>1});
      }
      assert.ok(Math.hypot(x-run.x,z-run.z)<=8);
    }
    assert.ok(start-run.altitude>85);
    assert.equal(run.station?.name,name);
    const bottom=run.altitude;
    run.boardLift();
    advance(run,run.ride.seconds+1);
    assert.equal(run.ride,null);
    assert.ok(run.altitude>bottom+75);
    advance(run,2,{tuck:true});
    assert.ok(run.speed>0);
  });
}

test('courtyards are open in the 3D mesh, and only the walled side of a run narrows',()=>{
  const rings=[[[4,-8],[14,-8],[14,8],[4,8]],[[7,-3],[7,3],[11,3],[11,-3]]];
  const w=makeResort('tignes',{
    pistes:[{name:'Double M',level:'easy',points:[[0,50],[0,-50]]}],areas:[],lifts:[],
    buildings:[[9,0,10,16,0,12,rings]]
  },new Int16Array(901*901).fill(2100));
  assert.ok(w.houseAt(5,0));
  assert.ok(!w.houseAt(9,0));
  const mesh=new Mesh(footprintGeometry(w,w.houses));
  const roof=x=>new Raycaster(new Vector3(x,2140,0),new Vector3(0,-1,0)).intersectObject(mesh);
  assert.ok(roof(5).length);
  assert.equal(roof(9).length,0);
  assert.equal(w.pisteWidth(w.nearest(6,0),6,0),3.25);
  assert.equal(w.pisteWidth(w.nearest(-6,0),-6,0),17);
  // Neither the chase camera nor a friend can cross the wall into the courtyard.
  assert.equal(w.clearDistance(0,0,1,0,10,.4),3.6);
  // A step into the building must return the deck to the side it hit.
  for(const [x,expected] of [[3.65,3.24],[4.12,3.24],[6.91,7.76],[7.25,7.76],[11.1,10.24]]){
    const contact=w.wallContact(x,0,.76);
    assert.ok(Math.abs(contact.x-expected)<1e-6);
    assert.equal(contact.z,0);
    assert.ok(!w.houseAt(contact.x,contact.z,.75));
  }
  assert.equal(w.wallContact(9,0,.76),undefined);
  const friend=w.behind(0,0,-Math.PI/2);
  assert.ok(friend.x<4 && !w.houseAt(friend.x,friend.z));
});

// Flat snow isolates rider input from the local steepness of real mountain terrain.
const flat = makeResort('tignes', {
  pistes: [
    {name:'Double M',points:[[0,0],[0,-500]]},
    {name:'East',points:[[120,0],[120,-500]]}
  ],
  lifts:[{name:'Chair',type:'chair_lift',points:[[0,0],[0,-500]]}], areas:[]
}, new Int16Array(901*901).fill(2100));

// A steady 12% slope down to the south, so facing north (yaw 0) is uphill.
const rising = new Int16Array(901*901);
for(let j=0;j<901;j++)rising.fill(2400-Math.round((j-450)*20*.12),j*901,j*901+901);
const hill = makeResort('tignes', {
  pistes: [{name:'Double M',points:[[0,-400],[0,400]]}], lifts:[], areas:[]
}, rising);

test('a wipeout stops at the map edge and manual recovery still works mid-slide',()=>{
  const run=new FreeRide(flat,true);
  run.place(80,-8899,0);
  run.speed=28;
  run.fall();
  advance(run,1.25);
  assert.ok(run.z>=-8900&&run.z< -8899);
  assert.equal(run.x,80);
  run.fall();
  run.recover();
  assert.equal(run.crash,0);
  assert.equal(run.piste.name,'East');
});

for(const board of [false,true]) {
  const sport = board ? 'Snowboard' : 'Skis';

  test(sport+' · stand up where the fall ends and return to a piste only on request',()=>{
    const run=new FreeRide(flat,board);
    run.place(80,-150,0);
    run.speed=20;
    run.fall();
    advance(run,.75);
    const {x,z,yaw}=run;
    assert.ok(run.crash&&x===80&&(board?z< -150:z===-150));
    advance(run,.5);
    assert.deepEqual([run.x,run.z,run.yaw,run.speed,run.crash],[x,z,yaw,0,0]);
    assert.ok(run.powder&&!run.piste);
    advance(run,.5,{tuck:true});
    assert.ok(run.speed>0);
    run.recover();
    assert.equal(run.piste.name,'East');
    assert.equal(run.x,120);
  });

  test(sport+' · a tree collision leaves the rider on the near side of the trunk',()=>{
    const obstacleAt=(x,z)=>z<=-151?{kind:'tree',top:2110}:null;
    const run=new FreeRide({...flat,obstacleAt},board);
    run.place(80,-150,0);
    run.immune=0;
    run.speed=20;
    advance(run,1.5);
    assert.equal(run.falls,1);
    assert.equal(run.crash,0);
    assert.ok(run.x===80&&run.z< -150&&!obstacleAt(run.x,run.z));
  });

  test(sport+' · turn freely, push across open snow, brake and recover to the closest piste', () => {
    const run = new FreeRide(flat,board);
    advance(run,5,{steer:1});
    assert.ok(run.yaw>2*Math.PI);
    assert.equal(run.speed,0);
    run.place(0,-150,Math.PI/2);
    advance(run,11,{tuck:true});
    assert.ok(run.x>60 && run.x<100);
    assert.ok(!run.piste);
    run.boardLift();
    assert.equal(run.ride,null);
    advance(run,1,{brake:true,tuck:true});
    assert.equal(run.speed,0);
    run.recover();
    assert.equal(run.piste.name,'East');
    assert.equal(run.x,120);
    assert.ok(Math.abs(run.z+150)<.001);
  });

  test(sport+(board?' · Shift scoots with the back foot as hard as a push, standing up':' · Shift skates you off the flat faster than a push')+', then only tucks above about 30 km/h', () => {
    const push=new FreeRide(flat,board), skate=new FreeRide(flat,board);
    for(const r of [push,skate])r.place(0,-150,Math.PI/2);
    advance(push,4,{tuck:true});
    advance(skate,4,{boost:true});
    if(board){
      // A board can't skate: the scoot is the push, but you ride it upright.
      assert.ok(Math.abs(skate.speed-push.speed)<.05,'scoot '+skate.speed.toFixed(1)+' = push '+push.speed.toFixed(1));
      const scoot=new FreeRide(flat,board);scoot.place(0,-150,Math.PI/2);
      advance(scoot,.5,{boost:true});
      assert.equal(scoot.gait,'scoot');
      assert.ok(scoot.tuck<.1&&scoot.stride>.8,'upright, striding');
    }else{
      assert.ok(skate.speed>push.speed+1.5,'skating '+skate.speed.toFixed(1)+' beats pushing '+push.speed.toFixed(1));
      assert.ok(skate.speed<9.2,'skating alone tops out near 30 km/h: '+(skate.speed*3.6).toFixed(0));
      assert.equal(skate.gait,'','past 30 km/h the strides stop');
      const early=new FreeRide(flat,board);early.place(0,-150,Math.PI/2);
      advance(early,.5,{boost:true});
      assert.equal(early.gait,'skate');
    }
    // At speed Shift is a tuck and nothing more.
    const tucked=new FreeRide(flat,board), shifted=new FreeRide(flat,board);
    for(const r of [tucked,shifted]){r.place(0,-150,Math.PI/2);r.speed=15;}
    advance(tucked,2,{tuck:true});
    advance(shifted,2,{boost:true});
    assert.ok(shifted.speed<=tucked.speed+1e-9,'no boost at 54 km/h');
    assert.equal(shifted.gait,'');
  });

  test(sport+' · stopped facing uphill, Shift walks you up at walking pace', () => {
    const run=new FreeRide(hill,board);
    run.place(0,-150,0);
    const start=run.z;
    advance(run,1,{});
    assert.equal(run.speed,0,'gravity alone does not roll you uphill');
    advance(run,4,{boost:true});
    assert.equal(run.gait,'walk');
    const climbed=start-run.z, pace=climbed/4;
    assert.ok(pace>(board?.6:.9)&&pace<(board?1.1:1.6),'climbs at '+pace.toFixed(2)+' m/s');
    assert.ok(run.tuck<.1,'walks upright');
    // Carried up the rise faster than a walk, Shift adds nothing: you coast down to walking pace.
    const coast=new FreeRide(hill,board), still=new FreeRide(hill,board);
    for(const r of [coast,still]){r.place(0,-150,0);r.speed=6;}
    advance(coast,.4,{boost:true});advance(still,.4,{});
    assert.ok(coast.speed<=still.speed+1e-9&&coast.speed<6,'no push uphill: '+coast.speed.toFixed(2));
    // Let go and you stop where you are; turn downhill and Shift skates or scoots again.
    advance(run,2,{});
    assert.equal(run.speed,0);
    run.place(run.x,run.z,Math.PI);
    advance(run,.5,{boost:true});
    assert.equal(run.gait,board?'scoot':'skate');
  });

  test(sport+' · holding the carve key keeps speed through the same turns that skid', () => {
    const ride=keys=>{
      const r=new FreeRide(flat,board);
      r.place(0,-150,Math.PI/2);r.speed=18;
      for(let i=0;i<4;i++)advance(r,.9,{...keys,steer:i%2?-1:1});
      return r;
    };
    const skid=ride({}), carve=ride({carve:true});
    assert.ok(carve.speed>skid.speed+2.5,'carve '+carve.speed.toFixed(1)+' vs skid '+skid.speed.toFixed(1));
    assert.ok(Math.abs(carve.slip)<Math.abs(skid.slip)+1e-9);
    // You can see it: a carve lays the rider over further than a skid ever does.
    const lean=keys=>{const r=new FreeRide(flat,board);r.place(0,-150,Math.PI/2);r.speed=18;let most=0;
      for(let i=0;i<60;i++){r.step(1/60,{...keys,steer:1});most=Math.max(most,Math.abs(r.edge));}return most;};
    assert.ok(lean({carve:true})>lean({})+.3,'carve lean '+lean({carve:true}).toFixed(2)+' vs skid '+lean({}).toFixed(2));
  });

  test(sport+' · braking builds up, holds the rider and fades out on release', () => {
    const run = new FreeRide(flat,board);
    run.place(0,-150,Math.PI/2);
    run.speed=20;
    const decel=keys=>{const before=run.speed;run.step(dt,keys);return (before-run.speed)/dt;};
    const first=decel({brake:true});
    assert.ok(first<6,'first step brakes gently: '+first.toFixed(1)+' m/s²');
    advance(run,.3,{brake:true});
    const held=decel({brake:true});
    assert.ok(held>14,'held brake reaches near full: '+held.toFixed(1)+' m/s²');
    assert.ok(run.brakeAmount>.9);
    const released=decel({});
    assert.ok(released>0 && released<held,'release fades rather than snapping off');
    advance(run,.5,{});
    assert.ok(run.brakeAmount<.02);
    run.speed=20;
    advance(run,2,{brake:true});
    assert.equal(run.speed,0);
  });

  test(sport+' · a charged jump blocks boarding until landing and riding has no countdown', () => {
    const events=[];
    const run = new FreeRide(flat,board,e=>events.push(e));
    advance(run,2,{tuck:true,jump:true});
    run.step(dt,{tuck:true});
    assert.ok(run.air>0 && run.altitude>2100 && run.station);
    run.boardLift();
    assert.equal(run.ride,null);
    advance(run,2,{grab:true});
    assert.equal(run.air,0);
    assert.ok(run.score>0);
    run.boardLift();
    assert.equal(run.ride.lift,flat.lifts[0]);
    run.boardLift();
    advance(run,240,{brake:true});
    advance(run,1,{tuck:true});
    assert.ok(run.speed>0);
    assert.ok(!events.includes('finish'));
  });
}
