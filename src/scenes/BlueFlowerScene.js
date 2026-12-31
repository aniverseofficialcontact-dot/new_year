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
//  Chapter 04 — The Blue Flower
//  A single luminous flower, rooted in a small crimson heart. Every petal is a
//  ribbon of light that unfurls as the camera cranes around it.
// ─────────────────────────────────────────────────────────────────────────────

const TWO_PI = Math.PI * 2;
const WATER_Y = -2.6;
const BLOOM_Y = 3.05;

const PALETTE = {
  top: [0.004, 0.010, 0.050],
  mid: [0.010, 0.032, 0.125],
  horizon: [0.024, 0.070, 0.215],
  glowA: [0.08, 0.28, 1.0],
  glowB: [0.32, 0.18, 0.9],
  glowAPos: [0.34, 0.58],
  glowBPos: [0.76, 0.26],
  glowASize: 0.42,
  glowBSize: 0.46,
  starDensity: 1.15,
  starBright: 1.05,
  nebula: 1.15,
  aurora: 0.5,
  starColor: [0.82, 0.90, 1.0],
};

function buildPetalGeometry() {
  const pos = [];
  const closed = [];
  const uv = [];
  const rings = [];
  const seeds = [];
  const idx = [];
  const rng = makeRng(909);

  const ribbon = (angle, L, W, ring, seed, zFactor = 1, cup = 0) => {
    const seg = 9;
    const base = pos.length / 3;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    for (let j = 0; j <= seg; j++) {
      const s = j / seg;

      // open pose
      let rO, zO, rC, zC;
      if (ring < 2.5) {
        rO = 0.12 + L * s * (0.95 - 0.12 * s);
        zO = zFactor * L * (0.62 * Math.pow(s, 1.9) - 0.26 * Math.pow(s, 4.0));
        rC = 0.11 + L * s * 0.15;
        zC = L * s * (0.8 - 0.06 * ring) - 0.12 * L * s * s;
      } else {
        // stamens: long, thin, reaching forward
        rO = 0.08 + L * s * 0.86;
        zO = L * (0.42 * Math.pow(s, 1.6) + 0.16 * s);
        rC = 0.06 + L * s * 0.08;
        zC = L * s * 0.92;
      }
      const twistO = 0.06 * s * (ring === 1 ? 1 : -0.5);
      const twistC = 0.55 * s + (ring - 1) * 0.2 * s;
      const xO = ca * rO - sa * rO * twistO * 0.32;
      const yO = sa * rO + ca * rO * twistO * 0.32;
      const xC = ca * rC - sa * rC * twistC * 0.55;
      const yC = sa * rC + ca * rC * twistC * 0.55;

      // width & tangent
      const waist = ring < 2.5 ? W : 0.026;
      const w = waist * Math.pow(Math.sin(Math.PI * Math.min(1, 0.045 + 0.955 * s)), 0.72) * (0.5 + 0.5 * s) + 0.006;
      const sideX = -sa;
      const sideY = ca;
      // edges cup gently forward (open) / wrap inwards (closed)
      const cupO = cup * w * 0.55;
      const cupC = 0.0;

      pos.push(xO + sideX * w, yO + sideY * w, zO + cupO, xO - sideX * w, yO - sideY * w, zO + cupO);
      closed.push(xC + sideX * w * 0.8, yC + sideY * w * 0.8, zC + cupC, xC - sideX * w * 0.8, yC - sideY * w * 0.8, zC + cupC);
      uv.push(-1, s, 1, s);
      rings.push(ring, ring);
      seeds.push(seed, seed);
      if (j < seg) {
        const a = base + j * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  };

  // outer ring — the big star
  const outerCount = 13;
  for (let i = 0; i < outerCount; i++) {
    const a = (i / outerCount) * TWO_PI + 0.12 + rng.range(-0.07, 0.07);
    const L = 2.08 * rng.range(0.88, 1.08);
    ribbon(a, L, 0.34, 0, rng.next(), rng.range(0.8, 1.1), 0.55);
  }
  // middle ring — slightly rotated, shorter, lifted
  const midCount = 9;
  for (let i = 0; i < midCount; i++) {
    const a = ((i + 0.5) / midCount) * TWO_PI + 0.2 + rng.range(-0.08, 0.08);
    const L = 1.5 * rng.range(0.88, 1.08);
    ribbon(a, L, 0.29, 1, rng.next(), rng.range(1.0, 1.35), 0.8);
  }
  // inner ring — tight crown around the glowing heart
  const innerCount = 6;
  for (let i = 0; i < innerCount; i++) {
    const a = ((i + 0.25) / innerCount) * TWO_PI + 0.5 + rng.range(-0.08, 0.08);
    const L = 0.9 * rng.range(0.9, 1.08);
    ribbon(a, L, 0.23, 2, rng.next(), rng.range(1.25, 1.6), 0.9);
  }
  // stamens
  const stamenCount = 13;
  for (let i = 0; i < stamenCount; i++) {
    const a = (i / stamenCount) * TWO_PI + 0.03 + rng.range(-0.1, 0.1);
    const L = rng.range(1.15, 1.85);
    ribbon(a, L, 0.02, 3, rng.next(), 1, 0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aClosed', new THREE.Float32BufferAttribute(closed, 3));
  geo.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aRing', new THREE.Float32BufferAttribute(rings, 1));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geo.setIndex(idx);
  return geo;
}

const PETAL_VERT = /* glsl */ `
  attribute vec3 aClosed;
  attribute vec2 aUv;
  attribute float aRing;
  attribute float aSeed;

  uniform float uTime;
  uniform float uOpen;
  uniform float uGain;

  varying vec2 vUv;
  varying float vRing;
  varying float vSeed;

  void main() {
    float bend = smoothstep(0.0, 1.0, uOpen);
    // outer petals open a touch before the inner ones
    float delay = (2.0 - min(aRing, 2.0)) * 0.055;
    float open = smoothstep(delay, 1.0 - delay * 0.4, uOpen + 0.04);
    vec3 p = mix(aClosed, position, open);

    float s = aUv.y;
    float ph = aSeed * 6.2831;
    // calligraphic sway, stronger at petal tips
    p.z += sin(uTime * 0.95 + ph + s * 2.6 + aRing) * 0.11 * s * s;
    p.x += sin(uTime * 0.72 + ph * 1.7 + s * 3.1) * 0.055 * s * s;
    p.y += cos(uTime * 0.83 + ph * 1.3 + s * 2.2) * 0.045 * s * s;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    vUv = aUv;
    vRing = aRing;
    vSeed = aSeed;
  }
`;

const PETAL_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uGain;
  uniform float uOpen;

  varying vec2 vUv;
  varying float vRing;
  varying float vSeed;

  void main() {
    float t = clamp(vUv.y, 0.0, 1.0);
    float across = vUv.x;
    vec3 deep = vec3(0.015, 0.045, 0.34);
    vec3 mid = vec3(0.10, 0.42, 1.05);
    vec3 bright = vec3(0.52, 0.86, 1.25);
    vec3 white = vec3(0.95, 1.2, 1.45);

    vec3 col;
    if (vRing > 2.5) {
      col = mix(mid * 0.9, white, smoothstep(0.1, 0.95, t));
      col += vec3(0.4, 0.7, 1.2) * smoothstep(0.75, 1.0, t) * 0.6;
    } else {
      col = mix(deep, mid, smoothstep(0.0, 0.42, t));
      col = mix(col, bright, smoothstep(0.4, 1.0, t));

      // petal edges and veins
      float edge = 1.0 - abs(across);
      col *= 0.72 + 0.42 * smoothstep(0.0, 0.55, edge);
      float vein = exp(-across * across * 26.0);
      col += bright * vein * 0.32 * smoothstep(0.05, 0.9, t);
      float lines = pow(0.5 + 0.5 * sin(across * 21.0 + sin(t * 26.0 + vSeed * 6.0) * 0.9 + vSeed * 6.0), 5.0);
      col += vec3(0.24, 0.52, 1.0) * lines * 0.22 * smoothstep(0.12, 0.85, t) * smoothstep(0.95, 0.45, abs(across));
      // glowing tip + faint warm heart at the root
      col += vec3(0.55, 0.85, 1.05) * smoothstep(0.8, 1.0, t) * 0.55;
      col += vec3(0.35, 0.2, 0.55) * smoothstep(0.22, 0.0, t) * 0.35;
    }

    float shimmer = 0.86 + 0.14 * sin(uTime * 1.35 + vSeed * 6.2831 + t * 4.0 + uOpen * 3.0);
    col *= shimmer * uGain;
    gl_FragColor = vec4(col, uOpacity);
  }
`;

function makePetalMaterial(gain) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uOpacity: { value: 1 },
      uGain: { value: gain },
    },
    vertexShader: PETAL_VERT,
    fragmentShader: PETAL_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

// ── stem ─────────────────────────────────────────────────────────────────────
function buildStemGeometry() {
  const seg = 18;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= seg; j++) {
    const s = j / seg;
    const y = 0.62 + (BLOOM_Y - 0.62) * s;
    const x = 0.18 * Math.sin(Math.PI * s) + 0.05 * Math.sin(s * 2.4);
    const z = 0.1 * Math.sin(Math.PI * s);
    const w = lerp(0.09, 0.05, s);
    pos.push(x - w, y, z, x + w, y, z);
    uv.push(-1, s, 1, s);
    if (j < seg) {
      const a = j * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

const STEM_VERT = /* glsl */ `
  attribute vec2 aUv;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec3 p = position;
    float s = aUv.y;
    p.x += sin(uTime * 0.8 + s * 3.2) * 0.055 * s * s;
    p.z += cos(uTime * 0.7 + s * 2.4) * 0.045 * s * s;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    vUv = aUv;
  }
`;
const STEM_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float t = clamp(vUv.y, 0.0, 1.0);
    float core = 1.0 - abs(vUv.x);
    vec3 deep = vec3(0.03, 0.12, 0.62);
    vec3 lit = vec3(0.25, 0.62, 1.25);
    vec3 col = mix(deep, lit, pow(t, 0.8)) * (0.55 + 0.65 * core);
    float pulse = 0.5 + 0.5 * sin(t * 16.0 - uTime * 2.4);
    col += vec3(0.35, 0.65, 1.1) * smoothstep(0.55, 1.0, pulse) * 0.5;
    gl_FragColor = vec4(col, uOpacity);
  }
`;

// ── the little crimson heart at the root ─────────────────────────────────────
function buildHeartPod() {
  const shape = new THREE.Shape();
  const N = 64;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * TWO_PI;
    const x = (16 * Math.pow(Math.sin(t), 3)) / 16;
    const y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
    const px = x * 0.38;
    const py = (y + 0.16) * 0.38;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.17,
    bevelEnabled: true,
    bevelSegments: 4,
    bevelSize: 0.055,
    bevelThickness: 0.06,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.085);
  geo.computeVertexNormals();
  return geo;
}

const HEART_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const HEART_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    float rim = pow(1.0 - max(dot(normalize(vN), normalize(vView)), 0.0), 2.2);
    vec3 base = mix(vec3(0.075, 0.0, 0.012), vec3(0.62, 0.035, 0.075), 0.5 + 0.5 * vN.y);
    vec3 col = base + vec3(1.0, 0.2, 0.26) * rim * 0.75;
    col += vec3(0.25, 0.4, 1.0) * pow(max(vN.y, 0.0), 2.0) * 0.35;
    col *= 0.9 + 0.2 * sin(uTime * 2.0);
    gl_FragColor = vec4(col, uOpacity);
  }
`;

// ── pool of light / water mirror ─────────────────────────────────────────────
const POOL_VERT = /* glsl */ `
  varying vec2 vP;
  void main() {
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const POOL_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vP;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uOpen;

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
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.1 + 3.7; a *= 0.5; }
    return v;
  }
  void main() {
    vec2 p = vP;
    float d = length(p);
    float glow = exp(-d * d * 0.028);
    float caust = fbm(p * 0.85 + vec2(uTime * 0.06, uTime * 0.04));
    float caust2 = fbm(p * 1.9 - vec2(uTime * 0.05, atan(p.y, p.x) * 1.3 + uTime * 0.08));
    vec3 deep = vec3(0.008, 0.035, 0.24);
    vec3 lit = vec3(0.055, 0.28, 0.95);
    vec3 col = mix(deep, lit, smoothstep(0.25, 0.8, caust * 0.7 + caust2 * 0.45));

    float ring = sin(d * 2.5 - uTime * 1.15 + caust2 * 2.2);
    float lines = pow(max(ring * 0.5 + 0.5, 0.0), 7.0);
    col += vec3(0.28, 0.62, 1.1) * lines * smoothstep(0.3, 1.0, d) * exp(-d * 0.14) * 0.55;

    // tiny glints on the water
    vec2 gp = p * 5.5;
    vec2 gi = floor(gp);
    vec2 gf = fract(gp) - 0.5;
    float gh = hash21(gi);
    vec2 go = (vec2(gh, hash21(gi + 8.3)) - 0.5) * 0.7;
    float glint = smoothstep(0.07, 0.0, length(gf - go)) * step(0.86, gh);
    glint *= 0.5 + 0.5 * sin(uTime * (1.5 + gh * 3.0) + gh * 40.0);
    col += vec3(0.6, 0.85, 1.2) * glint * exp(-d * 0.12) * 0.5;

    col *= glow * (0.9 + 0.12 * sin(uTime * 1.2)) * (0.75 + 0.35 * uOpen);
    float fade = smoothstep(24.0, 6.0, d);
    gl_FragColor = vec4(col * fade, uOpacity);
  }
