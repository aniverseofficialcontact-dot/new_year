import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  PostFX — a small, fast screen-space finishing pass.
//
//  The worlds still render exactly as before onto the canvas (so every custom
//  shader keeps its hand-tuned colours and the canvas MSAA keeps edges clean).
//  We then grab that finished frame, pull a soft emissive bloom out of the
//  brightest areas, and composite it back with a gentle colour grade, vignette
//  and film grain. Working from the already-graded framebuffer means the whole
//  existing look is preserved — bloom and grading only sit on top of it.
// ─────────────────────────────────────────────────────────────────────────────

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// bright-pass + 2×2 downsample
const BRIGHT_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tSrc;
  uniform vec2 uTexel;
  uniform float uThreshold;
  uniform float uKnee;

  void main() {
    vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
    c += texture2D(tSrc, vUv + uTexel * vec2(0.5, -0.5)).rgb;
    c += texture2D(tSrc, vUv + uTexel * vec2(-0.5, 0.5)).rgb;
    c += texture2D(tSrc, vUv + uTexel * vec2(0.5, 0.5)).rgb;
    c *= 0.25;
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    float w = smoothstep(uThreshold, uThreshold + uKnee, l);
    // keep the glow colourful: normalise the hue of the extracted light
    vec3 col = c * w;
    gl_FragColor = vec4(col, 1.0);
  }
`;

// separable 9-tap gaussian
const BLUR_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tSrc;
  uniform vec2 uDir;
  void main() {
    vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
    c += (texture2D(tSrc, vUv + uDir * 1.384615).rgb + texture2D(tSrc, vUv - uDir * 1.384615).rgb) * 0.316216;
    c += (texture2D(tSrc, vUv + uDir * 3.230769).rgb + texture2D(tSrc, vUv - uDir * 3.230769).rgb) * 0.070270;
    gl_FragColor = vec4(c, 1.0);
  }
`;

// downsample with a wider tap for the second, softer bloom mip
const COPY_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tSrc;
  uniform vec2 uTexel;
  void main() {
    vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
    c += texture2D(tSrc, vUv + uTexel * vec2(0.5, -0.5)).rgb;
    c += texture2D(tSrc, vUv + uTexel * vec2(-0.5, 0.5)).rgb;
    c += texture2D(tSrc, vUv + uTexel * vec2(0.5, 0.5)).rgb;
    gl_FragColor = vec4(c * 0.25, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tBloomA;
  uniform sampler2D tBloomB;
  uniform float uTime;
  uniform float uBloomA;
  uniform float uBloomB;
  uniform float uExposure;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uVignette;
  uniform float uGrain;
  uniform float uAberration;
  uniform vec3 uTint;
  uniform vec3 uLift;
  uniform vec3 uBloomTint;

  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec2 uv = vUv;
    vec2 c = uv - 0.5;
    float r2 = dot(c, c);

    // a whisper of lens chromatic aberration towards the corners
    vec2 ca = c * r2 * uAberration;
    vec3 col;
    col.r = texture2D(tScene, uv + ca).r;
    col.g = texture2D(tScene, uv).g;
    col.b = texture2D(tScene, uv - ca).b;

    // emissive bloom: tight halo + wide atmospheric glow
    vec3 bloom = texture2D(tBloomA, uv).rgb * uBloomA + texture2D(tBloomB, uv).rgb * uBloomB;
    col += bloom * uBloomTint;

    // colour grade: tint → exposure → saturation → contrast → lift
    col *= uTint * uExposure;
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l), col, uSaturation);
    col = (col - 0.5) * uContrast + 0.5;
    col += uLift * (1.0 - col);

    // soft shoulder so bloomed highlights roll off instead of clipping hard
    col = col / (1.0 + max(col - 0.86, 0.0) * 0.42);

    // lens vignette
    float vig = smoothstep(0.98, 0.30, length(c * vec2(1.0, 1.08)));
    col *= mix(1.0, vig, uVignette);

    // fine animated grain
    float g = hash(gl_FragCoord.xy + vec2(fract(uTime * 7.13) * 191.0, fract(uTime * 3.71) * 73.0)) - 0.5;
    col += g * uGrain * (1.0 - 0.45 * l);

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

// Per-world grade moods. `tint` warms/cools the whole frame, `lift` tints the
// shadows, `bloom` scales the halo, `vig` deepens the corners.
const MOODS = {
  heart: { tint: [1.015, 0.985, 1.0], lift: [0.012, 0.002, 0.012], bloom: 0.86, thresh: 0.64, vig: 0.34 },
  garden: { tint: [0.995, 1.01, 1.005], lift: [0.004, 0.012, 0.012], bloom: 0.8, thresh: 0.66, vig: 0.30 },
  blue: { tint: [0.985, 0.995, 1.015], lift: [0.002, 0.008, 0.024], bloom: 0.66, thresh: 0.68, vig: 0.32 },
  lake: { tint: [1.015, 1.0, 0.98], lift: [0.012, 0.005, 0.0], bloom: 0.58, thresh: 0.8, vig: 0.28 },
};

export class PostFX {
  constructor(renderer, { lowPower = false } = {}) {
    this.renderer = renderer;
    this.lowPower = lowPower;
    this.enabled = true;
    this.pw = 2;
    this.ph = 2;

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.Camera();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial());
    quad.frustumCulled = false;
    this.quad = quad;
    this.quadScene.add(quad);

