// One bot: sees, decides how to carry out its task and produces the same commands a human client would send.
import { INTERACT_RANGE, PLAYER, SIM_DT, WEAPONS } from '../shared/constants.ts';
import { HIDEOUT, inRect } from '../shared/map.ts';
import { aimRig, carRig, type Vec3 } from '../shared/physics.ts';
import { BTN, type InputCmd, type WeaponId } from '../shared/types.ts';
import { Driver, wrap } from './botDrive.ts';
import type { Bots } from './bots.ts';
import type { Game } from './game.ts';
import type { PathJob, Pt } from './nav.ts';
import { dist, rewind, type Player, type Vehicle } from './state.ts';
import { bodyDistance } from '../shared/carBody.ts';
import { speedOf, vehicleTeam } from './vehicles.ts';

export type TaskKind = 'drill' | 'guard' | 'grab' | 'smash' | 'deliver' | 'revive' | 'pickup' | 'arrest' | 'sabotage' | 'chase' | 'patrol' | 'escort' | 'hold';
export interface Task extends Pt {
  kind: TaskKind; target: number;
  /** close enough, in metres */
  r: number;
  /** hold INTERACT there */
  act: boolean;
  /** what to watch while waiting */
  look?: Pt;
}
interface Trip { veh: number; to: Pt; since: number; driver: Driver | null; stopped: number; moved: boolean }

