// Clothed bodies: sculpted with fields, skinned analytically, textured by front/back projection.
import * as THREE from 'three';
import { Sculpt, type SdfMesh, type V3 } from './sdf.ts';
import { B, HAND, J, handRest } from './rig.ts';
import { clamp, curve, noise3, smooth } from './util.ts';

export type Outfit = 'suit' | 'hoodie' | 'tactical' | 'cop';
/** Half extent of the front/back projection: x -0.9..0.9, y 0..1.8. */
export const PROJ = 0.9;

const TORSO = 0, ARM_R = 1, ARM_L = 2, LEG_R = 3, LEG_L = 4;
const m = (s: number, p: V3): V3 => [p[0] * s, p[1], p[2]];

function legs(root: Sculpt, o: Outfit) {
  const suit = o === 'suit', loose = suit ? 0 : 0.006;
  for (const [sd, part] of [[1, LEG_R], [-1, LEG_L]] as const) {
    root.nest(s => {
    s.part = part;
    const leg = (pts: [number, number, number, number][], k: number) => s.chain(pts.map(p => [p[0] * sd, p[1], p[2], p[3]] as const), { k });
    leg([[0.088, 0.9, 0.004, 0.09 + loose], [0.099, 0.7, -0.008, 0.077 + loose], [0.105, 0.52, -0.014, 0.06 + loose]], 0.03);
    leg([[0.105, 0.52, -0.014, 0.06 + loose], [0.108, 0.37, 0.01, 0.059 + loose], [0.11, suit ? 0.085 : 0.2, 0.014, suit ? 0.054 : 0.054]], 0.03);
    s.ball(m(sd, [0.075, 0.925, 0.05]), [0.085, 0.09, 0.075], { k: 0.05 });
    if (o === 'hoodie') s.box(m(sd, [0.178, 0.66, 0.0]), [0.018, 0.075, 0.055], 0.012, { k: 0.012 });
    if (o === 'tactical' || o === 'cop') {
      s.box(m(sd, [0.176, 0.67, 0.004]), [0.016, 0.08, 0.055], 0.01, { k: 0.01 });
      s.ball(m(sd, [0.105, 0.515, -0.055]), [0.052, 0.072, 0.034], { k: 0.01 }); // knee pad
      s.ball(m(sd, [0.105, 0.52, -0.088]), [0.03, 0.044, 0.014], { k: 0.008 });
    }
    // shoes
    const x = 0.112;
    if (suit) {
      s.limb(m(sd, [x, 0.052, 0.04]), m(sd, [x + 0.003, 0.034, -0.1]), 0.041, 0.036, { k: 0.01 });
      s.ball(m(sd, [x + 0.003, 0.02, -0.13]), [0.04, 0.034, 0.075], { k: 0.03 });
      s.box(m(sd, [x + 0.002, 0.011, -0.06]), [0.038, 0.013, 0.138], 0.012, { k: 0.012 }); s.box(m(sd, [x, 0.012, 0.045]), [0.034, 0.014, 0.034], 0.008, { k: 0.006 });
    } else {
      s.chain([[x * sd, 0.25, 0.012, 0.056], [x * sd, 0.12, 0.016, 0.05], [x * sd, 0.07, 0.03, 0.053]], { k: 0.012 });
      s.torus(m(sd, [x, 0.253, 0.012]), 0.053, 0.009, { k: 0.008 });
      s.limb(m(sd, [x, 0.075, 0.0]), m(sd, [x + 0.004, 0.045, -0.11]), 0.05, 0.045, { k: 0.03 });
      s.ball(m(sd, [x + 0.004, 0.037, -0.128]), [0.048, 0.045, 0.073], { k: 0.03 });
      s.box(m(sd, [x + 0.003, 0.019, -0.056]), [0.045, 0.021, 0.142], 0.017, { k: 0.007 });
    }
    }, 0.006);
  }
}

