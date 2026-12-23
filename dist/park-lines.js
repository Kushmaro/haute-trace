// Winter builds change. The anchors, line counts and estimated dimensions
// used here are documented in MAPS.md. All distances are in metres.
const {abs,cos,sin,max,min,PI}=Math;
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);

// Each line has its own fall line. A deck stays straight even where the
// survey polyline bends or crosses the next lane.
export function linePoint(line,s,u=0){
  return {x:line.x+s*line.fx-u*line.fz,z:line.z+s*line.fz+u*line.fx};
}

function table(s,h,deck,kind='table'){
  const ramp=kind==='wall'?14:Math.round(h*3.1+1), land=Math.round(h*4+3);
  return {kind,s,h,ramp,deck,land,start:s-ramp,end:s+deck+land};
}
const jib=(s,kind)=>({kind,s,start:s-8,end:s+7,h:kind==='box'?.48:.64});
const rollers=(s,h)=>({kind:'roller',s,h,start:s-5,end:s+6});

export function buildLines(world){
  const lines=world.parkLines=[];
  function line(name,level,x,z,degrees,offset,width,features){
    const yaw=degrees*PI/180,fx=sin(yaw),fz=-cos(yaw);
    x-=fz*offset;z+=fx*offset;
    const length=features.at(-1).end+5;
    const l={name,level,x,z,fx,fz,yaw,width,features,length,park:'park'};
    const lane=features[0].kind==='double'?-3:0;
    l.points=[0,length].map(s=>{const p=linePoint(l,s,lane);return [p.x,p.z];});
    for(const f of features){
      // Take out the crossfall on the launch face and grind surface. Preserve
      // the underlying slope on approach and blend back into it on landing.
      const {x:a,z:b}=linePoint(l,f.s);
      f.floor=world.ground(a,b);
      f.pitch=(world.ground(a+fx*5,b+fz*5)-world.ground(a-fx*5,b-fz*5))/10;
    }
    lines.push(l);
  }
  for(const p of world.parks){
    const id=p.sources?.[0];
    if(id==='way/56681499'){
      world.parkLodge=[-1735.2,683.6,'park','Chill Zone'];
      // Grattalu, then the lower expert zone under the Palet tow.
      line('Alpha Park · XS','novice',-2099,211,130,10,5,[
        rollers(35,.38),rollers(47,.48),rollers(59,.55),jib(86,'box'),table(121,.91,3),jib(149,'box')]);
      line('Alpha Park · S','easy',-2099,211,130,0,5,[
        table(36,1.3,4),table(86,1.55,5),table(138,1.8,6)]);
      line('Alpha Park · Jib','easy',-1882,496,164,0,5,[
        jib(37,'box'),jib(69,'rail'),jib(111,'box'),jib(153,'rail')]);
      // The three pairs straddle the earthworks visible on the IGN orthophoto.
      line('Alpha Park · L / XL','advanced',-1809,720,104.7,0,10,[
        table(45,3.35,10,'double'),table(112,3.8,12,'double'),table(200,4.1,14,'double')]);
      line('Alpha Park · M','intermediate',-1809,720,104.7,23,6.5,[
        table(47,2.1,6),table(115,2.45,7),table(193,2.65,8)]);
      line('Alpha Park · Red rails','intermediate',-1809,720,104.7,33,3,[
        jib(75,'rail'),jib(117,'rail'),jib(184,'rail')]);
      line('Alpha Park · Black rails','advanced',-1809,720,104.7,13,3,[
        jib(41,'rail'),jib(103,'rail'),jib(155,'rail')]);
    }
    if(id==='way/367871544'){
      world.parkLodge=[-536.4,-1458.9,'park','SPARK Chalet'];
      line('SPARK · S','easy',-310,-1320,-46.5,0,5,[
        table(32,1.3,4),table(80,1.65,5),table(128,1.95,6)]);
      line('SPARK · M','intermediate',-310,-1320,-46.5,-13,7,[
        table(32,2.15,6),table(80,2.45,7),table(128,2.85,8)]);
      line('SPARK · XS boxes','novice',-310,-1320,-46.5,-25,4,[
        jib(32,'box'),jib(77,'box'),jib(123,'box')]);
      line('SPARK · S boxes','easy',-465,-1427,-88,-8,4,[
        jib(26,'box'),jib(57,'box'),jib(93,'box')]);
      line('SPARK · Rails','intermediate',-465,-1427,-88,5,4,[
        jib(24,'rail'),jib(55,'rail'),jib(90,'rail')]);
      line('SPARK · Expert','advanced',-565,-1411,-65,0,9,[
        table(31,2.5,5,'hip'),table(70,3.2,3,'wall'),jib(101,'rail'),table(136,3.7,12)]);
    }
  }
  // Only test nearby lanes. Keep the original routes and polygons intact.
  const cells=new Map(),cell=(x,z)=>Math.floor(x/64)+512*Math.floor(z/64);
  for(const l of lines){
    const {x:a,z:b}=l,{x:c,z:d}=linePoint(l,l.length);
    for(let i=Math.floor((min(a,c)-l.width)/64);i<=Math.floor((max(a,c)+l.width)/64);i++)
      for(let j=Math.floor((min(b,d)-l.width)/64);j<=Math.floor((max(b,d)+l.width)/64);j++){
        const k=i+512*j;
        if(!cells.has(k))cells.set(k,[]);
        cells.get(k).push(l);
      }
  }
  return (x,z)=>{
    const nearby=cells.get(cell(x,z));
    if(nearby)for(const l of nearby){
      const dx=x-l.x,dz=z-l.z,s=dx*l.fx+dz*l.fz,u=dz*l.fx-dx*l.fz;
      if(s>=-1e-6&&s<=l.length&&abs(u)<=l.width)return {line:l,s,u};
    }
  };
}

