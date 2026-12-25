// Movement, driving and ray tests. The server and the client's prediction run this same code.
import { PLAYER, SIM_DT, VEHICLES } from './constants.ts';
import { MAP, groundHeight, type Box } from './map.ts';
import { BTN, type DriveState, type InputCmd, type MoveState, type VehicleType } from './types.ts';

export type Vec3 = [number, number, number];
const CELL = 8, OFF = 512;
const key = (cx: number, cz: number) => (cx + OFF) * 4096 + cz + OFF;

export class Colliders {
  private grid = new Map<number, Box[]>();
  vaultOpen = false;
  drillOn = false;
  constructor(readonly boxes: Box[] = MAP.boxes) {
    for (const b of boxes)
      for (let cx = Math.floor(b.x0 / CELL); cx <= Math.floor(b.x1 / CELL); cx++)
        for (let cz = Math.floor(b.z0 / CELL); cz <= Math.floor(b.z1 / CELL); cz++) {
          const k = key(cx, cz), l = this.grid.get(k);
          if (l) l.push(b); else this.grid.set(k, [b]);
        }
  }
  solid(b: Box) { return b.tag === 'vault' ? !this.vaultOpen : b.tag === 'drill' ? this.drillOn && !this.vaultOpen : true; }
  near(x: number, z: number, r: number, out: Box[] = []): Box[] {
    out.length = 0;
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
        const l = this.grid.get(key(cx, cz));
        if (l) for (const b of l) if (this.solid(b) && !out.includes(b)) out.push(b);
      }
    return out;
  }
  /** Distance to the first box or the ground, or max. dir must be normalised. */
  raycast(o: Vec3, d: Vec3, max: number, skip?: (b: Box) => boolean): number {
    let best = max;
    if (d[1] < -1e-6) best = Math.min(best, -o[1] / d[1]);
    // walk the grid cells the ray crosses
    let cx = Math.floor(o[0] / CELL), cz = Math.floor(o[2] / CELL);
    const sx = d[0] > 0 ? 1 : -1, sz = d[2] > 0 ? 1 : -1;
    const dx = Math.abs(CELL / (d[0] || 1e-9)), dz = Math.abs(CELL / (d[2] || 1e-9));
    let tx = ((d[0] > 0 ? cx + 1 : cx) * CELL - o[0]) / (d[0] || 1e-9), tz = ((d[2] > 0 ? cz + 1 : cz) * CELL - o[2]) / (d[2] || 1e-9);
    if (tx < 0) tx = Infinity; if (tz < 0) tz = Infinity;
    for (let t = 0, n = 0; t <= best && n < 200; n++) {
      const l = this.grid.get(key(cx, cz));
      if (l) for (const b of l) if (this.solid(b) && !skip?.(b)) { const h = rayBox(o, d, b); if (h < best) best = h; }
      if (tx < tz) { t = tx; tx += dx; cx += sx; } else { t = tz; tz += dz; cz += sz; }
    }
    return Math.max(0, best);
  }
}

export function rayBox(o: Vec3, d: Vec3, b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }): number {
  let lo = 0, hi = Infinity;
  const lo3 = [b.x0, b.y0, b.z0], hi3 = [b.x1, b.y1, b.z1];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo3[a] || o[a] > hi3[a]) return Infinity; continue; }
    let t0 = (lo3[a] - o[a]) / d[a], t1 = (hi3[a] - o[a]) / d[a];
    if (t0 > t1) [t0, t1] = [t1, t0];
    if (t0 > lo) lo = t0; if (t1 < hi) hi = t1;
    if (lo > hi) return Infinity;
  }
  return lo;
}
/** Ray against a vehicle's oriented box. */
export function rayVehicle(o: Vec3, d: Vec3, v: { x: number; z: number; yaw: number; type: VehicleType }): number {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), def = VEHICLES[v.type], ox = o[0] - v.x, oz = o[2] - v.z;
  // into the vehicle frame, where -z is forward
  return rayBox([ox * c - oz * s, o[1], ox * s + oz * c], [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c],
    { x0: -def.wid / 2, x1: def.wid / 2, y0: 0.15, y1: def.hgt, z0: -def.len / 2, z1: def.len / 2 });
}