function arms(s: Sculpt, o: Outfit) {
  const f = o === 'hoodie' ? 1.12 : o === 'cop' ? 1.0 : 1.04;
  for (const [sd, part] of [[1, ARM_R], [-1, ARM_L]] as const) {
    s.part = part;
    const a = (pts: number[][], k: number) => s.chain(pts.map(p => [p[0] * sd, p[1], p[2], p[3] * f] as const), { k });
    s.ball(m(sd, [0.178, 1.432, 0.01]), [0.058 * f, 0.056, 0.06 * f], { k: 0.05 });
    a([[0.182, 1.435, 0.01, 0.052], [0.262, 1.338, 0.016, 0.05], [0.362, 1.215, 0.022, 0.043]], 0.04);
    a([[0.362, 1.215, 0.022, 0.043], [0.425, 1.136, 0.006, 0.043], [0.509, 1.03, -0.01, o === 'suit' ? 0.036 : 0.033]], 0.02);
    const along = (t: number, r: number): number[] => [J.elbow[0] + (J.wrist[0] - J.elbow[0]) * t, J.elbow[1] + (J.wrist[1] - J.elbow[1]) * t, J.elbow[2] + (J.wrist[2] - J.elbow[2]) * t, r];
    if (o === 'suit') a([along(0.95, 0.031), along(1.0, 0.031)], 0.004); // shirt cuff
    else if (o === 'hoodie') a([along(0.88, 0.036), along(0.97, 0.034)], 0.006);
    else a([along(0.86, 0.038), along(0.93, 0.038)], 0.006); // glove strap
    if (o === 'cop' || o === 'tactical') s.ball(m(sd, [0.371, 1.211, 0.05]), [0.032, 0.043, 0.02], { k: 0.014, rot: [0, 0, 0.7 * sd] }); // elbow pad
  }
}

