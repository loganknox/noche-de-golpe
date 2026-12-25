// Pose vectors: every body state writes the same set of numbers (pelvis, spine bends, hand and foot targets), so any two
// states can be mixed with a plain interpolation and the limbs are solved afterwards.
import { clamp, lerp, smooth, TAU } from './util.ts';

export const F = {
  hip: 0, hipR: 3, spine: 6, chest: 9, neck: 12, head: 15,
  handR: 18, quatR: 21, poleR: 25, handL: 28, quatL: 31, poleL: 35,
  footR: 38, footPR: 41, footYR: 42, kneeR: 43, footL: 46, footPL: 49, footYL: 50, kneeL: 51,
  curlR: 54, curlL: 55, thumbR: 56, thumbL: 57, clavR: 58, clavL: 59, toeR: 60, toeL: 61, SIZE: 62,
} as const;
export type Pose = Float32Array;
export const newPose = (): Pose => { const p = new Float32Array(F.SIZE); p[F.quatR + 3] = p[F.quatL + 3] = 1; return p; };
export const set3 = (p: Pose, o: number, x: number, y: number, z: number) => { p[o] = x; p[o + 1] = y; p[o + 2] = z; };
export const set4 = (p: Pose, o: number, x: number, y: number, z: number, w: number) => { p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = w; };

/** a = mix(a, b, t). from/to restrict the mix to some channels. */
export function mix(a: Pose, b: Pose, t: number, from = 0, to: number = F.SIZE) {
  if (t <= 0) return;
  for (const q of [F.quatR, F.quatL]) if (from <= q && to >= q + 4) {
    const d = a[q] * b[q] + a[q + 1] * b[q + 1] + a[q + 2] * b[q + 2] + a[q + 3] * b[q + 3];
    if (d < 0) for (let i = 0; i < 4; i++) a[q + i] = -a[q + i];
  }
  for (let i = from; i < to; i++) a[i] += (b[i] - a[i]) * t;
}
/** Hand or foot turn: roll about the limb, then pitch, then yaw. Right palm down is roll +PI/2, left palm down is -PI/2. */
export function setYPR(p: Pose, o: number, yaw: number, pitch: number, roll: number) {
  const cx = Math.cos(pitch / 2), sx = Math.sin(pitch / 2), a = (yaw + roll) / 2, d = (yaw - roll) / 2;
  set4(p, o, sx * Math.cos(d), cx * Math.sin(a), -sx * Math.sin(d), cx * Math.cos(a));
}

export interface Gait { /** 0..1, right foot strikes at 0 */ phase: number; speed: number; /** movement direction in the character's frame */ dx: number; dz: number; move: number; sprint: number; aim: number; long: number; legYaw: number; step: number; lean: number; leanX: number; time: number; bag: number }
export const strideLength = (v: number) => 0.8 + 0.5 * v;

const ANKLE = 0.085;
function gaitFoot(p: Pose, right: boolean, g: Gait, hipYaw: number) {
  const sd = right ? 1 : -1, o = right ? F.footR : F.footL, ph = (g.phase + (right ? 0 : 0.5)) % 1;
  const L = strideLength(g.speed), duty = clamp(1.06 / L, 0.24, 0.6), run = smooth(2, 6, g.speed);
  let s: number, y = ANKLE, pitch: number, toe = 0;
  if (ph < duty) {
    const t = ph / duty; s = (0.42 - t) * duty * L; // planted: moves back exactly at body speed
    const off = smooth(0.52, 1, t); y += off * 0.105; pitch = lerp(0.2 * (1 - run * 0.6), 0, smooth(0, 0.16, t)) - off * 0.85; toe = off * 0.7;
  } else {
    const t = (ph - duty) / (1 - duty), e = t * t * (3 - 2 * t); s = (-0.58 + e) * duty * L;
    const kick = Math.sin(Math.PI * Math.pow(t, 0.72)); y += lerp(0.105, 0, smooth(0, 0.4, t)) + kick * lerp(0.09, 0.36, run) * lerp(1, 1.15, g.sprint);
    pitch = lerp(-0.85 - run * 0.5, 0.2, smooth(0.1, 0.85, t));
  }
  const w = lerp(0.1, 0.055, run), c = Math.cos(hipYaw), n = Math.sin(hipYaw);
  set3(p, o, g.dx * s + c * w * sd, y, g.dz * s - n * w * sd - 0.01);
  // a foot moving backwards rolls the other way
  const fwd = -(g.dx * -Math.sin(hipYaw) + g.dz * Math.cos(hipYaw)) >= -0.2 ? 1 : -0.45;
  p[o + 3] = pitch * (fwd > 0 ? 1 : 0.5); p[o + 4] = hipYaw - 0.06 * sd; p[right ? F.toeR : F.toeL] = toe * (fwd > 0 ? 1 : 0);
  set3(p, right ? F.kneeR : F.kneeL, -Math.sin(hipYaw) + sd * 0.12, 0, -Math.cos(hipYaw));
}
const idle = newPose();

