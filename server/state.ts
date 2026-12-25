// Server-side entities. They extend the wire snapshots so shared physics can step them in place.
import { INTERP_MS, PLAYER, SIM_HZ, VEHICLES, WEAPONS, WEAPON_ORDER } from '../shared/constants.ts';
import { BTN, type InputCmd, type PlayerSnap, type Prompt, type Team, type VehicleSnap, type WeaponId } from '../shared/types.ts';
import { MAP, type Spot } from '../shared/map.ts';

export const HIST = 32; // ticks of position history, 533 ms, more than the rewind cap
export const MAX_REWIND_MS = 450;

export interface Player extends PlayerSnap {
  // --- input
  queue: InputCmd[]; lastSeq: number; ack: number; last: InputCmd;
  /** consecutive ticks without a command, and how many of them were filled in by repeating the last one */
  starve: number; debt: number; budget: number;
  // --- weapons
  ammo: Record<WeaponId, number>; reserve: Record<WeaponId, number>;
  nextShot: number; /** end of the last weapon change */ readyAt: number; reloadEnd: number; triggerAt: number;
  // --- interaction
  hold: { id: string; target: number; t: number } | null; prompt: Prompt | null;
  // --- life, all in game seconds
  wakeAt: number; downedBy: number; protectUntil: number; hurtAt: number; carHitAt: number; revivedAt: number;
  hist: Float32Array;
}
export interface Vehicle extends VehicleSnap {
  spawn: Spot; seats: number[]; awake: boolean;
  lastUsed: number; wreckAt: number; lastHitBy: number; crashAt: number;
  hist: Float32Array;
}

export const IDLE: Readonly<InputCmd> = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, b: 0 };
export const ANIM_BUTTONS = BTN.FIRE | BTN.AIM | BTN.SPRINT | BTN.INTERACT | BTN.RELOAD;

export function fullAmmo(p: Player) {
  for (const w of WEAPON_ORDER) { p.ammo[w] = WEAPONS[w].mag; p.reserve[w] = WEAPONS[w].reserve; }
}

export function createPlayer(id: number, name: string, team: Team, bot: boolean, variant: number): Player {
  return {
    id, name, team, bot, variant,
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true, pitch: 0,
    life: 'alive', hp: PLAYER.hp, weapon: 'pistol', bag: 0, veh: 0, seat: 0, b: 0, reloading: false,
    score: 0, kills: 0, arrests: 0, stolen: 0, ping: 0,
    queue: [], lastSeq: 0, ack: 0, last: { ...IDLE }, starve: 0, debt: 0, budget: 0,
    ammo: { pistol: 0, smg: 0, shotgun: 0 }, reserve: { pistol: 0, smg: 0, shotgun: 0 },
    nextShot: 0, readyAt: 0, reloadEnd: 0, triggerAt: -1, hold: null, prompt: null,
    wakeAt: 0, downedBy: 0, protectUntil: 0, hurtAt: -99, carHitAt: -99, revivedAt: -99,
    hist: new Float32Array(HIST * 3),
  };
}

export function createVehicles(): Vehicle[] {
  return MAP.vehicles.map((s, i) => ({
    id: i + 1, type: s.type, color: s.color, x: s.x, z: s.z, yaw: s.yaw, vx: 0, vz: 0, steer: 0,
    hp: VEHICLES[s.type].hp, siren: false, driver: 0, throttle: 0, brake: false,
    spawn: { x: s.x, z: s.z, yaw: s.yaw }, seats: new Array(VEHICLES[s.type].seats).fill(0), awake: false,
    lastUsed: 0, wreckAt: 0, lastHitBy: 0, crashAt: -9, hist: new Float32Array(HIST * 3),
  }));
}

/** Players store x,y,z and vehicles x,yaw,z. */
export function record(h: Float32Array, tick: number, a: number, b: number, c: number) {
  const i = (tick % HIST) * 3; h[i] = a; h[i + 1] = b; h[i + 2] = c;
}
export function fillHistory(h: Float32Array, a: number, b: number, c: number) {
  for (let t = 0; t < HIST; t++) record(h, t, a, b, c);
}
/** State `ms` ago, interpolated between ticks. `tick` is the last recorded one. */
export function rewind(h: Float32Array, tick: number, ms: number): [number, number, number] {
  const back = Math.min(HIST - 2, Math.max(0, ms * SIM_HZ / 1000)), n = Math.floor(back), f = back - n;
  const i = ((tick - n + HIST * 4) % HIST) * 3, j = ((tick - n - 1 + HIST * 4) % HIST) * 3;
  return [h[i] + (h[j] - h[i]) * f, h[i + 1] + (h[j + 1] - h[i + 1]) * f, h[i + 2] + (h[j + 2] - h[i + 2]) * f];
}
export const rewindMs = (p: Player) => (p.bot ? 0 : Math.min(MAX_REWIND_MS, INTERP_MS + p.ping));

export const other = (t: Team): Team => (t === 'robbers' ? 'cops' : 'robbers');
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
