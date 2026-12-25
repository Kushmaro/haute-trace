import { viewpoints } from './places.js';
import { areaAt, areaStart, resorts } from './resort.js';

const ink = '#08264b';
const offPisteColor = '#7b21b8';
const safety={
  tignes:'https://en.tignes.net/skiing/ski-for-all/freeride-in-tignes/freeride-security',
  'val-disere':'https://www.valdisere.com/en/experiences/off-piste-skiing-doing-it-the-right-way/',
  'les-arcs':'https://www.lesarcs.com/fr/decouvrir-les-arcs/les-actualites/securite-en-hors-piste'
};
// French pistes are green, blue, red or black. OpenStreetMap's expert and
// extreme runs here are blacks too (Pâquerettes, Robert Blanc, Génépi).
export const colors = { novice:'#14835c', easy:'#056bd9', intermediate:'#df331e',
  advanced:'#111923', expert:'#111923', extreme:'#111923', freeride:'#db7105', lift:ink };
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));

// Labels follow the village-side lift terminals unless a place gives its own
// position. Tap a village or residence to find its lift.
export const villages={
  tignes:[['Val Claret','Lanches'],['Le Lac','Palafour'],['Tignes 1800','Boisses'],
    ['Les Brévières','Brévières'],['Le Lavachet','Lavachet'],['Val d’Isère','Olympique'],
    ['La Daille','Daille'],['Le Laisinant','Laisinant'],['Le Fornet','Fornet']],
  'les-arcs':[['Arc 1600','Cachette'],['Arc 1800','Transarc I'],['Arc 2000','Cabriolet',-1],
    ['Arc 1950','Cabriolet',[1353,-870]],['Villaroger','Villaroger'],['Vallandry','Vallandry'],['Plan Peisey','Peisey'],
    ['Bourg-Saint-Maurice',"Funiculaire Les Arcs' Express"]]
};
// OpenStreetMap way 963433193, at the foot of the Marmottes and Bois de l'Ours chairlifts.
export const residences={'les-arcs':[['Le Hameau des Oursons','Marmottes',[1226,-908]]]};

// Light from the northwest. Cache the relief separately so dragging only redraws the linework.
function relief(world,cx,cz,spanX,spanZ) {
  const tile = document.createElement('canvas');
  const step = Math.max(spanX,spanZ)/1152;
  const w = tile.width = Math.ceil(spanX/step), h = tile.height = Math.ceil(spanZ/step);
  const ctx = tile.getContext('2d'), pixels = ctx.createImageData(w,h);
  const previous = new Float32Array(w);
  for(let j=0,k=0; j<h; j++) {
    let left;
    for(let i=0; i<w; i++) {
      const x = cx+(i-w/2)*step, z = cz+(j-h/2)*step;
      const y = world.ground(x,z);
      const dx = i ? (y-left)/step : 0, dz = j ? (y-previous[i])/step : 0;
      left = previous[i] = y;
      const slope = dx*dx+dz*dz;
      const light = (.7+.5*(dx+dz))/Math.sqrt(1+slope);
      const contour = Math.max(0,1-Math.abs(y-Math.round(y/100)*100)/(1+step*Math.sqrt(slope)));
      // Fade to paper near the edge of the elevation grid.
      const fade = clamp(Math.min(9000+x,world.east-x,9000-Math.abs(z))/1800,0,1);
      const shade = (clamp(.8-light,0,1.3)+contour*.19)*fade;
      const valley = clamp((2150-y)/650,0,1)*fade;
      pixels.data[k++] = 249-shade*85-valley*31;
      pixels.data[k++] = 252-shade*55-valley*13;
      pixels.data[k++] = 250-shade*28-valley*24;
      pixels.data[k++] = 255;
    }
  }
  ctx.putImageData(pixels,0,0);
  return tile;
}