/** Standing, walking, running in any direction. Leaves the hands to the weapon layer except for a free arm swing. */
export function locomotion(p: Pose, g: Gait) {
  const breathe = Math.sin(g.time * 1.9), sway = Math.sin(g.time * 0.83), m = g.move, run = smooth(2.5, 6.5, g.speed) * m, a = g.phase * TAU;
  // --- idle, one foot ahead, weight shifting slowly
  const blade = -0.16 - 0.32 * g.aim * g.long, wide = 0.02 * g.aim, c = Math.cos(g.legYaw), n = Math.sin(g.legYaw), q = idle;
  const lift = (k: number) => Math.max(0, Math.sin(k)) * 0.07 * g.step;
  const foot = (o: number, x: number, z: number, yaw: number, up: number) => { set3(q, o, x * c + z * n, ANKLE + up, -x * n + z * c); q[o + 3] = -up * 2; q[o + 4] = g.legYaw + yaw; };
  foot(F.footR, 0.125 + wide, 0.075 + 0.06 * g.aim, -0.36, lift(g.time * 21)); foot(F.footL, -0.115 - wide, -0.09 - 0.05 * g.aim, 0.1, lift(g.time * 21 + Math.PI));
  set3(q, F.kneeR, 0.28 * c - n, 0, -0.28 * n - c); set3(q, F.kneeL, -0.16 * c - n, 0, 0.16 * n - c); q[F.toeR] = q[F.toeL] = 0;
  // --- moving
  let ang = Math.atan2(-g.dx, -g.dz); if (Math.abs(ang) > 1.85) ang -= Math.PI * Math.sign(ang);
  const hipYaw = clamp(ang, -1.05, 1.05) * 0.78;
  gaitFoot(p, true, g, hipYaw); gaitFoot(p, false, g, hipYaw);
  mix(p, q, 1 - m, F.footR, F.curlR); p[F.toeR] *= m; p[F.toeL] *= m;

  const L = strideLength(g.speed), duty = clamp(1.06 / L, 0.24, 0.6), bounce = -Math.cos(2 * (a - duty * Math.PI)) * lerp(0.016, 0.036, run) * m;
  const crouch = 0.03 + 0.035 * m + 0.03 * g.aim + 0.012 * run;
  const swing = Math.cos(a) * m, side = Math.sin(a + 0.4) * m;
  set3(p, F.hip, side * 0.016 + sway * 0.012 * (1 - m), 0.98 - crouch + bounce + breathe * 0.002, 0.01 - 0.02 * m);
  const yaw = lerp(g.legYaw * 0.7 + blade, hipYaw, m) + swing * lerp(0.08, 0.17, run);
  set3(p, F.hipR, -g.lean * 0.45 * -g.dz - 0.02 * run, yaw, -g.lean * 0.4 * g.dx - side * 0.035 - g.leanX * 0.5 + sway * 0.012 * (1 - m));
  // the spine unwinds the hips so the chest keeps facing the aim
  const chestYaw = -0.12 * (1 - g.aim) * (1 - g.sprint) * g.long - g.aim * lerp(0.1, 0.62, g.long), counter = -swing * lerp(0.08, 0.26, run) * (1 - g.aim * 0.8);
  const rest = chestYaw + counter - yaw, fold = -g.lean * 0.55 * -g.dz - g.bag * 0.07;
  set3(p, F.spine, fold * 0.6 - 0.02, rest * 0.4, side * 0.02 + g.lean * 0.15 * g.dx); set3(p, F.chest, fold * 0.5 + breathe * 0.014 - 0.02, rest * 0.6, side * 0.025);
  const hy = -(chestYaw + counter) * 0.5; set3(p, F.neck, 0.05 - fold * 0.45 + g.lean * 0.2, hy, 0); set3(p, F.head, 0.02 - fold * 0.5 + g.lean * 0.25, hy, -side * 0.01 + g.leanX * 0.3);
  // free arms: relaxed at rest, ninety degrees and driving when running
  for (const sd of [1, -1]) {
    const f = -swing * sd, r = sd > 0, hp = r ? F.handR : F.handL, w = run;
    set3(p, hp, sd * lerp(0.285, lerp(0.29, 0.13, clamp(f * 0.5 + 0.5)), w), lerp(0.845, 1.12 + f * 0.2, w) + p[F.hip + 1] - 0.95 + breathe * 0.003, lerp(-0.03 - f * 0.18 * m, -0.09 - f * 0.29, w) - fold * -0.3);
    setYPR(p, r ? F.quatR : F.quatL, sd * lerp(0.15, 0.25, w), lerp(0.2, 1.15 + f * 0.45, w), sd * lerp(0.08, -0.12, w));
    set3(p, r ? F.poleR : F.poleL, sd * lerp(0.5, 0.45, w), -0.25, 1);
    p[r ? F.curlR : F.curlL] = lerp(0.35, 1.05, w); p[r ? F.thumbR : F.thumbL] = 0.2; p[r ? F.clavR : F.clavL] = breathe * 0.01 + 0.02;
  }
}

