/**
 * The built-in background patterns: pure functions from a moment in a seamless loop (t from 0 to 1) to an RGB picture.
 * Everything that moves does so on a circle in t, so the picture at t = 1 is the one at t = 0 and the video loops
 * without a jump.
 */

import type { BACKDROP_STYLES } from "../shared/schema";

export type Style = (typeof BACKDROP_STYLES)[number];

/** Draws one picture into `out` (w * h * 3 bytes, RGB, row by row) at `t` in the loop. */
export type Painter = (out: Uint8Array, w: number, h: number, t: number) => void;

const TAU = Math.PI * 2;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let r = Math.imul(a ^ (a >>> 15), 1 | a);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value noise on a lattice, from 0 to 1, the same for the same seed. */
function valueNoise(seed: number): (x: number, y: number) => number {
  const rand = mulberry32(seed);
  const perm = new Uint16Array(512);
  const vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) (perm[i] = i), (vals[i] = rand());
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const X = xi & 255;
    const Y = yi & 255;
    const a = vals[perm[perm[X] + Y]];
    const b = vals[perm[perm[X + 1] + Y]];
    const c = vals[perm[perm[X] + Y + 1]];
    const d = vals[perm[perm[X + 1] + Y + 1]];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

/** Four octaves of noise, each turned a little so the lattice never lines up; about 0 to 1, mostly near the middle. */
function fbm(noise: (x: number, y: number) => number): (x: number, y: number) => number {
  const c = Math.cos(0.5);
  const s = Math.sin(0.5);
  return (x, y) => {
    let sum = 0;
    let amp = 0.5;
    for (let o = 0; o < 4; o++) {
      sum += amp * noise(x, y);
      const nx = (c * x - s * y) * 2.02 + 17.3;
      y = (s * x + c * y) * 2.02 + 3.1;
      x = nx;
      amp *= 0.5;
    }
    return sum / 0.9375;
  };
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** A rainbow: hue 0 to 1 goes once round, so a hue that grows by a whole number over the loop comes back where it began. */
function put(out: Uint8Array, i: number, hue: number, phase: number, light: number) {
  out[i] = clamp(255 * light * (0.5 + 0.5 * Math.cos(TAU * (hue + phase))));
  out[i + 1] = clamp(255 * light * (0.5 + 0.5 * Math.cos(TAU * (hue + phase + 0.33))));
  out[i + 2] = clamp(255 * light * (0.5 + 0.5 * Math.cos(TAU * (hue + phase + 0.67))));
}

/**
 * A colour swirl like ink in water: noise whose input is bent by more noise, twice over. The bends drift on circles,
 * so the swirl churns and comes back to where it started.
 */
function swirl(seed: number): Painter {
  const f = fbm(valueNoise(seed));
  const phase = mulberry32(seed ^ 0x5eed)();
  return (out, w, h, t) => {
    const a = TAU * t;
    const ca = Math.cos(a), sa = Math.sin(a);
    const c2 = Math.cos(2 * a), s2 = Math.sin(2 * a);
    const R = 0.6;
    const scale = 1.3 / w;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 3) {
        const px = x * scale;
        const py = y * scale;
        const qx = f(px + R * ca, py + R * sa);
        const qy = f(px + 5.2 - R * sa, py + 1.3 + R * ca);
        const rx = f(px + 3 * qx + 1.7 + R * c2, py + 3 * qy + 9.2 + R * s2);
        const ry = f(px + 3 * qx + 8.3 - R * s2, py + 3 * qy + 2.8 + R * c2);
        const v = f(px + 3 * rx, py + 3 * ry);
        const hue = 1.8 * v + 0.9 * qx;
        const light = 0.3 + 1.2 * v * v + 0.3 * ry;
        put(out, i, hue, phase, light);
      }
    }
  };
}

/** Where the d-th step of a Hilbert curve of n by n cells is (n a power of two). */
export function hilbertPoint(n: number, d: number): [number, number] {
  let x = 0;
  let y = 0;
  let t = d;
  for (let s = 1; s < n; s *= 2) {
    const rx = 1 & (t / 2);
    const ry = 1 & (t ^ rx);
    if (ry === 0) {
      if (rx === 1) (x = s - 1 - x), (y = s - 1 - y);
      [x, y] = [y, x];
    }
    x += s * rx;
    y += s * ry;
    t = Math.floor(t / 4);
  }
  return [x, y];
}

const ORDER = 4;

/**
 * A Hilbert curve (one line folding back and forth through every cell of a 16 by 16 grid), stretched over the picture,
 * its space bent by drifting noise, with the rainbow flowing along it: once round the colours per loop.
 */
function hilbert(seed: number): Painter {
  const n = 2 ** ORDER;
  const steps = n * n;
  const f = fbm(valueNoise(seed));
  const rand = mulberry32(seed ^ 0x41b);
  const phase = rand();
  const turn = Math.floor(rand() * 4);   // which corner the curve starts in
  const cx = new Float32Array(steps);
  const cy = new Float32Array(steps);
  const at = new Int32Array(steps);   // cell (col + row * n) to its step
  for (let d = 0; d < steps; d++) {
    let [x, y] = hilbertPoint(n, d);
    if (turn & 1) x = n - 1 - x;
    if (turn & 2) y = n - 1 - y;
    cx[d] = (x + 0.5) / n;
    cy[d] = (y + 0.5) / n;
    at[x + y * n] = d;
  }
  return (out, w, h, t) => {
    const a = TAU * t;
    const ca = Math.cos(a), sa = Math.sin(a);
    const R = 0.7;
    const bend = 0.32;
    const width = (0.3 * w) / n;   // the line's half width in pixels
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 3) {
        const u0 = x / w;
        const v0 = y / h;
        const u = u0 + bend * (f(u0 * 2.2 + R * ca, v0 * 2.2 + R * sa) - 0.5);
        const v = v0 + bend * (f(u0 * 2.2 + 7.1 - R * sa, v0 * 2.2 + 3.3 + R * ca) - 0.5);
        const col = Math.min(n - 1, Math.max(0, Math.floor(u * n)));
        const row = Math.min(n - 1, Math.max(0, Math.floor(v * n)));
        let best = Infinity;
        let along = 0;
        for (let dr = -1; dr <= 1; dr++) {
          const r = row + dr;
          if (r < 0 || r >= n) continue;
          for (let dc = -1; dc <= 1; dc++) {
            const c = col + dc;
            if (c < 0 || c >= n) continue;
            const d = at[c + r * n];
            for (let e = d - 1; e <= d; e++) {
              if (e < 0 || e + 1 >= steps) continue;
              // Distance to the segment from step e to e + 1, in pixels, so lines are as thick across as down.
              const ax = cx[e] * w, ay = cy[e] * h;
              const bx = cx[e + 1] * w - ax, by = cy[e + 1] * h - ay;
              const px = u * w - ax, py = v * h - ay;
              const k = Math.max(0, Math.min(1, (px * bx + py * by) / (bx * bx + by * by)));
              const dx = px - k * bx, dy = py - k * by;
              const dist = dx * dx + dy * dy;
              if (dist < best) (best = dist), (along = e + k);
            }
          }
        }
        const glow = Math.exp(-best / (width * width));
        const hue = (3 * along) / (steps - 1) - t;
        put(out, i, hue, phase, 0.1 + 1.05 * glow);
      }
    }
  };
}

export function painter(style: Style, seed: number): Painter {
  return style === "swirl" ? swirl(seed) : hilbert(seed);
}
