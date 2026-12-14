import test from 'node:test';
import assert from 'node:assert/strict';
import { makeResort, FreeRide } from '../dist/resort.js';
import { parkKind, kicker, SNOW } from '../dist/parks.js';
import { obstacleTop } from '../dist/landscape.js';

// A gentle, even slope (rising to the north) with a park, a boardercross and a plain piste side by side.
const heights=new Int16Array(901*901);
for(let j=0;j<901;j++)heights.fill(2400-Math.round((j-450)*20*.12),j*901,j*901+901);
const world=makeResort('tignes',{
  pistes:[
    {name:'Double M',level:'easy',points:[[0,-600],[0,600]]},
    {name:'Snow Park',level:'easy',points:[[300,-600],[300,600]]},
    {name:'Boarder Cross',level:'intermediate',points:[[600,-600],[600,600]]}
  ],
  lifts:[],areas:[]
},heights);
const dt=1/90;

test('the real park names map to parks and fun runs, and nothing else does', () => {
  for(const [name,kind] of [['Snow Park','park'],['Apocalypse Park','park'],['Easy Border','cross'],
    ['Boarder Cross','cross'],['Boardercross','cross'],["P'tit Cross",'cross'],['Rodéo Park',null],['Double M',null]])
    assert.equal(parkKind({name}),kind,name);
});

test('groomed pistes sit below the loose snow beside them, with a berm at the edge', () => {
  assert.equal(world.snow(0,0),0);
  assert.equal(world.snow(150,0),SNOW.depth);
  const edge=world.snow(17.6,0);
  assert.ok(edge>.1 && edge<SNOW.depth,'berm '+edge);
  assert.equal(world.surface(150,0),world.ground(150,0)+SNOW.depth);
});

test('a kicker steepens to the lip, holds a deck and lands back on the piste', () => {
  const lip=kicker(3.2*1.6-.01,1.6), deck=kicker(3.2*1.6+1,1.6), last=kicker(30,1.6);
  assert.ok(Math.abs(lip-1.6)<.01 && deck===1.6 && last===0);
  assert.ok(kicker(3.2*1.6*.5,1.6)<.8,'the take-off is concave');
});

// Ride straight down a line (south, increasing z) at a held speed and record the biggest air.
function ride(x,speed,keys={}){
  const run=new FreeRide(world,false);
  run.place(x,-560,Math.PI);
  run.speed=speed;
  let most=0, airs=0, was=0;
  for(let i=0;i<90*14&&run.z<560;i++){
    run.step(dt,keys);
    if(run.air&&!was)airs++;
    was=run.air;
    most=Math.max(most,run.air);
    if(!run.air)run.speed=speed;
  }
  return {most,airs,run};
}

test('kickers in the snow park throw you into the air without pressing jump', () => {
  const park=ride(300,15);
  assert.ok(park.most>1,'air off the kickers: '+park.most.toFixed(2));
  assert.ok(park.airs>=4,'every kicker: '+park.airs);
  assert.equal(park.run.crash,0);
  const plain=ride(0,15);
  assert.equal(plain.airs,0,'a smooth groomed piste keeps you on the snow');
  // Off the parks you follow the mountain over a sharp crest instead of flying off it.
  const crest=makeResort('tignes',{pistes:[{name:'Double M',level:'easy',points:[[0,-600],[0,600]]}],lifts:[],areas:[]},
    Int16Array.from({length:901*901},(_,k)=>{const j=Math.floor(k/901);return j<450?2600:2600-(j-450)*20*.8;}));
  const run=new FreeRide(crest,false);
  run.place(0,-60,Math.PI);
  for(let i=0;i<90*4;i++){run.speed=28;run.step(dt,{});assert.equal(run.air,0);}
  assert.ok(run.z>40,'went over the crest');
});

test('boardercross rollers pop you at speed but roll under you when slow', () => {
  assert.ok(ride(600,16).airs>=6);
  assert.equal(ride(600,4).airs,0);
});

test('rocks are domes: a hop clears a low one, the flank is lower than the top', () => {
  const rock={kind:'rock',x:0,z:0,y:2000,scale:1,angle:0};
  const top=obstacleTop(rock,0,0);
  assert.ok(Math.abs(top-(2000-.08+1.2))<1e-9);
  assert.ok(obstacleTop(rock,.8,0)<top);
  assert.equal(obstacleTop(rock,1.2,0),-Infinity);
  const tree={kind:'pine',x:0,z:0,y:2000,scale:1,angle:0};
  assert.ok(obstacleTop(tree,.2,0)>2005,'you cannot hop a tree');
});
