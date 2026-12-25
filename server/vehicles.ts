// Cars: seats, driving, collisions, explosions and returning to their spawn.
import { ENTER_RANGE, PLAYER, VEHICLES } from '../shared/constants.ts';
import { groundHeight } from '../shared/map.ts';
import { stepPlayer, stepVehicle, type Vec3 } from '../shared/physics.ts';
import { BTN, type InputCmd } from '../shared/types.ts';
import { bodyDistance, pushOutOfVehicle, type Pose } from '../shared/carBody.ts';
import { hurt } from './combat.ts';
import type { Game } from './game.ts';
import { dist, fillHistory, IDLE, type Player, type Vehicle } from './state.ts';

export const WRECK_SECONDS = 20, ABANDON_SECONDS = 60, BOOM_RADIUS = 7;

export const speedOf = (v: { vx: number; vz: number }) => Math.hypot(v.vx, v.vz);

/** Seat centre in world space. Seat 0 is front left. */
export function seatAt(v: Pose, seat: number): { x: number; z: number } {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), lx = seat % 2 ? 0.42 : -0.42, lz = seat < 2 ? -0.1 : 0.85;
  return { x: v.x + lx * c + lz * s, z: v.z - lx * s + lz * c };
}

export function vehicleTeam(g: Game, v: Vehicle) {
  for (const id of v.seats) if (id) return g.players.get(id)!.team;
  return null;
}
export function findVehicle(g: Game, p: Player): Vehicle | null {
  let best: Vehicle | null = null, bd = ENTER_RANGE;
  for (const v of g.vehicles) {
    if (v.hp <= 0 || Math.abs(v.x - p.x) > 8 || Math.abs(v.z - p.z) > 8) continue;
    const d = bodyDistance(v, p.x, p.z).d;
    if (d >= bd || !v.seats.includes(0) || speedOf(v) > 9) continue;
    const t = vehicleTeam(g, v);
    if (t && t !== p.team) continue;
    if (g.col.raycast([p.x, p.y + 1, p.z], norm(v.x - p.x, 0, v.z - p.z), dist(p, v)) < dist(p, v) - 0.05) continue;
    best = v; bd = d;
  }
  return best;
}
const norm = (x: number, y: number, z: number): Vec3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

export function enter(g: Game, p: Player, v: Vehicle) {
  const seat = v.seats.indexOf(0);
  if (seat < 0) return;
  v.seats[seat] = p.id; p.veh = v.id; p.seat = seat; v.lastUsed = g.time; v.awake = true;
  if (seat === 0) { v.driver = p.id; if (v.type === 'police') v.siren = g.round.alarm && p.team === 'cops'; }
  p.reloadEnd = 0; p.reloading = false; p.hold = null;
  ride(p, v);
}
/** A seated player is wherever the car is. */
export function ride(p: Player, v: Vehicle) { p.x = v.x; p.z = v.z; p.y = groundHeight(v.x, v.z); p.vx = v.vx; p.vz = v.vz; p.vy = 0; p.grounded = true; }

const free = (g: Game, x: number, z: number, from: Vehicle) => {
  if (g.col.near(x, z, PLAYER.radius + 0.05).some(b => b.y0 < PLAYER.height && b.y1 > PLAYER.step
    && Math.hypot(x - Math.max(b.x0, Math.min(x, b.x1)), z - Math.max(b.z0, Math.min(z, b.z1))) < PLAYER.radius + 0.02)) return false;
  if (g.vehicles.some(v => Math.abs(v.x - x) < 5 && Math.abs(v.z - z) < 5 && bodyDistance(v, x, z).d < PLAYER.radius)) return false;
  const d = Math.hypot(x - from.x, z - from.z); // no wall between the seat and the pavement
  return g.col.raycast([from.x, 1, from.z], norm(x - from.x, 0, z - from.z), d) >= d - 0.05;
};
function exitSpot(g: Game, p: Player, v: Vehicle): { x: number; z: number } | null {
  const def = VEHICLES[v.type], c = Math.cos(v.yaw), s = Math.sin(v.yaw), own = p.seat % 2 ? 1 : -1;
  const side = def.wid / 2 + 0.6, end = def.len / 2 + 0.6;
  const spots: [number, number][] = [];
  for (const lz of [p.seat < 2 ? -0.1 : 0.9, 1.4, -1.4]) spots.push([own * side, lz], [-own * side, lz]);
  spots.push([0, end], [0, -end], [own * (side + 1), 0], [-own * (side + 1), 0], [0, end + 1.2], [0, -end - 1.2]);
  for (const [lx, lz] of spots) {
    const x = v.x + lx * c + lz * s, z = v.z - lx * s + lz * c;
    if (free(g, x, z, v)) return { x, z };
  }
  return null;
}
/** forced = the car blew up or the occupant fell; then there is always a way out. */
export function leave(g: Game, p: Player, forced = false): boolean {
  const v = g.vehicle(p.veh);
  if (!v) { p.veh = 0; return true; }
  const spot = exitSpot(g, p, v) ?? (forced ? { x: v.x, z: v.z } : null);
  if (!spot) return false;
  v.seats[p.seat] = 0; v.lastUsed = g.time;
  if (p.seat === 0) { v.driver = 0; v.throttle = 0; v.brake = false; }
  p.veh = 0; p.seat = 0;
  p.x = spot.x; p.z = spot.z; p.y = groundHeight(spot.x, spot.z); p.vx = v.vx * 0.4; p.vz = v.vz * 0.4; p.vy = 0; p.grounded = true;
  fillHistory(p.hist, p.x, p.y, p.z);
  return true;
}

