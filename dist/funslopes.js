// The two real fun slopes of Tignes (tignes.net, "Fun areas"):
//   « Animaux super-héros », from the top of the Bollin chairlift at Val
//   Claret: bends, whoops and tunnels, with the mountain animals and their
//   super powers appearing all along the way.
//   Kästle race track, at the foot of the Palafour chairlift in Tignes le Lac,
//   at the bottom of the Anémone piste: a parallel slalom to race your family,
//   then a fun course with tunnels and bells.
// OpenStreetMap has neither line, so each is drawn beside the real piste it
// runs along, from the real lift. The resort publishes no plan of the
// features, so their order and spacing here are ours.
import * as T from './vendor/three.module.js';

const {abs,atan2,cos,sin,hypot,PI,min,max}=Math;
const clamp=(x,lo,hi)=>min(hi,max(lo,x));

// host: the piste it runs beside; from/to: metres along the host (negative
// counts back from its end); side: which side of the host; wiggle: the bends.
export const FUN_SLOPES={
  tignes:[
    {name:'Animaux Super-Héros',host:/^Bo.u$/,from:0,to:560,side:1,half:4.5,
      wiggle:s=>6*sin(2*PI*s/64)*clamp(s/30,0,1),
      fun:{theme:'animals',whoops:[[58,92],[228,262],[410,446]],tunnels:[140,330,500],
        animals:[30,105,175,250,300,370,455,530]}},
    {name:'Kästle Race Track',host:/^Anemone$/,from:-300,to:-6,side:-1,half:6.5,
      wiggle:s=>4.5*sin(2*PI*(s-160)/48)*clamp((s-160)/25,0,1),
      fun:{theme:'race',whoops:[[236,258]],tunnels:[205,272],bells:[172,186,222,266],
        slalom:{start:6,finish:150,lane:3,gates:12}}}
  ]
};

