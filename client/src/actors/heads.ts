// Heads: eight original robber masks and eight police heads, sculpted and textured on a cylinder around the skull.
import * as THREE from 'three';
import type { Team } from '../../../shared/types.ts';
import { skinned, type SkinPart, type Surf } from './body.ts';
import { Sculpt, type SdfMesh, type V3 } from './sdf.ts';
import { B } from './rig.ts';
import { Painter, type P2, type Paint } from './painter.ts';
import { smooth, TAU } from './util.ts';

/** vertical texture window */
const Y0 = 1.5, Y1 = 1.96;
const CLOTH = 0, FACE = 1, TRIM = 2, DARK = 3, GLOW = 4, METAL = 5, SHELL = 6, HAIR = 7;
type Palette = Record<number, Surf>;
interface HeadDef { /** what covers the skull behind the mask */ cover?: (root: Sculpt) => void; sculpt: (s: Sculpt) => void; surf: Palette; paint: (p: Painter) => void; fine?: number; top?: number }

const rgb = (hex: string): [number, number, number] => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
/** Small lit or metal parts built as exact geometry; the sculpting grid is too coarse for them. */
let extras: { geo: THREE.BufferGeometry; part: number }[] = [];
const ring = (part: number, c: V3, R: number, r: number, turn: number) => { extras.push({ part, geo: new THREE.TorusGeometry(R, r, 10, 36).rotateY(-turn).translate(...c) }); };
const lens = (part: number, c: V3, r: V3, turn: number, tilt = 0) => { extras.push({ part, geo: new THREE.SphereGeometry(1, 20, 12).scale(...r).rotateZ(tilt).rotateY(-turn).translate(...c) }); };
/** Revolved strip around the skull, elliptical, optionally only an arc centred on the face. `warp` lifts points afterwards. */
const lathe = (part: number, prof: P2[], rx: number, rz: number, cz: number, arc = TAU, warp?: (x: number, z: number) => number) => {
  const geo = new THREE.LatheGeometry(prof.map(q => new THREE.Vector2(q[0], q[1])), 48, Math.PI - arc / 2, arc).scale(rx, 1, rz).translate(0, 0, cz), a = geo.getAttribute('position');
  if (warp) { for (let i = 0; i < a.count; i++) a.setY(i, a.getY(i) + warp(a.getX(i), a.getZ(i))); geo.computeVertexNormals(); }
  extras.push({ part, geo });
};
const both = (f: (s: 1 | -1) => void) => { f(1); f(-1); };
const at = (s: number, x: number, y: number, z: number): V3 => [x * s, y, z];
const NIGHT = '#17171b';

// ---- shared pieces
const balaclava = (root: Sculpt) => root.nest(s => {
  s.part = CLOTH;
  s.ball([0, 1.722, 0.014], [0.083, 0.093, 0.1], { k: 0.03 }); s.ball([0, 1.645, -0.015], [0.064, 0.065, 0.07], { k: 0.05 });
  s.limb([0, 1.52, 0.02], [0, 1.64, 0.008], 0.06, 0.056, { k: 0.03 });
}, 0.002);
const hood = (root: Sculpt) => root.nest(s => {
  s.part = CLOTH;
  s.ball([0, 1.705, 0.022], [0.117, 0.137, 0.12], { k: 0.02 }); s.ball([0, 1.78, 0.085], [0.05, 0.05, 0.06], { k: 0.07 });
  s.ball([0, 1.555, 0.03], [0.11, 0.055, 0.095], { k: 0.05 });
  s.ball([0, 1.7, -0.008], [0.105, 0.126, 0.11], { sub: true, k: 0.012 }); s.ball([0, 1.69, -0.14], [0.1, 0.133, 0.11], { sub: true, k: 0.016 });
}, 0.003);
const maskBase = (s: Sculpt, w = 0.089, h = 0.12, y = 1.69) => { s.part = FACE; s.ball([0, y, -0.004], [w, h, 0.107], { k: 0.008 }); s.box([0, y, 0.1], [0.2, 0.2, 0.088], 0.01, { sub: true, k: 0.006 }); };
/** Recessed eye with a small light behind it. */
const eyes = (s: Sculpt, x: number, y: number, z: number, r: V3, tilt: number, glow = 0.0075) => both(d => {
  s.part = DARK; s.ball(at(d, x, y, z), r, { sub: true, k: 0.006, rot: [0, 0, tilt * d] });
  if (glow) lens(GLOW, at(d, x, y, z + 0.014), [glow * 1.7, glow * 0.8, glow * 0.6], 0.3 * d, tilt * d);
});
const cat = (s: Sculpt, x: number, y: number, h: number, w: number, lean: number) => both(d => { // pointed ear
  s.part = FACE; s.limb(at(d, x, y, -0.03), at(d, x + lean, y + h, -0.012), w, 0.005, { k: 0.02, scale: [1, 1, 0.62] });
  s.part = TRIM; s.limb(at(d, x + 0.002, y + 0.012, -0.056), at(d, x + lean * 0.88, y + h * 0.8, -0.03), w * 0.62, 0.003, { sub: true, k: 0.006, scale: [1, 1, 0.7] });
});

