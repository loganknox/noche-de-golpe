// The authoritative simulation, free of sockets. index.ts feeds it inputs and sends out its snapshots.
import { BAG_MAX, MAX_PLAYERS, SIM_DT, SIM_HZ, SNAP_HZ } from '../shared/constants.ts';
import { groundHeight, rng } from '../shared/map.ts';
import { Colliders, stepPlayer } from '../shared/physics.ts';
import { BTN, type GameEvent, type InputCmd, type PlayerSnap, type RoundSnap, type ServerMsg, type Team, type VehicleSnap } from '../shared/types.ts';
import { Bots } from './bots.ts';
import { handleWeapon, spawn, stepLife } from './combat.ts';
import { stepInteraction } from './interactions.ts';
import { endRound, newRound, startRound, stepRound } from './round.ts';
import { ANIM_BUTTONS, createPlayer, createVehicles, dist, IDLE, other, record, type Player, type Vehicle } from './state.ts';
import { drive, enter, findVehicle, leave, ride, stepVehicles } from './vehicles.ts';

export const TEAM_SIZE = MAX_PLAYERS / 2, SNAP_EVERY = SIM_HZ / SNAP_HZ;
/** commands a client may be ahead of real time */
export const INPUT_BURST = 30;
/** queue length that triggers two commands per tick */
const CATCH_UP = 5;
/** starved ticks: wait first so a late packet still applies exactly, then repeat the last movement, then stand still */
const WAIT_TICKS = 2, REPEAT_TICKS = 12;

export interface GameOptions { seed?: number; bots?: boolean }
export type Snapshot = Extract<ServerMsg, { t: 's' }>;
type Frame = Omit<Snapshot, 'you'>;

export class Game {
  tick = 0;
  readonly col = new Colliders();
  readonly players = new Map<number, Player>();
  readonly vehicles: Vehicle[] = createVehicles();
  round: RoundSnap = newRound(1);
  readonly rand: () => number;
  readonly bots: Bots;
  private events: GameEvent[] = [];
  private frame!: Frame;
  private sentVehicles = new Map<number, string>();
  private nextId = 1;
  private nextBag = 1;
  private readonly withBots: boolean;

  constructor(o: GameOptions = {}) {
    this.rand = rng(o.seed ?? 1);
    this.withBots = o.bots ?? true;
    this.bots = new Bots(this);
    this.reset();
  }

  get time() { return this.tick * SIM_DT; }
  get humans() { let n = 0; for (const p of this.players.values()) if (!p.bot) n++; return n; }
  vehicle(id: number): Vehicle | undefined { return id ? this.vehicles[id - 1] : undefined; }
  emit(e: GameEvent) { this.events.push(e); }

  /** Fresh first round. */
  reset() {
    this.bots.reset();
    this.fillBots();
    startRound(this, 1);
    this.events = [];
    this.capture();
  }

