import * as THREE from 'three';
import {
  clamp,
  lerp,
  smoothstep,
  track,
  damp,
  makeRng,
  noise1,
} from '../core/utils.js';
import {
  BackdropSky,
  glowTexture,
  sparkTexture,
  bokehTexture,
  petalTexture,
  glowSprite,
  makePointsMaterial,
  buildPoints,
} from '../core/gfx.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Chapter 01 — The Heart
//  5,736 procedurally modelled spider lilies, grown on a puffed heart surface
//  with a blue-noise distribution. One draw call for every petal.
// ─────────────────────────────────────────────────────────────────────────────

const FLOWER_COUNT = 5736;
const HEART_SCALE = 4.35;
const PUFF = 0.42 * HEART_SCALE;
const TWO_PI = Math.PI * 2;

const PALETTE = {
  top: [0.011, 0.008, 0.038],
  mid: [0.040, 0.010, 0.058],
  horizon: [0.095, 0.014, 0.034],
  glowA: [1.05, 0.11, 0.18],
  glowB: [0.16, 0.26, 0.95],
  glowAPos: [0.62, 0.42],
  glowBPos: [0.86, 0.8],
  glowASize: 0.34,
  glowBSize: 0.28,
  starDensity: 0.8,
  starBright: 0.85,
  nebula: 1.0,
  aurora: 0.0,
  starColor: [0.9, 0.86, 0.96],
};

// ── the heart surface ────────────────────────────────────────────────────────
const fanCenter = [0, -0.09];

function boundary(th, out) {
  const st = Math.sin(th);
  const ct = Math.cos(th);
  const x = (16 * st * st * st) / 16;
  const y = (13 * ct - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th)) / 16;
  out[0] = x;
  out[1] = y;
  return out;
}

const _b = [0, 0];
function surfacePoint(r, th, side, out) {
  boundary(th, _b);
  const x = fanCenter[0] + r * (_b[0] - fanCenter[0]);
  const y = fanCenter[1] + r * (_b[1] - fanCenter[1]);
  const z = side * PUFF * Math.sqrt(Math.max(0, 1 - r * r)) * (1 - 0.08 * r);
  out[0] = x * HEART_SCALE;
  out[1] = y * HEART_SCALE;
  out[2] = z;
  return out;
}

