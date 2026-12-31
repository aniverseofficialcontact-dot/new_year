// ─────────────────────────────────────────────────────────────────────────────
//  Smoke test + visual capture for Bloom (film mode).
//  Serves ./dist, opens it in Microsoft Edge (Playwright), starts the film from
//  the cover, seeks through every world and line, checks framing, controls,
//  fullscreen/landscape hand-off, the closing card and the no-WebGL fallback.
//  Screenshots land in scripts/out/.
//
//  Usage:  npm run build && npm test
//  Env:    EDGE_PATH   override browser executable
//          GL=swiftshader|d3d11   force a WebGL backend (default: d3d11)
//          SKIP_MOBILE=1    skip the phone pass
//          SKIP_FALLBACK=1  skip the no-WebGL pass
// ─────────────────────────────────────────────────────────────────────────────

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const outDir = path.join(__dirname, 'out');
fs.mkdirSync(outDir, { recursive: true });

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('dist/index.html not found — run `npm run build` first.');
  process.exit(1);
}

const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean);
const executablePath = EDGE_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) {
  console.error('No Edge/Chrome executable found. Set EDGE_PATH.');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function startServer(port = 0) {
  const server = http.createServer((req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
      if (!filePath.startsWith(distDir)) {
        res.writeHead(403).end();
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(filePath).pipe(res);
    } catch (e) {
      res.writeHead(500).end(String(e));
    }
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

const errors = [];
const logs = [];

function attachDiagnostics(page, tag) {
  page.on('console', (msg) => {
    const type = msg.type();
    const text = msg.text();
    logs.push(`[${tag}] ${type}: ${text}`);
    if (type === 'error') errors.push(`[${tag}] console.error: ${text}`);
  });
  page.on('pageerror', (err) => {
    errors.push(`[${tag}] pageerror: ${err.message}`);
  });
  page.on('requestfailed', (req) => {
    errors.push(`[${tag}] requestfailed: ${req.url()} ${req.failure()?.errorText || ''}`);
  });
}

// Records whether the cover really asks for fullscreen and a landscape lock.
const PROBE_SCRIPT = () => {
  window.__probe = { fsRequested: 0, orientationLock: [], hasLock: false, hasFs: false };
  try {
    const origFs = Element.prototype.requestFullscreen;
    if (origFs) {
      window.__probe.hasFs = true;
      Element.prototype.requestFullscreen = function (...args) {
        window.__probe.fsRequested++;
        try {
          const p = origFs.apply(this, args);
          if (p && typeof p.catch === 'function') p.catch(() => {});
          return p;
        } catch (e) {
          return Promise.reject(e);
        }
      };
    }
  } catch {
    /* ignore */
  }
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      window.__probe.hasLock = true;
      const origLock = screen.orientation.lock.bind(screen.orientation);
      screen.orientation.lock = (o) => {
        window.__probe.orientationLock.push(o);
        try {
          const p = origLock(o);
          if (p && typeof p.catch === 'function') p.catch(() => {});
          return p;
        } catch (e) {
          return Promise.reject(e);
        }
      };
    }
  } catch {
    /* ignore */
  }
};

const SHOTS = [
  { tag: 'heart', t: 9, act: 'heart', cue: 0, settle: 2100 },
  { tag: 'heart-close', t: 23, act: 'heart', cue: 1, settle: 2300 },
  { tag: 'garden', t: 44, act: 'garden', cue: 2, settle: 2500 },
  { tag: 'meadow', t: 66, act: 'meadow', cue: 3, settle: 2500 },
  { tag: 'blue', t: 97, act: 'blue', cue: 4, settle: 2500 },
  { tag: 'blue-cap', t: 106, act: 'blue', cue: 5, settle: 1900 },
  { tag: 'lake', t: 143, act: 'lake', cue: 6, settle: 2500 },
  { tag: 'lantern', t: 158, act: 'lake', cue: 7, settle: 1900 },
  { tag: 'fireworks', t: 202, act: 'midnight', cue: 8, settle: 4300 },
  { tag: 'toast', t: 222, act: 'midnight', cue: 9, settle: 2700 },
  { tag: 'wish', t: 281, act: 'wish', cue: 10, settle: 2700 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function measureFps(page, ms = 1800) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        let frames = 0;
        const t0 = performance.now();
        function tick(t) {
          frames++;
          if (t - t0 < ms) requestAnimationFrame(tick);
          else resolve(frames / ((t - t0) / 1000));
        }
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

async function cueState(page, index) {
  return page.evaluate((index) => {
    const cues = Array.from(document.querySelectorAll('.cue'));
    const el = cues[index];
    if (!el) return { missing: true };
    const lns = Array.from(el.querySelectorAll('.ln')).map((n) => {
      const cs = getComputedStyle(n);
      const r = n.getBoundingClientRect();
      return {
        text: n.textContent.trim().slice(0, 34),
        opacity: +(+cs.opacity).toFixed(2),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        left: Math.round(r.left),
        right: Math.round(r.right),
      };
    });
    const rect = el.getBoundingClientRect();
    const others = cues
      .map((c, i) => {
        if (i === index) return null;
        if (getComputedStyle(c).visibility === 'hidden') return null;
        const max = Math.max(
          0,
          ...Array.from(c.querySelectorAll('.ln')).map((n) => +getComputedStyle(n).opacity),
        );
        return max > 0.06 ? { i, max: +max.toFixed(2) } : null;
      })
      .filter(Boolean);
    return {
      visibility: getComputedStyle(el).visibility,
      lines: lns,
      rect: {
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
      },
      others,
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      act: document.body.dataset.act,
      phase: document.body.dataset.phase,
      time: document.getElementById('time').textContent,
      scrollW: document.documentElement.scrollWidth,
    };
  }, index);
}

function checkCue(tag, shot, st) {
  const flags = [];
  if (st.missing) {
    errors.push(`[${tag}] ${shot.tag}: cue ${shot.cue} is missing`);
    return flags;
  }
  if (st.visibility === 'hidden') flags.push('CUE HIDDEN');
  if (st.lines.some((l) => l.opacity < 0.85)) flags.push(`LINE OPACITY ${st.lines.map((l) => l.opacity).join('/')}`);
  for (const l of st.lines) {
    if (l.top < -1) flags.push(`TOP CLIP ${l.top}`);
    if (l.bottom > st.innerH + 1) flags.push(`BOTTOM CLIP ${l.bottom}>${st.innerH}`);
    if (l.left < -1) flags.push(`LEFT CLIP ${l.left}`);
    if (l.right > st.innerW + 1) flags.push(`RIGHT CLIP ${l.right}>${st.innerW}`);
  }
  if (st.rect.left < 0) flags.push(`CUE LEFT ${st.rect.left}`);
  if (st.rect.right > st.innerW + 1) flags.push(`CUE RIGHT ${st.rect.right}>${st.innerW}`);
  if (st.others.length) flags.push(`OTHER CUES ${JSON.stringify(st.others)}`);
  if (st.act !== shot.act) flags.push(`ACT=${st.act}≠${shot.act}`);
  if (st.phase !== 'film') flags.push(`PHASE=${st.phase}`);
  if (st.scrollW > st.innerW + 1) flags.push(`H-OVERFLOW ${st.scrollW}>${st.innerW}`);
  const ops = st.lines.map((l) => l.opacity).join('/');
  const box = `[${Math.min(...st.lines.map((l) => l.left))},${Math.min(...st.lines.map((l) => l.top))} → ${Math.max(
    ...st.lines.map((l) => l.right),
  )},${Math.max(...st.lines.map((l) => l.bottom))}]`;
  console.log(
    `[${tag}] ${shot.tag.padEnd(11)} t=${String(shot.t).padStart(3)} act=${st.act.padEnd(8)} op=${ops} box=${box} vp=${st.innerW}x${st.innerH}${
      flags.length ? '  ⚠ ' + flags.join(' · ') : ''
    }`,
  );
  if (flags.length) errors.push(`[${tag}] ${shot.tag}: ${flags.join(' · ')}`);
  return flags;
}

async function runDesktop(browser, { baseUrl }) {
  const tag = 'desktop';
  const viewport = { width: 1440, height: 900 };
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  const page = await context.newPage();
  await page.addInitScript(PROBE_SCRIPT);
  attachDiagnostics(page, tag);

  const t0 = Date.now();
  await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => document.body.classList.contains('is-ready') && !document.getElementById('boot'),
    null,
    { timeout: 30000 },
  );
  const bootMs = Date.now() - t0;
  await page.waitForTimeout(1700);
  await page.screenshot({ path: path.join(outDir, `${tag}-00-cover.png`) });

  const info = await page.evaluate(() => ({
    webgl: !document.body.classList.contains('no-webgl'),
    renderer: (() => {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        if (!gl) return 'none';
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      } catch {
        return 'unknown';
      }
    })(),
    duration: window.__bloom ? window.__bloom.film.duration : null,
    cues: window.__bloom ? window.__bloom.film.cues.length : null,
    title: document.getElementById('intro-title')?.textContent,
    phase: document.body.dataset.phase,
  }));
  console.log(
    `[${tag}] boot ${bootMs}ms · webgl=${info.webgl} · renderer="${info.renderer}" · film=${info.duration}s in ${info.cues} lines · cover="${info.title}"`,
  );
  if (!info.webgl) errors.push(`[${tag}] WebGL was unavailable in the desktop pass`);
  if (info.duration !== 300) errors.push(`[${tag}] expected a 300 s film, got ${info.duration}`);
  if (info.phase !== 'intro') errors.push(`[${tag}] phase before the cover click was ${info.phase}`);

  // click the cover → fullscreen + landscape lock + a 3 · 2 · 1 countdown, then the film rolls
  await page.mouse.click(viewport.width * 0.72, viewport.height * 0.36);
  await page.waitForTimeout(320);
  const cdStart = await page.evaluate(() => ({
    counting: document.body.classList.contains('is-counting'),
    num: document.getElementById('countdown-num').textContent,
    phase: window.__bloom.state().phase,
    t: window.__bloom.state().t,
  }));
  console.log(`[${tag}] countdown → counting=${cdStart.counting} num=${cdStart.num} phase=${cdStart.phase} t=${cdStart.t.toFixed(2)}`);
  if (!cdStart.counting || cdStart.num !== '3') errors.push(`[${tag}] 3·2·1 countdown did not start (counting=${cdStart.counting}, num=${cdStart.num})`);
  if (cdStart.phase !== 'film') errors.push(`[${tag}] cover click did not enter the film`);
  await page.waitForFunction(
    () => {
      const n = document.getElementById('countdown-num').textContent;
      return n === '2' || n === '1';
    },
    null,
    { timeout: 2600 },
  );
  const cdMid = await page.evaluate(() => ({
    num: document.getElementById('countdown-num').textContent,
    t: window.__bloom.state().t,
  }));
  console.log(`[${tag}] countdown ticked → ${cdMid.num} (film clock still at ${cdMid.t.toFixed(2)}s)`);
  if (cdMid.t > 0.35) errors.push(`[${tag}] film clock moved during the countdown (t=${cdMid.t.toFixed(2)})`);
  await page.waitForFunction(() => !document.body.classList.contains('is-counting'), null, { timeout: 5000 });
  await page.waitForTimeout(350);
  const afterEnter = await page.evaluate(() => {
    const i = document.getElementById('intro');
    return {
      phase: document.body.dataset.phase,
      introGone: !i || i.hidden || getComputedStyle(i).visibility === 'hidden' || getComputedStyle(i).opacity === '0',
      probe: window.__probe,
      fs: !!document.fullscreenElement,
      fsBtn: document.getElementById('btn-fs').getAttribute('aria-pressed'),
      t: window.__bloom.state().t,
      timeText: document.getElementById('time').textContent,
      valueNow: +document.getElementById('track').getAttribute('aria-valuenow'),
    };
  });
  console.log(
    `[${tag}] enter → phase=${afterEnter.phase} introGone=${afterEnter.introGone} fsRequested=${afterEnter.probe.fsRequested} lock=${JSON.stringify(
      afterEnter.probe.orientationLock,
    )} fullscreen=${afterEnter.fs} t=${afterEnter.t.toFixed(2)}s`,
  );
  if (afterEnter.phase !== 'film') errors.push(`[${tag}] cover click did not start the film (phase=${afterEnter.phase})`);
  if (!afterEnter.introGone) errors.push(`[${tag}] cover did not dismiss`);
  if (afterEnter.probe.hasFs && afterEnter.probe.fsRequested < 1) errors.push(`[${tag}] cover never requested fullscreen`);
  if (afterEnter.probe.hasLock && !afterEnter.probe.orientationLock.includes('landscape'))
    errors.push(`[${tag}] cover never requested a landscape lock`);
  if (afterEnter.fsBtn !== String(afterEnter.fs)) errors.push(`[${tag}] fullscreen button state out of sync`);
  await page.waitForFunction(() => window.__bloom.state().t > 0.8, null, { timeout: 8000 });
  const advanced = await page.evaluate(() => ({
    t: window.__bloom.state().t,
    valueNow: +document.getElementById('track').getAttribute('aria-valuenow'),
    timeText: document.getElementById('time').textContent,
  }));
  if (!(advanced.t > 0.8)) errors.push(`[${tag}] film clock did not advance (t=${advanced.t})`);
  if (!/^0:0\d \/ 5:00$/.test(advanced.timeText)) errors.push(`[${tag}] unexpected time readout "${advanced.timeText}"`);
  console.log(`[${tag}] clock running · ${advanced.timeText} · aria-valuenow=${advanced.valueNow}`);

  // chrome shows on movement, fades out while the film plays, returns on movement
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.waitForTimeout(850);
  const chromeVisible = await page.evaluate(() => ({
    idle: document.body.classList.contains('is-idle'),
    top: +getComputedStyle(document.getElementById('chrome-top')).opacity,
    bottom: +getComputedStyle(document.getElementById('chrome-bottom')).opacity,
  }));
  console.log(`[${tag}] chrome visible: top=${chromeVisible.top} bottom=${chromeVisible.bottom} idle=${chromeVisible.idle}`);
  if (chromeVisible.idle || chromeVisible.top < 0.9 || chromeVisible.bottom < 0.9)
    errors.push(`[${tag}] chrome should be visible after pointer movement`);
  await page.waitForTimeout(4200);
  const chromeIdle = await page.evaluate(() => ({
    idle: document.body.classList.contains('is-idle'),
    top: +getComputedStyle(document.getElementById('chrome-top')).opacity,
    bottom: +getComputedStyle(document.getElementById('chrome-bottom')).opacity,
  }));
  console.log(`[${tag}] chrome idle: top=${chromeIdle.top} bottom=${chromeIdle.bottom} idle=${chromeIdle.idle}`);
  if (!chromeIdle.idle || chromeIdle.top > 0.15 || chromeIdle.bottom > 0.15)
    errors.push(`[${tag}] chrome did not fade out while playing`);
  await page.screenshot({ path: path.join(outDir, `${tag}-01-clean.png`) });
  await page.mouse.move(viewport.width / 2 + 3, viewport.height / 2 + 2);
  await page.waitForTimeout(750);
  const woke = await page.evaluate(() => ({
    idle: document.body.classList.contains('is-idle'),
    top: +getComputedStyle(document.getElementById('chrome-top')).opacity,
  }));
  if (woke.idle || woke.top < 0.9) errors.push(`[${tag}] chrome did not come back on pointer movement`);

  // tapping the picture hides the chrome when it is up, and brings it back when it is hidden
  await page.mouse.click(viewport.width * 0.5, viewport.height * 0.45);
  await page.waitForTimeout(750);
  const tapHide = await page.evaluate(() => ({
    idle: document.body.classList.contains('is-idle'),
    top: +getComputedStyle(document.getElementById('chrome-top')).opacity,
    bottom: +getComputedStyle(document.getElementById('chrome-bottom')).opacity,
  }));
  if (!tapHide.idle || tapHide.top > 0.15 || tapHide.bottom > 0.15)
    errors.push(`[${tag}] tapping the picture did not hide the chrome (idle=${tapHide.idle}, top=${tapHide.top})`);
  await page.mouse.click(viewport.width * 0.5, viewport.height * 0.45);
  await page.waitForTimeout(750);
  const tapShow = await page.evaluate(() => ({
    idle: document.body.classList.contains('is-idle'),
    top: +getComputedStyle(document.getElementById('chrome-top')).opacity,
  }));
  if (tapShow.idle || tapShow.top < 0.9) errors.push(`[${tag}] tapping again did not bring the chrome back`);
  console.log(`[${tag}] tap toggles chrome ok`);

  // play / pause
  await page.click('#btn-play');
  await page.waitForTimeout(250);
  const p1 = await page.evaluate(() => ({ paused: window.__bloom.state().paused, cls: document.body.classList.contains('is-paused'), t: window.__bloom.state().t }));
  await page.waitForTimeout(700);
  const p2 = await page.evaluate(() => ({ t: window.__bloom.state().t }));
  if (!p1.paused || !p1.cls) errors.push(`[${tag}] pause did not freeze the film`);
  if (Math.abs(p2.t - p1.t) > 0.05) errors.push(`[${tag}] clock moved while paused (${p1.t.toFixed(2)} → ${p2.t.toFixed(2)})`);
  await page.click('#btn-play');
  await page.waitForTimeout(650);
  const p3 = await page.evaluate(() => ({ paused: window.__bloom.state().paused, cls: document.body.classList.contains('is-paused'), t: window.__bloom.state().t }));
  if (p3.paused || p3.cls) errors.push(`[${tag}] play did not resume the film`);
  if (p3.t <= p2.t + 0.3) errors.push(`[${tag}] clock did not resume after pause`);
  console.log(`[${tag}] pause/resume ok (${p1.t.toFixed(2)} → frozen → ${p3.t.toFixed(2)})`);

  // scrub by dragging along the track
  const trackBox = await page.locator('#track').boundingBox();
  const ty = trackBox.y + trackBox.height / 2;
  await page.mouse.move(trackBox.x + trackBox.width * 0.2, ty);
  await page.mouse.down();
  await page.mouse.move(trackBox.x + trackBox.width * 0.34, ty, { steps: 6 });
  const whileScrub = await page.evaluate(() => ({ t: window.__bloom.state().t, paused: window.__bloom.state().paused }));
  await page.screenshot({ path: path.join(outDir, `${tag}-02-scrub.png`) });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const afterScrub = await page.evaluate(() => ({
    t: window.__bloom.state().t,
    paused: window.__bloom.state().paused,
    valueNow: +document.getElementById('track').getAttribute('aria-valuenow'),
    valueText: document.getElementById('track').getAttribute('aria-valuetext'),
  }));
  const scrubTarget = 0.34 * 300;
  if (Math.abs(whileScrub.t - scrubTarget) > 4) errors.push(`[${tag}] scrub landed at ${whileScrub.t.toFixed(1)}s, expected ~${scrubTarget}s`);
  if (!whileScrub.paused) errors.push(`[${tag}] film was not held while scrubbing`);
  if (afterScrub.paused) errors.push(`[${tag}] film stayed paused after scrubbing`);
  if (Math.abs(afterScrub.valueNow - afterScrub.t) > 1.5) errors.push(`[${tag}] aria-valuenow ${afterScrub.valueNow} out of sync with t=${afterScrub.t.toFixed(1)}`);
  console.log(`[${tag}] scrub → ${whileScrub.t.toFixed(1)}s held, released at ${afterScrub.t.toFixed(1)}s · ${afterScrub.valueText}`);

  // keyboard: → skips ~5 s; space toggles pause (focus the track)
  await page.focus('#track');
  const k0 = await page.evaluate(() => window.__bloom.state().t);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(120);
  const k1 = await page.evaluate(() => window.__bloom.state().t);
  if (k1 - k0 < 4.5 || k1 - k0 > 7) errors.push(`[${tag}] ArrowRight moved ${ (k1 - k0).toFixed(2) }s`);
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  const kPaused = await page.evaluate(() => window.__bloom.state().paused);
  if (!kPaused) errors.push(`[${tag}] Space on the track did not pause`);
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  const kResumed = await page.evaluate(() => window.__bloom.state().paused);
  if (kResumed) errors.push(`[${tag}] second Space did not resume`);
  console.log(`[${tag}] keyboard ok (→ ${ (k1 - k0).toFixed(2) }s, space toggles pause)`);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());

  // sound: no on-screen toggle any more (on by default); M still mutes / unmutes quietly
  if (await page.$('#btn-sound')) errors.push(`[${tag}] the sound button should have been removed`);
  await page.keyboard.press('m');
  await page.waitForTimeout(180);
  const muteToast = await page.evaluate(() => (document.getElementById('toast').classList.contains('is-show') ? document.getElementById('toast').textContent : ''));
  await page.keyboard.press('m');
  await page.waitForTimeout(180);
  const unmuteToast = await page.evaluate(() => (document.getElementById('toast').classList.contains('is-show') ? document.getElementById('toast').textContent : ''));
  if (muteToast !== 'Sound off' || unmuteToast !== 'Sound on') errors.push(`[${tag}] M mute toggle broke ("${muteToast}"/"${unmuteToast}")`);
  console.log(`[${tag}] sound default-on ok (no button, M: "${muteToast}" → "${unmuteToast}")`);

  // fullscreen button: toggles out of (or into) fullscreen and keeps aria in sync
  const fsSnap = () =>
    page.evaluate(() => ({
      fs: !!document.fullscreenElement,
      req: window.__probe.fsRequested,
      pressed: document.getElementById('btn-fs').getAttribute('aria-pressed'),
    }));
  const fs0 = await fsSnap();
  await page.click('#btn-fs');
  await page.waitForTimeout(650);
  const fs1 = await fsSnap();
  if (fs1.pressed !== String(fs1.fs)) errors.push(`[${tag}] fullscreen button aria-pressed out of sync after toggle`);
  if (fs0.fs) {
    if (fs1.fs) errors.push(`[${tag}] fullscreen button did not exit fullscreen`);
    await page.click('#btn-fs');
    await page.waitForTimeout(650);
    const fs2 = await fsSnap();
    if (fs2.req <= fs1.req) errors.push(`[${tag}] fullscreen button did not request fullscreen`);
    if (fs2.pressed !== String(fs2.fs)) errors.push(`[${tag}] fullscreen button aria-pressed out of sync after re-entering`);
    if (fs2.fs) {
      await page.click('#btn-fs');
      await page.waitForTimeout(650);
      const fs3 = await fsSnap();
      if (fs3.fs) errors.push(`[${tag}] fullscreen button did not exit fullscreen again`);
    }
  } else if (fs1.req <= fs0.req) {
    errors.push(`[${tag}] fullscreen button did not request fullscreen`);
  }
  console.log(`[${tag}] fullscreen button ok (start=${fs0.fs}, requests=${fs0.req}→${fs1.req}, after=${fs1.fs})`);

  // the long take: every world and every line
  for (let i = 0; i < SHOTS.length; i++) {
    const shot = SHOTS[i];
    await page.evaluate((t) => window.__bloom.seek(t), shot.t);
    await page.waitForTimeout(shot.settle);
    const st = await cueState(page, shot.cue);
    checkCue(tag, shot, st);
    await page.screenshot({ path: path.join(outDir, `${tag}-${String(i + 3).padStart(2, '0')}-${shot.tag}.png`) });

    if (shot.tag === 'fireworks') {
      // tap the night sky → an extra firework bursts
      const vp = viewport;
      await page.mouse.click(vp.width * 0.62, vp.height * 0.26);
      await page.waitForTimeout(150);
      await page.mouse.click(vp.width * 0.34, vp.height * 0.22);
      await page.waitForTimeout(1700);
      await page.screenshot({ path: path.join(outDir, `${tag}-09b-fireworks-tap.png`) });
    }
  }

  // fps probe (headless Intel UHD — informational only)
  await page.evaluate(() => window.__bloom.seek(66));
  await page.waitForTimeout(2200);
  const fpsMeadow = await measureFps(page);
  await page.evaluate(() => window.__bloom.seek(205));
  await page.waitForTimeout(3000);
  const fpsFw = await measureFps(page);
  console.log(
    `[${tag}] rAF fps — garden/meadow: ${fpsMeadow.toFixed(1)} · fireworks: ${fpsFw.toFixed(1)} (headless, informational)`,
  );

  // closing card
  await page.evaluate(() => window.__bloom.seek(300));
  await page.waitForTimeout(2000);
  const endState = await page.evaluate(() => {
    const end = document.getElementById('end');
    const cs = getComputedStyle(end);
    const r = end.getBoundingClientRect();
    const btns = Array.from(end.querySelectorAll('button')).map((b) => {
      const br = b.getBoundingClientRect();
      return { id: b.id, top: Math.round(br.top), bottom: Math.round(br.bottom), left: Math.round(br.left), right: Math.round(br.right) };
    });
    return {
      ended: document.body.classList.contains('is-ended'),
      open: end.classList.contains('is-open'),
      ariaHidden: end.getAttribute('aria-hidden'),
      opacity: +(+cs.opacity).toFixed(2),
      visibility: cs.visibility,
      rect: { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) },
      btns,
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      time: document.getElementById('time').textContent,
      valueNow: +document.getElementById('track').getAttribute('aria-valuenow'),
      phase: document.body.dataset.phase,
      active: document.activeElement ? document.activeElement.id : '',
    };
  });
  console.log(
    `[${tag}] end card → ended=${endState.ended} open=${endState.open} op=${endState.opacity} ${endState.time} focus=${endState.active || '(none)'}`,
  );
  if (!endState.ended || !endState.open || endState.ariaHidden !== 'false') errors.push(`[${tag}] end card did not open at 5:00`);
  if (endState.opacity < 0.9 || endState.visibility === 'hidden') errors.push(`[${tag}] end card is not visible`);
  if (!/^5:00 \/ 5:00$/.test(endState.time)) errors.push(`[${tag}] end readout is "${endState.time}"`);
  if (endState.valueNow !== 300) errors.push(`[${tag}] end aria-valuenow=${endState.valueNow}`);
  for (const b of endState.btns) {
    if (b.left < 0 || b.right > endState.innerW + 1 || b.top < 0 || b.bottom > endState.innerH + 1)
      errors.push(`[${tag}] end button ${b.id} clipped ${JSON.stringify(b)} vp=${endState.innerW}x${endState.innerH}`);
  }
  await page.screenshot({ path: path.join(outDir, `${tag}-16-end.png`) });

  await page.click('#btn-share');
  await page.waitForTimeout(650);
  const toastShown = await page.evaluate(() => document.getElementById('toast').classList.contains('is-show'));
  const toastText = await page.textContent('#toast');
  console.log(`[${tag}] share toast shown=${toastShown} "${toastText}"`);
  if (!toastShown) errors.push(`[${tag}] share toast did not appear`);
  await page.screenshot({ path: path.join(outDir, `${tag}-17-end-share.png`) });

  await page.click('#btn-replay');
  await page.waitForTimeout(350);
  const replayCd = await page.evaluate(() => ({
    counting: document.body.classList.contains('is-counting'),
    num: document.getElementById('countdown-num').textContent,
    open: document.getElementById('end').classList.contains('is-open'),
    ended: document.body.classList.contains('is-ended'),
  }));
  if (!replayCd.counting || replayCd.num !== '3') errors.push(`[${tag}] replay did not show the 3·2·1 countdown`);
  if (replayCd.open || replayCd.ended) errors.push(`[${tag}] end card did not close when replaying`);
  await page.waitForFunction(
    () => !document.body.classList.contains('is-counting') && window.__bloom.state().phase === 'film',
    null,
    { timeout: 6000 },
  );
  await page.waitForTimeout(900);
  const replayState = await page.evaluate(() => ({
    ended: document.body.classList.contains('is-ended'),
    open: document.getElementById('end').classList.contains('is-open'),
    phase: window.__bloom.state().phase,
    t: window.__bloom.state().t,
    act: document.body.dataset.act,
    paused: window.__bloom.state().paused,
  }));
  await page.waitForTimeout(700);
  const replayLater = await page.evaluate(() => ({ t: window.__bloom.state().t }));
  console.log(`[${tag}] replay → phase=${replayState.phase} t=${replayState.t.toFixed(2)}s act=${replayState.act}`);
  if (replayState.ended || replayState.open || replayState.phase !== 'film')
    errors.push(`[${tag}] replay did not return to the start (phase=${replayState.phase})`);
  if (replayState.t > 4 || replayState.act !== 'heart') errors.push(`[${tag}] replay started at t=${replayState.t.toFixed(2)} act=${replayState.act}`);
  if (replayLater.t <= replayState.t + 0.3) errors.push(`[${tag}] film is not playing after replay`);
  await page.screenshot({ path: path.join(outDir, `${tag}-18-replay.png`) });

  await context.close();
}