// Height above the original terrain. The riding surface and the rendered
// mesh share this profile. Only the metal top sits above the shaped snow.
export function lineHeight(line,s,u,ground,snowOnly=false){
  const f=line.features.find(p=>s>=p.start&&s<=p.end);
  if(!f)return 0;
  const d=s-f.s, side=abs(u), {kind,h,ramp,deck,land}=f;
  const plane=f.floor+f.pitch*d-ground;
  if(kind==='roller')return h*smooth(1-abs(d)/(d<0?5:6))*smooth((line.width-side)/2);
  if(kind==='box'||kind==='rail'){
    const reach=smooth((d+8)/5)*smooth((7-d)/4);
    const channel=smooth((d+3)/1.1)*smooth((3-d)/1.1);
    const top=kind==='box'?.4:.08;
    const clearance=snowOnly?1:smooth((side-top)/.24);
    return max(0,(h+plane)*reach-.39*channel*clearance)*smooth((2.25-side)/1.25);
  }
  // A concave in-run, a clean break at the lip, then a knuckle and
  // progressively softer landing. The two shoulders widen towards the deck.
  const twin=kind==='double', hip=kind==='hip', wall=kind==='wall';
  const rise=max(0,1+d/ramp);
  const bank=wall?smooth((u+1)/4):hip?smooth((1-u)/4):0;
  const lip=h+(twin?.45*Math.tanh(u):bank*1.35);
  const landing=1-smooth((d-deck)/land);
  const body=d<0?rise**(wall?1.55:1.75):1-.14*smooth(d/2);
  const half=twin?6:1.65+.35*h;
  const flare=smooth((d+1)/4)*1.1;
  const shoulder=smooth((min(line.width,half+flare+.72*h)-side)/(.72*h));
  const split=twin?1-.42*(1-smooth(side/1.1))*(1-smooth(d/8)):1;
  return max(0,(lip*body*split+plane*smooth(rise))*landing*shoulder);
}
