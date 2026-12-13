// Frequencies in Hz. Short phrases leave the snow audible between gates.
const chimes = {
  click: [740], count: [523], start: [1047, 1568], gate: [880, 1319],
  trick: [659, 988, 1319], finish: [523, 659, 784, 1047, 1568],
};

export class MountainAudio {
  unlock() {
    if (!this.ctx) {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Audio) return;
      const ctx = this.ctx = new Audio();
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.6;
      this.master.connect(ctx.destination);

      this.noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      this.pan = ctx.createStereoPanner();
      this.pan.connect(this.master);
      this.wind = this.layer(this.master);
      this.edge = this.layer(this.pan);
      const gust = ctx.createOscillator(), depth = ctx.createGain();
      gust.frequency.value = 0.34;
      depth.gain.value = 95;
      gust.connect(depth).connect(this.wind.filter.frequency);
      gust.start();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  mute(muted) {
    this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.6, this.ctx.currentTime, 0.015);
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
    return { source, filter, gain: gain.gain };
  }

  update({ speed, turn = 0, air, brake, board, active }) {
    if (!this.ctx) return;
    if (!active && !this.active) return;
    this.active = active;
    const t = this.ctx.currentTime;
    const v = active ? Math.min(1, Math.abs(speed) / 40) : 0;
    const cut = Math.abs(turn) + (brake ? 0.8 : 0);
    const pressure = air > 0 ? 0 : Math.min(1, v * 3) * (0.055 + cut * 0.15);
    this.wind.filter.frequency.setTargetAtTime(240 + v * 580, t, 0.25);
    this.wind.gain.setTargetAtTime(v * 0.34, t, active ? 0.14 : 0.04);
    this.edge.filter.frequency.setTargetAtTime((board ? 970 : 1450) + v * 850 + cut * 700, t, 0.09);
    this.edge.gain.setTargetAtTime(pressure, t, 0.04);
    this.pan.pan.setTargetAtTime(-turn * 0.4, t, 0.08);
  }

  play(name) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const voice = (hz, end, volume, duration, delay = 0, noise = false) => {
      const t = now + delay;
      let source, gain, frequency;
      if (noise) {
        const layer = this.layer(this.master);
        ({ source, gain } = layer);
        frequency = layer.filter.frequency;
      } else {
        source = this.ctx.createOscillator();
        const amp = this.ctx.createGain();
        source.connect(amp).connect(this.master);
        frequency = source.frequency;
        gain = amp.gain;
        source.start(t);
      }
      frequency.setValueAtTime(hz, t);
      frequency.exponentialRampToValueAtTime(end, t + duration);
      gain.setValueAtTime(0, t);
      gain.linearRampToValueAtTime(volume, t + 0.008);
      gain.exponentialRampToValueAtTime(0.0001, t + duration);
      source.stop(t + duration);
    };
    if (name === 'jump') voice(950, 4100, 0.32, 0.32, 0, true);
    if (name === 'miss') voice(330, 165, 0.12, 0.26);
    if (name === 'land' || name === 'crash') {
      const crash = name === 'crash';
      voice(125, 43, crash ? 0.35 : 0.19, 0.22);
      voice(crash ? 2600 : 1650, 300, crash ? 0.7 : 0.43, crash ? 1.25 : 0.36, 0, true);
    }
    chimes[name]?.forEach((hz, i) => {
      const short = name === 'click' || name === 'count';
      voice(hz, hz, short ? 0.08 : 0.13, short ? 0.1 : 0.45, i * (name === 'finish' ? 0.13 : 0.075));
    });
  }
}
