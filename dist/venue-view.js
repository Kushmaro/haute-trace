// Draws the restaurants and après-ski bars placed by venues.js: a name sign,
// a terrace with tables and parasols, skis in the rack, and at the bars a DJ,
// string lights and a dancing crowd. Built when the rider comes within 700 m.
import * as T from './vendor/three.module.js';

const BUILD=700, DROP=900, DETAIL=250, LABEL=450, LABELS=5, ANIMATE=320, BPM=126;
const jackets=[0xe8452c,0x1f6fff,0xf2b705,0x00a86b,0x7d3cff,0xff7a00,0xe83e8c,0x14213d,0xffffff];
const bulbs=[0xffd23f,0xff4f8b,0x3fd0ff,0x9dff5c,0xff8a3d];

function shared(){
  const m=(color,extra={})=>new T.MeshLambertMaterial({color,...extra});
  return {
    wood:m(0x8a5a32), plank:m(0xb07a47), dark:m(0x2a2f3a), pole:m(0x5b4636), white:m(0xf4f1ea),
    snow:m(0xf8fbff), skin:m(0xe7b596), black:m(0x111318),
    canopy:[m(0xd8342c),m(0xf4f1ea),m(0xff7a00),m(0x1d5fa8)].map(x=>(x.side=T.DoubleSide,x)),
    jacket:jackets.map(c=>m(c)), ski:jackets.map(c=>m(c)),
    bulb:bulbs.map(c=>new T.MeshBasicMaterial({color:c})),
    screen:new T.MeshBasicMaterial({color:0x3fd0ff}),
    geo:{
      box:new T.BoxGeometry(1,1,1),
      post:new T.CylinderGeometry(.05,.05,1,6),
      top:new T.CylinderGeometry(.55,.55,.06,14),
      cone:new T.ConeGeometry(1.45,.55,10,1,true),
      body:new T.CapsuleGeometry(.21,.5,3,8),
      head:new T.SphereGeometry(.13,10,8),
      arm:new T.CapsuleGeometry(.06,.42,2,6),
      bulb:new T.SphereGeometry(.09,6,5),
    },
  };
}

function signTexture(venue){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=128;
  const ctx=canvas.getContext('2d'), party=venue.kind==='party';
  ctx.fillStyle=party?'#14213d':'#5a3a20';ctx.fillRect(0,0,512,128);
  ctx.strokeStyle=party?'#ff4f8b':'#e9c58f';ctx.lineWidth=8;ctx.strokeRect(6,6,500,116);
  ctx.fillStyle=party?'#ffd23f':'#fff3dc';
  let size=58;
  ctx.font=`800 ${size}px system-ui,sans-serif`;
  while(ctx.measureText(venue.name).width>460&&size>24){size-=3;ctx.font=`800 ${size}px system-ui,sans-serif`;}
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(venue.name,256,66);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

export function labelSprite(venue){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=96;
  const ctx=canvas.getContext('2d'), party=venue.kind==='party';
  const text=(venue.kind==='food'?'🍴 ':party?'🎉 ':'')+venue.name;
  ctx.font='700 40px system-ui,sans-serif';
  const w=Math.min(500,ctx.measureText(text).width+44);
  ctx.fillStyle=party?'rgba(20,33,61,.86)':'rgba(255,250,240,.9)';
  ctx.beginPath();ctx.roundRect((512-w)/2,14,w,64,32);ctx.fill();
  ctx.fillStyle=venue.kind==='hotel'?'#b52053':party?'#ffd23f':'#5a3a20';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(text,256,47,480);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,depthTest:false,sizeAttenuation:false,transparent:true}));
  sprite.scale.set(.25,.047,1);
  sprite.renderOrder=5;
  return sprite;
}

function person(kit,i,seated=false){
  const group=new T.Group();
  const jacket=kit.jacket[i%kit.jacket.length];
  const body=new T.Mesh(kit.geo.body,jacket);
  body.position.y=seated?.62:.95;
  const head=new T.Mesh(kit.geo.head,kit.skin);
  head.position.y=seated?1.17:1.5;
  const arms=[-1,1].map(side=>{
    const arm=new T.Mesh(kit.geo.arm,jacket);
    arm.position.set(side*.27,seated?.75:1.08,0);
    group.add(arm);
    return arm;
  });
  group.add(body,head);
  group.userData={arms,phase:i*1.7%6.28,head,body};
  return group;
}

