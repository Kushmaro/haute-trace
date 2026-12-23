import { villages } from './atlas.js';
import { liftKind } from './lifts.js';

const {sin,cos,hypot,atan2,abs}=Math;
const wrap=a=>atan2(sin(a),cos(a));
const distance=([x,z],[a,b])=>hypot(a-x,b-z);
const course=([x,z],[a,b])=>atan2(a-x,z-b);

// Use a short stretch of actual trail rather than one possibly tiny map edge.
function sample({points,at},s){
  if(s<=0)return points[0];
  if(s>=at.at(-1))return points.at(-1);
  let i=1;
  while(at[i]<s)i++;
  const [x,z]=points[i-1],[a,b]=points[i],t=(s-at[i-1])/(at[i]-at[i-1]);
  return [x+t*(a-x),z+t*(b-z)];
}

// Direction boards are inferred only at shared vertices. Two parallel pistes
// and a bridge crossing another run on the map do not imply a turn.
export function signposts(world){
  const nodes=new Map(),routes=[],signs=[];
  const bases=world.lifts.filter(l=>l.name).map(l=>({point:l.points[0],name:l.name,code:liftKind(l).code}));
  const towns=(villages[world.id]||[]).flatMap(([name,lift,at=0])=>{
    const point=Array.isArray(at)?at:world.lifts.find(l=>l.name===lift)?.points.at(at);
    return point?[{name,point}]:[];
  });
  for(const piste of world.pistes){
    if(piste.park||piste.level==='freeride'||piste.surface==='backcountry')continue;
    const {points}=piste,at=[0],route={piste,points,at};
    routes.push(route);
    for(let i=0;i<points.length;i++){
      if(i)at.push(at[i-1]+distance(points[i-1],points[i]));
      const key=points[i].join();
      if(!nodes.has(key))nodes.set(key,[]);
      nodes.get(key).push({route,i});
    }
  }
  // Follow an unambiguous continuation of the same name across source ways.
  // Stop at a split instead of promising a destination on just one branch.
  for(const route of routes){
    let tail=route;
    const seen=new Set([route]);
    route.length=route.at.at(-1);
    while(route.piste.name){
      const next=nodes.get(tail.points.at(-1).join()).filter(e=>
        e.i===0&&e.route.piste.name===route.piste.name&&!seen.has(e.route));
      if(next.length!==1)break;
      tail=next[0].route;
      route.length+=tail.at.at(-1);
      seen.add(tail);
    }
    const end=tail.points.at(-1);
    const closest=(list,max)=>list.reduce((best,p)=>distance(p.point,end)<(best?distance(best.point,end):max)?p:best,null);
    const village=closest(towns,145),lift=closest(bases,65);
    route.destination=village?.name||(lift?lift.code+'  '+lift.name:'');
  }
  const clear=(x,z,r)=>!world.houseAt(x,z,r)&&!world.water(x,z)&&!world.parkAt(x,z);
  const apart=(x,z,gap)=>!signs.some(p=>(p.x-x)**2+(p.z-z)**2<gap*gap);
  // Leave the actual ski lines, the access to chairlifts and park landings open.
  function shoulder(route,s,kind,details){
    const [a,b]=sample(route,s),yaw=course(sample(route,s-14),sample(route,s+4));
    const disc=kind==='disc',r=disc?.65:2.55;
    for(const side of [1,-1]){
      const edge=side*(route.piste.width+(disc?0:.8));
      const x=a+cos(yaw)*edge,z=b+sin(yaw)*edge;
      if(!clear(x,z,r)||world.nearest(x,z,r+3.5)||!apart(x,z,disc?26:18))continue;
      if(bases.some(p=>distance(p.point,[x,z])<13))continue;
      const turn=side*Math.atan2(abs(edge),disc?18:26);
      const sign={kind,x,z,yaw:yaw+turn,piste:route.piste,...details};
      if(kind==='crossing'){
        // A short stretch of net follows the shoulder behind the board.
        // Skip it if the piste bends back or another line comes too close.
        const net=[];
        for(let d=2;d<=14;d+=2){
          const u=x+d*sin(yaw),v=z-d*cos(yaw),path=world.nearest(u,v,24);
          if(!clear(u,v,1)||path&&path.distance<path.piste.width||!apart(u,v,4))break;
          if(d%4===2)net.push([u,v]);
        }
        if(net.length>=3)sign.net=net;
      }
      signs.push(sign);
      return true;
    }
  }
  for(const lift of world.lifts){
    if(!lift.name||lift.length<110||!['chair_lift','chairlift','gondola','cable_car','funicular'].includes(lift.type))continue;
    const [[a,b],[u,v]]=lift.points,yaw=atan2(u-a,b-v);
    const x=a-10*sin(yaw)+2.8*cos(yaw),z=b+10*cos(yaw)+2.8*sin(yaw);
    if(clear(x,z,2.8)&&apart(x,z,6))signs.push({kind:'gate',x,z,yaw,lift,code:liftKind(lift).code});
  }
  const warnings=[];
  for(const entries of nodes.values()){
    if(entries.length<2)continue;
    const exits=entries.filter(({route:r,i})=>r.piste.name&&r.at.at(-1)-r.at[i]>4);
    const arrivals=entries.filter(({route:r,i})=>r.at[i]>14);
    for(const {route,i} of arrivals){
      const point=route.points[i],s=route.at[i],heading=course(sample(route,s-25),point);
      const rows=[];
      for(const {route:r,i:j} of exits){
        const ahead=sample(r,r.at[j]+32),angle=wrap(course(point,ahead)-heading);
        if(abs(angle)>2.1||world.ground(...ahead)>world.ground(...point)+2)continue;
        if(rows.some(row=>row.piste.name===r.piste.name))continue;
        rows.push({piste:r.piste,angle,destination:r.destination});
      }
      if(rows.length>=2){
        rows.sort((a,b)=>a.angle-b.angle);
        // Keep close branches distinct, retaining their left-to-right order.
        let last=-4;
        rows.forEach((row,j)=>{
          const slot=Math.round(row.angle/(Math.PI/6));
          last=Math.min(4-rows.length+j,Math.max(last+1,slot));
          row.arrow=last*Math.PI/6;
        });
        shoulder(route,s-11,'fork',{rows,point,heading});
      }
      if(s>60&&arrivals.some(e=>e.route!==route&&
        abs(wrap(course(sample(e.route,e.route.at[e.i]-24),point)-heading))>.57)){
        warnings.push({route,s:s-47});
      }
    }
  }
  for(const {route,s} of warnings)shoulder(route,s,'crossing');
  // These are simulation IDs, counting down along the mapped run. No
  // published coordinates for individual rescue markers are assumed.
  for(const r of routes){
    if(!r.piste.name)continue;
    // Measure uphill from the end, so the sequence carries over between ways.
    for(let s=r.length-60,number=1;s>=23;s-=155,number++){
      if(s<r.at.at(-1))shoulder(r,s,'disc',{number,along:s});
    }
  }
  return signs;
}
