// Simulated snow formations on mapped runs. The 20 m height survey gives us
// the mountain; it can't resolve a wind lip or individual tracks of moguls.
import { randomSeed } from './course.js';
import { jumpLane, powderTerrain } from './powder.js';

const {abs,cos,sin,hypot,floor,max}=Math;
export const tileSize=400;
const tile=(x,z)=>floor(x/tileSize)+64*floor(z/tileSize);
const bell=t=>max(0,1-t*t)**2;

// Metres along the opening pistes, type, signed offset to the rider's right.
// In each pair a low roller lets riders pump into a steeper second crest.
const lines={
  'way/94376859':[[112,'roll',-3],[156,'lip',10],[245,'roll',3],[266,'pop',3],
    [340,'lip',-10],[419,'bank',12]],
  'way/225902424':[[265,'lip',8],[326,'roll',-2],[347,'pop',-2],[448,'bank',-9],
    [725,'lip',-8],[805,'roll',2],[826,'pop',2],[885,'lip',8]]
};

function shape(p,x,z){
  const a=x-p.x,b=z-p.z;
  const s=a*p.dx+b*p.dz, u=b*p.dx-a*p.dz;
  if(abs(s)>=p.length||abs(u)>=p.width)return 0;
  if(p.kind==='windlip'){
    // Broad windward ramp, curling crest and a sharper drop on the lee side.
    const v=u/p.width,t=s+1.6*v*(p.side+.45*v);
    return p.h*bell(v*v)*(1+.17*p.side*v-.27*v*v)*bell(t/(t<0?p.length-2.4:5.2));
  }
  if(p.powder){
    const v=u/p.width,t=s/p.length;
    return p.h*bell(t)*bell(v)*(1+.38*p.side*t*v);
  }
  if(p.kind==='bumps'){
    // Interleaved rows leave a winding trough between the high points.
    const row=cos(s*.91+.36*sin(u*1.3)), lane=cos(u*1.23+.46*sin(s*.56));
    return p.h*bell((s/p.length)**3)*bell((u/p.width)**2)*(.5+.5*row*lane)**1.5;
  }
  if(p.kind==='lip'){
    // The drift tapers into a shoulder. Cut closer to the crest for more pop.
    const t=s+.27*p.side*u;
    return p.h*bell(u/p.width)*bell(t/(t<0?6.6:4.7));
  }
  return p.h*bell(s/p.length)*bell(u/p.width);
}

export function naturalTerrain(world,clear){
  const tiles=new Map(), h=world.ground;
  for(const piste of world.pistes){
    if(!piste.sources||piste.park||piste.level==='novice'||!piste.name)continue;
    const {points,width,surface}=piste, at=[0];
    for(let i=1;i<points.length;i++){
      at.push(at[i-1]+hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
    }
    const total=at.at(-1), random=randomSeed(Math.round(points[0][0]*89+points[0][1]*211));
    const opening=lines[piste.sources[0]]||[];
    function add(s,kind,offset){
      let i=1;
      while(at[i]<s)i++;
      const [a,b]=points[i-1],len=at[i]-at[i-1];
      const dx=(points[i][0]-a)/len,dz=(points[i][1]-b)/len;
      const x=a+(s-at[i-1])*dx-dz*offset,z=b+(s-at[i-1])*dz+dx*offset;
      const grade=(h(x-9*dx,z-9*dz)-h(x+9*dx,z+9*dz))/18;
      if(grade<.16||grade>.58)return;
      const [length,half,rise]=kind==='lip'?[8.5,5.6,1.32]:kind==='bank'?[17,7,1.54]:
        kind==='bumps'?[24,9,.49]:kind==='pop'?[7,8,.82]:[7.7,8,.69];
      const radius=hypot(length,half);
      // Each detail patch fits within one near tile and clears its LOD seam.
      if(tile(x-radius-2,z-radius-2)!==tile(x+radius+2,z+radius+2)||!clear(x,z,radius,piste))return;
      const key=tile(x,z);
      if(!tiles.has(key))tiles.set(key,[]);
      const forms=tiles.get(key);
      if(forms.some(p=>hypot(x-p.x,z-p.z)<radius+p.radius-2))return;
      forms.push({x,z,dx,dz,kind,length,width:half,radius,side:Math.sign(offset),h:rise*(.86+.25*random())});
    }
    for(const [s,kind,offset] of opening)if(s<total-45)add(s,kind,offset);
    const bumps=surface==='mogul';
    for(let s=(opening.at(-1)?.[0]||0)+65+random()*35;s<total-60;s+=bumps?53:90+random()*85){
      const side=random()<.5?-1:1;
      if(bumps)add(s,'bumps',0);
      else if(surface==='backcountry')add(s,random()<.52?'lip':'roll',side*width*.36);
      else if(piste.level==='easy')add(s,'bank',side*(width-3));
      else{
        const t=random();
        if(t<.3)add(s,'roll',side*width*.34);
        else add(s,t<.62?'bank':'lip',side*(width-4));
      }
    }
  }
  const powder=powderTerrain(world,clear,tileSize);
  // A tile contains many small drifts. Only sample those in the current
  // 25 m square during mesh construction and the 120 Hz contact loop.
  const built=new Set(),cells=new Map();
  const cell=(x,z)=>floor(x/25)+2048*floor(z/25);
  function prepare(x,z){
    const key=tile(x,z);
    if(built.has(key))return;
    built.add(key);
    const forms=tiles.get(key)||[];
    powder.fill(floor(x/tileSize)*tileSize,floor(z/tileSize)*tileSize,forms);
    if(forms.length)tiles.set(key,forms);
    for(const p of forms){
      const r=p.kind==='windlip'?31:p.radius;
      for(let i=floor((p.x-r)/25);i<=floor((p.x+r)/25);i++)
        for(let j=floor((p.z-r)/25);j<=floor((p.z+r)/25);j++){
          const k=i+2048*j;
          if(!cells.has(k))cells.set(k,[]);
          cells.get(k).push(p);
        }
    }
  }
  world.landforms=(x,z)=>{prepare(x,z);return tiles.get(tile(x,z));};
  world.powderClearance=(x,z)=>{
    if(powder.inLane(x,z,0))return true;
    prepare(x,z);
    const forms=cells.get(cell(x,z));
    if(forms)for(const p of forms)if(jumpLane(p,x,z))return true;
    return false;
  };
  world.relief=(x,z)=>{
    prepare(x,z);
    const forms=cells.get(cell(x,z));
    let height=0;
    if(forms)for(const p of forms)height=max(height,shape(p,x,z));
    return height;
  };
  const base=world.surface;
  world.surface=(x,z)=>base(x,z)+world.relief(x,z);
}
