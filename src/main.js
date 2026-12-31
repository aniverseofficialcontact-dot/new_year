import '@fontsource-variable/cormorant-garamond/wght.css';
import '@fontsource-variable/cormorant-garamond/wght-italic.css';
import '@fontsource-variable/manrope/wght.css';
import './style.css';
import { film } from './content.js';
import { Stage } from './core/Stage.js';
import { AmbientAudio } from './core/audio.js';
import { clamp, smoothstep } from './core/utils.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Bloom — a New Year film.
//  The film plays itself from start to finish; this file wires the cover,
//  fullscreen + landscape lock, the sparse lines that drift through each world,
//  the transport controls, sound, fireworks and the closing card.
// ─────────────────────────────────────────────────────────────────────────────

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const body = document.body;
const docEl = document.documentElement;
const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DURATION = film.duration;

body.dataset.phase = 'intro';
body.dataset.act = 'heart';

// ── tiny helpers ─────────────────────────────────────────────────────────────
const pad2 = (n) => String(n).padStart(2, '0');
function fmt(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}
function parseDelay(raw) {
  if (!raw) return 0;
  const v = parseFloat(raw);
  if (!isFinite(v)) return 0;
  return raw.includes('ms') ? v / 1000 : v;
}

// ── build the sparse lines ───────────────────────────────────────────────────
const linesEl = $('#lines');
const cueEls = film.cues.map((c) => {
  const el = document.createElement('div');
  el.className = `cue cue--${c.pos} cue--${c.size} tone-${c.tone}`;
  el.innerHTML = c.html;
  el.style.visibility = 'hidden';
  el.setAttribute('aria-hidden', 'true');
  linesEl.appendChild(el);
  const lns = $$('.ln', el).map((node) => ({
    node,
    delay: parseDelay(node.style.getPropertyValue('--d')),
    alpha: -1,
    ty: 1e9,
  }));
  return { cue: c, el, lns, visible: false };
});

// ── dates / labels ───────────────────────────────────────────────────────────
$('#intro-year').textContent = String(film.year);
$('#intro-prev-year').textContent = String(film.previousYear);
$('#intro-foot-left').textContent = `${film.previousYear} → ${film.year}`;
$('#end-years').textContent = `${film.previousYear} → ${film.year}`;
$('#end-title').setAttribute('aria-label', `Happy New Year ${film.year}, you wonderful people.`);

const timeEl = $('#time');
const track = $('#track');
const trackFill = $('#track-fill');
const trackKnob = $('#track-knob');
const totalLabel = fmt(DURATION);
timeEl.textContent = `0:00 / ${totalLabel}`;
track.setAttribute('aria-valuemax', String(Math.round(DURATION)));
track.setAttribute('aria-valuenow', '0');
track.setAttribute('aria-valuetext', `0:00 of ${totalLabel}`);

// ── sound (always on by default; M still mutes/unmutes quietly) ──────────────
const audio = new AmbientAudio();
let soundOn = true;
let entered = false;

function setSound(on) {
  const next = !!on;
  if (next === soundOn) return;
  soundOn = next;
  if (entered) {
    audio.setEnabled(soundOn);
    if (soundOn) audio.start();
  }
  toast(soundOn ? 'Sound on' : 'Sound off');
}

