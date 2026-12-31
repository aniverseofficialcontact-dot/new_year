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

// ─────────────────────────────────────────────────────────────────────────────
//  Chapters 02 & 03 — The Garden
//  A moonlit meadow of ~3,600 hand-built flowers and ~7,000 wind-blown grass
//  blades. The camera walks a long, low dolly through the field, then rises.
// ─────────────────────────────────────────────────────────────────────────────

const TWO_PI = Math.PI * 2;
const CAM_START_Z = 55;
const CAM_END_Z = 7;

const PALETTE = {
  top: [0.008, 0.020, 0.065],
  mid: [0.030, 0.052, 0.128],
  horizon: [0.300, 0.115, 0.185],
  glowA: [0.95, 0.34, 0.28],
  glowB: [0.12, 0.34, 0.72],
  glowAPos: [0.74, 0.47],
  glowBPos: [0.22, 0.72],
  glowASize: 0.26,
  glowBSize: 0.38,
  starDensity: 1.05,
  starBright: 0.95,
  nebula: 0.9,
  aurora: 0.85,
  starColor: [0.88, 0.93, 1.0],
};

const pathX = (z) => 1.6 * Math.sin(z * 0.035) + 0.8 * Math.sin(z * 0.017 + 1.0);
const camLateral = (z) => Math.sin(z * 0.085 + 0.4) * 1.6;

function terrainH(x, z) {
  const px = pathX(z);
  const d = Math.abs(x - px);
  const side = smoothstep(3.4, 27, d);
  const sideSign = x >= px ? 1 : -1;
  const hills =
    side *
    (4.2 + 2.1 * Math.sin(z * 0.026 + sideSign * 1.2) + 1.5 * Math.sin(x * 0.075 + z * 0.032 + sideSign * 0.6));
  const gentle = 0.32 * Math.sin(x * 0.14 + z * 0.06) * smoothstep(2.4, 12, d);
  return hills + gentle;
}

