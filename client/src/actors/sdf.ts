// Sculpting with signed distance fields: organic shapes are described as blended primitives and polygonised once with
// surface nets. Vertices are projected on the exact surface, normals come from the field and occlusion is baked from it.
import * as THREE from 'three';
import { clamp } from './util.ts';

export type V3 = readonly [number, number, number];
type Field = (x: number, y: number, z: number) => number;
export interface SculptOpts { /** blend radius */ k?: number; sub?: boolean; rot?: V3; scale?: V3 }
interface Op { f: Field; x: number; y: number; z: number; r: number; k: number; sub: boolean; part: number; child?: Sculpt }

export interface SdfMesh { pos: Float32Array; nor: Float32Array; ao: Float32Array; part: Uint8Array; idx: Uint32Array }

const E = new THREE.Euler(), Q = new THREE.Matrix4();
/** Inverse rotation as 9 numbers. */
function invRot(rot: V3) { const e = Q.makeRotationFromEuler(E.set(rot[0], rot[1], rot[2])).elements; return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]; }

export class Sculpt {
  private ops: Op[] = []; private active: Op[] = this.ops;
  /** tag given to the following primitives, reported per vertex */
  part = 0;
  hitPart = 0;
  /** extra displacement, e.g. cloth folds */
  warp: ((x: number, y: number, z: number, part: number) => number) | null = null;

  private add(f: Field, c: V3, r: number, o: SculptOpts) {
    let g = f;
    if (o.rot || o.scale) {
      const m = invRot(o.rot ?? [0, 0, 0]), [sx, sy, sz] = o.scale ?? [1, 1, 1], s = Math.min(sx, sy, sz), [cx, cy, cz] = c;
      g = (x, y, z) => {
        const px = x - cx, py = y - cy, pz = z - cz;
        return f((m[0] * px + m[1] * py + m[2] * pz) / sx + cx, (m[3] * px + m[4] * py + m[5] * pz) / sy + cy, (m[6] * px + m[7] * py + m[8] * pz) / sz + cz) * s;
      };
      r *= Math.max(sx, sy, sz);
    }
    this.ops.push({ f: g, x: c[0], y: c[1], z: c[2], r, k: Math.max(1e-4, o.k ?? 0.01), sub: !!o.sub, part: this.part });
    return this;
  }
  ball(c: V3, r: number | V3, o: SculptOpts = {}) {
    const [a, b, d] = typeof r === 'number' ? [r, r, r] : r, [cx, cy, cz] = c, m = Math.min(a, b, d);
    return this.add((x, y, z) => {
      const px = (x - cx) / a, py = (y - cy) / b, pz = (z - cz) / d, k0 = Math.sqrt(px * px + py * py + pz * pz);
      const qx = px / a, qy = py / b, qz = pz / d, k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
      return k1 < 1e-6 ? -m : (k0 * (k0 - 1)) / k1;
    }, c, Math.max(a, b, d), o);
  }
  /** Round cone between two points. Rotation and scale act around the midpoint. */
  limb(a: V3, b: V3, r1: number, r2: number, o: SculptOpts = {}) {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
    const [ax, ay, az] = a, L = Math.sqrt(l2);
    return this.add((x, y, z) => {
      const px = x - ax, py = y - ay, pz = z - az, t = px * bx + py * by + pz * bz, w = t - l2;
      const qx = px * l2 - bx * t, qy = py * l2 - by * t, qz = pz * l2 - bz * t, x2 = qx * qx + qy * qy + qz * qz, y2 = t * t * l2, z2 = w * w * l2;
      const k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(w) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
      if (Math.sign(t) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
      return (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - r1;
    }, [ax + bx / 2, ay + by / 2, az + bz / 2], L / 2 + Math.max(r1, r2), o);
  }
  /** Chain of round cones through points [x, y, z, radius]. */
  chain(pts: readonly (readonly [number, number, number, number])[], o: SculptOpts = {}) {
    for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1]; this.limb([a[0], a[1], a[2]], [b[0], b[1], b[2]], a[3], b[3], o); }
    return this;
  }
  box(c: V3, half: V3, round: number, o: SculptOpts = {}) {
    const [cx, cy, cz] = c, hx = half[0] - round, hy = half[1] - round, hz = half[2] - round;
    return this.add((x, y, z) => {
      const qx = Math.abs(x - cx) - hx, qy = Math.abs(y - cy) - hy, qz = Math.abs(z - cz) - hz;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
      return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - round;
    }, c, Math.hypot(half[0], half[1], half[2]), o);
  }
  /** Ring around the local y axis. */
  torus(c: V3, R: number, r: number, o: SculptOpts = {}) {
    const [cx, cy, cz] = c;
    return this.add((x, y, z) => { const q = Math.hypot(x - cx, z - cz) - R, py = y - cy; return Math.sqrt(q * q + py * py) - r; }, c, R + r, o);
  }
  /** Vertical column with a superellipse section given by curves of y. */
  column(y0: number, y1: number, sec: (y: number) => { rx: number; rz: number; cx: number; cz: number }, n: number, o: SculptOpts = {}) {
    let R = 0; for (let i = 0; i <= 8; i++) { const s = sec(y0 + ((y1 - y0) * i) / 8); R = Math.max(R, Math.abs(s.cx) + s.rx, Math.abs(s.cz) + s.rz); }
    const my = (y0 + y1) / 2, hy = (y1 - y0) / 2;
    return this.add((x, y, z) => {
      const yy = clamp(y, y0, y1), s = sec(yy), ax = Math.abs(x - s.cx) / s.rx, az = Math.abs(z - s.cz) / s.rz;
      const f = Math.pow(Math.pow(ax, n) + Math.pow(az, n), 1 / n);
      let d: number;
      if (f < 1e-4) d = -Math.min(s.rx, s.rz);
      else { const g = Math.hypot(Math.pow(ax / f, n - 1) / s.rx, Math.pow(az / f, n - 1) / s.rz); d = (f - 1) / g; }
      const e = Math.abs(y - my) - hy;
      return d > 0 && e > 0 ? Math.sqrt(d * d + e * e) : Math.max(d, e);
    }, [0, my, 0], Math.hypot(R * 1.42, hy), o);
  }
  field(f: Field, c: V3, r: number, o: SculptOpts = {}) { return this.add(f, c, r, o); }

