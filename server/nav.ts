// Pathfinding for bots: a 1 m walk grid with budgeted A*, and lane-following routes over the street grid for cars.
import { PLAYER } from '../shared/constants.ts';
import { MAP, ROADS, WORLD_HALF } from '../shared/map.ts';
import type { Colliders } from '../shared/physics.ts';
import { bodyDistance } from '../shared/carBody.ts';
import type { Vehicle } from './state.ts';

export type Pt = { x: number; z: number };
const N = WORLD_HALF * 2, CELLS = N * N;
const BLOCKED = 0, OPEN = 1, VAULT = 2;
/** walls closer than this to a cell centre block it: body radius plus slack for a 1 m grid */
const CLEAR = PLAYER.radius + 0.17;
const STEPS: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

/** The city never changes, so every game shares one grid. */
let shared: { kind: Uint8Array; cost: Float32Array } | null = null;
function ground() {
  if (shared) return shared;
  const kind = new Uint8Array(CELLS), cost = new Float32Array(CELLS).fill(1);
  const boxes = MAP.boxes.filter(b => b.y0 < PLAYER.height && b.y1 > PLAYER.step && b.tag !== 'drill');
  for (let c = 0; c < CELLS; c++) {
    const x = cx(c), z = cz(c);
    let near = 9, vault = false;
    for (const b of boxes) {
      const d = Math.hypot(x - Math.max(b.x0, Math.min(x, b.x1)), z - Math.max(b.z0, Math.min(z, b.z1)));
      if (b.tag === 'vault') vault ||= d < CLEAR; else near = Math.min(near, d);
    }
    kind[c] = near < CLEAR ? BLOCKED : vault ? VAULT : OPEN;
    if (near < 1.1) cost[c] = 1.7; // keep off the walls when there is room
  }
  return shared = { kind, cost };
}

export interface PathJob { from: Pt; to: Pt; path: Pt[] | null; dropped: boolean }

export class Nav {
  private kind = ground().kind;
  private cost = ground().cost;
  /** cells under standing cars: passable at a price, so a car across a gap never makes a goal unreachable */
  private cars = new Uint8Array(CELLS);
  private carCells: number[] = [];
  // A* scratch, reused between jobs. stamp tells which entries belong to the current one.
  private g = new Float32Array(CELLS); private parent = new Int32Array(CELLS); private stamp = new Uint32Array(CELLS); private closed = new Uint32Array(CELLS);
  private heapF: number[] = []; private heapC: number[] = [];
  private gen = 0;
  private jobs: PathJob[] = [];
  private active: { start: number; goal: number; best: number; bestH: number } | null = null;

  constructor(private col: Colliders) {}
  private open(c: number) { const k = this.kind[c]; return k === OPEN || (k === VAULT && this.col.vaultOpen); }
  walkable(x: number, z: number) { return Math.abs(x) < WORLD_HALF && Math.abs(z) < WORLD_HALF && this.open(cell(x, z)); }