export function drive(g: Game, v: Vehicle, c: InputCmd | null) {
  const hit = stepVehicle(v, v.type, c, g.col);
  v.throttle = c ? c.mz : 0;
  const vf = -Math.sin(v.yaw) * v.vx - Math.cos(v.yaw) * v.vz;
  v.brake = !!c && (!!(c.b & BTN.JUMP) || (c.mz < -0.1 && vf > 0.6));
  v.awake = true;
  if (hit > 3.5) crash(g, v, hit);
}
function crash(g: Game, v: Vehicle, force: number) {
  if (g.time - v.crashAt < 0.3) return;
  v.crashAt = g.time;
  g.emit({ e: 'crash', veh: v.id, force: Math.round(force * 10) / 10 });
  // a crash batters the car but only bullets and blasts finish it
  if (v.hp > 0 && g.round.phase === 'live') v.hp = Math.max(Math.min(v.hp, 60), v.hp - Math.max(0, force - 7) * 6);
}
export function damageVehicle(g: Game, v: Vehicle, dmg: number, by: number) {
  if (v.hp <= 0 || g.round.phase !== 'live') return;
  v.hp -= dmg; v.lastHitBy = by;
  if (v.hp > 0) return;
  v.hp = 0; v.siren = false; v.wreckAt = g.time; v.vx *= 0.3; v.vz *= 0.3; v.awake = true;
  g.emit({ e: 'boom', veh: v.id, x: v.x, z: v.z });
  const attacker = g.players.get(by);
  const immune = (p: Player) => !!attacker && attacker.team === p.team && attacker !== p;
  for (const id of [...v.seats]) if (id) {
    const p = g.players.get(id)!;
    leave(g, p, true);
    if (!immune(p)) hurt(g, p, 60, by);
  }
  for (const p of g.players.values()) {
    const d = dist(p, v);
    if (p.veh || p.life !== 'alive' || d > BOOM_RADIUS || immune(p)) continue;
    if (g.col.raycast([v.x, 1.2, v.z], norm(p.x - v.x, 0, p.z - v.z), d) >= d - 0.4) hurt(g, p, 120 * (1 - d / BOOM_RADIUS), by);
  }
  for (const o of g.vehicles) if (o !== v && dist(o, v) < BOOM_RADIUS) damageVehicle(g, o, 150 * (1 - dist(o, v) / BOOM_RADIUS), by);
}

