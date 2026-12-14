export const trails = [
  { resort: 'Tignes', name: 'Double M', start: 'Grande Motte', end: 'Val Claret',
    length: 1920, grade: .31, level: 'Sport', color: '#ee4124', seed: 1 },
  { resort: 'Tignes', name: 'Génépy', start: 'Grande Motte', end: 'Val Claret',
    length: 1510, grade: .23, level: 'Cruise', color: '#146bcc', seed: 2 },
  { resort: 'Les Arcs', name: 'Aiguille Rouge', start: 'Aiguille Rouge', end: 'Villaroger',
    length: 2670, grade: .36, level: 'Expert', color: '#092749', seed: 3, forest: true },
  { resort: 'Les Arcs', name: 'Bois de l’Ours', start: 'Col des Frettes', end: 'Arc 2000',
    length: 1720, grade: .27, level: 'Sport', color: '#ee4124', seed: 4, forest: true }
];

export function randomSeed(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
}

export const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const { abs, sin, cos, exp } = Math;

export function makeCourse(index) {
  const trail = trails[index];
  const { seed, length, grade, forest, level } = trail;
  const rand = randomSeed(seed);
  const easy = level === 'Cruise', hard = level === 'Expert';
  const width = easy ? 21 : hard ? 14 : 17;
  const gateWidth = easy ? 7 : hard ? 4.5 : 5.6;
  const center = s => (forest ? -1 : 1) * (31*sin(s/(112 + seed*5)) + 11*sin(s/54 + seed) + 7*cos(s/88));
  const base = s => -s * grade + 2.4*sin(s/48 + seed) + .65*sin(s/17) + 4*sin(s/121);
  function ground(x,s) {
    const d = abs(x - center(s));
    const bank = Math.max(0, d - width);
    return base(s) + .24*sin(.29*x + .04*s) + .18*cos(.12*x - .07*s)
      + Math.min(bank/16,1) * (1.8 + 1.25*cos(s/15+x*.13) + .72*sin(x/5))
      + Math.min(60,Math.max(0,bank-19)) * (.34 + .22*sin(s/38 + x*.03) + .08*cos(x*.11));
  }

  const gates = [], ramps = [], objects = [];
  const interval = hard ? 65 : easy ? 85 : 74;
  for (let s = 48, n = 0; s < length - 48; s += interval, n++) {
    const offset = n === 0 ? 0 : (n%2 ? -1 : 1) * (easy ? 8 : hard ? 9 : 7) * (.52+rand()*.63);
    gates.push({s, x:center(s)+offset});
    if (n%4 === 1) {
      const lip = s+29;
      ramps.push({s:lip, x:center(lip) + offset*.3});
    }
  }

  for (let side of [-1,1]) {
    for (let s = -18; s < length+130; s += .8 + rand() * (forest ? 2 : 5)) {
      let d = width + 2 + rand()**1.5 * 60;
      const pine = forest ? .92 : .16 + .58*clamp(s/length,0,1);
      const kind = rand() < pine ? (rand()<.52 ? 'pine' : 'fir') : 'rock';
      const scale = .56 + rand() * (kind==='rock' ? Math.min(3,d*.055) : 1.15);
      objects.push({kind,x:center(s)+side*d,s,scale,rot:rand()*6.28});
    }
    for (let s = 120; s < length-70; s += 58 + rand()*60) {
      const kind = forest && rand()<.66 ? 'pine' : 'rock';
      objects.push({kind, x:center(s)+side*(width-.7-rand()*1.7), s, scale:.65+rand()*.4,rot:s});
    }
    for (let s = length-80; s<length+75; s+=19+rand()*12) {
      objects.push({kind:'chalet',x:center(s)+side*(width+6+rand()*9),s,scale:1,rot:rand()-.5});
    }
  }
  objects.sort((a,b)=>a.s-b.s);
  return {...trail, center, base, ground, width, gateWidth, gates, ramps, objects};
}

export function rampHeight(ramp,x,s) {
  if (!ramp || s < ramp.s-10 || s > ramp.s || abs(ramp.x-x)>4.4) return 0;
  return 1.9*((s-ramp.s+10)/10)**2;
}

export class RiderMotion {
  fall() {
    this.signal('crash','Wipeout');
    this.falls++;
    this.crash = 1;
    this.air = this.charge = this.streak = this.flip = this.spin = this.grab = 0;
    this.speed *= .3;
  }

  launch(v, height) {
    this.vy = v;
    this.air = height + .01;
    this.charge = this.airTime = this.grab = this.spin = this.flip = 0;
    this.signal('jump');
  }

