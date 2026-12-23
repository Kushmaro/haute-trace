// Dump the joint positions the game's own pose() produces, so the Blender rig matches it.
import { createRider } from '../../dist/rider.js';
import { Vector3 } from '../../dist/vendor/three.module.js';
import { writeFileSync } from 'node:fs';
const cases={
  ski:{rest:{},carve:{turn:.95,speed:24,time:1},carveL:{turn:-.95,speed:24,time:1},tuck:{tuck:1,speed:34},glide:{speed:14,time:.4},grab:{air:2,speed:28,grab:1,grabDir:'left'}},
  board:{rest:{},carve:{turn:.95,speed:24,time:1},carveL:{turn:-.95,speed:24,time:1},tuck:{tuck:1,speed:34},glide:{speed:14,time:.4},grab:{air:2,speed:28,grab:1,grabDir:'left'}},
};
const out={};
for(const [kind,poses] of Object.entries(cases)){
  const r=createRider(kind==='board'); out[kind]={};
  const meshes=[]; r.group.traverse(o=>o.isMesh&&meshes.push(o));
  // creation order: torso, head, then per side: [gear], boot(child), thigh, shin, sleeve, glove, [pole]
  for(const [name,p] of Object.entries(poses)){
    r.pose(p); r.group.updateMatrixWorld(true);
    const m=o=>o.matrixWorld.toArray();
    const top=r.group.children, d={};
    d.torso=m(top[0]); d.head=m(top[0].children[0]);
    const rest=top.slice(1);
    let i=0;
    if(kind==='board'){d.board=m(rest[0]);d.bootL=m(rest[0].children[0]);d.bootR=m(rest[0].children[1]);i=1;}
    for(const s of ['L','R']){
      if(kind==='ski'){d['ski'+s]=m(rest[i]);d['boot'+s]=m(rest[i].children[0]);i++;}
      for(const n of ['thigh','shin','sleeve','glove']){d[n+s]=m(rest[i++]);}
      if(kind==='ski')d['pole'+s]=m(rest[i++]);
    }
    out[kind][name]=d;
  }
}
writeFileSync(new URL('./poses.json',import.meta.url),JSON.stringify(out));
const o=out.ski.rest; for(const k in o)console.log(k,o[k].slice(12,15).map(v=>+v.toFixed(3)).join(' '),'len',Math.hypot(...o[k].slice(4,7)).toFixed(3));