// ---- robbers
const amber = '#ffab2e', porcelain = rgb('#ece7dd');
const glossy = (c: string, r = 0.28): Surf => ({ c: rgb(c), r });
const base: Palette = { [CLOTH]: { c: rgb(NIGHT), r: 1 }, [FACE]: { c: porcelain, r: 0.3 }, [TRIM]: { c: rgb('#d2541a'), r: 0.4 }, [DARK]: { c: rgb('#050506'), r: 0.6 }, [GLOW]: { c: rgb(amber), r: 0.4, e: 5 }, [METAL]: { c: rgb('#d9a441'), r: 0.3, m: 1 }, [SHELL]: { c: rgb(NIGHT), r: 0.5 }, [HAIR]: { c: rgb('#20140d'), r: 0.7 } };
const line = (w: number, extra: Paint = {}): Paint => ({ c: '#1a0d04', w, h: 0.38, r: 0.35, open: true, smooth: true, ...extra });
const neon = (w: number): Paint => ({ c: '#ffcf8a', w, r: 0.3, glow: amber, open: true, smooth: true });

const MASKS: HeadDef[] = [
  { // fox
    surf: { ...base, [CLOTH]: { c: rgb('#2c2d34'), r: 1.1 } }, top: 1.95,
    cover: hood, sculpt(s) {
      maskBase(s, 0.086, 0.118);
      s.limb([0, 1.672, -0.082], [0, 1.644, -0.158], 0.038, 0.013, { k: 0.035 }); s.part = DARK; s.ball([0, 1.65, -0.17], [0.012, 0.009, 0.008], { k: 0.003 }); s.part = FACE;
      both(d => { s.limb(at(d, 0.045, 1.66, -0.07), at(d, 0.118, 1.69, -0.012), 0.036, 0.006, { k: 0.03 }); s.limb(at(d, 0.012, 1.728, -0.1), at(d, 0.062, 1.752, -0.074), 0.012, 0.007, { k: 0.015 }); });
      cat(s, 0.056, 1.765, 0.145, 0.037, 0.034); eyes(s, 0.041, 1.705, -0.103, [0.028, 0.0115, 0.032], 0.42);
    },
    paint(p) {
      p.poly([[-1.9, 1.96], [1.9, 1.96], [1.4, 1.73], [0.95, 1.7], [0.5, 1.665], [0.26, 1.69], [0, 1.64], [-0.26, 1.69], [-0.5, 1.665], [-0.95, 1.7], [-1.4, 1.73]], { c: '#d9581b', r: 0.75, h: 0.52 });
      p.poly([[0, 1.77], [0.14, 1.83], [0, 1.9], [-0.14, 1.83]], { c: '#f6efe2', smooth: true });
      p.pair([[0.24, 1.745], [0.5, 1.775], [0.78, 1.77]], line(0.012)); p.pair([[0.62, 1.655], [0.82, 1.648], [1.0, 1.662]], line(0.008)); p.pair([[0.6, 1.638], [0.78, 1.628], [0.95, 1.636]], line(0.008));
      p.pair([[0.16, 1.7], [0.3, 1.722], [0.5, 1.735], [0.72, 1.752]], neon(0.006));
    },
  },
  { // owl
    surf: { ...base, [FACE]: glossy('#4a3527', 0.42), [TRIM]: { c: rgb('#e6c07a'), r: 0.3, m: 0.9 } }, top: 1.92,
    cover: balaclava, sculpt(s) {
      maskBase(s, 0.092, 0.118);
      both(d => {
        s.part = FACE; s.limb(at(d, 0.012, 1.722, -0.112), at(d, 0.112, 1.862, -0.022), 0.019, 0.004, { k: 0.022 });
        s.ball(at(d, 0.045, 1.706, -0.09), [0.046, 0.046, 0.022], { k: 0.012, rot: [0, -0.3 * d, 0] });
        s.part = DARK; s.ball(at(d, 0.047, 1.706, -0.124), [0.036, 0.036, 0.026], { sub: true, k: 0.004, rot: [0, -0.3 * d, 0] });
        ring(TRIM, at(d, 0.0465, 1.706, -0.1105), 0.0385, 0.0052, 0.3 * d); ring(GLOW, at(d, 0.0465, 1.706, -0.108), 0.021, 0.0028, 0.3 * d); lens(GLOW, at(d, 0.0465, 1.706, -0.107), [0.008, 0.008, 0.004], 0.3 * d);
      });
      s.part = METAL; s.chain([[0, 1.715, -0.106, 0.014], [0, 1.685, -0.136, 0.012], [0, 1.65, -0.134, 0.003]], { k: 0.006 });
    },
    paint(p) {
      for (let r = 0; r < 6; r++) for (let i = -9; i <= 9; i++) { const x = (i + (r % 2) / 2) * 0.17, y = 1.565 + r * 0.021; p.poly([[x - 0.08, y + 0.014], [x - 0.05, y - 0.004], [x, y - 0.012], [x + 0.05, y - 0.004], [x + 0.08, y + 0.014]], { c: r % 2 ? '#e9c79b' : '#c99a68', h: 0.6, r: 0.9, smooth: true }); }
      p.pair([[0.1, 1.76], [0.3, 1.785], [0.6, 1.8]], line(0.006, { c: '#f1d7ad' })); p.pair([[0.08, 1.775], [0.3, 1.8], [0.55, 1.822]], line(0.006, { c: '#f1d7ad' }));
    },
  },
  { // porcelain skull repaired with gold
    surf: { ...base, [FACE]: { c: rgb('#f1ece2'), r: 0.22 } },
    sculpt(s) {
      s.part = CLOTH; s.limb([0, 1.52, 0.02], [0, 1.62, 0.01], 0.058, 0.054, { k: 0.03 });
      s.part = FACE;
      s.ball([0, 1.735, 0.012], [0.086, 0.09, 0.106], { k: 0.02 }); s.ball([0, 1.655, -0.038], [0.055, 0.052, 0.062], { k: 0.035 });
      s.box([0, 1.61, -0.05], [0.042, 0.024, 0.046], 0.018, { k: 0.02 });
      both(d => { s.limb(at(d, 0.035, 1.683, -0.086), at(d, 0.083, 1.688, -0.022), 0.014, 0.009, { k: 0.016 }); s.limb(at(d, 0.014, 1.738, -0.096), at(d, 0.064, 1.736, -0.07), 0.013, 0.01, { k: 0.02 }); s.ball(at(d, 0.088, 1.725, -0.028), [0.02, 0.03, 0.03], { sub: true, k: 0.02 }); });
      s.part = DARK; s.ball([0.008, 1.679, -0.106], [0.0085, 0.016, 0.02], { sub: true, k: 0.005, rot: [0, 0, 0.35] }); s.ball([-0.008, 1.679, -0.106], [0.0085, 0.016, 0.02], { sub: true, k: 0.005, rot: [0, 0, -0.35] });
      eyes(s, 0.036, 1.71, -0.098, [0.0245, 0.0215, 0.038], -0.25, 0.007);
    },
    paint(p) {
      for (let i = -6; i <= 6; i++) p.poly([[i * 0.1 + 0.05, 1.652], [i * 0.1 + 0.05, 1.608]], line(0.012, { smooth: false, h: 0.3 }));
      p.poly([[-0.62, 1.631], [-0.3, 1.628], [0, 1.63], [0.3, 1.628], [0.62, 1.631]], line(0.005, { h: 0.3 }));
      const gold: Paint = { c: '#e0a63a', w: 0.011, m: 1, r: 0.6, h: 0.64, open: true }, thin = { ...gold, w: 0.006 };
      p.poly([[0.16, 1.725], [0.22, 1.76], [0.1, 1.79], [0.2, 1.83], [0.08, 1.9]], gold); p.poly([[0.22, 1.76], [0.55, 1.785], [0.8, 1.77], [1.2, 1.81], [1.8, 1.79]], thin); p.poly([[0.2, 1.83], [0.6, 1.845]], thin);
      p.poly([[-0.62, 1.7], [-0.75, 1.68], [-0.7, 1.655], [-0.95, 1.63]], gold); p.poly([[-0.75, 1.68], [-1.2, 1.7], [-1.5, 1.74], [-2.1, 1.73]], thin); p.poly([[-1.2, 1.7], [-1.3, 1.66]], thin); p.poly([[2.1, 1.72], [2.5, 1.77], [2.3, 1.83], [2.8, 1.86]], gold);
    },
  },
  { // ram
    surf: { ...base, [FACE]: glossy('#1d1b20', 0.36), [METAL]: { c: rgb('#c98f2e'), r: 0.34, m: 1 } }, top: 1.9,
    cover: balaclava, sculpt(s) {
      maskBase(s, 0.086, 0.12);
      s.limb([0, 1.705, -0.09], [0, 1.632, -0.142], 0.034, 0.03, { k: 0.03 }); s.ball([0, 1.618, -0.142], [0.034, 0.022, 0.026], { k: 0.015 });
      both(d => { s.part = DARK; s.ball(at(d, 0.015, 1.63, -0.17), [0.0075, 0.005, 0.01], { sub: true, k: 0.003, rot: [0, 0, 0.5 * d] }); });
      eyes(s, 0.047, 1.712, -0.098, [0.024, 0.0105, 0.03], 0.3);
      s.part = METAL;
      both(d => {
        const pts: [number, number, number, number][] = [];
        for (let i = 0; i <= 15; i++) { const t = i / 15, a = -0.5 + t * 5.6, R = 0.062 - t * 0.026; pts.push([(0.078 + t * 0.062) * d, 1.745 + Math.cos(a) * R, 0.004 + Math.sin(a) * R, 0.026 * (1 - t * 0.8) * (1 + 0.09 * (i % 2))]); }
        s.limb(at(d, 0.05, 1.79, -0.03), [pts[0][0], pts[0][1], pts[0][2]], 0.024, 0.026, { k: 0.01 }); s.chain(pts, { k: 0.004 });
      });
    },
    paint(p) {
      p.poly([[0, 1.63], [0, 1.72], [0, 1.8]], neon(0.02)); p.pair([[0.2, 1.75], [0.45, 1.765], [0.8, 1.745]], { ...neon(0.007) }); p.pair([[0.3, 1.66], [0.55, 1.65], [0.85, 1.675], [1.1, 1.72]], neon(0.006));
      p.pair([[0.1, 1.8], [0.3, 1.785], [0.55, 1.79]], line(0.004, { c: '#caa050', m: 1 }));
    },
  },
  { // hare, one ear bent
    surf: { ...base, [CLOTH]: { c: rgb('#8c3a1c'), r: 1.1 }, [TRIM]: glossy('#e89c86', 0.5) }, top: 2.06,
    cover: hood, sculpt(s) {
      maskBase(s, 0.087, 0.118);
      s.ball([0, 1.652, -0.1], [0.036, 0.026, 0.032], { k: 0.025 }); both(d => s.ball(at(d, 0.02, 1.644, -0.115), [0.024, 0.018, 0.022], { k: 0.01 }));
      s.part = TRIM; s.ball([0, 1.665, -0.135], [0.012, 0.0075, 0.008], { k: 0.003 }); s.part = FACE;
      s.ball([0.058, 1.9, -0.045], [0.031, 0.142, 0.017], { k: 0.022, rot: [0.02, 0, -0.14] });
      s.ball([-0.058, 1.865, -0.045], [0.03, 0.105, 0.017], { k: 0.022, rot: [0.02, 0, 0.2] }); s.ball([-0.122, 1.925, -0.062], [0.068, 0.027, 0.017], { k: 0.03, rot: [0.1, 0.25, 0.55] });
      s.part = TRIM; s.ball([0.059, 1.905, -0.066], [0.018, 0.112, 0.012], { sub: true, k: 0.006, rot: [0.02, 0, -0.14] }); s.ball([-0.059, 1.865, -0.066], [0.017, 0.072, 0.012], { sub: true, k: 0.006, rot: [0.02, 0, 0.2] });
      eyes(s, 0.041, 1.708, -0.1, [0.021, 0.018, 0.032], -0.35);
    },
    paint(p) {
      p.pair([[0.2, 1.655], [0.32, 1.638], [0.5, 1.645]], line(0.006)); p.rect(-0.07, 1.6, 0.07, 1.632, { c: '#fff8ea', h: 0.62, r: 0.7 }, 0.006); p.poly([[0, 1.632], [0, 1.6]], line(0.01, { smooth: false }));
      p.pair([[0.36, 1.755], [0.52, 1.768], [0.68, 1.755]], line(0.008)); p.pair([[0.3, 1.68], [0.42, 1.665], [0.43, 1.63], [0.48, 1.6]], neon(0.009)); p.pair([[0.75, 1.68], [0.9, 1.665], [1.05, 1.67]], { c: '#e2694a', a: 0.5, blur: 9, w: 0.03, open: true });
    },
  },
  { // neon wolf
    surf: { ...base, [FACE]: glossy('#23252b', 0.4), [TRIM]: glossy('#0a0a0c', 0.5) }, top: 1.95,
    cover: balaclava, sculpt(s) {
      maskBase(s, 0.09, 0.118);
      s.box([0, 1.668, -0.115], [0.03, 0.026, 0.056], 0.014, { k: 0.022, rot: [0.28, 0, 0] }); s.box([0, 1.632, -0.1], [0.026, 0.014, 0.046], 0.01, { k: 0.01, rot: [0.1, 0, 0] });
      s.part = TRIM; s.ball([0, 1.678, -0.176], [0.016, 0.011, 0.01], { k: 0.004 }); s.part = FACE;
      both(d => { s.box(at(d, 0.045, 1.742, -0.088), [0.044, 0.011, 0.02], 0.007, { k: 0.012, rot: [0.2, -0.45 * d, 0.38 * d] }); s.limb(at(d, 0.05, 1.655, -0.065), at(d, 0.12, 1.655, -0.005), 0.034, 0.005, { k: 0.025 }); s.limb(at(d, 0.05, 1.635, -0.06), at(d, 0.1, 1.61, -0.005), 0.03, 0.005, { k: 0.02 }); });
      cat(s, 0.058, 1.775, 0.13, 0.036, 0.022); eyes(s, 0.043, 1.713, -0.106, [0.027, 0.0085, 0.032], 0.4, 0.0085);
    },
    paint(p) {
      p.pair([[0.06, 1.79], [0.1, 1.745], [0.42, 1.76], [0.85, 1.805]], { ...neon(0.008), smooth: false }); p.pair([[0.12, 1.695], [0.36, 1.668], [0.75, 1.69], [1.05, 1.67]], { ...neon(0.007), smooth: false });
      p.pair([[0.36, 1.668], [0.42, 1.625], [0.8, 1.61]], { ...neon(0.005), smooth: false }); p.poly([[0, 1.77], [0.05, 1.8], [0, 1.85], [-0.05, 1.8]], { c: '#ffcf8a', glow: amber });
      for (let i = 0; i < 5; i++) p.pair([[0.1 + i * 0.07, 1.641], [0.12 + i * 0.07, 1.63], [0.15 + i * 0.07, 1.642]], { c: '#e8e2d4', w: 0.004, open: true });
    },
  },
  { // raven with a flat hat
    surf: { ...base, [GLOW]: { c: rgb(amber), r: 0.15, e: 1.5 }, [FACE]: glossy('#141518', 0.45), [SHELL]: { c: rgb('#1b1a20'), r: 0.95 }, [TRIM]: { c: rgb('#8c1f1a'), r: 0.8 } }, top: 1.93,
    cover: balaclava, sculpt(s) {
      maskBase(s, 0.086, 0.116);
      s.chain([[0, 1.685, -0.085, 0.042], [0, 1.674, -0.15, 0.029], [0, 1.65, -0.205, 0.016], [0, 1.622, -0.238, 0.004]], { k: 0.012, scale: [0.82, 1, 1] });
      both(d => { const c = at(d, 0.0455, 1.712, -0.1); ring(METAL, c, 0.0255, 0.0062, 0.42 * d); ring(METAL, at(d, 0.0445, 1.712, -0.0945), 0.029, 0.004, 0.42 * d); lens(GLOW, at(d, 0.0445, 1.712, -0.097), [0.022, 0.022, 0.006], 0.42 * d); });
      const brim = (x: number) => Math.max(0, Math.abs(x) - 0.08) * 0.3;
      lathe(SHELL, [[0.001, 1.772], [0.1, 1.77], [0.165, 1.768], [0.1705, 1.7715], [0.1705, 1.7755], [0.165, 1.779], [0.115, 1.7785], [0.1035, 1.783], [0.101, 1.79], [0.0945, 1.872], [0.0905, 1.884], [0.082, 1.889], [0.06, 1.884], [0.001, 1.878]], 0.95, 1.08, 0.012, TAU, brim);
      lathe(TRIM, [[0.102, 1.782], [0.1055, 1.784], [0.1045, 1.808], [0.1, 1.81]], 0.95, 1.08, 0.012);
    },
    paint(p) {
      p.poly([[-0.22, 1.69], [0, 1.735], [0.22, 1.69]], line(0.005, { c: '#d9a441', m: 1, r: 0.6 })); p.pair([[0.32, 1.662], [0.6, 1.64], [0.95, 1.662]], line(0.004, { c: '#d9a441', m: 1, r: 0.6 })); p.pair([[0.36, 1.645], [0.62, 1.62], [0.9, 1.636]], line(0.004, { c: '#d9a441', m: 1, r: 0.6 }));
    },
  },
  { // sun
    surf: { ...base, [FACE]: { c: rgb('#e9b04a'), r: 0.3, m: 0.85 }, [METAL]: { c: rgb('#f0c065'), r: 0.28, m: 1 } }, top: 1.92,
    cover: balaclava, sculpt(s) {
      s.part = METAL;
      for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + Math.PI / 14, long = i % 2 ? 0.178 : 0.156, c = Math.cos(a), n = Math.sin(a); s.limb([n * 0.085, 1.7 + c * 0.093, -0.056], [n * long, 1.7 + c * long * 1.03, -0.038], 0.023, 0.003, { k: 0.004, scale: [1, 1, 0.55] }); }
      s.part = FACE; s.ball([0, 1.7, -0.052], [0.099, 0.108, 0.056], { k: 0.006 });
      s.limb([0, 1.732, -0.104], [0, 1.684, -0.12], 0.009, 0.013, { k: 0.016 });
      both(d => { s.ball(at(d, 0.045, 1.668, -0.09), [0.025, 0.02, 0.022], { k: 0.022 }); s.limb(at(d, 0.014, 1.742, -0.103), at(d, 0.066, 1.74, -0.083), 0.0085, 0.005, { k: 0.012 }); });
      s.ball([0, 1.648, -0.101], [0.024, 0.0075, 0.012], { k: 0.007 }); s.ball([0, 1.636, -0.098], [0.018, 0.0065, 0.011], { k: 0.006 });
      eyes(s, 0.04, 1.714, -0.108, [0.023, 0.0095, 0.028], 0.1);
    },
    paint(p) {
      p.oval(0, 1.7, 0.95, 0.088, { c: '#8a5a17', w: 0.004, h: 0.35, r: 1 }); p.pair([[0.5, 1.7], [0.52, 1.672]], neon(0.008)); p.pair([[0.62, 1.7], [0.64, 1.68]], neon(0.006));
      p.poly([[0, 1.765], [0.06, 1.782], [0, 1.8], [-0.06, 1.782]], { c: '#fff0c8', glow: amber }); p.pair([[0.16, 1.772], [0.4, 1.782], [0.66, 1.768]], line(0.005, { c: '#8a5a17' }));
    },
  },
];