`;

// ── water surface: fragile ripple sheen from above, bright Snell window from below ──
const SURF_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const SURF_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uOpen;
  uniform vec2 uCenter;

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
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.07 + 3.1; a *= 0.5; }
    return v;
  }

  void main() {
    vec2 p = vWorld.xz - uCenter;
    float d = length(p);
    float n = fbm(p * 0.45 + vec2(uTime * 0.045, -uTime * 0.032));
    float n2 = fbm(p * 1.1 - vec2(uTime * 0.03, uTime * 0.05));
    float ring = sin(d * 2.1 - uTime * 1.35 + n * 3.2);
    float crest = pow(max(ring * 0.5 + 0.5, 0.0), 6.0) * exp(-d * 0.1);

    // premultiplied output: additive from above, opaque-ish window from below
    if (gl_FrontFacing) {
      // seen from above: thin glassy ripple lines and glints across the dark water
      float glint = pow(vnoise(vec2(p.x * 1.7 + uTime * 0.1, p.y * 3.1 - uTime * 0.07)), 5.0);
      vec3 col = vec3(0.32, 0.62, 1.15) * (crest * 0.55 + glint * 0.55) * (0.45 + 0.55 * uOpen);
      col *= exp(-d * 0.055);
      gl_FragColor = vec4(col * uOpacity, 0.0);
    } else {
      // seen from below: the rippling bright window to the sky, dark where the
      // surface tilts away from the critical angle
      // Snell's window: a bright rippling pool of sky above the flower, fading
      // into deep blue water with caustic veins further out
      float win = exp(-d * d * 0.018);
      float waves = n * 0.58 + n2 * 0.42 + crest * 0.2;
      float open = smoothstep(0.26, 0.86, waves * 0.86 + win * 0.34);
      vec3 deep = vec3(0.005, 0.024, 0.13);
      vec3 mid = vec3(0.045, 0.22, 0.66);
      vec3 bright = vec3(0.34, 0.62, 1.08);
      vec3 col = mix(deep, mid, open);
      col = mix(col, bright, smoothstep(0.62, 1.08, waves * 0.72 + win * 0.5 + crest * 0.42));
      // crisp ripple veins glinting on the underside of the surface
      float veins = pow(vnoise(vec2(p.x * 1.3 + uTime * 0.08, p.y * 2.4 - uTime * 0.06)), 6.0);
      col += vec3(0.3, 0.58, 1.0) * (crest * 0.32 + veins * 0.4) * exp(-d * 0.075);
      col *= 0.72 + 0.34 * uOpen;
      gl_FragColor = vec4(col * uOpacity, uOpacity);
    }
  }
`;