function torso(s: Sculpt, o: Outfit) {
  s.part = TORSO;
  s.column(0.86, 1.03, () => ({ rx: 0.155, rz: 0.112, cx: 0, cz: 0.008 }), 2.3, { k: 0.05 }); s.ball([0, 0.885, 0.012], [0.11, 0.075, 0.1], { k: 0.06 }); // pelvis
  const fat = o === 'hoodie' ? 0.014 : o === 'suit' ? 0.006 : 0;
  const rx = curve(o === 'suit' ? [[0.84, 0.188], [0.95, 0.182], [1.08, 0.158], [1.22, 0.172], [1.34, 0.188], [1.42, 0.17], [1.48, 0.105], [1.53, 0.066]]
    : o === 'hoodie' ? [[0.92, 0.172], [0.96, 0.182], [1.08, 0.176], [1.22, 0.182], [1.34, 0.192], [1.42, 0.172], [1.48, 0.11], [1.53, 0.074]]
      : [[0.94, 0.162], [1.02, 0.158], [1.08, 0.156], [1.22, 0.17], [1.34, 0.186], [1.42, 0.168], [1.48, 0.103], [1.53, 0.066]]);
  const rz = curve([[0.84, 0.135], [0.95, 0.13], [1.08, 0.112], [1.22, 0.122], [1.34, 0.128], [1.42, 0.112], [1.48, 0.084], [1.53, 0.068]]);
  const cz = curve([[0.85, 0.01], [1.1, -0.002], [1.3, 0.002], [1.44, 0.014], [1.53, 0.018]]);
  const y0 = o === 'suit' ? 0.85 : o === 'hoodie' ? 0.93 : 0.95;
  s.column(y0, 1.53, y => ({ rx: rx(y) + fat, rz: rz(y) + fat, cx: 0, cz: cz(y) }), 2.35, { k: 0.007 });
  for (const sd of [1, -1]) {
    s.ball([0.075 * sd, 1.355, -0.066], [0.09, 0.075, 0.048], { k: 0.06 });
    s.ball([0.085 * sd, 1.37, 0.085], [0.08, 0.09, 0.045], { k: 0.05 });
    s.limb([0.035 * sd, 1.52, 0.022], [0.168 * sd, 1.462, 0.012], 0.034, 0.036, { k: 0.05 });
  }
  s.limb([0, 1.47, 0.022], [0, 1.6, 0.004], 0.062, 0.054, { k: 0.03 });
  if (o === 'suit') {
    s.ball([0, 0.815, -0.15], [0.05, 0.13, 0.06], { sub: true, k: 0.02 }); // open jacket front
    s.torus([0, 1.512, 0.014], 0.066, 0.013, { k: 0.008, rot: [0.28, 0, 0], scale: [1, 1.7, 1] });
  }
  if (o === 'hoodie') {
    s.torus([0, 0.955, 0.008], 0.155, 0.02, { k: 0.012, scale: [1.09, 1, 0.8] }); // ribbed hem
    s.box([0, 1.07, -0.122], [0.115, 0.07, 0.022], 0.018, { k: 0.012, rot: [-0.06, 0, 0] }); // front pocket
    s.torus([0, 1.505, 0.012], 0.078, 0.026, { k: 0.025, rot: [0.3, 0, 0] });
  }
  if (o === 'tactical') {
    s.torus([0, 1.53, 0.014], 0.063, 0.016, { k: 0.012, rot: [0.2, 0, 0], scale: [1, 2.3, 1] }); // stand collar
    belt(s);
    s.box([0, 1.2, -0.13], [0.135, 0.085, 0.02], 0.014, { k: 0.008, rot: [0.04, 0, 0] });
    for (let i = -1; i <= 1; i++) s.box([i * 0.082, 1.195, -0.158], [0.035, 0.066, 0.02], 0.008, { k: 0.004 });
    straps(s, 0.022, 1.28);
    s.column(1.13, 1.26, y => ({ rx: rx(y) + 0.013, rz: rz(y) + 0.013, cx: 0, cz: cz(y) }), 2.5, { k: 0.006 });
  }
  if (o === 'cop') {
    belt(s);
    // plate carrier
    s.column(1.06, 1.25, y => ({ rx: rx(y) + 0.02, rz: rz(y) + 0.022, cx: 0, cz: cz(y) }), 2.7, { k: 0.008 });
    s.box([0, 1.265, -0.112], [0.138, 0.17, 0.046], 0.028, { k: 0.016, rot: [0.03, 0, 0] });
    s.box([0, 1.27, 0.108], [0.146, 0.19, 0.046], 0.028, { k: 0.016, rot: [0.05, 0, 0] });
    for (let i = 0; i < 3; i++) s.box([-0.085 + i * 0.066, 1.145, -0.172], [0.028, 0.058, 0.021], 0.009, { k: 0.004 });
    s.box([0.108, 1.15, -0.158], [0.026, 0.045, 0.024], 0.01, { k: 0.004 });
    straps(s, 0.021, 1.4);
    s.box([-0.112, 1.355, -0.168], [0.025, 0.048, 0.018], 0.008, { k: 0.003 }); // radio
    s.limb([-0.128, 1.4, -0.168], [-0.134, 1.5, -0.155], 0.006, 0.004, { k: 0.002 });
    s.torus([0, 1.535, 0.014], 0.06, 0.012, { k: 0.01, rot: [0.25, 0, 0], scale: [1, 1.6, 1] });
  }
}
function belt(s: Sculpt) {
  s.column(0.985, 1.03, () => ({ rx: 0.176, rz: 0.134, cx: 0, cz: 0.004 }), 2.4, { k: 0.004 });
  s.box([0, 1.008, -0.135], [0.032, 0.026, 0.012], 0.006, { k: 0.003 });
  for (const [x, z, a] of [[0.13, -0.095, -0.9], [-0.13, -0.095, 0.9], [-0.09, 0.115, 0], [0.09, 0.115, 0], [-0.182, 0.02, 1.57]]) s.box([x, 1.0, z], [0.033, 0.045, 0.02], 0.009, { k: 0.004, rot: [0, a, 0] });
  s.box([0.196, 0.93, 0.0], [0.02, 0.085, 0.042], 0.012, { k: 0.005, rot: [0.12, 0, 0.03] }); // holster
  s.box([0.2, 1.0, 0.018], [0.014, 0.035, 0.022], 0.008, { k: 0.006, rot: [0.3, 0, 0] });
}
function straps(s: Sculpt, w: number, front: number) {
  const r = w + 0.006; // wide band sunk in the shoulder, so only its flat top shows
  for (const sd of [1, -1]) s.chain([[0.09 * sd, front, -0.125, r], [0.098 * sd, 1.44, -0.092, r], [0.104 * sd, 1.492, -0.035, r], [0.105 * sd, 1.5, 0.02, r], [0.098 * sd, 1.45, 0.088, r], [0.09 * sd, 1.36, 0.118, r]], { k: 0.006 });
}

