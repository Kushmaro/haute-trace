// The Blender models: geometry-only GLB files and WebP textures from dist/models.
// models/README.md explains how to rebuild them. Everything here is optional:
// until loadKit() finishes, or if it fails, the game draws its built-in shapes.
import * as T from './vendor/three.module.js';
import { windy } from './clothes.js';

export const kit={ready:false,meshes:{},joints:{},maps:{},materials:{}};

const components={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const names={POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv',COLOR_0:'color',JOINTS_0:'skinIndex',WEIGHTS_0:'skinWeight'};

// Reads the subset of glTF that models/src/pack.py writes: one buffer, indexed
// triangles, no sparse data. Primitives of a mesh become groups of one geometry.
export function readGLB(buffer){
  const view=new DataView(buffer), length=view.getUint32(12,true);
  if(view.getUint32(0,true)!==0x46546c67)throw Error('Not a GLB file');
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,length))), start=28+length;
  const read=i=>{
    const a=doc.accessors[i], v=doc.bufferViews[a.bufferView], n=widths[a.type], type=components[a.componentType];
    const from=start+(v.byteOffset||0)+(a.byteOffset||0), stride=v.byteStride||n*type.BYTES_PER_ELEMENT;
    if(stride===n*type.BYTES_PER_ELEMENT)return {array:new type(buffer.slice(from,from+a.count*stride)),n,normalized:!!a.normalized};
    const array=new type(a.count*n);
    for(let k=0;k<a.count;k++)array.set(new type(buffer.slice(from+k*stride,from+k*stride+n*type.BYTES_PER_ELEMENT)),k*n);
    return {array,n,normalized:!!a.normalized};
  };
  const meshes={};
  for(const node of doc.nodes){
    if(node.mesh===undefined)continue;
    const {primitives}=doc.meshes[node.mesh], geometry=new T.BufferGeometry(), index=[], materials=[];
    const parts=primitives.map(p=>Object.fromEntries(Object.entries(p.attributes).map(([k,i])=>[k,read(i)])));
    const total=parts.reduce((n,p)=>n+p.POSITION.array.length/3,0);
    for(const [key,name] of Object.entries(names)){
      if(!parts.some(p=>p[key]))continue;
      const {array:{constructor:type},n,normalized}=parts.find(p=>p[key])[key], array=new type(total*n);
      let at=0;
      for(const p of parts){if(p[key])array.set(p[key].array,at*n);at+=p.POSITION.array.length/3;}
      geometry.setAttribute(name,new T.BufferAttribute(array,n,normalized));
    }
    let base=0;
    primitives.forEach((p,i)=>{
      const {array}=read(p.indices);
      geometry.addGroup(index.length,array.length,i);
      for(const k of array)index.push(k+base);
      base+=parts[i].POSITION.array.length/3;
      materials.push(doc.materials[p.material].name);
    });
    geometry.setIndex(index);
    geometry.userData.kit=true;
    meshes[node.name]={geometry,materials};
  }
  return {meshes,joints:doc.skins?.[0].joints.map(i=>doc.nodes[i].name)};
}

const files=['rider_ski','rider_board','rider_wear','trees','rocks','buildings','lifts','park','landmarks'];
const colors=['rider_ski_color','rider_board_color','rider_wear_color','rocks_color','buildings_color','conifer_branches','conifer_far',
  'panorama','cliff_color','spray_fan','spray_puff'];
const data=['rider_ski_normal','rider_ski_orm','rider_ski_tint','rider_board_normal','rider_board_orm','rider_board_tint','rider_wear_normal','rocks_normal','buildings_normal',
  'snow_groomed_normal','snow_powder_normal','snow_cuts','snow_banks','cliff_normal','buildings_color_alpha','conifer_branches_alpha',
  'conifer_far_alpha','panorama_alpha','spray_fan_alpha','spray_puff_alpha'];

// glTF textures start at the top left, so nothing is flipped on upload.
async function texture(name,srgb,small){
  const response=await fetch('./models/'+name+'.webp');
  if(!response.ok)throw Error('Missing texture '+name);
  const options={premultiplyAlpha:'none',colorSpaceConversion:'none'};
  let image=await createImageBitmap(await response.blob(),options);
  if(small && image.width>1024)image=await createImageBitmap(image,{...options,resizeWidth:image.width/2,resizeHeight:image.height/2});
  const map=new T.Texture(image);
  map.flipY=false;
  map.anisotropy=/snow|cliff/.test(name)?8:4;
  map.wrapS=map.wrapT=/snow|cliff/.test(name)?T.RepeatWrapping:T.ClampToEdgeWrapping;
  if(name.startsWith('panorama')){
    // Shown near its own size, and mip levels would draw a seam due south.
    map.wrapS=T.RepeatWrapping;
    map.generateMipmaps=false;
    map.minFilter=T.LinearFilter;
  }
  if(srgb)map.colorSpace=T.SRGBColorSpace;
  map.needsUpdate=true;
  return map;
}

