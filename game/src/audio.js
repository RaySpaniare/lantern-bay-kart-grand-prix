// All sound is synthesised with WebAudio: engine hum that tracks speed, item
// chimes, drift sparks, bumps and a little finish fanfare. No audio files.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
  }

  engine(speedPct, boosting) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedPct * 165 + (boosting ? 38 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(320 + speedPct * 900, t, 0.08);
    this.engineGain.gain.setTargetAtTime(speedPct > 0.02 ? 0.05 + speedPct * 0.05 : 0, t, 0.09);
  }

  tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  pickup() { this.tone(880, 0.12, 'triangle', 0.18); this.tone(1318, 0.16, 'triangle', 0.16, null, 0.07); }
  useItem() { this.tone(520, 0.18, 'square', 0.10, 1040); }
  boost() { this.tone(220, 0.45, 'sawtooth', 0.12, 880); }
  bump() { this.tone(120, 0.14, 'square', 0.16, 60); }
  spin() { this.tone(700, 0.5, 'triangle', 0.16, 180); }
  shieldPop() { this.tone(1400, 0.2, 'sine', 0.18, 500); }
  countBeep(final) { this.tone(final ? 1046 : 587, final ? 0.5 : 0.18, 'square', 0.14); }
  lap() { this.tone(784, 0.14, 'triangle', 0.16); this.tone(1046, 0.22, 'triangle', 0.16, null, 0.11); }
  fanfare() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.18, null, i * 0.16));
  }
}
