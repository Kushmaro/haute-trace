// Frequencies in Hz. Short phrases leave the snow audible between gates.
const chimes = {
  click: [740], count: [523], start: [1047, 1568], gate: [880, 1319],
  trick: [659, 988, 1319], finish: [523, 659, 784, 1047, 1568],
};

// Fade each new band in over 6 m/s so speed changes never retrigger a cue.
function rush(speed, center) {
  const u = Math.max(0, Math.min(1, (speed - center + 3) / 6));
  return u * u * (3 - 2 * u);
}

export class MountainAudio {
  unlock() {
    if (!this.ctx) {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Audio) return;
      const ctx = this.ctx = new Audio();
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.6;
      this.master.connect(ctx.destination);

      this.voices = new Set();
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 7, ctx.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      this.pan = ctx.createStereoPanner();
      this.pan.connect(this.master);
      this.stagePan=ctx.createStereoPanner();
      this.stagePan.connect(this.master);
      this.wind = this.layer(this.master);
      this.gusts = [-0.75, 0.75].map(side => {
        const pan = ctx.createStereoPanner();
        pan.pan.value = side;
        pan.connect(this.master);
        return this.layer(pan);
      });
      this.snow = this.layer(this.pan);
      this.edge = this.layer(this.pan);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  mute(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(muted ? 0 : 0.6, t, 0.009);
    if (muted) {
      this.update({ active: false });
      for (const source of this.voices) source.stop(t + 0.04);
    }
  }

  layer(output) {
    const source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = this.noise;
    source.loop = true;
    filter.type = 'bandpass';
    filter.Q.value = 0.65;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(output);
    source.start(0, Math.random() * this.noise.duration);
    return { source, filter, gain: gain.gain, output };
  }

  update({ speed, turn = 0, air = 0, brake, board, active, ride, powder, party = 0, carve = false,
    grind = '', slide = 0, balance = 0, firm = 0, loose = 0,
    partyPan = 0, behind = 0, glance = 0,
    helmet = false, edge = turn, gait = '', stride = 0, cadence = 0, slip = 0, butter = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (!active || this.muted) {
      if (this.active) {
        for (const layer of [this.wind, ...this.gusts, this.snow, this.edge]) {
          layer.gain.setTargetAtTime(0, t, 0.03);
        }
        this.music?.gain.setTargetAtTime(0, t, 0.05);
      }
      this.active = false;
      this.peak = 0;
      this.stepSide = 0;
      return;
    }
    this.active = true;
    if(party || this.music)this.stagePan?.pan.setTargetAtTime(partyPan,t,.08);
    this.behind=behind;
    this.ride = ride;
    this.powder = powder;
    this.peak = air > 0 ? Math.max(this.peak || 0, air) : 0;
    const v = ride ? 6 : Math.min(40, Math.abs(speed));
    const fast = rush(v, 22), gale = rush(v, 28);
    const lift = Math.min(air, 1);
    const close = helmet && !ride;
    const lean = close ? Math.max(-1, Math.min(1, edge)) : 0;
    const gust = 0.57*Math.sin(t*2.7) + 0.28*Math.sin(t*5.9) + 0.15*Math.sin(t*9.1);
    this.wind.filter.frequency.setTargetAtTime(155 + 8*v + 68*gust, t, 0.16);
    this.wind.gain.setTargetAtTime((0.009*v + 0.06*fast) * (1 + 0.17*gust), t, 0.12);

    // Independent noise on each side widens as the slipstream gets louder.
    const hiss = 0.001*v + 0.085*fast + 0.075*gale + 0.04*lift +
      (close ? 0.024*rush(v, 13) + 0.036*lift : 0);
    for (let i = 0; i < 2; i++) {
      const layer = this.gusts[i];
      const pulse = gust*0.2 + (i ? 1 : -1)*(Math.sin(t*3.4)*0.12 + lean*0.16);
      layer.filter.frequency.setTargetAtTime(650 + 450*fast + 920*gale + 350*lift + 520*pulse, t, 0.08);
      layer.gain.setTargetAtTime(hiss * (1 + pulse), t, 0.07);
    }

    // The same contact layers change material as the base meets a rail or box.
    const contact = air > 0 || ride ? 0 : Math.min(1, v / 9);
    if (!contact) grind = '';
    // Alternate pole tips with the skating stride. The boarder's back boot
    // only touches down once per cycle, on the opposite beat when climbing.
    const side = close && contact && !grind && gait && stride > 0.25 ?
      (cadence < Math.PI ? 1 : -1) : 0;
    if (side && side !== this.stepSide && (!board || side === (gait === 'walk' ? -1 : 1))) {
      this.play(board ? 'boot' : 'pole', stride, this.gusts[board || side > 0 ? 1 : 0].output);
    }
    this.stepSide = side;
    const metal = grind === 'rail';
    if (grind !== (this.grind || '')) {
      this.grind = grind;
      this.snow.filter.Q.setTargetAtTime(metal ? 2.4 : 0.65, t, 0.012);
      this.edge.filter.Q.setTargetAtTime(metal ? 13 : grind ? 1.6 : 0.65, t, 0.012);
      if (grind) this.play(grind, contact);
    }
    if (grind) {
      // The steel tube rings above the scrape. A plastic top has a lower,
      // wider rasp. Loading an edge adds chatter as the rider tips off-centre.
      const load = Math.abs(balance), across = Math.abs(slide);
      const rattle = 1 + (0.08 + 0.17*load)*(Math.sin(t*68) + 0.55*Math.sin(t*103));
      this.snow.filter.frequency.setTargetAtTime((metal ? 440 : 240) + 17*v + 110*across, t, 0.022);
      this.edge.filter.frequency.setTargetAtTime((metal ? 1970 : 780) + 30*v + 320*across + 70*rattle, t, 0.018);
      this.snow.gain.setTargetAtTime(contact * (metal ? 0.32 : 0.19) * rattle, t, 0.012);
      this.edge.gain.setTargetAtTime(contact * (metal ? 0.37 : 0.09) * (1 + load + 0.35*across) * rattle, t, 0.012);
      this.pan.pan.setTargetAtTime(0.35*balance - 0.17*slide, t, 0.025);
      return this.party(party, t);
    }
    // Separate the broad wash of displaced snow from the sharper loaded edge.
    const skid=board?Math.min(1,Math.abs(slip)*1.6+.55*butter):0;
    const cut = Math.min(1, Math.abs(close ? lean : turn) + (brake ? 0.9 : 0) + skid*.55);
    // A carve is a clean, steady hiss; a skid chatters and scrapes higher.
    const chatter = carve ? 1 : 1 + cut * (0.1*Math.sin(t*47) + 0.08*Math.sin(t*71));
    const scrape = ((board ? 1050 : 1700) + 25*v + 950*cut) * (carve ? 0.72 : 1) * (1+.45*firm-.18*loose-.25*skid);
    this.snow.filter.frequency.setTargetAtTime((powder ? 370 : 610) + 14*v + 310*firm - 155*loose, t, 0.06);
    this.snow.gain.setTargetAtTime(contact * (0.07 + 0.17*cut) * (powder ? 1.4 : 1), t, 0.025);
    this.edge.filter.frequency.setTargetAtTime(scrape * (powder ? 0.62 : 1), t, 0.05);
    this.edge.gain.setTargetAtTime(contact * (0.045 + 0.21*cut) * chatter * (powder ? 0.38 : 1) * (carve ? 0.75 : 1), t, 0.018);
    // The loaded outside ski moves farther from the ears than a board edge.
    const across=close ? -lean * (board ? 0.32 : 0.68) : -turn * 0.52;
    const pan=across*Math.cos(glance)-.48*Math.sin(glance);
    this.pan.pan.setTargetAtTime(pan, t, 0.06);
    this.party(party, t);
  }

  // Distant terraces carry bass, then the melody and claps emerge up close.
  party(level, t) {
    if (!this.music) {
      if (level < 0.01) return;
      const gain = this.ctx.createGain(), muffle = this.ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.frequency.value = 900;
      gain.gain.value = 0;
      gain.connect(muffle).connect(this.stagePan||this.master);
      this.music = { gain: gain.gain, input: gain, muffle, next: Math.ceil(t * 2.1) / 2.1, step: 0 };
    }
    const m = this.music, beat = 60 / 126;
    m.gain.setTargetAtTime(level * 0.42, t, 0.25);
    m.muffle.frequency.setTargetAtTime((500 + 2200 * level)*(1-.42*this.behind), t, 0.25);
    if (level < 0.01) { m.next = t + beat; return; }
    const notes = [55, 43.65, 65.4, 49];
    // Resume on the current beat without replaying missed beats after a pause.
    const at = Math.max(m.next, t);
    if (at < t + 0.2) {
      const bar = Math.floor(m.step / 4) % notes.length;
      this.tone(m.input, 150, 42, 0.9, 0.24, at);
      this.tone(m.input, notes[bar], notes[bar], 0.22, beat * 0.45, at + beat / 2, 'sawtooth');
      this.hat(m.input, at + beat / 2);
      if(level>.18){
        const key=notes[bar], octave=key*(bar===1||bar===3?8:4);
        const tune=[1,1.5,2,1.5,1.25,1.5,2,1.25][m.step%8];
        const ring=(frequency,start)=>{
          const osc=this.ctx.createOscillator(),gain=this.ctx.createGain();
          osc.type='triangle';osc.frequency.value=frequency;
          gain.gain.setValueAtTime(.0001,start);
          gain.gain.linearRampToValueAtTime(.105,start+.018);
          gain.gain.exponentialRampToValueAtTime(.0001,start+.31);
          osc.connect(gain).connect(m.input);osc.start(start);osc.stop(start+.32);
        };
        ring(octave*tune,at+beat*.25);
        ring(octave*tune*1.5,at+beat*.75);
        if(m.step%2){
          const clap=this.ctx.createBufferSource(),band=this.ctx.createBiquadFilter(),amp=this.ctx.createGain();
          clap.buffer=this.noise;
          band.type='bandpass';band.frequency.value=1450;
          amp.gain.setValueAtTime(.4,at);
          amp.gain.exponentialRampToValueAtTime(.0001,at+.18);
          clap.connect(band).connect(amp).connect(m.input);
          clap.start(at,Math.random()*5);clap.stop(at+.2);
        }
      }
      m.next = at + beat;
      m.step++;
    }
  }

  tone(output, hz, end, volume, duration, at, type = 'sine') {
    const osc = this.ctx.createOscillator(), amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, at);
    osc.frequency.exponentialRampToValueAtTime(end, at + duration);
    amp.gain.setValueAtTime(volume, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(amp).connect(output);
    osc.start(at);
    osc.stop(at + duration);
  }

  hat(output, at) {
    const source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), amp = this.ctx.createGain();
    source.buffer = this.noise;
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    amp.gain.setValueAtTime(0.12, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    source.connect(filter).connect(amp).connect(output);
    source.start(at, Math.random() * 5);
    source.stop(at + 0.06);
  }

  play(name, strength, output = this.master) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const voice = (hz, end, volume, duration, delay = 0, noise = false) => {
      const t = now + delay;
      let source, gain, frequency;
      if (noise) {
        const layer = this.layer(output);
        ({ source, gain } = layer);
        frequency = layer.filter.frequency;
      } else {
        source = this.ctx.createOscillator();
        const amp = this.ctx.createGain();
        source.connect(amp).connect(output);
        frequency = source.frequency;
        gain = amp.gain;
        source.start(t);
      }
      frequency.setValueAtTime(hz, t);
      frequency.exponentialRampToValueAtTime(end, t + duration);
      gain.setValueAtTime(0, t);
      gain.linearRampToValueAtTime(volume, t + 0.008);
      gain.exponentialRampToValueAtTime(0.0001, t + duration);
      this.voices.add(source);
      source.onended = () => this.voices.delete(source);
      source.stop(t + duration);
    };
    if (name === 'pole' || name === 'boot') {
      const pole = name === 'pole';
      if (pole) voice(this.powder ? 1650 : 3150, 800, 0.13*strength, 0.043, 0, true);
      voice(this.powder ? 490 : 920, 160, (pole ? 0.16 : 0.29)*strength, pole ? 0.095 : 0.17, 0, true);
    }
    if (name === 'rail' || name === 'box') {
      const metal = name === 'rail', hit = strength ?? 1;
      voice(metal ? 570 : 245, metal ? 510 : 110, 0.1*hit, 0.11);
      voice(metal ? 3200 : 1400, 630, 0.36*hit, 0.09, 0, true);
      if (metal) voice(1620, 1580, 0.047*hit, 0.19);
    }
    if (name === 'jump') {
      voice(160, 83, 0.09, 0.08);
      voice(this.grind ? 2400 : 740, 180, 0.32, 0.13, 0, true);
      voice(1050, 3900, 0.19, 0.32, 0.018, true);
    }
    if (name === 'miss') voice(330, 165, 0.12, 0.26);
    // A hand bell on the fun course: a bright strike with inharmonic partials.
    if (name === 'bell') {
      voice(1180, 1172, 0.16, 1.2);
      voice(2950, 2935, 0.07, 0.8);
      voice(1785, 1780, 0.05, 1);
    }
    // The grip rolling over a tower's sheaves: a quick double clunk.
    if (name === 'tower') {
      voice(190, 85, 0.17, 0.08);
      voice(170, 80, 0.15, 0.08, 0.12);
      voice(900, 400, 0.05, 0.06, 0, true);
    }
    if ((name === 'land' && !this.ride) || name === 'crash') {
      const crash = name === 'crash';
      const impact = crash ? 1.45 : 0.32 + 0.83*(strength ?? Math.min(1, 0.34 + 0.2*(this.peak || 0)));
      voice(125, 43, 0.21*impact, 0.12 + 0.09*impact);
      voice(this.powder ? 490 : 740, 175, 0.38*impact, 0.28, 0, true);
      voice(crash ? 2900 : this.powder ? 1100 : 2100, 370, 0.39*impact, crash ? 1.25 : 0.2 + 0.27*impact, 0.012, true);
    }
    chimes[name]?.forEach((hz, i) => {
      const short = name === 'click' || name === 'count';
      voice(hz, hz, short ? 0.08 : 0.13, short ? 0.1 : 0.45, i * (name === 'finish' ? 0.13 : 0.075));
    });
  }
}
