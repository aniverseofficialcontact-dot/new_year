// ─────────────────────────────────────────────────────────────────────────────
//  Smoke test + visual capture for Bloom.
//  Serves ./dist, opens it in Microsoft Edge (Playwright), walks every chapter,
//  checks for console errors, tests the interactions and saves screenshots to
//  scripts/out/.
//
//  Usage:  npm run build && npm test
//  Env:    EDGE_PATH   override browser executable
//          GL=swiftshader|d3d11   force a WebGL backend (default: d3d11, falls back)
//          SKIP_MOBILE=1    skip the phone pass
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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

const CHAPTER_SHOTS = [
  { id: 'heart', frac: 0.3 },
  { id: 'garden', frac: 0.38 },
  { id: 'keepsakes', frac: 0.62 },
  { id: 'blue', frac: 0.62 },
  { id: 'friends', frac: 0.3 },
  { id: 'fireworks', frac: 0.72 },
  { id: 'wish', frac: 0.95 },
];

async function scrollToChapter(page, id, frac) {
  const pos = await page.evaluate(
    ({ id, frac }) => {
      const el = document.getElementById('ch-' + id);
      const vh = window.innerHeight;
      const travel = Math.max(1, el.offsetHeight - vh);
      const y = el.offsetTop + travel * frac;
      window.scrollTo(0, y);
      return { y, top: el.offsetTop, h: el.offsetHeight, max: document.documentElement.scrollHeight - vh };
    },
    { id, frac },
  );
  return pos;
}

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