// Points every metre along a host polyline between two distances.
function stretch(points,from,to){
  const at=[0];
  for(let i=1;i<points.length;i++)at.push(at[i-1]+hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
  const total=at.at(-1);
  if(from<0)from+=total;
  if(to<=0)to+=total;
  from=clamp(from,0,total);to=clamp(to,from,total);
  const out=[];
  let i=1;
  for(let s=from;s<=to+1e-6;s+=3){
    while(i<at.length-1&&at[i]<s)i++;
    const t=clamp((s-at[i-1])/max(1e-6,at[i]-at[i-1]),0,1);
    const [x0,z0]=points[i-1],[x1,z1]=points[i];
    out.push([x0+(x1-x0)*t,z0+(z1-z0)*t]);
  }
  return out;
}

// Add the fun slopes to a resort's pistes before its lookups are built.
export function addFunSlopes(id,data){
  for(const slope of FUN_SLOPES[id]||[]){
    if(data.pistes.some(p=>p.name===slope.name))continue;
    const host=data.pistes.filter(p=>slope.host.test(p.name||'')).sort((a,b)=>b.points.length-a.points.length)[0];
    if(!host)continue;
    const base=stretch(host.points,slope.from,slope.to);
    if(base.length<4)continue;
    // Offset each point sideways: clear of the host's groomed width, plus the bends.
    const reach=({novice:19,easy:17,intermediate:15})[host.level]||12;
    const points=base.map((p,i)=>{
      const a=base[max(0,i-3)], b=base[min(base.length-1,i+3)];
      const yaw=atan2(b[0]-a[0],a[1]-b[1]);
      const off=slope.side*(reach+slope.half+2)+slope.wiggle(i*3);
      return [+(p[0]+cos(yaw)*off).toFixed(2),+(p[1]+sin(yaw)*off).toFixed(2)];
    });
    data.pistes.push({name:slope.name,level:'novice',points,track:slope.half,fun:slope.fun,sources:['tignes.net fun areas']});
  }
}

// How far down a fun slope a point is, and how far off its centre line.
export function project(piste,x,z){
  const {points:p,at}=piste;
  let best={along:0,off:Infinity};
  for(let i=1;i<p.length;i++){
    const [x0,z0]=p[i-1], dx=p[i][0]-x0, dz=p[i][1]-z0, len2=dx*dx+dz*dz||1e-9;
    const t=clamp(((x-x0)*dx+(z-z0)*dz)/len2,0,1), off=hypot(x-x0-t*dx,z-z0-t*dz);
    if(off<best.off)best={along:at[i-1]+t*(at[i]-at[i-1]),off};
  }
  return best;
}

// The parallel slalom clock: it starts as you pass the start banner moving,
// stops on the finish line, and keeps your best. Stepping out of your lane
// for a moment is fine; leaving the course, or two minutes, ends the run.
export function slalomClock(piste,{start,finish}){
  const clock={best:null,running:null};
  clock.step=run=>{
    const e={};
    if(run.air||run.ride)return e;
    const {along,off}=project(piste,run.x,run.z), on=off<piste.width+1.5;
    if(clock.running!==null){
      if(off>piste.width+14||run.time-clock.running>120||along<start-5){clock.running=null;e.dnf=true;}
      else if(on&&along>=finish){
        e.finish=run.time-clock.running;e.best=clock.best;
        if(clock.best===null||e.finish<clock.best)clock.best=e.finish;
        clock.running=null;
      }
    }
    // Passing the start banner (again) starts a fresh run.
    if(on&&along>start&&along<start+8&&run.speed>1&&(clock.running===null||run.time-clock.running>3)){clock.running=run.time;e.start=true;}
    return e;
  };
  return clock;
}

// Where a point on a fun slope is: position, heading and the ground under it.
function spot(world,piste,along,across=0){
  const {points:p,at}=piste;
  let i=1;
  while(i<at.length-1&&at[i]<along)i++;
  const t=clamp((along-at[i-1])/max(1e-6,at[i]-at[i-1]),0,1);
  const [x0,z0]=p[i-1],[x1,z1]=p[i], yaw=atan2(x1-x0,z0-z1);
  const x=x0+(x1-x0)*t+cos(yaw)*across, z=z0+(z1-z0)*t+sin(yaw)*across;
  return {x,z,yaw,y:world.surface(x,z)};
}

// Build parts in local coordinates with flat colours, then bake into one mesh.
function kit(){
  const parts=[];
  const add=(geo,color,[x,y,z]=[0,0,0],[rx,ry,rz]=[0,0,0],[sx,sy,sz]=[1,1,1])=>{
    geo=geo.index?geo.toNonIndexed():geo;
    geo.scale(sx,sy,sz);geo.rotateX(rx);geo.rotateY(ry);geo.rotateZ(rz);geo.translate(x,y,z);
    const tint=new T.Color(color), n=geo.attributes.position.count, c=new Float32Array(n*3);
    for(let i=0;i<n;i++)tint.toArray(c,i*3);
    geo.setAttribute('color',new T.BufferAttribute(c,3));
    parts.push(geo);
  };
  const bake=()=>{
    const geo=new T.BufferGeometry(), count=parts.reduce((n,g)=>n+g.attributes.position.count,0);
    for(const name of ['position','normal','color']){
      const array=new Float32Array(count*3);
      let k=0;
      for(const g of parts){array.set(g.attributes[name].array,k);k+=g.attributes[name].array.length;}
      geo.setAttribute(name,new T.BufferAttribute(array,3));
    }
    return geo;
  };
  return {add,bake};
}

const cape=0xe8331f, mask=0xffcc1a;
// The super-hero animals: each in a red cape with a yellow mask, about rider height.
const animals={
  marmot(add){
    add(new T.CapsuleGeometry(.36,.5,4,10),0x8a5a33,[0,.66,0]);
    add(new T.SphereGeometry(.3,10,8),0x8a5a33,[0,1.32,-.04]);
    add(new T.SphereGeometry(.21,8,6),0xe0b98a,[0,.62,-.26],[0,0,0],[1,1.3,.6]);
    for(const s of [-1,1]){
      add(new T.SphereGeometry(.08,6,5),0x5a381e,[s*.2,1.58,-.02]);
      add(new T.CapsuleGeometry(.07,.3,2,6),0x8a5a33,[s*.38,.95,-.12],[0,0,s*-.9]);
    }
    add(new T.BoxGeometry(.54,.1,.12),mask,[0,1.38,-.26]);
  },
  ibex(add){
    add(new T.CapsuleGeometry(.3,.85,4,10),0x9a7650,[0,1.02,0],[PI/2,0,0]);
    add(new T.BoxGeometry(.26,.34,.4),0x9a7650,[0,1.45,-.66],[-.3,0,0]);
    for(const [x,z] of [[-.16,-.4],[.16,-.4],[-.16,.4],[.16,.4]])add(new T.CylinderGeometry(.06,.05,.78,6),0x5b432c,[x,.4,z]);
    for(const s of [-1,1])add(new T.TorusGeometry(.32,.045,5,10,PI*1.1),0x6e5a43,[s*.1,1.72,-.38],[0,PI/2,.3]);
    add(new T.BoxGeometry(.3,.08,.08),mask,[0,1.52,-.87]);
  },
  eagle(add){
    add(new T.CylinderGeometry(.06,.06,1.3,6),0x6b7681,[0,.65,0]);
    add(new T.CapsuleGeometry(.22,.5,4,8),0x5a3b22,[0,1.62,0],[.3,0,0]);
    add(new T.SphereGeometry(.17,8,6),0xf6f2e8,[0,2.06,-.14]);
    add(new T.ConeGeometry(.06,.18,6),0xf2b705,[0,2.04,-.32],[-PI/2,0,0]);
    for(const s of [-1,1])add(new T.BoxGeometry(1.1,.05,.42),0x4a3020,[s*.72,1.78,0],[0,0,s*.28]);
    add(new T.BoxGeometry(.34,.07,.06),mask,[0,2.1,-.29]);
  },
  chamois(add){
    add(new T.CapsuleGeometry(.26,.75,4,10),0xb07a45,[0,.95,0],[PI/2,0,0]);
    add(new T.BoxGeometry(.22,.3,.34),0xe9dcc4,[0,1.36,-.58],[-.3,0,0]);
    add(new T.BoxGeometry(.24,.06,.3),0x2a2018,[0,1.4,-.6],[-.3,0,0]);
    for(const [x,z] of [[-.14,-.34],[.14,-.34],[-.14,.34],[.14,.34]])add(new T.CylinderGeometry(.05,.04,.72,6),0x3a2a1c,[x,.36,z]);
    for(const s of [-1,1])add(new T.TorusGeometry(.12,.025,4,8,PI),0x1b140e,[s*.07,1.62,-.58],[0,PI/2,0]);
    add(new T.BoxGeometry(.26,.07,.07),mask,[0,1.45,-.77]);
  },
  ptarmigan(add){
    add(new T.SphereGeometry(.42,10,8),0xf4f4ef,[0,.5,0],[0,0,0],[1,.9,1.2]);
    add(new T.SphereGeometry(.22,8,6),0xf4f4ef,[0,1.0,-.28]);
    add(new T.ConeGeometry(.05,.12,5),0x2a2a2a,[0,.98,-.5],[-PI/2,0,0]);
    add(new T.BoxGeometry(.3,.05,.06),0xd6262b,[0,1.1,-.45]);
    add(new T.BoxGeometry(.34,.07,.06),mask,[0,1.04,-.48]);
  }
};
function hero(name){
  const {add,bake}=kit();
  animals[name](add);
  // The cape, from the shoulders down the back, flaring out.
  const top=name==='eagle'?1.9:name==='marmot'?1.12:name==='ptarmigan'?.9:1.3;
  const cloth=new T.BufferGeometry();
  cloth.setAttribute('position',new T.Float32BufferAttribute([-.2,top,.18, .2,top,.18, .42,top-.95,.42, -.2,top,.18, .42,top-.95,.42, -.42,top-.95,.42],3));
  cloth.computeVertexNormals();
  add(cloth,cape);
  // A low snow plinth so they read as placed, not floating.
  add(new T.CylinderGeometry(.62,.72,.18,10),0xf3f6fa,[0,.05,0]);
  return bake();
}

// One repeating strip of coated cloth. The welds, puckering and two
// rows of stitching line up with the inflated panels on both courses.
function tunnelCloth(){
  const n=128, pixels=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const edge=min(y,n-1-y), fold=max(0,1-edge/39);
    let v=233+4*sin(x*PI*.5)*cos(y*PI)+3*sin((x+3*y)*PI/8);
    v+=fold*fold*(14*sin(x*PI/8+.14*y)+7*sin(x*PI/2-.23*y));
    if(edge<2)v*=.59;
    if(edge===4||edge===8)v=(x%5<3)?254:139;
    const i=4*(x+y*n);
    pixels[i]=pixels[i+1]=pixels[i+2]=clamp(v,0,255);pixels[i+3]=255;
  }
  const map=new T.DataTexture(pixels,n,n);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;
  return new T.MeshStandardMaterial({vertexColors:true,map,roughness:.48,envMapIntensity:.8});
}

