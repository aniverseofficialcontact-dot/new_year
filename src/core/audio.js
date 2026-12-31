// ─────────────────────────────────────────────────────────────────────────────
//  Background music. One piano track (public/audio/snowman-piano.mp3) is
//  fetched, decoded into an AudioBuffer and looped with an AudioBufferSourceNode
//  so the last bar rolls straight back into the first with no gap.  A few
//  synthesised firework thumps are layered on top with the Web Audio API.
// ─────────────────────────────────────────────────────────────────────────────

const MUSIC_FILE = './audio/snowman-piano.mp3';
const MASTER_LEVEL = 0.72;
const MUSIC_LEVEL = 0.9;

export class AmbientAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.started = false;
    this.wantMusic = false;
    this.source = null;
    this.sourceGain = null;
    this.musicBuffer = null;
    this.musicLoading = null;
    this.musicGain = null;
    this.master = null;
    this.lastBurst = 0;
    this.noiseBuffer = null;
    this.chapter = 0;

    // Start fetching the track immediately so the 6–7 MB file is already in
    // memory (and decoding finishes) by the time the cover is clicked and the
    // 3-second countdown is over.
    this.musicUrl = new URL(MUSIC_FILE, document.baseURI).href;
    this._raw = fetch(this.musicUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`music ${r.status}`))))
      .catch(() => null);

    // Leaving the tab (switching tabs, minimising, locking the phone, moving to
    // another app) freezes the render loop and stops the music; coming back
    // resumes the piano from where it left off.
    this._hideTimer = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._suspendForHiddenTab();
      else this._resumeFromHiddenTab();
    });
  }

  _suspendForHiddenTab() {
    if (!this.ctx || !this.started) return;
    window.clearTimeout(this._hideTimer);
    // quick fade so the cut is silent, then suspend the whole audio context
    if (this.enabled) this._fadeMaster(0.0001, 0.08);
    this._hideTimer = window.setTimeout(() => {
      if (!document.hidden || !this.ctx) return;
      if (this.ctx.state === 'running') {
        try {
          const p = this.ctx.suspend();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {
          /* already suspended or closed */
        }
      }
    }, 120);
  }

  _resumeFromHiddenTab() {
    window.clearTimeout(this._hideTimer);
    if (!this.ctx || !this.started || !this.enabled) return;
    const back = () => {
      if (document.hidden || !this.enabled || !this.ctx) return;
      this._fadeMaster(MASTER_LEVEL, 0.6);
    };
    if (this.ctx.state === 'suspended') {
      try {
        const p = this.ctx.resume();
        if (p && typeof p.then === 'function') p.then(back).catch(() => {});
        else back();
      } catch {
        /* ignore */
      }
    } else {
      back();
    }
  }

  _makeReverb(ctx, seconds = 3.4) {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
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
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.02;
    comp.release.value = 0.4;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // reverb send for the firework thumps
    this.reverb = this._makeReverb(ctx);
    this.reverbGain = ctx.createGain();
    this.reverbGain.gain.value = 0.55;
    this.reverb.connect(this.reverbGain);
    this.reverbGain.connect(this.master);

    // music bus
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = MUSIC_LEVEL;
    this.musicGain.connect(this.master);

    this.noiseBuffer = this._makeNoise(ctx, 4);

    // decoding can begin now that the context exists
    this._loadMusic();
  }

  _loadMusic() {
    if (!this.ctx) return null;
    if (this.musicLoading) return this.musicLoading;
    this.musicLoading = this._raw
      .then((raw) => {
        if (!raw || !this.ctx) return null;
        return new Promise((resolve) => {
          try {
            this.ctx.decodeAudioData(
              raw,
              (buf) => resolve(buf),
              () => resolve(null),
            );
          } catch {
            resolve(null);
          }
        });
      })
      .then((buf) => {
        this.musicBuffer = buf || null;
        if (this.musicBuffer && this.wantMusic && !this.source) this._startSource();
        return this.musicBuffer;
      });
    return this.musicLoading;
  }

  /** Start the piano track looping at sample accuracy. */
  _startSource() {
    const ctx = this.ctx;
    if (!ctx || !this.musicBuffer || this.source) return;
    const src = ctx.createBufferSource();
    src.buffer = this.musicBuffer;
    src.loop = true; // gapless: the buffer wraps at loopEnd with zero gap
    src.loopStart = 0;
    src.loopEnd = this.musicBuffer.duration;

    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(g);
    g.connect(this.musicGain);

    const now = ctx.currentTime;
    // tiny fade-in so the first note doesn't click
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(1, now + 0.12);
    try {
      src.start(now);
    } catch {
      return;
    }
    this.source = src;
    this.sourceGain = g;
  }

  _stopSource() {
    if (!this.source) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const old = this.source;
    const oldGain = this.sourceGain;
    this.source = null;
    this.sourceGain = null;
    try {
      oldGain.gain.cancelScheduledValues(now);
      oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
      oldGain.gain.linearRampToValueAtTime(0.0001, now + 0.12);
      old.stop(now + 0.14);
    } catch {
      /* already stopped */
    }
  }

  _fadeMaster(to, seconds) {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.linearRampToValueAtTime(to, now + seconds);
  }

  start() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.started) {
      this._fadeMaster(MASTER_LEVEL, 1.0);
      return;
    }
    this.started = true;
    this.wantMusic = true;
    // ease the piano in as the film starts rolling
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(0.0001, now);
    this.master.gain.linearRampToValueAtTime(MASTER_LEVEL, now + 2.2);
    this._loadMusic();
    if (this.musicBuffer) this._startSource();
  }

  /** Begin the music again from the top (used when the film is replayed). */
  restart() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.started = true;
    this.wantMusic = true;
    this._fadeMaster(MASTER_LEVEL, 1.4);
    this._stopSource();
    if (this.musicBuffer) this._startSource();
    else this._loadMusic();
  }

  stop() {
    this._fadeMaster(0.0001, 0.6);
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) {
      this.stop();
      return;
    }
    if (!this.ctx) this.init(); // prepare the context + decode; playback waits for start()
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    if (this.started) this._fadeMaster(MASTER_LEVEL, 1.0);
  }

  setChapter(i) {
    this.chapter = Math.max(0, i | 0);
  }

  /** Soft, distant firework thump layered over the music. */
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
