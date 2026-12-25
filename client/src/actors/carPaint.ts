// Texture atlas per body type: panel gaps, lamps, grilles, livery. Glow canvas: R light emission, G "not paint" mask.
import * as THREE from 'three';
import type { Atlas, BodyShape } from './carBody.ts';
import { Painter, type P2, type Paint } from './painter.ts';

export const STRIP = 0.17;
export function atlasFor(shape: BodyShape): Atlas {
  const H = shape.s.hgt, half = shape.A / 2, size = 2048, s = Math.min(size / (2 * H + STRIP + shape.s.hw + 0.02), size / (half + 0.03));
  return { size, s, half, H, top: 2 * H + STRIP, strip: STRIP, blank: [(2.3 * s) / size, 1 - ((2 * H + STRIP / 2) * s) / size] };
}
/** Rectangle inside the strip as UVs, positions in metres from its left end. */
export const stripTile = (at: Atlas, x0: number, x1: number): [number, number, number, number] => [(x0 * at.s) / at.size, 1 - ((2 * at.H + at.strip - 0.01) * at.s) / at.size, (x1 * at.s) / at.size, 1 - ((2 * at.H + 0.01) * at.s) / at.size];
export const TILES = { plate: [0.02, 0.54], police: [0.6, 1.4], hood: [2.6, 3.4] } as const;

const solid = (c: string, o: Paint = {}): Paint => ({ c, r: 0.45, glow: 'rgb(0,255,0)', ...o });
const lamp = (c: string, e: number, o: Paint = {}): Paint => ({ c, r: 0.1, glow: `rgb(${Math.round(e * 255)},255,0)`, ...o });
const gap: Paint = { c: '#020203', w: 0.0085, h: 0.36, r: 0.6, m: 0.39, open: true, glow: 'rgb(0,255,0)' };
const soft: Paint = { c: '#000', a: 0.28, m: 0.39, r: 0.38, w: 0.012, blur: 3, open: true };