// Sweep the inside and outside of each padded rib into one indexed mesh.
// The fall across the track can exceed four metres by the Bollin chair.
function tunnel(world,s,width,colors){
  const r=width+.65, c=cos(s.yaw), d=sin(s.yaw), steps=28;
  const samples=[-3.9,0,3.9].map(z=>[-r,0,r].map(x=>
    world.surface(s.x+c*x-d*z,s.z+d*x+c*z)-s.y));
  const position=[],color=[],uv=[],faces=[];
  const sleeve=new T.Color(0x243345), stripe=new T.Color(0xf4efe0), snow=new T.Color(0xf1f6fc);
  const panels=colors.map(hex=>new T.Color(hex));
  // Rows follow the three stations at each wall and the centre. The
  // quadratic across them raises the crown smoothly above a banked turn.
  function sweep(rows,lo=-2,hi=steps+2){
    const stride=hi-lo+1;
    for(const [j,[z,offset,tint,shade]] of rows.entries()){
      const a=samples[1],b=samples[z<0?0:2],u=abs(z)/3.9;
      const [left,mid,right]=a.map((y,i)=>y+u*(b[i]-y));
      for(let i=lo;i<=hi;i++){
        const angle=(clamp(i,0,steps)/steps-.5)*PI,t=sin(angle),foot=max(0,-i,i-steps);
        const base=mid+.5*t*(right-left+t*(right+left-2*mid));
        let dr=offset, light=shade;
        if(tint===snow){
          const edge=max(abs(z)/3.71,abs(i-steps/2)/7);
          dr+=.054*sin(1.33*i+z)+.035*cos(4*z-i)-.49*edge**6;
          light-=.25*edge**4;
        }
        const radius=r+dr;
        const y=foot===2?-.68:foot===1?.26:.57+(radius-.54)*cos(angle);
        const k=position.length/3, baseTint=foot===2?sleeve:tint;
        position.push(radius*t,base+y,z);
        light*=foot===2?.33:foot===1?.66:1;
        color.push(baseTint.r*light,baseTint.g*light,baseTint.b*light);
        uv.push(angle*r+foot*.42*Math.sign(angle),tint===snow?.5:(z+3.5)/.875);
        if(i>lo&&j)faces.push(k-stride-1,k-stride,k-1,k-1,k-stride,k);
      }
    }
  }
  for(let i=0;i<8;i++){
    const z=(i-4)*.875, p=panels[i%2];
    sweep([[z,.08,p,.39],[z+.062,-.052,p,.85],[z+.4375,-.13,p,1],
      [z+.813,-.052,p,.85],[z+.875,.08,p,.39]]);
    sweep([[z+.875,.25,p,.61],[z+.4375,.395,p,1],[z,.25,p,.61]]);
  }
  // Rounded end guards with a pale visibility stripe around each mouth.
  for(const side of [-1,1]){
    const rim=[[3.44,.08,sleeve,.62],[3.49,-.18,sleeve,.89],[3.62,-.235,sleeve,1],
      [3.77,-.16,sleeve,1],[3.82,.016,sleeve,.85],[3.84,.041,stripe,1],
      [3.84,.14,stripe,1],[3.82,.162,sleeve,.9],[3.79,.38,sleeve,1],
      [3.66,.51,sleeve,1],[3.5,.465,sleeve,.86],[3.44,.21,sleeve,.65]];
    sweep(side>0?rim:rim.reverse().map(([z,...rest])=>[-z,...rest]));
  }
  // A soft snow blanket curls into the outer skin around the edges.
  sweep(Array.from({length:19},(_,i)=>[(9-i)*3.71/9,.63,snow,1]),7,21);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(faces);geo.computeVertexNormals();
  return geo;
}

