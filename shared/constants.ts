import type { Team, VehicleType, WeaponId } from './types.ts';

export const PORT = 8855;
export const SIM_HZ = 60;
export const SIM_DT = 1 / SIM_HZ;
export const SNAP_HZ = 20;
export const MAX_PLAYERS = 8;
/** remote entities are drawn this far in the past; the server rewinds shots by it plus latency */
export const INTERP_MS = 100;

export const ROUND = { prep: 8, live: 420, end: 12, goal: 400_000 };
export const DRILL_SECONDS = 35;
export const PILE_CASH = 50_000;
export const SHOP_CASH = [70_000, 40_000];
export const BAG_MAX = 100_000;
/** seconds of holding INTERACT */
export const HOLD = { drill: 2, sabotage: 3, grab: 1.6, smash: 2.5, deposit: 0.8, revive: 3, arrest: 2.2, pickup: 0.25 };
export const INTERACT_RANGE = 2.4;
export const ENTER_RANGE = 3.4;
export const RESPAWN = { cop: 7, robber: 9, jailed: 14 };
export const DOWNED_SECONDS = 22;
export const REGEN = { delay: 6, perSec: 9 };

export const PLAYER = {
  radius: 0.38, height: 1.8, eye: 1.62, step: 0.42, hp: 100,
  walk: 4.6, sprint: 7.4, aim: 2.8, downed: 0.8, accel: 55, air: 12, jump: 6.2, gravity: 19,
  /** speed factor lost with a full bag */
  bagSlow: 0.24,
};

export interface WeaponDef {
  name: string; dmg: number; /** rounds per second */ rate: number; mag: number; reserve: number; reload: number;
  pellets: number; /** radians */ spread: number; aimSpread: number; range: number; auto: boolean; recoil: number;
}
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: { name: 'Pistola', dmg: 24, rate: 5, mag: 14, reserve: 84, reload: 1.3, pellets: 1, spread: 0.022, aimSpread: 0.006, range: 90, auto: false, recoil: 0.016 },
  smg: { name: 'Subfusil', dmg: 14, rate: 12, mag: 32, reserve: 160, reload: 1.9, pellets: 1, spread: 0.042, aimSpread: 0.017, range: 75, auto: true, recoil: 0.01 },
  shotgun: { name: 'Escopeta', dmg: 11, rate: 1.25, mag: 6, reserve: 30, reload: 2.4, pellets: 9, spread: 0.075, aimSpread: 0.05, range: 34, auto: false, recoil: 0.045 },
};
export const WEAPON_ORDER: WeaponId[] = ['pistol', 'smg', 'shotgun'];
/** a weapon cannot fire this long after changing to it */
export const SWITCH_SECONDS = 0.25;
export const HEAD_MULT = 1.8;

export interface VehicleDef { len: number; wid: number; hgt: number; seats: number; hp: number; accel: number; max: number; reverse: number; grip: number; turn: number; mass: number }
export const VEHICLES: Record<VehicleType, VehicleDef> = {
  sedan: { len: 4.6, wid: 1.9, hgt: 1.45, seats: 4, hp: 420, accel: 12, max: 27, reverse: 9, grip: 6.5, turn: 2.3, mass: 1.3 },
  sport: { len: 4.4, wid: 1.95, hgt: 1.2, seats: 2, hp: 340, accel: 18, max: 36, reverse: 11, grip: 7.5, turn: 2.6, mass: 1.1 },
  van: { len: 5.6, wid: 2.15, hgt: 2.35, seats: 4, hp: 620, accel: 9, max: 23, reverse: 8, grip: 5.5, turn: 1.9, mass: 2 },
  police: { len: 4.8, wid: 1.95, hgt: 1.5, seats: 4, hp: 520, accel: 15, max: 31, reverse: 10, grip: 7, turn: 2.4, mass: 1.4 },
};
export const VEHICLE_COLORS = [0xb3121d, 0x12315f, 0xd9d9d4, 0x1a1a1d, 0xe08a12, 0x0f5c4a, 0x6b6f78, 0x5a1f6e];

/** HUD and team colours, one source of truth */
export const TEAM_COLOR: Record<Team, number> = { robbers: 0xffb02e, cops: 0x3d8bff };
