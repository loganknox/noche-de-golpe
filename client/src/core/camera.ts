import * as THREE from 'three';
import { VEHICLES } from '../../../shared/constants.ts';
import { aimRig, carRig, type Colliders, type Vec3 } from '../../../shared/physics.ts';
import type { VehicleType } from '../../../shared/types.ts';
import { wrap } from './net.ts';
import type { Input } from './input.ts';

const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);

export class CameraRig {
  /** recoil added to the view, never to the aim sent to the server */
  private kick = 0;
  private shake = 0;
  private aim = 0;
  private back = 3.4;
  private y = 0;
  private fov = 66;
  private lastY = 0;
  /** blockers: distance to things that are not map boxes (cars), Infinity when clear */
  constructor(readonly cam: THREE.PerspectiveCamera, private col: Colliders, private blockers: (o: Vec3, d: Vec3) => number) {}
  addKick(v: number) { this.kick = Math.min(0.12, this.kick + v); }
  addShake(v: number) { this.shake = Math.min(1, this.shake + v); }

  private place(pivot: Vec3, dir: Vec3, want: number, dt: number, fov: number, solidCars: boolean) {
    const away: Vec3 = [-dir[0], -dir[1], -dir[2]];
    const free = Math.min(this.col.raycast(pivot, away, want + 0.3, b => b.tag === 'drill'), solidCars ? this.blockers(pivot, away) : Infinity) - 0.3;
    // in at once so walls never cover the view, out gently
    this.back = Math.min(damp(this.back, want, 7, dt), Math.max(0.15, free));
    const c = this.cam;
    c.position.set(pivot[0] - dir[0] * this.back, Math.max(0.35, pivot[1] - dir[1] * this.back), pivot[2] - dir[2] * this.back);
    this.fov = damp(this.fov, fov, 9, dt);
    if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); }
    this.kick = damp(this.kick, 0, 12, dt); this.shake = damp(this.shake, 0, 5, dt);
  }
  private orient(yaw: number, pitch: number, time: number) {
    const s = this.shake * this.shake * 0.05;
    this.cam.rotation.set(pitch + this.kick + Math.sin(time * 47) * s, yaw + Math.sin(time * 39 + 1) * s, Math.sin(time * 33 + 2) * s, 'YXZ');
  }

  onFoot(p: { x: number; y: number; z: number }, input: Input, aiming: boolean, sprint: boolean, low: boolean, dt: number, time: number) {
    // smooth kerbs and steps, follow jumps and teleports directly
    this.y = Math.abs(p.y - this.lastY) > 1.2 ? p.y : damp(this.y, p.y, 22, dt); this.lastY = p.y;
    this.aim = damp(this.aim, aiming ? 1 : 0, 13, dt);
    const base = { x: p.x, y: this.y - (low ? 0.9 : 0), z: p.z };
    const rig = aimRig(base, input.yaw, input.pitch), head: Vec3 = [p.x, rig.pivot[1], p.z];
    const sx = rig.pivot[0] - head[0], sz = rig.pivot[2] - head[2], sl = Math.hypot(sx, sz);
    const room = Math.min(sl, Math.max(0, this.col.raycast(head, [sx / sl, 0, sz / sl], sl + 0.25) - 0.25));
    rig.pivot[0] = head[0] + sx / sl * room; rig.pivot[2] = head[2] + sz / sl * room;
    this.place(rig.pivot, rig.dir, 3.3 - this.aim * 1.55, dt, 66 - this.aim * 17 + (sprint ? 5 : 0), true);
    this.orient(input.yaw, input.pitch, time);
  }
  inCar(v: { x: number; y: number; z: number; yaw: number; vx: number; vz: number }, type: VehicleType, input: Input, driver: boolean, aiming: boolean, dt: number, time: number) {
    const speed = Math.hypot(v.vx, v.vz), def = VEHICLES[type];
    if (driver && input.idleLook > 0.9) {
      const fwd = -Math.sin(v.yaw) * v.vx - Math.cos(v.yaw) * v.vz;
      const to = fwd < -3 ? v.yaw + Math.PI : v.yaw;
      input.yaw += wrap(to - input.yaw) * (1 - Math.exp(-dt * 3.4));
      input.pitch = damp(input.pitch, -0.16, 2.5, dt);
    }
    this.aim = damp(this.aim, aiming ? 1 : 0, 13, dt);
    this.y = damp(this.y, v.y, 10, dt); this.lastY = v.y;
    const rig = carRig({ x: v.x, y: this.y, z: v.z }, type, input.yaw, input.pitch);
    this.place(rig.pivot, rig.dir, def.len * 0.75 + 2.4 + speed * 0.045 - this.aim * 2.5, dt, 66 + Math.min(14, speed * 0.42) - this.aim * 14, false);
    this.orient(input.yaw, input.pitch, time);
  }
  /** slow drift over the crossing by the bank, kept inside the street so no tower blocks the view */
  menu(time: number) {
    const c = this.cam;
    c.position.set(26 + Math.sin(time * 0.09) * 3.5, 11 + Math.sin(time * 0.13) * 3, 41 + Math.sin(time * 0.07) * 7);
    c.lookAt(-7.5, 5.5, 8);
    if (c.fov !== 50) { c.fov = this.fov = 50; c.updateProjectionMatrix(); }
  }
}