// ── geometry: meadow flower ──────────────────────────────────────────────────
function buildMeadowFlowerGeometry() {
  const pos = [];
  const uv = [];
  const kind = [];
  const idx = [];

  // stem
  const stemSeg = 4;
  const stemBase = pos.length / 3;
  for (let j = 0; j <= stemSeg; j++) {
    const s = j / stemSeg;
    const y = 2.35 * s;
    const swayX = 0.12 * Math.sin(s * 1.7);
    const w = 0.03 * (1 - 0.55 * s);
    pos.push(swayX - w, y, 0, swayX + w, y, 0);
    uv.push(-1, s, 1, s);
    kind.push(0, 0);
    if (j < stemSeg) {
      const a = stemBase + j * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  // six cupped petals
  const petalSeg = 3;
  for (let p = 0; p < 6; p++) {
    const a = (p / 6) * TWO_PI + 0.25;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const base = pos.length / 3;
    for (let j = 0; j <= petalSeg; j++) {
      const s = j / petalSeg;
      const r = 0.07 + 0.88 * s;
      const y = 2.35 + 0.13 * s + 0.2 * Math.pow(s, 1.8) + 0.06 * p * 0.0;
      const w = 0.215 * Math.pow(Math.sin(Math.PI * Math.min(1, s * 0.96 + 0.035)), 0.68) + 0.012;
      pos.push(ca * r - sa * w, y, sa * r + ca * w, ca * r + sa * w, y, sa * r - ca * w);
      uv.push(-1, s, 1, s);
      kind.push(1, 1);
      if (j < petalSeg) {
        const q = base + j * 2;
        idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  geo.setIndex(idx);
  return geo;
}

const FLOWER_VERT = /* glsl */ `
  attribute vec3 aOffset;
  attribute vec3 aTint;
  attribute float aScale;
  attribute float aPhase;
  attribute float aSpin;
  attribute vec2 aUv;
  attribute float aKind;

  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vPhase;
  varying float vKind;

  void main() {
    vec3 p = position;
    float ca = cos(aSpin);
    float sa = sin(aSpin);
    p.xz = vec2(p.x * ca - p.z * sa, p.x * sa + p.z * ca);
    vec3 world = aOffset + p * aScale;

    float h = clamp(position.y / 2.35, 0.0, 1.0);
    float ph = aPhase * 6.2831;
    float w1 = sin(uTime * 1.12 + ph + aOffset.x * 0.31 + aOffset.z * 0.22);
    float w2 = sin(uTime * 2.05 + ph * 1.7 + aOffset.x * 0.53);
    world.x += (w1 * 0.17 + w2 * 0.045) * h * h * aScale;
    world.z += (w2 * 0.10 - w1 * 0.055) * h * h * aScale;
    if (aKind > 0.5) {
      world.y += sin(uTime * 2.7 + ph * 2.0 + aUv.y * 3.4) * 0.024 * h * aScale;
    }

    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);

    vUv = aUv;
    vTint = aTint;
    vPhase = aPhase;
    vKind = aKind;
  }
`;

const FLOWER_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uFog;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vPhase;
  varying float vKind;

  void main() {
    float t = clamp(vUv.y, 0.0, 1.0);
    vec3 col;
    if (vKind < 0.5) {
      vec3 root = vec3(0.012, 0.036, 0.040);
      vec3 tip = vec3(0.060, 0.135, 0.105);
      col = mix(root, tip, t);
    } else {
      vec3 root = mix(vec3(0.07, 0.015, 0.04), vTint * 0.42, 0.48);
      vec3 tip = mix(vTint, vec3(1.0, 0.92, 0.8), 0.26);
      col = mix(root, tip, smoothstep(0.0, 0.86, t));
      float vein = exp(-vUv.x * vUv.x * 9.0);
      col += vTint * vein * 0.2 * smoothstep(0.15, 0.9, t);
      col *= 0.86 + 0.14 * sin(uTime * 1.5 + vPhase * 6.2831 + t * 2.0);
    }
    gl_FragColor = vec4(col, uOpacity);
  }
`;

// ── geometry: grass blade ────────────────────────────────────────────────────
function buildBladeGeometry() {
  const heights = [0, 0.42, 0.76, 1.0];
  const widths = [0.055, 0.046, 0.028, 0.004];
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j < heights.length; j++) {
    const bend = 0.16 * heights[j] * heights[j];
    pos.push(-widths[j] + bend, heights[j], 0, widths[j] + bend, heights[j], 0);
    uv.push(-1, heights[j], 1, heights[j]);
    if (j < heights.length - 1) {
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

const GRASS_VERT = /* glsl */ `
  attribute vec3 aOffset;
  attribute vec3 aTint;
  attribute vec2 aScale;
  attribute float aPhase;
  attribute float aSpin;
  attribute vec2 aUv;

  uniform float uTime;
  varying float vT;
  varying vec3 vTint;
  varying float vPhase;

  void main() {
    vec3 p = position;
    float ca = cos(aSpin);
    float sa = sin(aSpin);
    // local height 0..1, width in x
    p.xz = vec2(p.x * ca - p.z * sa, p.x * sa + p.z * ca);
    p.x *= aScale.y;
    p.z *= aScale.y;
    p.y *= aScale.x;
    vec3 world = aOffset + p;

    float h = aUv.y;
    float ph = aPhase * 6.2831;
    float w1 = sin(uTime * 1.35 + ph + aOffset.x * 0.36 + aOffset.z * 0.25);
    float w2 = sin(uTime * 2.5 + ph * 1.9 + aOffset.x * 0.6);
    world.x += (w1 * 0.24 + w2 * 0.07) * h * h * aScale.x;
    world.z += (w2 * 0.13 - w1 * 0.07) * h * h * aScale.x;
    world.y -= abs(w1) * 0.05 * h * h * aScale.x;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
    vT = h;
    vTint = aTint;
    vPhase = aPhase;
  }
`;

const GRASS_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpacity;
  varying float vT;
  varying vec3 vTint;
  varying float vPhase;
  void main() {
    vec3 root = vec3(0.008, 0.022, 0.034);
    vec3 tip = mix(vec3(0.035, 0.105, 0.105), vTint, 0.55);
    vec3 col = mix(root, tip, smoothstep(0.0, 1.0, vT));
    col += vec3(0.05, 0.055, 0.08) * vT * vT * 0.55;
    col *= 0.88 + 0.12 * sin(uTime * 2.0 + vPhase * 6.2831 + vT * 4.0);
    gl_FragColor = vec4(col, uOpacity);
  }
`;

const TERRAIN_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vN;
  void main() {
    vWorld = position;
    vN = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TERRAIN_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vN;
  uniform float uOpacity;
  uniform vec3 uDeep;
  uniform vec3 uLit;
  uniform vec3 uWarm;
  uniform vec3 uFog;
  uniform float uTime;

  void main() {
    vec3 n = normalize(vN);
    vec3 lightDir = normalize(vec3(-0.35, 0.82, 0.45));
    float light = smoothstep(-0.15, 0.9, dot(n, lightDir));
    float hemi = n.y * 0.5 + 0.5;
    vec3 col = mix(uDeep, uLit, clamp(light * 0.78 + hemi * 0.22, 0.0, 1.0));
    float ripple = 0.5 + 0.5 * sin(vWorld.x * 0.75 + sin(vWorld.z * 0.6) * 1.6) * sin(vWorld.z * 0.68 + 1.2);
    col = mix(col, uWarm, smoothstep(0.52, 1.0, ripple) * light * 0.3);
    float dist = length(vWorld.xz - cameraPosition.xz);
    float fog = smoothstep(16.0, 210.0, dist);
    col = mix(col, uFog, fog * 0.96);
    gl_FragColor = vec4(col, uOpacity);
  }
`;

function buildRidge({ z, baseY, amp, seed, color, opacity = 1 }) {
  const N = 180;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= N; i++) {
    const x = -600 + (i / N) * 1200;
    const t = x * 0.012 + seed;
    const peaks =
      0.5 +
      0.26 * Math.sin(t * 1.35 + 0.5) +
      0.2 * Math.sin(t * 2.75 + 1.3) +
      0.12 * Math.sin(t * 5.3 + seed * 2.1) +
      0.06 * Math.sin(t * 11.7 + seed);
    const jag = Math.pow(Math.abs(Math.sin(t * 3.1 + seed)), 1.6) * 0.16;
    const y = baseY + amp * (peaks + jag);
    pos.push(x, -60, 0, x, y, 0);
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

export class GardenScene {
  constructor({ aspect, lowPower = false }) {
    this.three = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 1400);
    this.aspect = aspect;
    this.lowPower = lowPower;
    this.three.add(this.camera);

    this.sky = new BackdropSky(PALETTE, aspect);
    this.three.add(this.sky.mesh);

    // ── terrain ──
    const tGeo = new THREE.PlaneGeometry(560, 660, lowPower ? 90 : 128, lowPower ? 100 : 148);
    tGeo.rotateX(-Math.PI / 2);
    tGeo.translate(0, 0, -180);
    const tp = tGeo.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      tp.setY(i, terrainH(tp.getX(i), tp.getZ(i)));
    }
    tGeo.computeVertexNormals();
    this.terrainMat = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 1 },
        uTime: { value: 0 },
        uDeep: { value: new THREE.Vector3(0.008, 0.018, 0.040) },
        uLit: { value: new THREE.Vector3(0.040, 0.070, 0.130) },
        uWarm: { value: new THREE.Vector3(0.115, 0.070, 0.115) },
        uFog: { value: new THREE.Vector3(0.115, 0.060, 0.150) },
      },
      vertexShader: TERRAIN_VERT,
      fragmentShader: TERRAIN_FRAG,
      transparent: true,
      depthWrite: true,
    });
    const terrain = new THREE.Mesh(tGeo, this.terrainMat);
    terrain.frustumCulled = false;
    terrain.renderOrder = 2;
    this.three.add(terrain);

    // ── mountain silhouettes (far → near) ──
    this.ridges = [];
    const ridgeDefs = [
      { z: -330, baseY: 10, amp: 34, seed: 1.3, color: '#241a3e', opacity: 0.85 },
      { z: -265, baseY: 6, amp: 21, seed: 4.6, color: '#15152f', opacity: 0.95 },
      { z: -205, baseY: 4, amp: 12, seed: 8.2, color: '#0b1024', opacity: 1.0 },
    ];
    for (const def of ridgeDefs) {
      const m = buildRidge(def);
      m.renderOrder = -20;
      m.userData.baseOpacity = def.opacity;
      this.ridges.push(m);
      this.three.add(m);
    }

    // ── moon ──
    this.moonHalo = glowSprite(glowTexture(), '#ffd9a8', 104, 0.3);
    this.moonHalo.position.set(47, 31, -300);
    this.moonHalo.material.depthTest = false;
    this.moonHalo.renderOrder = -30;
    this.three.add(this.moonHalo);

    this.moon = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: moonTexture(),
        color: 0xfff1d6,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      }),
    );
    this.moon.scale.setScalar(31);
    this.moon.position.set(47, 31, -300);
    this.moon.renderOrder = -29;
    this.three.add(this.moon);

    // warm horizon mist
    this.mists = [];
    const mistDefs = [
      [-55, 5.0, -165, 130, 32, '#ff967c', 0.09],
      [40, 4.0, -175, 150, 30, '#ffb088', 0.08],
      [0, 8.0, -210, 190, 40, '#8f7dff', 0.07],
      [-90, 12, -190, 110, 36, '#6f8cff', 0.06],
    ];
    for (const [x, y, z, sx, sy, col, op] of mistDefs) {
      const sp = glowSprite(glowTexture(), col, 1, op);
      sp.position.set(x, y, z);
      sp.scale.set(sx, sy, 1);
      sp.material.depthTest = false;
      sp.renderOrder = -25;
      sp.userData.baseOpacity = op;
      this.mists.push(sp);
      this.three.add(sp);
    }

    // ── grass ──
    const gr = makeRng(303);
    const grassCount = lowPower ? 3400 : 7200;
    const gBase = buildBladeGeometry();
    const gGeo = new THREE.InstancedBufferGeometry();
    gGeo.index = gBase.index;
    gGeo.setAttribute('position', gBase.getAttribute('position'));
    gGeo.setAttribute('aUv', gBase.getAttribute('aUv'));
    gGeo.instanceCount = grassCount;
    const gOff = new Float32Array(grassCount * 3);
    const gTint = new Float32Array(grassCount * 3);
    const gScale = new Float32Array(grassCount * 2);
    const gPhase = new Float32Array(grassCount);
    const gSpin = new Float32Array(grassCount);
    const grassTints = [
      [0.42, 0.8, 0.72],
      [0.28, 0.62, 0.78],
      [0.95, 0.6, 0.45],
      [0.42, 0.36, 0.85],
    ];
    for (let i = 0; i < grassCount; i++) {
      const z = -38 + gr.next() * 118;
      const spread = gr.chance(0.72) ? 10 + gr.next() * 17 : 18 + gr.next() * 22;
      const side = gr.chance(0.5) ? 1 : -1;
      const x = pathX(z) + side * (0.8 + Math.pow(gr.next(), 0.85) * spread);
      gOff[i * 3] = x;
      gOff[i * 3 + 1] = terrainH(x, z) - 0.04;
      gOff[i * 3 + 2] = z;
      const c = grassTints[gr.int(0, 3)];
      const b = 0.55 + gr.next() * 0.5;
      gTint[i * 3] = c[0] * b;
      gTint[i * 3 + 1] = c[1] * b;
      gTint[i * 3 + 2] = c[2] * b;
      gScale[i * 2] = 0.65 + Math.pow(gr.next(), 1.3) * 0.95;
      gScale[i * 2 + 1] = 0.75 + gr.next() * 0.9;
      gPhase[i] = gr.next();
      gSpin[i] = gr.next() * TWO_PI;
    }
    gGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(gOff, 3));
    gGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(gTint, 3));
    gGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(gScale, 2));
    gGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(gPhase, 1));
    gGeo.setAttribute('aSpin', new THREE.InstancedBufferAttribute(gSpin, 1));
    this.grassMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
      vertexShader: GRASS_VERT,
      fragmentShader: GRASS_FRAG,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
    });
    const grass = new THREE.Mesh(gGeo, this.grassMat);
    grass.frustumCulled = false;
    grass.renderOrder = 5;
    this.three.add(grass);

    // ── flowers ──
    const fr = makeRng(808);
    const flowerCount = lowPower ? 2100 : 3600;
    const fBase = buildMeadowFlowerGeometry();
    const fGeo = new THREE.InstancedBufferGeometry();
    fGeo.index = fBase.index;
    fGeo.setAttribute('position', fBase.getAttribute('position'));
    fGeo.setAttribute('aUv', fBase.getAttribute('aUv'));
    fGeo.setAttribute('aKind', fBase.getAttribute('aKind'));
    fGeo.instanceCount = flowerCount;
    const fOff = new Float32Array(flowerCount * 3);
    const fTint = new Float32Array(flowerCount * 3);
    const fScale = new Float32Array(flowerCount);
    const fPhase = new Float32Array(flowerCount);
    const fSpin = new Float32Array(flowerCount);
    const flowerTints = [
      [1.0, 0.15, 0.18],
      [1.0, 0.15, 0.18],
      [1.0, 0.15, 0.18],
      [1.0, 0.15, 0.18],
      [1.0, 0.34, 0.45],
      [1.0, 0.34, 0.45],
      [1.0, 0.74, 0.44],
      [1.0, 0.74, 0.44],
      [0.94, 0.88, 0.8],
      [0.42, 0.55, 1.0],
      [0.62, 0.42, 1.0],
      [1.0, 0.5, 0.32],
    ];
    for (let i = 0; i < flowerCount; i++) {
      const z = -36 + fr.next() * 112;
      let x;
      // Most flowers hug the camera corridor; a few drift out towards the hills.
      if (fr.chance(0.8)) {
        const g = fr.gauss() * 7.2;
        x = pathX(z) + clamp(g, -24, 24);
      } else {
        x = pathX(z) + (fr.next() - 0.5) * 64;
      }
      // keep the lens itself clear
      const camX = pathX(z) + camLateral(z);
      if (Math.abs(x - camX) < 0.75) x += x > camX ? 1.1 : -1.1;
      fOff[i * 3] = x;
      fOff[i * 3 + 1] = terrainH(x, z);
      fOff[i * 3 + 2] = z;

      const big = fr.chance(0.18);
      const s = big ? 0.62 + fr.next() * 0.38 : 0.34 + Math.pow(fr.next(), 1.25) * 0.36;
      fScale[i] = s;
      fPhase[i] = fr.next();
      fSpin[i] = fr.next() * TWO_PI;
      let c = flowerTints[fr.int(0, flowerTints.length - 1)];
      // warm/cream flowers gather gently on the right side, blue ones on the left
      if (x > camX + 2 && fr.chance(0.3)) c = fr.chance(0.55) ? [1.0, 0.74, 0.42] : [1.0, 0.34, 0.42];
      if (x < camX - 3 && fr.chance(0.25)) c = [0.45, 0.56, 1.0];
      const b = 0.82 + fr.next() * 0.34;
      fTint[i * 3] = c[0] * b;
      fTint[i * 3 + 1] = c[1] * b;
      fTint[i * 3 + 2] = c[2] * b;
    }
    fGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(fOff, 3));
    fGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(fTint, 3));
    fGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(fScale, 1));
    fGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(fPhase, 1));
    fGeo.setAttribute('aSpin', new THREE.InstancedBufferAttribute(fSpin, 1));
    this.flowerMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uFog: { value: new THREE.Vector3(0.06, 0.04, 0.1) },
        uFogNear: { value: 30 },
        uFogFar: { value: 160 },
      },
      vertexShader: FLOWER_VERT,
      fragmentShader: FLOWER_FRAG,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
    });
    const flowers = new THREE.Mesh(fGeo, this.flowerMat);
    flowers.frustumCulled = false;
    flowers.renderOrder = 6;
    this.three.add(flowers);

    // ── fireflies ──
    const pr = makeRng(91);
    const flyCount = lowPower ? 130 : 240;
    const fp = [];
    const fc = [];
    const fs = [];
    const fph = [];
    const flyCols = [
      [2.0, 1.25, 0.5],
      [1.6, 0.7, 0.3],
      [0.6, 1.5, 1.2],
      [0.55, 0.8, 2.0],
    ];
    for (let i = 0; i < flyCount; i++) {
      const z = -34 + pr.next() * 96;
      const x = pathX(z) + (pr.next() - 0.5) * 26;
      fp.push(x, terrainH(x, z) + 0.7 + pr.next() * 3.4, z);
      const c = flyCols[pr.int(0, 3)];
      const b = 0.4 + pr.next() * 0.7;
      fc.push(c[0] * b, c[1] * b, c[2] * b);
      fs.push(1.0 + pr.next() * 2.2);
      fph.push(pr.next());
    }
    this.flyMat = makePointsMaterial({ texture: glowTexture(), sizeScale: 1.0, opacity: 0.9, drift: 0.55 });
    this.fireflies = buildPoints({ positions: fp, colors: fc, sizes: fs, phases: fph }, this.flyMat);
    this.fireflies.renderOrder = 9;
    this.three.add(this.fireflies);

    // ── foreground lens bokeh (camera children) ──
    this.lens = [];
    const lr = makeRng(55);
    const lensCols = ['#ff6a7e', '#ffc07a', '#7d8dff', '#ff9a8a', '#ffd9a6'];
    for (let i = 0; i < 8; i++) {
      const sp = glowSprite(lr.chance(0.5) ? bokehTexture() : glowTexture(), lensCols[i % lensCols.length], 1, 0.055 + lr.next() * 0.06);
      const side = i % 2 === 0 ? 1 : -1;
      sp.position.set(side * (2.0 + lr.next() * 2.2), (lr.next() - 0.5) * 3.2, -4.0 - lr.next() * 3.5);
      sp.scale.setScalar(0.6 + lr.next() * 1.6);
      sp.material.depthTest = false;
      sp.renderOrder = 30;
      sp.userData = { baseX: sp.position.x, baseY: sp.position.y, phase: lr.next() * 6.28, baseOpacity: sp.material.opacity, speed: 0.25 + lr.next() * 0.3 };
      this.camera.add(sp);
      this.lens.push(sp);
    }

    this.smoothU = 0;
    this.camPos = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
  }

  resize(aspect) {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.sky.resize(aspect);
    // keep foreground bokeh near the edges on any aspect ratio
    for (const sp of this.lens) {
      const wide = smoothstep(0.7, 1.7, aspect);
      sp.userData.baseX = Math.sign(sp.userData.baseX) * lerp(1.25, 2.6, wide) * (0.8 + 0.2 * Math.abs(sp.position.z) * 0.2);
    }
  }

  update({ time, dt, u, weight, pointer, active }) {
    this.smoothU = active ? damp(this.smoothU, u, 3.2, dt) : u;
    const su = clamp(this.smoothU, 0, 1);
    const aspect = this.aspect;
    const wide = smoothstep(0.7, 1.6, aspect);

    // ── environment ──
    this.flowerMat.uniforms.uTime.value = time;
    this.flowerMat.uniforms.uOpacity.value = weight;
    this.grassMat.uniforms.uTime.value = time;
    this.grassMat.uniforms.uOpacity.value = weight;
    this.terrainMat.uniforms.uOpacity.value = weight;
    this.terrainMat.uniforms.uTime.value = time;
    this.sky.update(time, weight, dt);
    this.moon.material.opacity = weight;
    this.moonHalo.material.opacity = 0.3 * weight * (0.88 + 0.12 * Math.sin(time * 0.5));
    for (const m of this.ridges) m.material.opacity = m.userData.baseOpacity * weight;
    for (const m of this.mists) m.material.opacity = m.userData.baseOpacity * weight * (0.85 + 0.15 * Math.sin(time * 0.35 + m.position.x));
    this.flyMat.uniforms.uTime.value = time;
    this.flyMat.uniforms.uOpacity.value = 0.92 * weight;

    // ── cinematic camera: a long, winding dolly that rises for the keensakes ──
    const z = track(su, [
      [0.0, CAM_START_Z],
      [0.22, 43],
      [0.48, 28],
      [0.72, 17.5],
      [1.0, CAM_END_Z],
    ]);
    const swing = track(su, [
      [0.0, -1.7],
      [0.24, 1.2],
      [0.5, -0.9],
      [0.72, 1.1],
      [1.0, -0.3],
    ]);
    const rise = track(su, [
      [0.0, 2.45],
      [0.25, 2.7],
      [0.5, 2.85],
      [0.75, 3.15],
      [1.0, 4.5],
    ]);
    const camX = pathX(z) + swing + pointer.x * 0.55 + Math.sin(time * 0.19) * 0.3 + noise1(time * 0.13) * 0.18;
    const ground = terrainH(pathX(z) + swing, z);
    const camY = ground + rise + Math.sin(time * 0.42) * 0.09 + Math.cos(time * 0.27 + q(1.2)) * 0.07 + pointer.y * -0.16;

    const ahead = track(su, [
      [0.0, 60],
      [0.45, 54],
      [0.75, 62],
      [1.0, 86],
    ]);
    const lookZ = z - ahead;
    const pan = track(su, [
      [0.0, 3.2],
      [0.22, -1.8],
      [0.48, 2.4],
      [0.72, -1.2],
      [1.0, 2.8],
    ]);
    const lookX = pathX(lookZ) + pan * (0.55 + 0.45 * wide) + pointer.x * 1.1 + Math.sin(time * 0.16 + 2.0) * 0.45;
    const lookLift = track(su, [
      [0.0, 4.6],
      [0.35, 5.1],
      [0.7, 5.8],
      [1.0, 8.2],
    ]);
    const lookY = ground + lookLift + pointer.y * 0.8;

    this.camPos.set(camX, camY, z);
    this.lookAt.set(lookX, lookY, lookZ);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.lookAt);
    // soft banking roll, like a steadicam leaning into the path
    const bank = Math.sin(time * 0.17 + 1.0) * 0.014 + pointer.x * 0.012;
    this.camera.rotateZ(bank);
    const fov = lerp(48, 40, wide);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    // fireflies & lens bokeh breathe gently
    this.fireflies.position.y = Math.sin(time * 0.3) * 0.15;
    for (const sp of this.lens) {
      const d = sp.userData;
      sp.position.x = d.baseX + Math.sin(time * d.speed + d.phase) * 0.22 - pointer.x * 0.35;
      sp.position.y = d.baseY + Math.cos(time * d.speed * 0.8 + d.phase) * 0.18 - pointer.y * 0.25;
      sp.material.opacity = d.baseOpacity * weight * (0.75 + 0.25 * Math.sin(time * 0.8 + d.phase * 1.7));
    }
    // moon parallax
    this.moon.position.x = 47 - pointer.x * 3.5;
    this.moon.position.y = 31 + pointer.y * 2.0;
    this.moonHalo.position.copy(this.moon.position);
  }
}

const q = (n) => n;