/** Cloth folds bunch at elbows, knees, waist and ankles and stay calm elsewhere. */
function folds(o: Outfit) {
  const g = o === 'hoodie' ? 1.35 : o === 'suit' ? 0.85 : 1;
  return (x: number, y: number, z: number, part: number) => {
    const ax = Math.abs(x);
    if (part === TORSO) {
      if (o === 'cop' && y > 1.04) return 0;
      const waist = Math.exp(-(((y - 1.08) / 0.09) ** 2)) + 0.25;
      return noise3(x * 11 + 4, y * 34 + ax * 26, z * 9) * 0.0042 * waist * g * smooth(1.5, 1.42, y);
    }
    if (part <= ARM_L) {
      const t = (ax - 0.182) / 0.34, e = Math.exp(-(((t - 0.5) / 0.17) ** 2)) + 0.55 * Math.exp(-(((t - 0.95) / 0.12) ** 2)) + 0.22;
      return noise3((ax + y) * 9, (ax - y) * 40, z * 16 + x * 3) * 0.0055 * e * g;
    }
    if (y < (o === 'suit' ? 0.08 : 0.27)) return 0;
    const knee = Math.exp(-(((y - 0.5) / 0.09) ** 2)), foot = Math.exp(-(((y - (o === 'suit' ? 0.13 : 0.31)) / 0.07) ** 2)), hip = Math.exp(-(((y - 0.86) / 0.07) ** 2));
    return noise3(x * 12, y * 27 + ax * 30 + z * 22, z * 11 + x * 5) * 0.0055 * (knee * 0.75 + foot * 1.15 + hip * 0.7 + 0.12) * g;
  };
}

function hand(h: number): SdfMesh {
  const s = new Sculpt();
  s.box([0, -0.05, 0.001], [0.0165, 0.05, 0.043], 0.0155, { k: 0.01 });
  s.ball([-0.006, -0.042, -0.026], [0.02, 0.036, 0.02], { k: 0.018 }); // thumb base
  s.limb([0, 0.022, 0], [0, -0.02, 0], 0.0315, 0.03, { k: 0.02, scale: [0.86, 1, 1] });
  const L = [0.068, 0.076, 0.07, 0.055], z0 = [-0.0315, -0.0105, 0.0105, 0.0305], r = [0.0106, 0.011, 0.0104, 0.0094];
  for (let i = 0; i < 4; i++) {
    const y = -0.093 + Math.abs(i - 1.1) * 0.0045, a: V3 = [0.001, y, z0[i]], b: V3 = [-0.007, y - L[i] * 0.52, z0[i] * 1.03], c: V3 = [-0.022, y - L[i] * 0.96, z0[i] * 1.02];
    s.limb(a, b, r[i] + 0.0012, r[i], { k: 0.0035 }); s.limb(b, c, r[i], r[i] - 0.0014, { k: 0.003 });
    s.ball([0.012, y + 0.004, z0[i]], [0.0085, 0.0125, 0.0095], { k: 0.004 }); // knuckle guard
  }
  s.limb([-0.006, -0.03, -0.034], [-0.02, -0.066, -0.056], 0.0145, 0.0125, { k: 0.01 });
  s.limb([-0.02, -0.066, -0.056], [-0.028, -0.095, -0.06], 0.0125, 0.0105, { k: 0.004 });
  return s.mesh([-0.05, -0.19, -0.085], [0.045, 0.045, 0.06], h);
}

// ---- assembly
type Weights = (x: number, y: number, z: number, part: number, out: Map<number, number>) => void;
export interface Surf { c: readonly [number, number, number]; /** roughness factor */ r?: number; m?: number; /** glow */ e?: number }
/** `side` decides which of two UV charts a triangle uses, from the summed corner position and normal. */
export interface SkinPart { mesh: SdfMesh; weights: Weights; uv: (x: number, y: number, z: number, front: boolean) => [number, number]; surf?: (part: number) => Surf; side: (px: number, nz: number) => boolean; /** Parts that take no texture and sample `blankUv` instead. */ plain?: (part: number) => boolean; blankUv?: [number, number] }

