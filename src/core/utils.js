export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a));
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smootherstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);

/** Frame-rate independent exponential damping. */
export const damp = (current, target, lambda, dt) =>
  current + (target - current) * (1 - Math.exp(-lambda * dt));

/** Small fast deterministic PRNG. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  const r = mulberry32(seed);
  return {
    next: r,
    range: (a, b) => a + (b - a) * r(),
    int: (a, b) => Math.floor(a + (b - a + 1) * r()),
    pick: (arr) => arr[Math.floor(r() * arr.length)],
    chance: (p) => r() < p,
    gauss: () => {
      let u = 0;
      let v = 0;
      while (u === 0) u = r();
      while (v === 0) v = r();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
  };
}

/** Smooth 1D value noise, used for organic camera drift. */
export function noise1(x) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const h = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  return lerp(h(i), h(i + 1), u) * 2 - 1;
}

/**
 * Cubic Hermite track over unevenly spaced keys.
 * keys: [[u, number | number[]], ...] → smooth value at u.
 * Tangents are estimated from neighbours, so the camera keeps drifting
 * through keyframes instead of stopping at each one.
 */
export function track(u, keys) {
  const n = keys.length;
  if (n === 1) return keys[0][1];
  if (u <= keys[0][0]) return keys[0][1];
  if (u >= keys[n - 1][0]) return keys[n - 1][1];

  let i = 0;
  while (i < n - 2 && u > keys[i + 1][0]) i++;

  const p0 = keys[i][0];
  const p1 = keys[i + 1][0];
  const h = p1 - p0;
  const t = (u - p0) / h;

  const tangent = (j) => {
    if (j === 0) return scaleVec(subVec(keys[1][1], keys[0][1]), 1 / (keys[1][0] - keys[0][0]));
    if (j === n - 1)
      return scaleVec(subVec(keys[n - 1][1], keys[n - 2][1]), 1 / (keys[n - 1][0] - keys[n - 2][0]));
    // weighted finite difference keeps overshoot gentle
    const d0 = scaleVec(subVec(keys[j][1], keys[j - 1][1]), 1 / (keys[j][0] - keys[j - 1][0]));
    const d1 = scaleVec(subVec(keys[j + 1][1], keys[j][1]), 1 / (keys[j + 1][0] - keys[j][0]));
    const w0 = keys[j + 1][0] - keys[j][0];
    const w1 = keys[j][0] - keys[j - 1][0];
    return scaleVec(addVec(scaleVec(d0, w0), scaleVec(d1, w1)), 1 / (w0 + w1));
  };

  const v0 = keys[i][1];
  const v1 = keys[i + 1][1];
  const m0 = tangent(i);
  const m1 = tangent(i + 1);

  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  if (typeof v0 === 'number') {
    return h00 * v0 + h10 * h * m0 + h01 * v1 + h11 * h * m1;
  }
  return v0.map((_, k) => h00 * v0[k] + h10 * h * m0[k] + h01 * v1[k] + h11 * h * m1[k]);
}

const addVec = (a, b) => (typeof a === 'number' ? a + b : a.map((v, i) => v + b[i]));
const subVec = (a, b) => (typeof a === 'number' ? a - b : a.map((v, i) => v - b[i]));
const scaleVec = (a, s) => (typeof a === 'number' ? a * s : a.map((v) => v * s));

export const hexToRgb = (hex) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export const isLowPower = () => {
  const cores = navigator.hardwareConcurrency || 4;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return cores <= 4 || coarse;
};
