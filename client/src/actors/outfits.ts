// Painted clothing for the front/back projected body sheet, one look per variant.
import type { Team } from '../../../shared/types.ts';
import type { Outfit } from './body.ts';
import { PROJ } from './body.ts';
import { neckColor } from './heads.ts';
import { Painter, type P2, type Paint } from './painter.ts';
import { J } from './rig.ts';
import { rng } from '../../../shared/map.ts';

export interface Look {
  outfit: Outfit; /** overall height factor */ size: number;
  top: string; legs: string; shoes: string; gloves: string; accent: string; shirt?: string; tie?: string; stripe?: boolean;
}
const ROBBERS: Look[] = [
  { outfit: 'hoodie', size: 1.0, top: '#2c2d34', legs: '#3d372c', shoes: '#c9c2b4', gloves: '#101012', accent: '#ffab2e' },
  { outfit: 'tactical', size: 1.02, top: '#5a452e', legs: '#24252a', shoes: '#15130f', gloves: '#1a1613', accent: '#ffab2e' },
  { outfit: 'suit', size: 1.0, top: '#1a1b20', legs: '#1a1b20', shoes: '#0d0c0c', gloves: '#0c0c0e', accent: '#e0a63a', shirt: '#e9e4da', tie: '#0d0d10' },
  { outfit: 'suit', size: 1.04, top: '#5a141e', legs: '#5a141e', shoes: '#120d0b', gloves: '#141114', accent: '#d99a2e', shirt: '#121014', tie: '#c98f2e' },
  { outfit: 'hoodie', size: 0.96, top: '#8c3a1c', legs: '#22242b', shoes: '#e2ddd0', gloves: '#141416', accent: '#ffc46a' },
  { outfit: 'tactical', size: 1.03, top: '#25272d', legs: '#1d1e22', shoes: '#0e0e10', gloves: '#101012', accent: '#ffab2e' },
  { outfit: 'suit', size: 1.01, top: '#33353d', legs: '#33353d', shoes: '#0f0d0d', gloves: '#5b1d17', accent: '#d9a441', shirt: '#15151a', tie: '#8c1f1a', stripe: true },
  { outfit: 'suit', size: 0.98, top: '#b98836', legs: '#b98836', shoes: '#3a1f12', gloves: '#1a1410', accent: '#fff0c8', shirt: '#2a1a14', tie: '#6b1f1a' },
];
const COPS: Look[] = [1, 1.02, 0.96, 1.04, 1.01, 1, 0.99, 1.03].map((size, i) => ({
  outfit: 'cop' as const, size, top: i % 2 ? '#232d42' : '#2a3a58', legs: i % 2 ? '#191d28' : '#1c2333', shoes: '#0c0d10', gloves: '#101318', accent: '#4fa3ff',
}));
export const lookOf = (team: Team, v: number) => (team === 'robbers' ? ROBBERS : COPS)[v & 7];

const fd = [(J.wrist[0] - J.elbow[0]), (J.wrist[1] - J.elbow[1])], fl = Math.hypot(fd[0], fd[1]); fd[0] /= fl; fd[1] /= fl;
const ud = [(J.elbow[0] - J.shoulder[0]), (J.elbow[1] - J.shoulder[1])], ul = Math.hypot(ud[0], ud[1]); ud[0] /= ul; ud[1] /= ul;
/** Point on the arm: distance along the forearm from the wrist (negative = up the sleeve) and across it. */
const fore = (a: number, b: number): P2 => [J.wrist[0] + fd[0] * a - fd[1] * b, J.wrist[1] + fd[1] * a + fd[0] * b];
const upper = (a: number, b: number): P2 => [J.shoulder[0] + ud[0] * a - ud[1] * b, J.shoulder[1] + ud[1] * a + ud[0] * b];
const band = (f: (a: number, b: number) => P2, a0: number, a1: number, w = 0.11): P2[] => [f(a0, -w), f(a0, w), f(a1, w), f(a1, -w)];