/** Compiles sculpted parts to one skinned geometry. Vertices are duplicated along the seam between UV charts. */
export function skinned(parts: SkinPart[]): THREE.BufferGeometry {
  const P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], F: number[] = [], SI: number[] = [], SW: number[] = [], I: number[] = [], w = new Map<number, number>();
  for (const { mesh: g, weights, uv, surf, side, plain, blankUv = [0, 0] } of parts) {
    const seen = new Map<number, number>();
    const vert = (v: number, front: boolean, bare: boolean, part: number) => {
      const key = v * 4 + +front + (bare ? 2 : 0), old = seen.get(key); if (old !== undefined) return old;
      const id = P.length / 3, x = g.pos[v * 3], y = g.pos[v * 3 + 1], z = g.pos[v * 3 + 2]; seen.set(key, id);
      P.push(x, y, z); N.push(g.nor[v * 3], g.nor[v * 3 + 1], g.nor[v * 3 + 2]); U.push(...(bare ? blankUv : uv(x, y, z, front)));
      const f = surf?.(bare ? part : g.part[v]), t = f?.c ?? [1, 1, 1], a = g.ao[v]; C.push(t[0] * a, t[1] * a, t[2] * a); F.push(f?.r ?? 1, f?.m ?? 0, f?.e ?? 0);
      w.clear(); weights(x, y, z, g.part[v], w);
      const top = [...w].filter(e => e[1] > 0.004).sort((p, q) => q[1] - p[1]).slice(0, 4), sum = top.reduce((q, e) => q + e[1], 0) || 1;
      for (let i = 0; i < 4; i++) { SI.push(top[i]?.[0] ?? 0); SW.push((top[i]?.[1] ?? 0) / sum); }
      return id;
    };
    for (let i = 0; i < g.idx.length; i += 3) {
      const [a, b, c] = [g.idx[i], g.idx[i + 1], g.idx[i + 2]], front = side(g.pos[a * 3] + g.pos[b * 3] + g.pos[c * 3], g.nor[a * 3 + 2] + g.nor[b * 3 + 2] + g.nor[c * 3 + 2]);
      const bare = !!plain && +plain(g.part[a]) + +plain(g.part[b]) + +plain(g.part[c]) > 1;
      const part = bare && plain(g.part[a]) ? g.part[a] : g.part[b];
      I.push(vert(a, front, bare, part), vert(b, front, bare, part), vert(c, front, bare, part));
    }
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); o.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  o.setAttribute('aSurf', new THREE.Float32BufferAttribute(F, 3));
  o.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); o.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4)); o.setIndex(I);
  o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4);
  return o;
}

const armDir = new THREE.Vector3(...J.elbow).sub(new THREE.Vector3(...J.shoulder)).normalize();
const foreDir = new THREE.Vector3(...J.wrist).sub(new THREE.Vector3(...J.elbow)); const foreLen = foreDir.length(); foreDir.normalize();
const midDir = armDir.clone().add(foreDir).normalize();
const dot = (d: THREE.Vector3, o: V3, x: number, y: number, z: number) => (x - o[0]) * d.x + (y - o[1]) * d.y + (z - o[2]) * d.z;

export const bodyWeights: Weights = (x, y, z, part, out) => {
  const add = (b: number, w: number) => { if (w > 0) out.set(b, (out.get(b) ?? 0) + w); };
  const right = x >= 0, ax = Math.abs(x), R = (a: number, b: number) => (right ? a : b);
  // arm: how far along, and how much the point belongs to it rather than to the ribs
  const t = dot(armDir, J.shoulder, ax, y, z), rx = ax - J.shoulder[0] - armDir.x * t, ry = y - J.shoulder[1] - armDir.y * t, rz = z - J.shoulder[2] - armDir.z * t;
  const dArm = Math.hypot(rx, ry, rz) - 0.055, dRib = Math.hypot(ax / 0.18, (z - 0.003) / 0.125) - 1;
  const isLeg = part === LEG_R || part === LEG_L;
  const arm = isLeg || y < 0.96 && part === TORSO ? 0 : smooth(-0.065, 0.06, t) * (part === ARM_R || part === ARM_L ? smooth(-0.35, 0.1, dRib * 0.6 + 0.12 - dArm) : smooth(0.02, -0.03, dArm) * smooth(-0.25, 0.05, dRib));
  if (arm > 0) {
    const fore = smooth(-0.045, 0.045, dot(midDir, J.elbow, ax, y, z)), f = dot(foreDir, J.elbow, ax, y, z), tw = smooth(0.25, 0.95, f / foreLen);
    add(R(B.armR, B.armL), arm * (1 - fore)); add(R(B.foreR, B.foreL), arm * fore * (1 - tw)); add(R(B.twistR, B.twistL), arm * fore * tw);
  }
  const rest = 1 - arm; if (rest <= 0) return;
  // legs split along the groin crease
  let leg = smooth(-0.07, 0.07, (ax - J.hip[0]) * 0.5 - (y - 0.925) * 0.86); if (!isLeg) leg *= y < 0.98 ? 0.72 : 0.4;
  if (y > 1.06) leg = 0;
  if (leg > 0) {
    const shin = smooth(0.565, 0.455, y), foot = smooth(0.135, 0.075, y), toe = smooth(-0.075, -0.13, z) * foot;
    const sideR = part === LEG_R ? 1 : part === LEG_L ? 0 : smooth(-0.05, 0.05, x);
    for (const [S, w] of [['R', sideR], ['L', 1 - sideR]] as const) {
      const q = rest * leg * w; if (q <= 0) continue;
      add(B[`thigh${S}`], q * (1 - shin)); add(B[`shin${S}`], q * shin * (1 - foot)); add(B[`foot${S}`], q * foot * (1 - toe)); add(B[`toe${S}`], q * toe);
    }
  }
  const tr = rest * (1 - leg), sp = smooth(1.0, 1.13, y), ch = smooth(1.15, 1.32, y), nk = smooth(1.495, 1.545, y) * smooth(0.11, 0.07, ax), hd = smooth(1.57, 1.61, y);
  const cl = 0.65 * smooth(0.06, 0.17, ax) * smooth(1.36, 1.45, y) * (1 - nk);
  add(B.hips, tr * (1 - sp)); add(B.spine, tr * sp * (1 - ch)); add(B.chest, tr * ch * (1 - nk) * (1 - cl));
  add(R(B.clavR, B.clavL), tr * ch * (1 - nk) * cl); add(B.neck, tr * nk * (1 - hd)); add(B.head, tr * nk * hd);
};

