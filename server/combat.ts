// Weapons, damage and life states.
import { DOWNED_SECONDS, HEAD_MULT, PLAYER, REGEN, RESPAWN, SIM_DT, WEAPONS, WEAPON_ORDER, SWITCH_SECONDS } from '../shared/constants.ts';
import { MAP, inRect, HIDEOUT, groundHeight } from '../shared/map.ts';
import { aimRig, carRig, rayBox, rayVehicle, type Vec3 } from '../shared/physics.ts';
import { BTN } from '../shared/types.ts';
import type { Game } from './game.ts';
import { dist, fillHistory, fullAmmo, rewind, rewindMs, type Player, type Vehicle } from './state.ts';
import { damageVehicle, leave, seatAt, settle, vehicleTeam } from './vehicles.ts';

export const SPAWN_SHIELD = 2;
const CHEST = 1.38, BODY = 0.33, NECK = 1.45, HEAD_Y = 1.6, HEAD_R = 0.19;
/** network jitter can bring a well-timed click a few ticks early */
const TRIGGER_BUFFER = 0.06;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const along = (o: Vec3, d: Vec3, t: number): Vec3 => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const r2 = (v: Vec3): Vec3 => [Math.round(v[0] * 100) / 100, Math.round(v[1] * 100) / 100, Math.round(v[2] * 100) / 100];

/** Distance to a standing body and whether it was the head. */
export function rayPerson(o: Vec3, d: Vec3, x: number, y: number, z: number): { t: number; head: boolean } {
  const body = rayBox(o, d, { x0: x - BODY, x1: x + BODY, y0: y, y1: y + NECK, z0: z - BODY, z1: z + BODY });
  const c: Vec3 = [o[0] - x, o[1] - y - HEAD_Y, o[2] - z], b = c[0] * d[0] + c[1] * d[1] + c[2] * d[2];
  const q = b * b - (c[0] * c[0] + c[1] * c[1] + c[2] * c[2] - HEAD_R * HEAD_R);
  const head = q >= 0 && -b - Math.sqrt(q) > 0 ? -b - Math.sqrt(q) : Infinity;
  return head < body ? { t: head, head: true } : { t: body, head: false };
}

interface Target { p?: Player; v?: Vehicle; x: number; y: number; z: number; yaw: number }
/** Everything a shot by p can touch, where p saw it. Teammates and their cars are transparent. */
function targets(g: Game, p: Player, ms: number): Target[] {
  const out: Target[] = [];
  for (const q of g.players.values()) if (q.team !== p.team && q.life === 'alive' && !q.veh) {
    const [x, y, z] = rewind(q.hist, g.tick - 1, ms);
    out.push({ p: q, x, y, z, yaw: 0 });
  }
  for (const v of g.vehicles) {
    if (v.id === p.veh || vehicleTeam(g, v) === p.team) continue;
    const [x, yaw, z] = rewind(v.hist, g.tick - 1, ms);
    out.push({ v, x, y: 0, z, yaw });
  }
  return out;
}
function trace(g: Game, o: Vec3, d: Vec3, max: number, list: Target[], insideOk = false) {
  const inside = (b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }) => o[0] > b.x0 && o[0] < b.x1 && o[1] > b.y0 && o[1] < b.y1 && o[2] > b.z0 && o[2] < b.z1;
  let t = g.col.raycast(o, d, max, insideOk ? inside : undefined), hit: Target | null = null, head = false;
  const world = t < max;
  for (const e of list) {
    if (e.v) { const h = rayVehicle(o, d, { x: e.x, z: e.z, yaw: e.yaw, type: e.v.type }); if (h < t) { t = h; hit = e; head = false; } }
    else { const h = rayPerson(o, d, e.x, e.y, e.z); if (h.t < t) { t = h.t; hit = e; head = h.head; } }
  }
  return { t, hit, head, world };
}

