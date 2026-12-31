import * as THREE from 'three';
import { mulberry32 } from './utils.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Procedural textures — every pixel is drawn at runtime, no image downloads.
// ─────────────────────────────────────────────────────────────────────────────
function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  return tex;
}

const cache = new Map();
const cached = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

export const glowTexture = () =>
  cached('glow', () =>
    canvasTexture(128, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.12, 'rgba(255,255,255,0.92)');
      g.addColorStop(0.32, 'rgba(255,255,255,0.38)');
      g.addColorStop(0.62, 'rgba(255,255,255,0.09)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }),
  );

export const sparkTexture = () =>
  cached('spark', () =>
    canvasTexture(128, (ctx, s) => {
      // soft core
      let g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.1, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.3, 'rgba(255,255,255,0.22)');
      g.addColorStop(0.65, 'rgba(255,255,255,0.04)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      // four-point flare
      ctx.globalCompositeOperation = 'lighter';
      const flare = (horizontal) => {
        const lg = horizontal
          ? ctx.createLinearGradient(0, 0, s, 0)
          : ctx.createLinearGradient(0, 0, 0, s);
        lg.addColorStop(0, 'rgba(255,255,255,0)');
        lg.addColorStop(0.38, 'rgba(255,255,255,0.07)');
        lg.addColorStop(0.5, 'rgba(255,255,255,0.95)');
        lg.addColorStop(0.62, 'rgba(255,255,255,0.07)');
        lg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = lg;
        if (horizontal) {
          ctx.save();
          ctx.translate(s / 2, s / 2);
          ctx.scale(1, 0.03);
          ctx.translate(-s / 2, -s / 2);
          ctx.fillRect(0, 0, s, s);
          ctx.restore();
        } else {
          ctx.save();
          ctx.translate(s / 2, s / 2);
          ctx.scale(0.03, 1);
          ctx.translate(-s / 2, -s / 2);
          ctx.fillRect(0, 0, s, s);
          ctx.restore();
        }
      };
      flare(true);
      flare(false);
      // diagonal secondary flares
      ctx.globalAlpha = 0.4;
      ctx.save();
      ctx.translate(s / 2, s / 2);
      ctx.rotate(Math.PI / 4);
      ctx.scale(1, 0.025);
      const lg = ctx.createLinearGradient(-s / 2, 0, s / 2, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,255,0.8)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.restore();
    }),
  );

export const bokehTexture = () =>
  cached('bokeh', () =>
    canvasTexture(128, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,0.55)');
      g.addColorStop(0.72, 'rgba(255,255,255,0.52)');
      g.addColorStop(0.9, 'rgba(255,255,255,0.9)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }),
  );

export const moonTexture = () =>
  cached('moon', () =>
    canvasTexture(512, (ctx, s) => {
      const c = s / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(c, c, s * 0.36, 0, Math.PI * 2);
      ctx.clip();
      const g = ctx.createRadialGradient(c - s * 0.12, c - s * 0.14, s * 0.02, c, c, s * 0.4);
      g.addColorStop(0, '#fff9e9');
      g.addColorStop(0.55, '#f4e7c9');
      g.addColorStop(1, '#d8c29a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      // soft maria
      const rnd = mulberry32(77);
      const blobs = [
        [0.42, 0.4, 0.1, 0.06],
        [0.58, 0.36, 0.07, 0.1],
        [0.6, 0.56, 0.12, 0.07],
        [0.4, 0.6, 0.06, 0.08],
        [0.5, 0.5, 0.04, 0.03],
        [0.34, 0.5, 0.03, 0.04],
        [0.68, 0.46, 0.035, 0.03],
      ];
      for (const [x, y, rx, ry] of blobs) {
        const mg = ctx.createRadialGradient(x * s, y * s, 0, x * s, y * s, Math.max(rx, ry) * s);
        mg.addColorStop(0, 'rgba(150,132,108,0.34)');
        mg.addColorStop(1, 'rgba(150,132,108,0)');
        ctx.fillStyle = mg;
        ctx.save();
        ctx.translate(x * s, y * s);
        ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
        ctx.translate(-x * s, -y * s);
        ctx.fillRect(0, 0, s, s);
        ctx.restore();
      }
      for (let i = 0; i < 26; i++) {
        const x = s * (0.2 + rnd() * 0.6);
        const y = s * (0.2 + rnd() * 0.6);
        const r = s * (0.004 + rnd() * 0.014);
        const cg = ctx.createRadialGradient(x, y, 0, x, y, r);
        cg.addColorStop(0, 'rgba(120,105,88,0.25)');
        cg.addColorStop(0.7, 'rgba(120,105,88,0.12)');
        cg.addColorStop(1, 'rgba(120,105,88,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // limb shadow
      const limb = ctx.createRadialGradient(c, c, s * 0.2, c, c, s * 0.36);
      limb.addColorStop(0, 'rgba(30,20,40,0)');
      limb.addColorStop(1, 'rgba(30,20,40,0.35)');
      ctx.fillStyle = limb;
      ctx.fillRect(0, 0, s, s);
      ctx.restore();
    }),
  );

export const petalTexture = () =>
  cached('petal', () =>
    canvasTexture(128, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
      g.addColorStop(0.75, 'rgba(255,255,255,0.18)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }),
  );

/** Additive glow sprite factory. */
export function glowSprite(texture, color, size, opacity = 1, blending = THREE.AdditiveBlending) {
  const mat = new THREE.SpriteMaterial({
    map: texture,
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    blending,
    depthWrite: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.setScalar(size);
  return sprite;
}

// ─────────────────────────────────────────────────────────────────────────────
//  The sky. One full-screen fragment shader: gradients, nebula, stars, aurora.
//  It is the first thing drawn in every scene and fades with scene weight.
// ─────────────────────────────────────────────────────────────────────────────
const SKY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uAspect;
  uniform float uStarDensity;
  uniform float uStarBright;
  uniform float uNebula;
  uniform float uAurora;
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uGlowA;
  uniform vec3 uGlowB;
  uniform vec3 uStarColor;
  uniform vec2 uGlowAPos;
  uniform vec2 uGlowBPos;
  uniform float uGlowASize;
  uniform float uGlowBSize;
  uniform vec3 uFlashColor;
  uniform float uFlash;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      a *= 0.5;
    }
    return v;
  }

  float starLayer(vec2 p, float scale, float density, float t) {
    vec2 g = p * scale;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float r1 = hash21(id + 3.1);
    float r2 = hash21(id + 7.7);
    float r3 = hash21(id + 13.4);
    vec2 off = (vec2(r1, r2) - 0.5) * 0.78;
    float d = length(f - off);
    float m = smoothstep(0.075, 0.0, d) * step(1.0 - density, r3);
    float tw = 0.55 + 0.45 * sin(t * (0.5 + r1 * 2.6) + r2 * 6.283 + id.x);
    // cross glint on the brightest handful
    float glint = exp(-abs(f.x - off.x) * 70.0) * exp(-abs(f.y - off.y) * 9.0)
                + exp(-abs(f.y - off.y) * 70.0) * exp(-abs(f.x - off.x) * 9.0);
    glint *= step(0.92, r3) * step(1.0 - density, r3);
    return (m * 0.9 + glint * 0.6) * tw;
  }

  void main() {
    vec2 uv = vUv;
    vec2 p = vec2(uv.x * uAspect, uv.y);

    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.44, uv.y));
    col = mix(col, uTop, smoothstep(0.3, 1.0, uv.y));

    vec2 np = p * vec2(1.2, 1.85);
    float n = fbm(np + vec2(uTime * 0.011, -uTime * 0.005));
    float n2 = fbm(np * 1.85 - vec2(uTime * 0.015, uTime * 0.003) + n * 1.4);
    float cloud = smoothstep(0.36, 0.86, n * 0.66 + n2 * 0.48);
    float band = smoothstep(0.1, 0.95, uv.y);
    col += (uGlowA * uGlowASize * 0.62 + uGlowB * uGlowBSize * 0.5) * cloud * band * uNebula;

    if (uAurora > 0.001) {
      float a1 = fbm(vec2(p.x * 1.15 + uTime * 0.028, 1.7 + 0.25 * sin(uTime * 0.06)));
      float ribbon = smoothstep(0.4, 0.62, sin(p.x * 1.35 + a1 * 4.6 + uTime * 0.032) * 0.5 + 0.5);
      float fall = smoothstep(0.24, 0.52, uv.y) * (1.0 - smoothstep(0.62, 0.99, uv.y));
      float wisps = 0.3 + 0.7 * fbm(np * 1.5 + vec2(3.0, uTime * 0.01));
      col += vec3(0.09, 0.52, 0.46) * ribbon * fall * wisps * uAurora * 0.5;
    }

    vec2 dA = vec2((uv.x - uGlowAPos.x) * uAspect, uv.y - uGlowAPos.y);
    vec2 dB = vec2((uv.x - uGlowBPos.x) * uAspect, uv.y - uGlowBPos.y);
    col += uGlowA * exp(-dot(dA, dA) / max(uGlowASize * uGlowASize, 1e-5)) * 0.5;
    col += uGlowB * exp(-dot(dB, dB) / max(uGlowBSize * uGlowBSize, 1e-5)) * 0.4;

    float s = starLayer(p, 30.0, 0.06 * uStarDensity, uTime) * 1.0
            + starLayer(p + 3.7, 52.0, 0.055 * uStarDensity, uTime * 1.3) * 0.7
            + starLayer(p - 1.3, 88.0, 0.04 * uStarDensity, uTime * 0.8) * 0.48;
    s *= smoothstep(0.05, 0.34, uv.y);
    col += uStarColor * s * uStarBright;

    col += uFlashColor * uFlash * (0.22 + 0.78 * band) * (0.55 + 0.45 * fbm(np * 1.3));

    vec2 vc = (uv - 0.5) * vec2(1.04, 1.2);
    col *= 1.0 - dot(vc, vc) * 0.6;
    col += (hash21(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.006;

    gl_FragColor = vec4(max(col, 0.0), uOpacity);
  }
`;

export class BackdropSky {
  constructor(palette, aspect = 16 / 9) {
    const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
    this.palette = palette;
    this.uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uAspect: { value: aspect },
      uStarDensity: { value: palette.starDensity ?? 1 },
      uStarBright: { value: palette.starBright ?? 1 },
      uNebula: { value: palette.nebula ?? 1 },
      uAurora: { value: palette.aurora ?? 0 },
      uTop: { value: v3(palette.top) },
      uMid: { value: v3(palette.mid) },
      uHorizon: { value: v3(palette.horizon) },
      uGlowA: { value: v3(palette.glowA) },
      uGlowB: { value: v3(palette.glowB) },
      uStarColor: { value: v3(palette.starColor ?? [0.86, 0.9, 1.0]) },
      uGlowAPos: { value: new THREE.Vector2(...(palette.glowAPos ?? [0.2, 0.3])) },
      uGlowBPos: { value: new THREE.Vector2(...(palette.glowBPos ?? [0.8, 0.6])) },
      uGlowASize: { value: palette.glowASize ?? 0.35 },
      uGlowBSize: { value: palette.glowBSize ?? 0.35 },
      uFlashColor: { value: new THREE.Vector3(1, 0.8, 0.6) },
      uFlash: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  resize(aspect) {
    this.uniforms.uAspect.value = aspect;
  }

  flash(color, amount = 0.5) {
    if (color) this.uniforms.uFlashColor.value.set(color[0], color[1], color[2]);
    this.uniforms.uFlash.value = Math.max(this.uniforms.uFlash.value, amount);
  }

  update(time, opacity, dt = 0.016) {
    this.uniforms.uTime.value = time;
    this.uniforms.uOpacity.value = opacity;
    this.uniforms.uFlash.value *= Math.exp(-dt * 3.4);
  }
}

/**
 * Reusable additive point cloud. Attributes: position, aColor, aSize, aPhase.
 * Points drift in the vertex shader, so the CPU stays free.
 */
export function makePointsMaterial({ texture, sizeScale = 1, opacity = 1, drift = 0.25, blending = THREE.AdditiveBlending }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uHeight: { value: window.innerHeight },
      uSizeScale: { value: sizeScale },
      uOpacity: { value: opacity },
      uDrift: { value: drift },
      uTexture: { value: texture },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uHeight;
      uniform float uSizeScale;
      uniform float uDrift;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vec3 p = position;
        float ph = aPhase * 6.2831;
        p.x += sin(uTime * 0.35 + ph + p.z * 0.21) * uDrift;
        p.y += sin(uTime * 0.42 + ph * 1.7 + p.x * 0.18) * uDrift * 0.7;
        p.z += cos(uTime * 0.28 + ph * 0.6) * uDrift * 0.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uSizeScale * uPixelRatio * (uHeight / 900.0) * (300.0 / max(-mv.z, 1.0));
        gl_PointSize = clamp(gl_PointSize, 1.0, 160.0);
        vColor = aColor;
        vTwinkle = 0.62 + 0.38 * sin(uTime * (0.7 + aPhase * 1.8) + ph * 3.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTexture;
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vec4 tex = texture2D(uTexture, gl_PointCoord);
        if (tex.a < 0.003) discard;
        gl_FragColor = vec4(vColor * vTwinkle, tex.a * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending,
  });
}

/** Build a BufferGeometry for a point cloud from a generator returning arrays. */
export function buildPoints({ positions, colors, sizes, phases }, material) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  return points;
}
