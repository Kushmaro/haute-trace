import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { treeSurvey } from '../dist/resort.js';

test('canopy centres, bilinear filtering and clamping match normalized texture coordinates',()=>{
  const mask=new Uint8Array(900);
  mask[0]=0b11100100;
  const sample=treeSurvey(mask,4);
  for(let i=0;i<4;i++)assert.equal(sample(-8990+20*i,-8990),i/3);
  assert.equal(sample(-8960,-8990),.5);
  assert.equal(sample(-8960,-8980),.25);
  assert.ok(sample(9000,-9300)>.999);
  assert.equal(sample(-9300,10000),0);
  assert.equal(treeSurvey(null,4),undefined);
  assert.equal(treeSurvey(mask.subarray(1),4),undefined);
});

for(const [id,width,forest,alpine] of [
  ['les-arcs',900,[3448,-3025],[2952,1468]],
  ['tignes',1200,[1876,-4330],[-26,3240]]
]){
  test(id+' · the lower woods and the treeless summit remain geographically aligned',()=>{
    const data=readFileSync(new URL('../dist/data/'+id+'-woodland.bin',import.meta.url));
    const sample=treeSurvey(data,width);
    assert.equal(sample.pixels.length,width*900);
    assert.ok(sample(...forest)>.7);
    assert.equal(sample(...alpine),0);
  });
}