export function airborne(p: Pose, vy: number, time: number) {
  const up = smooth(-3, 4, vy);
  set3(p, F.hip, 0, 0.95, 0); set3(p, F.hipR, -0.16, -0.1, 0); set3(p, F.spine, -0.1, 0, 0); set3(p, F.chest, -0.06, 0.05, 0); set3(p, F.neck, 0.1, 0, 0); set3(p, F.head, 0.1, 0, 0);
  set3(p, F.footR, 0.12, lerp(0.16, 0.4, up), lerp(0.1, -0.16, up)); p[F.footPR] = lerp(-0.25, -0.5, up); p[F.footYR] = -0.1; set3(p, F.kneeR, 0.2, 0, -1);
  set3(p, F.footL, -0.12, lerp(0.12, 0.18, up), lerp(-0.12, 0.3, up)); p[F.footPL] = lerp(0.1, -0.8, up); p[F.footYL] = 0.1; set3(p, F.kneeL, -0.15, 0, -1);
  const w = Math.sin(time * 9) * 0.03;
  set3(p, F.handR, 0.42, 1.2 + w, -0.16); setYPR(p, F.quatR, 0.2, 0.9, 0.5); set3(p, F.poleR, 0.7, -0.4, 0.6);
  set3(p, F.handL, -0.44, 1.26 - w, -0.12); setYPR(p, F.quatL, -0.2, 0.9, -0.5); set3(p, F.poleL, -0.7, -0.4, 0.6);
  p[F.curlR] = p[F.curlL] = 0.5; p[F.toeR] = p[F.toeL] = 0; p[F.clavR] = p[F.clavL] = 0.12;
}

/** Leaning over something at waist height with both hands busy. */
export function interacting(p: Pose, time: number) {
  const w = Math.sin(time * 7.3), v = Math.cos(time * 5.1);
  p[F.hip + 1] = 0.83; p[F.hip + 2] = 0.1; set3(p, F.hipR, -0.28, 0.06, 0);
  set3(p, F.spine, -0.24, 0.02 * v, 0); set3(p, F.chest, -0.2, 0.05 * w, 0.02 * v); set3(p, F.neck, -0.02, 0, 0); set3(p, F.head, -0.06, 0.06 * v, 0);
  set3(p, F.handR, 0.12 + 0.02 * v, 0.98 + 0.035 * w, -0.43 - 0.02 * v); setYPR(p, F.quatR, 0.35, 1.35, 0.75 + 0.15 * w); set3(p, F.poleR, 0.8, -0.55, 0.45);
  set3(p, F.handL, -0.12 + 0.02 * w, 0.99 - 0.035 * w, -0.42 + 0.025 * v); setYPR(p, F.quatL, -0.35, 1.35, -0.75 + 0.15 * v); set3(p, F.poleL, -0.8, -0.55, 0.45);
  p[F.curlR] = 0.65 + 0.3 * w; p[F.curlL] = 0.65 - 0.3 * w; p[F.thumbR] = p[F.thumbL] = 0.3; p[F.clavR] = p[F.clavL] = 0.02;
}