  // ------------------------------------------------------------ players
  private count(team: Team, bot?: boolean) { let n = 0; for (const p of this.players.values()) if (p.team === team && (bot === undefined || p.bot === bot)) n++; return n; }
  private add(name: string, team: Team, bot: boolean): Player {
    const used = new Set([...this.players.values()].filter(p => p.team === team).map(p => p.variant));
    let variant = 0; while (used.has(variant)) variant++;
    const p = createPlayer(this.nextId++, name, team, bot, variant);
    p.budget = INPUT_BURST;
    this.players.set(p.id, p);
    spawn(this, p);
    return p;
  }
  /** null when every seat belongs to a human. */
  addPlayer(name: string, want: Team | 'auto' = 'auto'): Player | null {
    const r = this.count('robbers', false), c = this.count('cops', false);
    let team: Team = want === 'auto' ? (c < r ? 'cops' : 'robbers') : want;
    if (this.count(team, false) >= TEAM_SIZE) team = other(team);
    if (this.count(team, false) >= TEAM_SIZE) return null;
    if (this.count(team) >= TEAM_SIZE) {
      // the least useful bot makes room
      const bots = [...this.players.values()].filter(p => p.bot && p.team === team);
      const value = (p: Player) => p.bag + (p.life === 'alive' ? 1 : 0);
      this.drop(bots.reduce((a, b) => (value(b) < value(a) ? b : a)));
    }
    const p = this.add(name, team, false);
    this.emit({ e: 'join', name, team });
    return p;
  }
  removePlayer(id: number) {
    const p = this.players.get(id);
    if (!p) return;
    this.drop(p);
    if (!p.bot) this.emit({ e: 'leave', name: p.name });
    this.fillBots();
  }
  /** Same player, new connection: its command numbers start again. */
  resume(id: number): Player | undefined {
    const p = this.players.get(id);
    if (p) { p.queue = []; p.lastSeq = p.ack = 0; p.last = { ...IDLE, yaw: p.yaw }; p.starve = p.debt = 0; }
    return p;
  }
  /** People on foot do not share the same spot. Gentle, so prediction sees only small corrections. */
  private separate() {
    const l = [...this.players.values()].filter(p => p.life === 'alive' && !p.veh);
    for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) {
      const a = l[i], b = l[j], dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz);
      if (d >= 0.6 || Math.abs(a.y - b.y) > 1.5) continue;
      const k = Math.min(0.03, (0.6 - d) / 2), nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0;
      a.x += nx * k; a.z += nz * k; b.x -= nx * k; b.z -= nz * k;
    }
  }
  private drop(p: Player) {
    if (p.veh) leave(this, p, true);
    this.dropBag(p);
    this.players.delete(p.id);
  }
  private fillBots() {
    if (!this.withBots) return;
    for (const team of ['robbers', 'cops'] as Team[]) while (this.count(team) < TEAM_SIZE) this.add(this.bots.newName(team), team, true);
  }

  // ------------------------------------------------------------ input
  /** Commands must already be well formed (see validate.ts). Old, repeated and over-budget ones are ignored. */
  pushInputs(id: number, cmds: InputCmd[]) {
    const p = this.players.get(id);
    if (!p) return;
    for (const c of cmds) {
      if (c.seq <= p.lastSeq || (!p.bot && p.budget < 1)) continue;
      if (!p.bot) p.budget--;
      p.lastSeq = c.seq; p.queue.push(c);
    }
  }
  private runInputs(p: Player) {
    p.budget = Math.min(INPUT_BURST, p.budget + 1);
    if (!p.queue.length) return this.starve(p);
    // these arrive late for ticks that already ran on a repeated command
    while (p.debt > 0 && p.queue.length) { p.debt--; this.apply(p, p.queue.shift()!, false); }
    p.starve = 0;
    for (let n = p.queue.length > CATCH_UP ? 2 : 1; n > 0 && p.queue.length; n--) this.apply(p, p.queue.shift()!, true);
  }
  private starve(p: Player) {
    if (++p.starve <= WAIT_TICKS) return;
    if (p.starve > SIM_HZ) p.debt = 0; // not late, the client just stopped
    const repeat = p.starve <= REPEAT_TICKS;
    if (repeat) p.debt++;
    else p.b = 0;
    this.move(p, repeat ? { ...p.last, b: p.last.b & (BTN.SPRINT | BTN.AIM) } : { ...IDLE, yaw: p.yaw });
  }
  private move(p: Player, c: InputCmd) {
    const v = this.vehicle(p.veh);
    if (!v) stepPlayer(p, c, this.col, { load: p.bag / BAG_MAX, downed: p.life === 'downed', frozen: p.life === 'dead' || p.life === 'jailed' });
    else { p.yaw = c.yaw; if (p.seat === 0) { drive(this, v, c); ride(p, v); } }
  }
  private apply(p: Player, c: InputCmd, moves: boolean) {
    const pressed = c.b & ~p.last.b;
    p.last = c; p.ack = c.seq; p.pitch = c.pitch; p.b = c.b & ANIM_BUTTONS;
    if (moves) this.move(p, c); else p.yaw = c.yaw;
    if (p.life !== 'alive') return;
    const v = this.vehicle(p.veh);
    if (pressed & BTN.ENTER) {
      if (v) leave(this, p);
      else { const t = findVehicle(this, p); if (t) enter(this, p, t); }
    }
    if (pressed & BTN.HORN && v && p.seat === 0) { this.emit({ e: 'horn', veh: v.id }); if (v.type === 'police') v.siren = !v.siren; }
    if (pressed & BTN.DROP) this.dropBag(p);
    handleWeapon(this, p, c.b, pressed);
  }

  // ------------------------------------------------------------ simulation
  step() {
    this.tick++;
    stepRound(this);
    if (this.withBots) this.bots.update();
    for (const p of this.players.values()) this.runInputs(p);
    this.separate();
    stepVehicles(this);
    for (const p of this.players.values()) { stepLife(this, p); stepInteraction(this, p); }
    for (const p of this.players.values()) record(p.hist, this.tick, p.x, p.y, p.z);
    for (const v of this.vehicles) record(v.hist, this.tick, v.x, v.yaw, v.z);
  }
  endRound(winner: Team) { endRound(this, winner); }
  alarm() {
    if (this.round.alarm) return;
    this.round.alarm = true;
    this.emit({ e: 'alarm' });
    for (const v of this.vehicles) if (v.type === 'police' && this.players.get(v.driver)?.team === 'cops') v.siren = true;
  }
  /** Gunfire gives the heist away and bots hear it. */
  onShot(p: Player) { this.alarm(); this.bots.hear(p); }
  dropBag(p: Player) {
    if (p.bag <= 0) return;
    const near = this.round.bags.find(b => dist(b, p) < 0.8);
    if (near) near.amount += p.bag;
    else this.round.bags.push({ id: this.nextBag++, x: round(p.x, 2), y: groundHeight(p.x, p.z), z: round(p.z, 2), amount: p.bag });
    p.bag = 0;
  }
  /** Every dollar in the city; constant within a round. */
  totalCash() {
    const sum = (l: number[]) => l.reduce((a, b) => a + b, 0), r = this.round;
    return sum(r.piles) + sum(r.shops) + r.delivered + sum(r.bags.map(b => b.amount)) + sum([...this.players.values()].map(p => p.bag));
  }

  // ------------------------------------------------------------ snapshots
  /** Freezes the shared part of the next snapshot and takes the pending events. Call once per snapshot tick. */
  capture() {
    const v: VehicleSnap[] = [];
    for (const car of this.vehicles) {
      const s = vehicleSnap(car), k = JSON.stringify(s);
      if (this.sentVehicles.get(car.id) !== k) { this.sentVehicles.set(car.id, k); v.push(s); }
    }
    const r = this.round;
    this.frame = {
      t: 's', tick: this.tick, p: [...this.players.values()].map(playerSnap), v,
      r: { ...r, time: round(r.time, 2), drill: { placed: r.drill.placed, progress: round(r.drill.progress, 4) }, piles: [...r.piles], shops: [...r.shops], bags: r.bags.map(b => ({ ...b })) },
      ev: this.events,
    };
    this.events = [];
  }
  /** Last captured frame as seen by one player. allVehicles repairs a client that missed frames. */
  snapshotFor(id: number, allVehicles = false): Snapshot | null {
    const p = this.players.get(id);
    if (!p) return null;
    return {
      ...this.frame, ...(allVehicles && { v: this.allVehicles() }),
      you: { id, ack: p.ack, ammo: { ...p.ammo }, reserve: { ...p.reserve }, respawnIn: p.life === 'alive' ? 0 : round(Math.max(0, p.wakeAt - this.time), 1), prompt: p.prompt },
    };
  }
  get lastEvents() { return this.frame.ev; }
  allVehicles() { return this.vehicles.map(vehicleSnap); }
}

