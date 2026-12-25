// One-shot effects and the per-frame trails of damaged or sliding cars.
import * as THREE from 'three';
import { MAP, groundHeight } from '../../../shared/map.ts';
import type { WeaponId } from '../../../shared/types.ts';
import type { Fx } from '../contracts.ts';
import type { Debris } from './debris.ts';
import type { LightPool } from './lights.ts';
import { Decals, Particles, T, Tracers } from './sprites.ts';
import { TAU, clamp } from './util.ts';
import type { CarActor } from './vehicles.ts';

const D = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const rnd = (a = 1) => (Math.random() * 2 - 1) * a, pick = (a: number, b: number) => a + Math.random() * (b - a), puff = () => T.smoke + Math.floor(Math.random() * 4);
interface Track { x: number; z: number; t: number; key: number }

export class Effects implements Fx {
  private tracks: Track[] = Array.from({ length: 16 }, () => ({ x: 0, z: 0, t: -9, key: 0 })); private owed = 0; private time = 0;
  constructor(readonly parts: Particles, readonly marks: Decals, readonly tracers: Tracers, readonly debris: Debris, readonly lights: LightPool) {}

  /** Surface normal at a hit on the city's collision boxes. */
  private normal(p: THREE.Vector3) {
    if (Math.abs(p.y - groundHeight(p.x, p.z)) < 0.07) return N.set(0, 1, 0);
    let best = 0.12; N.copy(D).negate(); const e = 0.1;
    for (const b of MAP.boxes) {
      if (p.x < b.x0 - e || p.x > b.x1 + e || p.z < b.z0 - e || p.z > b.z1 + e || p.y < b.y0 - e || p.y > b.y1 + e) continue;
      const q = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z, b.y1 - p.y, p.y - b.y0]; for (let i = 0; i < 6; i++) { const d = Math.abs(q[i]); if (d < best) { best = d; N.set(i === 0 ? -1 : i === 1 ? 1 : 0, i === 4 ? 1 : i === 5 ? -1 : 0, i === 2 ? -1 : i === 3 ? 1 : 0); } }
    }
    return N;
  }
  private sparks(p: THREE.Vector3, n: THREE.Vector3, count: number, speed: number, size = 0.007) {
    const q = this.parts; q.brush(1.6, 9, 0.016);
    for (let i = 0; i < count; i++) { const s = speed * pick(0.35, 1); q.emit(p.x, p.y, p.z, (n.x + rnd(0.75)) * s, (n.y + rnd(0.75) + 0.25) * s, (n.z + rnd(0.75)) * s, pick(0.18, 0.55), size, size * 0.5, T.spark, 9, pick(3.2, 5.5), 1.1, -1); }
  }
  shot(weapon: WeaponId, from: THREE.Vector3, ends: THREE.Vector3[], hits: number[]) {
    const q = this.parts, big = weapon === 'shotgun' ? 1.75 : weapon === 'smg' ? 0.95 : 1.05;
    if (!ends.length) return; D.set(0, 0, 0); for (const e of ends) D.add(P.copy(e).sub(from).normalize()); D.normalize(); R.crossVectors(D, UP).normalize(); U.crossVectors(R, D);
    // flash: a star facing the eye, a forward tongue, and hot gas
    q.brush(0, 0, 0, 0, 0); q.emit(from.x + D.x * 0.05, from.y + D.y * 0.05, from.z + D.z * 0.05, D.x, D.y, D.z, 0.055, 0.12 * big, 0.23 * big, T.star + (Math.random() < 0.5 ? 0 : 1), 9, 5.6, 2.3, -1); q.emit(from.x, from.y, from.z, D.x, D.y, D.z, 0.07, 0.16 * big, 0.34 * big, T.glow, 2.6, 1.3, 0.45, -0.7);
    q.brush(0, 0, 0.012); for (let i = 0; i < 3; i++) q.emit(from.x + D.x * 0.12, from.y + D.y * 0.12, from.z + D.z * 0.12, D.x * 14 + rnd(2.4), D.y * 14 + rnd(2.4), D.z * 14 + rnd(2.4), 0.05, 0.05 * big, 0.02, T.spark, 10, 6, 2.4, -1);
    q.brush(4.5, -0.5, 0, 0, 1.5); for (let i = 0; i < (big > 1.5 ? 4 : 1); i++) q.emit(from.x, from.y, from.z, D.x * pick(1, 3.4) + rnd(0.3), D.y * 2 + 0.2, D.z * pick(1, 3.4) + rnd(0.3), pick(0.4, 0.75), 0.05, 0.3 * big, puff(), 0.32, 0.33, 0.36, 0.16);
    this.lights.flash(from.x + D.x * 0.25, from.y + 0.1, from.z + D.z * 0.25, 1, 0.62, 0.28, 60 * big, 0.075);
    this.debris.toss(weapon === 'shotgun' ? 'shell' : 'casing', from.x - D.x * 0.3 + R.x * 0.04, from.y - D.y * 0.3 + 0.02, from.z - D.z * 0.3 + R.z * 0.04, R.x * pick(1.5, 2.6) + rnd(0.3), pick(1.6, 2.6), R.z * pick(1.5, 2.6) + rnd(0.3), pick(12, 30), 7);
    ends.forEach((e, i) => {
      const far = e.distanceTo(from); if (far > 3) this.tracers.fire(from, e, Math.min(9, far * 0.5), 230, weapon === 'shotgun' ? 2.6 : 5.5, weapon === 'shotgun' ? 1.5 : 3.4, 1.0);
      const h = hits[i] ?? 0, thin = ends.length > 1; if (h === 1) this.wall(e, thin); else if (h === 2) this.body(e); else if (h === 3) { N.copy(D).negate(); this.sparks(e, N, thin ? 5 : 11, 5.5); q.brush(0, 0); q.emit(e.x - D.x * 0.04, e.y, e.z - D.z * 0.04, 0, 0, 0, 0.07, 0.1, 0.22, T.star, 6, 4, 2, -1); this.lights.flash(e.x - D.x * 0.2, e.y, e.z - D.z * 0.2, 1, 0.65, 0.3, 14, 0.09); }
    });
  }
  private wall(e: THREE.Vector3, thin: boolean) {
    const n = this.normal(e), q = this.parts, x = e.x + n.x * 0.012, y = e.y + n.y * 0.012, z = e.z + n.z * 0.012; this.sparks(e, n, thin ? 2 : 5, 4);
    q.brush(3.4, 0.5, 0, 0, 2); for (let i = 0; i < (thin ? 1 : 3); i++) q.emit(x, y, z, n.x * pick(0.6, 2.4) + rnd(0.4), n.y * pick(0.6, 2.4) + rnd(0.4) + 0.2, n.z * pick(0.6, 2.4) + rnd(0.4), pick(0.45, 0.95), 0.04, pick(0.2, 0.36), puff(), 0.3, 0.29, 0.28, 0.4);
    if (!thin) this.debris.toss('chunk', x, y, z, n.x * 2 + rnd(1), n.y * 2 + pick(0.6, 1.8), n.z * 2 + rnd(1), 12, 3, pick(0.18, 0.34));
    if (n.y > 0.5) R.set(1, 0, 0); else R.set(n.z, 0, -n.x).normalize(); U.crossVectors(n, R); const s = pick(0.045, 0.065), a = Math.random() * TAU, c = Math.cos(a) * s, w = Math.sin(a) * s;
    this.marks.put(x, y, z, R.x * c + U.x * w, R.y * c + U.y * w, R.z * c + U.z * w, U.x * c - R.x * w, U.y * c - R.y * w, U.z * c - R.z * w, 40, T.hole, 0.3, 0.29, 0.28, 0.95);
  }
  private body(e: THREE.Vector3) { const q = this.parts; q.brush(4, 3, 0, 0, 1); for (let i = 0; i < 3; i++) q.emit(e.x, e.y, e.z, D.x * pick(-1, 1.6) + rnd(0.7), pick(0, 1.2), D.z * pick(-1, 1.6) + rnd(0.7), pick(0.22, 0.42), 0.04, 0.17, i ? puff() : T.spray, 0.2, 0.012, 0.014, 0.55); }

  explosion(at: THREE.Vector3) {
    const q = this.parts, { x, y, z } = at, g = groundHeight(x, z);
    this.lights.flash(x, y + 1.6, z, 1, 0.55, 0.2, 620, 0.7); q.brush(0, 0); q.emit(x, y + 0.8, z, 0, 0, 0, 0.16, 2.2, 5.5, T.glow, 14, 9, 4.5, -1); q.emit(x, y + 0.9, z, 0, 0, 0, 0.12, 2, 4.2, T.star, 16, 10, 5, -1);
    this.marks.ground(x, g + 0.03, z, 0, 9, 9, 0.55, T.ring, 1.6, 1.1, 0.7, -0.6); this.marks.ground(x, g + 0.02, z, Math.random() * TAU, 3.1, 3.1, 55, T.scorch, 0.05, 0.045, 0.04, 0.92);
    // fireball, then the column it leaves behind
    q.brush(3.1, -2.6, 0, 1, 1.6); for (let i = 0; i < 26; i++) { const a = Math.random() * TAU, s = pick(1.5, 8.5), u = Math.random(); q.delay = i < 14 ? 0 : pick(0.03, 0.16); q.emit(x + rnd(0.5), y + pick(0, 0.7), z + rnd(0.5), Math.cos(a) * s * (1 - u * 0.5), pick(1, 9) * u + 1, Math.sin(a) * s * (1 - u * 0.5), pick(0.55, 1.15), pick(0.5, 0.9), pick(1.5, 2.7), T.fire + (i & 1), 0.05, 0.045, 0.045, 0.85); }
    q.brush(0.9, -0.9, 0, 0, 0.7); for (let i = 0; i < 22; i++) { q.delay = pick(0.12, 0.9); q.emit(x + rnd(1), y + pick(0.2, 1.8), z + rnd(1), rnd(1.4), pick(1.4, 4.2), rnd(1.4), pick(2.2, 4.6), pick(0.7, 1.2), pick(2.4, 4.2), puff(), 0.075, 0.072, 0.075, 0.62); }
    q.brush(2.8, 0, 0, 0, 0.6); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; q.emit(x + Math.cos(a), g + 0.25, z + Math.sin(a), Math.cos(a) * 11, 0.4, Math.sin(a) * 11, pick(0.7, 1.3), 0.5, 1.9, puff(), 0.26, 0.24, 0.23, 0.34); }
    this.sparks(at, UP, 46, 15, 0.014); const b = this.debris; for (let i = 0; i < 12; i++) b.toss('chunk', x, y + 0.4, z, rnd(8), pick(4, 11), rnd(8), pick(6, 20), pick(5, 9), pick(0.6, 1.7)); for (let i = 0; i < 9; i++) b.toss('panel', x + rnd(0.8), y + 0.5, z + rnd(0.8), rnd(6), pick(4, 10), rnd(6), pick(4, 12), pick(9, 14), pick(0.5, 1.2)); this.shards(x, y + 0.6, z, 26, 6, 0, 0);
  }
  private shards(x: number, y: number, z: number, n: number, s: number, ox: number, oz: number) { for (let i = 0; i < n; i++) this.debris.toss('glass', x + rnd(0.4), y + rnd(0.35), z + rnd(0.3), rnd(s) * 0.7 + ox, pick(0, s * 0.7), rnd(s) * 0.7 + oz, pick(6, 24), pick(4, 7), pick(0.4, 1.25)); }
  crash(at: THREE.Vector3, force: number) {
    const f = clamp(force / 16), y = at.y < 0.45 ? at.y + 0.6 : at.y; P.set(at.x, y, at.z); this.sparks(P, UP, Math.round(8 + f * 34), 4 + f * 7, 0.009); this.lights.flash(P.x, y + 0.3, P.z, 1, 0.6, 0.25, 20 + f * 60, 0.13);
    const q = this.parts; q.brush(2.2, -0.3, 0, 0, 1); for (let i = 0; i < 3 + f * 6; i++) q.emit(P.x + rnd(0.6), y - 0.2, P.z + rnd(0.6), rnd(2.2), pick(0.2, 1.4), rnd(2.2), pick(0.6, 1.3), 0.2, pick(0.7, 1.3), puff(), 0.27, 0.26, 0.26, 0.3);
    if (f > 0.35) this.shards(P.x, y + 0.2, P.z, Math.round(f * 26), 3.5, 0, 0); for (let i = 0; i < f * 5; i++) this.debris.toss('panel', P.x, y, P.z, rnd(3.5), pick(1, 4), rnd(3.5), pick(5, 14), 8, pick(0.25, 0.55));
  }
  cash(at: THREE.Vector3, amount: number) {
    const n = Math.round(clamp(amount / 2200, 10, 70)); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = pick(0.3, 2.3); this.debris.toss('note', at.x + rnd(0.2), at.y + pick(0.5, 1.1), at.z + rnd(0.2), Math.cos(a) * s, pick(2.2, 4.8), Math.sin(a) * s, 0, pick(4.5, 8)); }
    const q = this.parts; q.brush(1.5, 0.6); for (let i = 0; i < 10; i++) q.emit(at.x + rnd(0.5), at.y + pick(0.5, 1.4), at.z + rnd(0.5), rnd(0.6), pick(0.4, 1.6), rnd(0.6), pick(0.5, 1.1), 0.05, 0.01, T.flare, 2.2, 1.7, 0.6, -0.9);
  }
  glass(at: THREE.Vector3) {
    this.shards(at.x, at.y, at.z, 130, 4.2, 0, 1.4); const q = this.parts; q.brush(1.4, 9, 0.004); for (let i = 0; i < 70; i++) q.emit(at.x + rnd(1.1), at.y + rnd(0.7), at.z + 0.1, rnd(2.8), pick(0, 2.8), pick(0.6, 4), pick(0.4, 1), pick(0.03, 0.075), 0.015, T.flare, 2.6, 3.2, 3.6, -0.9);
    q.brush(3, 0); for (let i = 0; i < 5; i++) q.emit(at.x + rnd(0.6), at.y + rnd(0.4), at.z, rnd(0.6), 0.2, pick(0.3, 1.5), pick(0.5, 0.9), 0.25, 1, puff(), 0.6, 0.66, 0.7, 0.3);
  }
  dust(at: THREE.Vector3) {
    const q = this.parts; q.brush(1.7, -0.12, 0, 0, 0.5); for (let i = 0; i < 30; i++) { q.delay = pick(0, 0.5); q.emit(at.x + rnd(2.2), at.y + pick(0, 2.6), at.z + rnd(0.5), rnd(1.6), pick(0, 0.7), pick(0.4, 3.8), pick(1.6, 3.6), 0.4, pick(1.2, 2.3), puff(), 0.42, 0.39, 0.34, 0.24); }
    P.copy(at); P.y += 1.4; N.set(0, 0.2, 1); this.sparks(P, N, 24, 6); for (let i = 0; i < 10; i++) this.debris.toss('chunk', at.x + rnd(1.6), at.y + pick(0.4, 2.8), at.z, rnd(1.4), pick(0, 2), pick(0.5, 3), 10, 6, pick(0.3, 0.8));
  }
  skid(at: THREE.Vector3, yaw: number, strength: number) {
    const s = Math.sin(yaw), c = Math.cos(yaw); let near: Track | null = null, d = 2.6, old = this.tracks[0]; // the same car's previous spot is the closest recent one
    for (const t of this.tracks) { if (t.t < old.t) old = t; const q = Math.hypot(t.x - at.x, t.z - at.z); if (this.time - t.t < 0.15 && t.t < this.time && q < d) { d = q; near = t; } }
    if (near && d < 0.16) { near.t = this.time - 1e-4; return; }
    if (near) { const dx = at.x - near.x, dz = at.z - near.z, h = Math.atan2(-dx, -dz), mx = (at.x + near.x) / 2, mz = (at.z + near.z) / 2; for (const e of [-0.78, 0.78]) this.marks.ground(mx + c * e, at.y, mz - s * e, h, d / 2 + 0.03, 0.11, 24, T.skid, 0.012, 0.012, 0.014, 0.62 * clamp(strength * 1.6)); }
    const t = near ?? old; t.x = at.x; t.z = at.z; t.t = this.time;
    this.owed += strength * d * (near ? 7 : 0); const q = this.parts; q.brush(1.6, -0.35, 0, 0, 0.8);
    for (; this.owed > 1; this.owed--) { const e = Math.random() < 0.5 ? -0.78 : 0.78; q.emit(at.x + c * e + rnd(0.15), at.y + 0.12, at.z - s * e + rnd(0.15), rnd(0.7), pick(0.2, 0.9), rnd(0.7), pick(0.9, 1.9), 0.16, pick(0.8, 1.5), puff(), 0.5, 0.52, 0.56, 0.26 * clamp(0.4 + strength)); }
  }
  /** Smoke from a hurt engine, flames when it is nearly gone, a black column over a wreck. */
  burn(car: CarActor, dt: number) {
    const hp = car.hp; if (hp >= 0.4 || !car.root.visible) return; const m = car.model.spec, q = this.parts, fire = hp < 0.15, dead = hp <= 0, van = m.type === 'van';
    const rate = dead ? 11 : fire ? 26 : 5 + (0.4 - hp) * 34; car.owed = Math.min(6, car.owed + rate * dt);
    for (; car.owed > 1; car.owed--) {
      P.set(rnd(m.hw * 0.55), van ? 0.95 : m.edge(-m.len / 2 + 0.8) + 0.02, -m.len / 2 + pick(0.35, dead ? 2.6 : 1.1)).applyMatrix4(car.body); const flame = fire && Math.random() < (dead ? 0.3 : 0.62), k = Math.random();
      if (flame) { q.brush(1.4, -2.4, 0, 1, 1.4); q.emit(P.x, P.y, P.z, rnd(0.3), pick(0.5, 1.4), rnd(0.3), pick(0.4, 0.85), 0.2, pick(0.32, 0.62), T.fire + (k < 0.5 ? 0 : 1), 0.05, 0.045, 0.045, 0.6); }
      else { const g = dead || fire ? 0.11 : 0.3 - (0.4 - hp) * 0.7; q.brush(0.8, -1.0, 0, 0, 0.6); q.emit(P.x, P.y, P.z, rnd(0.35), pick(0.8, 1.7), rnd(0.35), pick(1.6, 3.4), 0.2, pick(0.9, 1.9), puff(), g, g, g * 1.04, dead || fire ? 0.5 : 0.3); }
      if (fire && k < 0.12) { q.brush(1, -1.2, 0.012); q.emit(P.x, P.y, P.z, rnd(0.8), pick(1.5, 3), rnd(0.8), pick(0.6, 1.3), 0.008, 0.004, T.spark, 9, 3.4, 0.8, -1); }
    }
    if (fire) { P.set(0, van ? 1.4 : 1.15, -m.len / 2 + 0.6).applyMatrix4(car.body); const f = 0.75 + 0.25 * Math.sin(this.time * 23) * Math.sin(this.time * 37 + 1); this.lights.hold(P.x, P.y, P.z, 1, 0.42, 0.12, (dead ? 12 : 24) * f); }
  }
  mag(at: THREE.Vector3, w: WeaponId) { if (w !== 'shotgun') this.debris.toss(w === 'smg' ? 'magS' : 'magP', at.x, at.y - 0.12, at.z, rnd(0.3), -0.4, rnd(0.3), 4, 9); }
  update(dt: number) { this.time += dt; }
}
