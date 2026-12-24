import test from 'node:test';
import assert from 'node:assert/strict';
import { jumpMesh } from '../dist/park-view.js';
import { buildLines } from '../dist/park-lines.js';

test('grooming tapers into the surrounding snow on every shaped park grid',()=>{
  const world={parks:[{sources:['way/56681499']},{sources:['way/367871544']}],ground:(x,z)=>2500+.08*z};
  buildLines(world);
  assert.ok(world.parkLines.length>10);
  for(const line of world.parkLines)for(const feature of line.features){
    const mesh=jumpMesh(world,line,feature,()=>0);
    const {grooming,piste}=mesh.attributes;
    const rows=4*(feature.end-feature.start)+1,cols=grooming.count/rows;
    let combed=false,soft=false;
    for(let i=0;i<grooming.count;i++){
      const g=grooming.getX(i);
      if(i<cols||i>=grooming.count-cols||i%cols===0||i%cols===cols-1)
        assert.equal(g,0,line.name+' '+feature.kind);
      if(g===1&&piste.getZ(i)>1.8)combed=true;
      if(g>.1&&g<.9)soft=true;
    }
    assert.ok(combed&&soft,line.name+' '+feature.kind);
    mesh.dispose();
  }
});