export const lookDir = (yaw: number, pitch: number): Vec3 => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

/**
 * Over-the-shoulder rig. The aim ray starts at `pivot` and follows `dir`; the camera sits `back` metres behind it on the
 * same line, so shortening `back` against a wall never moves the aim point. The server uses the same ray for shots.
 */
export function aimRig(p: { x: number; y: number; z: number }, yaw: number, pitch: number, side = 0.55) {
  return { pivot: [p.x + Math.cos(yaw) * side, p.y + PLAYER.eye + 0.08, p.z - Math.sin(yaw) * side] as Vec3, dir: lookDir(yaw, pitch) };
}

const tmp: Box[] = [];
const approach = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

export interface MoveMods { /** 0..1 fraction of a full bag */ load: number; downed: boolean; frozen: boolean }

/** Advances a player on foot by one SIM_DT, in place. */
export function stepPlayer(s: MoveState, c: InputCmd, col: Colliders, m: MoveMods, dt = SIM_DT) {
  s.yaw = c.yaw;
  let mx = m.frozen ? 0 : Math.max(-1, Math.min(1, c.mx)), mz = m.frozen ? 0 : Math.max(-1, Math.min(1, c.mz));
  const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
  let speed: number = c.b & BTN.AIM ? PLAYER.aim : c.b & BTN.SPRINT && mz > 0.3 ? PLAYER.sprint : PLAYER.walk;
  speed *= 1 - PLAYER.bagSlow * m.load;
  if (m.downed) speed = PLAYER.downed;
  const sn = Math.sin(c.yaw), cs = Math.cos(c.yaw);
  const wx = (mx * cs - mz * sn) * speed, wz = (-mx * sn - mz * cs) * speed;
  const ddx = wx - s.vx, ddz = wz - s.vz, dl = Math.hypot(ddx, ddz), a = (s.grounded ? PLAYER.accel : PLAYER.air) * dt;
  const k = dl > a ? a / dl : 1;
  s.vx += ddx * k; s.vz += ddz * k;
  if (s.grounded && c.b & BTN.JUMP && !m.downed && !m.frozen) { s.vy = PLAYER.jump; s.grounded = false; }
  s.vy -= PLAYER.gravity * dt;
  s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;

  const r = PLAYER.radius;
  col.near(s.x, s.z, r + 0.5, tmp);
  let floor = groundHeight(s.x, s.z);
  for (const b of tmp) {
    if (b.y1 <= s.y + PLAYER.step) { // low enough to stand on
      if (s.x > b.x0 - r * 0.6 && s.x < b.x1 + r * 0.6 && s.z > b.z0 - r * 0.6 && s.z < b.z1 + r * 0.6) floor = Math.max(floor, b.y1);
      continue;
    }
    if (b.y0 >= s.y + PLAYER.height) continue;
    pushOut(s, b, r);
  }
  if (s.y <= floor || (s.grounded && s.y - floor < PLAYER.step && s.vy <= 0)) { s.y = floor; s.vy = 0; s.grounded = true; } else s.grounded = false;
}

