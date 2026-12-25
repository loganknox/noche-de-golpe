// Bodywork as parametric surfaces: one skin wraps nose, flank and tail; decks and greenhouse close it. Feature lines
// (arches, pillars, glass edges) are grid lines, and normals come from the surface itself, so highlights flow.
import * as THREE from 'three';
import type { CarSpec } from './carSpec.ts';
import { Kit } from './kit.ts';
import { clamp, lerp, smooth } from './util.ts';

type P3 = [number, number, number];
type Surface = (u: number, v: number) => P3;
export type Bucket = 'paint' | 'trim' | 'glass' | null;
const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const merge = (...l: number[][]) => [...new Set(l.flat().map(v => Math.round(v * 1e5) / 1e5))].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 0.004);

/** Atlas layout in metres; every chart shares one scale. */
export interface Atlas { size: number; /** pixels per metre */ s: number; half: number; H: number; top: number; blank: [number, number]; strip: number }

export class BodyShape {
  readonly plan: { x: number; z: number; nx: number; nz: number; a: number }[] = []; readonly A: number;
  constructor(readonly s: CarSpec) {
    // plan outline from nose centre round the right flank to tail centre, tabulated by arc length
    const pts: { x: number; z: number }[] = [], L = s.len / 2, N = 90;
    for (let i = 0; i <= N; i++) { const t = (i / N) * Math.PI / 2; pts.push({ x: s.hw * Math.pow(Math.sin(t), 2 / s.noseN), z: -L + s.nose * (1 - Math.pow(Math.cos(t), 2 / s.noseN)) }); }
    const z0 = -L + s.nose, z1 = L - s.tail; for (let i = 1; i < 120; i++) pts.push({ x: s.hw, z: lerp(z0, z1, i / 120) });
    for (let i = N; i >= 0; i--) { const t = (i / N) * Math.PI / 2; pts.push({ x: s.hw * Math.pow(Math.sin(t), 2 / s.tailN), z: L - s.tail * (1 - Math.pow(Math.cos(t), 2 / s.tailN)) }); }
    let a = 0; pts.forEach((p, i) => { if (i) a += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); const q = pts[Math.max(0, i - 1)], r = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(r.x - q.x, r.z - q.z) || 1; this.plan.push({ ...p, a, nx: (r.z - q.z) / l, nz: -(r.x - q.x) / l }); });
    this.plan[0].nx = 0; this.plan[0].nz = -1; const e = this.plan[this.plan.length - 1]; e.nx = 0; e.nz = 1; this.A = a;
  }
  at(a: number) {
    const p = this.plan; let lo = 0, hi = p.length - 1; a = clamp(a, 0, this.A);
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m].a <= a) lo = m; else hi = m; }
    const t = (a - p[lo].a) / Math.max(1e-9, p[hi].a - p[lo].a), k = (q: 'x' | 'z' | 'nx' | 'nz') => lerp(p[lo][q], p[hi][q], t), l = Math.hypot(k('nx'), k('nz'));
    return { x: k('x'), z: k('z'), nx: k('nx') / l, nz: k('nz') / l };
  }
  /** Arc length at a station on the flank. */
  aOf(z: number) { const p = this.plan; let i = 0; while (i < p.length - 2 && p[i + 1].z < z) i++; return lerp(p[i].a, p[i + 1].a, clamp((z - p[i].z) / Math.max(1e-6, p[i + 1].z - p[i].z))); }
  arch(z: number) { const s = this.s; let y = 0; for (const c of [s.axleF, s.axleR]) { const d = z - c; if (Math.abs(d) < s.arch) y = Math.max(y, Math.min(s.edge(z) - 0.075, s.wheelR + 0.005 + Math.sqrt(s.arch * s.arch - d * d))); } return y; }
  bottom(a: number) { const p = this.at(a), side = smooth(0.75, 0.98, p.nx); const ar = side > 0.4 ? this.arch(p.z) : 0; return Math.max(this.s.sill, ar); }
  /** Skin of the lower body at arc length a and height y; `extra` moves outwards. */
  skin(a: number, y: number, extra = 0): P3 {
    const s = this.s, p = this.at(a), f = smooth(0.35, 0.9, -p.nz), r = smooth(0.35, 0.9, p.nz), sd = 1 - f - r, top = s.edge(p.z);
    // the last centimetres roll over into the deck
    const r0 = s.round, yc = top - r0, over = clamp((y - yc) / r0), roll = r0 * (1 - Math.sqrt(1 - Math.min(0.995, over * over)));
    let inset = f * s.front(y) + r * s.rear(y) + sd * s.side(y) + roll;
    if (sd > 0) { // muscles over the wheels, waist between them
      const mid = (s.axleF + s.axleR) / 2, span = (s.axleR - s.axleF) / 2, w = Math.exp(-(((p.z - mid) / (span * 0.62)) ** 4)); inset += sd * s.pinch * w * smooth(s.sill, 0.5, y);
      for (const c of [s.axleF, s.axleR]) { const d = Math.hypot(p.z - c, y - s.wheelR) - s.arch; inset -= sd * s.flare * Math.exp(-((Math.max(0, d) / 0.13) ** 2)) * smooth(0.05, 0.2, y); }
    }
    inset += this.recess(a, y) - extra;
    return [Math.max(0, p.x - p.nx * inset), y, p.z - p.nz * inset];
  }
  /** Openings pressed into nose and tail. */
  recess(a: number, y: number) {
    const s = this.s, box = (a0: number, a1: number, y0: number, y1: number, d: number, e = 0.018) => d * smooth(a0 - e, a0 + e, a) * smooth(a1 + e, a1 - e, a) * smooth(y0 - e, y0 + e, y) * smooth(y1 + e, y1 - e, y), b = this.A - a;
    if (s.type === 'sport') return box(-1, 0.42, 0.2, 0.33, 0.07) + box(0.55, 0.86, 0.2, 0.36, 0.06) + box(1.9, 2.0, 5, 6, 0) + (b < 1 ? box(this.A - 0.72, this.A + 1, 0.62, 0.74, 0.035) : 0);
    if (s.type === 'van') return box(-1, 0.72, 0.62, 0.8, 0.03) + box(-1, 0.6, 0.34, 0.46, 0.05) + (b < 0.06 ? 0.006 : 0);
    return box(-1, 0.5, s.sill + 0.31, s.sill + 0.425, 0.04) + box(-1, 0.62, s.sill + 0.06, s.sill + 0.19, 0.055) + (b < 1.2 ? box(this.A - 0.3, this.A + 1, 0.68, 0.8, 0.018) : 0);
  }
  deckEdge(a: number): P3 { const p = this.at(a), y = this.s.edge(p.z) - 0.0008; return this.skin(a, y); }
  /** Half width of the deck at a station and its height across. */
  deckY(x: number, z: number, xe: number) { const s = this.s, k = clamp(x / Math.max(0.05, xe)); return s.edge(z) - 0.001 + s.crown(z) * smooth(0, 0.5, xe) * (1 - Math.pow(k, 2.4)) + (s.type === 'sport' ? 0.028 * Math.exp(-(((x - xe * 0.8) / 0.16) ** 2)) * smooth(-2.1, -1.5, z) * smooth(-0.75, -1.1, z) * (1 - k ** 8) : 0.012 * smooth(0.52, 0.6, k) * smooth(0.95, 0.7, k) * smooth(-s.len / 2 + 0.1, -s.len / 2 + 0.6, z) * smooth(s.a0, s.a0 - 0.3, z)); }
  private edgeCache = new Map<number, number>();
  xEdge(z: number) { const k = Math.round(z * 1e4), o = this.edgeCache.get(k); if (o !== undefined) return o; let a = this.aOf(z), e = this.deckEdge(a); for (let i = 0; i < 4; i++) { a += z - e[2]; e = this.deckEdge(a); } const v = e[0]; // the edge is inset, so the station moves
    this.edgeCache.set(k, v); return v; }
  xBase(z: number) { const s = this.s; return this.xEdge(clamp(z, s.a0, s.c0)) - s.shelf; }
  baseY(z: number) { return this.deckY(this.xBase(z), z, this.xEdge(z)); }
  /** Roof rail: climbs the A pillar, runs along the roof and drops down the C pillar. */
  railY(z: number) {
    const s = this.s, b0 = this.baseY(s.a0), b1 = this.baseY(s.c0), up = clamp((z - s.a0) / (s.a1 - s.a0)), dn = clamp((s.c0 - z) / (s.c0 - s.c1)), arc = 0.02 * Math.sin(Math.PI * clamp((z - s.a1) / (s.c1 - s.a1)));
    const ease = (t: number, p: number) => 1 - Math.pow(1 - t, p); // slightly bowed screen
    return z < s.a1 ? lerp(b0, s.rail, ease(up, 1.22)) : z > s.c1 ? lerp(b1, s.rail, ease(dn, s.type === 'van' ? 1.05 : 1.45)) : s.rail + arc;
  }
  railX(z: number) { return this.xBase(z) - this.s.tumble * (this.railY(z) - this.baseY(z)); }
  /** Side glass and pillars, v from belt to rail. */
  flank: Surface = (z, v) => { const y0 = this.baseY(z), y1 = this.railY(z), h = y1 - y0; return [lerp(this.xBase(z), this.railX(z), v) + Math.sin(Math.PI * v) * 0.03 * smooth(0, 0.3, h) - 0.02 * Math.pow(v, 6) * smooth(0.1, 0.3, h), lerp(y0, y1, v), z]; };
  /** Screen, roof and rear window, t from the rail to the centre line. */
  roof: Surface = (z, t) => {
    const s = this.s, k = 1 - Math.pow(1 - t, 2.1), f = 1 - smooth(s.a0, s.a1 + 0.35, z), r = smooth(s.c1 - 0.3, s.c0, z), x = this.railX(z) * (1 - t), zz = z - s.bowF * f * k + s.bowR * r * k;
    const base = z <= s.a1 ? clamp((s.a1 - z) / (s.a1 - s.a0)) : clamp((z - s.c1) / (s.c0 - s.c1)), K = s.roofK * (1 - base) ** 0.8, onDeck = base > 0 ? this.deckY(x, zz, this.xEdge(zz)) - this.baseY(z) : 0;
    return [x, this.railY(z) + K * (1 - Math.pow(1 - t, 2.6)) + onDeck * base ** 3, zz];
  };
  /** Where the deck stops because the cabin opens. */
  deckInner(z: number) {
    const s = this.s, q0 = s.a0 - s.bowF, q1 = s.c0 + s.bowR; if (z <= q0 || z >= q1) return 0;
    const inv = (d: number) => Math.sqrt(clamp(d)) ; // inverse of the bow, close enough to hide under the seal
    if (z < s.a0) return this.xBase(s.a0) * inv((z - q0) / s.bowF); if (z > s.c0) return this.xBase(s.c0) * inv((q1 - z) / s.bowR); return this.xBase(z);
  }
}