async function runPass(browser, { tag, viewport, isMobile = false, shots = CHAPTER_SHOTS, settle = 2600, baseUrl, full = true }) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    isMobile,
    hasTouch: isMobile,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  attachDiagnostics(page, tag);

  const t0 = Date.now();
  await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('is-ready') && !document.getElementById('boot'), null, { timeout: 30000 });
  const bootMs = Date.now() - t0;
  await page.waitForTimeout(1700); // let intro copy finish revealing
  await page.screenshot({ path: path.join(outDir, `${tag}-00-intro.png`) });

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
    chapters: document.querySelectorAll('.chapter').length,
    fonts: document.fonts ? document.fonts.status : 'n/a',
  }));
  console.log(`[${tag}] boot ${bootMs}ms · webgl=${info.webgl} · renderer="${info.renderer}" · chapters=${info.chapters}`);

  // enter
  await page.click('#enter');
  await page.waitForTimeout(2100);
  await page.screenshot({ path: path.join(outDir, `${tag}-01-heart-top.png`) });
  const introGone = await page.evaluate(() => {
    const i = document.getElementById('intro');
    return !i || i.hidden || getComputedStyle(i).visibility === 'hidden' || getComputedStyle(i).opacity === '0';
  });
  if (!introGone) errors.push(`[${tag}] intro overlay did not dismiss`);
  const locked = await page.evaluate(() => document.documentElement.classList.contains('is-locked'));
  if (locked) errors.push(`[${tag}] scroll still locked after entering`);

  for (let c = 0; c < shots.length; c++) {
    const s = shots[c];
    const pos = await scrollToChapter(page, s.id, s.frac);
    await page.waitForTimeout(settle);
    const state = await page.evaluate((id) => {
      const el = document.getElementById('ch-' + id);
      const copy = el.querySelector('[data-copy]');
      const cs = getComputedStyle(copy);
      const r = copy.getBoundingClientRect();
      const live = Array.from(document.querySelectorAll('.chapter.is-live')).map((n) => n.id);
      const inview = Array.from(copy.querySelectorAll('.rv')).map((n) => {
        const b = n.getBoundingClientRect();
        const scroller = n.closest('.friends');
        const hscroll = !!scroller && getComputedStyle(scroller).overflowX !== 'visible' && scroller.scrollWidth > scroller.clientWidth + 2;
        return { cls: n.className, top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), op: +(+getComputedStyle(n).opacity).toFixed(2), hscroll };
      });
      return {
        opacity: cs.opacity,
        visibility: cs.visibility,
        rect: { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height) },
        live,
        inview,
        active: document.querySelector('.rail__item.is-active')?.dataset.target,
        count: document.getElementById('chapter-count')?.textContent,
        scrollY: Math.round(window.scrollY),
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        innerH: window.innerHeight,
      };
    }, s.id);
    // Elements inside a horizontal swipe scroller (friend cards on phones) are
    // allowed to sit past the right edge; everything else must stay in frame.
    const inFrame = state.inview.filter((n) => !n.hscroll);
    const clippedTop = Math.min(...state.inview.map((n) => n.top));
    const clippedBottom = Math.max(...state.inview.map((n) => n.bottom));
    const clippedLeft = Math.min(...inFrame.map((n) => n.left));
    const clippedRight = Math.max(...inFrame.map((n) => n.right));
    const flag = [];
    if (state.opacity === '0' || state.visibility === 'hidden') flag.push('COPY HIDDEN');
    if (clippedTop < 0) flag.push(`TOP CLIP ${clippedTop}`);
    if (clippedBottom > state.innerH + 1) flag.push(`BOTTOM CLIP ${clippedBottom}>${state.innerH}`);
    if (clippedLeft < -1) flag.push(`LEFT CLIP ${clippedLeft}`);
    if (clippedRight > state.innerW + 1) flag.push(`RIGHT CLIP ${clippedRight}>${state.innerW}`);
    if (state.scrollW > state.innerW + 1) flag.push(`H-OVERFLOW ${state.scrollW}>${state.innerW}`);
    if (state.active !== 'ch-' + s.id) flag.push(`ACTIVE=${state.active}`);
    const idx = state.inview.length;
    console.log(
      `[${tag}] ${String(c + 1).padStart(2, '0')} ${s.id.padEnd(10)} y=${state.scrollY} copy.op=${state.opacity} box=[${clippedLeft},${clippedTop} → ${clippedRight},${clippedBottom}] vp=${state.innerW}x${state.innerH} count=${state.count} active=${state.active} rv=${idx}${flag.length ? '  ⚠ ' + flag.join(' · ') : ''}`,
    );
    if (flag.length && !flag.every((f) => f.startsWith('ACTIVE') && s.frac === 0.95)) {
      // record softly; some chapters intentionally overlap during fades
      if (!(s.id === 'wish' && flag.every((f) => f.startsWith('ACTIVE')))) {
        errors.push(`[${tag}] ${s.id}: ${flag.join(' · ')}`);
      }
    }
    await page.screenshot({ path: path.join(outDir, `${tag}-${String(c + 2).padStart(2, '0')}-${s.id}.png`) });
  }

  if (full) {
    // fps probe on the fireworks chapter
    await scrollToChapter(page, 'fireworks', 0.7);
    await page.waitForTimeout(2200);
    const fpsFw = await measureFps(page);
    await scrollToChapter(page, 'garden', 0.4);
    await page.waitForTimeout(2200);
    const fpsGarden = await measureFps(page);
    console.log(`[${tag}] rAF fps — garden: ${fpsGarden.toFixed(1)} · fireworks: ${fpsFw.toFixed(1)} (headless, informational)`);

    // tap to launch a firework
    await scrollToChapter(page, 'fireworks', 0.72);
    await page.waitForTimeout(1800);
    const vp = viewport;
    await page.mouse.click(vp.width * 0.68, vp.height * 0.3);
    await page.waitForTimeout(200);
    await page.mouse.click(vp.width * 0.36, vp.height * 0.24);
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(outDir, `${tag}-09-fireworks-tap.png`) });

    // sound toggle
    const before = await page.getAttribute('#sound-toggle', 'aria-pressed');
    await page.click('#sound-toggle');
    const after = await page.getAttribute('#sound-toggle', 'aria-pressed');
    if (before === after) errors.push(`[${tag}] sound toggle did not change aria-pressed`);
    await page.click('#sound-toggle');

    // rail navigation: jump to blue
    await page.evaluate(() => {
      document.querySelector('.rail__item[data-target="ch-blue"]').click();
    });
    await page.waitForTimeout(2600);
    const railIdx = await page.evaluate(() => document.querySelector('.rail__item.is-active')?.dataset.target);
    console.log(`[${tag}] rail jump → ${railIdx}`);
    if (railIdx !== 'ch-blue') errors.push(`[${tag}] rail jump landed on ${railIdx}`);

    // friend card interaction
    await scrollToChapter(page, 'friends', 0.3);
    await page.waitForTimeout(settle);
    const friendCount = await page.locator('.friend').count();
    if (friendCount !== 6) errors.push(`[${tag}] expected 6 friend cards, got ${friendCount}`);
    const firstFriend = page.locator('.friend').first();
    await firstFriend.scrollIntoViewIfNeeded().catch(() => {});
    await firstFriend.hover().catch(() => {});
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(outDir, `${tag}-10-friends-hover.png`) });

    // finale: light up the sky + share + replay
    await scrollToChapter(page, 'wish', 0.97);
    await page.waitForTimeout(settle);
    await page.click('#btn-fireworks');
    await page.waitForTimeout(1900);
    await page.screenshot({ path: path.join(outDir, `${tag}-11-finale-salvo.png`) });
    await page.click('#btn-share');
    await page.waitForTimeout(700);
    const toastShown = await page.evaluate(() => document.getElementById('toast').classList.contains('is-show'));
    console.log(`[${tag}] share toast shown: ${toastShown}`);
    if (!toastShown) errors.push(`[${tag}] share toast did not appear`);
    await page.screenshot({ path: path.join(outDir, `${tag}-12-finale-share.png`) });
    await page.click('#btn-replay');
    await page.waitForTimeout(2800);
    const backAtTop = await page.evaluate(() => window.scrollY < window.innerHeight * 0.6);
    console.log(`[${tag}] replay returned near top: ${backAtTop}`);
    if (!backAtTop) errors.push(`[${tag}] replay did not scroll back to the top`);
  }

  await context.close();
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
    await runPass(browser, { tag: 'desktop', viewport: { width: 1440, height: 900 }, baseUrl, settle: 2800 });
    if (!process.env.SKIP_MOBILE) {
      await runPass(browser, {
        tag: 'mobile',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        baseUrl,
        settle: 2400,
        full: false,
      });
    }
  } finally {
    await browser.close();
    server.close();
  }

  fs.writeFileSync(path.join(outDir, 'console.log'), logs.join('\n'));
  fs.writeFileSync(path.join(outDir, 'errors.log'), errors.join('\n'));

  const warnings = logs.filter((l) => /warning/i.test(l));
  if (warnings.length) console.log(`\n${warnings.length} console warning(s):\n` + warnings.slice(0, 8).join('\n'));
  if (errors.length) {
    console.error(`\n✗ ${errors.length} problem(s):\n` + errors.join('\n'));
    process.exit(1);
  }
  console.log('\n✓ Smoke test passed — no console errors, every chapter reachable, interactions OK.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