async function runMobile(browser, { baseUrl }) {
  const tag = 'mobile';
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  await page.addInitScript(PROBE_SCRIPT);
  attachDiagnostics(page, tag);

  const t0 = Date.now();
  await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => document.body.classList.contains('is-ready') && !document.getElementById('boot'),
    null,
    { timeout: 30000 },
  );
  const bootMs = Date.now() - t0;
  await page.waitForTimeout(1600);
  await page.screenshot({ path: path.join(outDir, `${tag}-00-cover.png`) });

  const cover = await page.evaluate(() => {
    const items = ['.intro__kicker', '.intro__title', '.intro__sub', '.enter', '.intro__foot'].map((sel) => {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { sel, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), op: +(+cs.opacity).toFixed(2) };
    });
    return { items, w: window.innerWidth, h: window.innerHeight, scrollW: document.documentElement.scrollWidth };
  });
  const bad = cover.items.filter((it) => it.op < 0.85 || it.top < -1 || it.left < -1 || it.bottom > cover.h + 1 || it.right > cover.w + 1);
  console.log(`[${tag}] boot ${bootMs}ms · cover ${cover.w}x${cover.h} · items in frame=${cover.items.length - bad.length}/${cover.items.length}`);
  for (const it of bad) errors.push(`[${tag}] cover item ${it.sel} off-screen or hidden ${JSON.stringify(it)}`);
  if (cover.scrollW > cover.w + 1) errors.push(`[${tag}] cover overflows horizontally (${cover.scrollW}>${cover.w})`);

  // tap the cover → fullscreen + landscape lock requested → rotate gate holds the film
  await page.touchscreen.tap(195, 300);
  await page.waitForTimeout(1000);
  const gated = await page.evaluate(() => {
    const rot = document.getElementById('rotate');
    const btn = document.getElementById('btn-portrait').getBoundingClientRect();
    return {
      phase: document.body.dataset.phase,
      rotating: document.body.classList.contains('is-rotating'),
      gateOpen: rot.classList.contains('is-open'),
      gateAria: rot.getAttribute('aria-hidden'),
      paused: window.__bloom.state().paused,
      t: window.__bloom.state().t,
      probe: window.__probe,
      btn: { top: Math.round(btn.top), bottom: Math.round(btn.bottom), left: Math.round(btn.left), right: Math.round(btn.right) },
      w: window.innerWidth,
      h: window.innerHeight,
    };
  });
  console.log(
    `[${tag}] tap cover → phase=${gated.phase} gate=${gated.gateOpen} paused=${gated.paused} t=${gated.t.toFixed(2)} fsRequested=${gated.probe.fsRequested} lock=${JSON.stringify(
      gated.probe.orientationLock,
    )}`,
  );
  if (gated.phase !== 'film') errors.push(`[${tag}] tapping the cover did not start the film`);
  if (gated.probe.hasFs && gated.probe.fsRequested < 1) errors.push(`[${tag}] tapping the cover never requested fullscreen`);
  if (gated.probe.hasLock && !gated.probe.orientationLock.includes('landscape'))
    errors.push(`[${tag}] tapping the cover never requested a landscape lock`);
  if (!gated.gateOpen || !gated.rotating || gated.gateAria !== 'false')
    errors.push(`[${tag}] portrait rotate gate did not appear`);
  if (!gated.paused) errors.push(`[${tag}] film was not held behind the rotate gate`);
  if (gated.btn.left < 0 || gated.btn.right > gated.w || gated.btn.top < 0 || gated.btn.bottom > gated.h)
    errors.push(`[${tag}] portrait button clipped ${JSON.stringify(gated.btn)}`);
  await page.screenshot({ path: path.join(outDir, `${tag}-01-rotate.png`) });

  // choose portrait anyway → the 3·2·1 countdown runs, then the film resumes
  await page.tap('#btn-portrait');
  await page.waitForTimeout(600);
  const ungated = await page.evaluate(() => ({
    rotating: document.body.classList.contains('is-rotating'),
    gateOpen: document.getElementById('rotate').classList.contains('is-open'),
    counting: document.body.classList.contains('is-counting'),
    num: document.getElementById('countdown-num').textContent,
  }));
  if (ungated.rotating || ungated.gateOpen) errors.push(`[${tag}] rotate gate did not release the film`);
  await page.waitForFunction(() => !document.body.classList.contains('is-counting'), null, { timeout: 6500 });
  await page.waitForTimeout(700);
  const moving = await page.evaluate(() => ({ t: window.__bloom.state().t, paused: window.__bloom.state().paused }));
  if (moving.paused) errors.push(`[${tag}] film stayed paused after the rotate gate and countdown`);
  if (moving.t <= 0.2) errors.push(`[${tag}] film did not resume after the rotate gate (t=${moving.t.toFixed(2)})`);
  console.log(`[${tag}] portrait mode allowed → countdown ${ungated.num} → playing (t=${moving.t.toFixed(2)}s)`);

  // portrait shots (everything must stay in a 390 px frame)
  const portraitShots = [
    { tag: 'heart', t: 9, act: 'heart', cue: 0, settle: 2200 },
    { tag: 'blue-cap', t: 106, act: 'blue', cue: 5, settle: 1900 },
    { tag: 'fireworks', t: 202, act: 'midnight', cue: 8, settle: 4300 },
    { tag: 'wish', t: 281, act: 'wish', cue: 10, settle: 2700 },
  ];
  for (let i = 0; i < portraitShots.length; i++) {
    const shot = portraitShots[i];
    await page.evaluate((t) => window.__bloom.seek(t), shot.t);
    await page.waitForTimeout(shot.settle);
    const st = await cueState(page, shot.cue);
    checkCue(tag, shot, st);
    await page.screenshot({ path: path.join(outDir, `${tag}-${String(i + 2).padStart(2, '0')}-${shot.tag}.png`) });
  }

  // rotate to landscape (phone sideways)
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(900);
  const land = await page.evaluate(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
    rotating: document.body.classList.contains('is-rotating'),
    gateOpen: document.getElementById('rotate').classList.contains('is-open'),
    scrollW: document.documentElement.scrollWidth,
  }));
  console.log(`[${tag}] landscape ${land.w}x${land.h} · gate=${land.gateOpen} scrollW=${land.scrollW}`);
  if (land.w !== 844 || land.h !== 390) errors.push(`[${tag}] landscape viewport did not apply`);
  if (land.gateOpen || land.rotating) errors.push(`[${tag}] rotate gate stayed open in landscape`);
  if (land.scrollW > land.w + 1) errors.push(`[${tag}] landscape overflows horizontally (${land.scrollW}>${land.w})`);

  const landShots = [
    { tag: 'garden', t: 44, act: 'garden', cue: 2, settle: 2500 },
    { tag: 'fireworks', t: 202, act: 'midnight', cue: 8, settle: 4300 },
  ];
  // keep the chrome visible for one landscape frame, then let it hide
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  for (let i = 0; i < landShots.length; i++) {
    const shot = landShots[i];
    await page.evaluate((t) => window.__bloom.seek(t), shot.t);
    await page.waitForTimeout(shot.settle);
    const st = await cueState(page, shot.cue);
    checkCue(tag, shot, st);
    await page.screenshot({ path: path.join(outDir, `${tag}-${String(i + 7).padStart(2, '0')}-land-${shot.tag}.png`) });
  }

  // closing card in landscape
  await page.evaluate(() => window.__bloom.seek(300));
  await page.waitForTimeout(1900);
  const endLand = await page.evaluate(() => {
    const end = document.getElementById('end');
    const title = document.getElementById('end-title').getBoundingClientRect();
    const btns = Array.from(end.querySelectorAll('button')).map((b) => {
      const br = b.getBoundingClientRect();
      return { id: b.id, top: Math.round(br.top), bottom: Math.round(br.bottom), left: Math.round(br.left), right: Math.round(br.right) };
    });
    return {
      open: end.classList.contains('is-open'),
      title: { top: Math.round(title.top), bottom: Math.round(title.bottom), left: Math.round(title.left), right: Math.round(title.right) },
      btns,
      w: window.innerWidth,
      h: window.innerHeight,
    };
  });
  console.log(`[${tag}] landscape end card open=${endLand.open} title=[${endLand.title.left},${endLand.title.top} → ${endLand.title.right},${endLand.title.bottom}]`);
  if (!endLand.open) errors.push(`[${tag}] end card did not open in landscape`);
  if (endLand.title.top < -1 || endLand.title.bottom > endLand.h + 1 || endLand.title.left < -1 || endLand.title.right > endLand.w + 1)
    errors.push(`[${tag}] landscape end title clipped ${JSON.stringify(endLand.title)} vp=${endLand.w}x${endLand.h}`);
  for (const b of endLand.btns) {
    if (b.left < 0 || b.right > endLand.w + 1 || b.top < 0 || b.bottom > endLand.h + 1)
      errors.push(`[${tag}] landscape end button ${b.id} clipped ${JSON.stringify(b)}`);
  }
  await page.screenshot({ path: path.join(outDir, `${tag}-09-land-end.png`) });

  await context.close();
}