export function paintCar(shape: BodyShape, at: Atlas, texScale: number) {
  const s = shape.s, p = new Painter(at.size, at.size, true, texScale), A = shape.A, W = at.half, z = (v: number) => shape.aOf(v), sill = s.sill, police = s.type === 'police', van = s.type === 'van', sport = s.type === 'sport';
  p.dat.fillStyle = 'rgb(128,96,100)'; p.dat.fillRect(0, 0, p.w, p.h); // metallic base coat
  const line = (pts: P2[], o: Paint = {}) => { p.poly(pts, soft); p.poly(pts, { ...gap, ...o }); };
  for (const row of [0, 1]) {
    p.view(0, row * at.H * at.s, (W + 0.03) * at.s, at.H * at.s, row * W, row * W + W + 0.03, 0, at.H); // runs past the seam so mips do not bleed
    if (police) livery(p, shape, z);
    // lower black cladding and road grime
    p.rect(0, 0, A, sill + (sport ? 0.05 : 0.07), solid('#0b0b0d', { r: 0.7, h: 0.45 })); p.rect(0, 0, A, sill + 0.22, { c: '#1a1613', a: 0.4, blur: 26, r: 0.6, m: 0.3 });
    for (const c of [s.axleF, s.axleR]) { p.oval(z(c), s.wheelR, s.arch + 0.022, s.arch + 0.022, van ? solid('#0c0c0e', { r: 0.8 }) : { c: '#000', a: 0.35, blur: 4, m: 0.39 }); p.oval(z(c), s.wheelR, s.arch + 0.012, s.arch + 0.012, solid('#08080a', { r: 0.6 })); }
    // doors
    const beltA = (v: number) => s.edge(v) - 0.03, d0 = sport ? -0.62 : van ? -1.36 : -0.72, d1 = s.pillars[0][0] + (van ? 0.02 : 0.03), d2 = sport ? null : van ? 1.05 : 1.3, low = sill + (sport ? 0.09 : 0.11);
    const door = (a: number, b: number, back: P2[] = []) => { line([[z(a) + 0.07, beltA(a) + 0.05], [z(a) + 0.015, beltA(a) - 0.25], [z(a), low + 0.08], [z(a) + 0.05, low], [z(b) - 0.05, low], [z(b), low + 0.07], ...back, [z(b), beltA(b) + 0.05]], { smooth: false }); };
    door(d0, d1);
    if (d2 !== null && !van) { const b = s.axleR - s.arch * 0.96; line([[z(d1), low + 0.02], [z(d1) + 0.05, low], [z(b) - 0.06, low], [z(b) + 0.03, low + 0.22], [z(s.axleR - 0.27), s.wheelR + s.arch * 0.93], [z(s.axleR - 0.1), beltA(1.2) + 0.05]]); }
    if (van) { door(d1 + 0.12, d2!); line([[z(-0.05), 1.32], [z(2.4), 1.32]], { w: 0.016, c: '#0a0a0b', r: 0.8 }); for (const [a, b] of [[-0.02, 1.0], [1.15, 2.5]]) p.poly([[z(a) + 0.06, 1.4], [z(b) - 0.06, 1.4], [z(b) - 0.06, 2.08], [z(a) + 0.06, 2.08]], { ...soft, open: false, h: 0.35, w: 0.02, blur: 4 }); }
    // handles, side marker, fuel flap
    const hy = beltA(0.2) - (van ? 0.12 : 0.085); for (const h of van ? [d1 - 0.2, d1 + 0.3] : sport ? [d1 - 0.16] : [d1 - 0.17, 1.02]) { p.rect(z(h) - 0.075, hy - 0.024, z(h) + 0.075, hy + 0.018, { c: '#000', a: 0.6, blur: 3, h: 0.25, m: 0.39 }, 0.02); p.rect(z(h) - 0.07, hy - 0.008, z(h) + 0.07, hy + 0.014, { c: '#fff', h: 0.95, r: 0.3, m: 0.39 }, 0.01); }
    p.rect(z(s.axleR) + 0.02, hy - 0.16, z(s.axleR) + 0.18, hy, { ...gap, w: 0.004 }, 0.025);
    p.rect(z(s.axleF) + s.arch + 0.05, 0.62, z(s.axleF) + s.arch + 0.13, 0.645, lamp('#ff9a2a', 0.1), 0.006);
    if (sport) { p.poly([[z(0.62), 0.36], [z(0.83), 0.42], [z(0.86), 0.62], [z(0.78), 0.66], [z(0.6), 0.55]], solid('#060607', { h: 0.12, r: 0.9 })); line([[z(-0.86), 0.62], [z(-0.7), 0.6], [z(-0.72), 0.42]], { w: 0.012 }); }
    front(p, shape); rear(p, shape);
  }
  top(p, shape, at);
  // plate, livery word, badge and the blank texel
  p.view(0, 2 * at.H * at.s, at.size, STRIP * at.s, 0, at.size / at.s, 0, STRIP);
  p.rect(0, 0, 9, STRIP, { c: '#fff', r: 1, m: 0, h: 0.5, glow: 'rgb(0,255,0)' });
  p.rect(0.02, 0.01, 0.54, 0.16, solid('#f2f2ee', { r: 0.4 })); p.rect(0.026, 0.016, 0.534, 0.154, { c: '#111', w: 0.004 }, 0.01); p.rect(0.026, 0.016, 0.075, 0.154, solid('#1b4bb0')); p.text('E', 0.05, 0.05, 0.05, { c: '#fff' }); p.text(police ? '7421 NDG' : sport ? '0880 KRM' : van ? '3316 HLT' : '5162 JBD', 0.305, 0.082, 0.112, solid('#121214', { h: 0.6 }), '900', 0.74);
  p.rect(0.6, 0, 1.4, STRIP, solid('#12367d', { r: 0.35 })); p.text('POLICÍA', 1.0, 0.068, 0.138, solid('#ffffff', { r: 0.25 }), '900', 1.36);
  p.rect(2.6, 0, 3.4, STRIP, { c: '#eef1f5', r: 0.32, m: 0.05, glow: 'rgb(0,255,0)' }); p.text('POLICÍA', 3.0, 0.068, 0.138, solid('#123a8c', { r: 0.3 }), '900', 1.36);
  return bake(p);
}