// ── stage (or a light fallback when WebGL can't run) ─────────────────────────
function hasWebGL() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** Minimal clock with the same surface as Stage, for browsers without WebGL2. */
class FallbackStage {
  constructor(duration, { onFrame }) {
    this.duration = duration;
    this.onFrame = onFrame;
    this.phase = 'intro';
    this.filmTime = 0;
    this.paused = false;
    this.worldTime = 0;
    this.running = true;
    this.lastNow = performance.now();
    this._tick = this.tick.bind(this);
    this.raf = requestAnimationFrame(this._tick);
  }
  startFilm() {
    if (this.phase !== 'intro') return;
    this.phase = 'film';
    this.filmTime = 0;
    this.paused = false;
    this.lastNow = performance.now();
    if (this.onFrame) this.onFrame(0, this.phase);
  }
  setPaused(v) {
    const next = !!v;
    if (this.paused === next) return;
    this.paused = next;
    this.lastNow = performance.now();
  }
  seek(t) {
    const time = clamp(Number(t) || 0, 0, this.duration);
    this.filmTime = time;
    this.phase = time >= this.duration ? 'ended' : 'film';
    this.lastNow = performance.now();
    if (this.onFrame) this.onFrame(time, this.phase);
  }
  restart() {
    this.paused = false;
    this.seek(0);
  }
  launchFireworkAt() {}
  pulseFriend() {}
  tick(now) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._tick);
    const dtRaw = (now - this.lastNow) / 1000;
    this.lastNow = now;
    if (document.hidden) return;
    const dt = this.paused ? 0 : clamp(dtRaw, 0.001, 0.05);
    this.worldTime += dt;
    if (this.phase === 'film' && !this.paused) {
      this.filmTime += dt;
      if (this.filmTime >= this.duration) {
        this.filmTime = this.duration;
        this.phase = 'ended';
      }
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

const intro = $('#intro');
const rotateEl = $('#rotate');
const endEl = $('#end');
const playBtn = $('#btn-play');
const replayBtn = $('#btn-replay');
const shareBtn = $('#btn-share');
const fsBtn = $('#btn-fs');

let stage = null;
try {
  if (!hasWebGL()) throw new Error('WebGL2 is not supported by this browser.');
  stage = new Stage($('#world'), {
    worlds: film.worlds,
    duration: DURATION,
    onFrame,
    onBurst: (power) => audio.burst(power),
  });
} catch (err) {
  console.warn('[Bloom] WebGL is unavailable, playing the film without the gardens.', err);
  body.classList.add('no-webgl');
  stage = new FallbackStage(DURATION, { onFrame });
}

// ── playback UI state ────────────────────────────────────────────────────────
let wantPaused = false;
let scrubbing = false;
let rotateOpen = false;
let allowPortrait = false;
let lastPhase = null;
let endShown = false;

// ── 3 · 2 · 1 countdown before the film (or a replay) starts ─────────────────
const cdEl = $('#countdown');
const cdNum = $('#countdown-num');
let counting = false;
let countdownDone = null;
let cdElapsed = 0;
let cdLast = 0;
let cdShown = 0;

function setCountdownNum(n) {
  cdShown = n;
  cdNum.textContent = String(n);
  // restart the pop animation on every digit
  cdNum.style.animation = 'none';
  void cdNum.offsetWidth;
  cdNum.style.animation = '';
}

function startCountdown(done) {
  counting = true;
  countdownDone = done;
  cdElapsed = 0;
  cdLast = performance.now();
  cdEl.setAttribute('aria-hidden', 'false');
  body.classList.add('is-counting');
  body.classList.add('is-idle');
  lastActivity = performance.now();
  setCountdownNum(3);
}

function stopCountdown() {
  if (!counting) return;
  counting = false;
  countdownDone = null;
  cdEl.setAttribute('aria-hidden', 'true');
  body.classList.remove('is-counting');
}

function tickCountdown(now) {
  if (!counting) return;
  const dt = clamp((now - cdLast) / 1000, 0, 0.12);
  cdLast = now;
  if (rotateOpen || document.hidden) return;
  cdElapsed += dt;
  if (cdElapsed >= 3) {
    const done = countdownDone;
    stopCountdown();
    if (done) done();
    return;
  }
  const num = Math.max(1, 3 - Math.floor(cdElapsed));
  if (num !== cdShown) setCountdownNum(num);
}

// small debug / test handle (used by scripts/smoke.mjs)
window.__bloom = {
  stage,
  film,
  audio,
  seek: (t) => {
    if (counting) {
      stopCountdown();
      if (stage) stage.setPaused(false);
    }
    stage.seek(t);
  },
  state: () => ({ t: stage.filmTime, phase: stage.phase, paused: stage.paused, counting }),
};

function syncPauseUI() {
  const showPaused = !!(stage && stage.phase === 'film' && stage.paused);
  body.classList.toggle('is-paused', showPaused);
  playBtn.setAttribute('aria-label', showPaused ? 'Play film' : 'Pause film');
}

function applyPaused() {
  const p = wantPaused || scrubbing || rotateOpen || counting;
  if (stage) stage.setPaused(p);
  syncPauseUI();
  wake();
}

function togglePlay() {
  if (!stage) return;
  if (stage.phase === 'ended') {
    replay();
    return;
  }
  if (stage.phase !== 'film') return;
  wantPaused = !wantPaused;
  applyPaused();
  if (!wantPaused && soundOn) audio.start();
}

function replay() {
  if (!stage) return;
  wantPaused = false;
  scrubbing = false;
  endShown = false;
  endEl.classList.remove('is-open');
  endEl.setAttribute('aria-hidden', 'true');
  body.classList.remove('is-ended');
  startCountdown(() => {
    stage.restart();
    applyPaused();
    if (soundOn) audio.restart();
    body.classList.add('is-idle');
    lastActivity = performance.now();
  });
}

function showEnd() {
  if (endShown) return;
  endShown = true;
  wantPaused = false;
  body.classList.remove('is-idle');
  endEl.classList.add('is-open');
  endEl.setAttribute('aria-hidden', 'false');
  body.classList.add('is-ended');
  syncPauseUI();
  window.setTimeout(() => {
    if (endShown && !endEl.contains(document.activeElement)) {
      try {
        replayBtn.focus({ preventScroll: true });
      } catch {
        replayBtn.focus();
      }
    }
  }, 650);
}

// ── frame loop: acts, lines, transport ───────────────────────────────────────
let lastActId = null;
let lastFill = -1;
let lastKnob = -1;
let lastTimeText = '';

function onFrame(t, phase) {
  tickCountdown(performance.now());

  // phase changes: intro → film → ended
  if (phase !== lastPhase) {
    lastPhase = phase;
    body.dataset.phase = phase;
    if (phase === 'ended') showEnd();
    else if (phase === 'film' && endShown) {
      endShown = false;
      endEl.classList.remove('is-open');
      endEl.setAttribute('aria-hidden', 'true');
      body.classList.remove('is-ended');
    }
  }

  // current act: music chord + fallback sky tint
  let act = film.acts[0];
  for (let i = 0; i < film.acts.length; i++) {
    if (t >= film.acts[i].at) act = film.acts[i];
  }
  if (act.id !== lastActId) {
    lastActId = act.id;
    body.dataset.act = act.id;
  }

  // the sparse lines
  for (let i = 0; i < cueEls.length; i++) {
    const { cue, el, lns } = cueEls[i];
    const inWindow = phase !== 'intro' && t > cue.at - 0.05 && t < cue.until + 0.05;
    if (!inWindow) {
      if (cueEls[i].visible) {
        cueEls[i].visible = false;
        el.style.visibility = 'hidden';
        for (let k = 0; k < lns.length; k++) {
          lns[k].alpha = -1;
          lns[k].ty = 1e9;
          lns[k].node.style.opacity = '0';
        }
      }
      continue;
    }
    if (!cueEls[i].visible) {
      cueEls[i].visible = true;
      el.style.visibility = 'visible';
    }
    const drift = -Math.min(14, Math.max(0, t - cue.at) * 1.1);
    for (let k = 0; k < lns.length; k++) {
      const l = lns[k];
      const inStart = cue.at + l.delay;
      const aIn = smoothstep(inStart, inStart + 1.6, t);
      const aOut = 1 - smoothstep(cue.until - 1.5, cue.until, t);
      const alpha = aIn * aOut;
      const ty = (1 - aIn) * 28 - (1 - aOut) * 12;
      if (Math.abs(alpha - l.alpha) > 0.004) {
        l.alpha = alpha;
        l.node.style.opacity = alpha.toFixed(3);
      }
      if (Math.abs(ty + drift - l.ty) > 0.3) {
        l.ty = ty + drift;
        l.node.style.transform = `translate3d(0, ${l.ty.toFixed(1)}px, 0)`;
      }
    }
  }

  // transport
  const p = clamp(t / DURATION, 0, 1);
  if (Math.abs(p - lastFill) > 0.0005) {
    lastFill = p;
    trackFill.style.transform = `scaleX(${p.toFixed(4)})`;
  }
  if (Math.abs(p - lastKnob) > 0.0005) {
    lastKnob = p;
    trackKnob.style.left = `${(p * 100).toFixed(2)}%`;
    track.setAttribute('aria-valuenow', String(Math.round(t)));
    track.setAttribute('aria-valuetext', `${fmt(t)} of ${totalLabel}`);
  }
  const tt = `${fmt(t)} / ${totalLabel}`;
  if (tt !== lastTimeText) {
    lastTimeText = tt;
    timeEl.textContent = tt;
  }
}

// ── transport wiring ─────────────────────────────────────────────────────────
playBtn.addEventListener('click', () => {
  togglePlay();
});

function seekFromPointer(e) {
  if (!stage) return;
  const r = track.getBoundingClientRect();
  if (r.width <= 0) return;
  const frac = clamp((e.clientX - r.left) / r.width, 0, 1);
  stage.seek(frac * DURATION);
}

track.addEventListener('pointerdown', (e) => {
  if (!entered || !stage || stage.phase === 'intro') return;
  if (e.button != null && e.button !== 0) return;
  e.preventDefault();
  scrubbing = true;
  track.classList.add('is-scrubbing');
  try {
    track.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  seekFromPointer(e);
  applyPaused();
});
track.addEventListener('pointermove', (e) => {
  if (!scrubbing) return;
  seekFromPointer(e);
});
const endScrub = () => {
  if (!scrubbing) return;
  scrubbing = false;
  track.classList.remove('is-scrubbing');
  applyPaused();
};
track.addEventListener('pointerup', endScrub);
track.addEventListener('pointercancel', endScrub);
track.addEventListener('lostpointercapture', endScrub);

track.addEventListener('keydown', (e) => {
  if (!stage || stage.phase === 'intro') return;
  if (e.key === ' ' || e.code === 'Space') {
    e.preventDefault();
    e.stopPropagation();
    togglePlay();
    return;
  }
  let delta = 0;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -5;
  else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = 5;
  else if (e.key === 'Home') {
    e.preventDefault();
    e.stopPropagation();
    stage.seek(0);
    wake();
    return;
  } else if (e.key === 'End') {
    e.preventDefault();
    e.stopPropagation();
    stage.seek(Math.max(0, DURATION - 0.05));
    wake();
    return;
  }
  if (!delta) return;
  e.preventDefault();
  e.stopPropagation();
  stage.seek(clamp(stage.filmTime + delta, 0, DURATION));
  wake();
});

// ── fullscreen & landscape ───────────────────────────────────────────────────
function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}

function lockLandscape() {
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      const p = screen.orientation.lock('landscape');
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch {
    /* not supported (desktop / iOS Safari) — the rotate gate handles phones */
  }
}

function requestFullscreenLandscape() {
  const el = docEl;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) {
    lockLandscape();
    return;
  }
  try {
    const p = req.call(el, { navigationUI: 'hide' });
    if (p && typeof p.then === 'function') p.then(lockLandscape).catch(lockLandscape);
    else lockLandscape();
  } catch {
    lockLandscape();
  }
}

