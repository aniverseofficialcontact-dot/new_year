// ─────────────────────────────────────────────────────────────────────────────
//  A tiny generative score. No audio files: warm pads, glassy chimes and soft
//  firework booms are synthesised with the Web Audio API, so the whole
//  experience still weighs only a few hundred kilobytes.
// ─────────────────────────────────────────────────────────────────────────────

const CHORDS = [
  [50, 57, 64, 66, 69], // Dadd9
  [47, 54, 57, 62, 66], // Bm9
  [43, 50, 54, 59, 62], // Gmaj7
  [45, 52, 54, 59, 61], // A6/9
  [42, 49, 52, 57, 61], // F#m7
  [40, 47, 50, 54, 55], // Em9
  [38, 45, 50, 54, 57, 61], // Dmaj9 (home)
];

const PENTATONIC = [74, 76, 78, 81, 83, 86, 88, 90, 93];
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class AmbientAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.started = false;
    this.chapter = 0;
    this.voices = [];
    this.timers = [];
    this.noiseBuffer = null;
    this.lastBurst = 0;
  }

  _makeReverb(ctx, seconds = 3.4) {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // decaying stereo noise with a soft bloom at the start
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (0.4 + 0.6 * Math.min(1, t * 18));
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = buf;
    return conv;
  }

  _makeNoise(ctx, seconds = 1.5) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      this.enabled = false;
      return;
    }
    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.02;
    comp.release.value = 0.4;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // reverb send
    this.reverb = this._makeReverb(ctx);
    this.reverbGain = ctx.createGain();
    this.reverbGain.gain.value = 0.55;
    this.reverb.connect(this.reverbGain);
    this.reverbGain.connect(this.master);

    // pads
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 760;
    this.padFilter.Q.value = 0.6;
    this.padBus = ctx.createGain();
    this.padBus.gain.value = 1;
    this.padBus.connect(this.padFilter);
    this.padFilter.connect(this.master);
    this.padFilter.connect(this.reverb);

    // air / wind bed
    this.noiseBuffer = this._makeNoise(ctx, 4);
    this.air = ctx.createBufferSource();
    this.air.buffer = this.noiseBuffer;
    this.air.loop = true;
    this.airFilter = ctx.createBiquadFilter();
    this.airFilter.type = 'bandpass';
    this.airFilter.frequency.value = 520;
    this.airFilter.Q.value = 0.5;
    this.airGain = ctx.createGain();
    this.airGain.gain.value = 0.035;
    this.air.connect(this.airFilter);
    this.airFilter.connect(this.airGain);
    this.airGain.connect(this.master);
    this.airGain.connect(this.reverb);
    this.air.start();

    // slow filter LFO
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 0.045;
    this.lfoGain = ctx.createGain();
    this.lfoGain.gain.value = 150;
    this.lfo.connect(this.lfoGain);
    this.lfoGain.connect(this.padFilter.frequency);
    this.lfo.start();

    this._scheduleChimes();
    this._scheduleChordDrift();
  }

  _scheduleChimes() {
    const tick = () => {
      if (!this.ctx || !this.enabled) {
        const id = window.setTimeout(tick, 2500);
        this.timers.push(id);
        return;
      }
      if (this.ctx.state === 'running') this.chime();
      const id = window.setTimeout(tick, 2200 + Math.random() * 4200);
      this.timers.push(id);
    };
    const id = window.setTimeout(tick, 2800);
    this.timers.push(id);
  }

  _scheduleChordDrift() {
    // Hold each chord for a while so chapters feel unhurried; if a chapter
    // change arrives, setChapter() overrides this.
    const tick = () => {
      const id = window.setTimeout(tick, 22000);
      this.timers.push(id);
    };
    this.timers.push(window.setTimeout(tick, 22000));
  }

  chime(forceNote = null) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const note = forceNote ?? PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];
    const freqs = [midi(note), midi(note) * 1.5, midi(note) * 2.01];
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.2 - 0.6;
    const out = pan || ctx.createGain();
    if (pan) pan.connect(ctx.destination === out ? out : this.master);
    if (pan) pan.connect(this.reverb);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.035, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);
    g.connect(out);

    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const vg = ctx.createGain();
      vg.gain.value = [1, 0.22, 0.12][i];
      o.connect(vg);
      vg.connect(g);
      o.start(now);
      o.stop(now + 3.0);
    });
  }

  _fadeVoices(voices, target, seconds, thenStop = false) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (const v of voices) {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(Math.max(0.0001, v.gain.gain.value), now);
      v.gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
      for (const o of v.oscs) {
        try {
          o.stop(now + seconds + 0.1);
        } catch {
          /* already stopped */
        }
      }
    }
  }

  _playChord(notes, fadeIn = 3.5) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const old = this.voices;
    this._fadeVoices(old, 0, Math.min(2.8, fadeIn));
    this.voices = [];

    const detunes = [-5, 6];
    notes.forEach((n, idx) => {
      for (let k = 0; k < 2; k++) {
        const o = ctx.createOscillator();
        o.type = k === 0 ? 'sine' : 'triangle';
        o.frequency.value = midi(n);
        o.detune.value = detunes[k] + (Math.random() - 0.5) * 3;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        const peak = (k === 0 ? 0.028 : 0.012) * (idx === 0 ? 1.15 : 1.0);
        g.gain.exponentialRampToValueAtTime(peak, now + fadeIn * (0.6 + idx * 0.08));
        o.connect(g);
        g.connect(this.padBus);
        o.start(now);
        this.voices.push({ gain: g, oscs: [o], note: n });
      }
    });
    // sub root
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = midi(notes[0] - 12);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.exponentialRampToValueAtTime(0.03, now + fadeIn);
    sub.connect(sg);
    sg.connect(this.padBus);
    sub.start(now);
    this.voices.push({ gain: sg, oscs: [sub], note: notes[0] - 12 });
  }

  start() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (!this.started) {
      this.started = true;
      this._playChord(CHORDS[0], 4.5);
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(0, now);
      this.master.gain.linearRampToValueAtTime(0.72, now + 4.0);
    }
  }

  stop() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0, now + 0.6);
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) {
      this.stop();
      return;
    }
    if (!this.ctx) {
      this.init();
      this.start();
    } else {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
      this.master.gain.linearRampToValueAtTime(0.72, now + 1.2);
    }
  }

  setChapter(index) {
    const i = Math.max(0, Math.min(CHORDS.length - 1, index));
    if (i === this.chapter) return;
    this.chapter = i;
    if (!this.ctx || !this.started || !this.enabled) return;
    this._playChord(CHORDS[i], 3.6);
    // adjust the pad brightness per chapter
    const now = this.ctx.currentTime;
    const target = [720, 900, 640, 780, 860, 1000, 700][i];
    this.padFilter.frequency.cancelScheduledValues(now);
    this.padFilter.frequency.setValueAtTime(this.padFilter.frequency.value, now);
    this.padFilter.frequency.linearRampToValueAtTime(target, now + 4.0);
    if (i === 5) {
      // a little sparkle when the fireworks begin
      this.chime(86);
      setTimeout(() => this.chime(90), 380);
      setTimeout(() => this.chime(93), 900);
    }
  }

  /** Soft, distant firework thump. */
  burst(power = 1) {
    if (!this.ctx || !this.started || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBurst < 0.14) return;
    this.lastBurst = now;
    const ctx = this.ctx;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.55 + Math.random() * 0.25;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320 + Math.random() * 160, now);
    lp.frequency.exponentialRampToValueAtTime(90, now + 0.9);
    const g = ctx.createGain();
    const peak = 0.085 * Math.min(1.3, power);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    g.connect(this.reverb);
    src.start(now, Math.random() * 1.5, 1.3);

    // low boom
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(68 + Math.random() * 18, now);
    o.frequency.exponentialRampToValueAtTime(38, now + 0.5);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.exponentialRampToValueAtTime(0.12 * Math.min(1.2, power), now + 0.015);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
    o.connect(og);
    og.connect(this.master);
    o.start(now);
    o.stop(now + 0.8);
  }
}
