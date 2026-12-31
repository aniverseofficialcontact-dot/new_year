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
  moonTexture,
  glowSprite,
  makePointsMaterial,
  buildPoints,
} from '../core/gfx.js';
import {
  lilyPadGeometry,
  lilyPadMaterial,
  lotusBudGeometry,
  lotusBudMaterial,
} from '../core/pbr.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Chapters 05–07 — The Lanterns, Midnight, The Wish
//  A mirror-still lake under a huge moon. Each friend is a floating lantern and
//  a star in a heart-shaped constellation. Fireworks are simulated on the CPU
//  (≤ 5,600 particles) and drawn in a single additive call with motion streaks.
// ─────────────────────────────────────────────────────────────────────────────

const TWO_PI = Math.PI * 2;
const WISH_Y = 0;

const PALETTE = {
  top: [0.005, 0.009, 0.045],
  mid: [0.052, 0.045, 0.155],
  horizon: [0.28, 0.115, 0.22],
  glowA: [0.46, 0.22, 0.78],
  glowB: [0.08, 0.36, 0.62],
  glowAPos: [0.18, 0.34],
  glowBPos: [0.86, 0.58],
  glowASize: 0.46,
  glowBSize: 0.4,
  starDensity: 1.1,
  starBright: 1.0,
  nebula: 0.95,
  aurora: 0.35,
  starColor: [0.9, 0.92, 1.0],
};

const MOON_POS = [22, 21, -185];
const MOON_X = 22;

const LANTERN_SPOTS = [
  [-8.6, -7.2],
  [-4.0, -14.5],
  [0.7, -6.4],
  [5.4, -12.8],
  [10.2, -18.2],
  [-1.3, -21.5],
  [14.0, -9.0],
  [-13.0, -14.0],
  [12.5, -27.0],
  [-8.5, -26.0],
];

// ── constellation heart ──────────────────────────────────────────────────────
// A classic heart curve: t = 0 is the notch between the lobes, t = π the
// bottom tip. Points are in the constellation group's local space, centred on
// the heart's visual middle; the group itself is laid out in screen space each
// frame so the heart always sits in the open sky above the friends copy.
const HEART_SCALE = 0.9;
const HEART_MID = 3.75; // half the curve's vertical span (in local units)
const HEART_HEIGHT = 23.1; // full local height of the heart

function heartXY(t) {
  const s = Math.sin(t);
  return [
    16 * s * s * s * HEART_SCALE,
    (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * HEART_SCALE + HEART_MID,
  ];
}

// Six star slots, symmetric about the vertical axis:
// notch → right lobe → right flank → tip → left flank → left lobe.
const STAR_ANGLES = [0, 0.36, 0.64, 1, 1.36, 1.64];

function starPosition(i, n) {
  const t = n === 6 ? STAR_ANGLES[i % 6] * Math.PI : (i / Math.max(n, 3)) * TWO_PI;
  const [x, y] = heartXY(t);
  return [x, y, 0];
}

// scratch vectors for laying the constellation out in camera space
const _cRight = new THREE.Vector3();
const _cUp = new THREE.Vector3();
const _cFwd = new THREE.Vector3();

// ── ridge silhouettes ────────────────────────────────────────────────────────
function buildRidge({ z, baseY, amp, seed, color, opacity = 1 }) {
  const N = 170;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= N; i++) {
    const x = -650 + (i / N) * 1300;
    const t = x * 0.011 + seed;
    const peaks =
      0.5 +
      0.27 * Math.sin(t * 1.3 + 0.4) +
      0.2 * Math.sin(t * 2.85 + 1.2) +
      0.11 * Math.sin(t * 5.4 + seed) +
      0.055 * Math.sin(t * 11.3 + seed * 2.0);
    const jag = Math.pow(Math.abs(Math.sin(t * 3.3 + seed)), 1.7) * 0.2;
    const y = baseY + amp * (peaks + jag);
    pos.push(x, -50, 0, x, y, 0);
    if (i < N) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    depthWrite: true,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.z = z;
  mesh.frustumCulled = false;
  return mesh;
}

// ── water shader ─────────────────────────────────────────────────────────────
const WATER_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const WATER_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uDeep;
  uniform vec3 uFar;
  uniform vec3 uMoonCol;
  uniform float uMoonX;
  uniform vec3 uFlashColor;
  uniform float uFlash;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
  }

  void main() {
    vec2 p = vWorld.xz;
    float wave = sin(p.x * 0.55 + p.y * 0.34 + uTime * 0.7) * 0.5
               + sin(p.x * 0.21 - p.y * 0.67 + uTime * 0.52) * 0.5;
    float fine = vnoise(vec2(p.x * 0.9 + wave * 0.9, p.y * 2.8 - uTime * 0.7));

    // 0 near camera → 1 at the horizon
    float dist = clamp((10.0 - p.y) / 210.0, 0.0, 1.0);
    vec3 base = mix(uDeep, uFar, smoothstep(0.02, 0.72, dist));
    base += vec3(0.012, 0.018, 0.040) * (wave * 0.5 + 0.5) * (1.0 - dist * 0.5);

    // long moon glitter path, widening towards the horizon
    float far = clamp((-p.y + 15.0) / 190.0, 0.0, 1.0);
    float off = abs(p.x - uMoonX - sin(p.y * 0.19 + uTime * 0.35) * (1.0 + far * 3.5));
    float width = 2.4 + far * 15.0;
    float column = exp(-off * off / (width * width));
    float bands = 0.5 + 0.5 * sin(p.y * 2.6 + wave * 3.0 + uTime * 1.2);
    float sparkle = pow(vnoise(vec2(p.x * 1.6 + wave, p.y * 4.4 + uTime * 0.55)), 2.6);
    float shimmer = smoothstep(0.15, 0.85, sparkle * 1.6 + bands * 0.25);
    float horizonFade = smoothstep(20.0, -45.0, p.y) * (1.0 - smoothstep(-160.0, -215.0, p.y));
    base += uMoonCol * column * shimmer * (0.55 + 0.65 * far) * horizonFade;

    // wide broken shimmer across the whole lake
    float glint = pow(vnoise(vec2(p.x * 0.5 - uTime * 0.12, p.y * 1.6 + wave)), 3.4);
    base += vec3(0.16, 0.20, 0.42) * glint * (0.35 + 0.65 * far) * horizonFade;

    // fireworks flash spills across the water
    base += uFlashColor * uFlash * (0.22 + 0.75 * fine) * (0.35 + 0.65 * far);

    // atmospheric haze at the horizon
    float haze = smoothstep(0.72, 1.0, dist);
    base = mix(base, uFar, haze * 0.85);

    gl_FragColor = vec4(base, uOpacity);
  }
`;

// ── lantern paper shader ─────────────────────────────────────────────────────
const LANTERN_VERT = /* glsl */ `
  varying vec3 vObj;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    vObj = position;
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const LANTERN_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uBoost;
  uniform float uPhase;
  varying vec3 vObj;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    float h = clamp(vObj.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 bottom = vec3(1.15, 0.32, 0.07);
    vec3 middle = vec3(1.42, 0.86, 0.42);
    vec3 top = vec3(1.05, 0.38, 0.10);
    vec3 col = mix(bottom, middle, smoothstep(0.0, 0.52, h));
    col = mix(col, top, smoothstep(0.66, 1.0, h));
    // fine paper ribs
    float rib = 0.5 + 0.5 * sin(vObj.y * 34.0 + sin(vObj.x * 8.0) * 0.4);
    col *= 0.86 + 0.14 * rib;
    float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 1.6);
    col *= 0.82 + 0.42 * rim;
    col *= 0.9 + 0.1 * sin(uTime * 2.2 + uPhase) + 0.55 * uBoost;
    gl_FragColor = vec4(col, uOpacity);
  }
