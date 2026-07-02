// Procedural audio: synthesized SFX, ambient jungle, generative music. No files needed.
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
  }

  // must be called from a user gesture
  start() {
    if (this.started) return;
    this.started = true;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this._ambient();
    this._music();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  _now() { return this.ctx.currentTime; }

  _blip(freq, dur = 0.15, type = 'square', vol = 0.2, slide = 0, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this._now() + delay;
    const o = this.ctx.createOscillator();
    const gn = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(gn); gn.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  _noise(dur = 0.2, vol = 0.2, freq = 1200, q = 1, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this._now() + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const gn = this.ctx.createGain();
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(gn); gn.connect(this.master);
    src.start(t);
  }

  play(name) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'shoot': this._blip(520, 0.09, 'square', 0.10, -260); this._noise(0.05, 0.05, 2400); break;
      case 'shootFast': this._blip(620, 0.06, 'square', 0.08, -300); break;
      case 'hit': this._blip(190, 0.08, 'triangle', 0.16, -60); this._noise(0.05, 0.08, 900); break;
      case 'crit': this._blip(300, 0.12, 'sawtooth', 0.16, 220); this._noise(0.08, 0.1, 1800); break;
      case 'explode': this._noise(0.5, 0.35, 240, 0.6); this._blip(70, 0.4, 'sine', 0.3, -30); break;
      case 'hurt': this._blip(160, 0.2, 'sawtooth', 0.18, -70); break;
      case 'jump': this._blip(300, 0.14, 'sine', 0.12, 200); break;
      case 'jump2': this._blip(400, 0.14, 'sine', 0.12, 260); break;
      case 'land': this._noise(0.1, 0.1, 400); break;
      case 'levelup': [523, 659, 784, 1047].forEach((f, i) => this._blip(f, 0.28, 'triangle', 0.14, 0, i * 0.09)); break;
      case 'unlock': [392, 523, 659].forEach((f, i) => this._blip(f, 0.2, 'triangle', 0.13, 0, i * 0.07)); break;
      case 'pickup': this._blip(880, 0.12, 'sine', 0.1, 160); break;
      case 'quest': [440, 554, 659, 880].forEach((f, i) => this._blip(f, 0.22, 'sine', 0.11, 0, i * 0.08)); break;
      case 'swing': this._noise(0.25, 0.12, 800, 2); this._blip(220, 0.2, 'sine', 0.08, 300); break;
      case 'swingRelease': this._noise(0.2, 0.1, 1400, 2); break;
      case 'roar': this._blip(90, 0.5, 'sawtooth', 0.28, 40); this._noise(0.45, 0.2, 300, 0.8); break;
      case 'frenzy': [220, 330, 440].forEach((f, i) => this._blip(f, 0.18, 'sawtooth', 0.12, 100, i * 0.06)); break;
      case 'dash': this._noise(0.18, 0.14, 2000, 1.5); break;
      case 'roll': this._noise(0.22, 0.1, 600, 1); break;
      case 'slam': this._blip(60, 0.4, 'sine', 0.35, -20); this._noise(0.3, 0.25, 200, 0.7); break;
      case 'poundStart': this._blip(500, 0.15, 'sine', 0.1, -350); break;
      case 'shield': this._blip(660, 0.35, 'sine', 0.12, 120); break;
      case 'shieldHit': this._blip(880, 0.1, 'sine', 0.12, -200); break;
      case 'spit': this._blip(340, 0.12, 'sine', 0.1, -180); break;
      case 'hiss': this._noise(0.4, 0.12, 4500, 1.2); break;
      case 'croak': this._blip(130, 0.18, 'sawtooth', 0.15, -40); this._blip(110, 0.16, 'sawtooth', 0.12, -30, 0.14); break;
      case 'snakeDeath': this._noise(0.5, 0.14, 3500, 1); this._blip(200, 0.4, 'sawtooth', 0.1, -140); break;
      case 'frogDeath': this._blip(140, 0.3, 'sawtooth', 0.16, -90); break;
      case 'talk': this._blip(500 + Math.random() * 200, 0.05, 'square', 0.05); break;
      case 'cutscene': this._blip(262, 0.6, 'sine', 0.08, 60); break;
      case 'bossMusic': this._blip(65, 1.2, 'sawtooth', 0.2, 10); [98, 131, 196].forEach((f, i) => this._blip(f, 0.7, 'triangle', 0.12, 0, 0.3 + i * 0.25)); break;
      case 'golden': [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this._blip(f, 0.5, 'triangle', 0.12, 0, i * 0.12)); break;
      case 'lob': this._blip(240, 0.2, 'sine', 0.12, -120); break;
      case 'throw': this._noise(0.15, 0.1, 1600, 2); break;
      case 'deny': this._blip(180, 0.15, 'square', 0.1, -60); break;
    }
  }

  _ambient() {
    // wind bed
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 320;
    const gn = this.ctx.createGain(); gn.gain.value = 0.03;
    src.connect(f); f.connect(gn); gn.connect(this.master);
    src.start();
    // birds
    const chirp = () => {
      if (!this.muted && Math.random() < 0.85) {
        const base = 1800 + Math.random() * 1600;
        const n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) this._blip(base + Math.random() * 300, 0.07, 'sine', 0.028, 200, i * 0.09);
      }
      setTimeout(chirp, 2200 + Math.random() * 5200);
    };
    setTimeout(chirp, 1500);
  }

  // tuned membrane drum: pitch-dropping sine + attack click
  _drum(freq, dur = 0.3, vol = 0.2, at = 0) {
    if (!this.ctx || this.muted) return;
    const t = at || this._now();
    const o = this.ctx.createOscillator();
    const gn = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.45), t + dur * 0.8);
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(gn); gn.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  _noiseAt(t, dur, vol, freq, q = 1.5) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const gn = this.ctx.createGain();
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(gn); gn.connect(this.master);
    src.start(t);
  }

  _pluckAt(t, freq, dur = 0.4, vol = 0.06, type = 'triangle') {
    const o = this.ctx.createOscillator();
    const gn = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(gn); gn.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  _music() {
    // Jungle groove: djembe + congas + shaker with swing, log-drum riffs, flute calls.
    // Lookahead scheduler keeps timing tight against the audio clock.
    const bpm = 108;
    const step16 = 60 / bpm / 4;
    const swing = step16 * 0.16;
    // A-minor pentatonic riffs, log-drum style (call & response, one per 2 bars)
    const RIFFS = [
      [[0, 220], [2, 262], [4, 330], [7, 294], [8, 220], [12, 330], [14, 392]],
      [[0, 330], [3, 294], [6, 262], [8, 220], [11, 262], [12, 330]],
      [[0, 440], [2, 392], [4, 330], [8, 294], [10, 262], [12, 220], [14, 262]],
      [[0, 220], [4, 220], [6, 330], [8, 392], [12, 440], [14, 392]],
    ];
    let step = 0;
    let nextT = this.ctx.currentTime + 0.1;
    let riff = RIFFS[0];
    this._musicTimer = setInterval(() => {
      if (!this.ctx) return;
      while (nextT < this.ctx.currentTime + 0.25) {
        const t16 = step % 16;
        const bar = Math.floor(step / 16);
        const t = nextT + (t16 % 2 === 1 ? swing : 0);
        if (!this.muted) {
          // djembe bass on the one, ghost on the offbeat
          if (t16 === 0) this._drum(58, 0.5, 0.22, t);
          if (t16 === 10) this._drum(58, 0.4, 0.15, t);
          // congas
          if (t16 === 4 || t16 === 12) this._drum(150, 0.18, 0.13, t);
          if (t16 === 7 || t16 === 15) this._drum(210, 0.12, 0.1, t);
          if (t16 === 2 && bar % 2 === 1) this._drum(180, 0.12, 0.08, t);
          // shaker 8ths + ghost 16ths
          if (t16 % 4 === 0) this._noiseAt(t, 0.05, 0.035, 6500, 2);
          else if (t16 % 2 === 0) this._noiseAt(t, 0.04, 0.02, 7000, 2);
          // log-drum riff (every other bar answers)
          if (t16 === 0 && bar % 2 === 0) riff = RIFFS[Math.floor(Math.random() * RIFFS.length)];
          for (const [s, f] of riff) {
            if (s === t16 && (bar % 2 === 0 || Math.random() < 0.6)) {
              this._pluckAt(t, f, 0.5, 0.055);
              this._pluckAt(t, f / 2, 0.7, 0.03, 'sine');
            }
          }
          // rare distant flute call
          if (t16 === 0 && bar % 8 === 5) {
            const f = [523, 587, 659][Math.floor(Math.random() * 3)];
            this._pluckAt(t, f, 1.6, 0.028, 'sine');
            this._pluckAt(t + 0.5, f * 1.19, 1.1, 0.022, 'sine');
          }
        }
        nextT += step16;
        step++;
      }
    }, 90);
  }
}
