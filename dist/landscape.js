import * as T from './vendor/three.module.js';

const tile = 96;

// Each 96 m patch has its own seed so a return lift ride sees the same trees.
function populate(world, villages, i, j) {
  let seed = Math.imul(i, 73856093) ^ Math.imul(j, 19349663);
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const points = [];
  const stops = villages.filter(([a,b]) =>
    (a-(i+.5)*tile)**2 + (b-(j+.5)*tile)**2 < 230**2);
  for (let row=0; row<8; row++) for (let col=0; col<8; col++) {
    const x=i*tile+col*12+3+random()*6, z=j*tile+row*12+3+random()*6;
    const y=world.ground(x,z);
    const grove=.5+.24*Math.cos(x*.041+z*.023)+.25*Math.sin(z*.067-x*.017);
    const below=y < (world.forest?2280:2190) + grove*130 - random()*216;
    const village=!(row%2 || col%2) && stops.some(([a,b]) => (x-a)**2+(z-b)**2 < 154**2);
    const tree=below && random()<grove*(world.forest?.86:.58);
    const rock=random()<(below?.025:.23*grove);
    if ((!tree && !rock && !village) || world.cleared(x,z)) continue;
    const dx=world.ground(x+5,z)-world.ground(x-5,z), dz=world.ground(x,z+5)-world.ground(x,z-5);
    const slope=Math.hypot(dx,dz)/10;
    if (slope<.01) continue; // Level lake surfaces
    let kind, scale, angle=random()*Math.PI*2;
    if (village && slope<.37 && random()<.58 &&
        !world.cleared(x+7,z) && !world.cleared(x-7,z) &&
        !world.cleared(x,z+7) && !world.cleared(x,z-7)) {
      kind='chalet';
      scale=.85+random()*.27;
      angle=Math.atan2(-dx,-dz);
    } else if (tree && slope<1.05) {
      kind=random()<.5?'pine':'fir';
      scale=.65+random()*1.08;
    } else if (rock) {
      kind='rock';
      scale=.62+random()**2*(below?1.2:3.2);
    } else continue;
    const distance=kind==='chalet'?500:208+random()*292;
    points.push({kind,x,y,z,scale,angle,range:distance**2});
  }
  return points;
}

function collides(p,x,z) {
  const dx=(x-p.x)/p.scale, dz=(z-p.z)/p.scale;
  if (p.kind==='chalet') {
    const c=Math.cos(p.angle), s=Math.sin(p.angle);
    return Math.abs(dx*c-dz*s)<4.8 && Math.abs(dx*s+dz*c)<3.6;
  }
  return dx*dx+dz*dz < (p.kind==='rock'?1.1:.48)**2;
}

export function createLandscape(world,scene,models) {
  const villages=world.lifts.map(({points})=>{
    const a=points[0], b=points.at(-1);
    return world.ground(...a)<world.ground(...b)?a:b;
  }).filter(point=>world.ground(...point)<2180);
  const material=new T.MeshLambertMaterial({vertexColors:true});
  const batches={}, dummy=new T.Object3D();
  for (const [kind,limit] of Object.entries({pine:640, fir:640, rock:440, chalet:84})) {
    batches[kind]=[false,true].map(near=>{
      const mesh=new T.InstancedMesh(models[kind],material,near?160:limit);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled=false;
      mesh.castShadow=near;
      mesh.receiveShadow=near;
      mesh.count=0;
      scene.add(mesh);
      return mesh;
    });
  }
  const meshes=Object.values(batches).flat();
  const nearby=[];
  world.obstacle=(x,z)=>nearby.some(p=>collides(p,x,z));
  let lastX=Infinity, lastZ=Infinity, patches=new Map();
  return ({x,z})=>{
    if ((lastX-x)**2+(lastZ-z)**2 < 20**2) return;
    lastX=x;
    lastZ=z;
    nearby.length=0;
    for (const mesh of meshes) mesh.count=0;

    // Drop patches beyond the fog and spend the instance budget nearest first.
    const visible=new Map(), order=[];
    for (let j=Math.floor((z-500)/tile);j<=Math.floor((z+500)/tile);j++)
      for (let i=Math.floor((x-500)/tile);i<=Math.floor((x+500)/tile);i++) {
        const distance=(x-(i+.5)*tile)**2+(z-(j+.5)*tile)**2;
        if (distance>568**2) continue;
        const key=i+512*j;
        const points=patches.get(key) || populate(world,villages,i,j);
        visible.set(key,points);
        order.push({distance,points});
      }
    patches=visible;
    order.sort((a,b)=>a.distance-b.distance);
    for (const patch of order) for (const p of patch.points) {
      const d=(x-p.x)**2+(z-p.z)**2;
      if (d>p.range) continue;
      const near=d<88**2;
      const mesh=batches[p.kind][Number(near)];
      if (mesh.count===mesh.instanceMatrix.count) continue;
      dummy.position.set(p.x,p.y-.08,p.z);
      dummy.rotation.y=p.angle;
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++,dummy.matrix);
      if (near) nearby.push(p);
    }
    for (const mesh of meshes) {
      mesh.visible=mesh.count>0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate=true;
    }
  };
}
