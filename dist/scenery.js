import * as THREE from './vendor/three.module.js';

const snow = 0xf2fbff, ice = 0xc3deef, steel = 0x455b70, iron = 0x203447;
const red = 0xf63724, timber = 0x874432, trim = 0x492c28;

// Each model is one batch. Unshared vertices give every facet a crisp normal.
function model(draw) {
  const positions = [], colors = [], paint = new THREE.Color();
  function tri(a, b, c, color) {
    positions.push(...a, ...b, ...c);
    paint.setHex(color);
    for (let i = 0; i < 3; i++) colors.push(paint.r, paint.g, paint.b);
  }
  function quad(a, b, c, d, color) {
    tri(a, b, c, color);
    tri(c, d, a, color);
  }
  // Rings wind clockwise when viewed from above.
  function band(low, high, color) {
    low.forEach((v, i) => {
      const j = (i + 1) % low.length;
      quad(v, high[i], high[j], low[j], Array.isArray(color) ? color[i % color.length] : color);
    });
  }
  function cap(rim, point, color, bottom = false) {
    rim.forEach((v, i) => {
      const w = rim[(i + 1) % rim.length];
      tri(point, bottom ? v : w, bottom ? w : v, Array.isArray(color) ? color[i % color.length] : color);
    });
  }
  function box(x, y, z, width, height, depth, color, roll = 0) {
    const c = Math.cos(roll), s = Math.sin(roll);
    const end = h => [[1,1], [-1,1], [-1,-1], [1,-1]].map(([u, v]) =>
      [x + c*u*width/2 - s*h, y + s*u*width/2 + c*h, z + v*depth/2]);
    const lo = end(-height/2), hi = end(height/2);
    band(lo, hi, color);
    quad(...lo, color);
    quad(...hi.reverse(), color);
  }
  draw({ tri, quad, band, cap, box });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function ring(n, phase, point) {
  return Array.from({length: n}, (_, i) => {
    const a = phase + 2 * Math.PI * i / n;
    return point(Math.cos(a), Math.sin(a), i);
  });
}

function evergreen(fir) {
  return model(({ tri, band, cap }) => {
    const trunk = (y,r) => ring(6,0,(x,z) => [r*x,y,r*z]);
    band(trunk(-1.3,.19),trunk(6.6,.045),[0x493d37,0x645448,0x383434]);
    cap(trunk(-.2,.56),[0,.21,0],ice);

    // Each bough has a snow ridge, dipping tips and exposed needles beneath.
    const count=fir?8:7;
    const dark=fir?0x183e3c:0x142f35, green=fir?0x386159:0x2a4c4a;
    for (let k=0;k<count;k++) {
      const t=k/count, y=(fir?.57:1.04)+t*(fir?5.8:5.36);
      const n=(fir?9:10)-Math.floor(t*4);
      const radius=(fir?1.54:1.82)*(1-t*.8);
      for (let j=0;j<n;j++) {
        const a=j*2*Math.PI/n+k*2.39+.12*Math.sin(j*19+k);
        const r=radius*(.91+.14*Math.sin(13*k+7*j));
        const w=r*3.48/n, h=y+.16*Math.cos(j*11+k*5);
        const point=(d,l,v)=>[d*r*Math.cos(a)-l*w*Math.sin(a),v,d*r*Math.sin(a)+l*w*Math.cos(a)];
        const root=point(0,0,y+.87), tip=point(1,0,h);
        const left=point(.59,1,h+.16), right=point(.68,-.95,h+.11);
        const crest=point(.62,0,h+.46), keel=point(.51,0,h-.05);
        const coat=(k+j)%5===0 ? green : fir?0xd4e7ef:0xafcbd3;
        tri(root,left,crest,coat);
        tri(left,tip,crest,(j+k)%3 ? coat:green);
        tri(tip,right,crest,(j+k)%4 ? (fir?snow:ice):green);
        tri(right,root,crest,coat);
        tri(keel,left,root,dark);
        tri(keel,tip,left,green);
        tri(keel,right,tip,dark);
        tri(keel,root,right,dark);
      }
    }
    const crown=ring(9,0,(x,z,i)=>[x*.43,5.63+.29*(i%2),z*.43]);
    cap(crown,[.05,7.15,-.06],[ice,green,snow,0xa9c5cb]);
  });
}

// Above the tree line the same fracture pattern repeats across adjacent slabs.
// +Z faces downhill. Deep roots keep the downhill wall anchored on steep faces.
function outcrop({band,cap}, cliff=false, detail=0) {
  function slab(x,z,w,d,h,phase) {
    const base=ring(detail?6:8,phase,(u,v,i)=>
      [x+w*u*(1+.12*Math.sin(i*5)), -2.35*(d+Math.max(0,z)), z+d*v]);
    const rim=base.map(([u,,v],i)=>[
      x+(u-x)*(.62+.16*Math.sin(i*12.3))+.11*w, h*(.64+.31*Math.cos(i*7+phase))-.29*(v-z), z+(v-z)*.57]);
    const shale=[0x495969,0x65707b,0x68747a,0x43505f,0x566774];
    if (detail) band(base,rim,shale);
    else {
      const seam=rim.map(([u,y,v],i)=>[u-.12*w,y*.38-.2+.13*Math.cos(i),v+.17*d]);
      const shelf=seam.map(([u,y,v])=>[u+.09*w,y+.09*d,v-.15*d]);
      band(base,seam,[0x485561,0x414f5d,0x384759]);
      band(seam,shelf,[0x90a7b8,0x8596a5,0xa2b4c0]);
      const snowline=rim.map(([u,y,v],i)=>[u-.018*w,y-(.06+.07*(i%3))*d,v-.027*d]);
      band(shelf,snowline,shale);
      band(snowline,rim,ice);
    }
    cap(rim,[x-.3*w,h+.08*d,z-.1*d],[snow,ice,0xdbeaf4]);
  }
  if (!cliff) return slab(0,0,1.22,1.02,1.12,.28);
  slab(0,-.12,1.32,.93,1.34,.09);
  slab(-1.28,.15,.96,.8,.86,-.23);
  if (detail===2) return;
  slab(1.43,.04,.81,.76,1.08,.44);
  if (!detail) slab(.39,.8,.79,.51,.51,.19);
}

function treetop(fir,distant) {
  return model(({cap})=>{
    const n=distant?4:7, layers=distant?2:4;
    for (let k=0;k<layers;k++) {
      const t=k/layers, r=(fir?1.48:1.68)*(1-.8*t);
      const edge=ring(n,k*2.39,(x,z,i)=>[r*x,.66+5.52*t+.29*(i%2),r*z]);
      cap(edge,[0,k===layers-1?7.15:5.1+1.86*t,0],
        fir?[0x294e4a,0x668681,0x9ebac2,0x628581]:[0x203e43,0x4c6769,0x8baab5]);
      if (!distant) cap(edge,[0,.6+5.52*t,0],0x203e43,true);
    }
  });
}

function distantChalet({box,tri,quad}, windows=false) {
  box(0,.5,0,9.6,7.4,7.2,timber);
  for (const side of [-1,1]) {
    tri([-4.8*side,4.2,3.6*side],[4.8*side,4.2,3.6*side],[0,6.6,3.6*side],timber);
    box(2.79*side,5.55,0,6.5,.51,8.78,snow,-side*Math.atan(.5));
    if (windows) {
      for (const x of [-3.35,-1.12,1.12,3.35]) {
        const z=3.64*side, l=x-.58*side, r=x+.58*side;
        quad([l,2.25,z],[r,2.25,z],[r,3.56,z],[l,3.56,z],0xf4bc75);
      }
      for (const z of [-2,0,2]) {
        const x=4.84*side, l=z+.56*side, r=z-.56*side;
        quad([x,2.25,l],[x,2.25,r],[x,3.55,r],[x,3.55,l],0xffcd88);
      }
    }
  }
  if (windows) {
    box(0,1.79,4.12,9.9,.18,1.14,trim);
    box(0,2.65,4.6,9.9,.19,.18,snow);
    box(-2.87,5.99,-1.62,.83,2.14,.83,trim);
  }
}

// Long apartment blocks follow the measured footprint axes. Keep balcony
// bands in the middle distance so the village is legible from a chair.
function residence({box,quad},level){
  box(0,3.8,0,24,20.8,14,0xb8aa98);
  box(0,14.18,0,24.5,.4,14.45,trim);
  box(0,14.65,0,24.7,.58,14.6,snow);
  if(level===2)return;
  box(0,.1,0,24.1,4,14.02,0x787272);
  box(6,15,2,2,.86,2,0x625754);
  box(6,15.46,2,2.1,.16,2.1,snow);
  for(const side of [-1,1]){
    for(let i=0;i<4;i++){
      const y=2.3+3*i,z=side*7.04;
      box(0,y,side*7.63,24,.25,1.35,timber);
      box(0,y+1,side*8.15,24,.59,.22,trim);
      if(!level)box(0,y+1.35,side*8.15,24,.12,.27,snow);
      for(let j=0;j<8;j++){
        const x=(j-3.5)*2.97,l=x-1.08*side,r=x+1.08*side;
        const color=(i*8+j*7+side)%5===0?0xffcd88:0x28455a;
        quad([l,y,z],[r,y,z],[r,y+2.3,z],[l,y+2.3,z],color);
        if(!level)box(x,y+1.16,z,.1,2.35,.17,timber);
      }
      for(let j=-2;j<=2;j++){
        const x=12.02*side,l=j*2.7+.66*side,r=j*2.7-.66*side;
        quad([x,y+.6,l],[x,y+.6,r],[x,y+2.4,r],[x,y+2.4,l],0x384759);
      }
    }
    for(const x of [-11.9,-6,0,6,11.9])box(x,8.15,side*7.55,.18,12.2,1.05,0x825c43);
  }
}

// The map, collision walls and snow-covered roofs share the same IGN rings.
// Batch a neighbourhood together so individual windows do not add draw calls.
export function footprintGeometry(world,houses){
  return model(({tri,quad})=>{
    for(const h of houses){
      const rings=h.rings.map((ring,i)=>{
        const points=ring.map(([x,z])=>new THREE.Vector2(x,z));
        if(THREE.ShapeUtils.isClockWise(points)!==(i>0))points.reverse();
        return points;
      });
      const faces=THREE.ShapeUtils.triangulateShape(rings[0],rings.slice(1));
      const points=rings.flat(), heights=points.map(p=>world.ground(p.x,p.y));
      const base=Math.min(...heights)-2;
      const roof=Math.max(world.ground(h.x,h.z)+h.height,Math.max(...heights)+2);
      const top=points.map(p=>[p.x,roof,p.y]);
      for(const [a,b,c] of faces)tri(top[a],top[c],top[b],snow);
      const tone=[0xc4b49f,0xdecfbb,0xbca18a,0xd4c9b9][Math.abs(Math.floor(h.x))%4];
      for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
        const a=ring[j], b=ring[i], len=a.distanceTo(b);
        if(!len)continue;
        const dx=(b.x-a.x)/len,dz=(b.y-a.y)/len;
        const point=(u,y,out)=>[a.x+dx*u+dz*out,y,a.y+dz*u-dx*out];
        const panel=(l,r,y,t,out,color)=>quad(point(l,y,out),point(l,t,out),point(r,t,out),point(r,y,out),color);
        const stone=Math.min(roof-.66,world.ground(h.x,h.z)+2.7);
        panel(0,len,base,stone,0,0x897e73);
        panel(0,len,stone,roof-.32,0,tone);
        panel(0,len,roof-.32,roof,0,snow);
        panel(0,len,roof-.66,roof-.32,.05,trim);
        const cols=Math.floor(len/2.65);
        if(!cols)continue;
        for(let y=roof-3.1;y>base;y-=3){
          panel(0,len,y-.16,y+.14,.06,timber);
          panel(0,len,y+.14,y+.22,.08,snow);
          for(let k=0;k<cols;k++){
            const mid=len*(k+.5)/cols;
            panel(mid-.96,mid+.96,y+.22,y+2.06,.02,trim);
            panel(mid-.85,mid+.85,y+.25,y+1.94,.04,(i+k+Math.floor(y))%9?0x28455a:0xffcc88);
            panel(mid-.04,mid+.04,y+.25,y+1.94,.06,timber);
          }
          if(y>stone && len>5){
            panel(0,len,y+.36,y+.84,.28,trim);
            panel(0,len,y+.84,y+.93,.29,snow);
          }
        }
      }
    }
  });
}

