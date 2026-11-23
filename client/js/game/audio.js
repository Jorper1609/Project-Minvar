// MingoVerse — procedural audio engine (WebAudio). No external assets needed.
const ctx = new (window.AudioContext || window.webkitAudioContext)();

export const AudioFX = {
  engineNodes: null,
  ensure() { if (ctx.state === 'suspended') ctx.resume(); },

  startEngine(kind = 'car') {
    this.ensure();
    this.stopEngine();
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = kind === 'ship' ? 'sawtooth' : 'square';
    osc2.type = 'triangle';
    filter.type = 'lowpass'; filter.frequency.value = 600;
    gain.gain.value = 0.03;
    osc.connect(filter); osc2.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = 60; osc2.frequency.value = 30;
    osc.start(); osc2.start();
    this.engineNodes = { osc, osc2, gain, filter };
  },
  setEngine(speedRatio) {
    if (!this.engineNodes) return;
    const f = 50 + speedRatio * 240;
    this.engineNodes.osc.frequency.setTargetAtTime(f, ctx.currentTime, 0.05);
    this.engineNodes.osc2.frequency.setTargetAtTime(f / 2, ctx.currentTime, 0.05);
    this.engineNodes.filter.frequency.setTargetAtTime(400 + speedRatio * 2500, ctx.currentTime, 0.1);
  },
  stopEngine() {
    if (this.engineNodes) {
      try { this.engineNodes.osc.stop(); this.engineNodes.osc2.stop(); } catch (e) {}
      this.engineNodes = null;
    }
  },

  blip(freq = 880, dur = .12, type = 'sine', vol = .15) {
    this.ensure();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + dur);
  },

  checkpoint() { this.blip(1200, .1); this.blip(1600, .12); },
  crash() {
    this.ensure();
    const buf = ctx.createBuffer(1, ctx.sampleRate * .3, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain(); g.gain.value = .3;
    src.connect(g); g.connect(ctx.destination); src.start();
  },
  saberHum(on) {
    if (on && !this._hum) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 90; g.gain.value = .04;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 7;
      const lg = ctx.createGain(); lg.gain.value = 8;
      lfo.connect(lg); lg.connect(o.frequency);
      o.connect(g); g.connect(ctx.destination); o.start(); lfo.start();
      this._hum = { o, g, lfo };
    } else if (!on && this._hum) {
      try { this._hum.o.stop(); this._hum.lfo.stop(); } catch (e) {}
      this._hum = null;
    }
  },
  saberSwing() { this.blip(300, .25, 'sawtooth', .12); setTimeout(() => this.blip(500, .2, 'sawtooth', .1), 60); },
  shot() { this.blip(220 + Math.random() * 60, .08, 'square', .12); },
  ui() { this.blip(660, .06, 'sine', .06); },
};