`;

function buildReflectionTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  // vertical warm streak broken by soft ripple bands
  for (let y = 0; y < 256; y++) {
    const t = y / 255;
    const band = 0.55 + 0.45 * Math.sin(y * 0.42) * Math.sin(y * 0.11 + 1.2);
    const a = Math.pow(1 - t, 1.6) * band * 0.8;
    const half = 10 + 18 * (1 - t);
    const g = ctx.createLinearGradient(32 - half, 0, 32 + half, 0);
    g.addColorStop(0, 'rgba(255,170,80,0)');
    g.addColorStop(0.5, `rgba(255,190,100,${a})`);
    g.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 64, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ── fireworks ────────────────────────────────────────────────────────────────
const FIREWORK_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute vec3 aVel;
  attribute float aSize;
  attribute float aAlpha;

  uniform float uScale;
  uniform vec2 uResolution;

  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vDir;
  varying float vHalf;
  varying float vCore;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vec4 clip2 = projectionMatrix * (modelViewMatrix * vec4(position + aVel * 0.085, 1.0));
    vec2 n1 = gl_Position.xy / gl_Position.w;
    vec2 n2 = clip2.xy / clip2.w;
    vec2 dpx = (n2 - n1) * 0.5 * uResolution;
    float len = length(dpx);

    float dist = max(-mv.z, 1.0);
    float coreR = max(aSize * uScale / dist, 0.55);
    float L = min(len, coreR * 6.5);
    float margin = coreR * 1.95;
    float P = 2.0 * (L + margin);
    gl_PointSize = clamp(P, 1.5, 190.0);
    vDir = len > 0.0001 ? dpx / len : vec2(1.0, 0.0);
    vHalf = L / (L + margin);
    vCore = coreR * 1.12 / (L + margin);
    vColor = aColor;
    vAlpha = aAlpha;
  }
`;

const FIREWORK_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vDir;
  varying float vHalf;
  varying float vCore;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float along = dot(p, vDir);
    float across = dot(p, vec2(-vDir.y, vDir.x));
    float ax = clamp(along, -vHalf, 0.0);
    float dx = along - ax;
    float d2 = dx * dx + across * across;
    float w = max(vCore, 0.01);
    float body = exp(-d2 / (w * w));
    float tailT = vHalf > 0.001 ? clamp((along + vHalf) / vHalf, 0.0, 1.0) : 1.0;
    float tailFade = mix(0.14, 1.0, tailT * tailT);
    float glow = exp(-d2 / (w * w * 8.0)) * 0.24;
    float a = (body + glow) * tailFade * vAlpha;
    if (a < 0.003) discard;
    vec3 col = vColor * (0.85 + 0.55 * body);
    gl_FragColor = vec4(col, a);
  }