function collide(g: Game, a: Vehicle, b: Vehicle) {
  const da = VEHICLES[a.type], db = VEHICLES[b.type];
  if (Math.hypot(a.x - b.x, a.z - b.z) > (da.len + db.len) / 2) return;
  // each body is three circles along its axis, as in stepVehicle
  const ra = da.wid / 2, rb = db.wid / 2, la = da.len / 2 - ra, lb = db.len / 2 - rb;
  let deep = 0, nx = 0, nz = 0, oa = 0, ob = 0;
  for (const i of [la, 0, -la]) for (const j of [lb, 0, -lb]) {
    const dx = b.x - Math.sin(b.yaw) * j - a.x + Math.sin(a.yaw) * i, dz = b.z - Math.cos(b.yaw) * j - a.z + Math.cos(a.yaw) * i;
    const d = Math.hypot(dx, dz), o = ra + rb - d;
    if (o > deep) { deep = o; nx = d > 1e-6 ? dx / d : 1; nz = d > 1e-6 ? dz / d : 0; oa = i; ob = j; }
  }
  if (deep <= 0) return;
  const total = da.mass + db.mass, pa = deep * db.mass / total, pb = deep * da.mass / total;
  a.x -= nx * pa; a.z -= nz * pa; b.x += nx * pb; b.z += nz * pb;
  // an off-centre shove also turns the body
  const twist = (v: Vehicle, o: number, px: number, pz: number) => { if (o) v.yaw += Math.max(-0.06, Math.min(0.06, 0.7 * (px * -Math.cos(v.yaw) + pz * Math.sin(v.yaw)) / o)); };
  twist(a, oa, -nx * pa, -nz * pa); twist(b, ob, nx * pb, nz * pb);
  a.awake = b.awake = true;
  const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (vn <= 0) return;
  const j = 1.25 * vn / (1 / da.mass + 1 / db.mass);
  a.vx -= nx * j / da.mass; a.vz -= nz * j / da.mass; b.vx += nx * j / db.mass; b.vz += nz * j / db.mass;
  if (vn > 3.5) { crash(g, a, vn); crash(g, b, vn * 0.8); }
}

function touchPeople(g: Game, v: Vehicle) {
  const sp = speedOf(v);
  for (const p of g.players.values()) {
    if (p.veh || (p.life !== 'alive' && p.life !== 'downed') || Math.abs(p.x - v.x) > 4 || Math.abs(p.z - v.z) > 4) continue;
    const n = pushOutOfVehicle(p, v);
    if (!n || sp < 5) continue;
    const vn = v.vx * n.nx + v.vz * n.nz;
    if (vn < 5 || g.time - p.carHitAt < 0.7) continue;
    p.carHitAt = g.time;
    p.vx = v.vx * 0.8 + n.nx * 2; p.vz = v.vz * 0.8 + n.nz * 2; p.vy = 3; p.grounded = false;
    const driver = g.players.get(v.driver);
    if (p.life === 'alive' && driver && driver.team !== p.team) hurt(g, p, (vn - 4) * 7, driver.id);
  }
}

export function resetVehicle(g: Game, v: Vehicle) {
  Object.assign(v, { x: v.spawn.x, z: v.spawn.z, yaw: v.spawn.yaw, vx: 0, vz: 0, steer: 0, hp: VEHICLES[v.type].hp, siren: false, driver: 0,
    throttle: 0, brake: false, awake: false, lastUsed: g.time, wreckAt: 0, lastHitBy: 0 });
  v.seats.fill(0);
  fillHistory(v.hist, v.x, v.yaw, v.z);
}
const spawnFree = (g: Game, v: Vehicle) => !g.vehicles.some(o => o !== v && dist(o, v.spawn) < 5) && ![...g.players.values()].some(p => dist(p, v.spawn) < 3.5);

export function stepVehicles(g: Game) {
  for (const v of g.vehicles) {
    if (!v.driver && v.awake) { drive(g, v, null); if (speedOf(v) < 0.02) { v.vx = v.vz = 0; v.awake = false; } }
    if (v.hp <= 0) { if (g.time - v.wreckAt > WRECK_SECONDS && spawnFree(g, v)) resetVehicle(g, v); }
    else if (v.seats.some(Boolean)) v.lastUsed = g.time;
    else if (g.tick % 60 === v.id % 60 && g.time - v.lastUsed > ABANDON_SECONDS && dist(v, v.spawn) > 8
      && ![...g.players.values()].some(p => p.life !== 'dead' && p.life !== 'jailed' && dist(p, v) < 30) && spawnFree(g, v)) resetVehicle(g, v);
  }
  for (let i = 0; i < g.vehicles.length; i++) for (let j = 0; j < i; j++) {
    const a = g.vehicles[i], b = g.vehicles[j];
    if ((a.awake || b.awake) && Math.abs(a.x - b.x) < 6 && Math.abs(a.z - b.z) < 6) collide(g, a, b);
  }
  for (const v of g.vehicles) {
    touchPeople(g, v);
    for (const id of v.seats) if (id) ride(g.players.get(id)!, v);
  }
}
/** Lets a freshly placed body settle out of any wall it overlaps. */
export const settle = (g: Game, p: Player) => stepPlayer(p, { ...IDLE, yaw: p.yaw }, g.col, { load: 0, downed: false, frozen: true });
