import { BufferAttribute, Color, InstancedMesh, Matrix4, Mesh, Vector3 } from './vendor/three.module.js';
import { kit, model } from './kit.js';

// Coordinates are the centres of IGN building sections in the local metre grid.
// Keep the original footprints in the physics and map, even for custom meshes.
const churches=[
  {name:'saint_jacques',x:2049.2,z:-4049.6,yaw:.3284,sections:[[2049.2,-4049.6]]},
  {name:'transfiguration',x:736.4,z:-1004.1,yaw:-.2563,sections:[[736.4,-1004.1],[742.2,-1019.3],[732,-1023.9]]},
  {name:'saint_bernard',x:6362.5,z:1355.6,yaw:.8979-Math.PI,sections:[[6362.5,1355.6],[6374.8,1362.3],[6384.4,1369.9]]}
];

export function oursons(h){
  return h.x===1223.8&&h.z===-924.9;
}

// The building mask alone would let random conifers grow in the forecourts.
export function forecourt(world,x,z){
  return world.id==='tignes' && ((x-2049)**2+(z+4049)**2<53**2 || (x-736)**2+(z+1004)**2<49**2 ||
    (x-6350)**2+(z-1355)**2<34**2);
}

export function addLandmarks(world,scene,buildings,shadeAt){
  const replaced=new Set();
  if(!kit.ready)return replaced;
  const lit=buildings&&shadeAt;
  function place(name,x,y,z,yaw){
    const {geometry,material}=model(name);
    const mesh=new Mesh(geometry,lit?buildings:material);
    mesh.name=name;
    mesh.position.set(x,y,z);
    mesh.rotation.y=yaw;
    mesh.castShadow=mesh.receiveShadow=true;
    if(lit){
      // These landmarks are unique to the area. Keep their sunlight and
      // ground contact on a disposable copy, leaving the shared kit intact.
      const copy=geometry.clone(), p=new Vector3();
      copy.userData={};
      const {position}=copy.attributes, ridge=new Uint8Array(position.count*2);
      mesh.updateMatrix();
      for(let i=0;i<position.count;i++){
        p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrix);
        ridge[2*i]=Math.round(255*shadeAt(p.x,p.z,p.y));
        ridge[2*i+1]=Math.max(0,Math.min(255,128+Math.round(4*(p.y-world.ground(p.x,p.z)))));
      }
      copy.setAttribute('ridge',new BufferAttribute(ridge,2,true));
      mesh.geometry=copy;
    }
    scene.add(mesh);
  }
  if(world.id==='tignes'){
    for(const {name,x,z,yaw,sections} of churches){
      const parts=sections.map(([a,b])=>world.houses.find(h=>h.x===a&&h.z===b));
      if(!kit.meshes[name]||!parts.every(Boolean))continue;
      place(name,x,world.ground(x,z),z,yaw);
      for(const h of parts)replaced.add(h);
    }
  }else if(world.id==='les-arcs'){
    // The square tower occupies the projecting stone bay facing Place de l'Horloge.
    const host=world.houses.find(h=>h.x===1397.6&&h.z===-836.4);
    if(host&&kit.meshes.arc_horloge)place('arc_horloge',1393.35,world.ground(1393.35,-821.78),-821.78,-1.164);
    const hotel=world.houses.find(oursons);
    if(hotel?.rings?.[0]?.length===20&&kit.meshes.oursons_lucarne){
      const top=world.ground(hotel.x,hotel.z)+hotel.height, ring=hotel.rings[0];
      // Line the two long ridges and the exposed north wing with timber dormers.
      const rows=[[0,1],[3,2],[4,1],[9,1],[15,1],[17,3],[18,4],[19,2]];
      const {geometry,material}=model('oursons_lucarne'), matrix=new Matrix4();
      const dormers=new InstancedMesh(geometry,lit?buildings:material,rows.reduce((n,[,count])=>n+count,0));
      dormers.name='oursons_lucarne';
      dormers.castShadow=dormers.receiveShadow=true;
      let index=0;
      for(const [i,count] of rows){
        const [x,z]=ring[i], [a,b]=ring[(i+1)%ring.length];
        const yaw=Math.atan2(b-z,x-a);
        for(let j=0;j<count;j++){
          const t=(j+.5)/count;
          const u=x+(a-x)*t,v=z+(b-z)*t;
          matrix.makeRotationY(yaw).setPosition(u,top+.14,v);
          if(lit)dormers.setColorAt(index,new Color(shadeAt(u,v,top),shadeAt(u,v,top+4.8),.54));
          dormers.setMatrixAt(index++,matrix);
        }
      }
      scene.add(dormers);
    }
  }
  return replaced;
}