const mesh=(geo,mat,x,y,z,sx=1,sy=1,sz=1)=>{
  const m=new T.Mesh(geo,mat);
  m.position.set(x,y,z);m.scale.set(sx,sy,sz);
  return m;
};

function build(world,venue,kit){
  const group=new T.Group(), detail=new T.Group(), dancers=[], lights=[];
  group.add(detail);
  const t=venue.terrace, h=venue.house, party=venue.kind==='party';
  // Without a terrace the sign stands at the downhill wall.
  const base=t||{x:h.x+h.s*(h.d+1.2),z:h.z+h.c*(h.d+1.2),y:world.ground(h.x+h.s*(h.d+1.2),h.z+h.c*(h.d+1.2)),
    yaw:Math.atan2(h.s,h.c),width:Math.min(8,h.w*2)};
  group.position.set(base.x,base.y,base.z);
  group.rotation.y=base.yaw;
  const W=base.width, D=t?6:0;
  if(t){
    // Deck, buried into the slope on its low side.
    const low=Math.min(...[[-W/2,-D/2],[W/2,-D/2],[-W/2,D/2],[W/2,D/2]].map(([a,b])=>{
      const c=Math.cos(base.yaw),s=Math.sin(base.yaw);
      return world.ground(base.x+a*c+b*s,base.z-a*s+b*c);
    }));
    const depth=base.y-low+.4;
    group.add(mesh(kit.geo.box,kit.plank,0,.15-depth/2,0,W,depth,D));
    // Railing on the open sides.
    for(const [x,z,sx,sz] of [[0,D/2,W,.08],[-W/2,0,.08,D],[W/2,0,.08,D]])
      group.add(mesh(kit.geo.box,kit.wood,x,.75,z,sx,.08,sz));
  }
  // Sign on two posts at the front corner, readable from both sides.
  const sign=new T.Mesh(new T.PlaneGeometry(3.6,.9),new T.MeshBasicMaterial({map:signTexture(venue),side:T.DoubleSide}));
  sign.position.set(-W/2+1.6,2.5,D/2+.6);
  group.add(sign);
  for(const x of [-W/2-.15,-W/2+3.35])group.add(mesh(kit.geo.post,kit.pole,x,1.5,D/2+.6,1.4,3,1.4));

  if(t && !party){
    const tables=Math.max(1,Math.floor(W/3.3));
    for(let i=0;i<tables;i++){
      const x=-W/2+W*(i+.5)/tables;
      detail.add(mesh(kit.geo.top,kit.wood,x,.76,-.6),mesh(kit.geo.post,kit.pole,x,.38,-.6,1.2,.76,1.2));
      detail.add(mesh(kit.geo.post,kit.pole,x,1.45,-.6,.7,2.1,.7));
      detail.add(mesh(kit.geo.cone,kit.canopy[i%kit.canopy.length],x,2.55,-.6));
      for(const z of [-1.35,.15])detail.add(mesh(kit.geo.box,kit.wood,x,.42,z,1.2,.08,.35));
      if(i%2===0){const p=person(kit,i*3+1,true);p.position.set(x,.15,.2);p.rotation.y=Math.PI;detail.add(p);}
    }
    // Deckchairs in the sun along the front rail.
    for(let i=0;i<Math.floor(W/1.6);i++){
      const chair=mesh(kit.geo.box,kit.canopy[(i+1)%kit.canopy.length],-W/2+.9+i*1.6,.42,D/2-1,.62,.06,1.4);
      chair.rotation.x=-.42;
      detail.add(chair);
    }
  }
  if(party){
    // DJ booth and speakers against the wall, the crowd facing them.
    const back=t?-D/2+.6:-1;
    detail.add(mesh(kit.geo.box,kit.dark,0,.65,back,1.8,1,.7));
    detail.add(mesh(kit.geo.box,kit.screen,0,.7,back+.36,1.5,.35,.01));
    for(const side of [-1,1])detail.add(mesh(kit.geo.box,kit.black,side*(W/2-.6),.75,back,.7,1.3,.6));
    const dj=person(kit,7);dj.position.set(0,.15,back-.5);detail.add(dj);dancers.push(dj);
    const crowd=t?Math.min(14,Math.round(W*1.1)):6;
    for(let i=0;i<crowd;i++){
      const p=person(kit,i);
      const row=i%3, col=Math.floor(i/3), cols=Math.ceil(crowd/3);
      p.position.set(-W/2+1+(W-2)*(col+.5)/cols+((row%2)-.5)*.5,.15,back+1.4+row*1.15);
      p.rotation.y=Math.PI+((i*37)%7-3)*.08;
      detail.add(p);dancers.push(p);
    }
    // String lights from two tall poles across the deck.
    const span=W+.6, n=Math.round(span/.55);
    for(const x of [-span/2,span/2])detail.add(mesh(kit.geo.post,kit.pole,x,2.2,D/2,1.2,4.4,1.2));
    for(let i=0;i<=n;i++){
      const u=i/n, x=-span/2+u*span, sag=4.25-Math.sin(u*Math.PI)*.75;
      const bulb=mesh(kit.geo.bulb,kit.bulb[i%kit.bulb.length],x,sag,D/2);
      detail.add(bulb);lights.push(bulb);
    }
  }
  if(t){
    // Skis and boards stuck in the snow by the steps.
    for(let i=0;i<5;i++){
      const ski=mesh(kit.geo.box,kit.ski[(i*2+3)%kit.ski.length],W/2+.9,.85,-D/2+.8+i*.32,.08,1.7,.03);
      ski.rotation.z=(i%2?.08:-.06);
      detail.add(ski);
    }
  }
  group.traverse(o=>{ if(o.isMesh){o.castShadow=true;o.receiveShadow=true;} });
  const label=labelSprite(venue);
  label.position.set(0,(h?.height||7)+4,0);
  group.add(label);
  return {group,detail,dancers,lights,label,party};
}

