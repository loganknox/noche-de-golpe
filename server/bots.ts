// Bot director: one brain per bot, what each team knows, and who does what.
import { BAG_MAX } from '../shared/constants.ts';
import { BANK, MAP, blockCenter } from '../shared/map.ts';
import type { Team } from '../shared/types.ts';
import { Brain, reach, type Task, type TaskKind } from './botBrain.ts';
import type { Game } from './game.ts';
import { Nav, type Pt } from './nav.ts';
import { dist, type Player } from './state.ts';

const NAMES: Record<Team, string[]> = {
  robbers: ['El Chispa', 'La Sombra', 'Manitas', 'Pestillo', 'El Zurdo', 'La Polilla', 'Calcetín', 'Palanca', 'La Morena', 'Trile', 'Bigotes', 'La Zarpa'],
  cops: ['Cabo Luna', 'Ramírez', 'Quintana', 'Sgto. Olmo', 'Insp. Rey', 'Vélez', 'Duarte', 'Agente Sanz', 'Ibarra', 'Cabo Prieto', 'Robles', 'Insp. Mora'],
};
/** A* node expansions per tick, shared by all bots */
const NAV_BUDGET = 1400;
const PLAN_EVERY = 24;
/** a sighting stays useful on the radio this long */
const FRESH = 7;

interface Sighting extends Pt { t: number }
interface Job { task: Task; want: number; ok?: (b: Brain) => boolean; from?: number }

const HALL: Pt[] = [{ x: -8, z: 2.6 }, { x: 8.5, z: 2.6 }, { x: 0, z: -1.8 }, { x: -5.5, z: -2.6 }];
const DOORS: Pt[] = [{ x: 0, z: 9 }, { x: 13.2, z: 1.8 }];
const DROP: Pt = { x: 95, z: 96 };

export class Bots {
  readonly nav: Nav;
  readonly brains = new Map<number, Brain>();
  private seen: Record<Team, Map<number, Sighting>> = { robbers: new Map(), cops: new Map() };
  private patrol = new Map<number, Pt>();

  constructor(private g: Game) { this.nav = new Nav(g.col); }
  reset() { this.brains.clear(); this.patrol.clear(); this.seen.robbers.clear(); this.seen.cops.clear(); }

  newName(team: Team): string {
    const used = new Set([...this.g.players.values()].map(p => p.name)), free = NAMES[team].filter(n => !used.has(n));
    return free[Math.floor(this.g.rand() * free.length)];
  }
  riders(veh: number, not: Player) { return [...this.brains.values()].filter(b => b.p !== not && b.p.team === not.team && b.trip?.veh === veh && b.p.life === 'alive'); }
  report(team: Team, enemy: Player) { this.seen[team].set(enemy.id, { x: enemy.x, z: enemy.z, t: this.g.time }); }
  /** A shot gives away roughly where the shooter is. */
  hear(by: Player) {
    const { g } = this;
    for (const b of this.brains.values()) {
      if (b.p.team === by.team || dist(b.p, by) > 42 || b.p.life !== 'alive') continue;
      const at = { x: by.x + (g.rand() - 0.5) * 6, z: by.z + (g.rand() - 0.5) * 6, t: g.time };
      b.heard = at;
      const known = this.seen[b.p.team].get(by.id);
      if (!known || g.time - known.t > 1.5) this.seen[b.p.team].set(by.id, at);
    }
  }

  update() {
    const { g } = this;
    if (this.lastRound !== g.round.n) { this.lastRound = g.round.n; this.seen.robbers.clear(); this.seen.cops.clear(); this.patrol.clear(); this.brains.clear(); }
    for (const id of this.brains.keys()) if (!g.players.has(id)) this.brains.delete(id);
    for (const p of g.players.values()) if (p.bot && !this.brains.has(p.id)) this.brains.set(p.id, new Brain(g, this, p));
    if (g.tick % 45 === 0) this.nav.setCars(g.vehicles);
    if (g.tick % PLAN_EVERY === 1) this.plan('robbers');
    if (g.tick % PLAN_EVERY === 13) this.plan('cops');
    this.nav.work(NAV_BUDGET);
    for (const b of this.brains.values()) g.pushInputs(b.p.id, [b.think()]);
  }
  private lastRound = 0;