export function paintBody(team: Team, variant: number, texScale: number) {
  const L = lookOf(team, variant), p = new Painter(2048, 1024, false, texScale), o = L.outfit, r = rng(variant * 91 + (team === 'cops' ? 7 : 3));
  const seam = (c = '#000', a = 0.55): Paint => ({ c, a, w: 0.0035, h: 0.36, r: 0.9, open: true });
  const stitch = (c: string): Paint => ({ c, w: 0.0016, open: true, a: 0.7, dash: [0.006, 0.005], h: 0.56, r: 0.8 });

  for (const front of [true, false]) {
    p.view(front ? 0 : 1024, 0, 1024, 1024, front ? PROJ : -PROJ, front ? -PROJ : PROJ, 0, PROJ * 2);
    p.rect(-1, 0, 1, 1.8, { c: L.top, r: o === 'suit' ? 0.72 : 0.88 });
    // legs
    const hem = o === 'suit' ? 0.862 : o === 'hoodie' ? 0.935 : 0.985;
    p.poly([[-0.3, 0], [0.3, 0], [0.3, hem], [-0.3, hem]], { c: L.legs, r: o === 'suit' ? 0.74 : 0.92 });
    if (o === 'suit' && front) p.poly([[-0.03, 1.0], [0.03, 1.0], [0.085, 0.8], [-0.085, 0.8]], { c: L.legs, r: 0.74, smooth: false });
    if (o === 'suit') {
      p.pair([[0.103, 0.82], [0.108, 0.5], [0.112, 0.1]], { c: '#fff', a: 0.07, w: 0.004, h: 0.66, open: true });
      if (L.stripe) for (let i = -15; i <= 15; i++) p.poly([[i * 0.02, 0], [i * 0.02, 1.5]], { c: '#c9cbd6', a: 0.16, w: 0.0012, open: true });
      if (L.stripe) for (let i = -3; i <= 3; i++) p.pair([upper(-0.02, i * 0.02), upper(0.3, i * 0.02)], { c: '#c9cbd6', a: 0.16, w: 0.0012, open: true }).pair([fore(-0.27, i * 0.02), fore(0, i * 0.02)], { c: '#c9cbd6', a: 0.16, w: 0.0012, open: true });
    } else {
      p.pair([[0.188, hem], [0.18, 0.6], [0.16, 0.25]], seam()); p.pair([[0.015, 0.88], [0.052, 0.55], [0.06, 0.28]], seam());
      p.pair([[0.14, 0.76], [0.22, 0.755], [0.22, 0.59], [0.14, 0.595]], { ...seam(), open: false }); p.pair([[0.14, 0.725], [0.22, 0.72]], seam());
      if (o !== 'hoodie' && front) p.pair([[0.06, 0.585], [0.15, 0.585], [0.158, 0.52], [0.13, 0.445], [0.08, 0.445], [0.052, 0.52]], { c: '#121316', r: 0.55, h: 0.6, smooth: true }).pair([[0.085, 0.55], [0.125, 0.55], [0.128, 0.49], [0.105, 0.475], [0.082, 0.49]], { c: '#2a2c31', r: 0.35, h: 0.7, smooth: true });
      if (front) p.poly([[0, 1], [0.004, 0.93], [0.02, 0.885]], seam());
      else p.pair([[0.035, 0.93], [0.13, 0.935], [0.128, 0.84], [0.082, 0.82], [0.04, 0.84]], { ...seam(), open: false });
    }
    // creases around the joints
    for (let i = 0; i < 9; i++) {
      const y = [0.51, 0.13, 0.86][i % 3] + (r() - 0.5) * 0.12, s = r() < 0.5 ? 1 : -1, dy = (r() - 0.5) * 0.05;
      p.pair([[0.04 + r() * 0.02, y], [0.1, y + dy * 0.4 + 0.008], [0.165, y + dy]], { c: s > 0 ? '#fff' : '#000', a: s > 0 ? 0.05 : 0.2, w: 0.008, h: s > 0 ? 0.68 : 0.32, blur: 3, open: true, smooth: true });
    }
    for (let i = 0; i < 8; i++) {
      const a = -0.29 + (r() - 0.5) * 0.12 + (i % 3 === 0 ? 0.22 : 0), s = r() < 0.5, t = (r() - 0.5) * 0.05;
      p.pair([fore(a, -0.05), fore(a + t * 0.4 + 0.01, 0), fore(a + t, 0.05)], { c: s ? '#fff' : '#000', a: s ? 0.05 : 0.2, w: 0.008, h: s ? 0.68 : 0.32, blur: 3, open: true, smooth: true });
    }
    // shoes
    if (o === 'suit') { p.rect(-0.3, 0, 0.3, 0.075, { c: L.shoes, r: 0.22 }); p.rect(-0.3, 0, 0.3, 0.012, { c: '#050505', r: 0.8 }); }
    else {
      const sneaker = o === 'hoodie';
      p.rect(-0.3, 0, 0.3, sneaker ? 0.14 : 0.262, { c: L.shoes, r: sneaker ? 0.7 : 0.5 }); p.rect(-0.3, 0, 0.3, 0.03, { c: sneaker ? '#f3efe6' : '#070708', r: 0.85, h: 0.6 });
      if (sneaker) p.rect(-0.3, 0.03, 0.3, 0.036, { c: L.accent, r: 0.7 }); else p.rect(-0.3, 0.03, 0.3, 0.034, { c: '#000', h: 0.3, r: 0.9 });
      if (front) for (let i = 0; i < 7; i++) { const y = 0.075 + i * (sneaker ? 0.009 : 0.024); p.pair([[0.088, y], [0.136, y + 0.006]], { c: sneaker ? '#77705f' : '#26272b', w: 0.004, h: 0.75, r: 0.9, open: true }); }
    }
    // gloves
    p.pair(band(fore, o === 'suit' ? 0.004 : -0.045, 0.3), { c: L.gloves, r: 0.5 }); p.pair([fore(o === 'suit' ? 0.006 : -0.043, -0.1), fore(o === 'suit' ? 0.006 : -0.043, 0.1)], seam('#000', 0.9));
    if (!front || o === 'cop') p.pair([fore(0.1, -0.035), fore(0.1, 0.035)], { c: '#2c2e33', w: 0.014, h: 0.7, r: 0.4, open: true });
    p.pair(band(fore, -0.03, -0.012), { c: '#2b2b2f', r: 0.7, h: 0.62, a: o === 'suit' ? 0 : 1 });
    if (o === 'suit') p.pair(band(fore, -0.013, 0.004), { c: L.shirt!, r: 0.7 });

    if (o === 'suit') suit(p, L, front, seam);
    if (o === 'hoodie') hoodie(p, L, front, seam, stitch);
    if (o === 'tactical') tactical(p, L, front, seam, stitch);
    if (o === 'cop') cop(p, L, front, seam, stitch);
    // arm band in the team colour, readable from any side
    p.pair(band(upper, 0.15, 0.178), { c: L.accent, r: 0.45, h: 0.6 });
  }
  const cloth = o === 'suit' ? 0.05 : 0.08;
  p.grain(cloth, 0.08, 0.07);
  for (const front of [true, false]) p.view(front ? 0 : 1024, 0, 1024, 1024, front ? PROJ : -PROJ, front ? -PROJ : PROJ, 0, PROJ * 2).poly([[-0.063, 1.54], [0, front ? 1.528 : 1.542], [0.063, 1.54], [0.07, 1.8], [-0.07, 1.8]], { c: neckColor(team, variant), r: 0.72, h: 0.5 });
  return p;
}
type Mk = (c?: string, a?: number) => Paint;