export function createVenues(world,scene){
  if(!world.venues?.length)return ()=>{};
  const kit=shared(), built=new Map();
  let lastX=Infinity,lastZ=Infinity;
  return ({x,z,piste},time=performance.now()/1000)=>{
    if((x-lastX)**2+(z-lastZ)**2>30**2){
      lastX=x;lastZ=z;
      for(const venue of world.venues){
        const d2=(venue.x-x)**2+(venue.z-z)**2;
        if(d2<BUILD**2 && !built.has(venue)){
          const v=build(world,venue,kit);
          built.set(venue,v);scene.add(v.group);
        }else if(d2>DROP**2 && built.has(venue)){
          const v=built.get(venue);
          scene.remove(v.group);
          v.group.traverse(o=>{
            if(o.isSprite||o.material?.map){o.material.map?.dispose();o.material.dispose();}
            if(o.geometry && !Object.values(kit.geo).includes(o.geometry))o.geometry.dispose();
          });
          built.delete(venue);
        }
      }
    }
    const beat=time*BPM/60, pulse=Math.abs(Math.sin(beat*Math.PI));
    // Name tags on the few nearest only, so a village doesn't become a word cloud.
    const near=[...built.values()].map(v=>({v,d:Math.hypot(v.group.position.x-x,v.group.position.z-z)}))
      .sort((a,b)=>a.d-b.d);
    near.forEach(({v,d},i)=>{v.label.visible=piste?.park!=='park'&&i<LABELS&&d>30&&d<LABEL;v.detail.visible=d<DETAIL;});
    for(const {v,d} of near){
      if(!v.party||d>ANIMATE)continue;
      for(const p of v.dancers){
        const {arms,phase,body,head}=p.userData, hop=Math.abs(Math.sin(beat*Math.PI+phase*.2));
        body.position.y=.95+hop*.12;head.position.y=1.5+hop*.13;
        const up=Math.sin(beat*Math.PI/4+phase)>.2;
        arms.forEach((arm,i)=>{
          arm.rotation.z=(i?-1:1)*(up?2.7+.3*Math.sin(beat*Math.PI+phase):.25+hop*.3);
          arm.position.y=up?1.42+hop*.12:1.08+hop*.12;
        });
        p.rotation.y+=Math.sin(beat*.5+phase)*.004;
      }
      v.lights.forEach((b,i)=>{ b.visible=((Math.floor(beat)+i)%3)!==0||pulse>.5; });
    }
  };
}