/** Moves a circle out of a box and removes the velocity that goes into it. Returns the speed removed. */
function pushOut(s: { x: number; z: number; vx: number; vz: number }, b: Box, r: number, ox = 0, oz = 0, bounce = 0): number {
  const px = s.x + ox, pz = s.z + oz;
  const qx = Math.max(b.x0, Math.min(px, b.x1)), qz = Math.max(b.z0, Math.min(pz, b.z1));
  let nx = px - qx, nz = pz - qz, d = Math.hypot(nx, nz), push: number;
  if (d >= r) return 0;
  if (d > 1e-6) { nx /= d; nz /= d; push = r - d; }
  else { // centre is inside: leave by the closest side
    const e = [px - b.x0, b.x1 - px, pz - b.z0, b.z1 - pz], i = e.indexOf(Math.min(...e));
    nx = i === 0 ? -1 : i === 1 ? 1 : 0; nz = i === 2 ? -1 : i === 3 ? 1 : 0; push = e[i] + r;
  }
  s.x += nx * push; s.z += nz * push;
  const vn = s.vx * nx + s.vz * nz;
  if (vn < 0) { s.vx -= vn * nx * (1 + bounce); s.vz -= vn * nz * (1 + bounce); return -vn; }
  return 0;
}

/** Advances a vehicle by one SIM_DT, in place. c is null when nobody drives. Returns the impact speed against the world. */
export function stepVehicle(s: DriveState, type: VehicleType, c: InputCmd | null, col: Colliders, dt = SIM_DT): number {
  const def = VEHICLES[type];
  const throttle = c ? Math.max(-1, Math.min(1, c.mz)) : 0, steerTo = c ? Math.max(-1, Math.min(1, c.mx)) : 0, hand = !!c && !!(c.b & BTN.JUMP);
  let fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), rx = -fz, rz = fx;
  let vf = s.vx * fx + s.vz * fz, vr = s.vx * rx + s.vz * rz;
  s.steer = approach(s.steer, steerTo, dt * (steerTo === 0 ? 5 : 3.6));

  if (throttle > 0) vf += (vf < -0.5 ? def.accel * 2 : def.accel * Math.max(0, 1 - vf / def.max)) * throttle * dt;
  else if (throttle < 0) vf += (vf > 0.5 ? def.accel * 2.2 : def.accel * 0.7 * Math.max(0, 1 + vf / def.reverse)) * throttle * dt;
  const drag = (c ? (throttle === 0 ? 2.6 : 0) : 7) + (hand ? 9 : 0);
  vf = approach(vf, 0, drag * dt);
  // turning follows speed: none when parked, less sharp at top speed
  const sp = Math.abs(vf), bite = Math.min(1, sp / 6) * (1 - 0.45 * Math.min(1, sp / def.max));
  s.yaw -= s.steer * def.turn * bite * (hand ? 1.35 : 1) * Math.sign(vf || 1) * dt;
  // keep the sideways slip in the world frame and let the tyres eat it
  const ox = rx, oz = rz;
  fx = -Math.sin(s.yaw); fz = -Math.cos(s.yaw); rx = -fz; rz = fx;
  const wx = s.vx - (s.vx * ox + s.vz * oz) * ox + vr * ox, wz = s.vz - (s.vx * ox + s.vz * oz) * oz + vr * oz;
  vr = wx * rx + wz * rz;
  vr *= Math.exp(-def.grip * (hand ? 0.22 : 1) * dt);
  s.vx = fx * vf + rx * vr; s.vz = fz * vf + rz * vr;
  s.x += s.vx * dt; s.z += s.vz * dt;

  const r = def.wid / 2, reach = def.len / 2 - r;
  let hit = 0;
  col.near(s.x, s.z, def.len / 2 + 0.6, tmp);
  for (const b of tmp) {
    if (b.y0 > def.hgt || b.y1 < 0.45) continue;
    for (const o of [reach, 0, -reach]) hit = Math.max(hit, pushOut(s, b, r, fx * o, fz * o, 0.25));
  }
  return hit;
}
/** Aim ray for someone sitting in a car: from above the roof, same contract as aimRig. */
export function carRig(v: { x: number; y: number; z: number }, type: VehicleType, yaw: number, pitch: number) {
  return { pivot: [v.x, v.y + VEHICLES[type].hgt + 0.55, v.z] as Vec3, dir: lookDir(yaw, pitch) };
}