  /** Adds a separately sculpted shape, so its cuts never touch what is already here. */
  nest(build: (s: Sculpt) => void, k = 0.004) {
    const c = new Sculpt(); c.part = this.part; build(c);
    const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const o of c.ops) if (!o.sub) [o.x, o.y, o.z].forEach((v, i) => { lo[i] = Math.min(lo[i], v - o.r); hi[i] = Math.max(hi[i], v + o.r); });
    this.ops.push({ f: (x, y, z) => c.eval(x, y, z), x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2, r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2, k, sub: false, part: 0, child: c });
    return this;
  }
  /** Keeps only the primitives that can matter within R of a point. */
  private focus(x: number, y: number, z: number, R: number) {
    this.active = this.ops.filter(o => Math.hypot(x - o.x, y - o.y, z - o.z) - o.r < R + o.k + 0.1);
    for (const o of this.active) o.child?.focus(x, y, z, R);
  }

  eval(x: number, y: number, z: number): number {
    let d = 1e3;
    for (const o of this.active) {
      const dx = x - o.x, dy = y - o.y, dz = z - o.z, lo = Math.sqrt(dx * dx + dy * dy + dz * dz) - o.r;
      if (o.sub) {
        if (lo > o.k - d) continue;
        const b = -o.f(x, y, z), h = Math.max(o.k - Math.abs(d - b), 0) / o.k;
        d = Math.max(d, b) + h * h * o.k * 0.25;
      } else {
        if (lo >= d + o.k) continue;
        const b = o.f(x, y, z), h = Math.max(o.k - Math.abs(d - b), 0) / o.k;
        if (b < d) { d = b; this.hitPart = o.child ? o.child.hitPart : o.part; }
        d -= h * h * o.k * 0.25;
      }
    }
    return this.warp && d < 0.05 && d > -0.05 ? d + this.warp(x, y, z, this.hitPart) : d;
  }

  mesh(lo: V3, hi: V3, h: number): SdfMesh {
    const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
    const g = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k), B = 6;
    for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
      const cx = lo[0] + (i + B / 2) * h, cy = lo[1] + (j + B / 2) * h, cz = lo[2] + (k + B / 2) * h; this.focus(cx, cy, cz, 9);
      const c = this.eval(cx, cy, cz), far = Math.abs(c) > B * h * 0.87 * 1.5 + 0.02;
      if (!far) this.focus(cx, cy, cz, B * h);
      for (let kk = k; kk < Math.min(k + B, nz); kk++) for (let jj = j; jj < Math.min(j + B, ny); jj++) for (let ii = i; ii < Math.min(i + B, nx); ii++)
        g[at(ii, jj, kk)] = far ? c : this.eval(lo[0] + ii * h, lo[1] + jj * h, lo[2] + kk * h);
    }
    const cell = new Int32Array(nx * ny * nz).fill(-1), P: number[] = [], I: number[] = [];
    const C = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
    const edges = [0, 1, 0, 2, 0, 4, 1, 3, 1, 5, 2, 3, 2, 6, 3, 7, 4, 5, 4, 6, 5, 7, 6, 7];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const o = at(i, j, k); let m = 0;
      for (let c = 0; c < 8; c++) if (g[o + C[c]] < 0) m |= 1 << c;
      if (m === 0 || m === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (let e = 0; e < 24; e += 2) {
        const a = edges[e], b = edges[e + 1], va = g[o + C[a]], vb = g[o + C[b]];
        if (va < 0 === vb < 0) continue;
        const t = va / (va - vb);
        sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
      }
      cell[o] = P.length / 3; P.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h);
    }
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) I.push(a, d, c, a, c, b); else I.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const o = at(i, j, k), s = g[o] < 0, X = 1, Y = nx, Z = nx * ny;
      if (s !== g[o + X] < 0) quad(cell[o - Y - Z], cell[o - Z], cell[o], cell[o - Y], !s);
      if (s !== g[o + Y] < 0) quad(cell[o - Z - X], cell[o - X], cell[o], cell[o - Z], !s);
      if (s !== g[o + Z] < 0) quad(cell[o - X - Y], cell[o - Y], cell[o], cell[o - X], !s);
    }
    const n = P.length / 3, pos = new Float32Array(P), nor = new Float32Array(n * 3), ao = new Float32Array(n), part = new Uint8Array(n), e = h * 0.35;
    let block = '';
    for (let v = 0; v < n; v++) {
      const bi = [0, 1, 2].map(a => Math.floor((pos[v * 3 + a] - lo[a]) / h / 4)), id = bi.join();
      if (id !== block) { block = id; this.focus(lo[0] + (bi[0] + 0.5) * h * 4, lo[1] + (bi[1] + 0.5) * h * 4, lo[2] + (bi[2] + 0.5) * h * 4, h * 5); }
      let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], gx = 0, gy = 0, gz = 0;
      for (let it = 0; it < 2; it++) {
        const d = this.eval(x, y, z);
        gx = this.eval(x + e, y, z) - this.eval(x - e, y, z); gy = this.eval(x, y + e, z) - this.eval(x, y - e, z); gz = this.eval(x, y, z + e) - this.eval(x, y, z - e);
        const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
        if (it === 0) { const s = clamp(d, -h * 0.5, h * 0.5); x -= gx * s; y -= gy * s; z -= gz * s; }
      }
      pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; nor[v * 3] = gx; nor[v * 3 + 1] = gy; nor[v * 3 + 2] = gz;
      this.eval(x, y, z); part[v] = this.hitPart;
      let occ = 0; for (const [r, w] of [[0.012, 0.9], [0.035, 0.75], [0.08, 0.45]]) occ += w * clamp(1 - this.eval(x + gx * r, y + gy * r, z + gz * r) / r);
      ao[v] = clamp(1 - occ * 0.62, 0.22, 1);
    }
    this.active = this.ops;
    return { pos, nor, ao, part, idx: new Uint32Array(I) };
  }
}