const round = (v: number, d: number) => { const k = 10 ** d; return Math.round(v * k) / k || 0; };
// positions to the millimetre: finer than prediction can show and half the bytes
const playerSnap = (p: Player): PlayerSnap => ({
  id: p.id, name: p.name, team: p.team, bot: p.bot, variant: p.variant,
  x: round(p.x, 3), y: round(p.y, 3), z: round(p.z, 3), vx: round(p.vx, 3), vy: round(p.vy, 3), vz: round(p.vz, 3), yaw: round(p.yaw, 4), grounded: p.grounded,
  pitch: round(p.pitch, 3), life: p.life, hp: Math.ceil(p.hp), weapon: p.weapon, bag: p.bag, veh: p.veh, seat: p.seat, b: p.b, reloading: p.reloading,
  score: p.score, kills: p.kills, arrests: p.arrests, stolen: p.stolen, ping: Math.round(p.ping),
});
const vehicleSnap = (v: Vehicle): VehicleSnap => ({
  id: v.id, type: v.type, color: v.color, x: round(v.x, 3), z: round(v.z, 3), yaw: round(v.yaw, 4), vx: round(v.vx, 3), vz: round(v.vz, 3), steer: round(v.steer, 3),
  hp: Math.round(v.hp), siren: v.siren, driver: v.driver, throttle: round(v.throttle, 2), brake: v.brake,
});