const SIGHT = 62, FOV = 1.05, TRAVEL = 58;
const slot: Record<WeaponId, number> = { pistol: BTN.SLOT1, smg: BTN.SLOT2, shotgun: BTN.SLOT3 };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Brain {
  task: Task | null = null;
  foe: Player | null = null;
  trip: Trip | null = null;
  /** seconds it has wanted to walk without getting anywhere */
  stuckFor = 0;
  heard: (Pt & { t: number }) | null = null;
  readonly skill: number;

  private yaw: number; private pitch = 0; private turn = 0;
  private path: Pt[] = []; private job: PathJob | null = null; private pathTo: Pt | null = null; private pathAt = -9;
  private lastSaw = -9; private reactAt = 0; private lastPos: Pt | null = null;
  private noise = { x: 0, y: 0, tx: 0, ty: 0, at: 0 };
  private strafe = 1; private strafeAt = 0;
  private trigger = { on: false, until: 0 };
  private swapAt = -9;
  private cover: (Pt & { until: number }) | null = null; private coverAt = -99;
  private anchor: Pt & { t: number };
  private dodge: (Pt & { until: number }) | null = null;
  private prev = 0; private noCar = 0; private glance = { yaw: 0, at: 0 };
  private seq = 0;
  private up = false;

  constructor(private g: Game, private bots: Bots, readonly p: Player) {
    this.skill = 0.3 + g.rand() * 0.6;
    this.yaw = p.yaw;
    this.anchor = { x: p.x, z: p.z, t: g.time };
  }

  think(): InputCmd {
    const { g, p } = this;
    let c: { mx: number; mz: number; b: number } = { mx: 0, mz: 0, b: 0 };
    if (p.life === 'alive') {
      if (!this.up) { this.up = true; this.yaw = p.yaw; this.pitch = 0; this.turn = 0; }
      if ((g.tick + p.id * 3) % 6 === 0) this.look();
      c = p.veh ? this.inCar(g.vehicle(p.veh)!) : this.onFoot();
      if (p.veh && p.team === 'robbers' && p.bag > 0 && inRect(HIDEOUT.deposit, p.x, p.z)) c.b |= BTN.INTERACT;
    } else { this.up = false; this.trip = null; this.foe = null; this.path = []; this.pathTo = null; this.cover = null; this.yaw = p.yaw; this.stuckFor = 0; this.anchor.t = g.time; }
    // ENTER, slots and similar act on the press, so never hold them
    const taps = BTN.ENTER | BTN.RELOAD | BTN.DROP | BTN.HORN | BTN.SLOT1 | BTN.SLOT2 | BTN.SLOT3;
    const b = c.b & ~(this.prev & taps);
    this.prev = b;
    return { seq: ++this.seq, mx: c.mx, mz: c.mz, yaw: this.yaw, pitch: this.pitch, b };
  }

  // ------------------------------------------------------------ senses
  private canSee(q: Player): boolean {
    const p = this.p, d = dist(p, q);
    if (d > SIGHT) return false;
    if (d > 7 && Math.abs(wrap(Math.atan2(-(q.x - p.x), -(q.z - p.z)) - this.yaw)) > FOV) return false;
    for (const h of [1.15, 1.65]) {
      const e: Vec3 = [q.x - p.x, q.y + h - p.y - PLAYER.eye, q.z - p.z], l = Math.hypot(...e) || 1;
      if (this.g.col.raycast([p.x, p.y + PLAYER.eye, p.z], [e[0] / l, e[1] / l, e[2] / l], l) >= l - 0.05) return true;
    }
    return false;
  }
  private look() {
    const { g, p } = this;
    let best: Player | null = null, bs = Infinity;
    for (const q of g.players.values()) {
      if (q.team === p.team || (q.life !== 'alive' && q.life !== 'downed') || !this.canSee(q)) continue;
      this.bots.report(p.team, q);
      if (q.life !== 'alive') continue;
      const s = dist(p, q) - (q === this.foe ? 9 : 0) - q.bag / 10_000 + (q.veh ? 8 : 0);
      if (s < bs) { bs = s; best = q; }
    }
    if (best) {
      if (best !== this.foe || g.time - this.lastSaw > 1.6) {
        // human reaction: slower at range and when looking elsewhere
        this.reactAt = g.time + 0.3 + (1 - this.skill) * 0.2 + g.rand() * 0.12 + Math.min(0.15, dist(p, best) / 300);
      }
      this.foe = best; this.lastSaw = g.time; this.lastPos = { x: best.x, z: best.z };
    } else if (this.foe && (g.time - this.lastSaw > 1.6 || this.foe.life !== 'alive')) this.foe = null;
  }
  private get visible() { return !!this.foe && this.g.time - this.lastSaw < 0.15 && this.foe.life === 'alive'; }
  get fighting() { return !!this.foe; }

  // ------------------------------------------------------------ aiming
  private turnTo(yaw: number, pitch: number, rate: number) {
    const e = wrap(yaw - this.yaw), want = clamp(e * 9, -rate, rate), da = 55 * SIM_DT;
    this.turn += clamp(want - this.turn, -da, da);
    this.yaw += this.turn * SIM_DT;
    this.pitch += clamp((pitch - this.pitch) * 8, -2.5, 2.5) * SIM_DT;
  }
  private aimAt(q: Player): number {
    const { g, p } = this, n = this.noise, t = Math.max(0, g.time - this.reactAt);
    // eyes and hand trail the target a little
    const [x, y, z] = q.veh ? [q.x, 0.15, q.z] : rewind(q.hist, g.tick - 1, 110 + (1 - this.skill) * 60);
    if (g.time > n.at) {
      const a = g.rand() * 6.283, r = Math.sqrt(g.rand());
      n.tx = Math.cos(a) * r; n.ty = Math.sin(a) * r; n.at = g.time + 0.2 + g.rand() * 0.3;
    }
    n.x += (n.tx - n.x) * 6 * SIM_DT; n.y += (n.ty - n.y) * 6 * SIM_DT;
    const settle = 0.034 - this.skill * 0.016, amp = settle + 0.12 * Math.exp(-t / (1.5 - this.skill * 0.7)) + Math.min(0.03, Math.hypot(p.vx, p.vz) * 0.003);
    const car = g.vehicle(p.veh), rig = car ? carRig(p, car.type, this.yaw, this.pitch) : aimRig(p, this.yaw, this.pitch);
    const dx = x - rig.pivot[0], dz = z - rig.pivot[2], d = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(-dx, -dz) + n.x * amp, pitch = Math.atan2(y + (q.veh ? 0.85 : 1.15) - rig.pivot[1], d) + n.y * amp * 0.7;
    this.turnTo(yaw, pitch, 5.5 + this.skill * 1.5);
    return Math.max(Math.abs(wrap(yaw - this.yaw)), Math.abs(pitch - this.pitch));
  }
  /** Weapon choice, trigger and reloads against the current foe. Returns buttons. */
  private attack(d: number): number {
    const { g, p } = this, off = this.aimAt(this.foe!), T = this.trigger;
    let b = d > 13 ? BTN.AIM : 0;
    const has = (w: WeaponId) => p.ammo[w] + p.reserve[w] > 0;
    const pref: WeaponId[] = d < 9 ? ['shotgun', 'smg', 'pistol'] : d < 40 ? ['smg', 'pistol', 'shotgun'] : ['pistol', 'smg', 'shotgun'];
    const best = pref.find(w => p.ammo[w] > 0) ?? pref.find(has);
    if (best && best !== p.weapon && (g.time - this.swapAt > 2.5 || (!p.ammo[p.weapon] && !p.reloading))) { this.swapAt = g.time; return b | slot[best]; }
    if (!p.ammo[p.weapon]) return b | BTN.RELOAD;
    if (!this.visible || g.time < this.reactAt || off > Math.max(0.05, 0.6 / d) || d > WEAPONS[p.weapon].range) { if (g.time > T.until) T.on = false; return b; }
    if (g.time > T.until) {
      T.on = !T.on;
      const auto = WEAPONS[p.weapon].auto;
      T.until = g.time + (T.on ? (auto ? 0.25 + g.rand() * 0.45 : 0.05) : (auto ? 0.22 : p.weapon === 'pistol' ? 0.18 : 0.75) + g.rand() * 0.3 * (1.4 - this.skill));
    }
    return T.on ? b | BTN.FIRE : b;
  }

  // ------------------------------------------------------------ on foot
  private onFoot() {
    const { g, p, bots } = this;
    const t = this.task, foe = this.foe, live = g.round.phase === 'live';
    if (this.trip && (!t || this.tripOver(t))) this.trip = null;
    const fight = live && foe && !this.trip?.driver;
    const there = !!t && dist(p, t) <= t.r && (!t.act || dist(p, t) < 1 || bots.nav.clear(p, t));

    if (this.cover && g.time < this.cover.until && !there) {
      const b = fight ? this.attack(dist(p, foe)) : 0;
      return this.walk(this.cover, !fight, b, fight ? null : undefined);
    }
    if (fight) {
      const d = dist(p, foe), hold = p.hold && t?.act ? p.hold.t : 0;
      if (p.hp < 34 && g.time - this.coverAt > 14 && this.visible) this.hide(foe);
      // the job goes first when it is nearly done, or when the threat is far away
      const busy = there && t.act && (hold > 0.9 || d > 34 || !this.visible);
      const runner = p.bag >= 40_000 && t?.kind === 'deliver';
      const passing = d > 40 || (runner && (d > 9 || !this.ahead(foe)));
      if (!busy && !passing) {
        const b = this.attack(d);
        if (!this.visible && this.lastPos && g.time - this.lastSaw > 0.5) return this.walk(this.lastPos, false, b, null);
        return this.dance(foe, d, b);
      }
      if (passing && !runner) return this.walk(t ?? foe, false, this.attack(d), null);
    }
    if (!t) { this.idle(); return { mx: 0, mz: 0, b: this.topUp() }; }
    if (there) {
      this.stuckFor = 0; this.anchor = { x: p.x, z: p.z, t: g.time };
      if (t.act) { this.face(t); return { mx: 0, mz: 0, b: BTN.INTERACT }; }
      this.idle(t.look);
      return { mx: 0, mz: 0, b: this.topUp() };
    }
    if (this.trip) return this.toCar();
    if (live || g.round.time < 6) this.considerCar(t);
    return this.walk(t, true, this.topUp());
  }
  private ahead(q: Pt) { const n = this.path[0] ?? this.task; return !!n && (q.x - this.p.x) * (n.x - this.p.x) + (q.z - this.p.z) * (n.z - this.p.z) > 0; }
  private topUp() { const w = this.p.weapon; return !this.foe && this.p.ammo[w] < WEAPONS[w].mag * 0.6 && this.p.reserve[w] > 0 ? BTN.RELOAD : 0; }
  private face(t: Pt, pitch = -0.15) { if (dist(this.p, t) > 0.3) this.turnTo(Math.atan2(-(t.x - this.p.x), -(t.z - this.p.z)), pitch, 5); }
  /** Standing around: glance about the way somebody on watch would, or towards a noise. */
  private idle(look?: Pt) {
    const { g, p, glance: q } = this;
    if (this.heard && g.time - this.heard.t < 3) return this.face(this.heard, 0);
    if (g.time > q.at) { q.at = g.time + 1.2 + g.rand() * 2.5; q.yaw = (look ? Math.atan2(-(look.x - p.x), -(look.z - p.z)) : this.yaw) + (g.rand() - 0.5) * (look ? 1.1 : 3); }
    this.turnTo(q.yaw, 0, 2.6);
  }
  /** Fighting footwork: strafe, keep the range the weapon likes, never into a wall. */
  private dance(foe: Player, d: number, b: number) {
    const { g, p } = this, ideal = p.weapon === 'shotgun' ? 5 : p.weapon === 'smg' ? 13 : 20;
    if (g.time > this.strafeAt) { this.strafeAt = g.time + 0.45 + g.rand() * 0.9; if (g.rand() < 0.75) this.strafe *= -1; }
    const ux = (foe.x - p.x) / (d || 1), uz = (foe.z - p.z) / (d || 1), post = this.task?.kind === 'guard' && dist(p, this.task) > 9;
    const radial = post ? 0 : d > ideal + 5 ? 0.8 : d < ideal - 4 ? -0.6 : 0;
    const go = (s: number, r: number) => ({ x: -uz * s + ux * r, z: ux * s + uz * r });
    let m = go(this.strafe, radial);
    const ok = (v: Pt) => this.bots.nav.walkable(p.x + v.x * 1.3, p.z + v.z * 1.3);
    if (!ok(m)) { this.strafe *= -1; m = go(this.strafe, radial); if (!ok(m)) m = go(0, radial || -0.5); if (!ok(m)) m = { x: 0, z: 0 }; }
    this.stuckFor = 0; this.anchor = { x: p.x, z: p.z, t: g.time };
    return { ...this.local(m), b };
  }
  /** Looks for a nearby spot the enemy cannot see. */
  private hide(foe: Player) {
    const { g, p, bots } = this;
    this.coverAt = g.time;
    let best: Pt | null = null, bd = Infinity;
    for (let i = 0; i < 24; i++) {
      const a = g.rand() * 6.283, r = 4 + g.rand() * 11, s = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r };
      if (!bots.nav.walkable(s.x, s.z)) continue;
      const l = dist(s, foe);
      if (l < 6 || g.col.raycast([foe.x, foe.y + 1.5, foe.z], [(s.x - foe.x) / l, 0, (s.z - foe.z) / l], l) > l - 0.1) continue;
      const cost = r + (bots.nav.clear(p, s) ? 0 : 8);
      if (cost < bd) { bd = cost; best = s; }
    }
    if (best) this.cover = { ...best, until: g.time + 5 + g.rand() * 2 };
  }
  private local(m: Pt) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return { mx: m.x * c - m.z * s, mz: -m.x * s - m.z * c }; }

  /** Walks towards a point. gaze undefined = look where it goes; null = aiming already decided the view. */
  private walk(to: Pt, sprint: boolean, b: number, gaze?: null) {
    const { g, p, bots } = this;
    const moved = this.pathTo ? dist(this.pathTo, to) : Infinity;
    if (!this.job && (moved > 2.5 || (!this.path.length && g.time - this.pathAt > 0.6)) && g.time - this.pathAt > 0.35) {
      this.pathAt = g.time; this.pathTo = { x: to.x, z: to.z }; this.job = bots.nav.request(p, to);
    }
    if (this.job?.path) { this.path = this.job.path; this.job = null; }
    while (this.path.length > 1 && (dist(p, this.path[0]) < 0.7 || (g.tick % 5 === 0 && dist(p, this.path[1]) < 14 && bots.nav.clear(p, this.path[1])))) this.path.shift();
    let at: Pt | null = this.path[0] ?? null;
    if (at && this.path.length === 1 && dist(p, at) < 0.35) { this.path = []; at = null; }
    if (!at && dist(p, to) < 3) at = to;

    // no headway: jump, sidestep, then think the way out again
    if (dist(p, this.anchor) > 0.9 || !at) this.anchor = { x: p.x, z: p.z, t: g.time };
    this.stuckFor = g.time - this.anchor.t;
    if (this.stuckFor > 0.9 && !this.dodge) {
      const a = g.rand() * 6.283;
      this.dodge = { x: Math.cos(a), z: Math.sin(a), until: g.time + 0.35 + g.rand() * 0.4 }; this.pathTo = null; b |= BTN.JUMP;
    }
    let m: Pt = { x: 0, z: 0 };
    if (this.dodge) { m = this.dodge; if (g.time > this.dodge.until) this.dodge = null; }
    else if (at) { const d = dist(p, at) || 1; m = { x: (at.x - p.x) / d, z: (at.z - p.z) / d }; }
    if (gaze === undefined && (m.x || m.z)) this.turnTo(Math.atan2(-m.x, -m.z), 0, 5);
    const l = this.local(m);
    if (sprint && l.mz > 0.5) b |= BTN.SPRINT;
    return { ...l, b };
  }

  // ------------------------------------------------------------ cars
  private tripOver(t: Task) { return this.g.time - this.trip!.since > 16 || dist(this.p, t) < 30 || dist(this.trip!.to, t) > 45; }
  /** Long way ahead and a car at hand: take it, or share the one a teammate is taking there. */
  private considerCar(t: Task) {
    const { g, p, bots } = this;
    if (g.time < this.noCar || (g.tick + p.id) % 20 || dist(p, t) < TRAVEL || t.kind === 'patrol' && p.id % 2) return;
    let best: Vehicle | null = null, bs = 30;
    for (const v of g.vehicles) {
      const d = dist(p, v);
      if (v.hp < 130 || d > 30 || speedOf(v) > 1.5) continue;
      const owner = vehicleTeam(g, v), mates = bots.riders(v.id, p);
      if (owner && owner !== p.team) continue;
      if (mates.some(m => dist(m.trip!.to, t) > 30) || v.seats.filter(Boolean).length + mates.filter(m => !m.p.veh).length >= v.seats.length) continue;
      const human = g.players.get(v.driver);
      if (human && !human.bot && d > 9) continue;
      const s = d - (mates.length || human ? 14 : 0);
      if (s < bs) { bs = s; best = v; }
    }
    if (best) this.trip = { veh: best.id, to: { x: t.x, z: t.z }, since: g.time, driver: null, stopped: 0, moved: false };
    else this.noCar = g.time + 4;
  }
  private toCar() {
    const v = this.g.vehicle(this.trip!.veh)!;
    if (v.hp <= 0 || !v.seats.includes(0) || dist(this.p, v) > 40 || (vehicleTeam(this.g, v) ?? this.p.team) !== this.p.team) { this.trip = null; this.noCar = this.g.time + 3; }
    const near = bodyDistance(v, this.p.x, this.p.z).d < 1.6;
    return this.walk(v, !near, near && this.g.tick % 12 === 0 ? BTN.ENTER : 0);
  }
  private inCar(v: Vehicle) {
    const { g, p } = this, still = { mx: 0, mz: 0, b: 0 }, t = this.task, out = { ...still, b: BTN.ENTER };
    this.stuckFor = 0; this.anchor = { x: p.x, z: p.z, t: g.time };
    const T = this.trip ??= { veh: v.id, to: t ?? p, since: g.time, driver: null, stopped: 0, moved: false };
    const rolling = speedOf(v) > 1.5;
    if (rolling) { T.moved = true; T.stopped = 0; } else T.stopped += SIM_DT;
    const depositing = p.bag > 0 && p.team === 'robbers' && inRect(HIDEOUT.deposit, p.x, p.z);
    const leaveNow = () => { if (g.tick % 10) return still; this.trip = null; this.noCar = g.time + 6; return out; };

    if (p.seat > 0) {
      const b = this.foe && g.round.phase === 'live' ? this.attack(dist(p, this.foe)) : (this.turnTo(v.yaw, 0, 3), this.topUp());
      if (depositing) return still;
      const gone = !v.driver && T.stopped > 1.2, near = !!t && dist(p, t) < 34 && T.stopped > 0.5;
      return (gone || near || T.stopped > 9) && !rolling ? leaveNow() : { ...still, b };
    }
    this.turnTo(v.yaw, -0.1, 4);
    if (depositing) return { mx: 0, mz: rolling ? -0.6 : 0, b: 0 };
    if (!t) return rolling ? still : leaveNow();
    if (!T.driver) {
      // wait for whoever is coming along
      const late = this.bots.riders(v.id, p).some(m => !m.p.veh && dist(m.p, v) < 25);
      if (late && T.stopped < 5) return still;
      if (dist(p, t) < 30 && !rolling) return leaveNow();
      const home = t.kind === 'deliver', lane = 94 + (p.id % 3) * 2;
      T.driver = new Driver(g, v, t, home ? [{ x: 72, z: lane }, { x: 82, z: lane }, { x: 94.5, z: lane }] : []);
      T.to = { x: t.x, z: t.z };
    }
    if (dist(T.to, t) > 20) { T.driver = null; return still; }
    const c = T.driver.step(p);
    const foot = t.kind !== 'deliver' && dist(p, t) < 22;
    if ((T.driver.arrived || foot || T.driver.fails > 4) && Math.abs(speedOf(v)) < 3) return leaveNow();
    return foot ? { mx: c.mx, mz: -1, b: 0 } : c;
  }
}
export const reach = INTERACT_RANGE - 0.7;