const _p1 = [0, 0, 0];
const _p2 = [0, 0, 0];
const _p3 = [0, 0, 0];
const _p4 = [0, 0, 0];
function surfaceNormal(r, th, side, out) {
  const e = 0.006;
  const r0 = Math.max(0, r - e);
  const r1 = Math.min(0.999, r + e);
  surfacePoint(r1, th, side, _p1);
  surfacePoint(r0, th, side, _p2);
  surfacePoint(r, th + e, side, _p3);
  surfacePoint(r, th - e, side, _p4);
  const ax = _p1[0] - _p2[0];
  const ay = _p1[1] - _p2[1];
  const az = _p1[2] - _p2[2];
  const bx = _p3[0] - _p4[0];
  const by = _p3[1] - _p4[1];
  const bz = _p3[2] - _p4[2];
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  let l = Math.hypot(nx, ny, nz);
  if (l < 1e-7) {
    nx = 0;
    ny = 0;
    nz = side;
    l = 1;
  }
  nx /= l;
  ny /= l;
  nz /= l;
  if (nz * side < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  out[0] = nx;
  out[1] = ny;
  out[2] = nz;
  return out;
}

/** Sample blue-noise-ish flower positions across the whole puffed heart. */
function growFlowerPositions(seed = 2026) {
  const rng = makeRng(seed);
  const NR = 30;
  const NT = 128;
  const tri = [];
  const pt = [0, 0, 0];

  const grid = [];
  for (const side of [1, -1]) {
    const rows = [];
    for (let i = 0; i <= NR; i++) {
      const r = i / NR;
      const row = new Float32Array((NT + 1) * 5);
      for (let j = 0; j <= NT; j++) {
        const th = (j / NT) * TWO_PI;
        surfacePoint(r, th, side, pt);
        row[j * 5] = pt[0];
        row[j * 5 + 1] = pt[1];
        row[j * 5 + 2] = pt[2];
        row[j * 5 + 3] = r;
        row[j * 5 + 4] = th;
      }
      rows.push(row);
    }
    grid.push({ side, rows });
  }

  const addTri = (a, b, c) => {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const area = 0.5 * Math.hypot(cx, cy, cz);
    if (area > 1e-9) tri.push({ a, b, c, area });
  };

  for (const { side, rows } of grid) {
    for (let i = 0; i < NR; i++) {
      for (let j = 0; j < NT; j++) {
        const get = (r, c) => {
          const row = rows[r];
          const o = c * 5;
          return [row[o], row[o + 1], row[o + 2], row[o + 3], row[o + 4], side];
        };
        const A = get(i, j);
        const B = get(i + 1, j);
        const C = get(i + 1, j + 1);
        const D = get(i, j + 1);
        addTri(A, B, C);
        addTri(A, C, D);
      }
    }
  }

  const cdf = new Float32Array(tri.length);
  let total = 0;
  for (let i = 0; i < tri.length; i++) {
    total += tri[i].area;
    cdf[i] = total;
  }

  const M = 92000;
  const cx = new Float32Array(M);
  const cy = new Float32Array(M);
  const cz = new Float32Array(M);
  const cr = new Float32Array(M);
  const ct = new Float32Array(M);
  const cs = new Int8Array(M);

  for (let k = 0; k < M; k++) {
    const pick = rng.next() * total;
    let lo = 0;
    let hi = tri.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < pick) lo = mid + 1;
      else hi = mid;
    }
    const t = tri[lo];
    let u = rng.next();
    let v = rng.next();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const w = 1 - u - v;
    cx[k] = t.a[0] * w + t.b[0] * u + t.c[0] * v;
    cy[k] = t.a[1] * w + t.b[1] * u + t.c[1] * v;
    cz[k] = t.a[2] * w + t.b[2] * u + t.c[2] * v;
    cr[k] = t.a[3] * w + t.b[3] * u + t.c[3] * v;
    ct[k] = t.a[4] * w + t.b[4] * u + t.c[4] * v;
    cs[k] = t.a[5];
  }

  const countAt = (minDist, limit = Infinity) => {
    const inv = 1 / minDist;
    const min2 = minDist * minDist;
    const map = new Map();
    const ax = [];
    const ay = [];
    const az = [];
    const ar = [];
    const ath = [];
    const asd = [];
    for (let k = 0; k < M; k++) {
      const x = cx[k];
      const y = cy[k];
      const z = cz[k];
      const gx = Math.floor(x * inv);
      const gy = Math.floor(y * inv);
      const gz = Math.floor(z * inv);
      let ok = true;
      for (let dx = -1; dx <= 1 && ok; dx++) {
        for (let dy = -1; dy <= 1 && ok; dy++) {
          for (let dz = -1; dz <= 1 && ok; dz++) {
            const key = ((gx + dx) * 73856093) ^ ((gy + dy) * 19349663) ^ ((gz + dz) * 83492791);
            const bucket = map.get(key);
            if (!bucket) continue;
            for (let q = 0; q < bucket.length; q++) {
              const j = bucket[q];
              const ddx = ax[j] - x;
              const ddy = ay[j] - y;
              const ddz = az[j] - z;
              if (ddx * ddx + ddy * ddy + ddz * ddz < min2) {
                ok = false;
                break;
              }
            }
          }
        }
      }
      if (!ok) continue;
      const idx = ax.length;
      ax.push(x);
      ay.push(y);
      az.push(z);
      ar.push(cr[k]);
      ath.push(ct[k]);
      asd.push(cs[k]);
      const key = (gx * 73856093) ^ (gy * 19349663) ^ (gz * 83492791);
      const bucket = map.get(key);
      if (bucket) bucket.push(idx);
      else map.set(key, [idx]);
      if (ax.length >= limit) break;
    }
    return { ax, ay, az, ar, ath, asd };
  };

  // Find the tightest spacing that still fits our 5,736 flowers.
  let lo = 0.025;
  let hi = 0.22;
  for (let it = 0; it < 11; it++) {
    const mid = (lo + hi) / 2;
    const n = countAt(mid).ax.length;
    if (n >= FLOWER_COUNT) lo = mid;
    else hi = mid;
  }
  const res = countAt(lo, FLOWER_COUNT);
  return res;
}