/** Dragging the body forward on the forearms, one side at a time. */
export function crawling(p: Pose, phase: number, move: number, time: number) {
  const s = Math.sin(phase * TAU), c = Math.cos(phase * TAU), b = Math.sin(time * 2.6) * (1 - move * 0.6);
  set3(p, F.hip, 0.02 * c * move, 0.195 + 0.012 * b, 0.2); set3(p, F.hipR, -1.42, 0.12 * s * move, 0.1 * s * move + 0.1);
  set3(p, F.spine, 0.2, 0, 0.12 * s * move); set3(p, F.chest, 0.34 + 0.03 * b, 0, 0.14 * s * move); set3(p, F.neck, 0.36, 0, 0); set3(p, F.head, 0.38 - 0.1 * b, 0.12 * s, 0.05);
  const hand = (r: boolean, k: number) => {
    const sd = r ? 1 : -1, reach = k * 0.17 * move, lift = Math.max(0, -Math.sin(phase * TAU + (r ? 0 : Math.PI) + 1.57)) * 0.07 * move;
    set3(p, r ? F.handR : F.handL, sd * 0.2, 0.05 + lift, -0.6 - reach - (r ? 0 : 0.06)); setYPR(p, r ? F.quatR : F.quatL, sd * 0.35, Math.PI / 2, sd * 1.35); set3(p, r ? F.poleR : F.poleL, sd * 1, -0.1, 0.5);
  };
  hand(true, s); hand(false, -s);
  set3(p, F.footR, 0.17 + 0.06 * Math.max(0, s) * move, 0.09, 0.98 - 0.2 * Math.max(0, s) * move); set3(p, F.footL, -0.14, 0.085, 1.0 - 0.2 * Math.max(0, -s) * move);
  p[F.footPR] = -1.35; p[F.footPL] = -1.35; p[F.footYR] = -0.35; p[F.footYL] = 0.3; set3(p, F.kneeR, 0.9, -0.12, -0.3); set3(p, F.kneeL, -0.9, -0.12, -0.2);
  p[F.curlR] = p[F.curlL] = 0.35; p[F.toeR] = p[F.toeL] = 0; p[F.clavR] = p[F.clavL] = 0.18; p[F.thumbR] = p[F.thumbL] = 0.1;
}

export function kneeling(p: Pose, time: number) {
  const b = Math.sin(time * 2.1) * 0.012;
  set3(p, F.hip, 0, 0.47, 0.05); set3(p, F.hipR, 0.02, 0, 0); set3(p, F.spine, -0.06 + b, 0, 0); set3(p, F.chest, -0.06 + b, 0, 0); set3(p, F.neck, -0.12, 0, 0); set3(p, F.head, -0.24 - b, 0, 0.04);
  for (const sd of [1, -1]) {
    const r = sd > 0;
    set3(p, r ? F.footR : F.footL, sd * 0.13, 0.1, 0.44); p[r ? F.footPR : F.footPL] = -1.25; p[r ? F.footYR : F.footYL] = 0; set3(p, r ? F.kneeR : F.kneeL, sd * 0.12, -0.35, -1); p[r ? F.toeR : F.toeL] = 1.1;
    set3(p, r ? F.handR : F.handL, sd * 0.115, 1.155, 0.115); setYPR(p, r ? F.quatR : F.quatL, sd * 0.7, 2.5, sd * 1.2); set3(p, r ? F.poleR : F.poleL, sd * 1, 0.15, -0.25);
    p[r ? F.curlR : F.curlL] = 0.55; p[r ? F.clavR : F.clavL] = 0.35;
  }
}

