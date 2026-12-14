import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Race, finishOptions, slot, raceTime, ordinal, resumable, FINISH, ME } from '../dist/race.js';
import { makeResort, FreeRide } from '../dist/resort.js';

const read = s => readFileSync(new URL('../dist/data/tignes'+s,import.meta.url));
const grid = read('-elevation.bin');
const world = makeResort('tignes',{...JSON.parse(read('.json')),buildings:JSON.parse(read('-buildings.json')),
  lakes:JSON.parse(readFileSync(new URL('../dist/data/lakes.json',import.meta.url))).tignes},
  new Int16Array(grid.buffer,grid.byteOffset,grid.byteLength/2));
const call = (extra={}) => ({t:'start',id:'abc123',by:'Kushmaro',resort:'tignes',x:0,z:0,yaw:0,lift:0,name:'Bollin',fx:0,fz:-400,startsIn:15,slot:1,...extra});

test('finish options are real lift bases below the start, nearest first', () => {
  const run = new FreeRide(world,false);
  const options = finishOptions(world,run.x,run.z,run.altitude);
  assert.ok(options.length>0);
  for(const o of options){
    assert.ok(o.drop>45 && o.distance>180 && o.distance<3600);
    assert.deepEqual([o.fx,o.fz],world.lifts[o.lift].points[0]);
  }
  for(let i=1;i<options.length;i++)assert.ok(options[i].distance>=options[i-1].distance);
});

test('a race call is validated and the countdown is capped', () => {
  assert.ok(Race.valid(call()));
  assert.ok(!Race.valid(call({x:'nope'})));
  assert.ok(!Race.valid(call({lift:1.5})));
  for(const slot of [undefined,0,-1,1.5,'1'])assert.ok(!Race.valid(call({slot})));
  const race = new Race(call({startsIn:9999}),100);
  assert.equal(race.startAt,115);
  assert.ok(race.open(110) && !race.open(116));
});

test('riders line up apart and the first to cross wins on their own clock', () => {
  const race = new Race(call(),0);
  const spots = [0,1,2,3].map(n=>slot(race,n));
  for(let i=1;i<spots.length;i++)assert.ok(Math.hypot(spots[i].x-spots[i-1].x,spots[i].z-spots[i-1].z)>2);
  race.add('peer-k','Kushmaro'); race.add(ME,'Idan'); race.add('peer-d','Dany');
  race.joined=true;
  const rider={x:0,z:0,ride:null};
  assert.equal(race.cross(rider,10),null);              // still counting down
  rider.z=-400+FINISH+1;
  assert.equal(race.cross(rider,30),null);              // not over the line
  rider.z=-390;
  assert.equal(race.cross(rider,40.5),25.5);
  assert.equal(race.cross(rider,41),null);              // only once
  race.result(ME,25.5);
  assert.ok(race.result('peer-k',22.1));
  assert.ok(!race.result('peer-k',20));                  // no second result
  assert.ok(!race.result('peer-d',-3));
  assert.equal(race.place('peer-k'),1);
  assert.equal(race.place(ME),2);
  assert.deepEqual(race.standings().map(r=>r.name),['Kushmaro','Idan','Dany']);
  assert.ok(!race.done());
});

test('simultaneous guests get distinct starts before seeing each other join', () => {
  const host = new Race(call({slot:undefined}),0);
  host.add(ME,'Host');
  const positions = [slot(host)];
  for (const id of ['peer-a','peer-b']) {
    const invite = host.invite(id,0);
    assert.ok(Race.valid(invite));
    const guest = new Race(invite,0);
    guest.add('host','Host');
    guest.add(ME,'Sam');
    positions.push(slot(guest));
  }
  host.add('peer-b','Sam');
  host.add('peer-a','Sam');
  host.remove('peer-a');
  const late = new Race(host.invite('peer-c',8),8);
  assert.equal(late.startAt,host.startAt);
  positions.push(slot(late));
  assert.deepEqual(slot(new Race(host.invite('peer-b',9),9)),positions[2]);
  for (const [i,p] of positions.entries()) for (const q of positions.slice(0,i))
    assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>2);
});

test('two riders with the same name keep their own time', () => {
  const race = new Race(call(),0);
  race.add('peer-a','Sam'); race.add('peer-b','Sam'); race.add('peer-a','Sam');
  assert.equal(race.riders.size,2);
  assert.ok(race.result('peer-a',30));
  assert.ok(race.result('peer-b',31.5));
  assert.deepEqual(race.standings().map(r=>[r.id,r.name,r.time]),[['peer-a','Sam',30],['peer-b','Sam',31.5]]);
  assert.ok(race.remove('peer-x')===false);
  // Leaving removes only that rider, and never a finisher.
  const again = new Race(call({id:'xyz789'}),0);
  again.add('peer-a','Sam'); again.add('peer-b','Sam');
  assert.ok(again.remove('peer-b'));
  assert.deepEqual(again.standings().map(r=>r.id),['peer-a']);
  assert.ok(again.result('peer-a',40) && !again.remove('peer-a'));
});

test('Keep riding dismisses a withdrawn or finished race, including during countdown', () => {
  for(const now of [5,20,40]){
    const race = new Race(call(),0);
    race.add(ME,'Sam'); race.joined=true;
    if(now===40)assert.equal(race.cross({x:0,z:-400},now),25);
    else assert.ok(race.withdraw());
    assert.ok(!race.open(now));
    race.dismiss();
    assert.ok(race.dismissed);
  }
});

test('jumping to the finish cannot post a time, skiing to it still does', () => {
  // 400 m race: nothing on skis covers it in under 10 s.
  const race = new Race(call(),0);
  race.add(ME,'Idan'); race.joined=true;
  const rider={x:0,z:-395,ride:null};                    // a map jump lands inside the finish radius
  assert.equal(race.cross(rider,15.1),null);
  assert.ok(!race.result('peer-cheat',.1,'Cheat'));       // a peer's impossible time is refused too
  // Moving by map, Go to, restart or resort change withdraws you first.
  assert.ok(race.withdraw());
  assert.ok(!race.withdraw());
  assert.ok(race.withdrawn && !race.joined);
  assert.equal(race.cross(rider,60),null);
  assert.equal(race.place(ME),0);
  // A fresh joined race to the same lift, skied down, finishes normally.
  const ski = new Race(call({id:'ski001'}),0);
  ski.add(ME,'Idan'); ski.joined=true;
  const skier={x:0,z:0,ride:null};
  for(let t=15;t<60 && ski.finished===null;t+=.1){ skier.z-=1.6; ski.cross(skier,t); }
  assert.ok(ski.finished>20 && ski.finished<30);
});

test('a ride is reused only while its scene is live on the same mountain', () => {
  const world={}, other={}, run={free:true}, scene={};
  assert.ok(resumable('riding',run,world,world,scene));
  assert.ok(resumable('paused',run,world,world,scene));
  assert.ok(!resumable('home',run,world,world,scene));    // Main menu, then Go to
  assert.ok(!resumable('riding',run,world,world,null));   // view disposed
  assert.ok(!resumable('riding',run,world,other,scene));  // different resort
  assert.ok(!resumable('riding',{free:false},world,world,scene));
  assert.ok(!resumable('riding',null,world,world,scene));
});

test('times and places read well', () => {
  assert.equal(raceTime(83.456),'1:23.46');
  assert.deepEqual([1,2,3,4,11,12,13,21,22].map(ordinal),['1st','2nd','3rd','4th','11th','12th','13th','21st','22nd']);
});