// ── one spider lily (6 curling petals + 6 long stamens) ──────────────────────
function buildLilyGeometry() {
  const positions = [];
  const uvs = [];
  const kinds = [];
  const indices = [];

  const ribbon = (angle, kind, curl) => {
    const segments = kind === 0 ? 6 : 5;
    const base = positions.length / 3;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    for (let j = 0; j <= segments; j++) {
      const s = j / segments;
      let r;
      let z;
      let w;
      if (kind === 0) {
        r = s * 1.0;
        z = 0.74 * Math.pow(s, 2.55) + 0.07 * s;
        w = 0.108 * Math.pow(Math.sin(Math.PI * Math.min(1, s * 0.985 + 0.015)), 0.68) * (1 - 0.3 * s) + 0.004;
      } else {
        r = 1.36 * s;
        z = 1.08 * Math.pow(s, 2.9) + 0.03 * s;
        w = 0.026 * Math.pow(Math.sin(Math.PI * Math.min(1, s * 0.94 + 0.04)), 0.55) + 0.002;
      }
      // side vector: tangent, with a small curl so petals look hand-drawn
      const bend = curl * 0.2 * s * s;
      const cx = ca * r - sa * bend;
      const cy = sa * r + ca * bend;
      const sx = -sa;
      const sy = ca;
      positions.push(cx + sx * w, cy + sy * w, z);
      uvs.push(-1, s);
      kinds.push(kind);
      positions.push(cx - sx * w, cy - sy * w, z);
      uvs.push(1, s);
      kinds.push(kind);
      if (j < segments) {
        const a = base + j * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  };

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * TWO_PI + 0.26;
    ribbon(ang, 0, i % 2 === 0 ? 1 : -1);
  }
  for (let i = 0; i < 6; i++) {
    const ang = ((i + 0.5) / 6) * TWO_PI + 0.42;
    ribbon(ang, 1, i % 2 === 0 ? -1 : 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aUv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(kinds, 1));
  geo.setIndex(indices);
  return geo;
}

const LILY_VERT = /* glsl */ `
  attribute vec3 aOffset;
  attribute vec3 aRight;
  attribute vec3 aUp;
  attribute vec3 aNormal;
  attribute vec3 aTint;
  attribute float aScale;
  attribute float aPhase;
  attribute float aGlow;
  attribute vec2 aUv;
  attribute float aKind;

  uniform float uTime;
  uniform float uBeat;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vPhase;
  varying float vGlow;
  varying float vKind;

  void main() {
    vec3 p = position;
    float s = aUv.y;
    float ph = aPhase * 6.2831;
    float breathe = 0.5 + 0.5 * sin(uTime * 1.15 + ph + s * 2.4);
    p.x += breathe * 0.045 * s * s;
    p.y += sin(uTime * 0.9 + ph * 1.7 + s * 3.0) * 0.035 * s * s;
    p.z *= 1.0 + 0.125 * uBeat * s + 0.035 * breathe * s;
    p.x += uBeat * 0.05 * s * s;

    vec3 world = aOffset + (aRight * p.x + aUp * p.y + aNormal * p.z) * aScale;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);

    vUv = aUv;
    vTint = aTint;
    vPhase = aPhase;
    vGlow = aGlow;
    vKind = aKind;
  }
`;

const LILY_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uBeat;
  uniform float uOpacity;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vPhase;
  varying float vGlow;
  varying float vKind;

  void main() {
    float t = clamp(vUv.y, 0.0, 1.0);
    vec3 deep = vec3(0.14, 0.0, 0.012);
    vec3 col;

    if (vKind < 0.5) {
      vec3 root = mix(deep, vTint * 0.42, 0.28);
      vec3 mid = vTint;
      vec3 tip = mix(vTint, vec3(1.0, 0.78, 0.46), 0.46);
      col = mix(root, mid, smoothstep(0.0, 0.42, t));
      col = mix(col, tip, smoothstep(0.48, 1.0, t));

      // central vein & soft edge shading
      float vein = exp(-vUv.x * vUv.x * 16.0);
      float edge = 1.0 - abs(vUv.x);
      col *= 0.72 + 0.34 * smoothstep(0.0, 0.55, edge);
      col += tip * vein * 0.34 * smoothstep(0.08, 0.85, t);

      // flower breathing light
      float pulse = 0.84 + 0.16 * sin(uTime * 2.0 + vPhase * 6.2831) + 0.27 * uBeat;
      col *= pulse * (0.82 + 0.42 * vGlow);
      col += vec3(1.0, 0.38, 0.24) * uBeat * 0.16 * smoothstep(0.35, 0.95, t);
    } else {
      vec3 root = mix(deep, vTint * 0.5, 0.25);
      vec3 tip = mix(vTint, vec3(1.0, 0.85, 0.62), 0.62);
      col = mix(root, tip, smoothstep(0.0, 0.95, t));
      col *= 0.95 + 0.25 * sin(uTime * 2.4 + vPhase * 6.2831 + t * 3.0);
      col += vec3(0.55, 0.16, 0.06) * smoothstep(0.8, 1.0, t);
    }

    gl_FragColor = vec4(col, uOpacity);
  }
`;

// ── deep, dark core behind the lilies ────────────────────────────────────────
function buildCoreGeometry() {
  const NR = 24;
  const NT = 96;
  const pos = [];
  const col = [];
  const idx = [];
  const pt = [0, 0, 0];
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= NR; i++) {
      const r = i / NR;
      for (let j = 0; j <= NT; j++) {
        const th = (j / NT) * TWO_PI;
        surfacePoint(r, th, side, pt);
        const shrink = 0.978;
        pos.push(pt[0] * shrink, pt[1] * shrink, pt[2] * shrink);
        const shade = 0.32 + 0.68 * Math.pow(1 - r, 0.8);
        const up = clamp((pt[1] / (HEART_SCALE * 1.15)) * 0.5 + 0.5);
        col.push(
          0.16 * shade + 0.08 * up * shade,
          0.004 * shade + 0.006 * up,
          0.015 * shade + 0.05 * up * shade,
        );
      }
    }
    for (let i = 0; i < NR; i++) {
      for (let j = 0; j < NT; j++) {
        const a = base + i * (NT + 1) + j;
        const b = base + (i + 1) * (NT + 1) + j;
        const c = base + (i + 1) * (NT + 1) + j + 1;
        const d = base + i * (NT + 1) + j + 1;
        if (side > 0) idx.push(a, b, c, a, c, d);
        else idx.push(a, c, b, a, d, c);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function squeeze(ph) {
  ph = ((ph % 1) + 1) % 1;
  let g = 0;
  for (const k of [-1, 0, 1]) {
    const a = (ph - 0.12 + k) / 0.075;
    const b = (ph - 0.36 + k) / 0.075;
    g += Math.exp(-a * a) + 0.5 * Math.exp(-b * b);
  }
  return g;
}

// soft ring used for the heartbeat shockwave
function ringTexture() {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,0)');
  g.addColorStop(0.58, 'rgba(255,255,255,0)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.9, 'rgba(255,255,255,0.28)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// petals and sparks shed by the flowers; they lift off and dissolve on a loop
const EMBER_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSwirl;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uHeight;
  uniform float uBeat;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float life = fract(aPhase + uTime * aSpeed);
    vec3 p = position;
    float rise = life * (5.2 + aSwirl * 5.2);
    p.y += rise;
    float ang = aPhase * 6.2831 + life * (1.1 + aSwirl * 2.6) + uTime * 0.16;
    float rad = 0.8 + 2.7 * life + aSwirl * 0.9;
    p.x += cos(ang) * rad + sin(uTime * 0.7 + aPhase * 9.0) * 0.32;
    p.z += sin(ang) * rad * 0.55;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(
      aSize * uPixelRatio * (uHeight / 900.0) * (300.0 / max(-mv.z, 1.0)) * (1.0 - 0.4 * life),
      1.0, 140.0
    );
    vColor = aColor * (0.78 + 0.5 * uBeat);
    vAlpha = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.52, 1.0, life));
  }
`;

const EMBER_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uTexture;
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uTexture, gl_PointCoord);
    if (tex.a < 0.004) discard;
    gl_FragColor = vec4(vColor, tex.a * vAlpha * uOpacity);
  }
