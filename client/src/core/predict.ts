// Client-side prediction of the local player, on foot or driving, with replay on every snapshot.
import { BAG_MAX } from '../../../shared/constants.ts';
import { pushOutOfVehicle } from '../../../shared/carBody.ts';
import { Colliders, stepPlayer, stepVehicle } from '../../../shared/physics.ts';
import type { DriveState, InputCmd, MoveState, PlayerSnap, VehicleSnap, VehicleType } from '../../../shared/types.ts';
import { wrap } from './net.ts';

const pick = (p: MoveState): MoveState => ({ x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, yaw: p.yaw, grounded: p.grounded });
const pickCar = (v: DriveState): DriveState => ({ x: v.x, z: v.z, yaw: v.yaw, vx: v.vx, vz: v.vz, steer: v.steer });

export class Predictor {
  foot: MoveState | null = null;
  car: DriveState | null = null;
  /** visual error left to blend out after a correction */
  err = { x: 0, y: 0, z: 0, yaw: 0 };
  /** speed of the last predicted hit against the world, cleared by the reader */
  impact = 0;
  corrections = 0;
  private pending: InputCmd[] = [];
  private carId = 0;
  private carType: VehicleType = 'sedan';
  private mods = { load: 0, downed: false, frozen: false };

  constructor(readonly col: Colliders, private cars: Map<number, VehicleSnap>) {}
  reset() { this.foot = this.car = null; this.pending = []; this.carId = 0; this.err = { x: 0, y: 0, z: 0, yaw: 0 }; }

  step(c: InputCmd) {
    this.pending.push(c); if (this.pending.length > 120) this.pending.shift();
    if (this.car) this.impact = Math.max(this.impact, stepVehicle(this.car, this.carType, c, this.col));
    else if (this.foot) this.walk(this.foot, c);
  }
  private walk(s: MoveState, c: InputCmd) {
    stepPlayer(s, c, this.col, this.mods);
    for (const v of this.cars.values()) if (Math.abs(v.x - s.x) < 4 && Math.abs(v.z - s.z) < 4) pushOutOfVehicle(s, v);
  }

  /** me and car come from the server; ack is the last command they include. */
  reconcile(me: PlayerSnap, car: VehicleSnap | null, ack: number) {
    while (this.pending.length && this.pending[0].seq <= ack) this.pending.shift();
    this.mods.load = me.bag / BAG_MAX; this.mods.downed = me.life === 'downed'; this.mods.frozen = me.life === 'dead' || me.life === 'jailed';
    const drives = car && me.veh === car.id && me.seat === 0 && me.life === 'alive';
    if (drives) {
      const s = pickCar(car), was = this.carId === car.id ? this.car : null;
      this.carType = car.type;
      for (const c of this.pending) stepVehicle(s, car.type, c, this.col);
      if (was) this.absorb(was.x - s.x, 0, was.z - s.z, wrap(was.yaw - s.yaw), 8);
      this.car = s; this.carId = car.id; this.foot = null;
    } else {
      const s = pick(me), was = this.foot;
      if (!me.veh) for (const c of this.pending) this.walk(s, c);
      if (was && !me.veh) this.absorb(was.x - s.x, was.y - s.y, was.z - s.z, 0, 4);
      else this.err.x = this.err.y = this.err.z = this.err.yaw = 0;
      this.foot = s; this.car = null; this.carId = 0;
    }
  }
  private absorb(x: number, y: number, z: number, yaw: number, limit: number) {
    const e = this.err, d = Math.hypot(x, y, z);
    if (d > 0.05) this.corrections++;
    e.x += x; e.y += y; e.z += z; e.yaw += yaw;
    if (Math.hypot(e.x, e.y, e.z) > limit) e.x = e.y = e.z = e.yaw = 0; // teleport
  }
  settle(dt: number) { const k = Math.exp(-dt * 11), e = this.err; e.x *= k; e.y *= k; e.z *= k; e.yaw *= k; }
}
