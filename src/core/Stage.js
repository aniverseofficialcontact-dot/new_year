import * as THREE from 'three';
import { clamp, damp, isLowPower } from './utils.js';
import { HeartScene } from '../scenes/HeartScene.js';
import { GardenScene } from '../scenes/GardenScene.js';
import { BlueFlowerScene } from '../scenes/BlueFlowerScene.js';
import { LakeScene } from '../scenes/LakeScene.js';

const SCENE_ORDER = ['heart', 'garden', 'blue', 'lake'];

/**
 * Stage owns the renderer, the scroll clock and the four worlds.
 * Scenes cross-dissolve by alpha when their chapters meet; the camera glides
 * on damped scroll so even a fast flick feels like a crane move.
 */
export class Stage {
  constructor(canvas, { chapterEls, chapters, friendCount = 6, onFrame, onBurst }) {
    this.canvas = canvas;
    this.chapterEls = chapterEls;
    this.chapters = chapters;
    this.onFrame = onFrame;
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

    const aspect = this.cssW / this.cssH;
    this.scenes = {
      heart: new HeartScene({ aspect, lowPower: this.lowPower }),
      garden: new GardenScene({ aspect, lowPower: this.lowPower }),
      blue: new BlueFlowerScene({ aspect, lowPower: this.lowPower }),
      lake: new LakeScene({ aspect, lowPower: this.lowPower, friends: friendCount }),
    };

    if (this.scenes.lake) this.scenes.lake.audioBurst = onBurst || null;

    this.time = 0;
    this.lastNow = performance.now();
    this.smoothY = window.scrollY || 0;
    this.rawY = this.smoothY;
    this.pointerRaw = { x: 0, y: 0 };
    this.pointer = { x: 0, y: 0 };
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.qualityCooldown = 4.5;
    this.running = true;
    this.entered = false;
    this.ranges = {};
    this.maxScroll = 1;

    this._onResize = () => this.resize();
    this._onPointerMove = (e) => {
      if (e.pointerType === 'touch') return;
      this.pointerRaw.x = (e.clientX / this.cssW) * 2 - 1;
      this.pointerRaw.y = -((e.clientY / this.cssH) * 2 - 1);
    };
    this._onVisibility = () => {
      this.lastNow = performance.now();
    };
    window.addEventListener('resize', this._onResize, { passive: true });
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', this._onVisibility);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', this._onResize, { passive: true });

    this.measure();
    this.resize();
    this._tick = this.tick.bind(this);
    this.raf = requestAnimationFrame(this._tick);
  }

  measure() {
    this.maxScroll = Math.max(1, document.documentElement.scrollHeight - this.cssH);
    const tops = this.chapterEls.map((el) => el.offsetTop);
    const byScene = {};
    this.chapterEls.forEach((el, i) => {
      const scene = this.chapters[i].scene;
      const top = tops[i];
      if (!byScene[scene]) byScene[scene] = { start: top, end: top };
      else {
        byScene[scene].start = Math.min(byScene[scene].start, top);
        byScene[scene].end = Math.max(byScene[scene].end, top);
      }
    });
    // A world's timeline runs from the top of its first chapter to the top of
    // the next world's first chapter (or the end of the scroll for the last
    // world). That way adjacent worlds hand over exactly at their boundary and
    // the final world still reaches progress 1 at the bottom of the page.
    for (let k = 0; k < SCENE_ORDER.length; k++) {
      const name = SCENE_ORDER[k];
      const r = byScene[name];
      if (!r) continue;
      let next = null;
      for (let j = k + 1; j < SCENE_ORDER.length; j++) {
        if (byScene[SCENE_ORDER[j]]) {
          next = byScene[SCENE_ORDER[j]];
          break;
        }
      }
      r.end = next ? next.start : this.maxScroll;
      if (r.end <= r.start) r.end = r.start + 1;
    }
    this.ranges = byScene;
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
    this.measure();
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
  }

  /** Current conversation between canvas and UI. */
  sceneState(y, vh) {
    const fade = 0.26 * vh;
    const out = [];
    SCENE_ORDER.forEach((name, idx) => {
      const r = this.ranges[name];
      if (!r) return;
      let win = 1;
      let wout = 1;
      if (idx > 0) win = clamp((y - (r.start - fade)) / (2 * fade), 0, 1);
      if (idx < SCENE_ORDER.length - 1) wout = 1 - clamp((y - (r.end - fade)) / (2 * fade), 0, 1);
      // smoothstep both
      win = win * win * (3 - 2 * win);
      wout = wout * wout * (3 - 2 * wout);
      const weight = win * wout;
      if (weight > 0.001) {
        out.push({ name, weight, u: clamp((y - r.start) / Math.max(1, r.end - r.start), 0, 1), scene: this.scenes[name] });
      }
    });
    return out;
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
    const dt = clamp(dtRaw, 0.001, 0.05);
    this.time += dt;

    const rawY = clamp(window.scrollY || 0, 0, this.maxScroll);
    this.rawY = rawY;
    const lambda = this.reducedMotion ? 14 : 4.4;
    this.smoothY = damp(this.smoothY, rawY, lambda, dt);
    if (Math.abs(this.smoothY - rawY) < 0.05) this.smoothY = rawY;
    const pLambda = 1 - Math.exp(-dt * 3.2);
    this.pointer.x += (this.pointerRaw.x - this.pointer.x) * pLambda;
    this.pointer.y += (this.pointerRaw.y - this.pointer.y) * pLambda;

    const vh = this.cssH;
    const states = this.sceneState(this.smoothY, vh);
    // draw the incoming (heavier) world last so the dissolve feels like a lap-dissolve
    states.sort((a, b) => a.weight - b.weight || SCENE_ORDER.indexOf(a.name) - SCENE_ORDER.indexOf(b.name));

    this.renderer.clear(true, true, true);
    for (const st of states) {
      this.renderer.clearDepth();
      st.scene.update({
        time: this.time,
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

    // adaptive resolution: if the device struggles, quietly lower pixel ratio
    this.fpsAccum += dtRaw;
    this.fpsFrames++;
    if (this.qualityCooldown > 0) this.qualityCooldown -= dtRaw;
    if (this.fpsAccum >= 2.2) {
      const fps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      if (this.lastFps != null) this.lastFps = this.lastFps * 0.5 + fps * 0.5;
      else this.lastFps = fps;
      if (this.qualityCooldown <= 0 && fps < 42 && this.quality > 0.6 && this.entered) {
        this.applyQuality(Math.max(0.6, this.quality * 0.84));
        this.qualityCooldown = 5;
      }
    }

    if (this.onFrame) this.onFrame(rawY, this.smoothY, this.maxScroll, this.time);
  }

  setEntered(v) {
    this.entered = v;
    this.lastNow = performance.now();
    this.qualityCooldown = 4.5;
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
