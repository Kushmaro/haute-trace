import * as THREE from './vendor/three.module.js';
import { kit } from './kit.js';
import { createBody, setRest, hasRest, shapeDeck, deckPoint } from './body.js';
import { smoothRiderShadows } from './snow-coat.js';
import * as clips from './models/rider-motion.js';

const navy = 0x12223c, ink = 0x071323, slate = 0x253c5b, white = 0xfffcf1;
const ice = 0xa2c8e3, cyan = 0x29cbd5, orange = 0xff5b22;
const up = new THREE.Vector3(0, 1, 0);
const mix = THREE.MathUtils.lerp;

// Blend Blender Action samples into controls before solving the limbs. The
// simulation supplies every phase, so rewinding hits exactly the same pose.
function layer(out,clip,phase,weight){
  if(!weight||phase<=0)return;
  const frame=Math.min(phase,1)*(clip.length/out.length-1);
  const i=Math.floor(frame)*out.length, j=Math.min(i+out.length,clip.length-out.length);
  for(let k=0;k<out.length;k++)out[k]+=mix(clip[i+k],clip[j+k],frame%1)*.001*weight;
}

// Colours a rider can pick for each part; the first pants, helmet and deck
// entries are the defaults. Only indices travel to friends, so a peer can
// never paint someone with anything off these lists.
export const LOOKS = {
  jacket: [0xff3914, 0x008698, 0xf2b705, 0x1f6fff, 0x7d3cff, 0x00a86b, 0xe83e8c, 0x1c2433, 0xf1ede2],
  pants:  [navy, 0x15171c, 0x5d6672, 0xe6e2d6, 0xb8321e, 0x00727f, 0x56652c, 0x4b2d8c],
  helmet: [white, 0x16191f, 0xe8452c, 0xf2b705, 0x1f6fff, 0xe83e8c, 0x00a86b, 0x7b8592],
  deck:   [cyan, orange, 0xf2d33a, 0xe83e8c, 0x00a86b, 0x7d3cff, white, 0x16191f]
};
export const JACKETS = LOOKS.jacket;
export const jacketColor = (board, pick) => JACKETS[pick] ?? (board ? 0x008698 : 0xff3914);
// A look of picked indices as colours, with the defaults for anything unpicked.
export function outfit(board, look = {}) {
  return {jacket: jacketColor(board, look.jacket), pants: LOOKS.pants[look.pants] ?? navy,
    helmet: LOOKS.helmet[look.helmet] ?? white, deck: LOOKS.deck[look.deck] ?? cyan};
}
// Keep only indices that exist, so a bad value from anywhere falls back to the default.
export function cleanLook(look) {
  const out = {};
  for (const part in LOOKS) if (Number.isInteger(look?.[part]) && LOOKS[part][look[part]] !== undefined) out[part] = look[part];
  return out;
}

// Peak poses. Board and jacket angles are pitch/yaw/bank. The glove target
// is in deck space, the hips are relative to its centre, and the balancing
// hand is relative to the free shoulder. Distances are in metres.
const boardGrabs = {
  up: {deck:[.45,.23,.08], grip:[0,.13,-.86], hips:[.10,.615,.12], chest:[-.67,-1,-.10], free:[.61,.14,.08]},
  down: {deck:[-.43,-.23,.27], grip:[0,.11,.77], hips:[-.01,.637,-.156], chest:[.71,-1.54,-.15], free:[-.56,.21,-.18]},
  left: {deck:[.22,.22,-.59], grip:[-.14,.055,-.075], hips:[.185,.517,.059], chest:[-.43,-1.04,.675], free:[.46,-.08,-.36]},
  right: {deck:[.09,-.20,.43], grip:[.14,.055,.07], hips:[-.196,.512,0], chest:[.024,-1.21,-1.02], free:[-.60,-.04,.17]},
  'up-left': {deck:[-.24,-.84,-1.03], grip:[-.15,.055,-.46], hips:[.50,.206,.264], chest:[-.366,-.765,.117], free:[.06,.173,-.63]},
  'up-right': {deck:[.32,.32,.45], grip:[.15,.055,-.46], hips:[-.117,.587,.087], chest:[-.70,-1.14,-.46], free:[.56,.06,.26]},
  'down-left': {deck:[-.17,.39,-.58], grip:[-.14,.055,.16], hips:[.117,.543,-.117], chest:[.65,-1.64,.35], free:[-.47,.25,-.32]},
  'down-right': {deck:[-.31,-.18,.35], grip:[.15,.055,.53], hips:[-.098,.575,-.064], chest:[.54,-1.62,-.55], free:[-.56,.16,.13]}
};