`;

const FW_PALETTES = {
  rose: [
    [2.0, 0.34, 0.42],
    [1.95, 0.72, 0.42],
    [1.2, 0.85, 1.35],
  ],
  gold: [
    [2.05, 1.22, 0.45],
    [2.0, 0.82, 0.26],
    [1.7, 1.5, 0.9],
  ],
  ice: [
    [0.4, 0.85, 2.0],
    [0.72, 1.2, 2.0],
    [0.78, 0.72, 2.0],
  ],
  champagne: [
    [2.0, 1.6, 0.92],
    [1.9, 1.02, 0.55],
    [1.75, 1.4, 1.18],
  ],
  ember: [
    [2.05, 0.5, 0.2],
    [1.9, 0.16, 0.24],
    [2.0, 1.0, 0.36],
  ],
  violet: [
    [1.0, 0.5, 2.0],
    [1.5, 0.72, 1.8],
    [0.5, 0.44, 1.9],
  ],
};

const FW_STYLES = ['heart', 'gold', 'peony', 'ring', 'willow', 'double', 'chrys', 'rose', 'violet', 'ice', 'peony', 'heart'];
const FW_PALETTE_NAMES = ['rose', 'gold', 'ice', 'champagne', 'ember', 'violet'];

class Fireworks {
  constructor(scene, { max = 5600, lowPower = false } = {}) {
    this.max = max;
    this.lowPower = lowPower;
    this.countScale = lowPower ? 0.58 : 1;
    this.rockets = [];
    this.particles = [];
    this.cursor = 0;
    this.flashes = [];
    this.onBurst = null;
    this.intensity = 1;

    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.seed = new Float32Array(max);

    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.BufferAttribute(this.vel, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aVel', this.aVel);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uScale: { value: 1600 },
        uResolution: { value: new THREE.Vector2(1920, 1080) },
        uOpacity: { value: 1 },
      },
      vertexShader: FIREWORK_VERT,
      fragmentShader: FIREWORK_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    scene.add(this.points);

    // Burst light is handled by the sky/water flash instead of sprites, which
    // keeps every firework crisp and avoids big soft blobs in the sky.
    this.flashSprites = [];
  }

  setViewport(w, h, dpr, fovDeg) {
    const pxH = h * dpr;
    this.material.uniforms.uResolution.value.set(w * dpr, pxH);
    this.material.uniforms.uScale.value = pxH / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  spawnRocket({ x, y, z, style = 'peony', palette = 'rose', quick = false, power = 1 }) {
    const gR = quick ? 95 : 62;
    const startY = 0.8;
    const vy = Math.sqrt(2 * gR * Math.max(4, y - startY));
    const T = vy / gR;
    const sx = x * 0.46 + (Math.random() - 0.5) * 6;
    const sz = z + 12;
    this.rockets.push({
      x: sx,
      y: startY,
      z: sz,
      vx: (x - sx) / T,
      vy,
      vz: (z - sz) / T,
      g: gR,
      age: 0,
      T,
      style,
      palette,
      power,
      tx: x,
      ty: y,
      tz: z,
      trail: 0,
      tx_: 0,
    });
  }

  spawnParticle(px, py, pz, vx, vy, vz, c, size, life, drag, grav) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = px;
    this.pos[i3 + 1] = py;
    this.pos[i3 + 2] = pz;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.col[i3] = c[0];
    this.col[i3 + 1] = c[1];
    this.col[i3 + 2] = c[2];
    this.size[i] = size;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.drag[i] = drag;
    this.grav[i] = grav;
    this.alpha[i] = 0;
    this.seed[i] = Math.random();
  }

  spawnBurst(x, y, z, style = 'peony', paletteName = 'rose', power = 1) {
    const pal = FW_PALETTES[paletteName] || FW_PALETTES.rose;
    const palB = FW_PALETTES[FW_PALETTE_NAMES[(FW_PALETTE_NAMES.indexOf(paletteName) + 1) % FW_PALETTE_NAMES.length]];

    const peony = (n, speed, lifeMin, lifeMax, p, sizeMin, sizeMax, gravity, drag, onlyHalf = false) => {
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1;
        const a = Math.random() * TWO_PI;
        const s = Math.sqrt(1 - u * u);
        let dx = s * Math.cos(a);
        let dy = u;
        let dz = s * Math.sin(a);
        if (onlyHalf) {
          dy = Math.abs(dy) * 0.7 + 0.3;
          const l = Math.hypot(dx, dy, dz) || 1;
          dx /= l;
          dy /= l;
          dz /= l;
        }
        const sp = speed * (0.72 + 0.34 * Math.random());
        const c = p[Math.floor(Math.random() * p.length)];
        this.spawnParticle(
          x, y, z,
          dx * sp + (Math.random() - 0.5) * 0.5,
          dy * sp + (Math.random() - 0.5) * 0.5,
          dz * sp * 0.7,
          c,
          sizeMin + Math.random() * (sizeMax - sizeMin),
          lifeMin + Math.random() * (lifeMax - lifeMin),
          drag,
          gravity,
        );
      }
    };

    const nScale = this.lowPower ? 0.58 : 1;

    if (style === 'heart') {
      const n = Math.round(185 * nScale);
      const p = [pal[0], pal[0], [2.0, 0.5, 0.55], [2.0, 1.15, 0.65]];
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TWO_PI + (Math.random() - 0.5) * 0.05;
        const hx = (16 * Math.pow(Math.sin(t), 3)) / 16 * 1.16;
        const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16 * 1.18 - 0.04;
        const hz = (Math.random() - 0.5) * 0.09;
        const sp = 12.5 * (0.92 + 0.14 * Math.random());
        const c = p[Math.floor(Math.random() * p.length)];
        this.spawnParticle(
          x, y, z,
          hx * sp, hy * sp, hz * sp,
          c,
          0.2 + Math.random() * 0.1,
          2.2 + Math.random() * 0.9,
          1.0,
          2.0,
        );
      }
      // bright centre sparkle
      peony(Math.round(34 * nScale), 3.2, 1.0, 1.6, [pal[1], [1.8, 1.6, 1.2]], 0.16, 0.25, 1.8, 1.8);
    } else if (style === 'gold' || style === 'willow') {
      const n = Math.round(165 * nScale);
      const p = style === 'gold' ? FW_PALETTES.gold : pal;
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1;
        const a = Math.random() * TWO_PI;
        const s = Math.sqrt(1 - u * u);
        const sp = 9.5 * (0.7 + 0.38 * Math.random());
        const c = p[Math.floor(Math.random() * p.length)];
        this.spawnParticle(
          x, y, z,
          s * Math.cos(a) * sp,
          (u * 0.8 + 0.12) * sp,
          s * Math.sin(a) * sp * 0.65,
          c,
          0.14 + Math.random() * 0.12,
          2.7 + Math.random() * 1.1,
          0.62,
          4.6,
        );
      }
      peony(Math.round(70 * nScale), 11.5, 1.4, 2.0, p, 0.17, 0.27, 3.4, 1.2);
    } else if (style === 'ring') {
      const n = Math.round(170 * nScale);
      const tilt = (Math.random() - 0.5) * 1.5;
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const spin = Math.random() * Math.PI;
      const cspin = Math.cos(spin);
      const sspin = Math.sin(spin);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TWO_PI + (Math.random() - 0.5) * 0.12;
        let dx = Math.cos(a);
        let dy = Math.sin(a);
        let dz = (Math.random() - 0.5) * 0.13;
        // tilt around X then spin around Y
        const dy1 = dy * ct - dz * st;
        const dz1 = dy * st + dz * ct;
        let dx2 = dx * cspin - dz1 * sspin;
        const dz2 = dx * sspin + dz1 * cspin;
        const sp = 11.6 * (0.88 + 0.18 * Math.random());
        this.spawnParticle(
          x, y, z,
          dx2 * sp, dy1 * sp, dz2 * sp * 0.8,
          pal[Math.floor(Math.random() * pal.length)],
          0.19 + Math.random() * 0.1,
          1.8 + Math.random() * 0.7,
          1.15,
          2.7,
        );
      }
      peony(Math.round(50 * nScale), 4.2, 1.1, 1.8, [pal[2], [1.9, 1.7, 1.3]], 0.16, 0.24, 2.2, 1.5);
    } else if (style === 'double') {
      peony(Math.round(105 * nScale), 13.2, 1.5, 2.2, pal, 0.19, 0.29, 3.4, 1.2);
      peony(Math.round(105 * nScale), 7.6, 1.4, 2.1, palB, 0.17, 0.26, 3.0, 1.05);
    } else if (style === 'chrys') {
      peony(Math.round(90 * nScale), 13.4, 1.8, 2.5, pal, 0.15, 0.24, 3.8, 0.95);
      peony(Math.round(110 * nScale), 8.2, 2.0, 2.9, pal, 0.12, 0.2, 3.9, 0.86);
    } else {
      peony(Math.round(185 * nScale), 12.4 * power, 1.5, 2.3, pal, 0.18, 0.28, 3.4, 1.28);
      peony(Math.round(44 * nScale), 3.8, 1.0, 1.6, [pal[1], [1.9, 1.7, 1.3]], 0.16, 0.24, 2.0, 1.7);
    }

    if (this.onBurst) this.onBurst({ color: pal[0], power });
  }

  explode(rocket) {
    this.spawnBurst(rocket.tx, rocket.ty, rocket.tz, rocket.style, rocket.palette, rocket.power);
  }

  update(dt, time) {
    // rockets
    for (let r = this.rockets.length - 1; r >= 0; r--) {
      const k = this.rockets[r];
      k.age += dt;
      k.vy -= k.g * dt;
      k.x += k.vx * dt;
      k.y += k.vy * dt;
      k.z += k.vz * dt;
      k.trail -= dt;
      if (k.trail <= 0) {
        k.trail = 0.018;
        this.spawnParticle(
          k.x + (Math.random() - 0.5) * 0.3,
          k.y + (Math.random() - 0.5) * 0.3,
          k.z + (Math.random() - 0.5) * 0.3,
          -k.vx * 0.08 + (Math.random() - 0.5) * 1.6,
          -k.vy * 0.1 + (Math.random() - 0.5) * 1.6 - 1.0,
          -k.vz * 0.08,
          [2.0, 1.05, 0.42],
          0.1 + Math.random() * 0.07,
          0.42 + Math.random() * 0.25,
          1.2,
          2.0,
        );
      }
      if (k.age >= k.T) {
        this.explode(k);
        this.rockets.splice(r, 1);
      }
    }

    // particles
    const pos = this.pos;
    const vel = this.vel;
    const alpha = this.alpha;
    const life = this.life;
    const maxLife = this.maxLife;
    const drag = this.drag;
    const grav = this.grav;
    const seed = this.seed;
    const max = this.max;
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) {
        alpha[i] = 0;
        continue;
      }
      const i3 = i * 3;
      const df = Math.exp(-drag[i] * dt);
      vel[i3] *= df;
      vel[i3 + 1] = vel[i3 + 1] * df - grav[i] * dt;
      vel[i3 + 2] *= df;
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;
      const t = life[i] / maxLife[i];
      let a = Math.pow(t, 0.82) * Math.min(1, (1 - t) * 14 + 0.2);
      if (t < 0.35) a *= 0.55 + 0.45 * Math.sin(time * 38 + seed[i] * 80);
      alpha[i] = a * this.intensity;
    }

    this.aPos.needsUpdate = true;
    this.aVel.needsUpdate = true;
    this.aCol.needsUpdate = true;
    this.aSize.needsUpdate = true;
    this.aAlpha.needsUpdate = true;

    for (const fl of this.flashSprites) {
      const u = fl.userData;
      if (u.life > 0) {
        u.life -= dt;
        const k = Math.max(0, u.life / u.maxLife);
        fl.material.opacity = Math.pow(k, 1.8) * 0.6 * u.power * this.intensity;
        const s = (28 + 26 * (1 - k)) * u.power;
        fl.scale.setScalar(s * (0.6 + 0.4 * k));
      } else if (fl.material.opacity !== 0) {
        fl.material.opacity = 0;
      }
    }
  }
}

// ── volumetric moonbeams over the lake ───────────────────────────────────────
const LAKE_SHAFT_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSeed;
  uniform vec3 uColor;
  varying vec2 vUv;
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float v = vUv.y; // 1 = source up by the moon, 0 = far down
    float across = vUv.x - 0.5;
    float sway = sin(v * 2.0 + uSeed * 5.0 + uTime * 0.09) * 0.03;
    float width = 0.13 + 0.3 * (1.0 - v);
    float edge = smoothstep(width, width * 0.18, abs(across + sway));
    float fade = smoothstep(0.0, 0.7, v) * smoothstep(1.0, 0.9, v);
    float streak = 0.55 + 0.45 * sin(vUv.x * 29.0 + uSeed * 15.0 + sin(v * 3.0 + uTime * 0.16) * 1.3);
    float dust = 0.74 + 0.26 * vnoise(vec2(vUv.x * 8.0 + uSeed * 3.0, v * 5.0 - uTime * 0.12));
    float a = edge * fade * streak * dust;
    gl_FragColor = vec4(uColor * a * uOpacity, 1.0);
  }
`;

