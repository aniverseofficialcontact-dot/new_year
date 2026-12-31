import * as THREE from 'three';
import { makeRng } from './utils.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Shared physically-based helpers:
//   · a procedural night-sky HDRI (PMREM environment) for reflections
//   · canvas-generated PBR texture sets (albedo / normal / roughness)
//   · lily pads and lotus buds — the solid, lit, shadow-casting accents that
//     sit on the water in the Blue Flower and Lake chapters.
// ─────────────────────────────────────────────────────────────────────────────

const envCache = new WeakMap();

/** Procedural HDRI-style equirectangular night sky, prefiltered for PBR. */
export function nightEnvironment(renderer) {
  if (envCache.has(renderer)) return envCache.get(renderer);
  const W = 128;
  const H = 64;
  const data = new Float32Array(W * H * 4);

  const top = [0.010, 0.018, 0.070];
  const mid = [0.040, 0.058, 0.190];
  const horizon = [0.36, 0.15, 0.27];
  const water = [0.020, 0.026, 0.060];
  const deep = [0.004, 0.008, 0.032];

  // moon direction (matches the lake's moon: off to the right, low over -z)
  const mx = 0.107, my = 0.086, mz = -0.990;
  const ml = Math.hypot(mx, my, mz);
  const mdx = mx / ml, mdy = my / ml, mdz = mz / ml;

  for (let y = 0; y < H; y++) {
    const theta = (((y + 0.5) / H) - 0.5) * Math.PI;
    const elev = Math.sin(theta);
    const ce = Math.cos(theta);
    for (let x = 0; x < W; x++) {
      const phi = (((x + 0.5) / W) - 0.5) * Math.PI * 2;
      const dx = ce * Math.sin(phi);
      const dy = elev;
      const dz = ce * Math.cos(phi);

      let r, g, b;
      if (elev >= 0) {
        const t1 = Math.min(1, elev / 0.38);
        const t2 = Math.min(1, Math.max(0, (elev - 0.2) / 0.7));
        r = horizon[0] + (mid[0] - horizon[0]) * t1;
        g = horizon[1] + (mid[1] - horizon[1]) * t1;
        b = horizon[2] + (mid[2] - horizon[2]) * t1;
        r += (top[0] - r) * t2;
        g += (top[1] - g) * t2;
        b += (top[2] - b) * t2;
        // warm horizon band, brighter on the moon side
        const band = Math.exp(-(elev / 0.1) * (elev / 0.1)) * (0.55 + 0.45 * Math.max(0, dz < 0 ? -dz : 0));
        r += 0.22 * band;
        g += 0.08 * band;
        b += 0.14 * band;
      } else {
        const k = Math.min(1, -elev / 0.5);
        r = water[0] + (deep[0] - water[0]) * k;
        g = water[1] + (deep[1] - water[1]) * k;
        b = water[2] + (deep[2] - water[2]) * k;
      }

      // the moon: a small hot disc plus a soft halo
      const dot = dx * mdx + dy * mdy + dz * mdz;
      if (dot > 0.9) {
        const disc = Math.pow(Math.max(0, (dot - 0.9985) / 0.0015), 2.0);
        const halo = Math.exp(-(1 - dot) * 70.0);
        r += disc * 26.0 + halo * 1.7;
        g += disc * 21.0 + halo * 1.35;
        b += disc * 14.0 + halo * 0.95;
      }
      // cool fill on the opposite side so shaded faces keep some colour
      const fill = Math.exp(-(1 - (-dot)) * 3.2);
      r += fill * 0.06;
      g += fill * 0.11;
      b += fill * 0.3;

      const i = (y * W + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 1;
    }
  }

  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const target = pmrem.fromEquirectangular(tex);
  pmrem.dispose();
  tex.dispose();
  envCache.set(renderer, target.texture);
  return target.texture;
}

// ── procedural PBR texture sets ──────────────────────────────────────────────
const texCache = new Map();

function canvasTexture(size, draw, { srgb = false, repeat = 1 } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = repeat > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

/** A heightfield → tangent-space normal map texture. */
function normalFromHeight(size, heightAt, strength = 2.0) {
  const hs = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) hs[y * size + x] = heightAt((x + 0.5) / size, (y + 0.5) / size);
  }
  return canvasTexture(
    size,
    (ctx) => {
      const img = ctx.createImageData(size, size);
      const at = (x, y) => hs[((y + size) % size) * size + ((x + size) % size)];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
          const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
          const inv = 1 / Math.hypot(dx, dy, 1);
          const i = (y * size + x) * 4;
          img.data[i] = Math.round(((-dx * inv) * 0.5 + 0.5) * 255);
          img.data[i + 1] = Math.round(((-dy * inv) * 0.5 + 0.5) * 255);
          img.data[i + 2] = Math.round(((1 * inv) * 0.5 + 0.5) * 255);
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    { srgb: false },
  );
}

const VEINS = 16;

/** Albedo / normal / roughness maps for the waxy floating lily pads. */
export function lilyPadTextures() {
  if (texCache.has('lily')) return texCache.get('lily');
  const S = 256;
  const C = S / 2;

  const map = canvasTexture(
    S,
    (ctx) => {
      const rng = makeRng(411);
      const g = ctx.createRadialGradient(C, C, 4, C, C, C);
      g.addColorStop(0.0, '#3f9470');
      g.addColorStop(0.35, '#2b7662');
      g.addColorStop(0.78, '#1d5753');
      g.addColorStop(0.95, '#17444b');
      g.addColorStop(1.0, '#0e2e3c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);

      // radial veins
      ctx.lineCap = 'round';
      for (let i = 0; i < VEINS; i++) {
        const a = (i / VEINS) * Math.PI * 2 + 0.1;
        const ca = Math.cos(a), sa = Math.sin(a);
        const grad = ctx.createLinearGradient(C + ca * 10, C + sa * 10, C + ca * C * 0.95, C + sa * C * 0.95);
        grad.addColorStop(0, 'rgba(150,235,190,0.5)');
        grad.addColorStop(0.5, 'rgba(120,215,175,0.28)');
        grad.addColorStop(1, 'rgba(90,160,150,0.05)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(C + ca * 8, C + sa * 8);
        ctx.lineTo(C + ca * C * 0.95, C + sa * C * 0.95);
        ctx.stroke();
        // a side branch on every vein
        const a2 = a + 0.22;
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = 'rgba(120,205,170,0.22)';
        ctx.beginPath();
        ctx.moveTo(C + ca * C * 0.36, C + sa * C * 0.36);
        ctx.lineTo(C + Math.cos(a2) * C * 0.8, C + Math.sin(a2) * C * 0.8);
        ctx.stroke();
      }
      // soft concentric cells
      ctx.strokeStyle = 'rgba(140,220,185,0.07)';
      for (let r = 26; r < C - 6; r += 22) {
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(C, C, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      // mottling
      for (let i = 0; i < 46; i++) {
        const a = rng.next() * Math.PI * 2;
        const r = Math.sqrt(rng.next()) * C * 0.92;
        const rad = 5 + rng.next() * 16;
        const dark = rng.chance(0.55);
        ctx.fillStyle = dark ? 'rgba(8,28,36,0.10)' : 'rgba(110,200,160,0.07)';
        ctx.beginPath();
        ctx.arc(C + Math.cos(a) * r, C + Math.sin(a) * r, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      // bright rim
      ctx.strokeStyle = 'rgba(130,225,190,0.35)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(C, C, C - 5, 0, Math.PI * 2);
      ctx.stroke();
    },
    { srgb: true },
  );

  // height → normal: veins as cosine ridges + a gently raised rim + fine noise
  const normal2 = normalFromHeight(
    S,
    (u, v) => {
      const dx = u - 0.5, dy = v - 0.5;
      const r = Math.min(1, Math.hypot(dx, dy) * 2);
      const ang = Math.atan2(dy, dx);
      const vein = Math.pow(0.5 + 0.5 * Math.cos(ang * VEINS + 0.1), 12);
      const ripple = 0.5 + 0.5 * Math.sin(r * 46 - 1.2);
      const grain = (Math.sin(u * 91.7 + v * 37.3) + Math.sin(u * 23.1 - v * 77.9)) * 0.5;
      return 0.20 * r * r + 0.55 * vein * (0.25 + 0.75 * r) + 0.05 * ripple * r + 0.02 * grain;
    },
    2.6,
  );

  const roughnessMap = canvasTexture(S, (ctx) => {
    const rng = makeRng(77);
    const g = ctx.createRadialGradient(C, C, 4, C, C, C);
    g.addColorStop(0.0, 'rgb(88,88,88)'); // waxy, fairly glossy centre
    g.addColorStop(0.6, 'rgb(118,118,118)');
    g.addColorStop(0.92, 'rgb(165,165,165)');
    g.addColorStop(1.0, 'rgb(200,200,200)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(225,225,225,0.5)';
    for (let i = 0; i < VEINS; i++) {
      const a = (i / VEINS) * Math.PI * 2 + 0.1;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(C + Math.cos(a) * 8, C + Math.sin(a) * 8);
      ctx.lineTo(C + Math.cos(a) * C * 0.95, C + Math.sin(a) * C * 0.95);
      ctx.stroke();
    }
    for (let i = 0; i < 400; i++) {
      const x = rng.next() * S, y = rng.next() * S;
      const a = rng.next() * 0.12;
      ctx.fillStyle = rng.chance(0.5) ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      ctx.fillRect(x, y, 2 + rng.next() * 4, 2 + rng.next() * 4);
    }
  });

  const set = { map, normalMap: normal2, roughnessMap };
  texCache.set('lily', set);
  return set;
}

/** A shallow bowl of a lily pad with a V-notch, built in the XZ plane. */
export function lilyPadGeometry(segs = 40, rings = 10, notch = 0.38) {
  const pos = [];
  const uv = [];
  const idx = [];
  const a0 = notch / 2;
  const a1 = Math.PI * 2 - notch / 2;
  for (let r = 0; r <= rings; r++) {
    const s = r / rings;
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      const x = Math.cos(a) * s;
      const z = Math.sin(a) * s;
      const y = 0.085 * s * s + 0.02 * Math.sin(a * 3 + 0.6) * s * s;
      pos.push(x, y, z);
      uv.push(0.5 + x * 0.49, 0.5 + z * 0.49);
      if (r < rings && i < segs) {
        const p = r * (segs + 1) + i;
        const q = p + segs + 1;
        idx.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** PBR lily-pad material bound to the shared procedural texture set. */
export function lilyPadMaterial({ envMap = null, color = 0xffffff, envMapIntensity = 0.85, roughness = 1.0 } = {}) {
  const t = lilyPadTextures();
  const mat = new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: t.roughnessMap,
    roughness,
    metalness: 0.0,
    color: new THREE.Color(color),
    envMap,
    envMapIntensity,
    transparent: true,
    opacity: 1,
    side: THREE.DoubleSide,
  });
  return mat;
}

// ── lotus bud ────────────────────────────────────────────────────────────────
export function lotusBudTextures() {
  if (texCache.has('bud')) return texCache.get('bud');
  const S = 128;
  const map = canvasTexture(
    S,
    (ctx) => {
      // v=1 (canvas top) is the closed tip, v=0 the base
      const g = ctx.createLinearGradient(0, S, 0, 0);
      g.addColorStop(0.0, '#3d4458');
      g.addColorStop(0.22, '#8a5a78');
      g.addColorStop(0.55, '#e6a3b8');
      g.addColorStop(0.85, '#ffe2e6');
      g.addColorStop(1.0, '#fff6f0');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
      // delicate petal seams running up the bud
      for (let i = 0; i < 7; i++) {
        const x = (i + 0.5) * (S / 7);
        const grad = ctx.createLinearGradient(x - 5, 0, x + 5, 0);
        grad.addColorStop(0, 'rgba(70,30,60,0)');
        grad.addColorStop(0.5, 'rgba(70,30,60,0.32)');
        grad.addColorStop(1, 'rgba(70,30,60,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(x - 6, 0, 12, S);
      }
      const rng = makeRng(19);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.03 + rng.next() * 0.06})`;
        ctx.fillRect(rng.next() * S, rng.next() * S, 1 + rng.next() * 3, 2 + rng.next() * 8);
      }
    },
    { srgb: true },
  );
  const normalMap = normalFromHeight(
    S,
    (u, v) => {
      const lobes = Math.pow(Math.abs(Math.sin(u * Math.PI * 7)), 0.6);
      return 0.35 * lobes + 0.08 * Math.sin(u * 40 + v * 9);
    },
    1.6,
  );
  const roughnessMap = canvasTexture(S, (ctx) => {
    ctx.fillStyle = 'rgb(132,132,132)';
    ctx.fillRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, S, 0, 0);
    g.addColorStop(0, 'rgba(220,220,220,0.6)');
    g.addColorStop(1, 'rgba(80,80,80,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  });
  const set = { map, normalMap, roughnessMap };
  texCache.set('bud', set);
  return set;
}

export function lotusBudGeometry() {
  const pts = [];
  const N = 12;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const r = 0.34 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + s * 0.94)), 0.62) * (1 - 0.28 * s);
    pts.push(new THREE.Vector2(Math.max(0.003, r), s));
  }
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

export function lotusBudMaterial({ envMap = null, color = 0xffffff, emissive = 0x331522, emissiveIntensity = 0.35 } = {}) {
  const t = lotusBudTextures();
  return new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: t.roughnessMap,
    roughness: 0.9,
    metalness: 0.0,
    color: new THREE.Color(color),
    emissive: new THREE.Color(emissive),
    emissiveIntensity,
    envMap,
    envMapIntensity: 0.9,
    transparent: true,
    opacity: 1,
  });
}