  // ------------------------------------------------------------ planning
  private plan(team: Team) {
    const { g } = this;
    const free = [...this.brains.values()].filter(b => b.p.team === team && b.p.life === 'alive');
    if (g.round.phase === 'end') { for (const b of free) b.task = null; return; }
    const jobs = team === 'robbers' ? this.robberJobs(free) : this.copJobs(free);
    for (const j of jobs) for (let n = j.want; n > 0 && free.length; n--) {
      let best = -1, bs = j.from ?? Infinity;
      free.forEach((b, i) => {
        if (j.ok && !j.ok(b)) return;
        const same = b.task?.kind === j.task.kind && b.task.target === j.task.target;
        const s = dist(b.p, j.task) - (same ? 14 : 0); // changing your mind has a cost
        if (s < bs) { bs = s; best = i; }
      });
      if (best < 0) break;
      free[best].task = j.task; free.splice(best, 1);
    }
    for (const b of free) b.task = null;
  }
  private task(kind: TaskKind, at: Pt, o: Partial<Task> = {}): Task { return { kind, x: at.x, z: at.z, target: 0, r: 1.6, act: false, ...o }; }

  private robberJobs(team: Brain[]): Job[] {
    const { g } = this, r = g.round, jobs: Job[] = [];
    const mates = [...g.players.values()].filter(p => p.team === 'robbers');
    const carried = mates.reduce((s, p) => s + p.bag, 0), loose = r.bags.reduce((s, b) => s + b.amount, 0);
    const enough = r.delivered + carried >= r.goal, vaultCash = r.piles.reduce((a, b) => a + b, 0);
    // time to walk home from the far side of the city
    const late = r.phase === 'live' && r.time < 50;

    for (const p of mates) if (p.life === 'downed') jobs.push({
      task: this.task('revive', p, { target: p.id, r: reach, act: true }), want: 1, from: 62,
      ok: b => b.p.bag < 50_000 || dist(b.p, p) < 16,
    });
    // full bags go home; so does anything when there is nothing left to add or no time for it
    for (const b of team) {
      const near = r.vaultOpen && vaultCash > 0 && dist(b.p, BANK.drill) < 22;
      if (b.p.bag >= BAG_MAX || (b.p.bag > 0 && (enough || late || (b.task?.kind === 'deliver') || (!near && !loose && !this.shopNear(b.p)))))
        jobs.push({ task: this.task('deliver', { x: DROP.x - (b.p.id % 3) * 1.5, z: DROP.z + (b.p.id % 4) - 1.5 }, { target: b.p.id, r: 3.5, act: true }), want: 1, ok: o => o === b });
    }
    // going in one at a time only feeds the police: wait at the garage for whoever is about to be back
    const soon = mates.some(p => (p.life === 'jailed' || p.life === 'dead') && p.wakeAt - g.time < 9);
    if (r.phase === 'live' && soon && r.time > 90)
      for (const b of team) if (!b.p.bag && dist(b.p, DROP) < 14 && !b.p.veh && !this.enough(b)) jobs.push({ task: this.task('hold', { x: 88, z: 95 + (b.p.id % 3) }, { r: 3, look: { x: 72, z: 96 } }), want: 1, ok: o => o === b });
    const room = (b: Brain) => b.p.bag < BAG_MAX && b.task?.kind !== 'deliver';
    for (const b of r.bags) jobs.push({ task: this.task('pickup', b, { target: b.id, r: reach, act: true }), want: 1, from: 80, ok: room });

    if (!r.vaultOpen) {
      if (!r.drill.placed) {
        const human = mates.some(p => !p.bot && p.hold?.id === 'drill');
        if (!human) jobs.push({ task: this.task('drill', BANK.drill, { r: reach, act: true }), want: 1 });
      }
      // one thief works the shops while the drill needs watching
      const shop = this.bestShop(team);
      if (shop >= 0) jobs.push({ task: this.task('smash', MAP.shops[shop], { target: shop, r: reach, act: true }), want: 1, ok: room });
      HALL.forEach((h, i) => jobs.push({ task: this.task('guard', h, { target: i, r: 1.5, look: DOORS[i === 1 ? 1 : 0] }), want: 1 }));
    } else {
      r.piles.map((cash, i) => ({ cash, i })).filter(o => o.cash > 0).forEach(o =>
        jobs.push({ task: this.task('grab', MAP.piles[o.i], { target: o.i, r: 1.7, act: true }), want: 1, ok: room }));
      const shop = this.bestShop(team);
      if (shop >= 0) jobs.push({ task: this.task('smash', MAP.shops[shop], { target: shop, r: reach, act: true }), want: 1, ok: room });
    }
    // everybody else covers whoever carries the most, people first
    const vip = mates.filter(p => p.life === 'alive' && p.bag > 0).sort((a, b) => b.bag + (b.bot ? 0 : 1e6) - a.bag - (a.bot ? 0 : 1e6))[0];
    if (vip) jobs.push({ task: this.task('escort', vip, { target: vip.id, r: 5 }), want: 3, ok: b => b.p !== vip });
    jobs.push({ task: this.task('guard', HALL[0], { target: 9, r: 3, look: DOORS[0] }), want: 4 });
    return jobs;
  }
  /** Three together are enough to leave. */
  private enough(b: Brain) { return [...this.g.players.values()].filter(p => p.team === b.p.team && p.life === 'alive' && dist(p, DROP) < 20).length >= 3; }
  private bestShop(team: Brain[]) {
    const on = team.find(b => b.task?.kind === 'smash')?.task?.target;
    if (on !== undefined && this.g.round.shops[on] > 0) return on;
    return this.g.round.shops.reduce((b, c, i, l) => (c > 0 && (b < 0 || c > l[b]) ? i : b), -1);
  }
  private shopNear(p: Player) { return p.bag < BAG_MAX * 0.6 && MAP.shops.some((s, i) => this.g.round.shops[i] > 0 && dist(s, p) < 95) && this.g.round.time > 90; }

