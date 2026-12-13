import * as THREE from './vendor/three.module.js';

const snow = 0xf2fbff, ice = 0xc3deef, steel = 0x455b70, iron = 0x203447;
const red = 0xf63724, timber = 0x874432, trim = 0x492c28;

// Each model is one batch. Unshared vertices give every facet a crisp normal.
function model(draw) {
  const positions = [], colors = [], paint = new THREE.Color();
  function tri(a, b, c, color) {
    positions.push(...a, ...b, ...c);
    paint.setHex(color);
    for (let i = 0; i < 3; i++) colors.push(paint.r, paint.g, paint.b);
  }
  function quad(a, b, c, d, color) {
    tri(a, b, c, color);
    tri(c, d, a, color);
  }
  // Rings wind clockwise when viewed from above.
  function band(low, high, color) {
    low.forEach((v, i) => {
      const j = (i + 1) % low.length;
      quad(v, high[i], high[j], low[j], Array.isArray(color) ? color[i % color.length] : color);
    });
  }
  function cap(rim, point, color, bottom = false) {
    rim.forEach((v, i) => {
      const w = rim[(i + 1) % rim.length];
      tri(point, bottom ? v : w, bottom ? w : v, Array.isArray(color) ? color[i % color.length] : color);
    });
  }
  function box(x, y, z, width, height, depth, color, roll = 0) {
    const c = Math.cos(roll), s = Math.sin(roll);
    const end = h => [[1,1], [-1,1], [-1,-1], [1,-1]].map(([u, v]) =>
      [x + c*u*width/2 - s*h, y + s*u*width/2 + c*h, z + v*depth/2]);
    const lo = end(-height/2), hi = end(height/2);
    band(lo, hi, color);
    quad(...lo, color);
    quad(...hi.reverse(), color);
  }
  draw({ tri, band, cap, box });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function ring(n, phase, point) {
  return Array.from({length: n}, (_, i) => {
    const a = phase + 2 * Math.PI * i / n;
    return point(Math.cos(a), Math.sin(a), i);
  });
}

function evergreen(fir) {
  const tiers = fir ? [1.43, 1.32, 1.13, .86, .59] : [1.56, 1.34, 1.09, .76];
  const needles = fir ? [0x104552, 0x215863] : [0x103749, 0x184c52];
  return model(({ band, cap }) => {
    const trunk = y => ring(5, 0, (x,z) => [.16*x, y, .16*z]);
    band(trunk(-.8), trunk(2.4), 0x59392c);
    tiers.forEach((radius, k) => {
      const top = k === tiers.length - 1;
      const n = (fir ? 10 : 12) - (top ? 2 : 0);
      const y = (fir ? .63 : .95) + k * (fir ? .99 : 1.32);
      const lean = .045 * k * (fir ? -1 : 1);
      const tips = ring(n, k * 1.67, (x,z,i) => {
        const r = radius * (i % 2 ? .72 : 1) * (.96 + .09 * Math.sin(i*7 + k*3));
        return [lean + r*x, y + (i % 2 ? .33 : 0) + .13 * Math.cos(i*5 + k), r*z];
      });
      const mantle = tips.map(([x, h, z], i) =>
        [x*.84, h + .27 + .12 * Math.sin(3*k + 2*i), z*.84]);
      cap(tips, [lean, y+.43, 0], 0x102d3a, true);
      band(tips, mantle, needles);
      cap(mantle, [lean, top ? 7.15 : y + 1.58 * radius + .46, 0],
        fir ? [ice, snow, 0xe7f4fb] : [0xcedeef, 0xe3f4fc, 0xb9d6e8]);
    });
  });
}

function boulder({ band, cap }) {
  const base = ring(8, .15, (x,z,i) => [x * (1.24 + .13*Math.sin(i*2)), -.72, z * 1.07]);
  const edge = base.map(([x,,z], i) => [x*1.04, .36 + .23*Math.cos(i*3), z]);
  const rim = edge.map(([x,y,z], i) => [x*.81 + .08, .68 + y*.45 + .22*Math.sin(i), z*.84]);
  const top = rim.map(([x,y,z]) => [x*.85, y+.19, z*.81]);
  band(base, edge, 0x394659);
  band(edge, rim, [0x68788b, 0x49586a, 0x536779]);
  band(rim, top, ice);
  cap(top, [.17, 1.38, -.2], snow);
}

function chalet({ box, tri }) {
  box(0, -.99, 0, 9.6, 4.4, 7.2, 0xb9a698);
  box(0, 2.71, 0, 9.6, 3, 7.2, timber);
  box(0, 1.22, 0, 9.88, .21, 7.43, trim);
  box(0, .45, 3.64, 1.54, 2.45, .16, trim);
  box(0, .37, 3.75, 1.25, 2.31, .11, timber);
  box(0, 1.06, 3.83, .91, .54, .08, 0xffc573);
  for (const side of [-1, 1]) {
    tri([-4.8*side, 4.19, 3.6*side], [4.8*side, 4.19, 3.6*side], [0, 6.59, 3.6*side], timber);
    const roll = -side * Math.atan(.5);
    box(2.72*side, 5.26, 0, 6.26, .3, 8.66, trim, roll);
    box(2.79*side, 5.55, 0, 6.5, .41, 8.78, snow, roll);
    for (const x of [-3.35, -1.12, 1.12, 3.35]) {
      box(x, 2.91, 3.65*side, 1.81, 1.54, .15, trim);
      box(x, 2.91, 3.74*side, 1.1, 1.28, .08, 0xffc573);
      box(x, 2.91, 3.8*side, .09, 1.35, .08, trim);
      box(x, 3.12, 3.8*side, 1.14, .09, .08, trim);
    }
    for (const z of [-2, 0, 2]) {
      box(4.85*side, 2.87, z, .15, 1.52, 1.32, trim);
      box(4.94*side, 2.87, z, .06, 1.24, 1.07, 0xffd484);
    }
  }
  box(0, 1.79, 4.12, 9.9, .18, 1.14, trim);
  box(0, 2.64, 4.6, 9.9, .16, .17, timber);
  box(0, 2.77, 4.6, 9.9, .12, .18, snow);
  for (let i = -10; i <= 10; i++) box(i*.48, 2.22, 4.6, .18, .85, .13, timber);
  box(-2.87, 5.99, -1.62, .83, 2.14, .83, 0x804632);
  box(-2.87, 7.11, -1.62, 1, .19, 1, trim);
  box(-2.87, 7.27, -1.62, 1.02, .17, 1.02, snow);
}

function gondola({ box, band, cap }) {
  const crossSection = [[1,.61], [.68,1], [-.68,1], [-1,.61], [-1,-.61], [-.68,-1], [.68,-1], [1,-.61]];
  const section = (y,r) => crossSection.map(([x,z]) => [1.22*r*x, y, 1.03*r*z]);
  let rim = section(-4, .76);
  cap(rim, [0,-4,0], iron, true);
  for (const [y,r,color] of [
    [-3.83,.9,iron], [-3.35,1,red], [-3.25,1.01,snow], [-3.09,1,red],
    [-2.08,.94,[0x497e98, 0x163951, 0x346686, 0x122b44]],
    [-1.89,.9,red], [-1.78,.74,iron],
  ]) {
    const next = section(y, r);
    band(rim, next, color);
    rim = next;
  }
  cap(rim, [0,-1.78,0], iron);
  for (const s of [-1, 1]) {
    box(s*1.18, -2.57, 0, .08, 1.03, .12, iron);
    box(0, -2.57, s, .1, 1.03, .1, iron);
  }
  box(0, -1.74, 0, .89, .22, .58, steel);
  box(.26, -.98, 0, .15, 1.51, .21, iron, -.36);
  box(.25, -.17, 0, .66, .18, .21, iron);
  box(0, -.03, 0, .24, .18, .72, steel);
}

function pylon({ box, band }) {
  const shaft = (y,r) => ring(8, .38, (x,z) => [x*r,y,z*r]);
  box(0, -1, 0, 1.65, 3, 1.65, 0x94a2a9);
  band(shaft(0,.61), shaft(10.49,.34), 0x74899a);
  box(0, 1.29, 0, 1.32, 1.63, 1.32, 0xff6224);
  box(0, 10.37, 0, 6.66, .42, .59, steel);
  box(0, 10.61, 0, 6.67, .1, .63, snow);
  for (const s of [-1, 1]) {
    box(1.34*s, 9.46, 0, 3.04, .22, .29, steel, .59*s);
    box(3*s, 10.66, 0, .42, .26, 3.84, steel);
    for (const z of [-1.57,-.6,.6,1.57]) box(3*s, 10.86, z, .25, .28, .43, iron);
  }
}

export function makeScenery() {
  return {
    pine: evergreen(false), fir: evergreen(true), rock: model(boulder),
    chalet: model(chalet), gondola: model(gondola), pylon: model(pylon),
  };
}
