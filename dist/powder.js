import { randomSeed } from './course.js';

// Game starts, named after nearby map features. Each points downhill toward
// a mapped piste. Each simulated hit gives distance, lateral offset, shape
// and height. The last two offsets follow the drift of a coasting board.
const drops={
  tignes:[
    ['Grande Motte bowls',-1500,4710,.4258,-1,-5,
      [[42,0,'windlip',1.85],[92,5,'spine',1.54],[142,-3,'windlip',1.62],[166,16,'pillow',1.15]]],
    ['Pavot glades',1400,-4920,.7509,1,-9,
      [[32,1,'windlip',1.36],[84,-2,'pillow',1.24],[131,0,'windlip',1.4]]],
    ['Pyramides bowls',9540,1770,-.3664,1,3,
      [[48,-1,'windlip',1.78],[75,15,'pillow',1.18],[104,2,'windlip',1.48],[152,-4,'spine',1.6]]],
    ['Le Fornet glades',8820,1770,.2815,2,7,
      [[38,0,'windlip',1.53],[86,4,'pillow',1.26],[126,4,'windlip',1.56]]]
  ],
  'les-arcs':[
    ['Varet bowls',2310,360,-.7675,1,13,
      [[36,0,'windlip',1.58],[85,3,'pillow',1.22],[116,-12,'spine',1.73],[152,6,'windlip',1.83]]],
    ['Plan Bois glades',-1440,690,-.7438,-4,-13,
      [[44,-1,'windlip',1.65],[89,-6,'pillow',1.06],[150,-8,'windlip',1.33]]]
  ]
};

const {abs,floor,hypot,sin,cos}=Math;
// Reserve the approach and the runout, including the edge of a neighbouring
// drift. A clear centre at the crest alone can still lead into a tree.
export function jumpLane(p,x,z,margin=0){
  if(p.kind!=='windlip')return false;
  const a=x-p.x,b=z-p.z,s=a*p.dx+b*p.dz;
  return s> -13-margin&&s<30+margin&&abs(b*p.dx-a*p.dz)<4.5+margin;
}

export function powderTerrain(world,clear,size){
  const h=world.ground;
  const lines=drops[world.id]||[];
  world.powderStarts=lines.map(([name,x,z,yaw])=>({
    name,points:[[x,z]],kind:'Off piste',view:{x,z,yaw}
  }));
  const lanes=lines.map(([,x,z,yaw,mid,end,hits])=>({x,z,dx:sin(yaw),dz:-cos(yaw),mid,end,hits}));
  function inLane(x,z,margin){
    for(const p of lanes){
      const a=x-p.x,b=z-p.z;
      if(abs(a)>235||abs(b)>235)continue;
      const s=a*p.dx+b*p.dz;
      const u=s<100?p.mid*s/100:p.mid+(p.end-p.mid)*(s-100)/100;
      if(s> -12-margin&&s<210+margin&&abs(b*p.dx-a*p.dz-u)<margin+5.4+sin(s*.083))return true;
    }
    return false;
  }
  // Generate only the local 400 m tiles. Re-entering from any direction
  // gives the same hits, including when a lift or the map skips ahead.
  function fill(left,top,forms){
    const random=randomSeed(Math.imul(left,83492791)^Math.imul(top,19349663)^5017);
    function add(x,z,dx,dz,kind,length,width,rise,featured=false){
      const radius=hypot(length,width);
      const inside=(a,b,r)=>a>left+r&&a<left+size-r&&b>top+r&&b<top+size-r;
      if(!inside(x,z,radius+3))return;
      if(!featured&&inLane(x,z,radius))return;
      if(world.area(x,z)||!clear(x,z,radius))return;
      const hit={x,z,dx,dz,kind,length,width,radius,h:rise,powder:true};
      for(const p of forms){
        if((p.x-x)**2+(p.z-z)**2<(radius+p.radius-2)**2)return;
        if(jumpLane(p,x,z,radius)||jumpLane(hit,p.x,p.z,p.radius))return;
      }
      // Don't build a headwall into a piste polygon or a lake shore.
      for(const s of [-length,0,length])for(const u of [-width,0,width]){
        if(world.cleared(x+dx*s-dz*u,z+dz*s+dx*u))return;
      }
      if(kind==='windlip'){
        if(!inside(x+dx*30,z+dz*30,5))return;
        for(const s of [10,20,30]){
          const a=x+s*dx,b=z+s*dz,grade=(h(a-5*dx,b-5*dz)-h(a+5*dx,b+5*dz))/10;
          if(grade<.08||grade>.63||world.cleared(a,b)||world.houseAt(a,b,5))return;
        }
      }
      hit.side=random()<.5?1:-1;
      forms.push(hit);
    }
    for(const {x,z,dx,dz,hits} of lanes){
      for(const [s,u,kind,rise] of hits){
        const [length,width]=kind==='windlip'?[s<60?9:10.5,9]:kind==='spine'?[15,6]:[8,8];
        add(x+s*dx-u*dz,z+s*dz+u*dx,dx,dz,kind,length,width,rise,true);
      }
    }
    for(let i=0;i<5;i++)for(let j=0;j<5;j++){
      const x=left+(i+.16+.68*random())*size/5,z=top+(j+.16+.68*random())*size/5;
      if(x< -8900||x>world.east-100||abs(z)>8900||h(x,z)<1150)continue;
      const gx=(h(x-9,z)-h(x+9,z))/18,gz=(h(x,z-9)-h(x,z+9))/18;
      const grade=hypot(gx,gz);
      if(grade<.14||grade>.64)continue;
      const dx=gx/grade,dz=gz/grade,woods=(world.treeCover?.(x,z)||0)>.4;
      // Stagger the pillows down the fall line so a rider can link them
      // or carve through the hollows. Leave more space among the trees.
      const roll=random(),count=woods?2:3;
      for(let k=0;k<count;k++){
        const s=(k-1)*31,u=k===1?0:random()*26-13;
        const a=x+s*dx-u*dz,b=z+s*dz+u*dx;
        if(k===1&&roll<.48&&grade<.55)add(a,b,dx,dz,'windlip',9+random()*2,6+random()*5,1.18+random()*(woods?.36:.74));
        else if(k===1&&roll<.75)add(a,b,dx,dz,'spine',12+random()*5,5+random()*3,1+random()*.65);
        else add(a,b,dx,dz,'pillow',6+random()*3,5+random()*4,.65+random()*.58);
      }
    }
  }
  return {fill,inLane};
}