export function landscapeModels(near) {
  const rock=model(draw=>outcrop(draw,false,1));
  return {
    pine:[near.pine,treetop(false,false),treetop(false,true)],
    fir:[near.fir,treetop(true,false),treetop(true,true)],
    rock:[near.rock,rock,rock],
    crag:[0,1,2].map(level=>model(draw=>outcrop(draw,true,level))),
    chalet:[near.chalet,model(draw=>distantChalet(draw,true)),model(distantChalet)],
    residence:[0,1,2].map(level=>model(draw=>residence(draw,level))),
  };
}

function chalet({ box, tri }) {
  box(0, -.99, 0, 9.6, 4.4, 7.2, 0xb9a698);
  box(0, 2.71, 0, 9.6, 3, 7.2, timber);
  box(0, 1.22, 0, 9.88, .21, 7.43, trim);
  box(0, .45, 3.64, 1.54, 2.45, .16, trim);
  box(0, .37, 3.75, 1.25, 2.31, .11, timber);
  box(0, 1.06, 3.83, .91, .54, .08, 0xffc573);
  for (const side of [-1, 1]) {
    tri([-4.8*side, 4.19, 3.6*side], [4.8*side, 4.19, 3.6*side], [0, 6.59, 3.6*side], timber);
    const roll = -side * Math.atan(.5);
    box(2.72*side, 5.26, 0, 6.26, .3, 8.66, trim, roll);
    box(2.79*side, 5.55, 0, 6.5, .41, 8.78, snow, roll);
    for (const x of [-3.35, -1.12, 1.12, 3.35]) {
      box(x, 2.91, 3.65*side, 1.81, 1.54, .15, trim);
      box(x, 2.91, 3.74*side, 1.1, 1.28, .08, 0xffc573);
      box(x, 2.91, 3.8*side, .09, 1.35, .08, trim);
      box(x, 3.12, 3.8*side, 1.14, .09, .08, trim);
    }
    for (const z of [-2, 0, 2]) {
      box(4.85*side, 2.87, z, .15, 1.52, 1.32, trim);
      box(4.94*side, 2.87, z, .06, 1.24, 1.07, 0xffd484);
    }
  }
  box(0, 1.79, 4.12, 9.9, .18, 1.14, trim);
  box(0, 2.64, 4.6, 9.9, .16, .17, timber);
  box(0, 2.77, 4.6, 9.9, .12, .18, snow);
  for (let i = -10; i <= 10; i++) box(i*.48, 2.22, 4.6, .18, .85, .13, timber);
  box(-2.87, 5.99, -1.62, .83, 2.14, .83, 0x804632);
  box(-2.87, 7.11, -1.62, 1, .19, 1, trim);
  box(-2.87, 7.27, -1.62, 1.02, .17, 1.02, snow);
}

