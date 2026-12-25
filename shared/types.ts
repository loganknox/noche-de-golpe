// Wire protocol and shared state. Used by server and client: keep it dependency-free.
export type Team = 'robbers' | 'cops';
export type WeaponId = 'pistol' | 'smg' | 'shotgun';
export type VehicleType = 'sedan' | 'sport' | 'van' | 'police';
/** downed = robber on the ground, can be revived by a robber or arrested by a cop. jailed/dead = waiting to respawn. */
export type LifeState = 'alive' | 'downed' | 'jailed' | 'dead';
export type Phase = 'prep' | 'live' | 'end';

export const BTN = {
  JUMP: 1, SPRINT: 2, FIRE: 4, AIM: 8, INTERACT: 16, RELOAD: 32, ENTER: 64, HORN: 128,
  SLOT1: 256, SLOT2: 512, SLOT3: 1024, DROP: 2048,
} as const;

/** One fixed simulation step (SIM_DT). mx: right +, mz: forward +. In a vehicle mx steers, mz is throttle, JUMP is the handbrake. */
export interface InputCmd { seq: number; mx: number; mz: number; yaw: number; pitch: number; b: number }

/** The part of a player that movement prediction needs. */
export interface MoveState { x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; grounded: boolean }
/** The part of a vehicle that driving prediction needs. Vehicles stay on the ground plane. */
export interface DriveState { x: number; z: number; yaw: number; vx: number; vz: number; steer: number }

export interface PlayerSnap extends MoveState {
  id: number; name: string; team: Team; bot: boolean; variant: number;
  pitch: number; life: LifeState; hp: number; weapon: WeaponId;
  /** cash carried, in dollars */
  bag: number;
  /** vehicle id or 0; seat 0 is the driver */
  veh: number; seat: number;
  /** held buttons that remote animation needs (FIRE, AIM, SPRINT, INTERACT, RELOAD) */
  b: number;
  reloading: boolean;
  score: number; kills: number; arrests: number; stolen: number; ping: number;
}
export interface VehicleSnap extends DriveState {
  id: number; type: VehicleType; color: number; hp: number; siren: boolean; driver: number;
  throttle: number; brake: boolean;
}
export interface BagSnap { id: number; x: number; y: number; z: number; amount: number }

export type PromptId = 'drill' | 'sabotage' | 'grab' | 'smash' | 'deposit' | 'revive' | 'arrest' | 'enter' | 'exit' | 'pickup';
export interface Prompt { id: PromptId; progress: number }

/** Only for the receiving player. */
export interface YouSnap {
  id: number;
  /** last input seq the server applied, for reconciliation */
  ack: number;
  ammo: Record<WeaponId, number>; reserve: Record<WeaponId, number>;
  /** seconds; 0 when alive */
  respawnIn: number;
  prompt: Prompt | null;
}
export interface RoundSnap {
  n: number; phase: Phase;
  /** seconds left in the phase */
  time: number;
  delivered: number; goal: number;
  drill: { placed: boolean; progress: number };
  vaultOpen: boolean;
  /** dollars left in each vault pile, same order as MAP.piles */
  piles: number[];
  /** dollars left in each shop, same order as MAP.shops */
  shops: number[];
  alarm: boolean;
  bags: BagSnap[];
  winner: Team | null;
}

export type GameEvent =
  /** ends: one endpoint per pellet. hit per pellet: 0 nothing, 1 world, 2 player, 3 vehicle */
  | { e: 'shot'; by: number; w: WeaponId; from: [number, number, number]; ends: [number, number, number][]; hits: number[] }
  | { e: 'hurt'; id: number; by: number; dmg: number; hp: number }
  | { e: 'down'; id: number; by: number }
  | { e: 'kill'; id: number; by: number }
  | { e: 'arrest'; id: number; by: number }
  | { e: 'revive'; id: number; by: number }
  | { e: 'spawn'; id: number }
  | { e: 'alarm' }
  | { e: 'drillOn' } | { e: 'drillOff'; by: number } | { e: 'vaultOpen' }
  | { e: 'smash'; shop: number; by: number }
  | { e: 'grab'; by: number; amount: number }
  | { e: 'deposit'; by: number; amount: number }
  | { e: 'recover'; by: number; amount: number }
  | { e: 'crash'; veh: number; force: number }
  | { e: 'boom'; veh: number; x: number; z: number }
  | { e: 'reload'; id: number }
  | { e: 'horn'; veh: number }
  | { e: 'join'; name: string; team: Team } | { e: 'leave'; name: string }
  | { e: 'phase'; phase: Phase; winner: Team | null };

export type ClientMsg =
  /** token: from an earlier welcome, to take the same player back after a cut or a reload */
  | { t: 'join'; name: string; team: Team | 'auto'; token?: string }
  | { t: 'in'; c: InputCmd[] }
  | { t: 'ping'; at: number };
export type ServerMsg =
  | { t: 'welcome'; id: number; token: string; tick: number; vehicles: VehicleSnap[] }
  | { t: 'full'; max: number }
  /** v holds only the vehicles that changed since the previous snapshot. The full list comes in welcome. */
  | { t: 's'; tick: number; p: PlayerSnap[]; v: VehicleSnap[]; r: RoundSnap; you: YouSnap; ev: GameEvent[] }
  | { t: 'pong'; at: number };
