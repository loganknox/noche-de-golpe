// Car body against people on foot. Depends on shared/ only, so client prediction can import it as it is.
import { PLAYER, VEHICLES } from './constants.ts';
import type { VehicleType } from './types.ts';

export type Pose = { x: number; z: number; yaw: number; type: VehicleType };

/** Closest point of the body to a world point: distance to it and the outward normal. Negative distance = inside. */
export function bodyDistance(v: Pose, x: number, z: number): { d: number; nx: number; nz: number } {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), hw = VEHICLES[v.type].wid / 2, hl = VEHICLES[v.type].len / 2;
  const dx = x - v.x, dz = z - v.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
  let nx = lx - Math.max(-hw, Math.min(hw, lx)), nz = lz - Math.max(-hl, Math.min(hl, lz)), d = Math.hypot(nx, nz);
  if (d > 1e-6) { nx /= d; nz /= d; } else {
    const ex = hw - Math.abs(lx), ez = hl - Math.abs(lz);
    if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; d = -ex; } else { nx = 0; nz = Math.sign(lz) || 1; d = -ez; }
  }
  return { d, nx: nx * c + nz * s, nz: -nx * s + nz * c };
}

/**
 * Keeps somebody on foot out of a car body, in place. The client can call it
 * after stepPlayer with the cars it draws. Returns the outward normal when there was contact.
 */
export function pushOutOfVehicle(p: { x: number; y: number; z: number; vx: number; vz: number }, v: Pose): { nx: number; nz: number } | null {
  if (p.y >= VEHICLES[v.type].hgt) return null;
  const h = bodyDistance(v, p.x, p.z);
  if (h.d >= PLAYER.radius) return null;
  p.x += h.nx * (PLAYER.radius - h.d); p.z += h.nz * (PLAYER.radius - h.d);
  const vn = p.vx * h.nx + p.vz * h.nz;
  if (vn < 0) { p.vx -= vn * h.nx; p.vz -= vn * h.nz; }
  return h;
}