async function runFallback({ baseUrl }) {
  const tag = 'fallback';
  const args = ['--disable-webgl', '--disable-webgl2', '--disable-3d-apis'];
  const browser = await chromium.launch({ executablePath, headless: true, args });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    attachDiagnostics(page, tag);
    await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => document.body.classList.contains('is-ready') && !document.getElementById('boot'),
      null,
      { timeout: 30000 },
    );
    await page.waitForTimeout(1500);
    const pre = await page.evaluate(() => ({
      noWebgl: document.body.classList.contains('no-webgl'),
      phase: document.body.dataset.phase,
      hasStage: !!(window.__bloom && window.__bloom.stage),
    }));
    console.log(`[${tag}] no-webgl=${pre.noWebgl} phase=${pre.phase} fallbackClock=${pre.hasStage}`);
    if (!pre.noWebgl) errors.push(`[${tag}] WebGL-disabled browser did not switch to the fallback`);
    await page.screenshot({ path: path.join(outDir, `${tag}-00-cover.png`) });

    await page.mouse.click(1440 * 0.72, 900 * 0.36);
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__bloom.seek(9));
    await page.waitForTimeout(1900);
    const st = await cueState(page, 0);
    checkCue(tag, { tag: 'heart', t: 9, act: 'heart', cue: 0 }, st);
    await page.screenshot({ path: path.join(outDir, `${tag}-01-heart.png`) });

    await page.evaluate(() => window.__bloom.seek(205));
    await page.waitForTimeout(1700);
    const st2 = await cueState(page, 8);
    checkCue(tag, { tag: 'midnight', t: 205, act: 'midnight', cue: 8 }, st2);
    await page.screenshot({ path: path.join(outDir, `${tag}-02-midnight.png`) });

    const tBefore = await page.evaluate(() => window.__bloom.state().t);
    await page.waitForTimeout(500);
    const tAfter = await page.evaluate(() => window.__bloom.state().t);
    if (tAfter <= tBefore + 0.2) errors.push(`[${tag}] fallback clock did not advance`);
    await context.close();
  } finally {
    await browser.close();
  }
}