// Needles are lit by the shape of the whole tree, from both sides of each card.
const roundNormals=T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0','1.0');
// The front boughs project towards us on the 3D crown. Give the crossed
// far cards some of that same tilt as the rider changes viewing angle.
const farNormals=roundNormals+'\nnormal=normalize(normal+.25*normalize(vViewPosition));\n';
// Mip levels average thin needles and cut-outs away. Restore their coverage so
// distant branches keep their density instead of dissolving.
function keepCoverage(material,size,normals=roundNormals){
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',normals).replace('#include <alphamap_fragment>',`#include <alphamap_fragment>
      { vec2 dx=dFdx(vAlphaMapUv*${size}.), dy=dFdy(vAlphaMapUv*${size}.);
        diffuseColor.a*=1.+.28*max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); }`);
  };
  return material;
}

const relief=k=>new T.Vector2(k,-k);
function makeMaterials(m){
  const lambert=o=>new T.MeshLambertMaterial(o);
  const all={
    Needles:keepCoverage(lambert({map:m.conifer_branches,alphaMap:m.conifer_branches_alpha,alphaTest:.42,vertexColors:true,side:T.DoubleSide}),2048),
    Bark:lambert({map:m.conifer_branches,vertexColors:true}),
    FarTree:keepCoverage(lambert({map:m.conifer_far,alphaMap:m.conifer_far_alpha,alphaTest:.4,side:T.DoubleSide}),1024,farNormals),
    rocks:new T.MeshStandardMaterial({roughness:.89,envMapIntensity:.35,map:m.rocks_color,normalMap:m.rocks_normal,normalScale:relief(1)}),
    RockFar:lambert({vertexColors:true}),
    Buildings:new T.MeshStandardMaterial({roughness:.78,envMapIntensity:.32,map:m.buildings_color,alphaMap:m.buildings_color_alpha,alphaTest:.5,normalMap:m.buildings_normal,normalScale:relief(.9),vertexColors:true}),
    LiftPaint:new T.MeshStandardMaterial({vertexColors:true,metalness:.29,roughness:.35,envMapIntensity:.84}),
    ParkPaint:new T.MeshStandardMaterial({vertexColors:true,roughness:.65}),
    ParkMetal:new T.MeshStandardMaterial({vertexColors:true,metalness:.78,roughness:.28}),
    LiftGlass:new T.MeshStandardMaterial({vertexColors:true,roughness:.12,metalness:.45,envMapIntensity:1.25}),
  };
  for(const kind of ['ski','board']){
    const p='rider_'+kind, make=()=>new T.MeshStandardMaterial({map:m[p+'_color'],normalMap:m[p+'_normal'],normalScale:relief(1),
      roughnessMap:m[p+'_orm'],metalnessMap:m[p+'_orm'],roughness:1,metalness:1,envMapIntensity:1.04});
    all[p]=windy(make());
    all[p+'_jacket']=make();
  }
  all.rider_wear=new T.MeshStandardMaterial({map:m.rider_wear_color,normalMap:m.rider_wear_normal,normalScale:relief(1),roughness:.9,envMapIntensity:.8});
  for(const material of Object.values(all))material.userData.kit=true;
  return all;
}

let loading;
// Pass report to follow the download from 0 to 1.
export function loadKit(report){
  return loading ||= (async()=>{
    const small=matchMedia('(pointer:coarse)').matches;
    const total=files.length+colors.length+data.length;
    let done=0;
    const count=item=>{report?.(++done/total);return item;};
    const [glbs,...maps]=await Promise.all([
      Promise.all(files.map(async name=>{
        const response=await fetch('./models/'+name+'.glb');
        if(!response.ok)throw Error('Missing model '+name);
        return count([name,readGLB(await response.arrayBuffer())]);
      })),
      ...[...colors.map(n=>[n,true]),...data.map(n=>[n,false])].map(async ([n,srgb])=>count([n,await texture(n,srgb,small)])),
    ]);
    for(const [name,{meshes,joints}] of glbs){Object.assign(kit.meshes,meshes);if(joints)kit.joints[name]=joints;}
    kit.maps=Object.fromEntries(maps);
    kit.materials=makeMaterials(kit.maps);
    kit.ready=true;
    return true;
  })().catch(error=>{console.warn('Detailed models unavailable, using the built-in shapes.',error);loading=null;return false;});
}

// A model by name, with the materials for its geometry groups.
export function model(name){
  const {geometry,materials}=kit.meshes[name], list=materials.map(m=>kit.materials[m]);
  return {geometry,material:list.length>1?list:list[0]};
}

// Free the GPU memory of everything in a scene except the shared models.
export function release(root){
  const resources=new Set();
  root?.traverse(o=>{
    if(o.isInstancedMesh)o.dispose();
    if(o.isSkinnedMesh)o.skeleton.dispose();
    if(o.geometry && !o.geometry.userData.kit)resources.add(o.geometry);
    for(const m of [o.material].flat())if(m && !m.userData.kit){
      resources.add(m);
      if(m.map && !m.userData.shared)resources.add(m.map);
    }
  });
  resources.forEach(r=>r.dispose());
}