`;

export class HeartScene {
  constructor({ aspect, lowPower = false }) {
    this.three = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 120);
    this.aspect = aspect;
    this.lowPower = lowPower;

    this.sky = new BackdropSky(PALETTE, aspect);
    this.three.add(this.sky.mesh);

    this.heart = new THREE.Group();
    this.three.add(this.heart);

    // behind-the-heart aura
    this.auraRed = glowSprite(glowTexture(), '#ff2f4f', 23, 0.3);
    this.auraRed.position.set(0.2, -0.4, -3.5);
    this.auraRed.material.depthTest = false;
    this.auraRed.renderOrder = -60;
    this.three.add(this.auraRed);

    this.auraBlue = glowSprite(glowTexture(), '#3f6bff', 15, 0.35);
    this.auraBlue.position.set(1.2, 3.2, -4.2);
    this.auraBlue.material.depthTest = false;
    this.auraBlue.renderOrder = -61;
    this.three.add(this.auraBlue);

    // heartbeat shockwaves: two rings per beat (lub-dub) expanding behind the heart
    const ringTex = ringTexture();
    this.pulseRings = [0.12, 0.36].map((offset, i) => {
      const sp = glowSprite(ringTex, i === 0 ? '#ff6a78' : '#ffb36e', 12, 0);
      sp.position.set(0.1, -0.15, -2.4);
      sp.material.depthTest = false;
      sp.renderOrder = -59;
      this.three.add(sp);
      return { sp, offset };
    });

    // dark velvet core
    const coreMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1,
      depthWrite: true,
    });
    this.coreMat = coreMat;
    const core = new THREE.Mesh(buildCoreGeometry(), coreMat);
    core.renderOrder = 1;
    this.heart.add(core);

    // grow the flowers
    const grown = growFlowerPositions();
    const count = grown.ax.length;
    this.count = count;
    const baseGeo = buildLilyGeometry();
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = baseGeo.index;
    geo.setAttribute('position', baseGeo.getAttribute('position'));
    geo.setAttribute('aUv', baseGeo.getAttribute('aUv'));
    geo.setAttribute('aKind', baseGeo.getAttribute('aKind'));
    geo.instanceCount = count;

    const offset = new Float32Array(count * 3);
    const right = new Float32Array(count * 3);
    const up = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const tint = new Float32Array(count * 3);
    const scale = new Float32Array(count);
    const phase = new Float32Array(count);
    const glow = new Float32Array(count);

    const rng = makeRng(404);
    const n = [0, 0, 0];
    const tints = [
      [1.0, 0.11, 0.1],
      [1.0, 0.11, 0.1],
      [1.0, 0.11, 0.1],
      [1.0, 0.15, 0.14],
      [0.98, 0.06, 0.2],
      [1.0, 0.24, 0.34],
      [1.0, 0.36, 0.16],
      [1.0, 0.08, 0.07],
      [0.92, 0.2, 0.52],
    ];
    for (let i = 0; i < count; i++) {
      const x = grown.ax[i];
      const y = grown.ay[i];
      const z = grown.az[i];
      surfaceNormal(grown.ar[i], grown.ath[i], grown.asd[i], n);
      const s = (0.072 + 0.028 * rng.next()) * (0.88 + 0.16 * Math.pow(rng.next(), 0.5));
      // random tangent frame around the surface normal
      const hx = Math.abs(n[2]) < 0.9 ? 0 : 1;
      const hy = 0;
      const hz = Math.abs(n[2]) < 0.9 ? 1 : 0;
      let tx = hy * n[2] - hz * n[1];
      let ty = hz * n[0] - hx * n[2];
      let tz = hx * n[1] - hy * n[0];
      let tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      let bx = n[1] * tz - n[2] * ty;
      let by = n[2] * tx - n[0] * tz;
      let bz = n[0] * ty - n[1] * tx;
      const ang = rng.next() * TWO_PI;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const rx = tx * ca + bx * sa;
      const ry = ty * ca + by * sa;
      const rz = tz * ca + bz * sa;
      const ux = -tx * sa + bx * ca;
      const uy = -ty * sa + by * ca;
      const uz = -tz * sa + bz * ca;

      const lift = 0.012 + 0.024 * rng.next();
      offset[i * 3] = x + n[0] * lift;
      offset[i * 3 + 1] = y + n[1] * lift;
      offset[i * 3 + 2] = z + n[2] * lift;
      right[i * 3] = rx;
      right[i * 3 + 1] = ry;
      right[i * 3 + 2] = rz;
      up[i * 3] = ux;
      up[i * 3 + 1] = uy;
      up[i * 3 + 2] = uz;
      normal[i * 3] = n[0];
      normal[i * 3 + 1] = n[1];
      normal[i * 3 + 2] = n[2];
      scale[i] = s;
      phase[i] = rng.next();
      glow[i] = rng.next();

      // a sparse ribbon of golden flowers curling across the heart
      const goldSeam =
        Math.abs(y / HEART_SCALE - (0.1 + 0.2 * Math.sin(x / HEART_SCALE * 2.3 + 0.6))) < 0.06 &&
        rng.next() < 0.5;
      let c;
      if (goldSeam) c = [1.0, 0.5 + 0.18 * rng.next(), 0.16];
      else c = tints[Math.floor(rng.next() * tints.length)];
      const shade = 0.78 + 0.35 * rng.next();
      tint[i * 3] = c[0] * shade;
      tint[i * 3 + 1] = c[1] * shade;
      tint[i * 3 + 2] = c[2] * shade;
    }

    const attr = (name, arr, size) => geo.setAttribute(name, new THREE.InstancedBufferAttribute(arr, size));
    attr('aOffset', offset, 3);
    attr('aRight', right, 3);
    attr('aUp', up, 3);
    attr('aNormal', normal, 3);
    attr('aTint', tint, 3);
    attr('aScale', scale, 1);
    attr('aPhase', phase, 1);
    attr('aGlow', glow, 1);

    this.lilyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBeat: { value: 0 },
        uOpacity: { value: 1 },
      },
      vertexShader: LILY_VERT,
      fragmentShader: LILY_FRAG,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
      depthTest: true,
    });
    const lilies = new THREE.Mesh(geo, this.lilyMat);
    lilies.frustumCulled = false;
    lilies.renderOrder = 4;
    this.heart.add(lilies);

    // floating luminous spores
    const sporePos = [];
    const sporeCol = [];
    const sporeSize = [];
    const sporePhase = [];
    const sr = makeRng(51);
    const sporeCount = lowPower ? 420 : 760;
    const cols = [
      [1.6, 0.35, 0.24],
      [1.7, 0.75, 0.35],
      [0.4, 0.6, 1.7],
      [1.2, 0.3, 0.55],
    ];
    for (let i = 0; i < sporeCount; i++) {
      const a = sr.next() * TWO_PI;
      const rr = 2.6 + 6.5 * Math.pow(sr.next(), 0.65);
      sporePos.push(Math.cos(a) * rr + 0.4, Math.sin(a) * rr * 0.85 + 0.2, -1.5 + 8 * sr.next());
      const c = sr.chance(0.16) ? cols[2] : cols[sr.int(0, 3) === 2 ? 3 : sr.chance(0.55) ? 0 : 1];
      const b = 0.35 + 0.75 * sr.next();
      sporeCol.push(c[0] * b, c[1] * b, c[2] * b);
      sporeSize.push(0.45 + 1.5 * Math.pow(sr.next(), 2.4));
      sporePhase.push(sr.next());
    }
    this.sporeMat = makePointsMaterial({ texture: glowTexture(), sizeScale: 1.0, opacity: 0.8, drift: 0.35 });
    this.spores = buildPoints(
      { positions: sporePos, colors: sporeCol, sizes: sporeSize, phases: sporePhase },
      this.sporeMat,
    );
    this.spores.renderOrder = 9;
    this.three.add(this.spores);

    // embers: petals and sparks lifting off the lilies and dissolving upward
    const er = makeRng(733);
    const emberCount = lowPower ? 110 : 190;
    const ePos = [];
    const eCol = [];
    const eSize = [];
    const ePhase = [];
    const eSpeed = [];
    const eSwirl = [];
    const emberCols = [
      [2.0, 0.46, 0.4],
      [2.1, 0.92, 0.48],
      [1.9, 0.68, 0.8],
      [1.8, 0.38, 0.56],
      [2.2, 1.3, 1.05],
    ];
    for (let i = 0; i < emberCount; i++) {
      const k = er.int(0, count - 1);
      ePos.push(grown.ax[k] * 0.94, grown.ay[k] * 0.94, grown.az[k] * 0.85 + 0.3);
      const c = emberCols[er.int(0, emberCols.length - 1)];
      const b = 0.42 + 0.62 * er.next();
      eCol.push(c[0] * b, c[1] * b, c[2] * b);
      eSize.push(0.85 + 2.6 * Math.pow(er.next(), 2.2));
      ePhase.push(er.next());
      eSpeed.push(0.03 + 0.055 * er.next());
      eSwirl.push(er.next());
    }
    const eGeo = new THREE.BufferGeometry();
    eGeo.setAttribute('position', new THREE.Float32BufferAttribute(ePos, 3));
    eGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(eCol, 3));
    eGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(eSize, 1));
    eGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(ePhase, 1));
    eGeo.setAttribute('aSpeed', new THREE.Float32BufferAttribute(eSpeed, 1));
    eGeo.setAttribute('aSwirl', new THREE.Float32BufferAttribute(eSwirl, 1));
    this.emberMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uHeight: { value: window.innerHeight },
        uOpacity: { value: 1 },
        uBeat: { value: 0 },
        uTexture: { value: petalTexture() },
      },
      vertexShader: EMBER_VERT,
      fragmentShader: EMBER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.embers = new THREE.Points(eGeo, this.emberMat);
    this.embers.frustumCulled = false;
    this.embers.renderOrder = 7;
    this.three.add(this.embers);

    // large out-of-focus bokeh for depth
    this.bokeh = [];
    const br = makeRng(99);
    const bokehCols = ['#ff3b5c', '#ffb46a', '#567cff', '#ff6a8a', '#ffd9a0'];
    const bokehCount = lowPower ? 10 : 18;
    for (let i = 0; i < bokehCount; i++) {
      const tex = br.chance(0.55) ? bokehTexture() : glowTexture();
      const col = bokehCols[br.int(0, bokehCols.length - 1)];
      const size = 0.5 + br.next() * 1.9;
      const sp = glowSprite(tex, col, size, 0.08 + br.next() * 0.14);
      sp.material.depthTest = false;
      const behind = br.chance(0.45);
      sp.renderOrder = behind ? -30 : 8;
      sp.position.set((br.next() - 0.5) * 19, (br.next() - 0.5) * 11, behind ? -2.5 - br.next() * 3 : 2.0 + br.next() * 3.5);
      sp.userData = { baseX: sp.position.x, baseY: sp.position.y, phase: br.next() * TWO_PI, speed: 0.2 + br.next() * 0.3, baseOpacity: sp.material.opacity };
      this.three.add(sp);
      this.bokeh.push(sp);
    }

    // camera state
    this.camPos = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
    this.drag = 0;
    this.smoothU = 0;
  }

  resize(aspect) {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.sky.resize(aspect);
  }

  update({ time, dt, u, weight, pointer, active, viewH, pixelRatio }) {
    this.smoothU = active ? damp(this.smoothU, u, 4.0, dt) : u;
    const su = clamp(this.smoothU, 0, 1);
    const aspect = this.aspect;
    const wide = smoothstep(0.82, 1.6, aspect);
    const zScale = aspect < 1.0 ? clamp(0.95 / aspect, 1, 1.9) : 1;

    // ── camera choreography: far orbit → fast push → low close pass → high pull-back → sweep → rush into the core ──
    const az = track(su, [
      [0.0, -0.55],
      [0.18, -0.72],
      [0.36, 0.62],
      [0.5, 0.22],
      [0.64, -0.52],
      [0.82, 0.8],
      [1.0, 0.3],
    ]);
    const rad = track(su, [
      [0.0, 18.4],
      [0.18, 12.8],
      [0.36, 9.6],
      [0.5, 8.6],
      [0.64, 17.0],
      [0.82, 11.2],
      [1.0, 6.9],
    ]);
    const oy = track(su, [
      [0.0, 1.7],
      [0.18, 0.4],
      [0.36, 1.0],
      [0.5, -1.3],
      [0.64, 3.1],
      [0.82, 0.9],
      [1.0, 0.1],
    ]);
    const fovK = track(su, [
      [0.0, 42],
      [0.18, 40],
      [0.36, 34],
      [0.5, 39],
      [0.64, 46],
      [0.82, 39],
      [1.0, 49],
    ]);
    const rollK = track(su, [
      [0.0, 0.0],
      [0.36, -0.04],
      [0.5, 0.035],
      [0.64, 0.0],
      [0.82, -0.045],
      [1.0, 0.0],
    ]);
    const fov = fovK + lerp(6, 0, wide);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    // heartbeat (60 bpm, lub-dub)
    const beat = squeeze(time * 1.0);
    this.lilyMat.uniforms.uTime.value = time;
    this.lilyMat.uniforms.uBeat.value = beat;
    this.lilyMat.uniforms.uOpacity.value = weight;
    this.coreMat.opacity = weight;
    this.sporeMat.uniforms.uTime.value = time;
    this.sporeMat.uniforms.uOpacity.value = 0.8 * weight;
    this.auraRed.material.opacity = (0.26 + 0.2 * beat) * weight;
    this.auraBlue.material.opacity = 0.3 * weight;
    this.auraRed.scale.setScalar(23 + beat * 2.3);
    this.sky.update(time, weight, dt);
    this.sky.flash([1.0, 0.22, 0.3], 0.13 * beat * weight);

    // embers lifting off the flowers
    this.emberMat.uniforms.uTime.value = time;
    this.emberMat.uniforms.uBeat.value = beat;
    this.emberMat.uniforms.uOpacity.value = weight;
    this.emberMat.uniforms.uPixelRatio.value = pixelRatio || 1;
    this.emberMat.uniforms.uHeight.value = viewH || window.innerHeight;

    // two shockwave rings per beat, expanding from the silhouette
    const beatPh = ((time % 1) + 1) % 1;
    for (const r of this.pulseRings) {
      const age = (((beatPh - r.offset) % 1) + 1) % 1;
      const grow = 1 - Math.exp(-age * 8.0);
      const fade = Math.exp(-age * 5.4) * (1 - smoothstep(0.72, 1.0, age));
      r.sp.scale.setScalar(11 + grow * 14 + beat * 0.8);
      r.sp.material.opacity = 0.44 * fade * weight;
    }

    const sBeat = 1 + 0.032 * beat;
    this.heart.scale.set(sBeat, sBeat * (1 + 0.014 * beat), sBeat);
    this.heart.rotation.y = Math.sin(time * 0.19) * 0.08 + Math.sin(az) * 0.22;
    this.heart.rotation.z = Math.sin(time * 0.23 + 1) * 0.016;
    this.heart.position.y = Math.sin(time * 0.6) * 0.08;
    // tiny reaction to mouse: leans toward the pointer
    this.heart.rotation.y += pointer.x * 0.1;
    this.heart.rotation.x = -pointer.y * 0.06 + Math.sin(time * 0.3) * 0.025;

    for (const sp of this.bokeh) {
      const d = sp.userData;
      sp.position.x = d.baseX + Math.sin(time * d.speed + d.phase) * 0.55;
      sp.position.y = d.baseY + Math.cos(time * d.speed * 0.8 + d.phase) * 0.4;
      sp.material.opacity = d.baseOpacity * (0.75 + 0.25 * Math.sin(time * 0.9 + d.phase * 2)) * weight;
    }

    // camera orbits the heart itself, then looks a little to its left on wide
    // screens so the lines have the left third of the frame to themselves
    const shiftX = -2.35 * wide + pointer.x * 0.3 * (0.45 + 0.55 * su);
    const lookY = -0.12 - 1.0 * (1 - wide) + pointer.y * -0.15 + oy * 0.18;
    const idleX = Math.sin(time * 0.17) * 0.34 + noise1(time * 0.11 + 4) * 0.16;
    const idleY = Math.sin(time * 0.21 + 1.2) * 0.18;

    this.camPos.set(
      Math.sin(az) * rad + idleX + pointer.x * 0.5,
      oy + idleY + pointer.y * -0.26,
      Math.cos(az) * rad * zScale + Math.sin(time * 0.13) * 0.3,
    );
    this.lookAt.set(
      shiftX + Math.sin(time * 0.14) * 0.15,
      lookY + Math.sin(time * 0.18 + 0.7) * 0.1,
      0,
    );
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.lookAt);
    this.camera.rotateZ(Math.sin(time * 0.16) * 0.008 - pointer.x * 0.008 + rollK);

    // pointer parallax for aura layers
    this.auraRed.position.x = 0.2 + pointer.x * 0.35;
    this.auraBlue.position.x = 1.2 + pointer.x * 0.5;
    this.spores.position.x = pointer.x * 0.25;
  }
}
