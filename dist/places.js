import { partyView } from './venues.js';

// Keep the map pin on the building itself. The skier starts outside, on
// the approach, with room for the chase camera and a view of the facade.
const sights={
  tignes:[
    ['Saint-Jacques · Tignes 1800',2049.2,-4055.6,2104.3,-4066.1,11],
    ['La Transfiguration · Le Lac',734,-1017,720,-1040,8],
    ['Saint-Bernard · Val d’Isère',6356.7,1359.1,6329.2,1373.4,12.4]
  ],
  'les-arcs':[
    ['Tour de l’Horloge · Arc 1950',1393.35,-821.78,1334.8,-811.5,13],
    ['Le Hameau des Oursons',1223.8,-924.9,1158.7,-983.5,12]
  ]
};

export function viewpoints(world){
  const entries=(sights[world.id]||[]).map(([name,a,b,x,z,height])=>({
    name,points:[[a,b]],view:{x,z,yaw:Math.atan2(a-x,z-b),target:world.ground(a,b)+height},kind:'Landmark'
  }));
  for(const venue of world.venues){
    if(venue.kind!=='party')continue;
    const view=partyView(world,venue);
    if(!view)continue;
    const {x,z}=venue.terrace;
    const area=world.id==='tignes'&&venue.name==='La Folie Douce'?'Val d’Isère':world.name;
    const name=area===world.name?venue.name:venue.name+' · '+area;
    entries.push({name,area,points:[[x,z]],view,kind:'Après-ski'});
  }
  return entries;
}