function bellPost(){
  const {add,bake}=kit();
  add(new T.CylinderGeometry(.05,.05,1.9,6),0x1c2433,[0,.95,0]);
  add(new T.BoxGeometry(.7,.06,.06),0x1c2433,[-.32,1.86,0]);
  return bake();
}
function bell(){
  const {add,bake}=kit();
  add(new T.CylinderGeometry(.05,.17,.24,10,1,true),0xe0b23a,[0,-.16,0]);
  add(new T.SphereGeometry(.06,6,5),0xe0b23a,[0,-.04,0]);
  add(new T.SphereGeometry(.035,6,5),0x7a5a1a,[0,-.3,0]);
  const geo=bake();
  return geo;
}
function gate(color){
  const {add,bake}=kit();
  for(const s of [-1,1])add(new T.CylinderGeometry(.025,.025,1.8,5),0xf4f4f0,[s*.45,.9,0]);
  add(new T.BoxGeometry(.9,.55,.02),color,[0,1.35,0]);
  return bake();
}
// A banner across the course on two posts, with a canvas face for the text,
// high enough that the chase camera passes under it.
function banner(width,text){
  const {add,bake}=kit();
  for(const s of [-1,1])add(new T.CylinderGeometry(.09,.09,5.3,8),0x1c2433,[s*(width/2+.3),2.65,0]);
  add(new T.BoxGeometry(width+.9,.9,.12),0x1c2433,[0,5,0]);
  const mesh=new T.Mesh(bake(),material);
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const face=new T.Mesh(new T.PlaneGeometry(width+.7,.75),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
  face.position.set(0,5,.07);
  mesh.add(face);
  const write=line=>{
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#e8331f';ctx.fillRect(0,0,512,96);
    ctx.fillStyle='#fffcf1';ctx.font='800 54px Barlow, system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(line,256,50,490);
    map.needsUpdate=true;
  };
  write(text);
  return {mesh,write};
}

// A long park can bend back towards the camera or pass beneath a lift.
// Measure to the whole footprint, ignoring altitude. Leave 200 m between
// entering and leaving the distant band so turns don't flicker at its edge.
export function parkCulling(objects){
  const bounds=objects.map(o=>new T.Box3().setFromObject(o));
  return ({x,z})=>{
    for(let i=0;i<objects.length;i++){
      const {min:a,max:b}=bounds[i];
      const dx=max(a.x-x,x-b.x,0), dz=max(a.z-z,z-b.z,0);
      objects[i].visible=dx*dx+dz*dz<(objects[i].visible?2600:2400)**2;
    }
  };
}

let material;
// Everything you see on the fun slopes, and what happens as you ride them:
// bells ring as you pass, and the slalom times you from gate to finish.
export function funProps(world,scene){
  const slopes=(world.parks||[]).filter(p=>p.fun);
  if(!slopes.length||typeof document==='undefined')return null;
  material??=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const group=new T.Group();
  scene.add(group);
  const place=(geo,s,yawOffset=0,lift=0)=>{
    const m=geo.isObject3D?geo:new T.Mesh(geo,material);
    m.position.set(s.x,s.y+lift,s.z);
    m.rotation.y=-s.yaw+yawOffset;
    m.castShadow=true;
    group.add(m);
    return m;
  };
  const bells=[], clocks=[], cloth=tunnelCloth();
  for(const piste of slopes){
    const f=piste.fun, w=piste.width;
    const colors=f.theme==='race'?[0xe8331f,0xf4f4f0]:[0x2bb673,0xff8a1f];
    for(const along of f.tunnels||[]){
      const s=spot(world,piste,along);
      const arch=place(new T.Mesh(tunnel(world,s,w,colors),cloth),s);
      arch.receiveShadow=true;
    }
    const names=Object.keys(animals);
    (f.animals||[]).forEach((along,i)=>{
      const side=i%2?1:-1, s=spot(world,piste,along,side*(w+1.8));
      // Face the riders coming down, turned a little toward the track.
      place(hero(names[i%names.length]),s,PI-side*.5);
    });
    (f.bells||[]).forEach((along,i)=>{
      const side=i%2?1:-1, s=spot(world,piste,along,side*(w-.4));
      const post=place(bellPost(),s,side>0?PI:0);
      const swing=new T.Group(), b=new T.Mesh(bell(),material);
      swing.position.set(-.6,1.84,0);swing.add(b);post.add(swing);
      const at=spot(world,piste,along,side*(w-1));
      bells.push({x:at.x,z:at.z,swing,phase:0,rung:false});
    });
    if(f.slalom){
      const {start,finish,lane,gates}=f.slalom, step=(finish-start-14)/(gates-1);
      for(let g=0;g<gates;g++){
        const along=start+10+g*step, wobble=g%2?1.1:-1.1;
        for(const [side,color] of [[-1,0xe8331f],[1,0x1f6fff]])place(gate(color),spot(world,piste,along,side*lane+wobble),0);
      }
      const top=banner(w*2,'START'), end=banner(w*2,'PARALLEL SLALOM');
      place(top.mesh,spot(world,piste,start));
      place(end.mesh,spot(world,piste,finish));
      clocks.push(Object.assign(slalomClock(piste,f.slalom),{write:end.write}));
    }
  }
  function update(run,dt){
    const out={};
    if(!run.free||run.ride)return out;
    if(run.rewinding){for(const c of clocks)c.running=null;return out;}
    for(const b of bells){
      const near=(b.x-run.x)**2+(b.z-run.z)**2<2.4**2;
      if(near&&!b.rung&&run.speed>2){b.rung=true;b.phase=1;out.bell=true;}
      if(!near)b.rung=false;
      b.phase=max(0,b.phase-dt*.6);
      b.swing.rotation.x=sin(run.time*14)*.7*b.phase;
    }
    for(const c of clocks){
      const e=c.step(run);
      if(e.finish!==undefined)c.write(e.finish.toFixed(2)+' s'+(c.best===e.finish?'  ·  BEST':''));
      Object.assign(out,e);
    }
    return out;
  }
  update.cull=parkCulling(group.children);
  return update;
}