const paths = new WeakMap();
const landmarks=new WeakMap();
function drawLandmarks(ctx,world){
  if(!landmarks.has(world)){
    const water=new Path2D(),town=new Path2D();
    for(const {points} of world.lakes){
      water.moveTo(...points[0]);
      for(const p of points)water.lineTo(...p);
      water.closePath();
    }
    for(const [x,z,width,depth,angle,,rings] of world.buildings){
      if(rings){
        for(const ring of rings){
          town.moveTo(...ring[0]);
          for(const point of ring.slice(1))town.lineTo(...point);
          town.closePath();
        }
        continue;
      }
      const box=new Path2D();
      box.rect(-width/2,-depth/2,width,depth);
      town.addPath(box,new DOMMatrix().translate(x,z).rotate(-angle*180/Math.PI));
    }
    // Both maps use the same measured canopy that places trees on the hill.
    let woods;
    if(world.treeCover?.pixels){
      woods=document.createElement('canvas');
      woods.width=world.columns-1;woods.height=900;
      const brush=woods.getContext('2d'),image=brush.createImageData(woods.width,woods.height);
      const cover=world.treeCover.pixels;
      for(let i=0,k=0;i<cover.length;i++){
        image.data[k++]=37;image.data[k++]=123;image.data[k++]=92;image.data[k++]=cover[i]*.42;
      }
      brush.putImageData(image,0,0);
    }
    landmarks.set(world,{water,town,woods});
  }
  const {water,town,woods}=landmarks.get(world);
  if(woods)ctx.drawImage(woods,-9000,-9000,woods.width*20,woods.height*20);
  ctx.fillStyle='#82c7df';ctx.fill(water,'evenodd');
  ctx.fillStyle='#42597055';ctx.fill(town);
}
function network(world) {
  if(paths.has(world)) return paths.get(world);
  const routes = [];
  // Some freeride ways also belong to a resort's network. Draw and pick each only once.
  const tracks=world.offPiste||[], mapped=new Set(tracks.map(r=>r.sources[0]));
  for(const [features,lift] of [[world.pistes.concat(world.parkLines||[]),false],[world.lifts,true],[tracks,false]]) {
    const offPiste=features===tracks;
    for(const [index,feature] of features.entries()) {
      if(!offPiste&&!lift&&mapped.has(feature.sources?.[0]))continue;
      const {points}=feature;
      const name=feature.name || (lift?'Lift '+(index+1):'');
      // Glacier, Face and Signal each name different runs on the two sides.
      const area=areaAt(world.id,...points[lift?0:Math.floor(points.length/2)]);
      const key = offPiste?'off:'+feature.sources[0]:lift?'lift:'+index:area+':'+name;
      const path = new Path2D();
      let length=0, west=Infinity, north=Infinity, east=-Infinity, south=-Infinity;
      points.forEach(([x,z],i)=>{
        west=Math.min(west,x); east=Math.max(east,x);
        north=Math.min(north,z); south=Math.max(south,z);
        if(!i) return path.moveTo(x,z);
        path.lineTo(x,z);
        length+=Math.hypot(x-points[i-1][0],z-points[i-1][1]);
      });
      const color=offPiste?offPisteColor:colors[lift?'lift':feature.level]||ink;
      routes.push({feature,name,key,area,path,lift,offPiste,length,west,north,east,south,color});
    }
  }
  paths.set(world,routes);
  return routes;
}

function line(ctx,{path,color,lift,offPiste},scale,detail,active=false) {
  ctx.lineWidth=(active?9:offPiste?5.5:(lift?3:4)*detail)/scale;
  ctx.strokeStyle=active?'#ffbf30':'#fffefaee';
  ctx.stroke(path);
  ctx.lineWidth=(active?4:offPiste?3:(lift?1.4:2.4)*detail)/scale;
  ctx.strokeStyle=color;
  if(lift) ctx.setLineDash([4/scale,4/scale]);
  if(offPiste) ctx.setLineDash([8/scale,7/scale]);
  ctx.stroke(path);
  ctx.setLineDash([]);
}

function dot(ctx,[a,b],radius,fill,stroke='#fff',weight=1.6) {
  ctx.fillStyle=fill; ctx.strokeStyle=stroke; ctx.lineWidth=weight;
  ctx.beginPath(); ctx.arc(a,b,radius,0,Math.PI*2); ctx.fill(); ctx.stroke();
}

function rider(ctx,x,z,yaw,fill='#1677ff',size=12) {
  dot(ctx,[x,z],size,fill,'white',2.5);
  ctx.save(); ctx.translate(x,z); ctx.rotate(yaw);
  ctx.fillStyle='white'; ctx.beginPath(); ctx.moveTo(0,-8);
  ctx.lineTo(6,6); ctx.lineTo(0,3); ctx.lineTo(-6,6); ctx.fill();
  ctx.restore();
}
const hex=color=>'#'+color.toString(16).padStart(6,'0');