  private copJobs(team: Brain[]): Job[] {
    const { g } = this, r = g.round, jobs: Job[] = [];
    const known = [...this.seen.cops].filter(([id, s]) => g.time - s.t < FRESH && g.players.has(id)).map(([id, s]) => ({ p: g.players.get(id)!, s }));
    const near = (at: Pt, d: number) => team.some(b => dist(b.p, at) < d);

    for (const p of g.players.values())
      if (p.life === 'downed' && (this.seen.cops.get(p.id)?.t ?? -99) > g.time - 25 && near(p, 60)) jobs.push({ task: this.task('arrest', p, { target: p.id, r: reach, act: true }), want: 1 });
    if (r.drill.placed && !r.vaultOpen) jobs.push({ task: this.task('sabotage', BANK.drill, { r: reach, act: true }), want: 1 });
    for (const b of r.bags) if (near(b, 38)) jobs.push({ task: this.task('pickup', b, { target: b.id, r: reach, act: true }), want: 1 });
    known.sort((a, b) => b.p.bag - a.p.bag);
    for (const { p, s } of known) if (p.life === 'alive') jobs.push({ task: this.task('chase', s, { target: p.id, r: 2 }), want: p.bag > 0 ? 2 : 1, from: p.bag > 0 ? 110 : 60 });
    // the bank is guarded while something is going on there; when it goes quiet most of them return to the streets
    const open = r.vaultOpen, hot = r.drill.placed && !open || known.some(k => dist(k.s, BANK.drill) < 45);
    if (r.alarm && !hot && open) jobs.push({ task: this.task('hold', { x: 60, z: 27 }, { target: 6, r: 3, look: { x: 72, z: 40 } }), want: 1 });
    if (r.alarm && !hot) jobs.push({ task: this.task('hold', { x: 12, z: 24 }, { target: 5, r: 3, look: DOORS[0] }), want: 1 });
    if (r.alarm && hot) {
      // the way between the bank and the docks, far enough from the garage not to camp it
      if (open) jobs.push({ task: this.task('hold', { x: 64, z: 63 }, { target: 1, r: 3, look: { x: 72, z: 80 } }), want: 1 });
      const posts: Pt[] = open ? [{ x: 3, z: 14.5 }, { x: 19, z: 3 }] : HALL;
      posts.forEach((h, i) => jobs.push({ task: this.task('hold', h, { target: 2 + i, r: 2, look: open ? DOORS[i] : BANK.drill }), want: 1 }));
    }
    for (const b of team) {
      let at = this.patrol.get(b.p.id);
      if (!at || dist(b.p, at) < 5 || g.rand() < 0.004) this.patrol.set(b.p.id, at = this.patrolPoint(b.p));
      jobs.push({ task: this.task('patrol', at, { target: b.p.id, r: 3 }), want: 1, ok: o => o === b });
    }
    return jobs;
  }
  /** Street corners: around the station until the alarm, then all over the centre. */
  private patrolPoint(p: Player): Pt {
    const { g } = this, n = g.round.alarm ? 4 : 2, side = () => blockCenter(Math.floor(g.rand() * n)) + 16;
    const at = { x: side(), z: side() };
    return dist(at, p) < 20 ? { x: at.x + (at.x > 0 ? -48 : 48), z: at.z } : at;
  }
  /** Longest time any bot has been failing to walk somewhere; the match test watches it. */
  get worstStuck() { let w = 0; for (const b of this.brains.values()) w = Math.max(w, b.stuckFor); return w; }
}