  /** Marks the cars that stand still. */
  setCars(list: Vehicle[]) {
    for (const c of this.carCells) this.cars[c] = 0;
    this.carCells.length = 0;
    for (const v of list) {
      if (Math.hypot(v.vx, v.vz) > 1) continue;
      for (let x = v.x - 4; x <= v.x + 4; x++) for (let z = v.z - 4; z <= v.z + 4; z++) {
        if (Math.abs(x) >= WORLD_HALF || Math.abs(z) >= WORLD_HALF) continue;
        const c = cell(x, z);
        if (!this.cars[c] && bodyDistance(v, cx(c), cz(c)).d < 0.6) { this.cars[c] = 1; this.carCells.push(c); }
      }
    }
  }
  private nearest(p: Pt): number {
    const c = cell(p.x, p.z);
    if (this.open(c)) return c;
    let best = c, bd = Infinity;
    for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) {
      const x = p.x + dx, z = p.z + dz;
      if (!this.walkable(x, z)) continue;
      const d = Math.hypot(cx(cell(x, z)) - p.x, cz(cell(x, z)) - p.z);
      if (d < bd) { bd = d; best = cell(x, z); }
    }
    return best;
  }
  /** Can a body walk the straight line? */
  clear(a: Pt, b: Pt): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.4);
    for (let i = 1; i < n; i++) {
      const c = cell(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n);
      if (!this.open(c) || this.cars[c]) return false;
    }
    return true;
  }

  request(from: Pt, to: Pt): PathJob {
    const j: PathJob = { from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, path: null, dropped: false };
    this.jobs.push(j);
    return j;
  }
  /** Spends up to `budget` node expansions on the pending searches. */
  work(budget: number) {
    while (budget > 0 && this.jobs.length) {
      const j = this.jobs[0];
      if (j.dropped) { this.jobs.shift(); this.active = null; continue; }
      if (!this.active) {
        this.gen++; this.heapF.length = this.heapC.length = 0;
        const start = this.nearest(j.from), goal = this.nearest(j.to);
        this.active = { start, goal, best: start, bestH: Infinity };
        this.g[start] = 0; this.parent[start] = -1; this.stamp[start] = this.gen;
        this.push(this.h(start, goal), start);
      }
      const a = this.active;
      let done = false;
      while (budget-- > 0) {
        if (!this.heapC.length) { done = true; break; }
        const c = this.pop();
        if (this.closed[c] === this.gen) continue;
        this.closed[c] = this.gen;
        const h = this.h(c, a.goal);
        if (h < a.bestH) { a.bestH = h; a.best = c; }
        if (c === a.goal) { done = true; break; }
        this.expand(c, a.goal);
      }
      if (done) { j.path = this.trace(j, a.best); this.jobs.shift(); this.active = null; }
    }
  }
  private h(a: number, b: number) {
    const dx = Math.abs(a % N - b % N), dz = Math.abs(Math.floor(a / N) - Math.floor(b / N));
    return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * 1.08;
  }
  private expand(c: number, goal: number) {
    const x = c % N, z = Math.floor(c / N);
    for (const [dx, dz, len] of STEPS) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const n = nz * N + nx;
      if (this.closed[n] === this.gen || !this.open(n)) continue;
      if (dx && dz && (!this.open(z * N + nx) || !this.open(nz * N + x))) continue; // no cutting corners
      const g = this.g[c] + len * (this.cost[n] + (this.cars[n] ? 12 : 0));
      if (this.stamp[n] === this.gen && g >= this.g[n]) continue;
      this.stamp[n] = this.gen; this.g[n] = g; this.parent[n] = c;
      this.push(g + this.h(n, goal), n);
    }
  }
  /** Walks the parents back and pulls the string tight. */
  private trace(j: PathJob, end: number): Pt[] {
    const cells: Pt[] = [];
    for (let c = end; c >= 0; c = this.parent[c]) cells.push({ x: cx(c), z: cz(c) });
    cells.reverse();
    if (Math.hypot(cx(end) - j.to.x, cz(end) - j.to.z) < 1.2 && this.walkable(j.to.x, j.to.z)) cells.push(j.to);
    const out: Pt[] = [];
    let at: Pt = cells[0], i = 0;
    while (i < cells.length - 1) {
      let k = Math.min(cells.length - 1, i + 40);
      while (k > i + 1 && !this.clear(at, cells[k])) k -= k - i > 8 ? 3 : 1;
      k = Math.max(k, i + 1);
      at = cells[k]; out.push(at); i = k;
    }
    return out.length ? out : [j.to];
  }
  private push(f: number, c: number) {
    const F = this.heapF, C = this.heapC; let i = F.length;
    while (i > 0) { const p = (i - 1) >> 1; if (F[p] <= f) break; F[i] = F[p]; C[i] = C[p]; i = p; }
    F[i] = f; C[i] = c;
  }
  private pop(): number {
    const F = this.heapF, C = this.heapC, top = C[0], f = F.pop()!, c = C.pop()!, n = F.length;
    if (!n) return top;
    let i = 0;
    for (;;) {
      let k = i * 2 + 1; if (k >= n) break;
      if (k + 1 < n && F[k + 1] < F[k]) k++;
      if (F[k] >= f) break;
      F[i] = F[k]; C[i] = C[k]; i = k;
    }
    F[i] = f; C[i] = c;
    return top;
  }
}
const cell = (x: number, z: number) => Math.max(0, Math.min(N - 1, Math.floor(z + WORLD_HALF))) * N + Math.max(0, Math.min(N - 1, Math.floor(x + WORLD_HALF)));
const cx = (c: number) => (c % N) - WORLD_HALF + 0.5;
const cz = (c: number) => Math.floor(c / N) - WORLD_HALF + 0.5;

