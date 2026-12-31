import * as THREE from 'three';
import { clamp, damp, isLowPower, smoothstep } from './utils.js';
import { PostFX } from './postfx.js';
import { nightEnvironment } from './pbr.js';
import { HeartScene } from '../scenes/HeartScene.js';
import { GardenScene } from '../scenes/GardenScene.js';
import { BlueFlowerScene } from '../scenes/BlueFlowerScene.js';
import { LakeScene } from '../scenes/LakeScene.js';

const SCENE_ORDER = ['heart', 'garden', 'blue', 'lake'];

/**
 * Stage owns the renderer, the film clock and the four worlds.
 *
 * Before the film starts it quietly screens the heart like a poster. Once
 * `startFilm()` is called the clock runs by itself from 0 to `duration`; each
 * world is fed a local 0–1 progress and a cross-dissolve weight, so the whole
 * piece plays like one long take with lap-dissolves between worlds. When the
 * clock reaches the end the phase becomes 'ended' and the lake keeps living
 * behind the closing card until the film is replayed.
 */
export class Stage {
  constructor(canvas, { worlds, duration, onFrame, onEnd, onBurst }) {
    this.canvas = canvas;
    this.worlds = worlds;
    this.duration = duration;
    this.onFrame = onFrame;
    this.onEnd = onEnd;
    this.onBurst = onBurst;

    this.lowPower = isLowPower();
    this.reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.dprCap = this.lowPower ? 1.4 : 1.8;
    this.quality = 1;
    this.dpr = 1;
    this.cssW = window.innerWidth;
    this.cssH = window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
      preserveDrawingBuffer: false,
    });
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x04030a, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    // soft shadows for the physically-based lily pads / lotus buds
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // procedural HDRI-style sky, prefiltered once for every PBR material
    this.envMap = nightEnvironment(this.renderer);

    const aspect = this.cssW / this.cssH;
    this.scenes = {
      heart: new HeartScene({ aspect, lowPower: this.lowPower }),
      garden: new GardenScene({ aspect, lowPower: this.lowPower, envMap: this.envMap }),
      blue: new BlueFlowerScene({ aspect, lowPower: this.lowPower, envMap: this.envMap }),
      lake: new LakeScene({ aspect, lowPower: this.lowPower, envMap: this.envMap }),
    };
    if (this.scenes.lake) this.scenes.lake.audioBurst = onBurst || null;

    // finishing pass: emissive bloom, colour grading, vignette and grain
    this.postfx = new PostFX(this.renderer, { lowPower: this.lowPower });
    this.postfx.resize(this.cssW, this.cssH, this.dpr);

    // intro → film → ended
    this.phase = 'intro';
    this.filmTime = 0;
    this.paused = false;
    /** visual clock: only advances while the film is not paused */
    this.worldTime = 0;
    this.lastNow = performance.now();
    this._endedNotified = false;

    this.pointerRaw = { x: 0, y: 0 };
    this.pointer = { x: 0, y: 0 };
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.qualityCooldown = 4.5;
    this.running = true;

    this._onResize = () => this.resize();
    this._onPointerMove = (e) => {
      if (e.pointerType === 'touch') return;
      this.pointerRaw.x = (e.clientX / this.cssW) * 2 - 1;
      this.pointerRaw.y = -((e.clientY / this.cssH) * 2 - 1);
    };
    this._onPointerLeave = () => {
      this.pointerRaw.x = 0;
      this.pointerRaw.y = 0;
    };
    window.addEventListener('resize', this._onResize, { passive: true });
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    document.addEventListener('pointerleave', this._onPointerLeave, { passive: true });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', this._onResize, { passive: true });

    this.resize();
    this._tick = this.tick.bind(this);
    this.raf = requestAnimationFrame(this._tick);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.cssW = w;
    this.cssH = h;
    const aspect = w / h;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.dprCap) * this.quality;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    for (const name of SCENE_ORDER) {
      const s = this.scenes[name];
      s.resize(aspect, this.dpr, w, h);
    }
    if (this.postfx) this.postfx.resize(w, h, this.dpr);
    this.pointerRaw.x = 0;
    this.pointerRaw.y = 0;
  }

  applyQuality(q) {
    this.quality = q;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.dprCap) * this.quality;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.cssW, this.cssH, false);
    for (const name of SCENE_ORDER) {
      const s = this.scenes[name];
      if (s.resize) s.resize(this.cssW / this.cssH, this.dpr, this.cssW, this.cssH);
    }
    if (this.postfx) this.postfx.resize(this.cssW, this.cssH, this.dpr);
  }

  /** Which worlds are on screen at film time `t`, with their weight and local progress. */
  sceneStateAt(t) {
    if (this.phase === 'intro') {
      return [{ name: 'heart', weight: 1, u: 0.02, scene: this.scenes.heart }];
    }
    const out = [];
    for (const w of this.worlds) {
      let weight = 1;
      if (w.fadeIn > 0) weight *= smoothstep(w.start, w.start + w.fadeIn, t);
      if (w.fadeOut > 0) weight *= 1 - smoothstep(w.end - w.fadeOut, w.end, t);
      if (weight > 0.001) {
        const u = clamp((t - w.start) / Math.max(0.001, w.end - w.start), 0, 1);
        out.push({ name: w.name, weight, u, scene: this.scenes[w.name] });
      }
    }
    return out;
  }

  /** Jump each scene's internal smoothing to its current target (used on seek/replay). */
  snapScenes(t = this.filmTime) {
    for (const w of this.worlds) {
      const s = this.scenes[w.name];
      if (s && 'smoothU' in s) {
        s.smoothU = clamp((t - w.start) / Math.max(0.001, w.end - w.start), 0, 1);
      }
    }
  }

  startFilm() {
    if (this.phase !== 'intro') return;
    this.phase = 'film';
    this.filmTime = 0;
    this.paused = false;
    this._endedNotified = false;
    this.qualityCooldown = 4.5;
    this.lastNow = performance.now();
    if (this.onFrame) this.onFrame(this.filmTime, this.phase);
  }

  setPaused(v) {
    const next = !!v;
    if (this.paused === next) return;
    this.paused = next;
    this.lastNow = performance.now();
  }

  togglePause() {
    if (this.phase !== 'film') return this.paused;
    this.setPaused(!this.paused);
    return this.paused;
  }

  /** Seek to a film time (seconds). Used by replay and by the smoke test. */
  seek(t) {
    const time = clamp(Number(t) || 0, 0, this.duration);
    this.filmTime = time;
    if (this.phase === 'intro') this.phase = 'film';
    this.phase = time >= this.duration ? 'ended' : 'film';
    this._endedNotified = false;
    if (time <= 0.001 && this.scenes.lake && this.scenes.lake.reset) this.scenes.lake.reset();
    this.snapScenes(time);
    this.lastNow = performance.now();
    if (this.phase === 'ended' && !this._endedNotified) {
      this._endedNotified = true;
      if (this.onEnd) this.onEnd();
    }
    if (this.onFrame) this.onFrame(this.filmTime, this.phase);
  }

  restart() {
    if (this.scenes.lake && this.scenes.lake.reset) this.scenes.lake.reset();
    this.paused = false;
    this.seek(0);
  }

  launchFireworkAt(clientX, clientY) {
    const lake = this.scenes.lake;
    if (!lake) return;
    lake.launchAtScreen(clientX / this.cssW, clientY / this.cssH);
  }

  pulseFriend(i) {
    if (this.scenes.lake) this.scenes.lake.pulseFriend(i);
  }

  tick(now) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._tick);
    const dtRaw = (now - this.lastNow) / 1000;
    this.lastNow = now;
    if (document.hidden) return;
    const dtReal = clamp(dtRaw, 0.001, 0.05);
    // paused: dt = 0 freezes every world (and the fireworks mid-air) like a film
    const dt = this.paused ? 0 : dtReal;
    this.worldTime += dt;

    if (this.phase === 'film' && !this.paused) {
      this.filmTime += dt;
      if (this.filmTime >= this.duration) {
        this.filmTime = this.duration;
        this.phase = 'ended';
        this._endedNotified = false;
      }
    }

    const pLambda = 1 - Math.exp(-dtReal * 3.2);
    this.pointer.x += (this.pointerRaw.x - this.pointer.x) * pLambda;
    this.pointer.y += (this.pointerRaw.y - this.pointer.y) * pLambda;

    const states = this.sceneStateAt(this.filmTime);
    // draw the incoming (heavier) world last so the dissolve feels like a lap-dissolve
    states.sort((a, b) => a.weight - b.weight || SCENE_ORDER.indexOf(a.name) - SCENE_ORDER.indexOf(b.name));

    this.renderer.clear(true, true, true);
    for (const st of states) {
      this.renderer.clearDepth();
      st.scene.update({
        time: this.worldTime,
        dt,
        u: st.u,
        weight: st.weight,
        pointer: this.pointer,
        active: true,
        viewW: this.cssW,
        viewH: this.cssH,
        pixelRatio: this.dpr,
      });
      this.renderer.render(st.scene.three, st.scene.camera);
    }
    // bloom + colour grade on top of the finished frame
    if (this.postfx) this.postfx.render(this.worldTime, states);

    // adaptive resolution: if the device struggles mid-film, lower the pixel ratio quietly
    this.fpsAccum += dtRaw;
    this.fpsFrames++;
    if (this.qualityCooldown > 0) this.qualityCooldown -= dtRaw;
    if (this.fpsAccum >= 2.2) {
      const fps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      if (this.lastFps != null) this.lastFps = this.lastFps * 0.5 + fps * 0.5;
      else this.lastFps = fps;
      if (this.qualityCooldown <= 0 && fps < 42 && this.quality > 0.6 && this.phase === 'film' && !this.paused) {
        this.applyQuality(Math.max(0.6, this.quality * 0.84));
        this.qualityCooldown = 5;
      }
    }

    if (this.phase === 'ended' && !this._endedNotified) {
      this._endedNotified = true;
      if (this.onEnd) this.onEnd();
    }

    if (this.onFrame) this.onFrame(this.filmTime, this.phase);
  }

  pause() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  resume() {
    if (this.running) return;
    this.running = true;
    this.lastNow = performance.now();
    this.raf = requestAnimationFrame(this._tick);
  }
}
