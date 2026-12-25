// Collects every static light of the city and bakes it into two world-space textures at load time (about 0.2 s).
import * as THREE from 'three';
import { MAP, type Box, type Rect } from '../../../shared/map.ts';
import { CITY_SIZE } from './atmosphere.ts';

export interface Glow { x: number; y: number; z: number; color: number; power: number; radius: number; /** only lights this room */ room?: Rect }
/** Animated or dramatic sources: these use the small pool of real lights. */
export interface Accent { x: number; y: number; z: number; color: number; power: number; radius: number; mode: number; alarm?: boolean }

export class CityLights {
  readonly glows: Glow[] = [];
  readonly rooms: { r: Rect; fill: THREE.Color }[] = [];
  readonly accents: Accent[] = [];

  add(g: Glow) { this.glows.push(g); }
  /** Interior with an even fill; its own lamps are added as glows with the same rect. */
  room(r: Rect, color: number, fill: number) { this.rooms.push({ r, fill: new THREE.Color(color).multiplyScalar(fill) }); }

  bake(size: number): { a: THREE.DataTexture; b: THREE.DataTexture } {
    const N = size, cell = CITY_SIZE / N, half = CITY_SIZE / 2;
    const rgb = new Float32Array(N * N * 3), dir = new Float32Array(N * N * 4), room = new Uint8Array(N * N);
    const at = (w: number) => Math.max(0, Math.min(N - 1, Math.floor((w + half) / cell)));
    const paint = (r: Rect, id: number) => { for (let j = at(r.z0); j <= at(r.z1 - 1e-3); j++) for (let i = at(r.x0); i <= at(r.x1 - 1e-3); i++) room[j * N + i] = id; };
    this.rooms.forEach((r, k) => paint(r.r, k + 1));
    const tall = MAP.boxes.filter(b => b.y0 < 0.5 && b.y1 > 3 && ['building', 'bank', 'hideout', 'container'].includes(b.tag));
    const c = new THREE.Color(), near: Box[] = [];

    for (const g of this.glows) {
      c.setHex(g.color);
      const R = g.radius, id = g.room ? this.rooms.findIndex(r => r.r === g.room) + 1 : 0;
      near.length = 0;
      if (!g.room) for (const b of tall) {
        const dx = Math.max(b.x0 - g.x, 0, g.x - b.x1), dz = Math.max(b.z0 - g.z, 0, g.z - b.z1);
        if (dx * dx + dz * dz < R * R && !(dx === 0 && dz === 0)) near.push(b);
      }
      const i0 = at(g.x - R), i1 = at(g.x + R), j0 = at(g.z - R), j1 = at(g.z + R), h2 = Math.max(1.2, g.y * g.y * 0.55);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * N + i;
        if (room[k] !== id) continue;
        const dx = (i + 0.5) * cell - half - g.x, dz = (j + 0.5) * cell - half - g.z, d2 = dx * dx + dz * dz;
        if (d2 > R * R) continue;
        let w = 1 - d2 / (R * R); w = (w * w * g.power) / (d2 + h2);
        for (const b of near) if (blocked(g.x, g.z, dx, dz, b)) { w = 0; break; }
        if (w <= 0) continue;
        rgb[k * 3] += c.r * w; rgb[k * 3 + 1] += c.g * w; rgb[k * 3 + 2] += c.b * w;
        const l = (c.r + c.g + c.b) * w;
        dir[k * 4] -= dx * l; dir[k * 4 + 1] -= dz * l; dir[k * 4 + 2] += g.y * l; dir[k * 4 + 3] += l;
      }
    }

    // open sky seen from the ground: blurred building coverage
    let sky = new Float32Array(N * N);
    for (const b of tall) for (let j = at(b.z0); j <= at(b.z1); j++) for (let i = at(b.x0); i <= at(b.x1); i++) sky[j * N + i] = 1;
    const rad = Math.round(6 / cell);
    for (let pass = 0; pass < 2; pass++) for (const step of [1, N]) sky = boxBlur(sky, N, rad, step);