// ------------------------------------------------------------ streets
const LANE = 3, R = ROADS.length;
const closest = (v: number) => ROADS.reduce((b, r, i) => (Math.abs(r - v) < Math.abs(ROADS[b] - v) ? i : b), 0);

/** Drops a point onto the nearest street: the axis it runs along and the coordinate on it. */
function onStreet(p: Pt): { p: Pt; alongX: boolean; line: number } {
  const i = closest(p.x), j = closest(p.z);
  return Math.abs(ROADS[i] - p.x) < Math.abs(ROADS[j] - p.z) ? { p: { x: ROADS[i], z: p.z }, alongX: false, line: i } : { p: { x: p.x, z: ROADS[j] }, alongX: true, line: j };
}
/**
 * Waypoints for a car, on the right-hand lane, ending beside `to`. fwd is the way the car faces: turning round at once
 * costs extra, so it prefers to leave the way it points.
 */
export function roadRoute(from: Pt, fwd: Pt, to: Pt): Pt[] {
  const a = onStreet(from), b = onStreet(to);
  const ends = (s: typeof a): [number, number][] => {
    const v = s.alongX ? s.p.x : s.p.z; let k = 0;
    while (k < R - 2 && ROADS[k + 1] < v) k++;
    return s.alongX ? [[k, s.line], [k + 1, s.line]] : [[s.line, k], [s.line, k + 1]];
  };
  const at = ([i, j]: [number, number]): Pt => ({ x: ROADS[i], z: ROADS[j] });
  const len = (p: Pt, q: Pt) => Math.abs(p.x - q.x) + Math.abs(p.z - q.z);
  const back = (q: Pt) => ((q.x - a.p.x) * fwd.x + (q.z - a.p.z) * fwd.z < -2 ? 25 : 0);
  let best: Pt[] = [a.p, b.p], bl = a.alongX === b.alongX && a.line === b.line ? len(a.p, b.p) + back(b.p) : Infinity;
  for (const s of ends(a)) for (const t of ends(b)) {
    // both elbow orders of the Manhattan path between the two junctions
    for (const elbow of [[s[0], t[1]], [t[0], s[1]]] as [number, number][]) {
      const pts = [a.p, at(s), at(elbow), at(t), b.p].filter((p, i, l) => !i || len(p, l[i - 1]) > 0.5);
      let l = back(pts[1] ?? b.p);
      for (let i = 1; i < pts.length; i++) {
        l += len(pts[i], pts[i - 1]);
        if (i > 1) {
          const u = { x: pts[i - 1].x - pts[i - 2].x, z: pts[i - 1].z - pts[i - 2].z }, w = { x: pts[i].x - pts[i - 1].x, z: pts[i].z - pts[i - 1].z }, dot = u.x * w.x + u.z * w.z;
          l += dot < -1 ? 200 : Math.abs(dot) < 1 ? 8 : 0;
        }
      }
      if (l < bl) { bl = l; best = pts; }
    }
  }
  // shift every leg to its own right
  const dirs = best.slice(1).map((p, i) => { const d = Math.hypot(p.x - best[i].x, p.z - best[i].z) || 1; return { x: (p.x - best[i].x) / d, z: (p.z - best[i].z) / d }; });
  return best.map((p, i) => {
    const u = dirs[i - 1], w = dirs[i], same = u && w && Math.abs(u.x * w.x + u.z * w.z) > 0.5;
    const s = [u, same ? undefined : w].filter(Boolean) as Pt[];
    if (!s.length && w) s.push(w);
    return { x: p.x - s.reduce((n, d) => n + d.z, 0) * LANE, z: p.z + s.reduce((n, d) => n + d.x, 0) * LANE };
  });
}