function exitFullscreen() {
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  try {
    const p = exit && exit.call(document);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    /* ignore */
  }
}

function toggleFullscreen() {
  if (isFullscreen()) exitFullscreen();
  else requestFullscreenLandscape();
}

function syncFsUI() {
  const fs = isFullscreen();
  body.classList.toggle('is-fullscreen', fs);
  fsBtn.setAttribute('aria-pressed', String(fs));
  fsBtn.setAttribute('aria-label', fs ? 'Exit fullscreen' : 'Enter fullscreen');
}

document.addEventListener('fullscreenchange', () => {
  syncFsUI();
  syncRotate();
});
document.addEventListener('webkitfullscreenchange', () => {
  syncFsUI();
  syncRotate();
});
fsBtn.addEventListener('click', () => {
  toggleFullscreen();
  wake();
});

// ── portrait rotate gate ─────────────────────────────────────────────────────
function needsRotate() {
  return (
    entered &&
    !allowPortrait &&
    !!stage &&
    stage.phase === 'film' &&
    window.innerHeight > window.innerWidth * 1.04 &&
    Math.min(window.innerWidth, window.innerHeight) <= 1024
  );
}

function syncRotate() {
  const need = needsRotate();
  rotateOpen = need;
  rotateEl.classList.toggle('is-open', rotateOpen);
  rotateEl.setAttribute('aria-hidden', String(!rotateOpen));
  body.classList.toggle('is-rotating', rotateOpen);
  if (stage && stage.phase === 'film') applyPaused();
}