export interface BuiltCar { body: THREE.BufferGeometry; glass: THREE.BufferGeometry }
export type Tone = Record<'paint' | 'trim', { c: P3; s: P3 }>;
const TONE: Tone = { paint: { c: [1, 1, 1], s: [1, 0, 0] }, trim: { c: [0.02, 0.021, 0.024], s: [0.35, 0, 0] } };

/** Emits a mirrored grid of a surface into the kits. */
export function patch(out: { body: Kit; glass: Kit }, f: Surface, us: number[], vs: number[], bucket: (u: number, v: number) => Bucket, uv: (u: number, v: number, p: P3) => [number, number], blank: [number, number], o: { flip?: boolean; inner?: number; tone?: Tone[keyof Tone]; normal?: (p: P3, u: number, v: number) => P3 } = {}) {
  const nu = us.length, nv = vs.length, P: P3[] = [], N: P3[] = [], e = 0.003, flip = o.flip !== false, du = us[nu - 1] - us[0], dv = vs[nv - 1] - vs[0];
  for (const u of us) for (const v of vs) {
    P.push(f(u, v)); if (o.normal) { N.push(o.normal(P[P.length - 1], u, v)); continue; }
    const eu = e * Math.min(1, du), ev = e * dv, a = f(Math.min(us[nu - 1], u + eu), v), b = f(Math.max(us[0], u - eu), v), c = f(u, Math.min(vs[nv - 1], v + ev)), d = f(u, Math.max(vs[0], v - ev));
    const x1 = a[0] - b[0], y1 = a[1] - b[1], z1 = a[2] - b[2], x2 = c[0] - d[0], y2 = c[1] - d[1], z2 = c[2] - d[2], k = flip ? -1 : 1;
    let n: P3 = [(y1 * z2 - z1 * y2) * k, (z1 * x2 - x1 * z2) * k, (x1 * y2 - y1 * x2) * k]; const l = Math.hypot(...n);
    if (l < 1e-9) n = N.length ? N[N.length - 1] : [0, 1, 0]; else n = [n[0] / l, n[1] / l, n[2] / l]; N.push(n);
  }
  const id = (i: number, j: number) => i * nv + j, sink = o.inner ?? 0;
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
    const um = (us[i] + us[i + 1]) / 2, vm = (vs[j] + vs[j + 1]) / 2, b = bucket(um, vm); if (!b) continue;
    const q = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)], tri = [0, 1, 2, 0, 2, 3], uvq = [[us[i], vs[j]], [us[i + 1], vs[j]], [us[i + 1], vs[j + 1]], [us[i], vs[j + 1]]];
    const kit = b === 'glass' ? out.glass : out.body, t = o.tone ?? (b === 'glass' ? TONE.trim : TONE[b]), d = (b === 'glass' ? 0.009 : 0) + sink;
    for (const m of [1, -1]) for (let k = 0; k < 6; k++) {
      const w = tri[(m < 0) !== flip !== sink > 0.012 ? [0, 2, 1, 3, 5, 4][k] : k], p = P[q[w]], n = N[q[w]], g = sink > 0.012 ? -1 : 1;
      kit.push([(p[0] - n[0] * d) * m, p[1] - n[1] * d, p[2] - n[2] * d], [n[0] * m * g, n[1] * g, n[2] * g], b === 'paint' && !o.tone ? uv(uvq[w][0], uvq[w][1], p) : blank, t.c, t.s);
    }
  }
}