export const projectUV = (x: number, y: number, _z: number, front: boolean): [number, number] =>
  [clamp((front ? PROJ - x : PROJ + x) / (PROJ * 2)) * 0.5 + (front ? 0 : 0.5), clamp(y / (PROJ * 2))];

const byNormal = (_x: number, nz: number) => nz < 0;
function handPart(side: 1 | -1, src: SdfMesh): SkinPart {
  const M = handRest(side), R = new THREE.Matrix3().setFromMatrix4(M), n = src.pos.length / 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), local = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromArray(src.pos, i * 3); local.set([v.x, v.y, v.z], i * 3); v.x *= side; v.applyMatrix4(M).toArray(pos, i * 3);
    v.fromArray(src.nor, i * 3); v.x *= side; v.applyMatrix3(R).toArray(nor, i * 3);
  }
  const idx = src.idx.slice(); if (side < 0) for (let i = 0; i < idx.length; i += 3) { const a = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = a; }
  const inv = M.clone().invert(), S = side > 0 ? 'R' : 'L';
  return {
    mesh: { pos, nor, ao: src.ao, part: src.part, idx }, side: byNormal, uv: projectUV,
    weights(x, y, z, _p, out) {
      v.set(x, y, z).applyMatrix4(inv); const ly = v.y, lz = v.z;
      const th = smooth(0.001, 0.006, -(lz + 0.0345 - (ly + 0.06) * 0.12)) * smooth(-0.028, -0.052, ly) * smooth(-0.115, -0.105, ly);
      const isThumb = Math.max(th, lz < -0.045 && ly > -0.112 ? 1 : 0), a = smooth(-0.084, -0.1, ly) * (1 - isThumb), b = smooth(-0.124, -0.14, ly) * (1 - isThumb), w = smooth(0.018, -0.008, ly);
      out.set(B[`thumb${S}`], isThumb); out.set(B[`finA${S}`], a * (1 - b)); out.set(B[`finB${S}`], b);
      out.set(B[`hand${S}`], (1 - isThumb) * (1 - a) * w); out.set(B[`twist${S}`], (1 - w));
    },
  };
}

const cache = new Map<string, THREE.BufferGeometry>(), hands = new Map<number, SdfMesh>();
export function bodyGeometry(o: Outfit, voxel: number): THREE.BufferGeometry {
  const key = o + voxel, old = cache.get(key); if (old) return old;
  const s = new Sculpt(); legs(s, o); torso(s, o); arms(s, o);
  s.warp = folds(o);
  s.part = TORSO; s.field((_x, y) => y - 0.0005, [0, -0.5, 0], 1.3, { sub: true, k: 0.003 });
  const h = 0.0145 * voxel, mesh = s.mesh([-0.6, -0.02, -0.25], [0.6, 1.64, 0.2], h);
  let hd = hands.get(voxel); if (!hd) hands.set(voxel, hd = hand(0.0064 * voxel));
  const g = skinned([{ mesh, weights: bodyWeights, uv: projectUV, side: byNormal }, handPart(1, hd), handPart(-1, hd)]);
  cache.set(key, g); return g;
}