// ── golden embers / fireflies drifting up over the water ─────────────────────
const LAKE_EMBER_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSway;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uHeight;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float life = fract(aPhase + uTime * aSpeed);
    vec3 p = position;
    p.y += life * (3.6 + aSway * 3.2);
    p.x += sin(uTime * 0.55 + aPhase * 31.0) * 0.7 * aSway + sin(life * 7.0 + aPhase * 11.0) * 0.3;
    p.z += cos(uTime * 0.48 + aPhase * 19.0) * 0.6 * aSway + life * 1.6;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = aSize * uPixelRatio * (uHeight / 900.0) * (210.0 / max(-mv.z, 1.0));
    gl_PointSize = clamp(size, 1.0, 48.0);
    vColor = aColor;
    vAlpha = smoothstep(0.0, 0.14, life) * (1.0 - smoothstep(0.6, 1.0, life));
    vAlpha *= 0.72 + 0.28 * sin(uTime * (1.6 + aSway) + aPhase * 40.0);
  }
`;
const LAKE_EMBER_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uTexture;
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uTexture, gl_PointCoord);
    if (tex.a < 0.004) discard;
    gl_FragColor = vec4(vColor * tex.rgb, tex.a * vAlpha * uOpacity);
  }
`;

// ── main scene ───────────────────────────────────────────────────────────────
export class LakeScene {
  constructor({ aspect, lowPower = false, friends = 6, envMap = null } = {}) {
    this.three = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 2200);
    this.aspect = aspect;
    this.lowPower = lowPower;
    this.friendCount = Math.max(1, friends);
    this.smoothU = 0;
    this.camPos = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
    this.audioBurst = null;

    this.sky = new BackdropSky(PALETTE, aspect);
    this.three.add(this.sky.mesh);

    // moon
    this.moonHalo = glowSprite(glowTexture(), '#ffcf9a', 76, 0.26);
    this.moonHalo.position.set(...MOON_POS);
    this.moonHalo.material.depthTest = false;
    this.moonHalo.renderOrder = -42;
    this.three.add(this.moonHalo);