// ---- police
interface Face { skin: string; hair: string; beard?: number; moustache?: boolean; pony?: boolean; cover?: boolean; slim?: boolean }
function face(s: Sculpt, f: Face) {
  const j = f.slim ? 0.9 : 1;
  s.part = FACE;
  s.ball([0, 1.722, 0.012], [0.0765, 0.088, 0.096], { k: 0.02 }); s.ball([0, 1.65, -0.022], [0.0515 * j, 0.056, 0.067], { k: 0.035 });
  s.ball([0, 1.599, -0.077], [0.0225 * j, 0.0155, 0.0175], { k: 0.024 }); s.limb([0, 1.52, 0.026], [0, 1.66, 0.016], 0.0535 * j, 0.051 * j, { k: 0.016 });
  both(d => {
    s.limb(at(d, 0.05 * j, 1.636, 0.002), at(d, 0.02 * j, 1.602, -0.066), 0.0125, 0.011, { k: 0.018 }); s.ball(at(d, 0.043, 1.677, -0.055), [0.02, 0.015, 0.022], { k: 0.032 }); s.ball(at(d, 0.034 * j, 1.65, -0.058), [0.022, 0.024, 0.024], { k: 0.03 });
    s.limb(at(d, 0.013, 1.721, -0.083), at(d, 0.052, 1.722, -0.062), 0.0135, 0.012, { k: 0.02 });
    s.ball(at(d, 0.0315, 1.701, -0.096), [0.0205, 0.0135, 0.02], { sub: true, k: 0.014 });
    s.ball(at(d, 0.0315, 1.7, -0.0705), [0.0155, 0.0135, 0.0145], { k: 0.0015 });
    s.limb(at(d, 0.017, 1.7075, -0.0835), at(d, 0.047, 1.707, -0.0725), 0.0042, 0.0045, { k: 0.004 }); s.limb(at(d, 0.018, 1.692, -0.082), at(d, 0.045, 1.693, -0.0725), 0.0036, 0.0038, { k: 0.005 });
    s.ball(at(d, 0.0115, 1.6685, -0.098), [0.0085, 0.007, 0.0105], { k: 0.007 });
    s.ball(at(d, 0.078, 1.697, 0.01), [0.0075, 0.026, 0.0165], { k: 0.008, rot: [0.18, -0.35 * d, 0.1 * d] }); s.ball(at(d, 0.086, 1.699, 0.004), [0.007, 0.015, 0.008], { sub: true, k: 0.006 });
  });
  s.limb([0, 1.715, -0.086], [0, 1.6735, -0.111], 0.0085, 0.0115, { k: 0.013 });
  if (f.cover) { s.ball([0, 1.645, -0.028], [0.063, 0.06, 0.077], { k: 0.02 }); return; }
  s.ball([0, 1.6415, -0.0855], [0.0265, 0.006, 0.0095], { k: 0.009 }); s.ball([0, 1.6305, -0.0845], [0.022, 0.0068, 0.0098], { k: 0.007 });
  s.part = HAIR;
  s.ball([0, 1.724, 0.036], [0.0778, 0.083, 0.083], { k: 0.003 });
  if (f.pony) { s.chain([[0, 1.735, 0.095, 0.022], [0, 1.72, 0.135, 0.026], [0, 1.64, 0.152, 0.025], [0.006, 1.56, 0.142, 0.007]], { k: 0.012 }); }
  if (f.beard) s.ball([0, 1.618, -0.04], [0.052 * j, 0.034 * f.beard, 0.055], { k: 0.02 });
  if (f.moustache) both(d => s.limb(at(d, 0.002, 1.655, -0.1), at(d, 0.031, 1.6445, -0.08), 0.0065, 0.0035, { k: 0.004 }));
}
function paintFace(p: Painter, f: Face) {
  const skin = new THREE.Color(f.skin), tone = (h: number, s: number, l: number) => '#' + skin.clone().offsetHSL(h, s, l).getHexString();
  p.rect(-4, 1.4, 4, 2, { c: f.skin, r: 0.62 });
  p.pair([[0.55, 1.67], [0.7, 1.665]], { c: tone(-0.02, 0.12, -0.04), w: 0.035, blur: 14, a: 0.6, open: true }); p.oval(0, 1.672, 0.13, 0.018, { c: tone(-0.02, 0.1, -0.03), blur: 10, a: 0.6 });
  p.pair([[0.15, 1.703], [0.58, 1.7]], { c: tone(-0.01, 0, -0.12), w: 0.03, blur: 8, a: 0.55, open: true });
  p.rect(-0.95, 1.55, 0.95, 1.655, { c: f.hair, a: f.beard ? 0 : f.slim ? 0 : 0.22, blur: 14 });
  const lip = '#' + skin.clone().lerp(new THREE.Color('#7a2f2a'), 0.42).multiplyScalar(0.85).getHexString();
  if (f.beard) p.poly([[-1.3, 1.69], [-0.75, 1.65], [-0.28, 1.66], [0, 1.662], [0.28, 1.66], [0.75, 1.65], [1.3, 1.69], [1.2, 1.52], [-1.2, 1.52]], { c: f.hair, a: 0.92, blur: 5, r: 0.95, h: 0.55 });
  p.oval(0, 1.6362, f.beard ? 0.2 : 0.27, f.beard ? 0.006 : 0.0082, { c: lip, r: 0.45, blur: 2 }); p.poly([[-0.25, 1.6368], [0, 1.6358], [0.25, 1.6368]], { c: '#2a1210', a: 0.8, w: 0.0018, open: true, smooth: true });
  for (const d of [1, -1]) { // eyes sit at angle ~0.42 rad
    const x = 0.42 * d;
    p.oval(x, 1.6993, 0.15, 0.0052, { c: '#b5aca2', r: 0.2 }); p.oval(x * 0.985, 1.6998, 0.08, 0.006, { c: f.slim ? '#4b6a3b' : '#4a2f1b', r: 0.1 }); p.oval(x * 0.985, 1.7, 0.034, 0.0034, { c: '#050505', r: 0.1 }); p.oval(x * 0.985 + 0.02, 1.7022, 0.01, 0.0011, { c: '#ffffff' });
    p.poly([[x - 0.19, 1.711], [x + 0.19, 1.711], [x + 0.165, 1.7015], [x + 0.07, 1.7048], [x - 0.07, 1.7048], [x - 0.165, 1.7015]], { c: tone(-0.01, 0, -0.06), smooth: true, blur: 0.6 });
    p.poly([[x - 0.17, 1.6985], [x - 0.08, 1.7048], [x + 0.08, 1.7048], [x + 0.17, 1.6985]], { c: '#1c120d', w: 0.0028, open: true, smooth: true });
    p.poly([[0.17 * d, 1.717], [0.44 * d, 1.7265], [0.74 * d, 1.718]], { c: f.hair, w: 0.0072, open: true, smooth: true, a: 0.9, blur: 0.8 });
  }
  if (!f.cover) p.poly([[1.18, 1.76], [1.1, 1.71], [1.22, 1.66], [1.4, 1.7], [1.45, 1.6], [4, 1.6], [4, 2], [1, 2]], { c: f.hair, r: 0.8, blur: 2 }).poly([[-1.18, 1.76], [-1.1, 1.71], [-1.22, 1.66], [-1.4, 1.7], [-1.45, 1.6], [-4, 1.6], [-4, 2], [-1, 2]], { c: f.hair, r: 0.8, blur: 2 });
  if (!f.cover) p.pair([[1.4, 1.65], [1.36, 1.7], [1.5, 1.73], [1.78, 1.725], [1.8, 1.68], [1.62, 1.65]], { c: tone(-0.01, 0.04, -0.03), blur: 1 }); // ears
  if (f.cover) { p.rect(-4, 1.4, 4, 1.679, { c: '#14171f', r: 1, h: 0.62 }); p.rect(-4, 1.728, 4, 2, { c: '#14171f', r: 1, h: 0.62 }); p.pair([[0.95, 1.6], [0.95, 1.8], [4, 1.8], [4, 1.6]], { c: '#14171f', r: 1, h: 0.62 }); p.pair([[0.95, 1.679], [0.95, 1.728]], { c: '#0c0e13', w: 0.004, open: true }); }
  p.rect(-4, 1.4, -3.03, 1.513, { c: '#ffffff', r: 1 }); // sampled by the untextured parts
}
function shield(c: V3, r: number, tilt: number) {
  const o = new THREE.Shape(); o.moveTo(0, r * 1.15); o.quadraticCurveTo(r * 0.5, r * 0.8, r, r * 0.85); o.quadraticCurveTo(r * 1.1, -r * 0.4, 0, -r * 1.2); o.quadraticCurveTo(-r * 1.1, -r * 0.4, -r, r * 0.85); o.quadraticCurveTo(-r * 0.5, r * 0.8, 0, r * 1.15);
  const put = (g: THREE.BufferGeometry, part: number) => { g.rotateY(Math.PI).rotateX(tilt).translate(...c); if (!g.index) g.setIndex([...Array(g.getAttribute('position').count).keys()]); extras.push({ part, geo: g }); };
  put(new THREE.ExtrudeGeometry(o, { depth: 0.002, bevelSize: 0.0016, bevelThickness: 0.0016, bevelSegments: 2, curveSegments: 6 }), METAL);
  put(new THREE.SphereGeometry(r * 0.5, 16, 10).scale(1, 1, 0.35).translate(0, 0, 0.0036), TRIM);
}
function cap(s: Sculpt) {
  s.part = SHELL;
  s.field((x, y, z) => { // crown, flat underneath
    const px = x / 0.0905, py = (y - 1.742) / 0.084, pz = (z - 0.01) / 0.108, k0 = Math.sqrt(px * px + py * py + pz * pz); return Math.max((k0 - 1) * 0.086, 1.741 - y - Math.max(0, z) * -0.06);
  }, [0, 1.77, 0.01], 0.14, { k: 0.006 });
  const peak = new THREE.SphereGeometry(1, 40, 16).scale(0.078, 0.0055, 0.1).translate(0, 1.7475, -0.088), a = peak.getAttribute('position');
  for (let i = 0; i < a.count; i++) { const x = a.getX(i), z = a.getZ(i); a.setY(i, a.getY(i) - x * x * 4.4 + (z + 0.09) * 0.17); } peak.computeVertexNormals(); extras.push({ part: SHELL, geo: peak });
  s.ball([0, 1.826, 0.01], [0.008, 0.005, 0.008], { k: 0.003 }); shield([0, 1.781, -0.0935], 0.0165, 0.5);
}
const helmet = (root: Sculpt, extra: 'goggles' | 'visor' | 'headset' | 'glasses') => root.nest(s => {
  s.part = SHELL;
  s.ball([0, 1.742, 0.016], [0.107, 0.106, 0.128], { k: 0.004 });
  s.ball([0, 1.7, 0.012], [0.094, 0.104, 0.112], { sub: true, k: 0.006 }); s.box([0, 1.63, -0.09], [0.2, 0.105, 0.1], 0.02, { sub: true, k: 0.012 });
  both(d => s.ball(at(d, 0.115, 1.675, 0.0), [0.05, 0.043, 0.05], { sub: true, k: 0.012 })); s.box([0, 1.6, 0.1], [0.2, 0.06, 0.2], 0.01, { sub: true, k: 0.008 });
  s.part = DARK;
  s.box([0, 1.79, -0.103], [0.02, 0.023, 0.01], 0.005, { k: 0.003, rot: [0.5, 0, 0] });
  both(d => { s.box(at(d, 0.106, 1.737, 0.012), [0.007, 0.01, 0.052], 0.004, { k: 0.002, rot: [-0.12, 0, 0.12 * d] }); s.chain([[0.088 * d, 1.705, -0.028, 0.0055], [0.066 * d, 1.625, -0.045, 0.0055], [0.02 * d, 1.588, -0.075, 0.0055]], { k: 0.004 }); });
  s.limb([-0.02, 1.588, -0.075], [0.02, 1.588, -0.075], 0.0065, 0.0065, { k: 0.004 });
  if (extra === 'headset') { both(d => { s.ball(at(d, 0.092, 1.69, 0.008), [0.022, 0.036, 0.03], { k: 0.004 }); }); s.chain([[-0.09, 1.672, -0.012, 0.0032], [-0.07, 1.645, -0.075, 0.0032], [-0.028, 1.64, -0.104, 0.0045]], { k: 0.002 }); }
  if (extra === 'goggles') { s.box([0, 1.772, -0.106], [0.068, 0.026, 0.018], 0.014, { k: 0.004, rot: [0.42, 0, 0] }); s.torus([0, 1.765, 0.014], 0.108, 0.006, { k: 0.003, rot: [-0.1, 0, 0], scale: [1, 2, 1.18] }); s.part = TRIM; s.box([0, 1.774, -0.119], [0.058, 0.018, 0.012], 0.01, { k: 0.002, rot: [0.42, 0, 0] }); }
  if (extra === 'glasses') { s.box([0, 1.7025, -0.098], [0.062, 0.019, 0.009], 0.007, { k: 0.003 }); both(d => s.limb(at(d, 0.06, 1.708, -0.092), at(d, 0.083, 1.705, -0.01), 0.004, 0.004, { k: 0.003 })); s.part = TRIM; s.box([0, 1.702, -0.103], [0.057, 0.0145, 0.0085], 0.006, { k: 0.001 }); }
  if (extra === 'visor') {
    lathe(TRIM, [[0.113, 1.615], [0.1165, 1.612], [0.122, 1.68], [0.1215, 1.758], [0.118, 1.76], [0.1185, 1.68], [0.113, 1.615]], 0.97, 1.18, 0.006, 3.5); // curved polycarbonate shell
    lathe(DARK, [[0.1185, 1.752], [0.1235, 1.752], [0.1235, 1.768], [0.1185, 1.768]], 0.97, 1.18, 0.006, 3.5);
    s.part = DARK; both(d => s.ball(at(d, 0.113, 1.742, -0.004), [0.012, 0.02, 0.02], { k: 0.004 }));
  }
}, 0.002);
const NAVY = '#16233f', copBase: Palette = { ...base, [FACE]: { c: [1, 1, 1], r: 1 }, [HAIR]: { c: [1, 1, 1], r: 1.1 }, [SHELL]: { c: rgb(NAVY), r: 0.95 }, [DARK]: { c: rgb('#0d0f14'), r: 0.6 }, [METAL]: { c: rgb('#cfd8e6'), r: 0.3, m: 1 }, [TRIM]: { c: rgb('#46618c'), r: 0.1, m: 1 } };
const shell = { [SHELL]: { c: rgb('#1c2538'), r: 0.6 } };
const cop = (f: Face, gear: (s: Sculpt) => void, surf: Palette = {}): HeadDef => ({ fine: 0.8, surf: { ...copBase, ...surf }, sculpt(s) { face(s, f); gear(s); }, paint(p) { paintFace(p, f); } });
const shades = (s: Sculpt) => { cap(s); s.part = TRIM; both(d => { s.ball(at(d, 0.0315, 1.699, -0.093), [0.0255, 0.0165, 0.009], { k: 0.002, rot: [0, -0.3 * d, -0.08 * d] }); }); s.part = DARK; s.limb([-0.012, 1.705, -0.103], [0.012, 1.705, -0.103], 0.0025, 0.0025, { k: 0.002 }); both(d => s.limb(at(d, 0.055, 1.707, -0.084), at(d, 0.08, 1.705, 0.005), 0.0028, 0.0028, { k: 0.002 })); };
const COPS: HeadDef[] = [
  cop({ skin: '#d3a07e', hair: '#2b1d14' }, cap),
  cop({ skin: '#c99672', hair: '#1c1512', cover: true }, s => helmet(s, 'goggles'), shell),
  cop({ skin: '#dcae8c', hair: '#5a3419', slim: true, pony: true }, cap),
  cop({ skin: '#c99672', hair: '#1c1512', cover: true }, s => helmet(s, 'visor'), shell),
  cop({ skin: '#7a4b31', hair: '#120d0b', beard: 1 }, cap),
  cop({ skin: '#c08a66', hair: '#3a2a1e', moustache: true }, s => helmet(s, 'headset'), shell),
  cop({ skin: '#e0b697', hair: '#8a6234' }, shades),
  cop({ skin: '#a87450', hair: '#17110d', cover: true }, s => helmet(s, 'glasses'), shell),
];