// ── underwater backdrop: a living blue dome that closes in around the lens ──
const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const DOME_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uOpen;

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
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.13 + 5.2; a *= 0.5; }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float up = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 deep = vec3(0.004, 0.016, 0.075);
    vec3 mid = vec3(0.014, 0.065, 0.26);
    vec3 top = vec3(0.055, 0.20, 0.55);
    vec3 col = mix(deep, mid, smoothstep(0.18, 0.62, up));
    col = mix(col, top, smoothstep(0.58, 0.98, up));

    // caustic light dancing on the underside of the surface
    float c1 = fbm(vec2(atan(d.x, d.z) * 2.6, uTime * 0.12) + d.y * 3.4);
    float c2 = fbm(d.xz * 4.5 + vec2(uTime * 0.07, -uTime * 0.05));
    float caust = pow(max(c1 * 0.65 + c2 * 0.5, 0.0), 2.6);
    col += vec3(0.22, 0.52, 1.1) * caust * smoothstep(0.42, 0.95, up) * (0.55 + 0.35 * uOpen);

    // faint volumetric shafts fanning out from the bloom's light
    float ang = atan(d.x, d.z);
    float shafts = pow(0.5 + 0.5 * sin(ang * 9.0 + c1 * 4.0 + uTime * 0.15), 5.0);
    col += vec3(0.16, 0.36, 0.95) * shafts * smoothstep(0.3, 0.9, up) * 0.3;

    // soft glow low on the horizon so there is always light to swim toward
    col += vec3(0.03, 0.09, 0.26) * exp(-abs(d.y + 0.08) * 5.5);
    gl_FragColor = vec4(col, uOpacity);
  }
`;

// ── underwater god rays ──────────────────────────────────────────────────────
const RAY_FRAG = /* glsl */ `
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
    float v = vUv.y; // 1 at the surface, 0 at the bottom
    float across = vUv.x - 0.5;
    float sway = sin(v * 2.6 + uSeed * 4.0 + uTime * 0.35) * 0.055 * (1.0 - v);
    float width = 0.1 + 0.34 * (1.0 - v);
    float edge = smoothstep(width, width * 0.15, abs(across + sway));
    float fade = smoothstep(0.0, 0.9, v) * smoothstep(1.0, 0.93, v);
    float streak = 0.5 + 0.5 * sin(vUv.x * 27.0 + uSeed * 13.0 + sin(v * 4.0 + uTime * 0.5) * 1.5);
    float dust = 0.72 + 0.28 * vnoise(vec2(vUv.x * 8.0 + uSeed * 2.0, v * 5.0 - uTime * 0.22));
    float a = edge * fade * streak * dust;
    gl_FragColor = vec4(uColor * a * uOpacity, 1.0);
  }
`;

// ── rising bubbles ───────────────────────────────────────────────────────────
const BUBBLE_VERT = /* glsl */ `
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSize;
  attribute float aSway;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uHeight;
  uniform float uUnder;
  varying float vAlpha;

  void main() {
    float life = fract(aPhase + uTime * aSpeed);
    vec3 p = position;
    p.y += life * 6.6;
    p.x += sin(uTime * 1.5 + aPhase * 31.0) * 0.32 * aSway + sin(life * 9.0 + aPhase * 12.0) * 0.14;
    p.z += cos(uTime * 1.2 + aPhase * 23.0) * 0.28 * aSway;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = aSize * uPixelRatio * (uHeight / 900.0) * (190.0 / max(-mv.z, 0.5));
    gl_PointSize = clamp(size, 1.0, 64.0);
    vAlpha = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.84, 1.0, life)) * uUnder;
  }
