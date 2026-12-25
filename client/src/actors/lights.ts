// The only real lights this module owns: two spots and two points, moved to whatever matters most near the camera.
import * as THREE from 'three';
import { Decals, T } from './sprites.ts';
import type { CarActor } from './vehicles.ts';

interface Flash { x: number; y: number; z: number; r: number; g: number; b: number; power: number; life: number; t: number }
const v = new THREE.Vector3(), w = new THREE.Vector3(), eye = new THREE.Vector3(), rt = new THREE.Vector3(), up = new THREE.Vector3(), f = new THREE.Vector3();
const blue = [0.12, 0.34, 1];

export class LightPool {
  private spots: THREE.SpotLight[] = []; private points: THREE.PointLight[] = [];
  private flashes: Flash[] = Array.from({ length: 10 }, () => ({ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, power: 0, life: 1, t: 9 })); private next = 0; private held: Flash[] = Array.from({ length: 12 }, () => ({ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, power: 0, life: 1, t: 0 })); private holding = 0;
  constructor(scene: THREE.Scene) {
    for (let i = 0; i < 2; i++) { // intensity goes to zero when idle; the count never changes, so nothing recompiles
      const s = new THREE.SpotLight(0xfff0d8, 0, 44, 0.52, 0.85, 1.5); scene.add(s, s.target); this.spots.push(s);
      const p = new THREE.PointLight(0xffffff, 0, 24, 1.8); scene.add(p); this.points.push(p);
    }
  }
  /** Short light that decays; the brightest near the camera win the two point lights. */
  flash(x: number, y: number, z: number, r: number, g: number, b: number, power: number, life: number) { const q = this.flashes[this.next]; this.next = (this.next + 1) % this.flashes.length; Object.assign(q, { x, y, z, r, g, b, power, life, t: 0 }); }

  /** Steady light, asked for again every frame. */
  hold(x: number, y: number, z: number, r: number, g: number, b: number, power: number) { if (this.holding >= this.held.length) return; const q = this.held[this.holding++]; q.x = x; q.y = y; q.z = z; q.r = r; q.g = g; q.b = b; q.power = power; }

  update(dt: number, camera: THREE.Camera, cars: CarActor[], air: Decals, floor: Decals) {
    eye.setFromMatrixPosition(camera.matrixWorld); rt.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    // spots go to the two nearest cars with their headlights on
    let c0: CarActor | null = null, c1: CarActor | null = null, d0 = 70, d1 = 70;
    for (const c of cars) {
      if (!c.root.visible) continue; const d = c.root.position.distanceTo(eye); this.glow(c, d, air, floor);
      if (c.headLight < 0.02) continue; if (d < d0) { c1 = c0; d1 = d0; c0 = c; d0 = d; } else if (d < d1) { c1 = c; d1 = d; }
    }
    this.aim(this.spots[0], c0, d0); this.aim(this.spots[1], c1, d1);
    // points go to the strongest flashes, sirens included
    let a: Flash | null = null, b: Flash | null = null, sa = 0, sb = 0;
    for (const q of this.flashes) q.t += dt;
    for (let i = 0; i < this.flashes.length + this.holding; i++) { const q = i < this.flashes.length ? this.flashes[i] : this.held[i - this.flashes.length], k = q.t < q.life ? (1 - q.t / q.life) ** 2 : 0; if (!k) continue; const s = (q.power * k) / (25 + (q.x - eye.x) ** 2 + (q.z - eye.z) ** 2); if (s > sa) { b = a; sb = sa; a = q; sa = s; } else if (s > sb) { b = q; sb = s; } }
    this.holding = 0; this.set(this.points[0], a); this.set(this.points[1], b);
  }
  private set(l: THREE.PointLight, q: Flash | null) { if (!q) { l.intensity = 0; return; } l.position.set(q.x, q.y, q.z); l.color.setRGB(q.r, q.g, q.b); l.intensity = q.power * (1 - q.t / q.life) ** 2; }
  private aim(s: THREE.SpotLight, c: CarActor | null, d: number) {
    if (!c) { s.intensity = 0; return; }
    const L = c.model.spec.len / 2; s.position.set(0, 0.85, -L + 0.1).applyMatrix4(c.body); s.target.position.set(0, -0.1, -L - 9).applyMatrix4(c.body); s.target.updateMatrixWorld(); s.intensity = 62 * c.headLight * Math.min(1, (70 - d) / 20);
  }