$('#btn-portrait').addEventListener('click', () => {
  allowPortrait = true;
  syncRotate();
  wake();
});

window.addEventListener('resize', () => syncRotate(), { passive: true });
window.addEventListener(
  'orientationchange',
  () => {
    syncRotate();
    window.setTimeout(syncRotate, 160);
  },
  { passive: true },
);
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => syncRotate(), { passive: true });

// ── enter: tap / click anywhere on the cover → fullscreen + landscape + play ─
function enter() {
  if (entered) return;
  entered = true;
  requestFullscreenLandscape();
  body.classList.remove('is-intro');
  body.classList.add('is-film');
  intro.classList.add('is-leaving');
  intro.setAttribute('aria-hidden', 'true');
  window.setTimeout(() => {
    intro.hidden = true;
  }, 1000);
  soundOn = true;
  // prepare the audio context + preload the piano track while the 3 · 2 · 1
  // countdown runs; the music starts with the film on the callback below
  audio.setEnabled(true);
  // the clock starts at 0:00 but holds on a 3 · 2 · 1 countdown before rolling
  stage.startFilm();
  stage.setPaused(true);
  startCountdown(() => {
    applyPaused();
    if (soundOn) audio.start();
    body.classList.add('is-idle');
    lastActivity = performance.now();
  });
  syncRotate();
}

intro.addEventListener('click', () => {
  if (entered) return;
  enter();
});

