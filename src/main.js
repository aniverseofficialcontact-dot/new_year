import '@fontsource-variable/cormorant-garamond/wght.css';
import '@fontsource-variable/cormorant-garamond/wght-italic.css';
import '@fontsource-variable/manrope/wght.css';
import './style.css';
import { config, chapters } from './content.js';
import { Stage } from './core/Stage.js';
import { AmbientAudio } from './core/audio.js';
import { clamp, smoothstep } from './core/utils.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Bloom — UI, scroll choreography and wiring for the four WebGL worlds.
// ─────────────────────────────────────────────────────────────────────────────

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

const params = new URLSearchParams(window.location.search);
const clean = (v) =>
  (v || '')
    .toString()
    .replace(/[<>{}\\]/g, '')
    .trim()
    .slice(0, 40);
const fromName = clean(params.get('from') || config.from);
const toName = clean(params.get('to') || config.to);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── icons ────────────────────────────────────────────────────────────────────
const ICONS = {
  spark:
    '<path d="M16 3.5l2.3 7.2 7.2 2.3-7.2 2.3L16 22.5l-2.3-7.2L6.5 13l7.2-2.3L16 3.5z"/><path d="M25.5 20.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z"/>',
  moon: '<path d="M23.8 21.6A10 10 0 0 1 10.4 8.2a10.6 10.6 0 1 0 13.4 13.4z"/><path d="M22.5 6.2l.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9.9-2.5z"/>',
  laugh:
    '<circle cx="16" cy="16" r="11"/><path d="M10.4 18.2c1.5 3.1 3.5 4.6 5.6 4.6s4.1-1.5 5.6-4.6"/><path d="M11.6 12.6h.02M20.4 12.6h.02" stroke-width="2.8"/>',
  road: '<path d="M10.5 28c2.2-5.8 1-9-1-13s1-8.2 5.2-11.2"/><path d="M21.5 28c-2.2-5.8-1-9 1-13s-1-8.2-5.2-11.2"/><path d="M16 27.5v-3.2M16 20.5v-3.2M16 13.5v-3.2M16 6.6V4"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
    ICONS[name] || ICONS.spark
  }</svg>`;

const arrowSvg =
  '<svg class="btn__arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ── chapter copy builders ────────────────────────────────────────────────────
const eyebrow = (c, delay = 0) =>
  `<p class="eyebrow rv" style="--d:${delay}ms"><span class="eyebrow__num">${esc(c.num)}</span><span class="eyebrow__line" aria-hidden="true"></span><span>${esc(c.eyebrow)}</span></p>`;

function friendCard(f, i) {
  const hasName = !!(f.name && f.name.trim());
  const heading = hasName ? f.name.trim() : f.title;
  return `<article class="friend rv" role="listitem" tabindex="0" data-friend="${i}" style="--d:${
    190 + i * 85
  }ms" aria-label="${esc(hasName ? `${f.name.trim()} — ${f.title}` : f.title)}">
    <div class="friend__top">
      <span class="friend__lantern" aria-hidden="true"></span>
      <span class="friend__num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
    </div>
    <h3 class="friend__name">${esc(heading)}</h3>
    ${hasName ? `<p class="friend__role">${esc(f.title)}</p>` : ''}
    <p class="friend__note">${esc(f.note)}</p>
  </article>`;
}

const COPY = {
  hero: (c) => `<div class="copy copy--hero" data-copy>
    ${eyebrow(c, 0)}
    <h2 class="display display--hero rv" id="t-${c.id}" style="--d:90ms">${c.title}</h2>
    <p class="lead rv" style="--d:220ms">${esc(c.lead)}</p>
    <p class="stat rv" style="--d:330ms"><strong>5,736</strong> ${esc(c.stat)}</p>
    <p class="scrollhint rv" style="--d:470ms"><span class="scrollhint__line" aria-hidden="true"></span><span>${esc(c.hint)}</span></p>
  </div>`,

  garden: (c) => `<div class="copy copy--garden" data-copy>
    ${eyebrow(c, 0)}
    <h2 class="display rv" id="t-${c.id}" style="--d:80ms">${c.title}</h2>
    <p class="lead rv" style="--d:200ms">${esc(c.lead)}</p>
    <ul class="tags rv" style="--d:300ms" aria-label="Small things the year was made of">${c.tags
      .map((t) => `<li>${esc(t)}</li>`)
      .join('')}</ul>
    <p class="pullquote rv" style="--d:380ms">${esc(c.quote)}</p>
  </div>`,

  keepsakes: (c) => `<div class="copy copy--keepsakes" data-copy>
    <header class="copy__head copy__head--center">
      ${eyebrow(c, 0)}
      <h2 class="display rv" id="t-${c.id}" style="--d:70ms">${c.title}</h2>
      <p class="lead rv" style="--d:170ms">${esc(c.lead)}</p>
    </header>
    <div class="keepsakes">
      ${config.keepsakes
        .map(
          (k, i) => `<article class="keepsake rv" style="--d:${250 + i * 95}ms">
            <span class="keepsake__icon" aria-hidden="true">${icon(k.icon)}</span>
            <p class="keepsake__kicker">${esc(k.kicker)}</p>
            <h3 class="keepsake__title">${esc(k.title)}</h3>
            <p class="keepsake__note">${esc(k.note)}</p>
          </article>`,
        )
        .join('')}
    </div>
  </div>`,

  blue: (c) => `<div class="copy copy--blue" data-copy>
    ${eyebrow(c, 0)}
    <h2 class="display rv" id="t-${c.id}" style="--d:80ms">${c.title}</h2>
    <p class="lead rv" style="--d:190ms">${esc(c.lead)}</p>
    <p class="lead lead--soft rv" style="--d:270ms">${esc(c.lead2)}</p>
    <ul class="pillars rv" style="--d:340ms" aria-label="What grew this year">
      ${c.pillars.map(([a, b]) => `<li><strong>${esc(a)}</strong><span>${esc(b)}</span></li>`).join('')}
    </ul>
    <p class="pullquote rv" style="--d:420ms">${esc(c.quote)}</p>
  </div>`,

  friends: (c) => `<div class="copy copy--friends" data-copy>
    <header class="copy__head copy__head--center">
      ${eyebrow(c, 0)}
      <h2 class="display rv" id="t-${c.id}" style="--d:70ms">${c.title}</h2>
      <p class="lead rv" style="--d:170ms">${esc(c.lead)}</p>
    </header>
    <div class="friends" role="list" aria-label="Lanterns for the friends who made the year">${config.friends
      .map((f, i) => friendCard(f, i))
      .join('')}</div>
    <p class="friends__closing rv" style="--d:${210 + config.friends.length * 85}ms">${esc(c.closing)}</p>
  </div>`,

  fireworks: (c) => `<div class="copy copy--fireworks" data-copy>
    ${eyebrow(c, 0)}
    <h2 class="display rv" id="t-${c.id}" style="--d:80ms">${c.title}</h2>
    <p class="lead rv" style="--d:190ms">${esc(c.lead)}</p>
    <ul class="toasts rv" style="--d:290ms">${c.toasts
      .map(([a, b]) => `<li><strong>${esc(a)}</strong><span>${esc(b)}</span></li>`)
      .join('')}</ul>
    <p class="tap-hint rv" style="--d:400ms"><span class="tap-hint__dot" aria-hidden="true"></span><span>${esc(c.hint)}</span></p>
  </div>`,

  finale: (c) => `<div class="copy copy--finale" data-copy>
    ${eyebrow(c, 0)}
    <h2 class="display display--finale rv" id="t-${c.id}" style="--d:90ms">${c.title}</h2>
    <p class="lead rv" style="--d:210ms">${esc(c.lead)}</p>
    <p class="finale__sign rv" style="--d:300ms">With love${fromName ? `, ${esc(fromName)}` : ''}.</p>
    <div class="finale__actions rv" style="--d:380ms">
      <button class="btn btn--primary" id="btn-fireworks" type="button"><span>Light up the sky</span>${arrowSvg}</button>
      <button class="btn btn--ghost" id="btn-share" type="button">Share this letter</button>
      <button class="btn btn--ghost" id="btn-replay" type="button">Read again</button>
    </div>
    <p class="finale__foot rv" style="--d:470ms">${config.previousYear} <span>→</span> ${config.year} <span>·</span> Thank you for being part of the story.</p>
  </div>`,
};

// ── build the DOM ────────────────────────────────────────────────────────────
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const story = $('#story');
story.innerHTML = chapters
  .map((c, i) => {
    const builder = COPY[c.kind] || COPY.hero;
    return `<section class="chapter chapter--${c.kind}" id="ch-${c.id}" data-index="${i}" data-kind="${c.kind}" style="--h:${c.height}" aria-labelledby="t-${c.id}">
      <div class="chapter__sticky">${builder(c, i)}</div>
    </section>`;
  })
  .join('');

const rail = $('#rail');
rail.innerHTML = chapters
  .map(
    (c) => `<button class="rail__item" type="button" data-target="ch-${c.id}" aria-label="${esc(c.num)} — ${esc(c.label)}">
      <span class="rail__num" aria-hidden="true">${esc(c.num)}</span>
      <span class="rail__label" aria-hidden="true">${esc(c.label)}</span>
      <span class="rail__dot" aria-hidden="true"></span>
    </button>`,
  )
  .join('');

// ── intro personalisation ────────────────────────────────────────────────────
const intro = $('#intro');
const introTo = $('#intro-to');
$('#intro-year').textContent = String(config.year);
$('#intro-prev-year').textContent = String(config.previousYear);
$('#intro-foot-left').textContent = `${config.previousYear} → ${config.year}`;
$('#topbar-years').textContent = `${config.previousYear} → ${config.year}`;
if (toName) {
  introTo.textContent = `Dear ${toName},`;
  introTo.hidden = false;
}
$('#intro-title').setAttribute('aria-label', `For the ones who made ${config.previousYear} bloom.`);
const chapterCount = $('#chapter-count');
const pad2 = (n) => String(n).padStart(2, '0');
chapterCount.textContent = `${pad2(1)} / ${pad2(chapters.length)}`;

// ── audio ────────────────────────────────────────────────────────────────────
const audio = new AmbientAudio();
const soundBtn = $('#sound-toggle');
const soundLabel = $('.sound__label', soundBtn);
const soundChoice = $('#sound-choice');
let soundOn = true;

function setSound(on) {
  soundOn = on;
  audio.setEnabled(on);
  soundBtn.setAttribute('aria-pressed', String(on));
  soundBtn.classList.toggle('is-off', !on);
  soundBtn.setAttribute('aria-label', on ? 'Mute ambient sound' : 'Unmute ambient sound');
  soundLabel.textContent = on ? 'Sound on' : 'Sound off';
  if (soundChoice.checked !== on) soundChoice.checked = on;
}

soundBtn.addEventListener('click', () => setSound(!soundOn));

// ── stage ────────────────────────────────────────────────────────────────────
const canvas = $('#world');
const chapterEls = $$('.chapter', story);
const dom = chapterEls.map((el) => ({
  el,
  copy: $('[data-copy]', el),
  top: 0,
  h: 0,
  travel: 1,
  inState: false,
  alpha: -1,
  ty: 999,
}));
const railItems = $$('.rail__item', rail);
const progressBar = $('#progress-bar');
const body = document.body;
const docEl = document.documentElement;

let entered = false;
let activeIdx = -1;
let lastProgress = -1;
let vhNow = window.innerHeight;
let stage = null;
let booted = false;

function layout() {
  vhNow = window.innerHeight;
  for (const d of dom) {
    d.top = d.el.offsetTop;
    d.h = d.el.offsetHeight;
    d.travel = Math.max(1, d.h - vhNow);
  }
  lastProgress = -1;
}

function setActive(idx) {
  if (idx === activeIdx) return;
  activeIdx = idx;
  chapterCount.textContent = `${pad2(idx + 1)} / ${pad2(chapters.length)}`;
  railItems.forEach((b, i) => {
    b.classList.toggle('is-active', i === idx);
    if (i === idx) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
  body.dataset.chapter = chapters[idx].id;
  audio.setChapter(idx);
}

function onFrame(rawY, smoothY, maxScroll, time) {
  const vh = vhNow;
  const probe = rawY + vh * 0.42;
  // without WebGL there is no scene behind the words, so hold each chapter's
  // copy a little longer and hand over quickly, leaving almost no blank gap.
  const soft = !stage;
  let best = 0;

  for (let i = 0; i < dom.length; i++) {
    const d = dom[i];
    const enterP = i === 0 ? 1 : clamp((rawY - (d.top - vh)) / vh, 0, 1);
    const exitP = clamp((rawY - (d.top + d.travel)) / vh, 0, 1);
    const aIn = i === 0 ? 1 : soft ? smoothstep(0.4, 0.76, enterP) : smoothstep(0.26, 0.82, enterP);
    const aOut = 1 - (soft ? smoothstep(0.06, 0.4, exitP) : smoothstep(0.02, 0.34, exitP));
    const alpha = aIn * aOut;
    const ty = (1 - smoothstep(0.18, 0.74, enterP)) * 40 - smoothstep(0.0, 0.46, exitP) * 54 - (d.travel > 0 && i === 0 ? 0 : 0);

    if (Math.abs(alpha - d.alpha) > 0.003 || Math.abs(ty - d.ty) > 0.25) {
      d.alpha = alpha;
      d.ty = ty;
      d.copy.style.opacity = alpha.toFixed(3);
      d.copy.style.transform = `translate3d(0, ${ty.toFixed(1)}px, 0)`;
      d.copy.style.visibility = alpha < 0.004 ? 'hidden' : 'visible';
    }

    const shouldBeIn = entered && (aIn > 0.4 || i === 0) && aOut > 0.22;
    if (shouldBeIn !== d.inState) {
      d.inState = shouldBeIn;
      d.copy.classList.toggle('is-in', shouldBeIn);
    }

    if (probe >= d.top) best = i;
  }

  if (entered) setActive(best);

  const prog = clamp(smoothY / Math.max(1, maxScroll), 0, 1);
  if (Math.abs(prog - lastProgress) > 0.0006) {
    lastProgress = prog;
    progressBar.style.transform = `scaleX(${prog.toFixed(4)})`;
  }
}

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

try {
  if (!hasWebGL()) throw new Error('WebGL2 is not supported by this browser.');
  stage = new Stage(canvas, {
    chapterEls,
    chapters,
    friendCount: config.friends.length,
    onFrame,
    onBurst: (power) => audio.burst(power),
  });
  // hide the chapter rail on extremely narrow screens is CSS; nothing else needed
} catch (err) {
  console.warn('[Bloom] WebGL is unavailable, showing the story without the garden.', err);
  body.classList.add('no-webgl');
  stage = null;
  // No scene loop to drive the copy, so run the scroll-linked UI on a light
  // requestAnimationFrame loop of its own.
  const fallbackTick = () => {
    requestAnimationFrame(fallbackTick);
    if (document.hidden) return;
    const vh = window.innerHeight;
    const max = Math.max(1, document.documentElement.scrollHeight - vh);
    const y = clamp(window.scrollY || 0, 0, max);
    onFrame(y, y, max, performance.now() / 1000);
  };
  requestAnimationFrame(fallbackTick);
}

// ── layout listeners ─────────────────────────────────────────────────────────
window.addEventListener('resize', layout, { passive: true });
window.addEventListener('orientationchange', () => setTimeout(layout, 120), { passive: true });
if (window.visualViewport) window.visualViewport.addEventListener('resize', layout, { passive: true });
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    layout();
    if (stage && entered) stage.measure();
  });
}
window.addEventListener('load', layout, { once: true });
layout();
window.scrollTo(0, 0);

// ── rail navigation ──────────────────────────────────────────────────────────
railItems.forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = document.getElementById(btn.dataset.target);
    if (!target) return;
    if (!entered) return;
    const top = target.offsetTop;
    window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
  });
});

// ── toast ────────────────────────────────────────────────────────────────────
const toastEl = $('#toast');
let toastTimer = 0;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-show'), 3200);
}

// ── buttons inside the finale ────────────────────────────────────────────────
function salvo(n = 6) {
  if (!stage) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (let i = 0; i < n; i++) {
    const x = w * (0.16 + Math.random() * 0.68);
    const y = h * (0.12 + Math.random() * 0.3);
    setTimeout(() => {
      if (stage) stage.launchFireworkAt(x, y);
    }, i * 170);
  }
}

story.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  if (btn.id === 'btn-fireworks') {
    salvo(7);
    if (soundOn) audio.chime(86);
  } else if (btn.id === 'btn-replay') {
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  } else if (btn.id === 'btn-share') {
    shareLetter();
  }
});

async function shareLetter() {
  const url = window.location.href.split('#')[0];
  const title = `A New Year letter${toName ? ` for ${toName}` : ''} — Bloom`;
  const text = 'Seven little chapters for the people who made this year bloom.';
  // Native share sheets are great on phones/tablets; on desktop browsers
  // `navigator.share` either doesn't exist or opens an OS dialog, so there we
  // copy the link and confirm it with a toast instead.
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

// ── friend cards: light their lantern & star ─────────────────────────────────
story.addEventListener('pointerenter', (e) => {
  const card = e.target.closest && e.target.closest('.friend');
  if (!card || !stage) return;
  stage.pulseFriend(Number(card.dataset.friend));
}, true);
story.addEventListener('focusin', (e) => {
  const card = e.target.closest && e.target.closest('.friend');
  if (!card || !stage) return;
  stage.pulseFriend(Number(card.dataset.friend));
});
story.addEventListener('click', (e) => {
  const card = e.target.closest && e.target.closest('.friend');
  if (!card || !stage) return;
  stage.pulseFriend(Number(card.dataset.friend));
  if (soundOn) audio.chime();
});

// ── tap anywhere to set off a firework ───────────────────────────────────────
window.addEventListener('pointerdown', (e) => {
  if (!entered || !stage) return;
  if (e.button != null && e.button !== 0) return;
  const el = e.target;
  if (el.closest && el.closest('button, a, input, label, .friend, .keepsake, .rail, .topbar')) return;
  const cur = activeIdx >= 0 ? chapters[activeIdx] : null;
  if (!cur) return;
  if (cur.kind === 'fireworks' || cur.kind === 'finale') {
    stage.launchFireworkAt(e.clientX, e.clientY);
  }
});

// ── intro / enter ────────────────────────────────────────────────────────────
const enterBtn = $('#enter');
function enter() {
  if (entered) return;
  entered = true;
  window.scrollTo(0, 0);
  docEl.classList.remove('is-locked');
  // While the intro locks scrolling the page is only one viewport tall, so the
  // stage has to re-measure the scrollable height now that the story is live.
  layout();
  if (stage) stage.measure();
  body.classList.add('is-entered');
  intro.classList.add('is-leaving');
  intro.setAttribute('aria-hidden', 'true');
  document.removeEventListener('keydown', onKey);
  setTimeout(() => {
    intro.hidden = true;
  }, 1300);
  if (stage) stage.setEntered(true);
  if (soundChoice.checked) {
    setSound(true);
    audio.start();
  } else {
    setSound(false);
  }
  setActive(0);
  // keep keyboard users oriented: move focus to the story once it is visible
  setTimeout(() => {
    const main = $('#story');
    if (main) {
      main.setAttribute('tabindex', '-1');
      main.focus({ preventScroll: true });
    }
  }, 350);
}
function onKey(e) {
  if (!entered && (e.key === 'Enter' || e.key === ' ') && (document.activeElement === document.body || document.activeElement === enterBtn)) {
    e.preventDefault();
    enter();
  }
}
enterBtn.addEventListener('click', enter);
document.addEventListener('keydown', onKey);

// Topbar brand click → back to the intro/top
$('.brand').addEventListener('click', (e) => {
  e.preventDefault();
  if (!entered) return;
  window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
});

// ── boot: reveal as soon as two frames are on screen ─────────────────────────
const bootStart = performance.now();
let bootFrames = 0;
function bootCheck() {
  bootFrames++;
  if (bootFrames >= 3 && performance.now() - bootStart > 300) {
    if (booted) return;
    booted = true;
    body.classList.add('is-ready');
    const boot = $('#boot');
    if (boot) {
      boot.classList.add('is-done');
      setTimeout(() => boot.remove(), 1000);
    }
    return;
  }
  requestAnimationFrame(bootCheck);
}
requestAnimationFrame(bootCheck);
// Safety net: if WebGL somehow stalls the frame loop, still reveal the letter.
setTimeout(() => {
  if (booted) return;
  booted = true;
  body.classList.add('is-ready');
  const boot = $('#boot');
  if (boot) boot.remove();
}, 6000);

// Pause the render loop when the tab is hidden for a long time (saves battery).
document.addEventListener('visibilitychange', () => {
  if (!stage) return;
  if (document.hidden) stage.pause();
  else stage.resume();
});