    const A = new Uint16Array(N * N * 4), B = new Uint16Array(N * N * 4), hf = THREE.DataUtils.toHalfFloat;
    for (let k = 0; k < N * N; k++) {
      const fill = room[k] ? this.rooms[room[k] - 1].fill : null, w = dir[k * 4 + 3];
      A[k * 4] = hf(rgb[k * 3] + (fill?.r ?? 0)); A[k * 4 + 1] = hf(rgb[k * 3 + 1] + (fill?.g ?? 0)); A[k * 4 + 2] = hf(rgb[k * 3 + 2] + (fill?.b ?? 0)); A[k * 4 + 3] = hf(fill ? 1 : 0);
      B[k * 4] = hf(w ? dir[k * 4] / w : 0); B[k * 4 + 1] = hf(w ? dir[k * 4 + 1] / w : 0); B[k * 4 + 2] = hf(w ? dir[k * 4 + 2] / w : 5.5);
      B[k * 4 + 3] = hf(1 - 0.75 * Math.min(1, sky[k] * 1.25));
    }
    const tex = (d: Uint16Array) => {
      const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
      t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
      return t;
    };
    return { a: tex(A), b: tex(B) };
  }
}

function blocked(ox: number, oz: number, dx: number, dz: number, b: Box): boolean {
  let lo = 0, hi = 0.985;
  if (Math.abs(dx) < 1e-6) { if (ox < b.x0 || ox > b.x1) return false; }
  else { const a = (b.x0 - ox) / dx, c = (b.x1 - ox) / dx; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c)); }
  if (Math.abs(dz) < 1e-6) { if (oz < b.z0 || oz > b.z1) return false; }
  else { const a = (b.z0 - oz) / dz, c = (b.z1 - oz) / dz; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c)); }
  return lo < hi;
}

function boxBlur(src: Float32Array, N: number, r: number, step: 1 | number) {
  const out = new Float32Array(src.length), other = step === 1 ? N : 1, w = 1 / (2 * r + 1);
  for (let line = 0; line < N; line++) {
    const o = line * other; let sum = 0;
    for (let i = -r; i <= r; i++) sum += src[o + Math.max(0, Math.min(N - 1, i)) * step];
    for (let i = 0; i < N; i++) {
      out[o + i * step] = sum * w;
      sum += src[o + Math.min(N - 1, i + r + 1) * step] - src[o + Math.max(0, i - r) * step];
    }
  }
  return out;
}

/** A fixed set of point lights handed to the accents that matter most around the player. Count never changes, only intensity. */
export class AccentPool {
  readonly group = new THREE.Group();
  private slots: { light: THREE.PointLight; to: Accent | null; fade: number }[] = [];
  private order: Accent[];
  constructor(private accents: Accent[], count: number) {
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 20, 2);
      this.slots.push({ light, to: null, fade: 0 }); this.group.add(light);
    }
    this.order = accents.slice();
  }
  private score = (a: Accent, f: THREE.Vector3, alarm: boolean) => a.alarm && !alarm ? 1e9 : Math.hypot(a.x - f.x, a.z - f.z) - a.radius - (a.alarm ? 25 : 0);
  update(dt: number, time: number, focus: THREE.Vector3, alarm: boolean) {
    const o = this.order; // insertion sort: almost sorted between frames, no allocation
    for (let i = 1; i < o.length; i++) { const a = o[i], s = this.score(a, focus, alarm); let j = i - 1; while (j >= 0 && this.score(o[j], focus, alarm) > s) { o[j + 1] = o[j]; j--; } o[j + 1] = a; }
    const n = this.slots.length;
    for (const s of this.slots) {
      const keep = s.to && o.indexOf(s.to) < n && this.score(s.to, focus, alarm) < 60;
      s.fade = Math.max(0, Math.min(1, s.fade + (keep ? dt : -dt) * 3));
      if (!keep && s.fade === 0) {
        s.to = null;
        for (let i = 0; i < n && i < o.length; i++) if (this.score(o[i], focus, alarm) < 60 && !this.slots.some(k => k.to === o[i])) { s.to = o[i]; break; }
        if (s.to) { s.light.position.set(s.to.x, s.to.y, s.to.z); s.light.color.setHex(s.to.color); s.light.distance = s.to.radius; }
      }
      const a = s.to; let k = a ? a.power * s.fade : 0;
      if (a?.mode === 6) k *= Math.max(0, Math.sin(time * 11 + (a.x > 0 ? 0 : 3.14)));
      else if (a?.mode === 7) k *= 0.35 + 0.65 * Math.max(0, Math.sin(time * 3 + a.x));
      else if (a?.mode === 1) k *= 0.93 + 0.07 * Math.sin(time * 37 + a.x);
      s.light.intensity = k;
    }
  }
}