function front(p: Painter, shape: BodyShape) {
  const s = shape.s, y = s.sill, mesh = (a0: number, a1: number, y0: number, y1: number) => { p.rect(a0, y0, a1, y1, solid('#050506', { r: 0.6, h: 0.3 }), 0.02); for (let i = 0; i < 40; i++) for (let j = 0; j < 12; j++) { const x = a0 + 0.01 + i * 0.03 + (j % 2) * 0.015, v = y0 + 0.012 + j * 0.022; if (x < a1 - 0.012 && v < y1 - 0.008) p.oval(x, v, 0.0095, 0.0068, solid('#1a1b1f', { h: 0.6, r: 0.35, m: 0.8 })); } };
  if (s.type === 'sport') {
    mesh(-0.1, 0.42, 0.19, 0.34); mesh(0.55, 0.87, 0.19, 0.37); p.poly([[0.42, 0.36], [0.5, 0.36], [0.54, 0.18], [0.44, 0.18]], solid('#0a0a0b'));
    p.poly([[0.5, 0.487], [0.72, 0.53], [1.12, 0.585], [1.16, 0.555], [0.92, 0.485], [0.66, 0.445]], lamp('#0b0c10', 0.02, { h: 0.45 }));
    p.poly([[0.53, 0.488], [0.74, 0.521], [1.1, 0.573]], lamp('#f4f8ff', 1, { w: 0.013, open: true })); for (const x of [0.7, 0.82, 0.94]) p.rect(x, 0.468 + (x - 0.7) * 0.13, x + 0.085, 0.492 + (x - 0.7) * 0.13, lamp('#dfe8ff', 0.62), 0.008);
    p.poly([[0, 0.5], [0.4, 0.47], [0.62, 0.4]], { ...soft, a: 0.5 }); return;
  }
  if (s.type === 'van') {
    p.rect(-0.1, y + 0.02, 1.4, 0.56, solid('#17181b', { r: 0.75, h: 0.55 })); mesh(-0.1, 0.72, 0.61, 0.81); mesh(-0.1, 0.6, 0.33, 0.47); p.rect(-0.1, 0.705, 0.7, 0.72, solid('#c9ccd2', { m: 1, r: 0.2, h: 0.8 }));
    p.poly([[0.76, 0.62], [1.12, 0.6], [1.26, 0.78], [1.2, 0.95], [0.86, 0.9], [0.77, 0.82]], lamp('#0d0e12', 0.02, { h: 0.45 })); p.oval(0.9, 0.735, 0.07, 0.07, lamp('#8f98a8', 0.25)); p.oval(0.9, 0.735, 0.05, 0.05, lamp('#ffffff', 1)); p.oval(1.07, 0.755, 0.052, 0.052, lamp('#e8eefc', 0.5)); p.poly([[0.8, 0.645], [1.1, 0.625], [1.2, 0.76]], lamp('#f4f8ff', 0.85, { w: 0.012, open: true })); p.rect(0.84, 0.4, 0.98, 0.46, lamp('#dfe6f5', 0.12), 0.02);
    return;
  }
  const g = y + 0.31, L = g + 0.12;
  mesh(-0.1, 0.5, g, g + 0.125); p.rect(-0.1, g - 0.004, 0.51, g + 0.004, solid('#cfd2d8', { m: 1, r: 0.15, h: 0.85 })); p.rect(-0.1, g + 0.121, 0.51, g + 0.129, solid('#cfd2d8', { m: 1, r: 0.15, h: 0.85 })); p.oval(0, g + 0.062, 0.042, 0.042, solid('#d8dbe0', { m: 1, r: 0.15, h: 0.95 })); p.oval(0, g + 0.062, 0.03, 0.03, solid('#15161a', { r: 0.3 })); p.poly([[-0.018, g + 0.05], [0, g + 0.08], [0.018, g + 0.05]], solid('#e8eaee', { m: 1, r: 0.2 }));
  mesh(-0.1, 0.62, y + 0.055, y + 0.195); p.poly([[0.68, y + 0.07], [0.86, y + 0.08], [0.84, y + 0.18], [0.7, y + 0.2]], solid('#0b0b0d', { h: 0.35 })); p.oval(0.77, y + 0.13, 0.036, 0.036, lamp('#cfd8ea', 0.2));
  p.poly([[0.545, g + 0.0], [0.84, g + 0.005], [1.12, g + 0.07], [1.2, L + 0.012], [0.86, L + 0.018], [0.56, L + 0.004]], lamp('#0a0b0f', 0.02, { h: 0.42 })); // lamp housing
  for (const x of [0.65, 0.78]) { p.oval(x, g + 0.064, 0.044, 0.044, lamp('#7d8798', 0.18, { m: 0.8 })); p.oval(x, g + 0.064, 0.03, 0.03, lamp('#ffffff', 1)); }
  p.poly([[0.57, L - 0.008], [0.86, L + 0.005], [1.15, L + 0.001]], lamp('#f4f8ff', 1, { w: 0.009, open: true })); p.poly([[0.88, g + 0.02], [1.07, g + 0.07]], lamp('#ffb04a', 0.2, { w: 0.018, open: true }));
  p.poly([[0, y + 0.255], [0.6, y + 0.255], [0.95, y + 0.29]], { ...soft, a: 0.4 }); p.poly([[0.53, L + 0.022], [0.9, L + 0.032], [1.18, L + 0.02]], gap);
}
function rear(p: Painter, shape: BodyShape) {
  const s = shape.s, A = shape.A, x = (v: number) => A - v, y = s.sill, red = '#5a0508', hot = '#ff2a1c';
  if (s.type === 'sport') {
    p.rect(x(0.74), 0.6, x(-0.1), 0.76, solid('#070708', { h: 0.4, r: 0.4 })); p.rect(x(0.82), 0.685, x(-0.1), 0.71, lamp(hot, 0.85), 0.01); p.poly([[x(0.98), 0.75], [x(0.72), 0.75], [x(0.7), 0.63], [x(0.84), 0.63]], lamp(red, 0.3)); for (let i = 0; i < 3; i++) p.poly([[x(0.93 - i * 0.07), 0.74], [x(0.86 - i * 0.06), 0.64]], lamp(hot, 0.9, { w: 0.014, open: true }));
    p.rect(x(0.95), 0.1, x(-0.1), 0.33, solid('#09090a', { r: 0.6, h: 0.3 })); for (let i = 0; i < 4; i++) p.rect(x(0.13 + i * 0.17), 0.12, x(0.115 + i * 0.17), 0.31, solid('#1c1d20', { h: 0.9 })); return;
  }
  if (s.type === 'van') {
    p.rect(x(1.15), y + 0.02, x(-0.1), 0.52, solid('#17181b', { r: 0.75, h: 0.55 })); p.poly([[x(0), 0.55], [x(0), 1.2]], { ...gap, w: 0.012 }); p.poly([[x(0.86), 0.56], [x(0.86), 1.2]], gap); p.rect(x(0.2), 0.9, x(0.06), 0.93, solid('#0c0c0e', { h: 0.9 }), 0.01);
    p.rect(x(1.03), 0.62, x(0.89), 1.1, lamp(red, 0.35, { h: 0.65 }), 0.02); p.rect(x(1.015), 0.9, x(0.905), 1.08, lamp(hot, 0.85), 0.012); p.rect(x(1.015), 0.78, x(0.905), 0.88, lamp('#ff9a2a', 0.1), 0.012); p.rect(x(1.015), 0.64, x(0.905), 0.76, lamp('#e9ecf2', 0.08), 0.012);
    return;
  }
  p.poly([[x(1.18), 0.86], [x(0.86), 0.88], [x(0.46), 0.845], [x(0.43), 0.75], [x(0.8), 0.715], [x(1.1), 0.75]], lamp(red, 0.22, { h: 0.4, smooth: false })); p.poly([[x(1.13), 0.85], [x(0.86), 0.866], [x(0.48), 0.834]], lamp(hot, 0.95, { w: 0.011, open: true })); p.poly([[x(1.05), 0.765], [x(0.8), 0.735], [x(0.46), 0.762]], lamp(hot, 0.8, { w: 0.011, open: true })); p.poly([[x(1.09), 0.835], [x(1.03), 0.77]], lamp(hot, 0.8, { w: 0.01, open: true })); p.rect(x(0.66), 0.782, x(0.5), 0.812, lamp('#e9ecf2', 0.12), 0.006);
  p.rect(x(0.42), 0.822, x(-0.1), 0.83, solid('#cfd2d8', { m: 1, r: 0.15, h: 0.8 })); p.rect(x(0.3), 0.67, x(-0.1), 0.81, { c: '#000', a: 0.3, h: 0.4, m: 0.39 });
  p.poly([[x(0), 0.63], [x(0.78), 0.63], [x(0.84), 0.7], [x(0.83), 0.99]], gap); p.rect(x(0.7), y, x(-0.1), y + 0.13, solid('#0b0b0d', { r: 0.7 })); p.rect(x(0.98), 0.4, x(0.8), 0.425, lamp(red, 0.15), 0.008);
  p.poly([[x(0), 0.575], [x(1.0), 0.575]], { ...soft, a: 0.4 });
}
function livery(p: Painter, shape: BodyShape, z: (v: number) => number) {
  const white = '#eef1f5', blue = '#123a8c', A = shape.A, b: Paint = { c: blue, r: 0.32, m: 0.1, glow: 'rgb(0,255,0)' };
  p.rect(0, 0, A, 2, { c: white, r: 0.32, m: 0.05, glow: 'rgb(0,255,0)' });
  p.poly([[z(-1.0), 0], [z(1.5), 0], [z(1.95), 1.1], [z(-0.62), 1.1]], b); p.poly([[z(1.6), 0], [z(1.68), 0], [z(2.13), 1.1], [z(2.05), 1.1]], b); p.poly([[z(-1.2), 0], [z(-1.1), 0], [z(-0.72), 1.1], [z(-0.82), 1.1]], b);
  for (let i = 0; i < 40; i++) { const x = z(-2.0) + i * 0.115; p.poly([[x, 0.4], [x + 0.055, 0.4], [x + 0.085, 0.47], [x + 0.03, 0.47]], { c: '#9fd0ff', r: 0.15, glow: 'rgb(8,255,0)' }); }
}
function top(p: Painter, shape: BodyShape, at: Atlas) {
  const s = shape.s, L = s.len / 2, y0 = 2 * at.H + at.strip;
  // chart: z to the right, x (half width) downwards
  p.view(0, y0 * at.s, s.len * at.s, (s.hw + 0.02) * at.s, -L, L, s.hw + 0.02, 0);
  if (s.type === 'police') p.rect(-L, 0, L, 2, { c: '#eef1f5', r: 0.32, m: 0.05, glow: 'rgb(0,255,0)' });
  const cowl = s.a0 - s.bowF, tail = s.c0 + s.bowR, line = (pts: P2[]) => { p.poly(pts, soft); p.poly(pts, gap); };
  if (s.type === 'van') { line([[-L + 0.2, 0], [-L + 0.23, 0.78], [-L + 0.4, 0.92], [cowl + 0.1, 0.94]]); for (let i = 0; i < 4; i++) p.poly([[-0.7, 0.14 + i * 0.2], [2.5, 0.14 + i * 0.2]], { ...soft, h: 0.75, c: '#fff', a: 0.08, w: 0.03 }); }
  else {
    line([[-L + 0.2, 0], [-L + 0.22, 0.45], [-L + 0.42, 0.7], [-1.3, 0.77], [cowl + 0.14, 0.76]]); line([[tail + 0.02, 0], [tail + 0.0, 0.62], [tail + 0.1, 0.72], [L, 0.74]]);
    if (s.type === 'sport') { p.poly([[-1.35, 0.2], [-1.0, 0.18], [-0.98, 0.42], [-1.28, 0.4]], solid('#070708', { h: 0.15, r: 0.8 })); for (let i = 0; i < 4; i++) p.poly([[-1.28 + i * 0.08, 0.2], [-1.26 + i * 0.08, 0.41]], solid('#2a2b30', { w: 0.018, open: true, h: 0.8 })); }
  }
  p.rect(cowl - 0.02, 0, s.a0 + 0.05, s.hw, solid('#0a0a0c', { r: 0.8, a: 0 })); // hidden by the screen seal
  p.poly([[s.a1 + 0.02, 0.0], [s.a1 + 0.02, 0.6]], gap); p.rect(s.a1 + 0.12, 0, s.a1 + 0.62, s.type === 'sedan' ? 0.4 : 0, solid('#08090c', { r: 0.06 }), 0.04);
}

/** Emission travels in the alpha of the colour map, the paint mask in the blue channel's place of the data map's alpha. */
function bake(p: Painter) {
  const px = (c: CanvasRenderingContext2D) => c.getImageData(0, 0, p.w, p.h).data, col = px(p.col), dat = px(p.dat), emi = px(p.emi!);
  for (let i = 0; i < col.length; i += 4) { col[i + 3] = emi[i]; dat[i + 3] = emi[i + 1]; }
  const tex = (d: Uint8ClampedArray, srgb: boolean) => {
    const t = new THREE.DataTexture(new Uint8Array(d.buffer), p.w, p.h, THREE.RGBAFormat); t.flipY = true; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  };
  return { map: tex(col, true), data: tex(dat, false) };
}