/** Collapse without physics: knees give way, then the trunk topples and the arms arrive late. dir +1 on the back, -1 on the face. */
export function falling(p: Pose, start: Pose, t: number, dir: number, twist: number) {
  const buckle = smooth(0, 0.34, t), k = clamp((t - 0.12) / 0.5), topple = k * k * (2.1 - 1.1 * k), rest = smooth(0.62, 0.72, t), bump = Math.sin(clamp((t - 0.62) / 0.22) * Math.PI) * 0.05;
  const arms = smooth(0.1, 0.8, t);
  p.set(start);
  set3(p, F.hip, twist * 0.08 * topple, lerp(lerp(start[F.hip + 1], 0.56, buckle), 0.125, topple) + bump, lerp(start[F.hip + 2], dir * 0.16, topple) + 0.06 * buckle * dir);
  set3(p, F.hipR, lerp(start[F.hipR] - 0.15 * buckle * dir, dir * 1.5, topple), start[F.hipR + 1] + twist * 0.3 * topple, twist * 0.28 * topple);
  set3(p, F.spine, lerp(-0.22 * buckle, dir > 0 ? 0.03 : 0.05, topple), 0, twist * 0.1); set3(p, F.chest, lerp(-0.18 * buckle, dir > 0 ? 0.06 : 0.04, topple), twist * 0.12 * topple, 0);
  set3(p, F.neck, lerp(-0.3 * buckle, dir > 0 ? -0.05 : 0.12, rest), twist * 0.35 * topple, 0); set3(p, F.head, lerp(-0.3 * buckle, dir > 0 ? 0.05 : 0.1, rest) + bump * 2, twist * 0.55 * topple, 0.12 * twist);
  for (const sd of [1, -1]) {
    const r = sd > 0, o = r ? F.handR : F.handL, up = Math.sin(clamp(t / 0.7) * Math.PI) * 0.3, hy = p[F.hip + 1];
    const far = r === twist > 0 ? 1 : 0.35;
    set3(p, o, lerp(start[o], sd * lerp(0.34, 0.56, far), arms), lerp(start[o + 1], 0.055, arms) + up * 0.5 + (hy - 0.125) * 0.4 * (1 - rest), lerp(start[o + 2], dir * lerp(0.28, 0.72, far) + dir * 0.1, arms));
    const q = newQuat; setYPR(q, 0, sd * (dir > 0 ? -2.3 : -0.8), Math.PI / 2, dir > 0 ? sd * -1.45 : sd * 1.45);
    const qo = r ? F.quatR : F.quatL; let d = 0; for (let i = 0; i < 4; i++) d += p[qo + i] * q[i]; for (let i = 0; i < 4; i++) p[qo + i] = lerp(p[qo + i], d < 0 ? -q[i] : q[i], arms);
    set3(p, r ? F.poleR : F.poleL, sd, 0.2 - dir * 0.1, dir * -0.4); p[r ? F.curlR : F.curlL] = lerp(start[r ? F.curlR : F.curlL], 0.45, arms); p[r ? F.clavR : F.clavL] = 0.1;
    const f = r ? F.footR : F.footL, bend = r === twist > 0 ? 1 : 0;
    set3(p, f, lerp(start[f], sd * (0.17 + bend * 0.12), topple), lerp(start[f + 1], 0.09, topple), lerp(start[f + 2], dir * (-0.68 + bend * 0.24), topple));
    p[f + 3] = lerp(start[f + 3], dir > 0 ? 1.05 : -1.4, topple); p[f + 4] = lerp(start[f + 4], sd * -0.7, topple);
    set3(p, r ? F.kneeR : F.kneeL, sd * lerp(0.3, 0.9, topple), 0.5 * topple, dir > 0 ? -1 + topple * 0.6 : -1 + topple); p[r ? F.toeR : F.toeL] = 0;
  }
}
const newQuat = new Float32Array(4);

export interface SeatInfo { driver: boolean; steer: number; recline: number; /** steering wheel centre in the seat frame */ wheelY: number; wheelZ: number; wheelR: number }
export const SEAT_HIP = 0.4;
export function seated(p: Pose, s: SeatInfo, time: number, bump: number) {
  const b = Math.sin(time * 1.7) * 0.008, rc = s.recline;
  set3(p, F.hip, 0, SEAT_HIP + bump, 0); set3(p, F.hipR, rc * 0.75, 0, -s.steer * 0.05); set3(p, F.spine, rc * 0.25, 0, -s.steer * 0.04); set3(p, F.chest, -0.03 + b, 0, -s.steer * 0.03); set3(p, F.neck, -rc * 0.45, -s.steer * 0.12, 0); set3(p, F.head, -rc * 0.5 - b, -s.steer * 0.22, 0);
  for (const sd of [1, -1]) {
    const r = sd > 0, h = r ? F.handR : F.handL, f = r ? F.footR : F.footL;
    set3(p, f, sd * 0.13, 0.12 + (r ? 0 : 0.01), -0.62); p[f + 3] = 0.42; p[f + 4] = -0.1 * sd; set3(p, r ? F.kneeR : F.kneeL, sd * 0.22, 1, -0.4); p[r ? F.toeR : F.toeL] = 0;
    if (s.driver) {
      const a = (sd > 0 ? 0.12 : Math.PI - 0.12) - s.steer * 1.05, x = Math.cos(a) * s.wheelR, u = Math.sin(a) * s.wheelR; // wheel turns with the driver's hands on it
      set3(p, h, x + sd * 0.015, s.wheelY + u * 0.9 - 0.035, s.wheelZ + u * 0.38 + 0.075); setYPR(p, r ? F.quatR : F.quatL, sd * 0.12, 1.55, sd * 0.1 - s.steer * 0.8); p[r ? F.curlR : F.curlL] = 1.35; p[r ? F.thumbR : F.thumbL] = 0.5;
    } else { set3(p, h, sd * 0.15, 0.6 + b, -0.24); setYPR(p, r ? F.quatR : F.quatL, sd * 0.5, 1.45, sd * 1.3); p[r ? F.curlR : F.curlL] = 0.4; }
    set3(p, r ? F.poleR : F.poleL, sd * 0.7, -0.75, 0.4); p[r ? F.clavR : F.clavL] = 0;
  }
}