export function drawRadar(canvas,world,run,friends=[]) {
  const ctx=canvas.getContext('2d'), {x,z,yaw}=run, scale=80/260;
  const density=canvas.width/160;
  ctx.setTransform(density,0,0,density,canvas.width/2,canvas.height/2);
  ctx.fillStyle='#dbeaf2';
  ctx.fillRect(-80,-80,160,160);
  ctx.save();
  ctx.rotate(-yaw);
  ctx.scale(scale,scale);
  ctx.translate(-x,-z);
  drawLandmarks(ctx,world);
  ctx.lineJoin=ctx.lineCap='round';
  for(const r of network(world)) {
    if(r.west>x+280 || r.east<x-280 || r.north>z+280 || r.south<z-280) continue;
    line(ctx,r,scale,1.4,r.offPiste&&r.feature===run.start);
    if(r.lift) {
      dot(ctx,r.feature.points[0],5/scale,'#ffc635',ink,2/scale);
      if(r.feature.bidirectional)dot(ctx,r.feature.points.at(-1),5/scale,'#ffc635',ink,2/scale);
      else dot(ctx,r.feature.points.at(-1),3/scale,ink,'white',1/scale);
    }
  }
  ctx.restore();
  rider(ctx,0,0,0);
  // Friends sit on top of your own marker. Past the edge they are pinned to
  // the rim, pointing the way to them.
  const c=Math.cos(yaw), s=Math.sin(yaw);
  for(const f of friends){
    const dx=f.x-x, dz=f.z-z, d=Math.hypot(dx,dz), k=Math.min(1,245/Math.max(d,1))*scale;
    const at=[(dx*c+dz*s)*k,(dz*c-dx*s)*k], fill='#'+f.color.toString(16).padStart(6,'0');
    if(f.finish){
      // A chequered flag marks the race finish.
      dot(ctx,at,d>245?7:9,'white',ink,2.5);
      ctx.fillStyle=ink;
      for(const [u,v] of [[-4,-4],[0,0],[-4,0],[0,-4]].filter((_,i)=>i<2))ctx.fillRect(at[0]+u,at[1]+v,4,4);
    }else if(d>245||f.yaw===undefined)dot(ctx,at,5,fill,'white',2);
    // Close by, the marker turns with them so you can see which way they ride.
    else{ctx.save();ctx.translate(...at);ctx.scale(.62,.62);rider(ctx,0,0,f.yaw-yaw,fill,11);ctx.restore();}
  }
}

