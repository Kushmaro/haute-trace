import * as THREE from './vendor/three.module.js';

const navy = 0x12223c, ink = 0x071323, slate = 0x253c5b, white = 0xfffcf1;
const ice = 0xa2c8e3, cyan = 0x29cbd5, orange = 0xff5b22;
const up = new THREE.Vector3(0, 1, 0);

// Bake all the fabric panels and hard surfaces on one moving part into one draw.
function part(parent, material, draw) {
  const vertices = [], colors = [], tint = new THREE.Color();
  function face(color, a, b, c, d) {
    tint.set(color);
    for (const p of d ? [a, b, c, a, c, d] : [a, b, c]) {
      vertices.push(...p);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  // Each cross section gives height, radii, color above it and optional offsets.
  function loft(rows, sides = 10) {
    let last, shade;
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
  }
  draw(loft, face);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  parent.add(mesh);
  return mesh;
}

function deck(board, face) {
  const width = board ? .162 : .066;
  // Rocker at both ends, narrow waist, steel edges and a striped sintered base.
  const stations = [
    [-1, .10, .50, cyan], [-.965, .07, .88, cyan], [-.87, .025, 1, navy],
    [-.73, 0, .99, white], [-.66, 0, .96, navy], [-.60, 0, .94, orange],
    [-.51, 0, .91, navy], [0, 0, .82, slate], [.46, 0, .91, white],
    [.53, 0, .93, orange], [.67, 0, .98, navy], [.76, .01, 1, cyan],
    [.85, .045, .92, cyan], [.885, .066, .56]
  ];
  let l, r, a, b, color;
  for (const [z, y, ratio, paint] of stations) {
    const w = width * ratio, d = z * (board ? .89 : 1);
    const left = [-w, y + .032, d], right = [w, y + .032, d];
    const bottomL = [-w, y + .006, d], bottomR = [w, y + .006, d];
    if (l) {
      face(color, l, left, right, r);
      face(color === navy ? cyan : navy, a, b, bottomR, bottomL);
      face(ink, l, a, bottomL, left);
      face(ink, r, right, bottomR, b);
    } else face(ink, left, right, bottomR, bottomL);
    l = left; r = right; a = bottomL; b = bottomR; color = paint;
  }
  face(ink, l, a, b, r);
}

// Limb sections run from 0 to 1 along their local Y axis.
const direction = new THREE.Vector3();
function span(mesh, from, to) {
  direction.subVectors(to, from);
  mesh.position.copy(from);
  mesh.scale.y = direction.length();
  mesh.quaternion.setFromUnitVectors(up, direction.normalize());
}

export function createRider(board = false, jacket = 0xfa4124) {
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({vertexColors: true});
  const shell = new THREE.Color(jacket);
  const seam = shell.clone().multiplyScalar(.52);
  const make = (draw, parent = group) => part(parent, material, draw);

  const torso = make((loft, face) => {
    loft([[-.10,.202,.152,navy],[-.045,.22,.163,seam],[0,.226,.166,shell],
      [.19,.197,.15,shell],[.36,.243,.176,shell],[.46,.262,.153,navy],
      [.52,.212,.14,navy],[.565,.119,.099]]);
    loft([[.38,.118,.043,seam,0,.137],[.45,.177,.07,shell,0,.125],
      [.535,.175,.064,seam,0,.092],[.553,.125,.061,navy,0,.076]]);
    // White double summit on the back of the jacket.
    for (const x of [-.055,.042]) {
      face(white, [x-.071,.22,.149],[x-.027,.22,.155],[x+.024,.294,.16],[x,.335,.166]);
      face(white, [x,.335,.166],[x-.018,.299,.166],[x+.028,.22,.155],[x+.071,.22,.149]);
    }
    const zip = [[0,-.16],[.19,-.145],[.36,-.17],[.46,-.149],[.52,-.136]];
    for (let i = 1; i < zip.length; i++) {
      const [a,b] = zip[i-1], [c,d] = zip[i];
      face(navy,[-.008,a,b],[-.008,c,d],[.008,c,d],[.008,a,b]);
    }
    face(white,[-.13,.36,-.156],[-.091,.414,-.162],[-.052,.36,-.17]);
    loft([[.514,.124,.119,ink],[.63,.105,.102]]);
  });
  const head = make((loft, face) => {
    loft([[-.132,.085,.108,ink,0,-.013],[-.068,.14,.15,navy],[-.029,.16,.17,navy],
      [.03,.173,.185,white],[.088,.157,.165,white],[.14,.112,.128,white],[.165,.052,.065]], 12);
    loft([[-.047,.149,.174,ink],[.015,.169,.187]], 12);
    loft([[-.053,.105,.041,ink,0,-.13],[-.028,.137,.057,0xea431a,0,-.134],
      [.02,.143,.058,0xffad39,0,-.13],[.05,.134,.055,ink,0,-.125],
      [.059,.139,.04,0,0,-.124]]);
    for (const x of [-.148,.148]) {
      loft([[-.092,.024,.048,navy,x],[-.057,.032,.066,ink,x],[.012,.025,.059,navy,x]], 8);
    }
    for (const x of [-.055,.032]) {
      face(slate,[x,.054,.174],[x+.024,.054,.174],[x+.024,.086,.162],[x,.086,.162]);
    }
  }, torso);
  head.position.set(0,.686,-.035);

  const snowboard = board && make((_, face) => deck(true, face));
  const limbs = [-1, 1].map(side => {
    const gear = board ? snowboard : make((_, face) => deck(false, face));
    const boot = make(loft => {
      loft([[.031,.094,.199,ink],[.068,.092,.197,slate],[.116,.086,.177,navy],
        [.164,.081,.12,ink,0,.023],[.23,.085,.099,navy,0,.03]], 8);
      loft([[.138,.087,.13,ice],[.165,.092,.12,ink]], 8);
      loft([[.032,.073,.046,navy,0,.147],[.085,.08,.048,orange,0,.145],
        [.115,.068,.035,ink,0,.139],[board ? .237 : .142,.065,.028,navy,0,.132]], 8);
    }, gear);
    if (board) {
      boot.position.z = side * .29;
      boot.rotation.y = -Math.PI / 2 - side * .24;
    }
    const thigh = make(loft => loft([[-.16,.093,.092,navy],[.09,.117,.123,navy],
      [.63,.133,.137,navy],[1.04,.122,.125]]));
    const shin = make(loft => loft([[-.022,.113,.126,ink],[.083,.112,.125,navy],
      [.4,.107,.116,navy],[.74,.095,.105,slate],[1.08,.109,.114]]));
    const sleeve = make(loft => loft([[-.17,.071,.071,seam],[.09,.09,.093,shell],
      [.53,.095,.099,white],[.68,.1,.101,shell],[1,.107,.108,shell],[1.21,.066,.071]]));
    const glove = make(loft => loft([[-.28,.05,.058,ink],[-.14,.073,.075,navy],
      [.14,.071,.074,ink],[.25,.075,.078,shell],[.7,.09,.089,shell],[1.07,.086,.091]]));
    const pole = !board && make(loft => loft([[0,.008,.008,ink],[.043,.009,.009,ink],
      [.048,.044,.044,ink],[.063,.044,.044,ink],[.067,.012,.012,ice],
      [.56,.014,.014,orange],[.68,.015,.015,navy],[.91,.014,.014,ink],
      [.93,.024,.024,ink],[1.08,.024,.024]], 6));
    return {side, gear, thigh, shin, sleeve, glove, pole};
  });

  const ankle = new THREE.Vector3(), hip = new THREE.Vector3(), knee = new THREE.Vector3();
  const axis = new THREE.Vector3(), bend = new THREE.Vector3(), offset = new THREE.Vector3();
  const shoulder = new THREE.Vector3(), elbow = new THREE.Vector3(), hand = new THREE.Vector3();
  function pose({time = 0, turn = 0, tuck = 0, brake = 0, air = 0, grab = 0, crash = 0, speed = 0}) {
    const jump = Math.min(1, air * 2.5);
    const carve = Math.abs(turn), glide = Math.min(speed / 15, 1);
    const bounce = .009 * Math.sin(3 * time) + .014 * Math.sin(11 * time) * glide;
    const crouch = .205*tuck + .10*brake + .11*carve + .13*jump + .17*grab;
    const yaw = (board ? -.99 : 0) + turn*.26;
    const lean = -.38*turn + crash*1.52;
    const pitch = -.15 - .58*tuck - .28*grab - .1*glide;
    torso.position.set(turn*.335 - crash*.51, (board ? .938 : .985) - crouch*(1-crash) + bounce - crash*.55,
      .10 + .14*tuck + .065*brake + .09*grab);
    torso.rotation.set(pitch, yaw, lean, 'ZXY');
    head.rotation.set(-pitch*.7, -yaw*.86 - turn*.48, -lean*.34, 'YXZ');
    if (board) {
      snowboard.rotation.set(.16*grab, -.14 - .45*brake, -.22*turn);
      snowboard.position.y = .029*carve;
    }
    for (const {side: s, gear, thigh, shin, sleeve, glove, pole} of limbs) {
      if (board) {
        ankle.set(0,.175,s*.29).applyQuaternion(gear.quaternion).add(gear.position);
      } else {
        gear.position.set(s*(.19 + .094*brake + .23*crash), .016*carve, s*turn*.115);
        gear.rotation.set(.11*jump + .19*s*grab, s*(.025 + .245*brake + .42*crash), -.28*turn);
        ankle.set(0,.175,.026).applyQuaternion(gear.quaternion).add(gear.position);
      }
      // Two equal leg segments. Flex each knee toward its own boot's toe.
      hip.set(.109*s,0,0).applyQuaternion(torso.quaternion).add(torso.position);
      axis.subVectors(hip, ankle);
      const flex = Math.sqrt(Math.max(.004, .448**2 - axis.lengthSq()*.25));
      axis.normalize();
      bend.set(board ? 1 : .15*s + .26*turn, 0, board ? s*.48 : -1);
      bend.addScaledVector(axis,-bend.dot(axis)).normalize();
      knee.lerpVectors(hip, ankle, .5).addScaledVector(bend, flex);
      span(thigh, knee, hip);
      span(shin, ankle, knee);

      shoulder.set(.216*s,.437,0).applyQuaternion(torso.quaternion).add(torso.position);
      const spread = board ? .27 : .17 + jump*.10 - tuck*.075;
      const lift = .115*jump + .12*carve - s*.09*turn + .21*crash;
      elbow.set(s*spread,-.27 + lift,.092 + tuck*.13).applyAxisAngle(up,yaw).add(shoulder);
      hand.set(s*(board ? .205 : .049),-.082 + .16*tuck + lift,board ? -.19 : -.317)
        .applyAxisAngle(up,yaw).add(elbow);
      if (grab > 0 && s < 0) {
        hand.lerp(offset.set(-.12,.135,board ? -.22 : -.34),grab);
        offset.lerpVectors(shoulder, hand, .5);
        offset.x -= .147;
        elbow.lerp(offset, grab);
      }
      span(sleeve, elbow, shoulder);
      span(glove, hand, elbow);
      if (pole) {
        offset.set(.26*s, -Math.min(.95,hand.y-.03)*(1-.55*jump-.52*tuck), .73+.46*glide+.38*jump)
          .setLength(1.24);
        offset.y = Math.max(.02-hand.y,offset.y);
        span(pole,offset.add(hand),hand);
      }
    }
  }
  pose({});
  return {group, pose};
}