const def = (team: Team, v: number) => (team === 'robbers' ? MASKS : COPS)[v & 7];
/** Whether the neck above the collar is bare skin, and its colour. */
export const neckColor = (team: Team, v: number) => (team === 'robbers' ? NIGHT : [1, 3, 7].includes(v & 7) ? '#14171f' : ['#d3a07e', '', '#dcae8c', '', '#7a4b31', '#c08a66', '#e0b697'][v & 7]);

const solid = (g: THREE.BufferGeometry, part: number): SdfMesh => { const pos = g.getAttribute('position').array as Float32Array, n = pos.length / 3; return { pos, nor: g.getAttribute('normal').array as Float32Array, ao: new Float32Array(n).fill(1), part: new Uint8Array(n).fill(part), idx: new Uint32Array(g.index!.array) }; };
const geoCache = new Map<string, THREE.BufferGeometry>();
export function headGeometry(team: Team, variant: number, voxel: number) {
  const key = team + (variant & 7) + voxel, old = geoCache.get(key); if (old) return old;
  extras = [];
  const d = def(team, variant), s = new Sculpt(); if (d.cover) { s.nest(d.sculpt, 0.002); d.cover(s); } else d.sculpt(s);
  const h = 0.0076 * voxel * (d.fine ?? 1), mesh = s.mesh([-0.215, 1.5, -0.26], [0.215, d.top ?? 1.9, 0.2], h);
  const g = skinned([mesh, ...extras.map(x => solid(x.geo, x.part))].map(mesh => ({
    mesh, surf: p => d.surf[p], side: px => px > 0, blankUv: [0.006, 0.01], plain: team === 'cops' ? p => p !== FACE && p !== HAIR : undefined,
    uv(x, y, z, right) { let a = Math.atan2(x, -z); if (right && a < -1.6) a += TAU; if (!right && a > 1.6) a -= TAU; return [0.5 + a / TAU, (y - Y0) / (Y1 - Y0)]; },
    weights(x, y, _z, _p, out) { const hd = smooth(1.545, 1.6, y); out.set(B.head, hd); out.set(B.neck, (1 - hd) * 0.6); out.set(B.chest, (1 - hd) * (0.4 + Math.abs(x))); },
  } satisfies SkinPart)));
  geoCache.set(key, g); return g;
}
export function headTextures(team: Team, variant: number, texScale: number, aniso: number) {
  const d = def(team, variant), p = new Painter(1024, 512, team === 'robbers', texScale);
  p.view(0, 0, 1024, 512, -Math.PI, Math.PI, Y0, Y1); d.paint(p);
  p.grain(0.02, 0.05, 0.03, 0);
  return p.textures(aniso, 1);
}
export type { P2 };
