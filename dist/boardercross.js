// Positions in metres along the mapped runs. These are game layouts fitted
// to the straights and bends, since the resorts move the features. Each pack
// gives its start, the length of one roller, then the successive crest heights.
// The signs on the gates put them on the inside of the actual turns.
const courses={
  'way/263350060':{ // Tignes, Boarder Cross
    entry:52,
    packs:[[63,11,.48,.66,.85],[117,15,.9,1.1],[204,13,.75,.9,.65],
      [301,16,1.05,1.2],[370,12,.55,.72,.92,.72],[509,15,.74,1.05,1.2],
      [575,12,.64,.85,.66],[817,12,.55],[1030,14,.86],[1155,13,.77,.94,.71]],
    gates:[169,-266,462,-710,751,-798,856,-935,978,-1016,1080,-1127]
  },
  'way/263350059':{ // Tignes, Easy Border
    entry:14,
    packs:[[42,12,.32,.47,.38],[104,15,.58,.64],[220,11,.38,.55,.48],
      [275,14,.46,.61,.53],[371,13,.4,.52],[439,14,.54,.35]],
    gates:[87,-202,344]
  },
  'way/211929053':{ // Val d'Isère, Boarder X des Experts
    entry:32,
    packs:[[48,13,.57,.79,.92],[111,14,.73,1.05],[511,13,.84,1.1],
      [595,12,.56,.75,.91],[685,15,.92,1.19],[736,13,.78,.96,.68],
      [951,15,.84,1.13,.91],[1092,13,.64,.92,.79],[1196,16,.91,1.18],
      [1315,14,.65,.87,.73]],
    gates:[-151,199,-244,306,-367,455,-484,559,-810,855,-1025]
  },
  'way/1484652449':{ // Val d'Isère, P'tit Cross, blue
    entry:24,
    packs:[[35,13,.3,.49,.38],[190,12,.39,.55],[318,12,.44,.61],[434,14,.33,.46,.36]],
    gates:[-105,136,-170,234,-264,297,-358,412]
  },
  'way/1081413175':{ // Val d'Isère, P'tit Cross, green. Leave the initial rise clear.
    entry:30,
    packs:[[368,14,.22,.33,.27],[427,15,.32,.42],[540,13,.25,.36],
      [605,14,.24,.4,.32],[686,15,.27,.39],[767,14,.23,.35,.29]],
    gates:[111,344,585,862]
  },
  // The two Col de la Chal routes share their approach and runout.
  'way/1150433857':{ // Les Arcs, red
    entry:180,
    packs:[[216,12,.59,.79,.63],[297,13,.95,.8],[378,15,1.06,.92],
      [559,14,.7,.94,1.08],[712,12,.6,.81],[799,13,.64,.94,.7],[1000,15,.9,1.03]],
    gates:[192,-274,350,-440,523,-638,693,-750,787,-875,924,-987]
  },
  'way/1358091882':{ // Les Arcs, blue
    entry:180,
    packs:[[190,14,.37,.54,.62],[245,12,.45],[386,13,.5,.61,.49],
      [492,15,.46,.7,.55],[606,12,.42,.55],[666,12,.47,.58],
      [822,14,.5,.65],[937,13,.53,.73,.6]],
    gates:[301,-369,458,-562,600,-651,715,-761,857,-907,1020]
  }
};

const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);

export function crossShape(piste,along,across,bend){
  const course=courses[piste.sources?.[0]];
  if(!course)return null;
  const easy=piste.level==='easy'||piste.level==='novice', side=Math.abs(across);
  const width=Math.min(piste.width-1,easy?11:10);
  if(side>=width)return 0;
  let height=0;
  for(const pack of course.packs){
    if(along<pack[0])break;
    const u=(along-pack[0])/pack[1], i=Math.floor(u);
    if(i>=pack.length-2)continue;
    // Short rounded face, longer backside. The crest dies out at each shoulder.
    const t=u-i;
    height=pack[2+i]*smooth(t<.44?t/.44:(1-t)/.56);
    break;
  }
  if(across*bend<0){
    const clear=smooth((along-course.entry)/12)*smooth((piste.length-along-60)/24);
    const wall=side/(width-2);
    height+=(easy?1.5:2.25)*clear*smooth(Math.abs(bend)*32)*wall*wall;
  }
  return height*smooth((width-side)/2);
}

export function crossGates(piste){
  const course=courses[piste.sources?.[0]];
  return course?course.gates.map(s=>({along:Math.abs(s),across:Math.sign(s)*4})):[];
}