// Bake all the fabric panels and hard surfaces on one moving part into one draw.
function part(parent, material, draw, simple) {
  const vertices = [], colors = [], smooth = [], tint = new THREE.Color();
  function face(color, a, b, c, d) {
    tint.set(color);
    for (const p of d ? [a, b, c, a, c, d] : [a, b, c]) {
      vertices.push(...p);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  // Each cross section gives height, radii, color above it and optional offsets.
  function loft(rows, sides = 14) {
    if(simple)sides=6;
    let last, shade;
    const start=vertices.length/3;
    for (const [y, rx, rz, color, x = 0, z = 0] of rows) {
      const row = Array.from({length: sides}, (_, i) => {
        const a = (i + 0.5) * 2 * Math.PI / sides;
        return [x + rx * Math.sin(a), y, z + rz * Math.cos(a)];
      });
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        if (last) face(shade, last[i], last[j], row[j], row[i]);
        else face(color, [x, y, z], row[j], row[i]);
      }
      last = row;
      shade = color ?? shade;
    }
    const [y, , , , x = 0, z = 0] = rows.at(-1);
    last.forEach((v, i) => face(shade, [x, y, z], v, last[(i + 1) % sides]));
    if(!simple)smooth.push({start,sides,bands:rows.length-1});
  }
  draw(loft, face);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  // Share the light across fabric panels, keeping caps, seams and deck edges crisp.
  const normals=geo.attributes.normal, n=new THREE.Vector3(), sum=new THREE.Vector3();
  for(const {start,sides,bands} of smooth){
    for(let i=0;i<sides;i++)for(let j=0;j<=bands;j++){
      const indices=[];
      const k=start+sides*3+(j*sides+i)*6, prev=i?k-6:k+6*(sides-1);
      if(j<bands)indices.push(k,k+3,prev+1);
      if(j>0)indices.push(k-sides*6+5,prev-sides*6+2,prev-sides*6+4);
      sum.set(0,0,0);
      for(const index of indices)sum.add(n.fromBufferAttribute(normals,index));
      sum.normalize();
      for(const index of indices)normals.setXYZ(index,sum.x,sum.y,sum.z);
    }
  }
  const mesh = new THREE.Mesh(geo, material);
  parent.add(mesh);
  return mesh;
}

function deck(board, face, tip = cyan) {
  const width = board ? .162 : .066;
  // Rocker at both ends, narrow waist, steel edges and a striped sintered base.
  const stations = [
    [-1, .10, .50, tip], [-.965, .07, .88, tip], [-.87, .025, 1, navy],
    [-.73, 0, .99, white], [-.66, 0, .96, navy], [-.60, 0, .94, orange],
    [-.51, 0, .91, navy], [0, 0, .82, slate], [.46, 0, .91, white],
    [.53, 0, .93, orange], [.67, 0, .98, navy], [.76, .01, 1, tip],
    [.85, .045, .92, tip], [.885, .066, .56]
  ];
  let l, r, a, b, color;
  for (const [z, y, ratio, paint] of stations) {
    const w = width * ratio, d = z * (board ? .89 : 1);
    const left = [-w, y + .032, d], right = [w, y + .032, d];
    const bottomL = [-w, y + .006, d], bottomR = [w, y + .006, d];
    if (l) {
      face(color, l, left, right, r);
      face(color === navy ? tip : navy, a, b, bottomR, bottomL);
      face(ink, l, a, bottomL, left);
      face(ink, r, right, bottomR, b);
    } else face(ink, left, right, bottomR, bottomL);
    l = left; r = right; a = bottomL; b = bottomR; color = paint;
  }
  face(ink, l, a, b, r);
  // Matching chevrons on the ski tips and the base visible during flips.
  for (const [y,z] of [[.035,-.44],[.004,.04]]) for (const s of [-1,1]) {
    const w=width*.69*s;
    const stripe=[[0,y,z-.095],[w,y,z-.02],[w,y,z+.03],[0,y,z-.045]];
    if ((y>.03)===(s>0)) stripe.reverse();
    face(white,...stripe);
  }
}

// Soft contact under the bindings, including on slopes in mountain shade.
export function snowContact(board){
  const geo=new THREE.CircleGeometry(1,20);
  geo.rotateX(-Math.PI/2);
  geo.scale(board?.41:.62,1,1.08);
  const colors=new Float32Array(geo.attributes.position.count*4).fill(1);
  for(let i=7;i<colors.length;i+=4)colors[i]=0;
  geo.setAttribute('color',new THREE.BufferAttribute(colors,4));
  return new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,color:0x233d67,
    transparent:true,opacity:.43,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
}

// Limb sections run from 0 to 1 along their local Y axis.
const direction = new THREE.Vector3();
function span(mesh, from, to) {
  direction.subVectors(to, from);
  mesh.position.copy(from);
  mesh.scale.y = direction.length();
  mesh.quaternion.setFromUnitVectors(up, direction.normalize());
}

// `simple` riders are bare rigs for crowds. Others wear the sculpted body once
// it has loaded, and the rig's own shapes stay hidden.
export function createRider(board = false, jacket = 0xfa4124, {pants = navy, helmet = white, deck: tip = cyan, simple = false} = {}, weather) {
  const sculpted = kit.ready && !simple;
  if(sculpted)simple = true;
  const group = new THREE.Group();
  const material = simple ? new THREE.MeshLambertMaterial({vertexColors:true}) :
    new THREE.MeshPhongMaterial({vertexColors:true,specular:0x15191e,shininess:12});
  const shell = new THREE.Color(jacket);
  const seam = shell.clone().multiplyScalar(.52);
  const cuff = new THREE.Color(pants).multiplyScalar(.6);
  const make = (draw, parent = group) => part(parent, material, draw, simple);

  const torso = make((loft, face) => {
    loft([[-.09,.194,.14,navy],[-.058,.207,.158,seam],[-.035,.211,.16,shell],
      [.01,.218,.16,shell],[.07,.202,.149,seam],[.082,.208,.15,shell],
      [.18,.186,.143,shell],[.34,.226,.172,shell],[.445,.244,.157,navy],
      [.49,.224,.141,navy],[.545,.151,.116],[.553,.115,.104]]);
    // Gathered hood, storm collar and a compact back protector with chest straps.
    loft([[.388,.092,.049,seam,0,.155],[.447,.155,.086,shell,0,.134],
      [.524,.183,.081,seam,0,.091],[.559,.136,.065,navy,0,.074]]);
    loft([[.49,.143,.128,navy],[.566,.139,.135,seam],[.58,.124,.128,ink],[.624,.104,.096]]);
    if(!simple){
      for(const s of [-1,1]){
        loft([[.11,.021,.022,ink,s*.172,-.055],[.297,.026,.023,navy,s*.139,-.132],
          [.452,.026,.024,ink,s*.133,-.128],[.513,.026,.084,slate,s*.139,-.048],
          [.527,.027,.093,navy,s*.14,.009],[.515,.025,.048,ink,s*.142,.094]]);
        loft([[.07,.022,.023,navy,s*.175,.052],[.131,.026,.026,slate,s*.147,.134],
          [.25,.03,.044,ink,s*.116,.15],[.456,.028,.04,navy,s*.136,.118]]);
      }
      loft([[.049,.091,.053,ink,0,.164],[.086,.143,.077,navy,0,.16],
        [.18,.156,.085,0x26374a,0,.165],[.36,.144,.08,slate,0,.166],
        [.424,.113,.053,ink,0,.17],[.435,.087,.048,ink,0,.17]]);
      loft([[.105,.078,.025,ink,0,.227],[.14,.111,.038,0x304962,0,.222],
        [.276,.114,.044,navy,0,.218],[.294,.099,.042,slate,0,.218],[.318,.086,.029,ink,0,.218]]);
      for(const s of [-1,1]){
        loft([[.128,.01,.009,seam,s*.086,.247],[.272,.009,.009,shell,s*.095,.248],
          [.309,.012,.008,orange,s*.073,.24]]);
      }
      for(const x of [-.024,.018]){
        face(white,[x-.032,.188,.266],[x-.013,.188,.268],[x+.01,.222,.269],[x,.24,.269]);
        face(white,[x,.24,.269],[x-.01,.222,.269],[x+.013,.188,.268],[x+.032,.188,.266]);
      }
    }
    const zip = [[0,-.16],[.19,-.145],[.36,-.17],[.46,-.149],[.52,-.136]];
    for (let i = 1; i < zip.length; i++) {
      const [a,b] = zip[i-1], [c,d] = zip[i];
      face(navy,[-.008,a,b],[-.008,c,d],[.008,c,d],[.008,a,b]);
    }
    face(white,[-.13,.36,-.156],[-.091,.414,-.162],[-.052,.36,-.17]);
  });
  torso.name='Jacket';
  const head = make((loft, face) => {
    loft([[-.139,.074,.09,ink,0,-.014],[-.078,.105,.12,navy],[-.029,.124,.138,ink],
      [.012,.134,.153,helmet],[.056,.132,.155,helmet],[.099,.116,.136,helmet],
      [.128,.084,.103,helmet],[.146,.045,.058,helmet],[.15,.016,.018]],20);
    loft([[-.033,.132,.149,ink],[.002,.137,.159,slate],[.014,.136,.157,ink]],20);
    loft([[-.064,.082,.036,ink,0,-.122],[-.047,.115,.055,0x982844,0,-.121],
      [-.005,.124,.056,0xff741a,0,-.12],[.012,.123,.055,0xffc64a,0,-.119],
      [.026,.119,.053,ink,0,-.118],[.036,.109,.043,ink,0,-.119]],18);
    for (const s of [-1,1]) {
      loft([[-.093,.018,.036,navy,s*.116],[-.061,.026,.051,ink,s*.119],[.006,.021,.048,navy,s*.116]], 8);
      if(simple)continue;
      for(const x of [.029*s,.071*s]){
        const edge=Math.abs(x)*.28;
        const y=Math.abs(x)>.05?.127:.145;
        loft([[y-.019,.012,.047,slate,x,.018],[y-.006,.011,.043,ink,x,.017],[y,.009,.026,ink,x,.019]],8);
        face(ink,[x-.008,.043,.157-edge],[x+.008,.043,.157-edge],
          [x+.008,.091,.143-edge],[x-.008,.091,.143-edge]);
      }
    }
    loft([[-.031,.026,.011,slate,0,.156],[.016,.028,.013,ink,0,.158],[.029,.022,.01,ink,0,.156]],8);
  }, torso);
  head.name='Helmet';
  head.position.set(0,.672,-.044);
  if(!simple)head.material=new THREE.MeshPhongMaterial({vertexColors:true,specular:0x627287,shininess:48});

  const snowboard = board && make((_, face) => deck(true, face, tip));
  const plainDeck=board&&!simple&&snowboard.geometry.attributes.position.clone();
  const limbs = [-1, 1].map(side => {
    const gear = board ? snowboard : make((_, face) => deck(false, face, tip));
    const boot = make(loft => {
      loft([[.031,.081,.181,ink],[.066,.08,.177,slate],[.102,.074,.164,navy],
        [.151,.077,.113,ink,0,.023],[.225,.083,.093,navy,0,.03]], 10);
      loft([[.138,.082,.111,ice],[.161,.084,.103,ink]], 10);
      loft([[.032,.073,.046,navy,0,.147],[.085,.08,.048,orange,0,.145],
        [.115,.068,.035,ink,0,.139],[board ? .237 : .142,.065,.028,navy,0,.132]], 8);
      if(!simple){
        loft([[.031,.059,.044,ink,0,-.17],[.065,.072,.041,ice,0,-.163],[.088,.058,.031,navy,0,-.159]]);
        for(const y of [.105,.186])loft([[y,.086,.103,slate,0,.016],[y+.011,.086,.104,ice,0,.016],
          [y+.021,.086,.105,ink,0,.016]]);
      }
    }, gear);
    if (board) {
      boot.position.z = side * .29;
      boot.rotation.y = -Math.PI / 2 - side * .24;
    }
    const thigh = make(loft => {
      loft([[-.16,.072,.075,pants],[-.03,.095,.107,slate],[.11,.102,.105,pants],
        [.22,.101,.109,pants],[.57,.108,.122,pants],[.84,.113,.129,pants],[1.08,.107,.123]]);
      if(!simple)loft([[.33,.019,.062,ink,side*.091],[.37,.025,.073,slate,side*.094],
        [.62,.024,.075,ink,side*.096],[.65,.022,.073,cuff,side*.096],[.69,.019,.068,cuff,side*.093]]);
    });
    const shin = make(loft => loft([[-.04,.087,.097,ink],[.04,.094,.105,pants],
      [.09,.097,.107,slate],[.12,.093,.102,pants],[.21,.1,.107,pants],
      [.39,.088,.099,pants],[.67,.091,.102,cuff],[.81,.086,.095,slate],[1.06,.093,.101]]));
    const sleeve = make(loft => loft([[-.15,.064,.067,seam],[.08,.077,.082,shell],
      [.19,.081,.082,seam],[.23,.076,.08,shell],[.49,.082,.085,white],[.55,.083,.088,shell],
      [.76,.091,.094,navy],[.97,.094,.094,navy],[1.16,.076,.078,navy],[1.23,.042,.044]]));
    sleeve.name='Sleeve';
    const glove = make(loft => {
      loft([[-.28,.038,.049,ink],[-.19,.052,.065,navy],[.025,.058,.067,ink],
        [.14,.054,.06,slate],[.22,.061,.064,ink],[.28,.068,.071,seam],[.32,.072,.073,shell],
        [.52,.069,.076,shell],[.81,.077,.082,shell],[.97,.072,.077,seam],[1.11,.063,.071]]);
      if(!simple)loft([[-.13,.017,.024,ink,-side*.05],[.02,.024,.03,slate,-side*.053],[.103,.017,.026,ink,-side*.043]]);
    });
    gear.name = board ? 'Snowboard' : side<0 ? 'Left ski' : 'Right ski';
    glove.name = side<0 ? 'Left glove' : 'Right glove';
    const pole = !board && make(loft => loft([[0,.008,.008,ink],[.043,.009,.009,ink],
      [.048,.044,.044,ink],[.063,.044,.044,ink],[.067,.012,.012,ice],
      [.56,.014,.014,orange],[.68,.015,.015,navy],[.91,.014,.014,ink],
      [.93,.024,.024,ink],[1.08,.024,.024]], 6));
    return {side, gear, boot, thigh, shin, sleeve, glove, pole};
  });

  const hip = new THREE.Vector3(), knee = new THREE.Vector3();
  const axis = new THREE.Vector3(), bend = new THREE.Vector3(), offset = new THREE.Vector3();
  const shoulder = new THREE.Vector3(), elbow = new THREE.Vector3(), hand = new THREE.Vector3();
  const pelvis = new THREE.Quaternion(), stance = new THREE.Euler(), mount = new THREE.Quaternion();
  const target = new THREE.Vector3(), action = new Float32Array(13);
  function pose({time=0, turn=0, tuck=0, brake=0, air=0, grab=0, crash=0, speed=0,
    charge=0, wind=0, pop=0, airTime, loadAtTakeoff=0, spot=0, landing=0, rebound=0, tweak=0,
    steer, inclination=turn, pump=0, lip=0, impact=0, touchdownAge,
    grind=0, slide=0, press=0, balance=0, switchStance=0,
    railPhase=.5, railTuck=0, fromRail=false,
    goofy=false, reversed=switchStance>=.5, boardType, flex=0, release=0, slip, butter=0, butterSpin=0, popFoot=0,
    landingGrade, catchTurn=0, crashProgress, crashSide=1, slam=0,
    grabDir, trickDir, spin:turns=0, flip:inversions=0, rotations,
    bank=0, fallSide=1, gait='', stride=0, cadence=0, sit=0, helmet=false, reduced=false}) {
    // Reach before impact, bounce once on the hip, then push up off the snow.
    // Use the simulation clock so the whole fall also plays backwards.
    let brace=0,kick=0;
    if(board&&crash&&crashProgress!==undefined){
      const ease=(a,b)=>THREE.MathUtils.smoothstep(crashProgress,a,b);
      brace=ease(0,.15)*(1-ease(.75,.99));
      crash=ease(0,.30)*(1-ease(.64,1));
      kick=slam*Math.sin(Math.PI*ease(.30,.54));
      fallSide=-crashSide;
      const carry=1-ease(0,.25);
      turn*=carry;bank*=carry;tuck*=carry;brake*=carry;stride*=carry;flex*=carry;
      slip=(slip||0)*carry;
    }
    // The Blender rig leads with the left foot. Reflect the entire rider for
    // goofy, including boots and grabs, but keep the lean in the turn.
    const mirror=board&&goofy?-1:1, lead=board&&reversed?-1:1;
    if(board){
      tuck=Math.max(tuck,railTuck);
      group.scale.x=mirror*Math.abs(group.scale.x);
      bank*=mirror*lead;
      turn*=mirror*lead;
      inclination*=mirror*lead;
      press*=lead;
      popFoot*=lead;
      wind*=mirror;
      fallSide*=mirror*lead;
    }
    // Pressure and scoring respond immediately, but the hips travel past
    // the initial hit. Give a hard landing another four frames to compress,
    // then ride out low before extending. All phases follow the replay clock.
    const bindingLoad=landing;
    if(board&&impact&&!air&&touchdownAge>=0&&touchdownAge<.62){
      const bottom=.096+.066*impact;
      const phase=Math.min(1,touchdownAge/bottom);
      const sink=phase*(1.55-.55*phase);
      landing=mix(impact*sink*(1-THREE.MathUtils.smoothstep(touchdownAge,bottom,.46+.10*impact)),landing,grind);
      spot=mix(1-sink,spot,grind);
      rebound*=1-.62*impact*(1-grind);
    }
    // Over-rotation drops one shoulder. The counter-swing follows the knees
    // back up instead of snapping to neutral on contact.
    const heavy=board&&landingGrade==='Heavy landing'?landing:0;
    const stumble=board&&(landingGrade==='Saved'||landingGrade==='Skidded')?
      Math.sign(catchTurn||slip||1)*mirror*lead*(landing-.43*rebound):0;
    // Getting yourself moving: a V-skate or a herringbone climb on skis; on a
    // board the back foot leaves its binding to scoot, or to step uphill.
    const g = Math.min(1, stride)*(1-Math.min(1, air*2.7))*(1-grind), w = Math.sin(cadence);
    const skate = !board && gait==='skate' ? g : 0, climb = !board && gait==='walk' ? g : 0;
    // Stride eases back to zero after the final push, including the first
    // seconds of glide when the simulation has already cleared the gait.
    const scoot = board ? g : 0, trudge = board && gait==='walk' ? g : 0;
    // A steep landing face can fall away by several decimetres in one
    // frame. Uncoil from a charged jump on the rider's clock.
    const takeoff = board&&popFoot&&air&&airTime!==undefined;
    const dismount=board&&fromRail&&air&&airTime!==undefined;
    const jump = Math.min(takeoff||dismount?THREE.MathUtils.smoothstep(airTime,0,.175):1, air*2.7);
    // Let the extension off a short rail run through the wrists. A small
    // drop needs less knee pull than a jump caught above the knuckle.
    const follow=dismount?(1-THREE.MathUtils.smoothstep(airTime,.075,.36))*(1-spot):0;
    const glide = Math.min(speed/35,1);
    // Let the legs finish extending before folding them back under the
    // jacket. The simulated pop is already half spent as the charge leaves.
    if(takeoff)charge=Math.max(charge,loadAtTakeoff*(1-THREE.MathUtils.smoothstep(airTime,0,.154)));
    const drive = takeoff ? 1-THREE.MathUtils.smoothstep(airTime,.08,.32) : pop;
    const extend = drive*(1-charge)*(1-spot)*(1-grind);
    const pull = dismount ? .49+.51*Math.max(grab,THREE.MathUtils.smoothstep(Math.max(Math.abs(turns),Math.abs(inversions)),0,.16)) : 1;
    const fold = jump*(1-drive)*(1-spot)*pull;
    const load = Math.max(charge,landing,.65*grind);
    const flat = Math.max(jump,extend,spot,grind);
    brake *= 1-flat;
    // A speed check swings the board across the track. Set its uphill edge
    // and keep the shoulders facing down the line as the tail slides out.
    const check=board?Math.sin(slip||0)*mirror*(1-flat):0;
    const intent=(steer||0)*mirror*lead;
    const skid=Math.abs(check), loadEdge=board?mix(turn,.59*lead*check,brake):turn;
    // Re-centre over the bindings through preload so the knees clear the snow.
    const engagement=(1-flat)*(1-.65*landing)*(1-butter)*(1-.32*charge);
    const boardEdge=loadEdge*engagement;
    const edge=(board?mix(inclination,.59*lead*check,brake):turn)*engagement, carve=Math.abs(edge);
    const toe=board?Math.max(0,edge):0, heel=board?Math.max(0,-edge):0;
    const weight=board?flex*(1-flat)*(1-crash):0, unload=board?release*(1-flat):0;
    const open = Math.max(extend,Math.min(1,spot+landing),rebound,grind,.85*follow,.8*skid,butter,brace);
    const reach=weight*(2-weight)*Math.min(1,carve)*(1-open)*(1-.42*tuck);
    const tuckIn = tuck*(1-jump)*(1-.56*carve)*(1-Math.max(load,open));
    // Let the shoulders unwind once the last turn is nearly complete,
    // even on long airs with more than a second still to the landing.
    const turnLeft=board&&rotations ? rotations-Math.max(Math.abs(turns),Math.abs(inversions)) : 1;
    const trick = trickDir ? fold*(1-grab)*THREE.MathUtils.smoothstep(turnLeft,0,.44) : 0;
    const spin = trickDir?.includes('left') ? -trick : trickDir?.includes('right') ? trick : 0;
    const flip = trickDir?.includes('up') ? -trick : trickDir?.includes('down') ? trick : 0;
    const key = boardGrabs[grabDir] ? grabDir : 'right';
    const side = key.includes('left') ? -1 : key.includes('right') ? 1 : 0;
    const end = key.includes('up') ? -1 : key.includes('down') ? 1 : 0;
    const mute = end<0 && side!==0;
    const {deck:[tip,twist,roll],grip:[hx,hy,hz],hips,chest,free}=boardGrabs[key];
    const tweakYaw = tweak*grab*(board?.30:.38);
    // The pivot turns the whole rig across the rail. Move weight along
    // the deck for presses and counterbalance across the rail for slides.
    const sway = grind*(balance+.045*Math.sin(time*9));
    // Keep the correction perpendicular to travel while the board spins
    // under the hips. At switch the half-turn and lead both reverse.
    const correction=.8*butter*balance*lead, butterAngle=butterSpin*2*Math.PI;
    const across = sway*Math.cos(slide*Math.PI/2)+correction*mirror*Math.cos(butterAngle);
    const along = sway*Math.sin(slide*Math.PI/2)+correction*Math.sin(butterAngle);
    const pressAngle = -(.15+.07*butter)*press;
    // At full press the loaded end contacts the snow 57 cm from centre.
    // Move the entire deck under the rider so the free end swings around it.
    const onEnd=THREE.MathUtils.smoothstep(Math.abs(slide),.03,.86);
    // The loaded shovel has to stay over a narrow rail as the board
    // turns across it. Ease off the contact point before the base flattens.
    const pivotOffset=press*(.57*butter*(3-2*butter)+.535*onEnd);
    const motion=(1-jump)*(1-grab)*(1-crash);
    // Load the bindings as the face rises under them. Unweight on the back of
    // the roller. Steering starts moving the shoulders before the edge engages.
    const grounded=1-Math.max(jump,extend,open,charge,g,crash,grab);
    const moving=Math.min(1,speed/6),riding=grounded*moving;
    const bankIn=reach*riding*(1-tuck)*(1-.6*Math.abs(bank));
    const compress=riding*(1-.79*Math.min(1,carve))*(.085*lip+.068*pump*tuckIn+.04*(lip-1)*pump*(1-tuckIn));
    // Follow the requested line. Relaxing a turn isn't a command to look
    // across the piste in the opposite direction.
    const leadIn=THREE.MathUtils.clamp(intent-turn,Math.min(0,intent),Math.max(0,intent))*riding;
    action.fill(0);
    layer(action,clips.glide,time%4/4,(.25*grounded+.75*riding)*(1-.63*tuckIn)*(1-.6*Math.min(1,carve)));
    if(board){
      layer(action,edge>0?clips.toe:clips.heel,carve/1.16,riding*(.65+.35*weight));
      layer(action,clips.prepare,charge,(1-grab)*(1-crash)*(1-butter));
      layer(action,clips.rail,railPhase,Math.max(grind,follow)*(1-grab)*(1-crash));
      if(!reduced&&butter)layer(action,clips.balance,time%2.25/2.25,butter*(.55+.45*Math.abs(balance)));
      if(takeoff&&drive)layer(action,clips.extend,airTime/.32,(1-grab)*(1-spot)*(1-charge));
      if(!reduced&&airTime>.24)layer(action,clips.float,(airTime-.24)/1.2,fold*(1-grab));
      if(!reduced&&grab&&airTime>.22)layer(action,clips.hold,(airTime-.22)/1.36,fold*grab);
    }
    layer(action,clips.retract,fold,(1-grab)*(1-trick*.75)*(board?1:.52));
    if(touchdownAge>=0&&touchdownAge<2/3)
      layer(action,board?clips.rideOut:clips.absorb,touchdownAge*1.5,impact*motion*(1-grind)*(board?1:.72));
    const [rise,fore,nod,twistChest,bankChest,nodHead,turnHead]=action;
    const plant=board?0:motion*(1-tuckIn)*(1-open)*Math.min(1,speed/3)*(1-glide);
    // Share one range of knee flex between tucking, edging and loading
    // the board. A loaded turn already puts the rider in a low stance.
    const edging=Math.min(1,carve);
    const ridingFlex=board ? .16*tuckIn*(1-.65*edging)*(1-.7*heel)+(.036+.03*glide)*edging+.044*weight
      + .038*riding*(1-tuck)*(1-.55*edging) + bankIn*(.016*heel+.073*toe) :
      .215*tuckIn+(.105+.08*glide)*carve;
    const crouch = ridingFlex + .095*brake
      + .14*fold + .055*glide + .09*trick + skate*(.07+.04*Math.abs(w)) + .04*climb + .05*scoot
      + .225*load + .064*landing - .045*extend - .033*rebound
      + .08*butter - .061*unload + .095*heavy + .057*Math.abs(stumble);
    // Bend at the waist towards the toes, with the hips behind the ankles.
    // Only the smaller noseward component reverses when riding switch.
    const ridePose=board?1-Math.max(jump,extend,spot,grind,butter,scoot,crash,grab):0;
    const nose=board?1-2*switchStance:1;
    const hinge=ridePose*moving*(.16+.065*glide+.27*tuckIn+.23*load)*(1-.66*edging);
    // Open the shoulders downhill, particularly on the heel edge where
    // the rider would otherwise look back up the slope.
    const shoulders=mix(mix(-1.02+.18*tuckIn,-.38,scoot)-.89*switchStance,
      -Math.PI/2+nose*(.32+.09*tuckIn),ridePose);
    const yaw = mix((board ? shoulders+lead*(.11*toe+.29*heel) : edge*.38-.89*switchStance) - spin*.44
      + .52*wind + .68*slide*mirror + .43*check,
      board ? chest[1] : side*(mute ? .32 : -.22),grab) + .47*tweakYaw + (twistChest-.18*leadIn)*lead;
    const armSway = sway+correction*mirror*Math.cos(butterAngle-mirror*yaw);
    const lean = mix(-(.27+.24*glide)*edge + fallSide*crash*1.52 + .13*skate*w + .05*climb*w
      + .33*across + .11*heel - .09*toe - .32*stumble - .34*kick*fallSide, board ? chest[2] : -side*.26,grab)
      + bankChest - .08*leadIn - hinge - .14*edge*bankIn;
    const forwardBend=mix(.14+(board?.5:.72)*tuckIn+.16*glide+.33*load+.15*landing+.08*weight-.10*rebound,
      .09+.13*tuckIn+.07*glide+.19*load+.07*landing+.04*weight-.065*rebound,ridePose);
    const pitch = mix(nose*(-forwardBend+.15*extend-.17*fold) + flip*.20 - .16*climb - .12*trudge - .1*skate
      - .20*press + .29*along,
      board ? chest[0] : end<0 ? -.51 : end>0 ? .15 : -.46,grab)+nod*lead;
    // Skating, the body rides over the gliding ski while the other pushes out.
    const shift = board ? edge*(.19+.13*glide+.068*weight+.076*reach+.063*bankIn)-.30*hinge-.04*heel+.16*stumble-.11*fallSide*brace :
      edge*(.26+.19*glide) - .11*skate*w - .04*climb*w;
    // Let the legs absorb the cross-slope angle while the shoulders stay level.
    const slope=THREE.MathUtils.clamp(bank,-.45,.45)*motion*(1-.5*carve)*(1-grind)*(1-butter);
    // The pack holds the upper body a little higher in a heel-side fall.
    const drop=crash*(.55+(fallSide>0?.04:.13)*brace);
    const hipHeight=board?.938+.076*ridePose*(1-load):.985;
    const setback=board?mix(.04-.13*scoot+.10*load,nose*(.013+.025*tuckIn+.065*load),ridePose):
      .10+.19*tuckIn+.06*brake+.10*load;
    // Bring the board to the rider. Split horizontal displacement around
    // the centre of mass as the knees draw up behind the hips.
    if(board&&grab){
      offset.fromArray(hips).applyAxisAngle(up,tweakYaw);
      target.set(-.69*offset.x,.84-offset.y,-.69*offset.z);
      offset.add(target);
    }else offset.set(side*.08,end?.74:.67,.03+end*.06);
    torso.position.set(mix(shift - fallSide*crash*.51,offset.x,grab)+.36*slope+.12*across,
      mix(hipHeight-crouch*(1-crash)-drop+.12*kick,offset.y,grab)+rise-compress,
      mix(setback*(1-grind*Math.abs(press)),offset.z,grab) - (.23+.17*butter+.20*onEnd)*press
      - .12*along - .055*weight*lead*(1-butter) + pivotOffset+fore*lead);
    torso.rotation.set(pitch,yaw,lean-.77*slope,'ZXY');
    const look = THREE.MathUtils.clamp(-yaw*(board?.97:.86) - edge*(board?.29*lead:.62) + .06*Math.sin(time*1.7)*motion
      + 1.48*slide*mirror - Math.PI*switchStance + .86*check + (turnHead-.37*leadIn)*lead,-1.34,1.34);
    head.rotation.set(-pitch*.8*Math.cos(yaw+look)-.17*spot+nodHead, look, -lean*.47, 'YXZ');
    if(board&&(ridePose||spot||grab)){
      // Stabilize the gaze down the line while the jacket inclines beneath it.
      stance.set(-.075-.18*spot-.17*grab+nodHead,yaw+look,-.21*edge-.44*slope,'YXZ');
      head.quaternion.premultiply(torso.quaternion).slerp(mount.setFromEuler(stance),Math.max(ridePose,spot,.69*grab))
        .premultiply(mount.copy(torso.quaternion).invert());
    }

    // Set both skis before a hand reaches for the opposite one on a mute.
    if (board) {
      const bank = mix(-(.72+.13*glide)*boardEdge+.48*kick*fallSide,roll,grab);
      // Pop from the loaded foot, then level out as the knees draw up.
      const pitch=pressAngle+(popFoot?-.28*popFoot:.16)*extend;
      const pivot=slip===undefined?-.45*brake:0;
      snowboard.rotation.set(mix(.12*fold+pitch-.13*flip,tip,grab),
        mix(pivot+.34*spin*mirror,twist,grab)+tweakYaw,bank,'YXZ');
      const floor=Math.max(0,(.64-.15*butter-.155*grind)*Math.abs(Math.sin(pitch))-air);
      snowboard.position.set(0,.14*Math.abs(Math.sin(bank))+.13*fold+floor,pivotOffset);
      if(grab)snowboard.position.lerp(target,grab);
      // The leading edge bites before the tail. Release the loaded end of
      // an ollie first and damp the tip oscillation faster than the knees.
      const snap=touchdownAge>=0&&touchdownAge<.32 ?
        impact*Math.sin(52*touchdownAge)*Math.exp(-14*touchdownAge)*(1-grind)*(1-jump):0;
      const bend=(.076*weight-.035*unload+.049*bindingLoad+.24*compress+.064*snap+.026*charge)*(1-grab);
      const spring=popFoot*pop*(.118*pop-.061)*(1-grab);
      const torsion=lead*(.048*weight*edge-.032*leadIn)*(1-grab)*(1-butter);
      const noseLoad=boardType==='powder'?.05:.20;
      const pressure=butter+.68*grind;
      shapeDeck(snowboard,boardType,bend+spring+noseLoad*Math.max(0,press)*pressure,
        bend-spring+.20*Math.max(0,-press)*pressure,torsion);
      if(plainDeck){
        const vertices=snowboard.geometry.attributes.position;
        for(let i=0;i<plainDeck.count;i++){
          target.fromBufferAttribute(plainDeck,i);
          deckPoint(snowboard,target);
          vertices.setXYZ(i,target.x,target.y,target.z);
        }
        vertices.needsUpdate=true;
        snowboard.geometry.computeVertexNormals();
      }
      // The back boot: in its binding, or out on the snow beside the toe edge.
      // Scooting it plants by the binding and drives back; uphill it steps ahead.
      const {boot} = limbs[1], u = (1-Math.cos(cadence))/2;
      const reach = trudge ? .27-.62*u : .06+.5*u, lift = .1*Math.max(0, trudge ? w : -w);
      boot.position.set(mix(0,.3,scoot), mix(0,-.03+lift,scoot), mix(.29,reach,scoot));
      boot.rotation.y = mix(-Math.PI/2-.24, 0, scoot);
    } else for (const {side:s,gear} of limbs) {
      const held = mute ? s!==side : !side || s===side;
      const lift = end ? (mute ? .26 : .17) : .35;
      const angle = end<0 ? (mute ? .45 : .69) : end>0 ? -.95 : .04;
      // The pushing ski (this side, while sin(cadence) leans its way) drives out on its inside edge.
      const push = skate*Math.max(0, s*w), step = climb*Math.max(0, s*w);
      const stance = mix(.19+.094*brake+.23*crash-.06*trick+.17*push+.17*climb,.09+.07*Math.abs(slide),grind);
      gear.position.set(s*mix(stance,mute?.15:.235,grab),
        mix(.035*carve+.12*fold+.07*push*push+.1*step,held?lift:.04,grab)+.73*Math.abs(pressAngle),
        mix(s*edge*.155-.14*climb*s*w,end*.046,grab)+s*.09*grind);
      gear.rotation.set(mix(.13*fold+.12*extend-.15*flip,held?angle:-angle*.2,grab)+pressAngle,
        mix(s*(.025*(1-grind)+.26*brake+.42*crash)+spin*.26-s*(.3*skate+.5*climb), mute?s*.61:-s*.13,grab)+tweakYaw,
        mix(-.46*edge-s*(.32*push+.24*climb),s*(end ? .19 : .68),grab),'YXZ');
    }
    if (sit) {
      // Chair in models/src/lifts.py. The board turns toe-side forward, keeping
      // the front binding on the rider's left. Feet rest below the seat.
      torso.position.set(0,.13,.02);
      torso.rotation.set(.06,0,0);
      head.rotation.set(-.05+.03*Math.sin(time*.9),.25*Math.sin(time*.37),0,'YXZ');
      if (board) { snowboard.position.set(0,-.52,-.49); snowboard.rotation.set(0,Math.PI/2,.12,'YXZ'); }
      else for (const {side:s,gear} of limbs) { gear.position.set(s*.13,-.52,-.50); gear.rotation.set(.13,s*.02,0,'YXZ'); }
    }
    // Turn the shoulders against the pelvis. The bindings keep the hip line
    // across the board during winding, sideslips and the start of a carve.
    pelvis.copy(torso.quaternion);
    if(board&&!sit){
      stance.set(pitch*.58,-Math.PI/2+.18*(1-2*switchStance),lean*.71-.44*slope,'ZXY');
      pelvis.slerp(mount.setFromEuler(stance),(.60+.14*edging)*(1-crash)*(1-scoot)*(1-grab));
      if(grab){
        stance.set(.12*pitch,twist+tweakYaw-Math.PI/2,.36*roll,'YXZ');
        pelvis.slerp(mount.setFromEuler(stance),.39*grab);
      }
    }
    // Both feet are constrained by their bindings. If a popped or pushing
    // foot would straighten its leg, let that hip follow the boot down.
    for(const {side:s,gear,boot,shin} of limbs){
      const ankle=shin.position;
      if(board)ankle.set(0,.175,0).add(boot.position);
      else ankle.set(0,.175,.026);
      ankle.applyQuaternion(gear.quaternion).add(gear.position);
      if(sit||crash)continue;
      hip.set(.109*s,0,0).applyQuaternion(pelvis).add(torso.position);
      axis.subVectors(hip,ankle);
      const maxRise=Math.sqrt(Math.max(0,4*(.448**2-.004)-axis.x**2-axis.z**2));
      torso.position.y-=Math.max(0,axis.y-maxRise);
    }
    for (const {side:s,gear,thigh,shin,sleeve,glove,pole} of limbs) {
      const ankle=shin.position;
      hip.set(.109*s,0,0).applyQuaternion(pelvis).add(torso.position);
      // Bend two equal leg segments toward the corresponding boot's toe.
      axis.subVectors(hip,ankle);
      const flex = Math.sqrt(Math.max(.004,.448**2-axis.lengthSq()*.25));
      axis.normalize();
      bend.set(board ? 1 : .15*s+.26*edge,crash*brace,board ? s*.48 : -1).applyQuaternion(gear.quaternion);
      bend.addScaledVector(axis,-bend.dot(axis)).normalize();
      knee.lerpVectors(hip,ankle,.5).addScaledVector(bend,flex);
      span(thigh,knee,hip);
      span(shin,ankle,knee);

      shoulder.set(.216*s,.437,0).applyQuaternion(torso.quaternion).add(torso.position);
      const swing=plant*(s*.095*Math.sin(time*4.1)+s*.115*edge);
      if(board){
        // Float the lead hand ahead of the front knee and let the other
        // hang outside the rear thigh. Keep both elbows soft in a tuck.
        const front=s*lead<0;
        const spread=(front?.25:.19)+.13*edging-.085*tuckIn;
        hand.set(s*spread,-.545+.095*edging-.055*s*edge+.10*jump,
          front?-.18-.07*tuckIn:-.105+.14*tuckIn).applyAxisAngle(up,yaw).add(shoulder);
        if(!front)hand.z+=s*(.105+.20*tuckIn)*ridePose;
        if(charge)hand.lerp(target.set(s*.23,-.46,-.17).applyAxisAngle(up,yaw).add(shoulder),charge);
      }else{
        const lift=.115*jump+.04*carve-s*.125*edge+.21*crash-swing*.24;
        const spread=.123+.055*carve+jump*.12-tuckIn*.085;
        elbow.set(s*spread,-.27+lift,.092+tuckIn*.12).applyAxisAngle(up,yaw).add(shoulder);
        hand.set(s*.05,-.116+.16*tuckIn+lift,-.297+swing).applyAxisAngle(up,yaw).add(elbow);
      }
      if ((!board&&(tuckIn||charge)) || trick) {
        const folded = board?trick:Math.max(tuckIn,trick,charge);
        hand.lerp(offset.set(-s*.105,-.095,-.37).applyAxisAngle(up,yaw).add(shoulder),folded);
        elbow.lerp(offset.set(s*.065,-.29,-.035).applyAxisAngle(up,yaw).add(shoulder),folded);
      }
      if (open) {
        // Sweep out at takeoff and when spotting. One arm drops to
        // counter a weight shift, both catch up on the landing rebound.
        const front=s*lead<0;
        const relax=board?.12*extend+(front?.17:.05)*spot+(front?.245:.045)*landing+.19*rebound:0;
        target.set(s*(.49+.12*grind-relax), .19*extend-.26*landing+.11*rebound+s*(.22*armSway+.17*press),
          -.17-.18*landing+s*.10*wind).applyAxisAngle(up,yaw).add(shoulder);
        target.y+=-.22*heavy-.36*s*stumble;
        if(board){
          // Keep the elbows below the shoulders when reaching for the
          // landing. The hands settle as the legs rebound underneath.
          target.y-=extend*(.35-.13*s*(popFoot||-lead))+spot*(.18-.08*s*nose)+.36*rebound;
          if(!front)target.y+=.16*landing;
        }
        const trail=takeoff?THREE.MathUtils.smoothstep(airTime,0,.178):1;
        hand.lerp(target,open*(1-.56*skid)*trail);
      }
      if(board&&butter){
        // Follow the physical foot through switch, keeping the inside
        // glove low and the free arm long enough to counter a wobble.
        const loaded=s*press<0;
        target.set(s*(loaded?.31:.51),(loaded?-.43:-.06)+s*.23*armSway,loaded?-.22:.07);
        hand.lerp(target.applyAxisAngle(up,yaw).add(shoulder),butter);
      }
      const wrist=s*lead<0?7:10;
      hand.add(offset.set(action[wrist]*lead,action[wrist+1],action[wrist+2]).applyAxisAngle(up,yaw));
      if(scoot)hand.z+=s*.21*scoot*Math.cos(cadence);
      if(brace){
        const low=s===-fallSide;
        target.set(shoulder.x-fallSide*(low?.34:-.14),low?.095:.18+.38*kick,s*.57);
        target.y+=(1-crash)*(low?.15:.98);
        hand.lerp(target,brace);
      }
      if(reach){
        // Lead into a toe carve with the front glove. On the heel edge
        // the trailing hand reaches back for the snow.
        const low=s*lead*edge<0;
        target.set(low?.25*Math.sign(edge):.08*edge,low?-.59-.15*bankIn:-.23+.14*bankIn,s*(low?.32-.14*bankIn:.42)).add(shoulder);
        hand.lerp(target,reach);
      }
      glove.grip=(board ? s===(end||side) : !side || s===side) ? grab : 0;
      if (grab) {
        if (glove.grip) {
          const picked = mute && !board ? limbs[s<0?1:0].gear : gear;
          if (board) {target.set(hx,hy,hz);deckPoint(gear,target);}
          else target.set(s*.056, end && !mute ? .11 : .055, mute ? -.54 : end<0 ? -.95 : end>0 ? .85 : .06);
          target.applyQuaternion(picked.quaternion).add(picked.position);
        } else {
          if(board)target.set(free[0]+action[wrist]*lead,free[1]+.09*s*tweak+action[wrist+1],free[2]-.10*tweak+action[wrist+2]);
          else target.set(.47*s,.35+.13*s*tweak,.08-.23*tweak);
          target.applyAxisAngle(up,yaw).add(shoulder);
        }
        hand.lerp(target,grab);
      }
      if(helmet&&!sit){
        // Keep the outside glove forward through a turn. In a tuck the hands
        // come together and the shafts stream back alongside the skis.
        const swing=skate*s*w,forward=(board?s<0?.45:.06:.39)+.12*tuckIn+.13*swing;
        const spread=(board?.62:.49)-.21*tuckIn+.08*brake;
        target.set(s*spread+.15*edge,1.02-.14*glide-.15*tuckIn-.11*s*edge+.055*swing-.16*load,
          -forward+.075*s*edge).applyAxisAngle(up,-Math.PI*switchStance+slide*Math.PI/2);
        hand.lerp(target,(1-grab)*(1-jump)*(1-crash));
      }
      if(!jump&&!grab&&!crash)hand.y=Math.max(.08,hand.y);
      const reachWeight = board||helmet?1:Math.max(grab,open,trick,charge,tuckIn,carve,speed/12);
      if (reachWeight) {
        axis.subVectors(hand,shoulder).clampLength(0,.694);
        hand.copy(shoulder).add(axis);
        const reach = Math.sqrt(Math.max(.002,.35**2-axis.lengthSq()*.25));
        axis.normalize();
        offset.lerpVectors(hand,shoulder,.5);
        // A pole behind each shoulder gives a stable elbow plane even when
        // the wrist passes the old elbow target in a heel-to-toe transition.
        bend.set(s*.7,-.38+brace,1).applyAxisAngle(up,yaw);
        if(board&&glove.grip){
          const pole=target.set(side||-.8,.67,end||s*.26).applyQuaternion(gear.quaternion);
          bend.lerp(pole,grab);
        }
        bend.addScaledVector(axis,-axis.dot(bend)).normalize();
        // Blend into the reach constraint so the elbow doesn't jump to
        // full extension on the first frame of an arm sweep.
        elbow.lerp(offset.addScaledVector(bend,reach),THREE.MathUtils.smoothstep(reachWeight,0,.35));
      }
      if (sit) { elbow.set(s*.30,.30,-.06); hand.set(s*.17,.27,-.33); }
      span(sleeve,elbow,shoulder);
      span(glove,hand,elbow);
      if (pole) {
        offset.set((.25+.32*jump)*s,-Math.min(.95,hand.y-.03)*(1-.82*Math.max(jump,grind)-.67*tuckIn),
          .73+.46*glide+.38*jump+swing*2.9).setLength(1.24);
        offset.applyAxisAngle(up,slide*Math.PI/2-Math.PI*switchStance);
        offset.y = Math.max(.02-hand.y,offset.y);
        span(pole,offset.add(hand),hand);
      }
    }
  }
  pose({});
  const equipment = board ? [snowboard] : limbs.map(limb=>limb.gear);
  const rig = {torso,head,limbs,pelvis};
  if (!sculpted) return {group, pose, equipment, rig, lod(){},
    show(body,gear){ for(const part of group.children)part.visible=body||gear&&part!==torso; }};
  const body = dress(rig,board,{jacket,pants,helmet,deck:tip},weather);
  for (const part of group.children) part.visible = false;
  group.add(body.group);
  body.update(rig);
  return {group, equipment, rig, lod:body.lod, show:body.show, pose(state){ pose(state); body.update(rig,state); }};
}

// In close-up a folded cuff needs to overlap the glove even with the elbow
// held wide. Join the wrist to the elbow, then run back to the shoulder.
export function jacketSleeves(group,jacket){
  const shell=new THREE.Color(jacket),fold=shell.clone().multiplyScalar(.69);
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.83});
  material.onBeforeCompile=smoothRiderShadows;
  const wrist=new THREE.Vector3(),elbow=new THREE.Vector3();
  for(const [i,arm] of group.children.slice().entries()){
    const side=i?1:-1,shoulder=new THREE.Vector3(.2*side,-.26,.24);
    const fore=arm.sleeve(jacket);
    group.add(fore);
    const bind=new THREE.Quaternion().setFromUnitVectors(up,arm.wrist);
    const upper=part(group,material,loft=>loft([
      [-.10,.07,.07,shell],[0,.091,.092,shell],[.12,.094,.097,fold],
      [.16,.101,.1,shell],[.6,.105,.106,shell],[1,.094,.097,shell]
    ],20));
    fore.receiveShadow=upper.receiveShadow=true;
    arm.fit=(grip=0)=>{
      wrist.copy(arm.wrist).applyQuaternion(arm.quaternion);
      // Share a long helmet reach between the upper arm and forearm.
      const reach=grip?Math.max(.37,.5*arm.position.distanceTo(shoulder)):.37;
      elbow.copy(wrist).multiplyScalar(.37+(reach-.37)*grip).add(arm.position);
      wrist.multiplyScalar(.135).add(arm.position);
      span(fore,wrist,elbow);
      fore.quaternion.multiplyQuaternions(arm.quaternion,bind);
      span(upper,elbow,shoulder);
    };
  }
  // The collar sits behind the eye, covering the waist when looking down.
  group.chest=part(group,material,loft=>{
    loft([[-.62,.21,.17,navy],[-.59,.219,.182,shell],[-.48,.204,.171,fold],
      [-.46,.209,.179,shell],[-.30,.242,.19,shell],[-.27,.236,.188,fold],
      [-.26,.227,.183,navy],[-.25,.216,.175,navy],[-.225,.17,.162,shell],
      [-.20,.154,.15,fold],[-.19,.15,.148,ink],[-.18,.145,.143,ink]],28);
    loft([[-.59,.012,.008,ink,0,-.18],[-.30,.012,.008,navy,0,-.19],
      [-.25,.012,.008,ink,0,-.175],[-.22,.012,.008,slate,0,-.16],
      [-.20,.012,.008,ink,0,-.15]],10);
  });
  group.chest.receiveShadow=true;
}

// Both sports were sculpted around the skier's resting stance.
export function dress(rig,board,look,weather) {
  if (!hasRest()) setRest(board ? createRider(false,look.jacket,{simple:true}).rig : rig);
  // The models already wear the default pants, helmet and deck.
  const picked = {jacket:look.jacket};
  for (const part of ['pants','helmet','deck']) if (look[part] !== LOOKS[part][0]) picked[part] = look[part];
  return createBody(board,picked,weather);
}
// A sculpted rider frozen in a chairlift seat, for drawing many at once.
export function seatedRider(board,jacket,level) {
  const {rig,pose} = createRider(board,jacket,{simple:true}), body = dress(rig,board,{jacket});
  pose({sit:1});
  body.update(rig);
  return body.freeze(level);
}