async function main() {
  const gl = process.env.GL || 'd3d11';
  const args = [
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--enable-unsafe-swiftshader',
    `--use-angle=${gl}`,
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ];
  const browser = await chromium.launch({ executablePath, headless: true, args });
  const { server, port } = await startServer(0);
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`Serving dist at ${baseUrl} · browser: ${executablePath} · GL=${gl}`);

  try {
    await runDesktop(browser, { baseUrl });
    if (!process.env.SKIP_MOBILE) await runMobile(browser, { baseUrl });
  } finally {
    await browser.close();
  }
  if (!process.env.SKIP_FALLBACK) {
    try {
      await runFallback({ baseUrl });
    } catch (err) {
      errors.push(`[fallback] pass failed: ${err.message}`);
    }
  }
  server.close();

  fs.writeFileSync(path.join(outDir, 'console.log'), logs.join('\n'));
  fs.writeFileSync(path.join(outDir, 'errors.log'), errors.join('\n'));

  const warnings = logs.filter((l) => /warning/i.test(l));
  if (warnings.length) console.log(`\n${warnings.length} console warning(s):\n` + warnings.slice(0, 8).join('\n'));
  if (errors.length) {
    console.error(`\n✗ ${errors.length} problem(s):\n` + errors.join('\n'));
    process.exit(1);
  }
  console.log('\n✓ Smoke test passed — film plays end to end, every line is framed, controls and fallback OK.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