function gondola({ box, band, cap }) {
  const crossSection = [[1,.61], [.68,1], [-.68,1], [-1,.61], [-1,-.61], [-.68,-1], [.68,-1], [1,-.61]];
  const section = (y,r) => crossSection.map(([x,z]) => [1.22*r*x, y, 1.03*r*z]);
  let rim = section(-4, .76);
  cap(rim, [0,-4,0], iron, true);
  for (const [y,r,color] of [
    [-3.83,.9,iron], [-3.35,1,red], [-3.25,1.01,snow], [-3.09,1,red],
    [-2.08,.94,[0x497e98, 0x163951, 0x346686, 0x122b44]],
    [-1.89,.9,red], [-1.78,.74,iron],
  ]) {
    const next = section(y, r);
    band(rim, next, color);
    rim = next;
  }
  cap(rim, [0,-1.78,0], iron);
  for (const s of [-1, 1]) {
    box(s*1.18, -2.57, 0, .08, 1.03, .12, iron);
    box(0, -2.57, s, .1, 1.03, .1, iron);
  }
  box(0, -1.74, 0, .89, .22, .58, steel);
  box(.26, -.98, 0, .15, 1.51, .21, iron, -.36);
  box(.25, -.17, 0, .66, .18, .21, iron);
  box(0, -.03, 0, .24, .18, .72, steel);
}

function pylon({ box, band }) {
  const shaft = (y,r) => ring(8, .38, (x,z) => [x*r,y,z*r]);
  box(0, -1, 0, 1.65, 3, 1.65, 0x94a2a9);
  band(shaft(0,.61), shaft(10.49,.34), 0x74899a);
  box(0, 1.29, 0, 1.32, 1.63, 1.32, 0xff6224);
  box(0, 10.37, 0, 6.66, .42, .59, steel);
  box(0, 10.61, 0, 6.67, .1, .63, snow);
  for (const s of [-1, 1]) {
    box(1.34*s, 9.46, 0, 3.04, .22, .29, steel, .59*s);
    box(3*s, 10.66, 0, .42, .26, 3.84, steel);
    for (const z of [-1.57,-.6,.6,1.57]) box(3*s, 10.86, z, .25, .28, .43, iron);
  }
}

export function makeScenery() {
  return {
    pine: evergreen(false), fir: evergreen(true), rock: model(outcrop),
    chalet: model(chalet), gondola: model(gondola), pylon: model(pylon),
  };
}
