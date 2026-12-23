import * as T from './vendor/three.module.js';
import { kit, model } from './kit.js';
import { colors } from './atlas.js';
import { lineHeight, linePoint } from './park-lines.js';

// Each grid includes an exact row on the takeoff edge. A thin spray of
// blue course dye picks out the lip, shoulders and landing in flat light.
export function jumpMesh(world,line,f,shadeAt){
  const width=f.ramp||f.kind==='roller'?line.width:2.5;
  const cols=8*width+1,rows=4*(f.end-f.start)+1,n=cols*rows;
  const positions=new Float32Array(3*n),tints=new Float32Array(3*n),marks=new Float32Array(4*n);
  const sun=new Float32Array(n),faces=new Uint16Array((cols-1)*(rows-1)*6);
  const edge=f.kind==='double'?6:1.65+.35*f.h;
  for(let j=0,k=0,b=0;j<rows;j++){
    const s=f.start+j/4,d=s-f.s;
    for(let i=0;i<cols;i++,k++){
      const u=i/4-width,side=Math.abs(u),{x,z}=linePoint(line,s,u);
      const base=world.ground(x,z),h=lineHeight(line,s,u,base,true);
      // Bury the unshaped grid edges. Fade from scuffed snow to fresh corduroy.
      const fresh=T.MathUtils.smoothstep(h,0,.24),y=base+h+.006-.022*(1-fresh);
      positions.set([x,y,z],3*k);
      sun[k]=1-shadeAt(x,z,y);
      marks.set([u,s,1+fresh,0],4*k);
      let dye=0;
      if(f.ramp){
        const stripe=Math.abs(side-edge);
        if(d<=0&&d>-.81*f.ramp)dye=Math.max(0,1-stripe*3.6)*.91;
        if(!d&&side<=edge+.15)dye=1;
        if(d===f.deck&&side<edge+1)dye=.65;
        dye*=.91+.09*Math.sin(x*63+z*13);
      }
      const wall=f.ramp?T.MathUtils.smoothstep(side,edge-.25,edge+.88)*Math.min(1,h):0;
      tints.set([.89+.09*fresh-.93*dye-.27*wall,.94+.05*fresh-.54*dye-.165*wall,1-.054*wall],3*k);
      if(i<cols-1&&j<rows-1)faces.set([k,k+1,k+cols,k+1,k+cols+1,k+cols],6*b++);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(positions,3));
  geo.setAttribute('color',new T.BufferAttribute(tints,3));
  geo.setAttribute('piste',new T.BufferAttribute(marks,4));
  geo.setAttribute('sunlight',new T.BufferAttribute(sun,1));
  geo.setAttribute('drift',new T.BufferAttribute(new Float32Array(n),1));
  geo.setAttribute('grooming',new T.BufferAttribute(new Float32Array(n).fill(1),1));
  geo.setIndex(new T.BufferAttribute(faces,1));
  geo.computeVertexNormals();
  return geo;
}

function jib(line,f){
  const box=f.kind==='box';
  const {geometry,material}=kit.ready?model('park_'+f.kind):{
    geometry:new T.BoxGeometry(box?.8:.16,.4,6).translate(0,-.2,0),
    material:new T.MeshStandardMaterial({color:box?0x1084bf:0x212933})
  };
  const mesh=new T.Mesh(geometry,material),{x,z}=linePoint(line,f.s);
  mesh.position.set(x,f.floor+f.h,z);
  mesh.rotation.set(Math.atan(f.pitch),-line.yaw,0,'YXZ');
  mesh.scale.z=Math.hypot(1,f.pitch);
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}

export function freestyleLines(world,scene,surface,shadeAt){
  const groups=[];
  for(const line of world.parkLines){
    const group=new T.Group(),flags=[];
    for(const f of line.features){
      const snow=new T.Mesh(jumpMesh(world,line,f,shadeAt),surface);
      snow.castShadow=snow.receiveShadow=true;
      group.add(snow);
      if(f.kind==='box'||f.kind==='rail')group.add(jib(line,f));
      if(f.ramp)for(const side of [-1,1]){
        const u=side*(f.kind==='double'?6.65:2.3+.35*f.h);
        const {x,z}=linePoint(line,f.s,u);
        flags.push({x,y:world.surface(x,z),z,side});
      }
    }
    if(flags.length&&kit.ready){
      const {geometry,material}=model('park_flag');
      const mesh=new T.InstancedMesh(geometry,material,flags.length);
      const color=new T.Color(colors[line.level]),matrix=new T.Matrix4();
      flags.forEach(({x,y,z,side},i)=>{
        matrix.makeRotationY(-line.yaw+(side<0?Math.PI:0)).setPosition(x,y-.07,z);
        mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);
      });
      mesh.castShadow=mesh.receiveShadow=true;
      group.add(mesh);
    }
    scene.add(group);
    groups.push({group,...linePoint(line,line.length/2)});
  }
  return run=>{
    for(const {group,x,z} of groups)group.visible=(run.x-x)**2+(run.z-z)**2<750**2;
  };
}