export function shoot(g: Game, p: Player) {
  const w = WEAPONS[p.weapon], ms = rewindMs(p), list = targets(g, p, ms);
  let at = { x: p.x, y: p.y, z: p.z };
  const own = g.vehicle(p.veh);
  if (own) { const [x, , z] = rewind(own.hist, g.tick - 1, ms); at = { x, y: p.y, z }; } // passengers see their own car in the past too
  // the camera ray finds what the crosshair is on; the bullet then leaves from the chest, so corners block it
  const rig = own ? carRig(at, own.type, p.yaw, p.pitch) : aimRig(at, p.yaw, p.pitch), seen = trace(g, rig.pivot, rig.dir, w.range, list, true);
  const from: Vec3 = own ? rig.pivot : [at.x + Math.cos(p.yaw) * 0.18, at.y + CHEST, at.z - Math.sin(p.yaw) * 0.18];
  let aim = unit(sub(along(rig.pivot, rig.dir, Math.max(1.5, seen.t)), from));
  if (aim[0] * rig.dir[0] + aim[1] * rig.dir[1] + aim[2] * rig.dir[2] < 0.5) aim = rig.dir; // crosshair on something behind the muzzle
  const spread = p.b & BTN.AIM ? w.aimSpread : w.spread;
  const side = unit([-aim[2], 0, aim[0]]), up: Vec3 = [side[1] * aim[2] - side[2] * aim[1], side[2] * aim[0] - side[0] * aim[2], side[0] * aim[1] - side[1] * aim[0]];
  const ends: Vec3[] = [], hits: number[] = [], people = new Map<Player, number>(), cars = new Map<Vehicle, { dmg: number; at: Vec3 }>();
  for (let i = 0; i < w.pellets; i++) {
    const a = g.rand() * Math.PI * 2, r = Math.sqrt(g.rand()) * spread, u = Math.cos(a) * r, v = Math.sin(a) * r;
    const d = unit([aim[0] + side[0] * u + up[0] * v, aim[1] + side[1] * u + up[1] * v, aim[2] + side[2] * u + up[2] * v]);
    const h = trace(g, from, d, w.range, list), end = along(from, d, h.t);
    ends.push(r2(end)); hits.push(h.hit ? (h.hit.p ? 2 : 3) : h.world ? 1 : 0);
    if (h.hit?.p) people.set(h.hit.p, (people.get(h.hit.p) ?? 0) + w.dmg * (h.head ? HEAD_MULT : 1));
    if (h.hit?.v) { const c = cars.get(h.hit.v); cars.set(h.hit.v, { dmg: (c?.dmg ?? 0) + w.dmg, at: end }); }
  }
  g.emit({ e: 'shot', by: p.id, w: p.weapon, from: r2(from), ends, hits });
  g.onShot(p);
  for (const [q, dmg] of people) hurt(g, q, dmg, p.id);
  for (const [v, c] of cars) {
    // glass and doors stop part of the bullet; whoever sits closest to the hole takes the rest
    let near: Player | null = null, nd = 1.25;
    for (const id of v.seats) if (id) {
      const q = g.players.get(id)!, s = seatAt(v, q.seat), d = Math.hypot(s.x - c.at[0], s.z - c.at[2]);
      if (d < nd) { nd = d; near = q; }
    }
    if (near) hurt(g, near, c.dmg * (c.at[1] > 0.75 ? 0.45 : 0.2), p.id);
    damageVehicle(g, v, c.dmg * 0.6, p.id); // sheet metal is patient: a car under fire should still make it home
  }
}

/** Runs once per applied command. pressed = buttons that went down with it. */
export function handleWeapon(g: Game, p: Player, buttons: number, pressed: number) {
  const slot = pressed & BTN.SLOT1 ? 0 : pressed & BTN.SLOT2 ? 1 : pressed & BTN.SLOT3 ? 2 : -1;
  if (slot >= 0 && WEAPON_ORDER[slot] !== p.weapon) {
    p.weapon = WEAPON_ORDER[slot]; p.reloadEnd = 0; p.triggerAt = -1;
    p.readyAt = g.time + SWITCH_SECONDS; p.nextShot = Math.max(p.nextShot, p.readyAt);
  }
  if (p.veh && p.seat === 0) return;
  const w = WEAPONS[p.weapon];
  if (pressed & BTN.FIRE) p.triggerAt = Math.max(g.time, p.readyAt); // a click during the change fires when the weapon is up
  if (pressed & BTN.RELOAD || (buttons & BTN.FIRE && !p.ammo[p.weapon])) startReload(g, p);
  const wants = w.auto ? !!(buttons & BTN.FIRE) : p.triggerAt >= 0 && g.time - p.triggerAt <= TRIGGER_BUFFER;
  if (!wants || g.round.phase !== 'live' || p.reloadEnd || p.hold || g.time < p.nextShot || !p.ammo[p.weapon]) return;
  p.triggerAt = -1;
  p.nextShot = Math.max(p.nextShot, g.time - SIM_DT) + 1 / w.rate;
  p.ammo[p.weapon]--;
  p.protectUntil = 0;
  shoot(g, p);
}
function startReload(g: Game, p: Player) {
  if (p.reloadEnd || p.ammo[p.weapon] >= WEAPONS[p.weapon].mag || !p.reserve[p.weapon]) return;
  p.reloadEnd = g.time + WEAPONS[p.weapon].reload;
  g.emit({ e: 'reload', id: p.id });
}