function suit(p: Painter, L: Look, front: boolean, seam: Mk) {
  p.pair([[0.185, 1.46], [0.165, 1.36], [0.185, 1.28]], seam()); // armhole
  if (!front) {
    p.poly([[0, 1.5], [0, 0.98]], seam()); p.poly([[0, 0.98], [0.004, 0.84]], { ...seam('#000', 1), w: 0.006 }); p.pair([[0.1, 1.36], [0.075, 1.1], [0.09, 0.86]], seam('#000', 0.4));
    p.poly([[-0.085, 1.505], [0, 1.488], [0.085, 1.505], [0.07, 1.56], [-0.07, 1.56]], { c: L.top, h: 0.68, r: 0.7 }); p.poly([[-0.085, 1.503], [0, 1.487], [0.085, 1.503]], { ...seam('#000', 0.9), smooth: true });
    return;
  }
  p.poly([[0, 1.105], [0.052, 1.3], [0.062, 1.53], [-0.062, 1.53], [-0.052, 1.3]], { c: L.shirt!, r: 0.7, h: 0.42 });
  for (let i = 0; i < 4; i++) p.oval(0.012, 1.14 + i * 0.08, 0.004, 0.004, { c: '#999', r: 0.3 });
  p.poly([[-0.012, 1.485], [0.012, 1.485], [0.023, 1.17], [0, 1.12], [-0.023, 1.17]], { c: L.tie!, r: 0.45, h: 0.6 }); p.poly([[-0.018, 1.515], [0.018, 1.515], [0.012, 1.48], [-0.012, 1.48]], { c: L.tie!, r: 0.4, h: 0.75 });
  for (let i = 0; i < 9; i++) p.poly([[-0.022, 1.18 + i * 0.034], [0.022, 1.2 + i * 0.034]], { c: L.accent, a: 0.35, w: 0.0022, open: true });
  p.poly([[-0.022, 1.255], [0.022, 1.255]], { c: '#d9a441', w: 0.005, m: 1, r: 0.3, h: 0.9, open: true }); // tie bar
  p.pair([[0.012, 1.505], [0.05, 1.55], [0.062, 1.52], [0.045, 1.462]], { c: L.shirt!, r: 0.65, h: 0.66 });
  // notch lapels
  const lapel: P2[] = [[0.006, 1.095], [0.055, 1.16], [0.092, 1.3], [0.1, 1.4], [0.076, 1.415], [0.088, 1.445], [0.066, 1.53], [0.05, 1.45], [0.036, 1.3]];
  p.pair(lapel, { c: '#000', a: 0.5, blur: 5 }); p.pair(lapel, { c: L.top, r: 0.58, h: 0.72 }); p.pair([...lapel.slice(0, 7)], { c: '#fff', a: 0.12, w: 0.0018, open: true }); p.pair([[0.076, 1.415], [0.045, 1.43]], seam('#000', 0.8));
  p.poly([[0, 1.1], [-0.008, 1.0], [-0.055, 0.87]], { ...seam('#000', 0.95), w: 0.005 }); p.oval(-0.004, 1.085, 0.0075, 0.0075, { c: '#0a0a0a', r: 0.25, h: 0.8 }); p.oval(-0.004, 1.02, 0.0075, 0.0075, { c: '#0a0a0a', r: 0.25, h: 0.8 });
  p.pair([[0.075, 1.0], [0.155, 1.012], [0.155, 0.975], [0.077, 0.965]], { c: L.top, r: 0.65, h: 0.64 }); p.pair([[0.075, 1.0], [0.155, 1.012], [0.155, 0.975], [0.077, 0.965]], { ...seam('#000', 0.6), open: false });
  p.poly([[-0.07, 1.335], [-0.125, 1.35], [-0.125, 1.33], [-0.072, 1.317]], { c: L.top, r: 0.6, h: 0.62 }); p.poly([[-0.074, 1.336], [-0.085, 1.366], [-0.094, 1.346], [-0.106, 1.37], [-0.121, 1.349]], { c: L.accent, r: 0.45, h: 0.7 });
}
function hoodie(p: Painter, L: Look, front: boolean, seam: Mk, stitch: (c: string) => Paint) {
  p.pair([[0.06, 1.52], [0.14, 1.4], [0.18, 1.3]], seam()); p.pair([[0.066, 1.52], [0.146, 1.4], [0.186, 1.3]], stitch(L.accent));
  for (let i = -20; i <= 20; i++) p.poly([[i * 0.0105, 0.935], [i * 0.0105, 0.975]], { c: '#000', a: 0.35, w: 0.004, h: 0.35, open: true });
  p.poly([[-0.24, 0.978], [0.24, 0.978]], seam()); for (let i = -4; i <= 4; i++) p.pair([fore(-0.07, i * 0.011), fore(-0.035, i * 0.011)], { c: '#000', a: 0.35, w: 0.004, h: 0.35, open: true });
  if (front) {
    p.poly([[0.115, 1.0], [0.115, 1.055], [0.075, 1.14], [-0.075, 1.14], [-0.115, 1.055], [-0.115, 1.0]], { ...seam(), open: false }); p.pair([[0.108, 1.058], [0.07, 1.135]], stitch(L.accent));
    p.poly([[0, 1.51], [0, 1.24]], { c: '#0c0c0d', w: 0.008, h: 0.4, r: 0.5, open: true }); p.poly([[0, 1.51], [0, 1.24]], { c: '#b99a5a', w: 0.004, dash: [0.003, 0.003], m: 1, r: 0.4, h: 0.6, open: true }); p.rect(-0.005, 1.245, 0.005, 1.27, { c: '#d9a441', m: 1, r: 0.3, h: 0.9 });
    p.pair([[0.035, 1.49], [0.042, 1.4], [0.038, 1.3]], { c: L.accent, w: 0.0065, h: 0.85, r: 0.6, open: true, smooth: true }); p.pair([[0.038, 1.302], [0.038, 1.282]], { c: '#e8e0cc', w: 0.008, h: 0.9, r: 0.4, open: true });
    p.oval(-0.1, 1.33, 0.022, 0.022, { c: L.accent, w: 0.004, h: 0.6 }); p.poly([[-0.112, 1.322], [-0.1, 1.345], [-0.088, 1.322]], { c: L.accent, w: 0.004, open: true });
  } else {
    // a back print so teammates know each other from behind
    p.oval(0, 1.3, 0.09, 0.09, { c: L.accent, w: 0.008, h: 0.56, r: 0.6 }); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; p.poly([[Math.cos(a) * 0.1, 1.3 + Math.sin(a) * 0.1], [Math.cos(a) * 0.125, 1.3 + Math.sin(a) * 0.125]], { c: L.accent, w: 0.008, open: true, r: 0.6 }); }
    p.poly([[-0.05, 1.28], [0, 1.35], [0.05, 1.28], [0, 1.25]], { c: L.accent, r: 0.6 }); p.rect(-0.085, 1.1, 0.085, 1.106, { c: L.accent, r: 0.6 });
  }
}
function tactical(p: Painter, L: Look, front: boolean, seam: Mk, stitch: (c: string) => Paint) {
  p.pair([[0.185, 1.47], [0.165, 1.36], [0.182, 1.28]], seam()); p.pair([[0, 1.43], [0.17, 1.41]], seam()); p.pair([[0, 1.424], [0.17, 1.404]], stitch(L.accent));
  beltPaint(p, '#141210');
  const rig = '#1b1a18';
  p.rect(-0.3, 1.125, 0.3, 1.27, { c: rig, r: 0.85, h: 0.6 }); for (let i = 0; i < 3; i++) p.rect(-0.3, 1.145 + i * 0.045, 0.3, 1.157 + i * 0.045, { c: '#2d2a25', r: 0.8, h: 0.72 });
  p.pair([[0.072, 1.27], [0.086, 1.5], [0.12, 1.53], [0.112, 1.5], [0.108, 1.27]], { c: rig, r: 0.85, h: 0.6 });
  if (front) {
    p.poly([[0, 1.55], [0, 1.27]], { c: '#c9a24e', w: 0.005, m: 1, r: 0.4, h: 0.6, dash: [0.003, 0.003], open: true });
    for (let i = -1; i <= 1; i++) { const x = i * 0.082; p.rect(x - 0.034, 1.13, x + 0.034, 1.262, { c: '#24221e', r: 0.8, h: 0.62 }, 0.006); p.rect(x - 0.034, 1.205, x + 0.034, 1.262, { c: '#2f2c26', r: 0.75, h: 0.7 }, 0.005); p.rect(x - 0.008, 1.196, x + 0.008, 1.215, { c: L.accent, r: 0.5, h: 0.8 }); }
    p.rect(0.082, 1.33, 0.108, 1.345, { c: '#0c0c0c', h: 0.9, r: 0.3 }); p.rect(-0.108, 1.33, -0.082, 1.345, { c: '#0c0c0c', h: 0.9, r: 0.3 });
  } else {
    p.poly([[-0.1, 1.27], [0.1, 1.27], [0.1, 1.42], [-0.1, 1.42]], { ...seam('#000', 0.4), open: false });
    p.poly([[-0.07, 1.31], [0, 1.39], [0.07, 1.31], [0.045, 1.31], [0, 1.36], [-0.045, 1.31]], { c: L.accent, r: 0.5, h: 0.58 }); p.poly([[-0.05, 1.285], [0, 1.34], [0.05, 1.285], [0.03, 1.285], [0, 1.315], [-0.03, 1.285]], { c: L.accent, r: 0.5, h: 0.58, a: 0.65 });
  }
}
function beltPaint(p: Painter, c: string) { p.rect(-0.3, 0.985, 0.3, 1.03, { c, r: 0.45, h: 0.62 }); p.rect(-0.03, 0.984, 0.03, 1.032, { c: '#8d8f94', r: 0.3, m: 1, h: 0.9 }, 0.004); p.rect(0.16, 0.84, 0.3, 0.965, { c: '#0f1013', r: 0.45, h: 0.6 }); p.rect(-0.3, 0.955, -0.05, 0.985, { c, r: 0.45 }); p.rect(0.05, 0.955, 0.16, 0.985, { c, r: 0.45 }); }
function cop(p: Painter, L: Look, front: boolean, seam: Mk, stitch: (c: string) => Paint) {
  p.pair([[0.185, 1.47], [0.165, 1.36], [0.182, 1.28]], seam()); beltPaint(p, '#0d0e12');
  const vest = '#0f1626', web = '#1b263f';
  p.poly([[-0.2, 1.05], [0.2, 1.05], [0.2, 1.24], [0.155, 1.3], [0.148, 1.44], [0.13, 1.54], [0.066, 1.54], [0.056, 1.43], [-0.056, 1.43], [-0.066, 1.54], [-0.13, 1.54], [-0.148, 1.44], [-0.155, 1.3], [-0.2, 1.24]], { c: vest, r: 0.9, h: 0.6 });
  for (let i = 0; i < 4; i++) p.rect(-0.2, 1.08 + i * 0.042, 0.2, 1.093 + i * 0.042, { c: web, r: 0.8, h: 0.72 });
  p.pair([[0.137, 1.1], [0.137, 1.42]], stitch('#3d5588'));
  // shoulder patch
  p.pair([upper(0.055, -0.03), upper(0.055, 0.03), upper(0.1, 0.032), upper(0.125, 0), upper(0.1, -0.032)], { c: '#dfe6f2', r: 0.7, h: 0.6 }); p.pair([upper(0.062, -0.023), upper(0.062, 0.023), upper(0.098, 0.025), upper(0.116, 0), upper(0.098, -0.025)], { c: '#2458b8', r: 0.7, h: 0.62 }); p.pair([upper(0.072, 0), upper(0.105, 0)], { c: '#ffd25a', w: 0.008, open: true });
  const tag = (y: number, w: number, h: number, size: number) => { p.rect(-w, y - h, w, y + h, { c: '#0a1020', r: 0.7, h: 0.64 }, 0.008); p.rect(-w + 0.004, y - h + 0.004, w - 0.004, y + h - 0.004, { c: '#9fb8e6', w: 0.0022, r: 0.3 }, 0.006); p.text('POLICÍA', 0, y - 0.002, size, { c: '#f4f8ff', r: 0.25, h: 0.7 }, '900', 1); };
  if (front) {
    p.poly([[-0.02, 1.53], [0.02, 1.53], [0, 1.47]], { c: '#c9d6ee', r: 0.8 });
    tag(1.375, 0.066, 0.02, 0.031);
    for (let i = 0; i < 3; i++) { const x = -0.085 + i * 0.066; p.rect(x - 0.028, 1.085, x + 0.028, 1.205, { c: '#131b2d', r: 0.85, h: 0.6 }, 0.005); p.rect(x - 0.028, 1.155, x + 0.028, 1.205, { c: '#1d2943', r: 0.8, h: 0.72 }, 0.004); p.rect(x - 0.006, 1.147, x + 0.006, 1.165, { c: '#39414f', h: 0.85, r: 0.4 }); }
    p.rect(0.082, 1.105, 0.134, 1.195, { c: '#141c2e', r: 0.8, h: 0.62 }, 0.005);
    p.rect(-0.138, 1.305, -0.086, 1.405, { c: '#08090c', r: 0.35, h: 0.7 }, 0.004); p.rect(-0.13, 1.35, -0.094, 1.385, { c: '#1f2b3b', r: 0.15, h: 0.75 }); p.oval(-0.12, 1.396, 0.003, 0.003, { c: '#5dff9a' }); for (let i = 0; i < 4; i++) p.rect(-0.128, 1.315 + i * 0.008, -0.096, 1.318 + i * 0.008, { c: '#000', h: 0.3 });
    p.poly([[0.075, 1.31], [0.104, 1.315], [0.12, 1.3], [0.112, 1.27], [0.09, 1.25], [0.068, 1.27], [0.062, 1.3]], { c: '#d9b04a', m: 1, r: 0.3, h: 0.85, smooth: true }); p.oval(0.091, 1.285, 0.011, 0.012, { c: '#2458b8', r: 0.3 });
  } else {
    tag(1.35, 0.132, 0.036, 0.064);
    p.rect(-0.13, 1.262, 0.13, 1.284, { c: '#7db4ff', r: 0.25, h: 0.6 }); for (let i = -6; i <= 6; i++) p.poly([[i * 0.02 - 0.006, 1.262], [i * 0.02 + 0.006, 1.284]], { c: '#dcecff', w: 0.007, open: true, r: 0.2 });
    p.poly([[-0.03, 1.47], [-0.03, 1.445], [0.03, 1.445], [0.03, 1.47]], { c: '#1b263f', w: 0.012, open: true, h: 0.85 });
  }
}