    this.moon = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: moonTexture(),
        color: 0xfff0d4,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      }),
    );
    this.moon.scale.setScalar(20);
    this.moon.position.set(...MOON_POS);
    this.moon.renderOrder = -41;
    this.three.add(this.moon);

    // mountain ridges
    this.ridges = [];
    for (const def of [
      { z: -345, baseY: 2.5, amp: 22, seed: 2.2, color: '#2b1d46', opacity: 0.85 },
      { z: -280, baseY: 1.5, amp: 13, seed: 5.9, color: '#181731', opacity: 0.95 },
      { z: -220, baseY: 0.8, amp: 7.5, seed: 9.3, color: '#0b1025', opacity: 1.0 },
    ]) {
      const m = buildRidge(def);
      m.renderOrder = -30;
      m.userData.baseOpacity = def.opacity;
      this.ridges.push(m);
      this.three.add(m);
    }

    // water
    const waterGeo = new THREE.PlaneGeometry(1600, 900, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uDeep: { value: new THREE.Vector3(0.007, 0.016, 0.050) },
        uFar: { value: new THREE.Vector3(0.055, 0.048, 0.155) },
        uMoonCol: { value: new THREE.Vector3(1.25, 1.02, 0.72) },
        uMoonX: { value: MOON_X },
        uFlashColor: { value: new THREE.Vector3(1, 0.7, 0.5) },
        uFlash: { value: 0 },
      },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      transparent: true,
      depthWrite: false,
    });
    const water = new THREE.Mesh(waterGeo, this.waterMat);
    water.position.set(0, WISH_Y, -120);
    water.renderOrder = -20;
    water.frustumCulled = false;
    this.three.add(water);

    // far-away specks of light on the lake
    const ar = makeRng(2027);
    const ap = [];
    const ac = [];
    const as = [];
    const aph = [];
    const aCount = lowPower ? 55 : 110;
    for (let i = 0; i < aCount; i++) {
      const x = (ar.next() - 0.5) * 180;
      const z = -22 - ar.next() * 170;
      ap.push(x, 0.45 + ar.next() * 0.3, z);
      const warm = ar.chance(0.82);
      const b = 0.35 + ar.next() * 0.65;
      ac.push((warm ? 2.0 : 0.6) * b, (warm ? 1.0 : 0.85) * b, (warm ? 0.35 : 1.9) * b);
      as.push(0.7 + ar.next() * 1.8);
      aph.push(ar.next());
    }
    this.ambientMat = makePointsMaterial({ texture: glowTexture(), sizeScale: 0.7, opacity: 0.75, drift: 0.11 });
    this.ambient = buildPoints({ positions: ap, colors: ac, sizes: as, phases: aph }, this.ambientMat);
    this.ambient.renderOrder = 2;
    this.three.add(this.ambient);

    // ── constellation ──
    // Everything lives in one group so the heart can be placed in the open
    // sky above the copy on any screen size (see layoutConstellation()).
    const n = this.friendCount;
    this.constellation = new THREE.Group();
    this.constellation.matrixAutoUpdate = true;
    this.three.add(this.constellation);

    this.starPositions = [];
    const starPos = [];
    const starCol = [];
    const starSize = [];
    const starPhase = [];
    const starTints = [
      [1.9, 1.5, 1.0],
      [1.1, 1.45, 1.9],
      [1.9, 1.2, 1.35],
      [1.7, 1.7, 1.3],
      [1.2, 1.3, 1.9],
      [1.9, 1.5, 1.15],
    ];
    for (let i = 0; i < n; i++) {
      const p = starPosition(i, n);
      this.starPositions.push(p);
      starPos.push(...p);
      const c = starTints[i % starTints.length];
      starCol.push(...c);
      starSize.push(i === (n % 6) ? 1.6 : 1.15);
      starPhase.push(0.17 + i * 0.13);
    }
    this.starMat = makePointsMaterial({ texture: sparkTexture(), sizeScale: 2.1, opacity: 1, drift: 0.02 });
    this.starMat.uniforms.uSizeScale.value = 1.7;
    this.stars = buildPoints({ positions: starPos, colors: starCol, sizes: starSize, phases: starPhase }, this.starMat);
    this.stars.renderOrder = 3;
    this.stars.frustumCulled = false;
    this.constellation.add(this.stars);

    // the heart's outline as a fine polyline following the curve
    const linePos = [];
    const LINE_STEPS = 120;
    for (let i = 0; i < LINE_STEPS; i++) {
      const a = (i / LINE_STEPS) * TWO_PI;
      const b = ((i + 1) / LINE_STEPS) * TWO_PI;
      const [ax, ay] = heartXY(a);
      const [bx, by] = heartXY(b);
      linePos.push(ax, ay, -0.2, bx, by, -0.2);
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
    this.lineMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#ffd5a0'),
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    this.lines = new THREE.LineSegments(lineGeo, this.lineMat);
    this.lines.renderOrder = 3;
    this.lines.frustumCulled = false;
    this.constellation.add(this.lines);

    // twinkling stardust along the heart so it reads as one glowing shape
    const dustPos = [];
    const dustCol = [];
    const dustSize = [];
    const dustPhase = [];
    const dr = makeRng(0x5eed1);
    const DUST = 84;
    for (let i = 0; i < DUST; i++) {
      const t = (i / DUST) * TWO_PI + (dr.next() - 0.5) * 0.06;
      const [hx, hy] = heartXY(t);
      const j = 1 + (dr.next() - 0.5) * 0.07;
      dustPos.push(hx * j, hy * j, 0.3);
      const warm = dr.next();
      dustCol.push(1.4 + warm * 0.55, 1.02 + warm * 0.38, 0.78 + dr.next() * 0.45);
      dustSize.push(0.42 + dr.next() * dr.next() * 0.85);
      dustPhase.push(dr.next());
    }
    this.dustMat = makePointsMaterial({ texture: sparkTexture(), sizeScale: 1.05, opacity: 0.85, drift: 0.03 });
    this.dust = buildPoints({ positions: dustPos, colors: dustCol, sizes: dustSize, phases: dustPhase }, this.dustMat);
    this.dust.renderOrder = 3;
    this.dust.frustumCulled = false;
    this.constellation.add(this.dust);

    // individual star halos for highlighting
    this.starHalos = [];
    for (let i = 0; i < n; i++) {
      const p = this.starPositions[i];
      const sp = glowSprite(sparkTexture(), '#ffe2b8', 3.4, 0.55);
      sp.position.set(p[0], p[1], 1);
      sp.material.depthTest = false;
      sp.renderOrder = 4;
      this.constellation.add(sp);
      this.starHalos.push(sp);
    }

    // ── lanterns ──
    this.lanterns = [];
    this.pulses = new Array(n).fill(0);
    const reflTex = buildReflectionTexture();
    const lanternGeo = new THREE.SphereGeometry(0.62, 24, 16);
    lanternGeo.scale(1, 1.16, 1);
    const lanternCount = n;
    for (let i = 0; i < lanternCount; i++) {
      const [lx, lz] = LANTERN_SPOTS[i % LANTERN_SPOTS.length];
      const off = Math.floor(i / LANTERN_SPOTS.length) * 9;
      const baseX = lx + (i >= LANTERN_SPOTS.length ? (i % 2 ? -1 : 1) * (4 + off) : 0);
      const baseZ = lz - off * 0.6;
      const group = new THREE.Group();
      group.position.set(baseX, 0.95, baseZ);
      this.three.add(group);

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 1 },
          uBoost: { value: 0 },
          uPhase: { value: i * 1.3 },
        },
        vertexShader: LANTERN_VERT,
        fragmentShader: LANTERN_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const body = new THREE.Mesh(lanternGeo, mat);
      body.renderOrder = 7;
      body.castShadow = true; // casts a soft moon shadow onto the pads below
      group.add(body);

      // thin dark caps make it read as a paper lantern
      const capMat = new THREE.MeshBasicMaterial({ color: 0x1a0d16, transparent: true, opacity: 0.9, depthWrite: false });
      const capGeo = new THREE.CylinderGeometry(0.28, 0.31, 0.1, 16);
      const capTop = new THREE.Mesh(capGeo, capMat);
      capTop.position.y = 0.74;
      capTop.renderOrder = 8;
      const capBot = new THREE.Mesh(capGeo, capMat);
      capBot.position.y = -0.74;
      capBot.renderOrder = 8;
      group.add(capTop, capBot);

      const halo = glowSprite(glowTexture(), '#ffb35c', 4.6, 0.42);
      halo.material.depthTest = false;
      halo.renderOrder = 9;
      group.add(halo);

      const pool = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: glowTexture(),
          color: new THREE.Color('#ff9f52'),
          transparent: true,
          opacity: 0.32,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          toneMapped: false,
        }),
      );
      pool.rotation.x = -Math.PI / 2;
      pool.scale.set(8.5, 4.6, 1);
      pool.position.set(baseX, 0.04, baseZ);
      pool.renderOrder = 1;
      this.three.add(pool);

      const refl = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: reflTex,
          color: 0xffffff,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          toneMapped: false,
        }),
      );
      refl.position.set(baseX, -1.4, baseZ);
      refl.scale.set(2.6, 6.4, 1);
      refl.renderOrder = 2;
      this.three.add(refl);

      this.lanterns.push({
        group,
        body,
        mat,
        halo,
        pool,
        refl,
        capMat,
        baseX,
        baseZ,
        phase: i * 1.71 + 0.4,
        speed: 0.55 + (i % 5) * 0.06,
        amp: 0.35 + (i % 3) * 0.1,
      });
    }

    // ── fireworks ──
    this.fireworks = new Fireworks(this.three, { max: lowPower ? 2800 : 5600, lowPower });
    this.fireworks.onBurst = ({ color, power }) => {
      if (color) this.sky.flash([Math.min(1, color[0] * 0.62), Math.min(1, color[1] * 0.62), Math.min(1, color[2] * 0.62)], 0.34 * power);
      this.waterMat.uniforms.uFlashColor.value.set(Math.min(1, color[0]), Math.min(1, color[1]), Math.min(1, color[2]));
      this.waterMat.uniforms.uFlash.value = Math.min(0.75, 0.5 * power);
      if (this.audioBurst) this.audioBurst(power);
    };
    this.fwActive = false;
    this.nextLaunch = 0;
    this.launchIndex = 0;
    this.fwClock = 0;
    this.rnd = makeRng(2027 + 1);

    // foreground bokeh
    this.bokeh = [];
    const br = makeRng(313);
    const bCols = ['#ffb066', '#7e6bff', '#ffd9a0', '#5e94ff'];
    for (let i = 0; i < (lowPower ? 6 : 10); i++) {
      const sp = glowSprite(br.chance(0.5) ? bokehTexture() : glowTexture(), bCols[br.int(0, 3)], 0.9 + br.next() * 2.2, 0.05 + br.next() * 0.08);
      const side = br.chance(0.5) ? 1 : -1;
      sp.position.set(side * (4 + br.next() * 5), 1.0 + br.next() * 3.5, 6.5 + br.next() * 3);
      sp.material.depthTest = false;
      sp.renderOrder = 14;
      sp.userData = { baseX: sp.position.x, baseY: sp.position.y, phase: br.next() * 6.28, bo: sp.material.opacity };
      this.bokeh.push(sp);
      this.three.add(sp);
    }

    // ── volumetric moonbeams falling across the water ──
    this.shafts = [];
    const shaftGeo = new THREE.PlaneGeometry(1, 1);
    shaftGeo.translate(0, 0.5, 0);
    const shaftDefs = [
      [24, 27, -52, 10, 42, 0.3, 0.6],
      [14, 25, -70, 9, 40, 1.4, 2.1],
      [30, 29, -84, 11, 46, 2.4, 3.5],
      [6, 23, -98, 10, 44, 0.8, 4.8],
    ];
    const shaftCount = lowPower ? 2 : shaftDefs.length;
    for (let i = 0; i < shaftCount; i++) {
      const [x, y, z, w, h, yaw, seed] = shaftDefs[i];
      for (let k = 0; k < 2; k++) {
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0 },
            uSeed: { value: seed + k * 2.9 },
            uColor: { value: new THREE.Vector3(0.55, 0.56, 0.98) },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
          `,
          fragmentShader: LAKE_SHAFT_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(shaftGeo, mat);
        mesh.position.set(x, y, z);
        mesh.scale.set(w, h, 1);
        mesh.rotation.set(0, yaw + k * Math.PI * 0.5, -0.26);
        mesh.renderOrder = 3;
        mesh.frustumCulled = false;
        mesh.userData = { base: (0.085 + 0.028 * (i % 3)) * (k === 0 ? 1 : 0.8), phase: seed * 1.6 + k };
        this.three.add(mesh);
        this.shafts.push(mesh);
      }
    }

    // ── PBR lily pads, lotus buds and their soft moon shadows ──
    this.moonLight = new THREE.DirectionalLight(0xc9d4ff, 2.15);
    this.moonLight.position.set(20, 19, -14);
    this.moonLight.target.position.set(0, 0, -12);
    this.moonLight.castShadow = true;
    const sm = lowPower ? 512 : 1024;
    this.moonLight.shadow.mapSize.set(sm, sm);
    const sc = this.moonLight.shadow.camera;
    sc.left = -30;
    sc.right = 30;
    sc.top = 30;
    sc.bottom = -32;
    sc.near = 1;
    sc.far = 90;
    this.moonLight.shadow.bias = -0.0006;
    this.moonLight.shadow.normalBias = 0.04;
    this.three.add(this.moonLight, this.moonLight.target);
    this.hemi = new THREE.HemisphereLight(0x8f9cff, 0x2a1420, 0.85);
    this.three.add(this.hemi);

    this.padMat = lilyPadMaterial({ envMap, color: 0xfff2e2, envMapIntensity: 0.9 });
    const padGeo = lilyPadGeometry(lowPower ? 26 : 36, lowPower ? 7 : 9);
    const padList = [];
    const lr = makeRng(414);
    for (let i = 0; i < this.lanterns.length; i++) {
      const L = this.lanterns[i];
      const per = lowPower ? 1 : 2;
      for (let k = 0; k < per; k++) {
        const a = lr.next() * TWO_PI;
        const rad = 1.35 + lr.next() * 1.5;
        padList.push({
          x: L.baseX + Math.cos(a) * rad,
          z: L.baseZ + Math.sin(a) * rad,
          s: 0.34 + Math.pow(lr.next(), 1.2) * 0.42,
          rot: lr.next() * TWO_PI,
          ph: lr.next() * TWO_PI,
          x0: 0,
          z0: 0,
        });
      }
    }
    // a few loose pads drifting between the lanterns
    for (let i = 0; i < (lowPower ? 4 : 8); i++) {
      padList.push({
        x: -14 + lr.next() * 28,
        z: -2 - lr.next() * 28,
        s: 0.28 + lr.next() * 0.34,
        rot: lr.next() * TWO_PI,
        ph: lr.next() * TWO_PI,
        x0: 0,
        z0: 0,
      });
    }
    this.pads = new THREE.InstancedMesh(padGeo, this.padMat, padList.length);
    this.pads.receiveShadow = true;
    this.pads.frustumCulled = false;
    this.padData = padList;
    this.pads.renderOrder = 0;
    this._padDummy = new THREE.Object3D();
    this._layoutPads(0);
    this.three.add(this.pads);

    this.budMat = lotusBudMaterial({ envMap, color: 0xffe4cf, emissive: 0x3a1c10, emissiveIntensity: 0.5 });
    this.stemPbrMat = new THREE.MeshStandardMaterial({
      color: 0x213a2e,
      roughness: 0.74,
      metalness: 0.0,
      envMap,
      envMapIntensity: 0.7,
      transparent: true,
      opacity: 1,
    });
    this.buds = [];
    const budGeo = lotusBudGeometry();
    const budSpots = [
      [4.1, -9.3, 0.55],
      [8.4, -15.6, 0.82],
      [-6.9, -10.8, 0.62],
      [-2.0, -18.4, 0.9],
      [11.8, -21.2, 0.7],
    ];
    const budCount = lowPower ? 2 : budSpots.length;
    for (let i = 0; i < budCount; i++) {
      const [x, z, h] = budSpots[i];
      const group = new THREE.Group();
      group.position.set(x, 0.02, z);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, h, 7), this.stemPbrMat);
      stem.position.y = h / 2;
      stem.castShadow = true;
      const bud = new THREE.Mesh(budGeo, this.budMat);
      const bs = 1.15 + (i % 3) * 0.2;
      bud.scale.set(bs * 0.72, bs, bs * 0.72);
      bud.position.y = h + 0.02;
      bud.rotation.y = i * 1.3;
      bud.castShadow = true;
      group.add(stem, bud);
      this.three.add(group);
      this.buds.push({ group, bud, stem, baseX: x, baseZ: z, phase: i * 1.9 + 0.3 });
    }

    // ── golden embers drifting up off the water ──
    const er = makeRng(1337);
    const emberCount = lowPower ? 55 : 110;
    const ep = [];
    const ec = [];
    const es = [];
    const eph = [];
    const esp = [];
    const esw = [];
    const emberCols = [
      [2.1, 1.15, 0.45],
      [2.2, 0.75, 0.35],
      [2.0, 1.5, 0.9],
      [1.7, 0.6, 0.75],
      [1.1, 0.8, 2.0],
    ];
    for (let i = 0; i < emberCount; i++) {
      ep.push(-20 + er.next() * 40, 0.35 + er.next() * 2.0, -30 + er.next() * 36);
      const c = emberCols[er.int(0, emberCols.length - 1)];
      const b = 0.35 + er.next() * 0.6;
      ec.push(c[0] * b, c[1] * b, c[2] * b);
      es.push(0.55 + Math.pow(er.next(), 1.7) * 1.5);
      eph.push(er.next());
      esp.push(0.028 + er.next() * 0.05);
      esw.push(0.4 + er.next() * 1.1);
    }
    const eGeo = new THREE.BufferGeometry();
    eGeo.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
    eGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(ec, 3));
    eGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(es, 1));
    eGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(eph, 1));
    eGeo.setAttribute('aSpeed', new THREE.Float32BufferAttribute(esp, 1));
    eGeo.setAttribute('aSway', new THREE.Float32BufferAttribute(esw, 1));
    this.emberMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uPixelRatio: { value: 1 },
        uHeight: { value: window.innerHeight },
        uTexture: { value: sparkTexture() },
      },
      vertexShader: LAKE_EMBER_VERT,
      fragmentShader: LAKE_EMBER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.embers = new THREE.Points(eGeo, this.emberMat);
    this.embers.frustumCulled = false;
    this.embers.renderOrder = 10;
    this.three.add(this.embers);
  }

  /** Re-place the instanced lily pads with a gentle bob/sway. */
  _layoutPads(time) {
    const d = this._padDummy;
    const arr = this.padData;
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      const drift = 0.16;
      d.position.set(p.x + Math.sin(time * 0.22 + p.ph) * drift, 0.035 + Math.sin(time * 0.6 + p.ph) * 0.02, p.z + Math.cos(time * 0.19 + p.ph) * drift);
      d.rotation.set(Math.sin(time * 0.5 + p.ph) * 0.035, p.rot + Math.sin(time * 0.12 + p.ph) * 0.12, Math.cos(time * 0.43 + p.ph) * 0.03);
      d.scale.set(p.s, p.s, p.s);
      d.updateMatrix();
      this.pads.setMatrixAt(i, d.matrix);
    }
    this.pads.instanceMatrix.needsUpdate = true;
  }

  resize(aspect, pixelRatio = 1, csW = window.innerWidth, csH = window.innerHeight) {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.sky.resize(aspect);
    this.fireworks.setViewport(csW, csH, pixelRatio, this.camera.fov || 40);
  }

  /** Light up one lantern + its star. */
  pulseFriend(index) {
    if (index >= 0 && index < this.pulses.length) this.pulses[index] = 1;
  }

  /** Clear fireworks and re-arm the show (used when the film is replayed). */
  reset() {
    const fw = this.fireworks;
    if (fw) {
      fw.rockets.length = 0;
      fw.particles.length = 0;
      fw.life.fill(0);
      fw.alpha.fill(0);
      fw.cursor = 0;
    }
    for (let i = 0; i < this.pulses.length; i++) this.pulses[i] = 0;
    this.fwActive = false;
    this.fwClock = 0;
    this.nextLaunch = 0;
    this.launchIndex = 0;
    this.rnd = makeRng(2027 + 1);
    this.waterMat.uniforms.uFlash.value = 0;
    this.smoothU = 0;
  }

  /** Launch a user firework towards a screen point. */
  launchAtScreen(nx, ny) {
    const ndc = new THREE.Vector3(nx * 2 - 1, -(ny * 2 - 1), 0.5);
    ndc.unproject(this.camera);
    const origin = this.camera.position;
    const dir = ndc.sub(origin).normalize();
    const targetZ = -94;
    const t = (targetZ - origin.z) / dir.z;
    const x = clamp(origin.x + dir.x * t, -34, 34);
    const y = clamp(origin.y + dir.y * t, 16, 50);
    const style = ['peony', 'heart', 'ring', 'willow', 'double', 'chrys'][this.rnd.int(0, 5)];
    const palette = style === 'heart' ? 'rose' : FW_PALETTE_NAMES[this.rnd.int(0, FW_PALETTE_NAMES.length - 1)];
    this.fireworks.spawnRocket({ x, y, z: targetZ, style, palette, quick: true, power: 0.92 });
  }

  update({ time, dt, u, weight, pointer, active, viewW, viewH, pixelRatio }) {
    this.pixelRatio = pixelRatio || 1;
    this.smoothU = active ? damp(this.smoothU, u, 2.8, dt) : u;
    const su = clamp(this.smoothU, 0, 1);
    const aspect = this.aspect;
    const wide = smoothstep(0.75, 1.6, aspect);

    // ── environment ──
    this.sky.update(time, weight, dt);
    this.waterMat.uniforms.uTime.value = time;
    this.waterMat.uniforms.uOpacity.value = weight;
    this.waterMat.uniforms.uFlash.value *= Math.exp(-dt * 2.6);
    this.ambientMat.uniforms.uTime.value = time;
    this.ambientMat.uniforms.uOpacity.value = 0.75 * weight;
    this.moon.material.opacity = weight;
    this.moonHalo.material.opacity = 0.26 * weight * (0.9 + 0.1 * Math.sin(time * 0.45));
    for (const m of this.ridges) m.material.opacity = m.userData.baseOpacity * weight;

    // moonbeams, PBR pads & buds, drifting embers
    for (const m of this.shafts) {
      m.material.uniforms.uTime.value = time;
      m.material.uniforms.uOpacity.value = m.userData.base * weight * (0.72 + 0.28 * Math.sin(time * 0.21 + m.userData.phase));
    }
    this._layoutPads(time);
    this.padMat.opacity = weight;
    this.budMat.opacity = weight;
    this.stemPbrMat.opacity = weight;
    const showPbr = weight > 0.012;
    this.pads.visible = showPbr;
    this.moonLight.visible = showPbr;
    this.hemi.visible = showPbr;
    for (const b of this.buds) {
      b.group.visible = showPbr;
      b.group.position.x = b.baseX + Math.sin(time * 0.42 + b.phase) * 0.16;
      b.group.position.z = b.baseZ + Math.cos(time * 0.36 + b.phase) * 0.14;
      b.group.rotation.z = Math.sin(time * 0.5 + b.phase) * 0.055;
      b.bud.rotation.y += dt * 0.05;
    }
    this.emberMat.uniforms.uTime.value = time;
    this.emberMat.uniforms.uOpacity.value = weight;
    this.emberMat.uniforms.uPixelRatio.value = pixelRatio || 1;
    this.emberMat.uniforms.uHeight.value = viewH || window.innerHeight;

    // constellation — belongs to the friends chapter and dissolves as the
    // camera cranes up towards the fireworks. On very short landscape screens
    // there is no open sky for it, so only the six stars stay as sky stars.
    const vw = viewW || window.innerWidth;
    const vh = viewH || window.innerHeight;
    const tinyLand = vh < 620 && aspect > 1.5;
    const constFade = tinyLand ? 0 : smoothstep(0.44, 0.3, su);
    this.starMat.uniforms.uTime.value = time;
    this.starMat.uniforms.uOpacity.value = weight * (0.55 + 0.45 * constFade);
    this.dustMat.uniforms.uTime.value = time;
    this.dustMat.uniforms.uOpacity.value = 0.85 * weight * constFade;
    this.dust.visible = constFade > 0.01;
    this.lineMat.opacity = 0.3 * weight * constFade;
    this.lines.visible = constFade > 0.01;

    // lanterns & star highlights
    for (let i = 0; i < this.lanterns.length; i++) {
      const L = this.lanterns[i];
      const pulse = this.pulses[i] || 0;
      if (pulse > 0) this.pulses[i] = Math.max(0, pulse - dt * 0.85);
      const bob = Math.sin(time * L.speed + L.phase) * 0.09;
      const swayX = Math.sin(time * L.speed * 0.45 + L.phase * 1.7) * L.amp;
      const swayZ = Math.cos(time * L.speed * 0.33 + L.phase) * 0.25;
      L.group.position.x = L.baseX + swayX;
      L.group.position.z = L.baseZ + swayZ;
      L.group.position.y = 0.95 + bob;
      L.group.rotation.z = Math.sin(time * L.speed * 0.7 + L.phase) * 0.06;
      L.group.rotation.x = Math.cos(time * L.speed * 0.6 + L.phase) * 0.05;
      L.mat.uniforms.uTime.value = time;
      L.mat.uniforms.uOpacity.value = weight;
      L.mat.uniforms.uBoost.value = pulse;
      L.halo.material.opacity = (0.34 + 0.08 * Math.sin(time * 1.7 + L.phase) + pulse * 0.4) * weight;
      L.halo.scale.setScalar(4.3 + 1.5 * pulse + 0.25 * bob * 4);
      L.pool.position.x = L.group.position.x;
      L.pool.position.z = L.group.position.z;
      L.pool.material.opacity = (0.26 + 0.3 * pulse) * weight;
      L.refl.position.x = L.group.position.x;
      L.refl.position.z = L.group.position.z;
      L.refl.material.opacity = (0.22 + 0.25 * pulse) * weight;

      if (this.starHalos[i]) {
        const h = this.starHalos[i];
        h.material.opacity = (0.38 + 0.2 * Math.sin(time * 1.4 + i) + 0.5 * pulse) * weight * (0.35 + 0.65 * constFade);
        h.scale.setScalar(3.0 + 0.5 * Math.sin(time * 1.8 + i) + 2.6 * pulse);
      }
    }

    // ── fireworks scheduling ──
    // The lake timeline (134 → 300 s, 166 s): skim 0–0.40, fireworks 0.40–0.82,
    // wish finale 0.82–1. Fireworks light up as the camera finishes craning up,
    // so the sky is already alive when the Midnight act lands at su 0.40.
    const fwOn = su > 0.4;
    if (fwOn && !this.fwActive) {
      this.fwActive = true;
      this.fwClock = 0;
      this.nextLaunch = 0.15;
      this.launchIndex = 0;
    }
    if (!fwOn) this.fwActive = false;
    if (this.fwActive) {
      this.fwClock += dt;
      this.nextLaunch -= dt;
      const finale = su > 0.82;
      this.fireworks.intensity = weight * lerp(1.0, 0.86, smoothstep(0.82, 0.95, su));
      if (this.nextLaunch <= 0) {
        const style = FW_STYLES[this.launchIndex % FW_STYLES.length];
        const palette =
          style === 'heart' || style === 'willow'
            ? style === 'heart'
              ? 'rose'
              : 'gold'
            : FW_PALETTE_NAMES[this.rnd.int(0, FW_PALETTE_NAMES.length - 1)];
        const x = this.rnd.range(-26, 26);
        const y = this.rnd.range(25, 43) + (finale ? 2 : 0);
        const z = this.rnd.range(-122, -86);
        this.fireworks.spawnRocket({ x, y, z, style, palette, quick: true, power: 0.9 + this.rnd.next() * 0.14 });
        // a small opening salvo
        if (this.launchIndex < 2) {
          this.fireworks.spawnRocket({
            x: this.rnd.range(-24, 24),
            y: this.rnd.range(27, 42),
            z: this.rnd.range(-118, -88),
            style: this.launchIndex === 0 ? 'gold' : 'peony',
            palette: this.launchIndex === 0 ? 'gold' : 'ice',
            quick: true,
            power: 0.85,
          });
        }
        this.launchIndex++;
        this.nextLaunch = finale ? this.rnd.range(1.25, 2.05) : this.rnd.range(0.62, 1.0);
      }
    } else {
      this.fireworks.intensity = weight;
    }
    this.fireworks.material.uniforms.uOpacity.value = weight;
    this.fireworks.update(dt, time);

    // fireworks keep the water gently alive with ambient light
    if (this.fwActive) {
      this.waterMat.uniforms.uFlash.value = Math.max(
        this.waterMat.uniforms.uFlash.value,
        0.022 * (0.55 + 0.45 * Math.sin(time * 2.1)),
      );
    }

    for (const sp of this.bokeh) {
      const d = sp.userData;
      sp.position.x = d.baseX + Math.sin(time * 0.22 + d.phase) * 0.5;
      sp.position.y = d.baseY + Math.cos(time * 0.17 + d.phase) * 0.35;
      sp.material.opacity = d.bo * weight * (0.75 + 0.25 * Math.sin(time * 0.8 + d.phase * 2));
    }

    // ── camera: low skim among the lanterns → drift & rise → quick crane up
    //    as the first rockets climb → slow high arc through the fireworks →
    //    pull far back for the wide wish ──
    const cx = track(su, [
      [0.0, 3.2],
      [0.10, -1.6],
      [0.16, 0.2],
      [0.22, 1.6],
      [0.30, -0.3],
      [0.36, 0.9],
      [0.46, -0.9],
      [0.54, 0.4],
      [0.60, 0.9],
      [0.72, -0.6],
      [0.86, 0.3],
      [1.0, 0.45],
    ]);
    const cy = track(su, [
      [0.0, 1.45],
      [0.10, 1.7],
      [0.16, 2.1],
      [0.22, 3.0],
      [0.30, 4.3],
      [0.36, 6.0],
      [0.46, 7.6],
      [0.60, 8.7],
      [0.72, 9.1],
      [0.86, 9.9],
      [1.0, 10.3],
    ]);
    const cz = track(su, [
      [0.0, 15.5],
      [0.10, 10.6],
      [0.16, 12.2],
      [0.22, 17.0],
      [0.30, 20.8],
      [0.36, 24.2],
      [0.46, 28.2],
      [0.60, 31.0],
      [0.72, 33.2],
      [0.86, 35.6],
      [1.0, 37.0],
    ]);
    const tx = track(su, [
      [0.0, -1.4],
      [0.10, 1.0],
      [0.22, 0.5],
      [0.36, -0.2],
      [0.46, 0.2],
      [0.60, 0.0],
      [1.0, 0.0],
    ]);
    const ty = track(su, [
      [0.0, 2.1],
      [0.10, 2.6],
      [0.16, 3.2],
      [0.22, 4.4],
      [0.30, 7.0],
      [0.36, 9.8],
      [0.46, 12.0],
      [0.54, 13.2],
      [0.60, 14.0],
      [0.72, 15.0],
      [0.86, 15.8],
      [1.0, 16.4],
    ]);
    const tz = track(su, [
      [0.0, -34],
      [0.10, -42],
      [0.16, -46],
      [0.22, -54],
      [0.30, -64],
      [0.36, -72],
      [0.46, -79],
      [0.60, -83],
      [0.72, -87],
      [0.86, -91],
      [1.0, -93],
    ]);
    const fovK = track(su, [
      [0.0, 46],
      [0.10, 45],
      [0.16, 49],
      [0.22, 44],
      [0.30, 40],
      [0.36, 42],
      [0.46, 40],
      [0.72, 38],
      [0.86, 40],
      [1.0, 40],
    ]);
    const rollK = track(su, [
      [0.0, 0.0],
      [0.10, 0.03],
      [0.16, -0.05],
      [0.22, 0.0],
      [0.30, -0.03],
      [0.36, 0.03],
      [0.46, 0.0],
      [0.60, 0.015],
      [0.72, 0.0],
      [1.0, 0.0],
    ]);

    const zScale = aspect < 1.0 ? clamp(0.9 / aspect, 1, 1.55) : 1;
    const idleX = Math.sin(time * 0.16 + 2.2) * 0.34 + noise1(time * 0.1 + 14) * 0.18;
    const idleY = Math.sin(time * 0.2 + 0.5) * 0.14;
    this.camPos.set(
      cx + idleX + pointer.x * 0.55,
      cy + idleY + pointer.y * -0.22,
      cz * zScale + Math.sin(time * 0.12) * 0.3,
    );
    this.lookAt.set(
      tx + pointer.x * 0.45 + Math.sin(time * 0.13) * 0.2,
      ty + pointer.y * 0.4 + Math.sin(time * 0.17 + 0.8) * 0.12 - (1 - wide) * 0.6,
      tz,
    );
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.lookAt);
    this.camera.rotateZ(
      Math.sin(time * 0.15 + 0.4) * 0.009 -
        pointer.x * 0.007 +
        (su > 0.4 && su < 0.68 ? Math.sin(time * 0.3) * 0.004 : 0) +
        rollK,
    );
    const fov = fovK + lerp(8, 0, wide);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.fireworks.setViewport(vw, vh, this.pixelRatio || 1, fov);
    this.moon.position.x = MOON_POS[0] - pointer.x * 3.0;
    this.moonHalo.position.x = this.moon.position.x;

    // the star-heart is laid out in camera space, last, so it always floats in
    // the open sky between the top bar and the friends copy
    this.layoutConstellation(vw, vh, pointer, time);
  }

  /**
   * Place the constellation group so the heart's centre lands at a fixed
   * fraction of the viewport height and its height is a fixed fraction of the
   * viewport height, whatever the screen size. It sits at a constant distance
   * in front of the camera, so point sizes stay stable too.
   */
  layoutConstellation(vw, vh, pointer, time) {
    const aspect = vw / Math.max(1, vh);
    const portrait = aspect < 0.85;
    // centre (from the top) and height, as fractions of the viewport height
    const cyFrac = portrait ? 0.295 : 0.2;
    const hFrac = 0.2;
    const fov = (this.camera.fov * Math.PI) / 180;
    const D = 145;
    const visH = 2 * D * Math.tan(fov / 2);

    _cRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    _cUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    _cFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);

    const upOff = (0.5 - cyFrac) * visH + pointer.y * 0.22 + Math.sin(time * 0.27 + 1.1) * 0.12;
    const rightOff = pointer.x * 0.42 + Math.sin(time * 0.21) * 0.18;

    const g = this.constellation;
    g.position
      .copy(this.camera.position)
      .addScaledVector(_cFwd, D)
      .addScaledVector(_cUp, upOff)
      .addScaledVector(_cRight, rightOff);
    g.quaternion.copy(this.camera.quaternion);
    g.scale.setScalar((hFrac * visH) / HEART_HEIGHT);
  }
}
