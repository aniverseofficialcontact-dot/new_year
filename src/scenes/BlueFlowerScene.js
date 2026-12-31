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
    vP = position.xz;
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

export class BlueFlowerScene {
  constructor({ aspect, lowPower = false }) {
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

  update({ time, dt, u, weight, pointer, active }) {
    this.smoothU = active ? damp(this.smoothU, u, 3.4, dt) : u;
    const su = clamp(this.smoothU, 0, 1);
    const aspect = this.aspect;
    const wide = smoothstep(0.82, 1.6, aspect);

    // flower slides from centre (mobile) to the left third (desktop)
    const wideTarget = -2.05 * wide;
    if (active) this.fxSmooth = damp(this.fxSmooth, wideTarget, 2.6, dt);
    const fx = wide < 0.4 ? this.fxSmooth : active ? this.fxSmooth : wideTarget;
    this.fx = fx;
    this.root.position.x = fx;
    this.mirror.position.x = fx;
    this.haloBig.position.x = fx;
    this.haloCore.position.x = fx;
    this.haloMirror.position.x = fx;

    // bloom opens with film progress and breathes with the pointer
    const openBase = smoothstep(0.03, 0.44, su);
    const breathe = 0.025 * Math.sin(time * 0.9) + pointer.x * 0.025;
    const uOpen = clamp(openBase * 0.94 + 0.06 + breathe * openBase * 2.0, 0, 1.08);
    this.uOpen = uOpen;

    // environment uniforms
    this.petalMat.uniforms.uTime.value = time;
    this.petalMat.uniforms.uOpen.value = uOpen;
    this.petalMat.uniforms.uOpacity.value = weight;
    this.mirrorMat.uniforms.uTime.value = time;
    this.mirrorMat.uniforms.uOpen.value = uOpen;
    this.mirrorMat.uniforms.uOpacity.value = weight;
    this.stemMat.uniforms.uTime.value = time;
    this.stemMat.uniforms.uOpacity.value = weight;
    this.mirrorStemMat.uniforms.uTime.value = time;
    this.mirrorStemMat.uniforms.uOpacity.value = weight * 0.55;
    this.podMat.uniforms.uTime.value = time;
    this.podMat.uniforms.uOpacity.value = weight;
    this.podMirrorMat.uniforms.uTime.value = time;
    this.podMirrorMat.uniforms.uOpacity.value = weight * 0.5;
    this.poolMat.uniforms.uTime.value = time;
    this.poolMat.uniforms.uOpacity.value = weight;
    this.poolMat.uniforms.uOpen.value = openBase;
    this.moteMat.uniforms.uTime.value = time;
    this.moteMat.uniforms.uOpacity.value = 0.85 * weight;
    this.sky.update(time, weight, dt);
    for (const sp of this.bokeh) {
      const d = sp.userData;
      sp.position.x = d.baseX + fx * 0.4 + Math.sin(time * 0.25 + d.phase) * 0.5;
      sp.position.y = d.baseY + Math.cos(time * 0.2 + d.phase) * 0.4;
      sp.material.opacity = d.bo * weight * (0.75 + 0.25 * Math.sin(time * 0.7 + d.phase * 2));
    }

    const pulse = 0.5 + 0.5 * Math.sin(time * 1.4);
    this.haloBig.material.opacity = (0.22 + 0.16 * openBase + 0.05 * pulse) * weight;
    this.haloBig.scale.setScalar((10.5 + 2.2 * openBase + pulse * 0.6) * 1.0);
    this.haloCore.material.opacity = (0.38 + 0.16 * pulse) * openBase * weight;
    this.haloCore.scale.setScalar(3.8 + 0.9 * openBase + 0.35 * pulse);
    this.haloMirror.material.opacity = 0.1 * weight * (0.8 + 0.3 * pulse);

    // slow axial turn + subtle lean
    const turn = lerp(-0.35, 0.42, su) + Math.sin(time * 0.19) * 0.06 + pointer.x * 0.12;
    this.root.rotation.y = turn;
    this.mirror.rotation.y = turn;
    const tilt = Math.sin(time * 0.23 + 0.6) * 0.025 - pointer.y * 0.035;
    this.root.rotation.z = tilt;
    this.mirror.rotation.z = -tilt * 0.25;
    this.root.position.y = WATER_Y + Math.sin(time * 0.8) * 0.035;
    this.mirror.position.y = WATER_Y;

    // ── orbiting crane shot ──
    const ox = track(su, [
      [0.0, -3.4],
      [0.3, -1.7],
      [0.62, 0.8],
      [0.85, 2.6],
      [1.0, 2.1],
    ]);
    const oy = track(su, [
      [0.0, -0.85],
      [0.3, -0.15],
      [0.62, 0.42],
      [1.0, 0.85],
    ]);
    const oz = track(su, [
      [0.0, 14.4],
      [0.32, 12.0],
      [0.65, 10.5],
      [1.0, 9.4],
    ]);
    const zScale = aspect < 1.0 ? clamp(0.92 / aspect, 1, 2.15) : 1;
    const shift = 2.15 * wide;
    const targetX = fx + shift + pointer.x * 0.3;
    const targetY = 0.2 - 0.8 * (1 - wide) + pointer.y * -0.12;
    const idleX = Math.sin(time * 0.18 + 1.7) * 0.32 + noise1(time * 0.12 + 9) * 0.16;
    const idleY = Math.sin(time * 0.22 + 0.4) * 0.16;

    this.camPos.set(
      targetX + ox + idleX + pointer.x * 0.5,
      targetY + oy + idleY - pointer.y * 0.25,
      oz * zScale + Math.sin(time * 0.14 + 1) * 0.3,
    );
    this.lookAt.set(targetX + Math.sin(time * 0.15) * 0.12, targetY + Math.sin(time * 0.19 + 0.5) * 0.08, 0);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.lookAt);
    this.camera.rotateZ(Math.sin(time * 0.17 + 0.8) * 0.012 - pointer.x * 0.01);
    const fov = lerp(43, 38, wide);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    this.motes.position.x = fx * 0.5 + pointer.x * 0.3;
  }
}