export function buildShell(shape: BodyShape, at: Atlas, body: Kit, detail: number) {
  const s = shape.s, glass = new Kit(), out = { body, glass }, n = (k: number) => Math.max(2, Math.round(k * detail)), blank = at.blank, L = s.len / 2;
  const wrap = (a: number, y: number): [number, number] => { const second = a > at.half; return [((second ? a - at.half : a) * at.s) / at.size, 1 - ((second ? at.H : 0) + (at.H - y)) * at.s / at.size]; };
  const topUV = (_u: number, _v: number, p: P3): [number, number] => [((p[2] + L) * at.s) / at.size, 1 - (2 * at.H + at.strip + p[0]) * at.s / at.size];

  // --- wrap-around skin; stations crowd at arches and corners, rows at the feature heights
  const zf = shape.aOf(-L + s.nose), zr = shape.aOf(L - s.tail), arcs = [s.axleF, s.axleR].flatMap(c => [...range(-1, 1, n(20)).map(t => Math.sin((t * Math.PI) / 2)), ...(detail > 0.8 ? [1.03, 1.08, 1.15, 1.24, 1.36].flatMap(r => [r, -r]) : [1.15, -1.15])].map(t => shape.aOf(c + t * s.arch)));
  const us = merge(range(0, zf, n(26)), range(zf, zr, n(26)), range(zr, shape.A, n(24)), arcs, [at.half], range(s.a0 - s.bowF, s.a0, n(8)).map(z => shape.aOf(z)), range(s.c0, s.c0 + s.bowR, n(6)).map(z => shape.aOf(z)));
  const vs = merge(range(0, 0.82, n(20)), [0.88, 0.92, 0.955, 0.98, 1]);
  const skin: Surface = (a, v) => { const y0 = shape.bottom(a); return shape.skin(a, lerp(y0, s.edge(shape.at(a).z) - 0.0008, v)); };
  patchSkin(shape, out, skin, us, vs, wrap, blank);
  // --- decks share the skin's stations, so their rims coincide
  const deck: Surface = (a, t) => { const e = shape.deckEdge(a), xi = Math.min(shape.deckInner(e[2]), e[0]), x = lerp(e[0], xi, t); return [x, shape.deckY(x, e[2], e[0]) + (e[1] - shape.deckY(e[0], e[2], e[0])) * (1 - t) ** 3, e[2]]; };
  const normal = (p: P3): P3 => { const h = 0.02, y = (x: number, z: number) => shape.deckY(x, z, Math.max(Math.abs(x), shape.xEdge(z))), gx = (y(p[0] + h, p[2]) - y(p[0] - h, p[2])) / (2 * h), z0 = Math.max(-L + 0.14, p[2]), gz = (y(p[0], Math.min(z0 + h, L - 0.1)) - y(p[0], z0 - h)) / (2 * h), l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; };
  patch(out, deck, us, merge(range(0, 0.4, n(8)), range(0.4, 1, n(6))), () => 'paint', topUV, blank, { normal });

  // --- greenhouse
  const inPillar = (z: number) => s.pillars.some(p => z > p[0] && z < p[1]), gz = merge(range(s.a0, s.a1, n(12)), range(s.a1, s.c1, n(10)), range(s.c1, s.c0, n(12)), s.pillars.flat(), [s.glassTo, s.a0 + 0.16, s.c0 - 0.1]);
  const edge = (z: number) => clamp(0.032 / Math.max(0.03, shape.railY(z) - shape.baseY(z)), 0, 0.5);
  const rows = [0, 0.001, ...range(0.002, 0.998, n(8)), 0.999, 1];
  const side: Surface = (z, v) => { const e = edge(z), w = v <= 0.001 ? (v / 0.001) * e : v >= 0.999 ? 1 - ((1 - v) / 0.001) * e : e + ((v - 0.001) / 0.998) * (1 - 2 * e); return shape.flank(z, w); };
  const sideKind = (z: number, v: number): Bucket => { const frame = v < 0.001 || v > 0.999; if (z > s.glassTo) return 'paint'; if (shape.railY(z) - shape.baseY(z) < 0.09) return 'trim'; if (frame) return 'trim'; return inPillar(z) ? 'trim' : 'glass'; };
  patch(out, side, gz, rows, sideKind, (_u, _v, p) => wrap(shape.aOf(p[2]), p[1]), blank);
  const cut = [s.a0 + 0.03, s.a1 - 0.03, ...(s.type === 'van' ? [s.c1 + 0.014, s.c0 - 0.03] : [s.c1 + 0.05, s.c0 - 0.035])], rz = merge(gz, cut), post = 0.05 / 0.62;
  const roofKind = (z: number, t: number): Bucket => (z > cut[0] && z < cut[1]) || (z > cut[2] && z < cut[3]) ? (t < post ? 'paint' : s.type === 'van' && z > 0 && t > 0.94 ? 'paint' : 'glass') : z < cut[0] || z > cut[3] ? 'trim' : 'paint';
  const ts = merge([0, post * 0.3, post], range(post, 1, n(9)), [0.94]);
  patch(out, shape.roof, rz, ts, roofKind, topUV, blank);
  if (detail > 0.8) { // headliner and inner pillars, seen through the glass
    const tone = { c: [0.05, 0.05, 0.055] as P3, s: [0.95, 0, 0] as P3 };
    patch(out, shape.roof, rz, ts, (z, t) => (roofKind(z, t) === 'glass' ? null : 'paint'), topUV, blank, { inner: 0.03, tone }); patch(out, side, gz, rows, (z, v) => (sideKind(z, v) === 'glass' ? null : 'paint'), topUV, blank, { inner: 0.03, tone });
  }
  // --- wheel wells
  for (const c of [s.axleF, s.axleR]) {
    const arc = range(-1, 1, n(18)).map(t => c + Math.sin((t * Math.PI) / 2) * (s.arch - 0.002)), well: Surface = (z, v) => { const a = shape.aOf(z), y = Math.max(s.sill, shape.arch(z)), p = shape.skin(a, y); return [lerp(p[0], s.hw - 0.34, v), y + 0.03 * smooth(0, 0.15, v), p[2]]; };
    patch(out, well, arc, [0, 0.05, 0.12, 0.3, 1], () => 'trim', () => blank, blank, { flip: false, tone: { c: [0.012, 0.012, 0.014], s: [0.9, 0, 0] } });
  }
  return glass;
}
/** The skin is mostly paint; black sills and lower lips are painted in the texture. */
function patchSkin(shape: BodyShape, out: { body: Kit; glass: Kit }, f: Surface, us: number[], vs: number[], wrap: (a: number, y: number) => [number, number], blank: [number, number]) {
  // the two halves of the wrap live in different atlas rows, so they are emitted separately
  // normals at constant height: grid rows bend sharply around the arches and must not show in the shading
  const skinNormal = (_p: P3, a: number, v: number): P3 => { const y = lerp(shape.bottom(a), shape.s.edge(shape.at(a).z) - 0.0008, v), h = 0.004, p = shape.skin(Math.max(0, a - h), y), q = shape.skin(Math.min(shape.A, a + h), y), r = shape.skin(a, y - h), t = shape.skin(a, y + h * 0.5), A = q.map((c, i) => c - p[i]), B = t.map((c, i) => c - r[i]), n: P3 = [B[1] * A[2] - B[2] * A[1], B[2] * A[0] - B[0] * A[2], B[0] * A[1] - B[1] * A[0]], l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l]; };
  const half = us.indexOf(us.reduce((b, u) => (Math.abs(u - shape.A / 2) < Math.abs(b - shape.A / 2) ? u : b)));
  patch(out, f, us.slice(0, half + 1), vs, () => 'paint', (a, _v, p) => wrap(Math.min(a, shape.A / 2 - 1e-6), p[1]), blank, { normal: skinNormal });
  patch(out, f, us.slice(half), vs, () => 'paint', (a, _v, p) => wrap(Math.max(a, shape.A / 2 + 1e-6), p[1]), blank, { normal: skinNormal });
}