    const base = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false };
    this.rt = {
      a: new THREE.WebGLRenderTarget(2, 2, base),
      b: new THREE.WebGLRenderTarget(2, 2, base),
      c: new THREE.WebGLRenderTarget(2, 2, base),
      d: new THREE.WebGLRenderTarget(2, 2, base),
    };
    for (const k of Object.keys(this.rt)) {
      this.rt[k].texture.generateMipmaps = false;
    }

    this.sceneTex = null;
    this._texW = 0;
    this._texH = 0;

    this.brightMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0.58 }, uKnee: { value: 0.26 } },
      vertexShader: VERT,
      fragmentShader: BRIGHT_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
      vertexShader: VERT,
      fragmentShader: COPY_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tBloomA: { value: null },
        tBloomB: { value: null },
        uTime: { value: 0 },
        uBloomA: { value: 0.42 },
        uBloomB: { value: 0.4 },
        uExposure: { value: 1.0 },
        uContrast: { value: 1.035 },
        uSaturation: { value: 1.05 },
        uVignette: { value: 0.3 },
        uGrain: { value: 0.032 },
        uAberration: { value: 0.012 },
        uTint: { value: new THREE.Vector3(1, 1, 1) },
        uLift: { value: new THREE.Vector3(0, 0, 0) },
        uBloomTint: { value: new THREE.Vector3(1, 1, 1) },
      },
      vertexShader: VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
  }

  _ensureSceneTex() {
    if (this.sceneTex && this._texW === this.pw && this._texH === this.ph) return;
    if (this.sceneTex) this.sceneTex.dispose();
    this._texW = this.pw;
    this._texH = this.ph;
    const tex = new THREE.FramebufferTexture(this.pw, this.ph);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    this.sceneTex = tex;
  }

  /** Match the canvas backing-store size. */
  resize(cssW, cssH, dpr = 1) {
    const pw = Math.max(2, Math.round(cssW * dpr));
    const ph = Math.max(2, Math.round(cssH * dpr));
    if (pw === this.pw && ph === this.ph && this.sceneTex) return;
    this.pw = pw;
    this.ph = ph;
    this._ensureSceneTex();
    const hw = Math.max(2, pw >> 1);
    const hh = Math.max(2, ph >> 1);
    // the second mip is cheaper on low-power devices
    const qs = this.lowPower ? 4 : 2;
    const qw = Math.max(2, Math.floor(hw / qs));
    const qh = Math.max(2, Math.floor(hh / qs));
    this.rt.a.setSize(hw, hh);
    this.rt.b.setSize(hw, hh);
    this.rt.c.setSize(qw, qh);
    this.rt.d.setSize(qw, qh);
    this.hw = hw;
    this.hh = hh;
    this.qw = qw;
    this.qh = qh;
  }

  _pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  _blur(src, tmp, dst, w, h, scale) {
    const bm = this.blurMat.uniforms;
    bm.tSrc.value = src.texture;
    bm.uDir.value.set(scale / w, 0);
    this._pass(this.blurMat, tmp);
    bm.tSrc.value = tmp.texture;
    bm.uDir.value.set(0, scale / h);
    this._pass(this.blurMat, dst);
  }

  /**
   * Grab the finished canvas, build the bloom mips and composite to screen.
   * `states` is the list of active worlds from the stage (used for colour mood).
   */
  render(time, states) {
    if (!this.enabled) return;
    const r = this.renderer;
    const prevAuto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(null);

    // 1. snapshot the finished frame
    r.copyFramebufferToTexture(this.sceneTex);

    // 1b. blend the worlds' moods by their dissolve weight (needed before the
    //     bright pass so each world can use its own highlight threshold)
    let wSum = 0, wv = 0, ws = 0, wt = 0;
    let tr = 0, tg = 0, tb = 0, lr = 0, lg = 0, lb = 0;
    for (const st of states) {
      const m = MOODS[st.name];
      if (!m) continue;
      const w = st.weight;
      wSum += w;
      tr += m.tint[0] * w; tg += m.tint[1] * w; tb += m.tint[2] * w;
      lr += m.lift[0] * w; lg += m.lift[1] * w; lb += m.lift[2] * w;
      wv += m.vig * w; ws += m.bloom * w; wt += m.thresh * w;
    }
    const um = this.compositeMat.uniforms;
    const bm = this.brightMat.uniforms;
    if (wSum > 1e-4) {
      um.uTint.value.set(tr / wSum, tg / wSum, tb / wSum);
      um.uLift.value.set(lr / wSum, lg / wSum, lb / wSum);
      um.uVignette.value = wv / wSum;
      um.uBloomA.value = 0.36 * (ws / wSum);
      um.uBloomB.value = 0.38 * (ws / wSum);
      bm.uThreshold.value = wt / wSum;
    }

    // 2. bright pass → half res
    bm.tSrc.value = this.sceneTex;
    bm.uTexel.value.set(1 / this.pw, 1 / this.ph);
    this._pass(this.brightMat, this.rt.a);

    // 3. blur the tight halo at half res
    this._blur(this.rt.a, this.rt.b, this.rt.a, this.hw, this.hh, 1.0);

    // 4. second, wider mip at quarter res
    const cm = this.copyMat.uniforms;
    cm.tSrc.value = this.rt.a.texture;
    cm.uTexel.value.set(1 / this.hw, 1 / this.hh);
    this._pass(this.copyMat, this.rt.c);
    this._blur(this.rt.c, this.rt.d, this.rt.c, this.qw, this.qh, 1.15);

    // 6. composite on top of the frame
    um.tScene.value = this.sceneTex;
    um.tBloomA.value = this.rt.a.texture;
    um.tBloomB.value = this.rt.c.texture;
    um.uTime.value = time;
    this._pass(this.compositeMat, null);

    r.autoClear = prevAuto;
  }
}