// `mates` (optional) lists friends in the room on this mountain and sends you to one.
export function mountAtlas(element,world,run,go,close,mates=null,area=world.id) {
  const routes=network(world), named=new Map();
  const val=area==='val-disere', linked=world.id==='tignes';
  const crossing=val?['Tommeuses','Henri']:['Tovière','Creux'];
  let west=run?.x??Infinity, north=run?.z??Infinity, east=run?.x??-Infinity, south=run?.z??-Infinity;
  for(const r of routes) {
    west=Math.min(west,r.west); east=Math.max(east,r.east);
    north=Math.min(north,r.north); south=Math.max(south,r.south);
    if(r.name && (!named.has(r.key)||r.area==='val-disere'&&r.length>named.get(r.key).length)) named.set(r.key,r);
  }
  const tracks=routes.filter(r=>r.offPiste), localTracks=tracks.filter(r=>r.area===area);
  const labels = [...named.values()].filter(r=>!r.offPiste).sort((a,b)=>b.length-a.length);
  const stops=viewpoints(world).map(feature=>({
    feature,name:feature.name,key:'place:'+feature.name,color:feature.kind==='Après-ski'?'#ad2059':'#075152'
  }));
  const drops=world.powderStarts.map(feature=>({
    feature,name:feature.name,key:'powder:'+feature.name,color:'#056763',
    area:areaAt(world.id,...feature.points[0])
  }));
  for(const r of [...stops,...drops])named.set(r.key,r);
  const place=residence=>([name,lift,at=0])=>{
    const route=labels.find(r=>r.lift && r.name===lift);
    return route && {name,route,residence,point:Array.isArray(at)?at:route.feature.points.at(at)};
  };
  const places=[...villages[world.id].map(place(false)),...(residences[world.id]||[]).map(place(true))]
    .filter(Boolean);
  const cx=(west+east)/2, cz=(north+south)/2;
  const levels=Object.keys(colors).filter(level=>level==='lift'||level!=='expert'&&level!=='extreme'&&routes.some(r=>!r.offPiste&&r.feature.level===level));
  element.innerHTML=`
    <div class="terrain">
      <canvas role="img" aria-label="Pistes, lifts, places and powder starts. Purple dashes show off-piste routes. Green shading shows forest cover. Choose from the list or tap the map."></canvas>
      <div class="map-name"></div>
      <div class="map-tools">
        <button aria-label="Zoom in" title="Zoom in">+</button>
        <button aria-label="Zoom out" title="Zoom out">−</button>
        <button aria-label="Show entire mountain" title="Show entire mountain"><svg><use href="#expand"/></svg></button>
        ${run?'<button aria-label="Find my position" title="Find my position"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/></svg></button>':''}
      </div>
    </div>
    <div class="map-options">
      <div class="map-key">${levels.map(l=>'<span class="'+l+'" style="--key:'+colors[l]+'">'+l+'</span>').join('')}${world.treeCover?'<span class="woods">Forest</span>':''}
        ${tracks.length?'<span class="off-piste" style="--key:'+offPisteColor+'">Off-piste</span>':''}
      </div>
      <div class="switcher" role="group" aria-label="Choose start type">
        <button>Pistes</button><button>Lifts</button><button>Places</button><button>Powder</button>
        ${tracks.length?'<button>Off-piste</button>':''}
      </div>
      <label>Start point<select></select></label>
      <div class="map-friends" hidden></div>
      <div class="map-info"></div>
      <div class="track-note" hidden>Approximate community track for gameplay only. No live closures or avalanche data. <a target="_blank" rel="noopener">Resort safety advice ↗</a></div>
      <div class="map-actions">
        <button class="slant action"></button>
        ${run?'<button class="secondary">Resume</button>':''}
      </div>
      ${linked?`<button class="map-link" aria-expanded="false" aria-controls="crossing-note" title="Show the crossing and select its lift">
        <b>To ${val?'Tignes':'Val d’Isère'}</b><span>${crossing.join(' → ')}</span>
      </button>
      <div id="crossing-note" hidden>${val?
        'From Val village, ride Olympique. Follow Verte and Mont Blanc to the Creux link for Tommeuses.':
        'For Val village, leave Creux at Edelweiss. Follow Les Tines to Marmottes Express, then take the black Face de Bellevarde.'}</div>`:''}
    </div>`;
  const find=s=>element.querySelector(s);
  find('.map-name').textContent=resorts[area].name;
  const canvas=find('canvas'), ctx=canvas.getContext('2d');
  const select=find('select'), start=find('.action');
  const switches=element.querySelectorAll('.switcher button');
  const tab=r=>r.offPiste?4:drops.includes(r)?3:r.feature.view?2:r.lift?1:0;
  function showType(category) {
    const lift=category===1;
    const list=category===4?tracks:category===3?drops:category===2?stops:labels.filter(r=>r.lift===lift).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
    const option=r=>{
      const duplicate=list.some(s=>s!==r && s.name===r.name);
      const suffix=duplicate?' · '+(lift?Math.round(world.ground(...r.feature.points[0]))+' m':resorts[r.area].name):'';
      return new Option((r.feature.kind==='Après-ski'?'Après-ski · ':'')+r.name+suffix,r.key);
    };
    if(linked&&category!==2){
      select.replaceChildren(...[area,val?'tignes':'val-disere'].map(id=>{
        const group=document.createElement('optgroup');
        group.label=resorts[id].name;
        group.append(...list.filter(r=>r.area===id).map(option));
        return group;
      }));
    }else select.replaceChildren(...list.map(option));
    switches.forEach((b,i)=>b.setAttribute('aria-pressed',i===category));
  }

  let width,height,scale,base,terrain,zoom=1,x=cx,z=cz,selected,friend=null,crowd=[];
  const link=find('.map-link');
  let connection,trackFrame;
  function frame(lines){
    const left=Math.min(...lines.map(r=>r.west)), right=Math.max(...lines.map(r=>r.east));
    const top=Math.min(...lines.map(r=>r.north)), bottom=Math.max(...lines.map(r=>r.south));
    x=(left+right)/2;z=(top+bottom)/2;
    const padding=lines[0].offPiste?116:width<480?(connection?132:32):108;
    zoom=clamp(Math.min((width-padding)/(right-left),(height-76)/(bottom-top))/base,1,16);
  }
  const project=([a,b])=>[(a-x)*scale+width/2,(b-z)*scale+height/2];
  const boxes=[];
  function draw() {
    scale=zoom*base;
    const [u,v]=project([cx,cz]);
    const w=width*zoom, h=height*zoom;
    ctx.drawImage(terrain,u-w,v-h,2*w,2*h);
    ctx.save();
    ctx.translate(width/2,height/2);
    ctx.scale(scale,scale);
    ctx.translate(-x,-z);
    drawLandmarks(ctx,world);
    ctx.lineJoin=ctx.lineCap='round';
    const detail=clamp(scale*16,.65,1.3);
    const active=r=>r.key===selected.key||r===connection;
    if(selected.offPiste)ctx.globalAlpha=.55;
    for(const r of routes) if(!r.offPiste&&!active(r)) line(ctx,r,scale,detail);
    ctx.globalAlpha=1;
    for(const r of tracks) if(!active(r)) line(ctx,r,scale,detail);
    for(const r of routes) if(active(r)) line(ctx,r,scale,detail,true);
    ctx.restore();

    for(const {points} of world.lifts) {
      dot(ctx,project(points[0]),3*detail,ink);
      dot(ctx,project(points.at(-1)),3*detail,ink);
    }
    const startPoint=project(selected.feature.points[0]);
    if(selected.offPiste)dot(ctx,project(selected.feature.points.at(-1)),5,'white',offPisteColor,3);
    dot(ctx,startPoint,7,ink,'#ffbf30');
    dot(ctx,startPoint,2,'white');

    boxes.length=0;
    boxes.push([0,0,135,52],[width-56,0,width,run?187:148],[0,height-47,120,height],[width-40,height-47,width,height]);
    if(run) {
      const [a,b]=project([run.x,run.z]);
      boxes.push([a-17,b-17,a+17,b+17]);
      rider(ctx,a,b,run.yaw);
    }
    ctx.font='800 14px Barlow, sans-serif';
    ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.lineJoin='round';
    function label(route,[a,b],active,place) {
      if(a<0||b<0||a>width||b>height||(!place && boxes.some(box=>box[4]?.name===route.name))) return;
      const text=place?(place.residence?place.name:place.name.toUpperCase()):route.name;
      const pad=Math.min(ctx.measureText(text).width/2+7,width/2-5);
      // A residence marker sits among village and lift labels, so its label packs
      // more tightly and may also sit beside the marker.
      const residence=place?.residence, gap=residence?12:19;
      const spots=(active||route.offPiste?[b-21,b+21,b-42,b+42]:residence?[b+18,b-18,b+30,b-30]:[b-13,b+13]).map(y=>[a,y]);
      if(active||route.offPiste)spots.push([a-pad-14,b-21],[a+pad+14,b-21]);
      if(residence) spots.push([a+pad+16,b],[a-pad-16,b]);
      for(let [x,y] of spots) {
        x=clamp(x,pad+4,width-pad-4);
        if(y<13||y>height-13||boxes.some(([l,t,r,d])=>x+pad>l && x-pad<r && y+gap>t && y-gap<d)) continue;
        a=x;
        boxes.push([a-pad,y-12,a+pad,y+12,route]);
        if(active||place) {
          ctx.fillStyle=route.offPiste?offPisteColor:place?(place.residence?'white':'#fff5d5'):ink; ctx.fillRect(a-pad,y-11,pad*2,22);
          if(place){ctx.strokeStyle=ink;ctx.lineWidth=1.3;ctx.strokeRect(a-pad,y-11,pad*2,22);}
        } else {
          ctx.strokeStyle='#fffffc'; ctx.lineWidth=4; ctx.strokeText(text,a,y);
        }
        ctx.fillStyle=active?'white':route.offPiste?offPisteColor:ink;
        ctx.fillText(text,a,y,2*pad-12);
        break;
      }
    }
    for(const r of selected.offPiste?[]:tab(selected)===3?drops:stops){
      if(r===selected)continue;
      const point=project(r.feature.points[0]),[a,b]=point,party=r.feature.kind==='Après-ski';
      if(!party&&tab(selected)<2)continue;
      dot(ctx,point,9,r.color,'white',1.8);
      ctx.fillStyle='white';ctx.font='bold 14px sans-serif';ctx.fillText(party?'♫':tab(r)===3?'❄':'◆',a,b);
      boxes.unshift([a-10,b-10,a+10,b+10,r]);
      if(tab(selected)>=2)label(r,point,false,{name:r.name,residence:true});
    }
    // Reserve room for the markers before placing the selected label.
    ctx.font='800 14px Barlow, sans-serif';
    label(selected,startPoint,true);
    for(const r of tracks){
      if(r===selected)continue;
      const point=project(r.feature.points[0]);
      if(selected.offPiste||r.length*scale>140)label(r,point,false);
      if(selected.offPiste){
        dot(ctx,point,5,offPisteColor);
        boxes.unshift([point[0]-8,point[1]-8,point[0]+8,point[1]+8,r]);
      }
    }
    if(connection){
      label(connection,project(connection.feature.points[0]),true);
      if(!val){
        const branch=named.get('val-disere:Edelweiss');
        label(branch,project(branch.feature.points[0]),false);
      }
    }
    ctx.font='800 12px Barlow, sans-serif';
    for(const place of places.filter(p=>p.residence&&tab(selected)!==2)) {
      const [a,b]=project(place.point);
      dot(ctx,[a,b],6,'#d6336c');
      boxes.unshift([a-7,b-7,a+7,b+7,place.route]);
    }
    // Zoomed in, a residence label takes precedence over its village label.
    const order=linked?[...places].sort((p,q)=>(q.route.area===area)-(p.route.area===area)):
      scale>.15?[...places].sort((p,q)=>q.residence-p.residence):places;
    for(const place of order)if(!place.residence||tab(selected)!==2)label(place.route,project(place.point),false,place);
    ctx.font='800 14px Barlow, sans-serif';
    for(const route of labels.filter(r=>r.lift===selected.lift)) {
      const p=route.feature.points, i=Math.floor((p.length-1)/2);
      const [a,b]=p[i], [c,d]=p[p.length-1-i];
      if(route!==selected && route.name.length<=24 && route.feature.name && route.length*scale>45)
        label(route,project([(a+c)/2,(b+d)/2]),false);
    }
    // Friends go on top of everything, each with a name you can tap.
    ctx.font='800 13px Barlow, sans-serif';
    for(const f of crowd) {
      const [a,b]=project([f.x,f.z]), mine=f.id===friend;
      if(a<-20||b<-20||a>width+20||b>height+20) continue;
      if(mine) dot(ctx,[a,b],17,'#ffbf3088','#ffbf30',2);
      rider(ctx,a,b,f.yaw,hex(f.color),10);
      const w=ctx.measureText(f.name).width+14, y=b-26;
      ctx.fillStyle=mine?ink:hex(f.color); ctx.fillRect(a-w/2,y-10,w,20);
      ctx.fillStyle='white'; ctx.textAlign='center'; ctx.fillText(f.name,a,y+1);
      boxes.push([a-Math.max(w/2,14),y-12,a+Math.max(w/2,14),b+14,null,f.id]);
    }
    const m=[2000,1000,500,200,100,50,20,10].find(d=>d*scale<96)||10;
    ctx.fillStyle=ink; ctx.strokeStyle='white'; ctx.lineWidth=4;
    ctx.strokeText('N',width-19,height-16); ctx.fillText('N',width-19,height-16);
    ctx.beginPath(); ctx.moveTo(width-19,height-37); ctx.lineTo(width-24,height-25);
    ctx.lineTo(width-14,height-25); ctx.fill(); ctx.textAlign='left';
    const text=m>=1000?m/1000+' km':m+' m';
    ctx.strokeText(text,14,height-27); ctx.fillText(text,14,height-27);
    ctx.fillRect(14,height-16,m*scale,3);
  }

  function choose(route,focus=false,via=null) {
    friend=null;
    connection=via;
    if(link){
      link.setAttribute('aria-expanded',!!via);
      find('#crossing-note').hidden=!via;
    }
    if(!selected||tab(route)!==tab(selected))showType(tab(route));
    selected=route;
    select.value=route.key;
    const {points,level}=route.feature, [a,b]=points[0];
    const info=find('.map-info');
    const surface=route.feature.surface;
    const kind=route.name==='Olympique'?'3S cable car':route.lift?route.feature.type.replaceAll('_',' '):surface==='mogul'?'Moguls':surface==='backcountry'?'Ungroomed':level;
    find('.track-note').hidden=!route.offPiste;
    if(route.offPiste){
      const drop=Math.round(world.ground(a,b)-world.ground(...points.at(-1)));
      info.textContent=route.feature.kind+' · '+(route.length/1000).toFixed(1)+' km · ↓ '+drop+' m';
      find('.track-note a').href=safety[route.area];
      // Fitting the bounds again after a resize keeps both ends clear of the mobile controls.
      trackFrame=focus?[route]:localTracks;
      if(!terrain&&local)trackFrame=[route,{west:run.x,east:run.x,north:run.z,south:run.z}];
    }else info.textContent=(tab(route)===3?'Simulated drop':route.feature.kind||kind)+' · '+Math.round(world.ground(a,b))+' m';
    info.style.setProperty('--key',route.color);
    start.textContent=tab(route)===3||route.offPiste?'Drop in':route.feature.view?'Visit':route.lift?'Go to lift':'Start here';
    if(via)frame([route,via]);
    else if(route.offPiste&&terrain)frame(trackFrame);
    else if(focus) { x=a; z=b; zoom=Math.max(2,zoom); }
    if(terrain) draw();
  }
  const local=run&&areaAt(world.id,run.x,run.z)===area;
  // Several entries share snow with a marked piste. Keep the chosen track through the crossing.
  const ridingTrack=localTracks.find(r=>r.feature===run?.start);
  const current=run?.ride?.lift || run?.station || ridingTrack?.feature || run?.piste || run?.start;
  const here=local&&([...routes,...drops].find(r=>r.feature===current)
    ||tracks.find(r=>r.feature.sources[0]===current?.sources?.[0]));
  const first=areaStart(world,area);
  choose(named.get(here?.key)||labels.find(r=>r.feature===first)||labels[0]);
  if(link)link.onclick=()=>{
    if(connection)return choose(selected);
    choose(labels.find(r=>r.lift&&r.name===crossing[0]),false,
      labels.find(r=>!r.lift&&r.name===crossing[1]));
    find('#crossing-note').scrollIntoView({block:'nearest'});
  };
  // When on the hill, one tap on Lifts should find the nearest base.
  switches.forEach((button,i)=>button.onclick=()=>{
    if(i===tab(selected))return;
    if(i===4)return choose(ridingTrack||localTracks[0]);
    if(i>=2){
      const pins=i===3?drops.filter(r=>r.area===area):stops;
      const xs=pins.map(r=>r.feature.points[0][0]),zs=pins.map(r=>r.feature.points[0][1]);
      const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...zs),bottom=Math.max(...zs);
      x=(left+right)/2;z=(top+bottom)/2;
      zoom=clamp(Math.min((width-130)/(right-left),(height-112)/(bottom-top))/base,1,16);
      return choose(pins.find(r=>local&&r.name===run.start.name)||pins.find(r=>r.feature.area===resorts[area].name)||pins[0]);
    }
    if(!i)return choose(named.get(area+':'+(val?'Face de Bellevarde':world.start.name)),true);
    const [a,b]=local?[run.x,run.z]:val?first.points[0]:world.start.points.at(-1);
    const distance=({feature:{points:[[u,v]]}})=>(a-u)**2+(b-v)**2;
    choose(labels.filter(r=>r.lift).sort((r,s)=>distance(r)-distance(s))[0],true);
  });
  select.onchange=()=>choose(named.get(select.value),true);
  start.onclick=()=>friend?mates.go(friend):go(selected.feature);
  // Pick a friend: the button sends you to them and the card says where they are.
  function follow(id,focus=false) {
    const f=crowd.find(f=>f.id===id);
    if(!f) return;
    friend=id;
    const info=find('.map-info');
    info.textContent=f.name+' · '+(f.lift?'riding '+(f.lift.name||'a lift'):'skiing')+' · '+Math.round(world.ground(f.x,f.z))+' m';
    info.style.setProperty('--key',hex(f.color));
    start.textContent='Go to '+f.name;
    if(focus) { x=f.x; z=f.z; zoom=Math.max(3,zoom); }
    if(terrain) draw();
  }
  const chips=find('.map-friends');
  let roster='';
  function refresh() {
    if(!mates) return;
    crowd=mates.list();
    const names=crowd.map(f=>f.id+f.name).join();
    if(names!==roster) {
      roster=names;
      chips.hidden=!crowd.length;
      chips.replaceChildren(...crowd.map(f=>{
        const b=document.createElement('button');
        b.style.setProperty('--mate',hex(f.color));
        b.textContent=f.name;
        b.onclick=()=>follow(f.id,true);
        return b;
      }));
    }
    if(friend && !crowd.some(f=>f.id===friend)) choose(selected);
    else if(friend) follow(friend);
    else if(terrain) draw();
  }
  refresh();
  // Friends keep moving while the map is open.
  const ticker=mates && setInterval(()=>{ if(!canvas.isConnected) return clearInterval(ticker); refresh(); },300);
  if(run) find('.secondary').onclick=close;
  const observer=new ResizeObserver(()=>{
    if(!canvas.isConnected) return observer.disconnect();
    if(!canvas.clientWidth) return;
    width=canvas.clientWidth; height=canvas.clientHeight;
    const dpr=Math.min(devicePixelRatio,2);
    canvas.width=width*dpr; canvas.height=height*dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    base=Math.min((width-108)/(east-west),(height-66)/(south-north));
    if(connection)frame([selected,connection]);
    else if(selected.offPiste)frame(trackFrame);
    else if(!terrain&&linked)frame(routes.filter(r=>r.area===area));
    terrain=relief(world,cx,cz,2*width/base,2*height/base);
    draw();
  });
  observer.observe(canvas);

  function transform([a,b],[c,d],ratio) {
    zoom=clamp(zoom*ratio,1,16);
    x=clamp(x+(a-width/2)/scale-(c-width/2)/(zoom*base),west,east);
    z=clamp(z+(b-height/2)/scale-(d-height/2)/(zoom*base),north,south);
    draw();
  }
  const [plus,minus,fit,locate]=element.querySelectorAll('.map-tools button');
  plus.onclick=()=>{ zoom=Math.min(16,zoom*1.6); draw(); };
  minus.onclick=()=>{ zoom=Math.max(1,zoom/1.6); draw(); };
  fit.onclick=()=>{ zoom=1; x=cx; z=cz; draw(); };
  if(run) locate.onclick=()=>{ zoom=5; x=run.x; z=run.z; draw(); };
  canvas.onwheel=e=>{
    e.preventDefault();
    const p=[e.offsetX,e.offsetY];
    transform(p,p,Math.exp(-e.deltaY*.002));
  };
  function pick([a,b]) {
    const mate=boxes.findLast(([l,t,r,d,,id])=>id && a>=l && a<=r && b>=t && b<=d);
    if(mate) return follow(mate[5]);
    const box=boxes.find(([l,t,r,d,route])=>route && a>=l && a<=r && b>=t && b<=d);
    if(box) return choose(box[4],box[4].offPiste);
    ctx.save(); ctx.resetTransform();
    let route;
    for(const size of [4,10,20]) {
      ctx.lineWidth=size/scale;
      const hit=r=>r.name && ctx.isPointInStroke(r.path,x+(a-width/2)/scale,z+(b-height/2)/scale);
      route=tracks.find(hit)||routes.find(r=>r.lift===selected.lift && hit(r))||routes.find(hit);
      if(route) break;
    }
    ctx.restore();
    if(route) choose(named.get(route.key),route.offPiste);
  }
  const fingers=new Map();
  let tap;
  function gesture() {
    const [[a,b],[c,d]=[a,b]]=[...fingers.values()];
    return [[(a+c)/2,(b+d)/2],Math.hypot(a-c,b-d)||1];
  }
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    const p=[e.offsetX,e.offsetY];
    fingers.set(e.pointerId,p);
    tap=fingers.size===1?p:null;
  };
  canvas.onpointermove=e=>{
    if(!fingers.has(e.pointerId)) return;
    const [from,before]=gesture();
    fingers.set(e.pointerId,[e.offsetX,e.offsetY]);
    const [to,after]=gesture();
    if(tap && Math.hypot(tap[0]-to[0],tap[1]-to[1])>5) tap=null;
    transform(from,to,after/before);
  };
  canvas.onpointerup=()=>{ if(tap) pick(tap); };
  canvas.onlostpointercapture=e=>{ fingers.delete(e.pointerId); tap=null; };
}
