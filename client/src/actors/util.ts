import type { Quality } from '../contracts.ts';

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame-rate independent approach: `rate` is 1/seconds. */
export const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt);
export const wrapPi = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
export const TAU = Math.PI * 2;

/** Value noise, smooth, about -1..1. */
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const h = (i: number, j: number, k: number) => {
    let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1103515245);
    return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
  };
  return lerp(
    lerp(lerp(h(xi, yi, zi), h(xi + 1, yi, zi), u), lerp(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    lerp(lerp(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), lerp(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), w);
}

/** Smooth interpolation through [x, y] control points, no overshoot (monotone cubic). */
export function curve(pts: readonly (readonly [number, number])[]) {
  const n = pts.length, m = new Array<number>(n).fill(0);
  const s = (i: number) => (pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]);
  for (let i = 1; i < n - 1; i++) {
    const a = s(i - 1), b = s(i);
    if (a * b > 0) { const w1 = 2 * (pts[i + 1][0] - pts[i][0]) + pts[i][0] - pts[i - 1][0], w2 = pts[i + 1][0] - pts[i][0] + 2 * (pts[i][0] - pts[i - 1][0]); m[i] = (w1 + w2) / (w1 / a + w2 / b); }
  }
  if (n > 1) { m[0] = s(0); m[n - 1] = s(n - 2); }
  return (x: number) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return pts[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + pts[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  };
}

export const QUALITY: Record<Quality, { voxel: number; texScale: number; carDetail: number; clearcoat: boolean; carLod: number; anisotropy: number }> = {
  low: { voxel: 1.7, texScale: 0.5, carDetail: 0.55, clearcoat: false, carLod: 14, anisotropy: 2 },
  medium: { voxel: 1.25, texScale: 0.5, carDetail: 1, clearcoat: true, carLod: 26, anisotropy: 4 },
  high: { voxel: 1, texScale: 1, carDetail: 1, clearcoat: true, carLod: 42, anisotropy: 8 },
};
