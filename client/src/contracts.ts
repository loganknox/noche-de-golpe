// Interfaces between client modules. core/ owns the loop and calls these; modules never import each other.
import type * as THREE from 'three';
import type { Drawn } from './core/drawn.ts';
import type { GameEvent, PhaseInfo } from './core/drawn.ts';
import type { RoundSnap, Team, VehicleType, WeaponId } from '../../shared/types.ts';

export type Quality = 'low' | 'medium' | 'high';

// ---- world/index.ts  → export function createWorld(o: WorldOptions): World
export interface WorldOptions { scene: THREE.Scene; renderer: THREE.WebGLRenderer; camera: THREE.PerspectiveCamera; quality: Quality }
export interface World {
  /** focus = local player position; shadows, rain and pooled lights follow it. time in seconds. */
  update(dt: number, time: number, focus: THREE.Vector3, round: RoundSnap | null): void;
  setQuality(q: Quality): void;
  /** Called by the pipeline right before the main render (planar reflections and similar). */
  prepass(): void;
}
// ---- world/pipeline.ts → export function createPipeline(o: WorldOptions): Pipeline
export interface Pipeline {
  render(dt: number): void;
  setSize(w: number, h: number, pixelRatio: number): void;
  setQuality(q: Quality): void;
  /** 0..1, red edge pulse when hurt; 1 decays inside the pipeline */
  hit(amount: number): void;
  /** 0..1 desaturation while downed or waiting to respawn */
  setFaint(v: number): void;
  /** Compiles every material in the scene off the main thread; await it before the first render. */
  compile(): Promise<void>;
  /** 0..1 radial blur and chromatic shift at driving speed */
  setSpeed(v: number): void;
}

// ---- actors/index.ts → export function createActors(scene: THREE.Scene, quality: Quality): Actors
export interface CharacterPose {
  x: number; y: number; z: number; yaw: number; pitch: number;
  /** horizontal velocity, world space */
  vx: number; vz: number; grounded: boolean;
  life: 'alive' | 'downed' | 'jailed' | 'dead';
  aiming: boolean; firing: boolean; sprinting: boolean; interacting: boolean; reloading: boolean;
  weapon: WeaponId; hasBag: boolean;
  /** seated in a vehicle: the actor code places the body with seatPosition() */
  seated: boolean; visible: boolean;
}
export interface Character {
  root: THREE.Object3D;
  update(dt: number, pose: CharacterPose): void;
  /** world position of the muzzle of the weapon in hand */
  muzzle(out: THREE.Vector3): THREE.Vector3;
  /** kick the weapon and arms */
  recoil(): void;
  flinch(): void;
  /** 0..1, fades the body when the camera is very close */
  setOpacity(a: number): void;
  dispose(): void;
}
export interface CarPose { x: number; y: number; z: number; yaw: number; vx: number; vz: number; steer: number; throttle: number; brake: boolean; siren: boolean; driven: boolean; hp01: number }
export interface Car {
  root: THREE.Object3D;
  update(dt: number, pose: CarPose): void;
  /** seat 0 is the driver; world position and the yaw is the car's */
  seatPosition(seat: number, out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}
export interface Fx {
  /** muzzle flash, tracers, casing and impacts for one shot */
  shot(weapon: WeaponId, from: THREE.Vector3, ends: THREE.Vector3[], hits: number[]): void;
  explosion(at: THREE.Vector3): void;
  crash(at: THREE.Vector3, force: number): void;
  /** burst of banknotes */
  cash(at: THREE.Vector3, amount: number): void;
  glass(at: THREE.Vector3): void;
  dust(at: THREE.Vector3): void;
  /** tyre smoke and skid marks; call each frame while a car slides */
  skid(at: THREE.Vector3, yaw: number, strength: number): void;
}
export interface Actors {
  /** resolves when the sculpted parts are built */
  ready: Promise<void>;
  character(team: Team, variant: number, isLocal: boolean): Character;
  car(type: VehicleType, color: number): Car;
  fx: Fx;
  /** money piles, drill, dropped bags, hideout and target markers, from the round state */
  updateProps(dt: number, time: number, round: RoundSnap, myTeam: Team): void;
  update(dt: number, camera: THREE.Camera): void;
  setQuality(q: Quality): void;
}

// ---- ui/index.ts → export function createUI(root: HTMLElement, cb: UICallbacks): UI
export interface Settings { quality: Quality; sensitivity: number; volume: number; invertY: boolean }
export interface UICallbacks {
  onPlay(name: string, team: Team | 'auto'): void;
  onResume(): void;
  onSettings(s: Settings): void;
}
export interface HudFrame {
  dt: number; me: Drawn; you: import('../../shared/types.ts').YouSnap; players: Drawn[]; round: RoundSnap;
  vehicles: import('../../shared/types.ts').VehicleSnap[];
  /** km/h, null on foot */
  speed: number | null; vehicleHp: number | null;
  /** current spread in radians, for the crosshair */
  spread: number; cameraYaw: number; aiming: boolean; showScores: boolean; ping: number; fps: number;
  /** world point → CSS pixels, null when behind the camera */
  project(x: number, y: number, z: number): { x: number; y: number } | null;
}
export interface TouchState { mx: number; mz: number; lookX: number; lookY: number; buttons: number }
export interface UI {
  settings: Settings;
  showMenu(status?: string): void;
  showGame(): void;
  showPause(on: boolean): void;
  readonly paused: boolean;
  setConnection(state: 'connecting' | 'ok' | 'lost' | 'full'): void;
  frame(f: HudFrame): void;
  event(ev: GameEvent, info: PhaseInfo): void;
  hitMarker(kill: boolean): void;
  /** direction of incoming damage relative to the camera, radians, 0 = ahead, positive = right */
  damageFrom(angle: number): void;
  /** lookX/lookY are pixels since the last call and are consumed by it; null when the device has no touch screen */
  touch(): TouchState | null;
}
// ---- ui/audio.ts → export function createAudio(): Audio
export interface AudioListenerPose { x: number; y: number; z: number; yaw: number }
export interface GameAudio {
  /** call from a user gesture */
  unlock(): void;
  setVolume(v: number): void;
  listener(p: AudioListenerPose): void;
  shot(w: WeaponId, x: number, y: number, z: number, own: boolean): void;
  /** hit = own bullet landed; empty = trigger on an empty magazine */
  play(name: 'hit' | 'kill' | 'hurt' | 'empty' | 'reload' | 'cash' | 'deposit' | 'glass' | 'boom' | 'crash' | 'step' | 'door' | 'horn' | 'win' | 'lose' | 'ui' | 'vault' | 'arrest' | 'down', at?: { x: number; y: number; z: number }, gain?: number): void;
  /** call every frame with the cars near the listener: engine and siren loops */
  cars(list: { id: number; x: number; z: number; speed: number; throttle: number; siren: boolean; own: boolean }[]): void;
  /** looping bank alarm and drill, and the music intensity 0..1 */
  ambience(o: { alarm: boolean; drill: boolean; intensity: number }): void;
}
