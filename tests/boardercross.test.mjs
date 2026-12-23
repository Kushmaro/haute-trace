import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeResort } from '../dist/resort.js';
import { crossShape, crossGates } from '../dist/boardercross.js';

for (const id of ['tignes','les-arcs']) {
  const data = JSON.parse(readFileSync(new URL('../dist/data/'+id+'.json',import.meta.url)));
  const world = makeResort(id,data,new Int16Array(901*901));
  for (const p of world.parks.filter(p => p.park === 'cross')) {
    test(`${id} · ${p.name} ${p.level} keeps its gates and banks on the mapped turns`, () => {
      const gates = crossGates(p);
      assert.ok(gates.length >= 3);
      for (const {along,across} of gates) {
        const i = p.at.findIndex(s => s >= along);
        const [x,z] = p.points[i-1], [a,b] = p.points[i];
        const t = (along-p.at[i-1])/(p.at[i]-p.at[i-1]);
        const yaw = Math.atan2(a-x,z-b), bend = p.bends[i-1]*(1-t)+p.bends[i]*t;
        const path = world.nearest(x+(a-x)*t+across*Math.cos(yaw),z+(b-z)*t+across*Math.sin(yaw));
        assert.equal(path.piste,p);
        assert.ok(across*bend > 0);
        assert.ok(crossShape(p,along,-across,bend) > crossShape(p,along,across,bend));
      }
    });

    test(`${id} · ${p.name} ${p.level} has varied rollers and a clear approach and exit`, () => {
      const crests = new Set();
      for (let s=1; s<p.length; s++) {
        const h = crossShape(p,s,0,0);
        if (h > crossShape(p,s-1,0,0) && h >= crossShape(p,s+1,0,0)) crests.add(h.toFixed(1));
        if (s < (id==='les-arcs'?180:14) || s > p.length-25) {
          for (const offset of [-7,0,7]) assert.equal(crossShape(p,s,offset,-offset*.01),0);
        }
      }
      assert.ok(crests.size >= 3);
    });
  }
}