  inAir(dt, keys, steer) {
    this.airTime += dt;
    this.air += this.vy*dt - 6*dt*dt;
    this.vy -= 12*dt;
    if (steer && this.previousTurn !== steer && !this.spin) this.spin = steer * .001;
    if (keys.flip && !this.flip) this.flip = keys.flip * .001;
    if (keys.grab) this.grab += dt;
    const advance = (x,rate) => Math.sign(x) * Math.min(1,abs(x) + rate*dt);
    this.spin = advance(this.spin,1.52);
    this.flip = advance(this.flip,1.26);
    if (this.air > 0) return;
    this.air = 0;
    if ([this.spin,this.flip].some(x => abs(x) > .035 && abs(x) < .89)) return this.fall();
    const tricks = [];
    if (abs(this.spin)>.89) tricks.push('360');
    if (abs(this.flip)>.89) tricks.push(this.flip>0 ? 'Backflip':'Frontflip');
    if (this.grab > .16) tricks.push(this.board?'Indy':'Safety');
    if (tricks.length) {
      const points = 150*tricks.length**2;
      this.score += points;
      this.signal('trick',tricks.join(' + ') + '  +' + points);
    } else this.signal('land');
    this.spin = this.flip = this.grab = 0;
  }
}

export class Run extends RiderMotion {
  constructor(course, board, signal = () => {}) {
    super();
    Object.assign(this,{course,board,signal, x:course.center(0),s:0,speed:5,turn:0,
      offset:0,yaw:Math.atan(course.center(1)-course.center(0)),air:0,vy:0,tuck:0,brake:false,time:0,charge:0,
      spin:0,flip:0,grab:0,crash:0,previousJump:false,previousTurn:0,immune:0,
      nextGate:0,nextRamp:0,firstObject:0,hits:0,streak:0,score:0,topSpeed:0,falls:0,finished:false});
  }

  recover() {
    this.offset = this.turn = this.air = this.flip = this.spin = this.grab = this.charge = 0;
    this.x = this.course.center(this.s);
    this.speed = 6;
    this.crash = 0;
    this.immune = 1.2;
    this.streak = 0;
  }

  step(dt,keys) {
    if (this.finished) return;
    const {course:c,board} = this;
    const steer = (this.crash ? 0 : keys.steer) || 0;
    this.time += dt;
    this.immune -= dt;
    if (this.crash) {
      this.crash = Math.max(0,this.crash-dt*.86);
      if (!this.crash) this.recover();
    } else if (this.air > 0) {
      this.inAir(dt,keys,steer);
    } else {
      this.turn += (steer - this.turn) * (1-exp(-dt*(board?5.6:8)));
      this.brake = !!keys.brake;
      this.tuck += ((keys.tuck && !keys.brake ? 1:0) - this.tuck)*(1-exp(-dt*5));
      if (this.speed<5) this.charge=0;
      else if (keys.jump) this.charge = Math.min(1,this.charge+dt*1.6);
      if (!keys.jump && this.previousJump && this.charge) this.launch(4.5+this.charge*3.1,0);
      const target = 20 + (c.grade-.23)*23 + this.tuck*10 - 4*abs(this.turn)
        - (abs(this.offset)>c.width ? 7:0) - (board ? .55:0);
      this.speed = this.brake ? Math.max(0,this.speed-dt*18) : this.speed+(target-this.speed)*(1-exp(-dt*.52));
    }
    this.previousJump = !!keys.jump;
    this.previousTurn = steer;
    this.topSpeed = Math.max(this.topSpeed,this.speed);
    const ds = this.speed * dt / Math.hypot(1,c.grade,this.turn*.72);
    this.s = Math.min(c.length,this.s+ds);
    this.offset += (this.turn * (board ? .87:.77) - Math.sign(this.offset)*Math.max(0,abs(this.offset)-c.width-10)*.13)*ds;
    this.x = c.center(this.s)+this.offset;
    const slope = (c.center(this.s+1)-c.center(this.s-1))/2;
    this.yaw = Math.atan(slope+this.turn*.76);
    const ramp = c.ramps[this.nextRamp];
    if (ramp && this.s >= ramp.s) {
      if (!this.air && !this.crash && abs(this.x-ramp.x)<4.4) this.launch(6+this.speed*.11,1.9);
      this.nextRamp++;
    }
    const gate = c.gates[this.nextGate];
    if (gate && this.s>=gate.s) {
      this.nextGate++;
      if (!this.crash && abs(gate.x-this.x) <= c.gateWidth) {
        this.hits++;
        const pts = 100*Math.min(5,++this.streak);
        this.score += pts;
        this.signal('gate','+'+pts);
      } else {
        this.streak=0;
        this.signal('miss','Missed gate');
      }
    }
    while (c.objects[this.firstObject]?.s < this.s-6) this.firstObject++;
    if (!this.crash && this.immune<=0 && abs(this.offset)>c.width-5) {
      for (let i=this.firstObject;i<c.objects.length && c.objects[i].s<this.s+6;i++) {
        const o = c.objects[i];
        if (o.kind==='rock' && this.air>o.scale*1.25) continue;
        const radius = o.kind==='chalet'?5:o.kind==='rock'?o.scale*1.02+.22:o.scale*.47+.3;
        if ((o.x-this.x)**2 + (o.s-this.s)**2 < radius**2) { this.fall(); break; }
      }
    }
    if (this.s===c.length) {
      this.finished=true;
      this.bonus=Math.max(0,Math.round((c.length/15-this.time)*25));
      this.score+=this.bonus;
      this.signal('finish');
    }
  }
}