`;
const BUBBLE_FRAG = /* glsl */ `
  precision highp float;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;
    float rim = smoothstep(0.5, 0.43, r) - smoothstep(0.42, 0.3, r);
    float glint = smoothstep(0.16, 0.0, length(c - vec2(-0.13, -0.14)));
    float a = (rim * 0.85 + glint * 1.0 + 0.07) * vAlpha * uOpacity;
    vec3 col = mix(vec3(0.25, 0.6, 1.25), vec3(0.9, 0.97, 1.2), glint);
    gl_FragColor = vec4(col * a, a);
  }
`;

export class BlueFlowerScene {
  constructor({ aspect, lowPower = false, envMap = null }) {
    this.three = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 200);
    this.aspect = aspect;
    this.lowPower = lowPower;

    this.sky = new BackdropSky(PALETTE, aspect);
    this.three.add(this.sky.mesh);

    this.root = new THREE.Group();
    this.root.position.set(0, WATER_Y, 0);
    this.three.add(this.root);

    this.mirror = new THREE.Group();
    this.mirror.position.set(0, WATER_Y, 0);
    this.mirror.scale.set(1, -0.82, 1);
    this.three.add(this.mirror);

    const flowerGeo = buildPetalGeometry();

    // main + reflection petals
    this.petalMat = makePetalMaterial(1.0);
    this.mirrorMat = makePetalMaterial(0.34);
    const bloom = new THREE.Mesh(flowerGeo, this.petalMat);
    bloom.position.set(0, BLOOM_Y, 0);
    bloom.frustumCulled = false;
    bloom.renderOrder = 5;
    this.root.add(bloom);

    const mirrorBloom = new THREE.Mesh(flowerGeo, this.mirrorMat);
    mirrorBloom.position.set(0, BLOOM_Y, 0);
    mirrorBloom.frustumCulled = false;
    mirrorBloom.renderOrder = 0;
    this.mirror.add(mirrorBloom);

    // stem
    this.stemMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
      vertexShader: STEM_VERT,
      fragmentShader: STEM_FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    const stem = new THREE.Mesh(buildStemGeometry(), this.stemMat);
    stem.frustumCulled = false;
    stem.renderOrder = 3;
    this.root.add(stem);

    this.mirrorStemMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
      vertexShader: STEM_VERT,
      fragmentShader: STEM_FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mirrorStem = new THREE.Mesh(buildStemGeometry(), this.mirrorStemMat);
    mirrorStem.frustumCulled = false;
    mirrorStem.renderOrder = 0;
    this.mirror.add(mirrorStem);

    // heart pod
    this.podMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
      vertexShader: HEART_VERT,
      fragmentShader: HEART_FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    const pod = new THREE.Mesh(buildHeartPod(), this.podMat);
    pod.position.set(0, 0.42, 0);
    pod.renderOrder = 4;
    this.root.add(pod);

    this.podMirrorMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
      vertexShader: HEART_VERT,
      fragmentShader: HEART_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const podMirror = new THREE.Mesh(buildHeartPod(), this.podMirrorMat);
    podMirror.position.set(0, 0.42, 0);
    podMirror.renderOrder = 0;
    this.mirror.add(podMirror);

    // pool of reflected light under the flower
    this.poolMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 }, uOpen: { value: 0 } },
      vertexShader: POOL_VERT,
      fragmentShader: POOL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(64, 64, 1, 1), this.poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, WATER_Y + 0.02, 0);
    pool.renderOrder = 1;
    this.three.add(pool);

    // halos
    this.haloBig = glowSprite(glowTexture(), '#2c5dff', 12, 0.32);
    this.haloBig.position.set(0, WATER_Y + BLOOM_Y, -1.2);
    this.haloBig.material.depthTest = false;
    this.haloBig.renderOrder = -5;
    this.three.add(this.haloBig);

    this.haloCore = glowSprite(sparkTexture(), '#bfe4ff', 4.4, 0.55);
    this.haloCore.position.set(0, WATER_Y + BLOOM_Y, 0.4);
    this.haloCore.material.depthTest = false;
    this.haloCore.renderOrder = 6;
    this.three.add(this.haloCore);

    this.haloMirror = glowSprite(glowTexture(), '#2c5dff', 9, 0.12);
    this.haloMirror.position.set(0, WATER_Y - BLOOM_Y * 0.82, -1.0);
    this.haloMirror.material.depthTest = false;
    this.haloMirror.renderOrder = -5;
    this.three.add(this.haloMirror);

    // floating motes
    const mr = makeRng(717);
    const count = lowPower ? 120 : 230;
    const mp = [];
    const mc = [];
    const ms = [];
    const mph = [];
    const cols = [
      [0.45, 0.75, 1.9],
      [0.75, 0.95, 1.7],
      [0.25, 0.45, 1.5],
      [1.3, 0.9, 0.65],
      [0.7, 0.5, 1.7],
    ];
    for (let i = 0; i < count; i++) {
      const a = mr.next() * TWO_PI;
      const rr = 1.0 + mr.next() * 6.5;
      mp.push(Math.cos(a) * rr, WATER_Y + 0.2 + mr.next() * 6.5, Math.sin(a) * rr * 0.8 - 0.3);
      const c = cols[mr.chance(0.12) ? 3 : mr.int(0, 4)];
      const b = 0.35 + 0.75 * mr.next();
      mc.push(c[0] * b, c[1] * b, c[2] * b);
      ms.push(0.55 + 1.8 * Math.pow(mr.next(), 2.0));
      mph.push(mr.next());
    }
    this.moteMat = makePointsMaterial({ texture: glowTexture(), sizeScale: 1.0, opacity: 0.85, drift: 0.35 });
    this.motes = buildPoints({ positions: mp, colors: mc, sizes: ms, phases: mph }, this.moteMat);
    this.motes.renderOrder = 8;
    this.three.add(this.motes);

    // soft bokeh in the deep background
    this.bokeh = [];
    const br = makeRng(118);
    const bCols = ['#2e5cff', '#5a8cff', '#6b4bff', '#3fd1ff'];
    for (let i = 0; i < (lowPower ? 8 : 14); i++) {
      const sp = glowSprite(br.chance(0.5) ? bokehTexture() : glowTexture(), bCols[br.int(0, 3)], 0.7 + br.next() * 2.2, 0.07 + br.next() * 0.11);
      sp.position.set((br.next() - 0.5) * 20, WATER_Y + 0.5 + br.next() * 8, -3 - br.next() * 5);
      sp.material.depthTest = false;
      sp.renderOrder = -10;
      sp.userData = { baseX: sp.position.x, baseY: sp.position.y, phase: br.next() * 6.28, bo: sp.material.opacity };
      this.bokeh.push(sp);
      this.three.add(sp);
    }

    // ── the underwater world ──
    this.surfaceMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uOpen: { value: 0 },
        uCenter: { value: new THREE.Vector2(0, 0) },
      },
      vertexShader: SURF_VERT,
      fragmentShader: SURF_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(150, 150, 1, 1), this.surfaceMat);
    surface.rotation.x = -Math.PI / 2;
    surface.position.set(0, WATER_Y + 0.015, 0);
    surface.renderOrder = 12;
    surface.frustumCulled = false;
    this.three.add(surface);

    this.domeMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uOpen: { value: 0 } },
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.NormalBlending,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(34, 28, 18), this.domeMat);
    dome.position.set(0, WATER_Y - 2.0, 0);
    dome.renderOrder = -90;
    dome.frustumCulled = false;
    this.three.add(dome);

    // ── PBR lily pads and moon-lotus buds (lit, env-mapped, soft shadows) ──
    this.fxGroup = new THREE.Group();
    this.three.add(this.fxGroup);

    this.moonLight = new THREE.DirectionalLight(0xb9d2ff, 1.65);
    this.moonLight.position.set(6.5, 10.5, 6.0);
    this.moonLight.target.position.set(0, WATER_Y + 0.2, 0);
    this.moonLight.castShadow = true;
    const sm = lowPower ? 512 : 1024;
    this.moonLight.shadow.mapSize.set(sm, sm);
    const sc = this.moonLight.shadow.camera;
    sc.left = -11;
    sc.right = 11;
    sc.top = 11;
    sc.bottom = -11;
    sc.near = 1;
    sc.far = 42;
    this.moonLight.shadow.bias = -0.0006;
    this.moonLight.shadow.normalBias = 0.03;
    this.three.add(this.moonLight, this.moonLight.target);
    this.hemi = new THREE.HemisphereLight(0x86aaff, 0x1a0c2e, 0.7);
    this.three.add(this.hemi);

    this.padMat = lilyPadMaterial({ envMap, color: 0xa9e2b8, envMapIntensity: 0.65 });
    const padGeo = lilyPadGeometry(lowPower ? 30 : 44, lowPower ? 8 : 11);
    const padCount = lowPower ? 9 : 14;
    this.pads = new THREE.InstancedMesh(padGeo, this.padMat, padCount);
    this.pads.receiveShadow = true;
    this.pads.frustumCulled = false;
    this.padData = [];
    const pr = makeRng(551);
    const dummy = new THREE.Object3D();
    // most pads float behind the flower, the rest in a loose far ring — the
    // foreground in front of the lens stays clear for the stem and its heart
    const behind = Math.ceil(padCount * 0.62);
    for (let i = 0; i < padCount; i++) {
      let a, rad;
      if (i < behind) {
        a = Math.PI + 0.38 + (i / (behind - 1)) * (Math.PI - 0.76) + pr.range(-0.22, 0.22);
        rad = 3.3 + pr.next() * 4.0;
      } else {
        a = pr.range(0, TWO_PI);
        rad = 7.2 + pr.next() * 3.6;
      }
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad * 0.85;
      const s = 0.3 + Math.pow(pr.next(), 1.3) * 0.56;
      this.padData.push({
        x,
        z,
        y: WATER_Y + 0.035 + pr.next() * 0.02,
        rotY: pr.next() * TWO_PI,
        rx: pr.range(-0.05, 0.05),
        rz: pr.range(-0.05, 0.05),
        s,
        sy: s * (0.85 + pr.next() * 0.25),
        ph: pr.next() * TWO_PI,
      });
      dummy.position.set(x, WATER_Y + 0.045, z);
      dummy.rotation.set(pr.range(-0.04, 0.04), pr.next() * TWO_PI, pr.range(-0.04, 0.04));
      dummy.scale.set(s, s * (0.85 + pr.next() * 0.25), s);
      dummy.updateMatrix();
      this.pads.setMatrixAt(i, dummy.matrix);
    }
    this.pads.instanceMatrix.needsUpdate = true;
    this.fxGroup.add(this.pads);

    // closed lotus buds rising out of the water; they cast the soft shadows
    this.buds = [];
    this.budMat = lotusBudMaterial({ envMap, color: 0xb6a4e6, emissive: 0x140d36, emissiveIntensity: 0.4 });
    this.stemPbrMat = new THREE.MeshStandardMaterial({
      color: 0x1b3a52,
      roughness: 0.72,
      metalness: 0.0,
      envMap,
      envMapIntensity: 0.7,
      transparent: true,
      opacity: 1,
    });
    const budGeo = lotusBudGeometry();
    const budCount = lowPower ? 2 : 3;
    const budAngles = [3.72, 4.85, 5.75, 2.65, 1.85];
    for (let i = 0; i < budCount; i++) {
      const a = budAngles[i % budAngles.length] + pr.range(-0.18, 0.18);
      const rad = 5.4 + pr.next() * 3.0;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad * 0.85;
      const h = 0.72 + pr.next() * 0.72;
      const group = new THREE.Group();
      group.position.set(x, WATER_Y + 0.02, z);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.036, h, 7), this.stemPbrMat);
      stem.position.y = h / 2;
      stem.castShadow = true;
      const bud = new THREE.Mesh(budGeo, this.budMat);
      const bs = 0.58 + pr.next() * 0.22;
      bud.scale.setScalar(bs);
      bud.position.y = h + 0.02;
      bud.rotation.set(pr.range(-0.12, 0.12), pr.next() * TWO_PI, pr.range(-0.14, 0.14));
      bud.castShadow = true;
      group.add(stem, bud);
      this.fxGroup.add(group);
      this.buds.push({ group, bud, stem, phase: pr.next() * TWO_PI, baseX: x, baseZ: z });
    }

    // underwater god rays slanting down from the surface
    this.rays = [];
    const rayGeo = new THREE.PlaneGeometry(1, 1);
    rayGeo.translate(0, 0.5, 0);
    const raySpots = [
      [-2.6, -1.8, 2.0, 8.6, 0.25, 0.0],
      [2.8, -2.6, 2.4, 9.2, -0.22, 1.3],
      [0.4, 2.3, 1.7, 8.0, 0.12, 2.6],
      [-4.4, 1.4, 2.1, 8.8, -0.3, 3.9],
      [4.2, 0.8, 1.9, 8.2, 0.18, 5.2],
    ];
    const rayCount = lowPower ? 3 : raySpots.length;
    for (let i = 0; i < rayCount; i++) {
      const [x, z, w, h, tilt, seed] = raySpots[i];
      for (let k = 0; k < 2; k++) {
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0 },
            uSeed: { value: seed + k * 2.7 },
            uColor: { value: new THREE.Vector3(0.32, 0.62, 1.2) },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
          `,
          fragmentShader: RAY_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(rayGeo, mat);
        mesh.position.set(x, WATER_Y + 0.02, z);
        mesh.scale.set(w, h, 1);
        mesh.rotation.set(0, seed + k * Math.PI * 0.5, tilt);
        mesh.renderOrder = 13;
        mesh.frustumCulled = false;
        mesh.userData = { base: 0.36 + 0.07 * (i % 3), phase: seed * 1.9 + k };
        this.fxGroup.add(mesh);
        this.rays.push(mesh);
      }
    }

    // rising bubbles
    const br2 = makeRng(883);
    const bubCount = lowPower ? 70 : 150;
    const bp = [];
    const bph = [];
    const bsp = [];
    const bsz = [];
    const bsw = [];
    for (let i = 0; i < bubCount; i++) {
      const a = br2.next() * TWO_PI;
      const rr = Math.sqrt(br2.next()) * 6.4;
      bp.push(Math.cos(a) * rr, -5.9 + br2.next() * 4.6, Math.sin(a) * rr * 0.85);
      bph.push(br2.next());
      bsp.push(0.055 + br2.next() * 0.085);
      bsz.push(0.55 + Math.pow(br2.next(), 1.8) * 2.0);
      bsw.push(0.5 + br2.next());
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
    bGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(bph, 1));
    bGeo.setAttribute('aSpeed', new THREE.Float32BufferAttribute(bsp, 1));
    bGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(bsz, 1));
    bGeo.setAttribute('aSway', new THREE.Float32BufferAttribute(bsw, 1));
    this.bubbleMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uUnder: { value: 0 },
        uOpacity: { value: 1 },
        uPixelRatio: { value: 1 },
        uHeight: { value: window.innerHeight },
      },
      vertexShader: BUBBLE_VERT,
      fragmentShader: BUBBLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.bubbles = new THREE.Points(bGeo, this.bubbleMat);
    this.bubbles.frustumCulled = false;
    this.bubbles.renderOrder = 14;
    this.three.add(this.bubbles);

    // small luminous fish gliding through the underwater pass
    this.fishMat = new THREE.MeshStandardMaterial({
      color: 0xbdeeff,
      emissive: 0x2f8fe6,
      emissiveIntensity: 1.25,
      roughness: 0.25,
      metalness: 0.25,
      envMap,
      envMapIntensity: 1.3,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const fishBody = new THREE.SphereGeometry(1, 10, 7);
    fishBody.scale(0.4, 0.21, 0.12);
    const fishTail = new THREE.BufferGeometry();
    fishTail.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [0, 0, 0, -0.36, 0.26, 0, -0.2, 0, 0, 0, 0, 0, -0.2, 0, 0, -0.36, -0.26, 0],
        3,
      ),
    );
    fishTail.computeVertexNormals();
    const fishFin = new THREE.BufferGeometry();
    fishFin.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-0.08, 0.17, 0, 0.14, 0.17, 0, -0.04, 0.38, 0], 3),
    );
    fishFin.computeVertexNormals();
    this.fish = [];
    const fr = makeRng(1291);
    // world-space heights (WATER_Y is -2.6; the mirrored bloom hangs around -5.1)
    // three rings circling the submerged bloom (camera orbits at radius 4.2–5.2,
    // so the rings at 2.3–3.3 sweep fish through the foreground and around the petals)
    const schools = [
      { cx: 0.2, cz: 0.4, cy: -3.65, rx: 3.0, rz: 2.2, dir: 1, speed: 0.34 },
      { cx: -0.3, cz: -0.2, cy: -4.55, rx: 3.3, rz: 2.5, dir: -1, speed: 0.27 },
      { cx: 0.1, cz: 0.6, cy: -4.05, rx: 2.3, rz: 1.7, dir: 1, speed: 0.42 },
    ];
    const fishCount = lowPower ? 8 : 16;
    const per = Math.floor(fishCount / schools.length);
    const counts = schools.map((_, s) => per + (s < fishCount % schools.length ? 1 : 0));
    const seen = [0, 0, 0];
    for (let i = 0; i < fishCount; i++) {
      const sid = i % schools.length;
      const school = schools[sid];
      const idx = seen[sid]++;
      const g = new THREE.Group();
      const body = new THREE.Mesh(fishBody, this.fishMat);
      const tail = new THREE.Mesh(fishTail, this.fishMat);
      tail.position.x = -0.34;
      const fin = new THREE.Mesh(fishFin, this.fishMat);
      g.add(body, tail, fin);
      g.visible = false;
      g.frustumCulled = false;
      this.fxGroup.add(g);
      this.fish.push({
        g,
        tail,
        school,
        // evenly spaced around each ring so a few are always in frame
        phase: (idx / counts[sid]) * TWO_PI + sid * 1.7 + fr.range(-0.18, 0.18),
        radK: 0.88 + fr.next() * 0.22,
        yOff: fr.range(-0.35, 0.35),
        size: 0.36 + fr.next() * 0.22,
        wig: 7.0 + fr.next() * 4.5,
        wigPh: fr.next() * TWO_PI,
      });
    }

    this.under = 0;
    this.smoothU = 0;
    this.fx = 0;
    this.fxSmooth = 0;
    this.camPos = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
  }

  resize(aspect) {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.sky.resize(aspect);
  }

  update({ time, dt, u, weight, pointer, active, viewH, pixelRatio }) {
    this.smoothU = active ? damp(this.smoothU, u, 3.4, dt) : u;
    const su = clamp(this.smoothU, 0, 1);
    const aspect = this.aspect;
    const wide = smoothstep(0.82, 1.6, aspect);

    // flower slides from centre (mobile) to the left third (desktop)
    const wideTarget = -2.05 * wide;
    // paused / single-frame updates (seek, scrub) snap instead of stalling
    if (active) this.fxSmooth = dt > 0 ? damp(this.fxSmooth, wideTarget, 2.6, dt) : wideTarget;
    const fx = wide < 0.4 ? this.fxSmooth : active ? this.fxSmooth : wideTarget;
    this.fx = fx;
    this.root.position.x = fx;
    this.mirror.position.x = fx;
    this.haloBig.position.x = fx;
    this.haloCore.position.x = fx;
    this.haloMirror.position.x = fx;
    this.fxGroup.position.x = fx;
    this.surfaceMat.uniforms.uCenter.value.set(fx, 0);
    this.bubbles.position.x = fx;
    this.moonLight.position.x = fx + 6.5;
    this.moonLight.target.position.x = fx;
    this.moonLight.target.updateMatrixWorld();

    // ── camera choreography (spherical around the flower; h = 0 is the water line)
    //    wide over the water → fast orbit → macro push as it blooms → dive →
    //    long underwater pass around the stem, reflection and fish → break the
    //    surface → wide reveal ──
    const az = track(su, [
      [0.0, -0.85],
      [0.12, -0.95],
      [0.28, 0.55],
      [0.42, 1.35],
      [0.50, 1.9],
      [0.58, 2.5],
      [0.66, 3.2],
      [0.74, 3.9],
      [0.82, 4.5],
      [0.88, 4.9],
      [0.92, 4.4],
      [1.0, 3.5],
    ]);
    const rad = track(su, [
      [0.0, 16.5],
      [0.12, 15.2],
      [0.28, 9.2],
      [0.42, 5.6],
      [0.50, 4.4],
      [0.58, 5.2],
      [0.66, 4.3],
      [0.74, 5.0],
      [0.82, 4.2],
      [0.86, 4.5],
      [0.92, 9.8],
      [1.0, 14.5],
    ]);
    const h = track(su, [
      [0.0, 1.8],
      [0.12, 1.5],
      [0.28, 4.4],
      [0.42, 2.7],
      [0.50, -0.4],
      [0.57, -1.05],
      [0.64, -1.55],
      [0.72, -1.05],
      [0.79, -1.65],
      [0.86, -0.55],
      [0.92, 4.2],
      [1.0, 5.4],
    ]);
    const ty = track(su, [
      [0.0, 0.4],
      [0.12, 0.45],
      [0.28, 0.55],
      [0.42, 0.5],
      [0.50, -1.3],
      [0.58, -2.3],
      [0.67, -2.05],
      [0.75, -2.45],
      [0.83, -2.1],
      [0.88, -1.2],
      [0.93, 0.5],
      [1.0, 0.55],
    ]);
    const fovK = track(su, [
      [0.0, 42],
      [0.12, 40],
      [0.28, 33],
      [0.42, 28],
      [0.50, 46],
      [0.58, 44],
      [0.66, 40],
      [0.74, 45],
      [0.82, 42],
      [0.86, 46],
      [0.92, 54],
      [1.0, 40],
    ]);
    const rollK = track(su, [
      [0.0, 0.0],
      [0.28, -0.05],
      [0.42, 0.04],
      [0.50, 0.0],
      [0.58, 0.06],
      [0.66, -0.05],
      [0.74, 0.05],
      [0.82, -0.04],
      [0.86, 0.02],
      [0.92, 0.07],
      [1.0, 0.0],
    ]);
    // 1 = flower in the left third while above water, 0 = centred underwater
    // (plain smoothsteps keep the edges clean — a steep track key would overshoot)
    const shiftK = 1 - smoothstep(0.44, 0.52, su) * (1 - smoothstep(0.86, 0.94, su));
    const zScale = aspect < 1.0 ? clamp(0.92 / aspect, 1, 2.15) : 1;
    const shift = 2.15 * wide * shiftK;
    const targetX = fx + shift + pointer.x * 0.3;
    const targetY = WATER_Y + ty - 0.5 * (1 - wide) + pointer.y * -0.12;
    const idleX = Math.sin(time * 0.18 + 1.7) * 0.32 + noise1(time * 0.12 + 9) * 0.16;
    const idleY = Math.sin(time * 0.22 + 0.4) * 0.16;

    this.camPos.set(
      targetX + Math.sin(az) * rad + idleX + pointer.x * 0.5,
      WATER_Y + h + idleY - pointer.y * 0.25,
      Math.cos(az) * rad * zScale + Math.sin(time * 0.14 + 1) * 0.3,
    );
    this.lookAt.set(targetX + Math.sin(time * 0.15) * 0.12, targetY + Math.sin(time * 0.19 + 0.5) * 0.08, 0);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.lookAt);
    this.camera.rotateZ(Math.sin(time * 0.17 + 0.8) * 0.012 - pointer.x * 0.01 + rollK);
    const fov = fovK + lerp(6, 0, wide);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    // how far under the surface the lens is (smoothed so the dive is a wash, not a cut)
    const camH = this.camPos.y - WATER_Y;
    const underT = smoothstep(0.18, -0.55, camH);
    this.under = active && dt > 0 ? damp(this.under, underT, 9.0, dt) : underT;
    const under = clamp(this.under, 0, 1);
    const dry = 1 - under;

    // the flower opens through the orbit and macro push, finishing just as the
    // camera slips under the surface so the petals unfold on both sides of the water
    const openBase = smoothstep(0.03, 0.52, su);
    const breathe = 0.025 * Math.sin(time * 0.9) + pointer.x * 0.025;
    const uOpen = clamp(openBase * 0.94 + 0.06 + breathe * openBase * 2.0, 0, 1.08);
    this.uOpen = uOpen;

    // environment uniforms (the fake mirrored reflection, pool and sky glows
    // switch off while the camera is under water)
    this.petalMat.uniforms.uTime.value = time;
    this.petalMat.uniforms.uOpen.value = uOpen;
    this.petalMat.uniforms.uOpacity.value = weight;
    this.mirrorMat.uniforms.uTime.value = time;
    this.mirrorMat.uniforms.uOpen.value = uOpen;
    // the mirrored bloom stays softly visible underwater — the flower unfolding
    // on the underside of the surface as seen from below
    this.mirrorMat.uniforms.uOpacity.value = weight * (1 - under * 0.38);
    this.stemMat.uniforms.uTime.value = time;
    this.stemMat.uniforms.uOpacity.value = weight;
    this.mirrorStemMat.uniforms.uTime.value = time;
    this.mirrorStemMat.uniforms.uOpacity.value = weight * 0.55 * (1 - under * 0.45);
    this.podMat.uniforms.uTime.value = time;
    this.podMat.uniforms.uOpacity.value = weight;
    this.podMirrorMat.uniforms.uTime.value = time;
    this.podMirrorMat.uniforms.uOpacity.value = weight * 0.5 * (1 - under * 0.35);
    this.poolMat.uniforms.uTime.value = time;
    this.poolMat.uniforms.uOpacity.value = weight * (1 - under * 0.78);
    this.poolMat.uniforms.uOpen.value = openBase;
    this.moteMat.uniforms.uTime.value = time;
    this.moteMat.uniforms.uOpacity.value = 0.85 * weight * (1 - under * 0.45);
    this.sky.update(time, weight, dt);

    // surface, underwater dome, light shafts and bubbles
    this.surfaceMat.uniforms.uTime.value = time;
    this.surfaceMat.uniforms.uOpacity.value = weight;
    this.surfaceMat.uniforms.uOpen.value = openBase;
    this.domeMat.uniforms.uTime.value = time;
    this.domeMat.uniforms.uOpacity.value = under * weight;
    this.domeMat.uniforms.uOpen.value = openBase;
    for (const m of this.rays) {
      m.material.uniforms.uTime.value = time;
      m.material.uniforms.uOpacity.value = m.userData.base * under * weight * (0.72 + 0.28 * Math.sin(time * 0.5 + m.userData.phase));
    }
    this.bubbleMat.uniforms.uTime.value = time;
    this.bubbleMat.uniforms.uUnder.value = under;
    this.bubbleMat.uniforms.uOpacity.value = weight;
    this.bubbleMat.uniforms.uPixelRatio.value = pixelRatio || 1;
    this.bubbleMat.uniforms.uHeight.value = viewH || window.innerHeight;

    // PBR pads, buds and their soft shadows
    const pbrVis = weight * (1 - under * 0.94);
    this.padMat.opacity = pbrVis;
    this.budMat.opacity = pbrVis;
    this.stemPbrMat.opacity = pbrVis;
    const showPbr = pbrVis > 0.012;
    this.pads.visible = showPbr;
    this.pads.castShadow = false;
    this.moonLight.visible = showPbr;
    this.hemi.visible = weight > 0.012;
    if (showPbr) {
      const d = this._padDummy || (this._padDummy = new THREE.Object3D());
      for (let i = 0; i < this.padData.length; i++) {
        const p = this.padData[i];
        d.position.set(p.x + Math.sin(time * 0.2 + p.ph) * 0.12, p.y + Math.sin(time * 0.62 + p.ph) * 0.018, p.z + Math.cos(time * 0.17 + p.ph) * 0.1);
        d.rotation.set(p.rx + Math.sin(time * 0.5 + p.ph) * 0.03, p.rotY + Math.sin(time * 0.11 + p.ph) * 0.1, p.rz + Math.cos(time * 0.47 + p.ph) * 0.025);
        d.scale.set(p.s, p.sy, p.s);
        d.updateMatrix();
        this.pads.setMatrixAt(i, d.matrix);
      }
      this.pads.instanceMatrix.needsUpdate = true;
    }
    for (const b of this.buds) {
      b.group.visible = showPbr;
      b.group.position.x = b.baseX + Math.sin(time * 0.5 + b.phase) * 0.14;
      b.group.position.z = b.baseZ + Math.cos(time * 0.42 + b.phase) * 0.12;
      b.group.rotation.z = Math.sin(time * 0.55 + b.phase) * 0.05;
      b.bud.rotation.y += dt * 0.06;
    }

    // fish only exist in the underwater pass
    const fishVis = under * weight;
    this.fishMat.opacity = fishVis;
    const showFish = fishVis > 0.015;
    for (const f of this.fish) {
      f.g.visible = showFish;
      if (!showFish) continue;
      const s = f.school;
      const th = f.phase + time * s.speed * s.dir;
      const rx = s.rx * f.radK;
      const rz = s.rz * f.radK;
      const dx = -Math.sin(th) * rx * s.dir;
      const dz = Math.cos(th) * rz * s.dir;
      const bob = Math.sin(time * 0.7 + f.phase * 2.6) * 0.16;
      f.g.position.set(
        s.cx + Math.cos(th) * rx,
        s.cy + f.yOff + bob,
        s.cz + Math.sin(th) * rz,
      );
      f.g.rotation.set(0, Math.atan2(-dz, dx), Math.sin(time * 0.9 + f.phase) * 0.09);
      // ease fish down when they drift right up to the lens so nothing huge
      // ever blocks the bloom
      const near = Math.hypot(
        f.g.position.x - this.camPos.x,
        f.g.position.y - this.camPos.y,
        f.g.position.z - this.camPos.z,
      );
      const nearK = clamp((near - 1.1) / 2.1, 0.16, 1);
      const sz = f.size * nearK * (0.9 + 0.1 * Math.sin(time * 0.5 + f.phase));
      f.g.scale.set(sz, sz, sz);
      f.tail.rotation.y = Math.sin(time * f.wig + f.wigPh) * 0.6;
    }

    for (const sp of this.bokeh) {
      const d = sp.userData;
      sp.position.x = d.baseX + fx * 0.4 + Math.sin(time * 0.25 + d.phase) * 0.5;
      sp.position.y = d.baseY + Math.cos(time * 0.2 + d.phase) * 0.4;
      sp.material.opacity = d.bo * weight * dry * (0.75 + 0.25 * Math.sin(time * 0.7 + d.phase * 2));
    }

    const pulse = 0.5 + 0.5 * Math.sin(time * 1.4);
    this.haloBig.material.opacity = (0.22 + 0.16 * openBase + 0.05 * pulse) * weight * (1 - under * 0.6);
    this.haloBig.scale.setScalar((10.5 + 2.2 * openBase + pulse * 0.6) * 1.0);
    this.haloCore.material.opacity = (0.38 + 0.16 * pulse) * openBase * weight * (1 - under * 0.55);
    this.haloCore.scale.setScalar(3.8 + 0.9 * openBase + 0.35 * pulse);
    this.haloMirror.material.opacity = 0.1 * weight * dry * (0.8 + 0.3 * pulse);

    // slow axial turn + subtle lean
    const turn = lerp(-0.35, 0.42, su) + Math.sin(time * 0.19) * 0.06 + pointer.x * 0.12;
    this.root.rotation.y = turn;
    this.mirror.rotation.y = turn;
    const tilt = Math.sin(time * 0.23 + 0.6) * 0.025 - pointer.y * 0.035;
    this.root.rotation.z = tilt;
    this.mirror.rotation.z = -tilt * 0.25;
    this.root.position.y = WATER_Y + Math.sin(time * 0.8) * 0.035;
    this.mirror.position.y = WATER_Y;

    this.motes.position.x = fx * 0.5 + pointer.x * 0.3;
  }
}