function isTyping(el) {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

function onKey(e) {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  if (isTyping(e.target)) return;
  if (!entered) {
    if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      enter();
    }
    return;
  }
  if (e.key === ' ' || e.code === 'Space') {
    if (e.target && e.target.closest && e.target.closest('button, [role="slider"], a')) return;
    e.preventDefault();
    togglePlay();
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (e.target === track || !stage || stage.phase === 'intro') return;
    e.preventDefault();
    const step = e.key === 'ArrowLeft' ? -5 : 5;
    stage.seek(clamp(stage.filmTime + step, 0, DURATION));
    wake();
  } else if (e.key === 'm' || e.key === 'M') {
    setSound(!soundOn);
    wake();
  } else if (e.key === 'f' || e.key === 'F') {
    toggleFullscreen();
    wake();
  } else if (e.key === 'Escape' && rotateOpen) {
    allowPortrait = true;
    syncRotate();
  }
}
document.addEventListener('keydown', onKey);

// ── closing card actions ─────────────────────────────────────────────────────
const toastEl = $('#toast');
let toastTimer = 0;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-show'), 3200);
}

async function shareFilm() {
  const url = window.location.href.split('#')[0];
  const title = `${film.title} — A New Year Film`;
  const text =
    'A little New Year film: a beating heart of lilies, a midnight garden, a blue flower and a sky full of fireworks.';
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  if (touch && mobileUA && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('Link copied — send it to someone you love.');
  } catch {
    toast(url);
  }
}

replayBtn.addEventListener('click', () => {
  replay();
});
shareBtn.addEventListener('click', () => {
  shareFilm();
});

// ── tap / click on the picture: toggles the chrome, and sets off a firework
//    in Midnight / The Wish ────────────────────────────────────────────────────
window.addEventListener('pointerdown', (e) => {
  if (!entered || !stage) return;
  if (e.button != null && e.button !== 0) return;
  if (lastPhase !== 'film') return;
  const el = e.target;
  if (el && el.closest && el.closest('button, a, input, label, .chrome, .intro, .rotate, .end, .toast')) return;
  if (lastActId === 'midnight' || lastActId === 'wish') {
    stage.launchFireworkAt(e.clientX, e.clientY);
  }
  lastActivity = performance.now();
  // a pointer that just moved over a hidden chrome already revealed it on the
  // way in; that move belongs to the same click, so treat it as "show"
  // instead of immediately hiding again
  const justRevealed = performance.now() - moveWakeAt < 180;
  if (body.classList.contains('is-idle') || justRevealed) {
    moveWakeAt = -1e9;
    wake();
  } else {
    body.classList.add('is-idle');
  }
});

// ── idle chrome ──────────────────────────────────────────────────────────────
let lastActivity = performance.now();
let moveWakeAt = -1e9;
function wake() {
  lastActivity = performance.now();
  if (body.classList.contains('is-idle')) body.classList.remove('is-idle');
}
window.addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerType === 'touch') return;
    const wasIdle = body.classList.contains('is-idle');
    wake();
    if (wasIdle) moveWakeAt = performance.now();
  },
  { passive: true },
);
window.addEventListener('keydown', wake);
window.setInterval(() => {
  if (!entered || !stage) return;
  if (body.classList.contains('is-idle')) return;
  const active = stage.phase === 'film' && !wantPaused && !scrubbing && !rotateOpen && !counting;
  const hover = !!document.querySelector('.chrome:hover, .chrome:focus-within');
  if (active && !hover && performance.now() - lastActivity > 3200) body.classList.add('is-idle');
}, 350);

// ── boot: reveal the cover as soon as a few frames are on screen ─────────────
const bootStart = performance.now();
let bootFrames = 0;
let booted = false;
function finishBoot(remove) {
  if (booted) return;
  booted = true;
  body.classList.add('is-ready');
  const boot = $('#boot');
  if (!boot) return;
  boot.classList.add('is-done');
  if (remove) boot.remove();
  else window.setTimeout(() => boot.remove(), 1000);
}
function bootCheck() {
  bootFrames++;
  if (bootFrames >= 3 && performance.now() - bootStart > 300) {
    finishBoot(false);
    return;
  }
  requestAnimationFrame(bootCheck);
}
requestAnimationFrame(bootCheck);
window.setTimeout(() => finishBoot(true), 6000);

// ── battery: pause the render loop while the tab is hidden ───────────────────
document.addEventListener('visibilitychange', () => {
  if (!stage) return;
  if (document.hidden) stage.pause();
  else stage.resume();
});

// keep the pause icon honest if the film ends while paused (scrubbed to the end)
// and let `reducedMotion` be read by CSS if ever needed
if (reducedMotion) body.classList.add('is-reduced');