  /** Painted light of one car: contact shadow, beams, pools and lens glare. */
  private glow(c: CarActor, dist: number, air: Decals, floor: Decals) {
    const m = c.model.spec, p = c.root.position, yaw = c.root.rotation.y, s = Math.sin(yaw), k = Math.cos(yaw), y = p.y + 0.025, L = m.len / 2;
    floor.ground(p.x, y, p.z, yaw, L + 0.42, m.hw + 0.4, 1, T.car, 0, 0, 0, 0.82);
    if (dist > 160) return; const h = c.headLight, z = m.type === 'van' ? 0.74 : m.type === 'sport' ? 0.5 : 0.6;
    if (h > 0.02) {
      floor.ground(p.x - s * (L + 5.6), y + 0.012, p.z - k * (L + 5.6), yaw, 6.6, 3.4, 1, T.beam, 1.0, 0.86, 0.62, -0.3 * h);
      for (const d of [-1, 1]) {
        v.set(d * (m.hw - 0.24), z, -L + 0.16).applyMatrix4(c.body); f.set(0, -0.045, -1).transformDirection(c.body); this.flare(air, v, f, 0.62, 1, 0.93, 0.8, h * 1.7, dist);
        // the shaft of light in the wet air always turns its flat side to the eye
        w.copy(eye).sub(v); up2.crossVectors(f, w).normalize(); air.put(v.x + f.x * 3.7, v.y + f.y * 3.7, v.z + f.z * 3.7, f.x * 3.7, f.y * 3.7, f.z * 3.7, up2.x * 0.95, up2.y * 0.95, up2.z * 0.95, 1, T.cone, 1, 0.9, 0.7, -0.075 * h);
      }
    }
    const tail = h * 0.28 + c.brakeLight;
    if (tail > 0.02) {
      floor.ground(p.x + s * (L + 0.9), y + 0.012, p.z + k * (L + 0.9), yaw, 1.7, 1.7, 1, T.glow, 1, 0.05, 0.02, -0.5 * tail);
      for (const d of [-1, 1]) { v.set(d * (m.hw - 0.27), m.type === 'van' ? 0.92 : 0.8, L - 0.1).applyMatrix4(c.body); f.set(0, 0, 1).transformDirection(c.body); this.flare(air, v, f, 0.42, 1, 0.07, 0.03, tail * 1.1, dist); }
    }
    if (c.siren) for (const d of [-1, 1]) {
      const on = Math.min(1, (d < 0 ? c.light.z : c.light.w) / 9); if (on < 0.2) continue; v.set(d * 0.36, m.rail + m.roofK + 0.06, 0.36).applyMatrix4(c.body); air.put(v.x + (eye.x - v.x) * 0.02, v.y + 0.02, v.z + (eye.z - v.z) * 0.02, rt.x * 1.5, rt.y * 1.5, rt.z * 1.5, up.x * 1.5, up.y * 1.5, up.z * 1.5, 1, T.flare, blue[0], blue[1], blue[2], -2.4 * on);
      floor.ground(p.x + k * d * 1.9, y + 0.014, p.z - s * d * 1.9, yaw, 4.4, 3.4, 1, T.glow, blue[0], blue[1], blue[2], -0.6 * on);
      if (dist < 45) this.hold(v.x + k * d * 0.5, v.y + 0.5, v.z - s * d * 0.5, blue[0], blue[1], blue[2], 85 * on);
    }
  }
  private flare(air: Decals, at: THREE.Vector3, dir: THREE.Vector3, size: number, r: number, g: number, b: number, a: number, dist: number) {
    w.copy(eye).sub(at).normalize(); const face = w.dot(dir); if (face < 0.05) return; const q = size * (0.75 + dist * 0.018) * (0.4 + 0.6 * face);
    air.put(at.x + w.x * 0.12, at.y + w.y * 0.12, at.z + w.z * 0.12, rt.x * q, rt.y * q, rt.z * q, up.x * q, up.y * q, up.z * q, 1, T.flare, r, g, b, -a * face * face);
  }
}
const up2 = new THREE.Vector3();