export function hurt(g: Game, p: Player, amount: number, by: number) {
  if (p.life !== 'alive' || g.round.phase !== 'live' || g.time < p.protectUntil) return;
  const dmg = Math.min(p.hp, Math.max(1, Math.round(amount)));
  p.hp -= dmg; p.hurtAt = g.time;
  g.emit({ e: 'hurt', id: p.id, by, dmg, hp: p.hp });
  if (p.hp > 0) return;
  if (p.veh) leave(g, p, true);
  g.dropBag(p);
  p.hold = null; p.prompt = null; p.reloadEnd = 0; p.downedBy = by;
  const killer = g.players.get(by);
  if (killer && killer !== p) { killer.kills++; killer.score += 100; }
  if (p.team === 'robbers') {
    p.life = 'downed'; p.wakeAt = g.time + DOWNED_SECONDS;
    g.emit({ e: 'down', id: p.id, by });
  } else die(g, p, by);
}
function die(g: Game, p: Player, by: number) {
  p.life = 'dead'; p.wakeAt = g.time + (p.team === 'cops' ? RESPAWN.cop : RESPAWN.robber); p.vx = p.vz = 0;
  g.emit({ e: 'kill', id: p.id, by });
}
export function arrest(g: Game, p: Player, cop: Player) {
  p.life = 'jailed'; p.wakeAt = g.time + RESPAWN.jailed; p.vx = p.vz = 0;
  cop.arrests++; cop.score += 200;
  g.emit({ e: 'arrest', id: p.id, by: cop.id });
}
export function revive(g: Game, p: Player, by: Player) {
  p.life = 'alive'; p.hp = 45; p.wakeAt = 0; p.hurtAt = g.time; p.protectUntil = g.time + 1; p.revivedAt = g.time;
  by.score += 100;
  g.emit({ e: 'revive', id: p.id, by: by.id });
}

/** Puts a player at the team spawn that is farthest from trouble. */
export function spawn(g: Game, p: Player) {
  let best = MAP.spawns[p.team][0], bs = -Infinity;
  for (const s of MAP.spawns[p.team]) {
    let score = g.rand();
    for (const q of g.players.values()) if (q !== p && q.life === 'alive' && !q.veh) {
      if (q.team === p.team) score -= dist(q, s) < 1.2 ? 50 : 0;
      else score += Math.min(0, dist(q, s) - 25);
    }
    if (score > bs) { bs = score; best = s; }
  }
  Object.assign(p, { x: best.x, z: best.z, y: groundHeight(best.x, best.z), vx: 0, vy: 0, vz: 0, yaw: best.yaw, pitch: 0, grounded: true,
    life: 'alive', hp: PLAYER.hp, bag: 0, veh: 0, seat: 0, weapon: 'pistol', reloadEnd: 0, reloading: false, triggerAt: -1, nextShot: 0,
    hold: null, prompt: null, wakeAt: 0, downedBy: 0, protectUntil: g.time + SPAWN_SHIELD, hurtAt: -99 });
  fullAmmo(p);
  settle(g, p);
  fillHistory(p.hist, p.x, p.y, p.z);
  g.emit({ e: 'spawn', id: p.id });
}

/** Timers of one player: reload, regeneration, bleeding out, respawn. */
export function stepLife(g: Game, p: Player) {
  if (p.reloadEnd && g.time >= p.reloadEnd) {
    const n = Math.min(WEAPONS[p.weapon].mag - p.ammo[p.weapon], p.reserve[p.weapon]);
    p.ammo[p.weapon] += n; p.reserve[p.weapon] -= n; p.reloadEnd = 0;
  }
  p.reloading = p.reloadEnd > 0;
  if (p.life === 'alive') {
    if (p.hp < PLAYER.hp && g.time - p.hurtAt > REGEN.delay) p.hp = Math.min(PLAYER.hp, p.hp + REGEN.perSec * SIM_DT);
    // spare ammo at home, or a long life ends up unarmed
    if (g.tick % 30 === 0 && atHome(p)) for (const w of WEAPON_ORDER) p.reserve[w] = WEAPONS[w].reserve;
    return;
  }
  if (g.round.phase !== 'live') return;
  if (p.life === 'downed') {
    const helped = [...g.players.values()].some(q => q.hold?.id === 'revive' && q.hold.target === p.id);
    if (helped) p.wakeAt += SIM_DT; // nobody dies in the medic's hands
    if (g.time >= p.wakeAt) die(g, p, p.downedBy);
  } else if (g.time >= p.wakeAt) spawn(g, p);
}
const atHome = (p: Player) => p.team === 'robbers' ? inRect(HIDEOUT, p.x, p.z) : Math.abs(p.x + 96) < 17 && Math.abs(p.z + 96) < 22;
