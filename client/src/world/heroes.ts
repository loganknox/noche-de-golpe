// The robbers' garage and the three landmark blocks: police station, jeweller and all-night market.
import { Matrix4 } from 'three';
import { CURB, HIDEOUT, MAP, type Building, type Rect } from '../../../shared/map.ts';
import { FAC } from './facade.ts';
import { GLOW, PAT, type Kit, type Mat } from './kit.ts';
import type { Site } from './site.ts';

const IRON: Mat = { c: 0x17191c, r: 0.45, m: 0.7 }, STEEL: Mat = { c: 0x99a0a6, r: 0.34, m: 0.95, p: PAT.steel }, GOLD: Mat = { c: 0xd29a3c, r: 0.26, m: 1 };
const BRICK: Mat = { c: 0x7a3a26, r: 0.85, p: PAT.brick }, CONCRETE: Mat = { c: 0x7d7c78, r: 0.8, p: PAT.concrete }, WOOD: Mat = { c: 0x7a4c28, r: 0.7, p: PAT.wood };
const F = CURB;
const both = (k: Kit, f: Kit, x: number, z: number, yaw: number, fn: () => void) => k.at(x, 0, z, yaw, () => { f.at(x, 0, z, yaw, fn); });

export function buildHideout(site: Site) {
  const h = HIDEOUT, w = h.wall, H = h.height, C = h.ceiling, G = h.gate, k = site.kit(95, 95), f = site.fine(95, 95), cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2, hx = (h.x1 - h.x0) / 2, hz = (h.z1 - h.z0) / 2;
  const IN: Rect = { x0: h.x0 + w, x1: h.x1 - w, z0: h.z0 + w, z1: h.z1 - w };
  // --- outside. The gate looks west: local +z = -x, local right = +z... seen from the street
  const g0 = G.z0 - cz, g1 = G.z1 - cz;
  k.at(h.x0, 0, cz, -Math.PI / 2, () => {
    k.mat(BRICK).panel(-hz, hz, 0, H, 0, [g0, g1, -1, G.height]);
    k.mat(CONCRETE).box(-hz - 0.1, g0 - 0.3, 0, 0.7, 0, 0.1, 'zy').box(g1 + 0.3, hz + 0.1, 0, 0.7, 0, 0.1, 'zy');
    k.mat({ c: 0x2c3136, r: 0.5, m: 0.7, p: PAT.rust }).box(g0 - 0.3, g0, 0, G.height + 0.35, 0, 0.14, 'zy').box(g1, g1 + 0.3, 0, G.height + 0.35, 0, 0.14, 'zy').box(g0 - 0.3, g1 + 0.3, G.height, G.height + 0.35, 0, 0.14, 'z');
    k.mat({ c: 0x4d5a5c, r: 0.5, m: 0.5, p: PAT.corrugated }).box(g0 + 0.05, g1 - 0.05, G.height - 0.45, G.height, -0.5, -0.42, 'Y');
    k.mat({ c: 0xe0a713, r: 0.6, p: PAT.hazard }).box(g0 - 0.24, g0 - 0.06, F, 1.4, 0.14, 0.15).box(g1 + 0.06, g1 + 0.24, F, 1.4, 0.14, 0.15);
    k.mat({ c: 0x111315, r: 0.5 }).box(-3.3, 3.3, 5.75, 6.95, 0, 0.14, 'z');
    f.at(h.x0, 0, cz, -Math.PI / 2, () => { for (const x of [-7.6, -2.6, 2.6, 7.6]) f.mat(IRON).bar([x, 7.6, 0], [x, 7.9, 0.9], 0.03).lathe(x, 0.95, [[0.34, 7.55], [0.1, 7.85], [0.04, 7.95]], 12).mat({ c: 0xffb765, r: 0.4, e: 12 }).box(x - 0.12, x + 0.12, 7.55, 7.6, 0.83, 1.07); });
  });
  site.signs.add('shop:TALLER', h.x0 - 0.16, 6.35, cz, -1, 0, 6.2, 0.8, GLOW.steady, 1.02);
  for (const [x, z, yaw, n] of [[h.x1, cz, Math.PI / 2, hz], [cx, h.z0, Math.PI, hx], [cx, h.z1, 0, hx]] as const) k.at(x, 0, z, yaw, () => {
    k.mat(BRICK).panel(-n, n, 0, H); k.mat(CONCRETE).box(-n, n, 0, 0.7, 0, 0.08, 'zy').mat(BRICK);
    for (let u = -n + 0.4; u <= n; u += (2 * n - 0.8) / 4) k.box(u - 0.35, u + 0.35, 0, H, 0, 0.16, 'zy');
  });
  const fac = site.facade(95, 95);
  for (let i = 0; i < 4; i++) { const u = -hx + 2.9 + i * 5.3; fac.add({ x: cx + u - 1.5, y: 4.1, z: h.z1 + 0.02, nx: 0, nz: 1, w: 3, h: 2, style: FAC.hall, seed: i }); fac.add({ x: cx + u + 1.5, y: 4.1, z: h.z0 - 0.02, nx: 0, nz: -1, w: 3, h: 2, style: FAC.hall, seed: i + 9 }); }
  // roof: parapet, sawtooth lights, vents
  k.mat(CONCRETE).box(h.x0 - 0.12, h.x1 + 0.12, H, H + 0.2, h.z0 - 0.12, h.z0 + 0.3).box(h.x0 - 0.12, h.x1 + 0.12, H, H + 0.2, h.z1 - 0.3, h.z1 + 0.12).box(h.x0 - 0.12, h.x0 + 0.3, H, H + 0.2, h.z0, h.z1).box(h.x1 - 0.3, h.x1 + 0.12, H, H + 0.2, h.z0, h.z1);
  k.mat({ c: 0x3a3d40, r: 0.9, p: PAT.corrugated }).box(h.x0, h.x1, H - 0.4, H - 0.35, h.z0, h.z1, 'yxXzZ');
  for (const x of [88, 94, 100]) { k.mat(IRON).box(x, x + 3, H - 0.4, H + 1.3, h.z0 + 3, h.z1 - 3, 'yX').mat({ c: 0xffc680, r: 0.3, e: 0.9 }).box(x + 2.96, x + 3, H + 0.1, H + 1.2, h.z0 + 3.2, h.z1 - 3.2, 'x'); }
  f.mat(STEEL).cyl(104, 88, H - 0.4, H + 2.4, 0.3, 0.3, 12).cyl(104, 88, H + 2.4, H + 2.7, 0.5, 0.1, 12);

  // --- inside
  k.mat({ c: 0x4a4038, r: 0.9 }).box(IN.x0, IN.x1, C - 0.02, C, IN.z0, IN.z1, 'YxXzZ');
  const inner = (x: number, z: number, yaw: number, n: number, gate = false) => k.at(x, 0, z, yaw, () => {
    const hole: [number, number, number, number] | undefined = gate ? [-g1, -g0, -1, G.height] : undefined;
    k.mat({ c: 0x1c5a55, r: 0.55, p: PAT.brick }).panel(-n, n, 0, 1.7, 0, hole && [hole[0], hole[1], -1, 2]).mat({ c: 0xa08d74, r: 0.85, p: PAT.brick }).panel(-n, n, 1.7, C, 0, hole && [hole[0], hole[1], 1, G.height]);
    k.mat({ c: 0xffb02e, r: 0.6 }); if (gate) k.box(-n, hole![0], 1.68, 1.78, 0, 0.012, 'z').box(hole![1], n, 1.68, 1.78, 0, 0.012, 'z'); else k.box(-n, n, 1.68, 1.78, 0, 0.012, 'z');
  });
  inner(IN.x0, cz, Math.PI / 2, hz - w, true); inner(IN.x1, cz, -Math.PI / 2, hz - w); inner(cx, IN.z0, 0, hx - w); inner(cx, IN.z1, Math.PI, hx - w);
  k.mat({ c: 0x2c3136, r: 0.5, m: 0.7, p: PAT.rust }).box(h.x0, IN.x0, 0, G.height, G.z0 - 0.02, G.z0, 'zyYxX').box(h.x0, IN.x0, 0, G.height, G.z1, G.z1 + 0.02, 'ZyYxX').box(h.x0, IN.x0, G.height, G.height + 0.02, G.z0, G.z1, 'YxXzZ');
  // trusses, lamps, chain hoist
  for (let x = IN.x0 + 2; x < IN.x1; x += 4.2) {
    k.mat({ c: 0x6e3222, r: 0.55, m: 0.5, p: PAT.rust }).box(x - 0.1, x + 0.1, C - 0.2, C, IN.z0, IN.z1, 'YzZ').box(x - 0.08, x + 0.08, C - 0.85, C - 0.72, IN.z0, IN.z1, 'zZ');
    for (let i = 0; i < 12; i++) { const z = IN.z0 + (i / 12) * (IN.z1 - IN.z0), n = (IN.z1 - IN.z0) / 12; f.mat({ c: 0x6e3222, r: 0.55, m: 0.5 }).bar([x, i % 2 ? C - 0.2 : C - 0.78, z], [x, i % 2 ? C - 0.78 : C - 0.2, z + n], 0.035, 4); }
  }
  for (const x of [89.5, 95, 100.5]) for (const z of [91.5, 100.5]) {
    f.mat(IRON).bar([x, 4.35, z], [x, C, z], 0.015, 4); k.mat({ c: 0x1f6b5a, r: 0.35, m: 0.4 }).lathe(x, z, [[0.48, 4], [0.14, 4.28], [0.06, 4.4]], 16); k.mat({ c: 0xffc98a, r: 0.4, e: 11 }).sphere(x, 4.05, z, 0.13, 8);
    site.lights.add({ x, y: 4, z, color: 0xffc286, power: 38, radius: 9, room: IN });
  }
  site.lights.room(IN, 0xffd2a8, 0.5);
  site.lights.add({ x: 104, y: 3.4, z: cz, color: 0xff4fa3, power: 13, radius: 8, room: IN }); site.lights.add({ x: 95, y: 2.6, z: 87.4, color: 0x9fdcff, power: 9, radius: 6, room: IN });
  site.lights.add({ x: 81.8, y: 4.4, z: 96, color: 0xffb060, power: 55, radius: 15 }); site.lights.add({ x: 88, y: 3, z: 108, color: 0xffb060, power: 14, radius: 8 });
  site.lights.accents.push({ x: 103, y: 3.5, z: cz, color: 0xff4fa3, power: 16, radius: 11, mode: GLOW.neon });
  // back wall neon and heist board. Everything on the walls is shallower than a player's reach
  site.neon.add('neon:4', IN.x1 - 0.1, 3.9, cz, -1, 0, 6.4, 3.4, GLOW.neon);
  both(k, f, cx, IN.z0, 0, () => toolWall(k, f)); k.at(cx + 1, 0, IN.z1, Math.PI, () => planBoard(site, k, f, cx + 1, IN.z1));
  both(k, f, IN.x1, 88.6, -Math.PI / 2, () => shelf(k, f, 1.8));
  for (const [i, z] of [100.2, 101.7, 103.2].entries()) for (let n = 0; n < 2; n++) k.at(IN.x1 - 0.1, 2.35 + n * 1.0, z, -Math.PI / 2, () => k.mat({ c: 0x121314, r: 0.9 }).transform(ROT_X, () => k.lathe(0, 0, [[0.44, -0.02], [0.46, 0.05], [0.42, 0.18], [0.26, 0.2], [0.24, 0.02]], 18)).mat(i % 2 ? STEEL : GOLD).disc(0, 0, 0.06, 0.24, 14));
  for (let i = 0; i < 26; i++) { const t = i / 25, x = IN.x0 + 0.4 + t * (IN.x1 - IN.x0 - 0.8), sag = Math.sin((t * 4 % 1) * Math.PI) * 0.4; f.mat({ c: [0xffb02e, 0xff4f6d, 0x4fe0ff][i % 3], r: 0.4, e: 6 }).sphere(x, 5 - sag, IN.z1 - 0.12, 0.05, 6); }
}
const ROT_X = new Matrix4().makeRotationX(Math.PI / 2);

function toolWall(k: Kit, f: Kit) {
  k.mat({ c: 0x6b5236, r: 0.8, p: PAT.wood }).box(-5, 5, 1.95, 4, 0, 0.05, 'z').mat({ c: 0xd8ecff, r: 0.4, e: 7 }).box(-4.4, 4.4, 4.2, 4.26, 0.1, 0.2).mat(IRON).box(-4.6, 4.6, 4.26, 4.32, 0, 0.24);
  const cols = [0xc22b1f, 0xe0a713, 0x2a6fb0, 0x2f8f4d];
  for (let i = 0; i < 20; i++) {
    const x = -4.7 + i * 0.49, y = 3.75 - (i % 3) * 0.1, kind = i % 5, c: Mat = { c: cols[i % 4], r: 0.45 };
    if (kind === 0) f.mat(STEEL).box(x - 0.025, x + 0.025, y - 0.7, y, 0.05, 0.09).lathe(x, 0.07, [[0.08, y], [0.08, y + 0.05]], 6).box(x - 0.09, x + 0.09, y - 0.02, y + 0.07, 0.05, 0.09);
    else if (kind === 1) f.mat(WOOD).box(x - 0.025, x + 0.025, y - 0.65, y, 0.05, 0.1).mat(IRON).box(x - 0.15, x + 0.15, y - 0.03, y + 0.08, 0.04, 0.13);
    else if (kind === 2) f.mat(c).box(x - 0.04, x + 0.04, y - 0.2, y + 0.05, 0.05, 0.12).mat(STEEL).box(x - 0.012, x + 0.012, y - 0.62, y - 0.2, 0.07, 0.095);
    else if (kind === 3) f.mat(STEEL).box(x - 0.17, x + 0.17, y - 0.55, y - 0.08, 0.05, 0.065).mat(WOOD).box(x - 0.1, x + 0.1, y - 0.1, y + 0.08, 0.05, 0.09);
    else f.mat(c).box(x - 0.13, x + 0.13, y - 0.3, y, 0.05, 0.2).box(x - 0.05, x + 0.05, y - 0.55, y - 0.3, 0.05, 0.16).mat(STEEL).box(x + 0.13, x + 0.36, y - 0.14, y - 0.09, 0.1, 0.13);
  }
  for (const s of [-1, 1]) { k.mat({ c: 0x9a1f16, r: 0.38, m: 0.35 }).box(s * 7.6 - 1, s * 7.6 + 1, F, 1.5, 0, 0.24, 'zy'); for (let i = 0; i < 5; i++) f.mat(STEEL).box(s * 7.6 - 0.8, s * 7.6 + 0.8, 0.34 + i * 0.25, 0.37 + i * 0.25, 0.24, 0.275, 'z'); k.mat({ c: 0x2f4a55, r: 0.5, m: 0.3 }).box(s * 7.6 - 1.2, s * 7.6 + 1.2, 2.4, 3.4, 0, 0.24, 'z'); }
}
function planBoard(site: Site, k: Kit, f: Kit, wx: number, wz: number) {
  k.mat({ c: 0x8a6540, r: 0.95 }).box(-2.6, 2.6, 1.9, 4.1, 0, 0.05, 'z').mat({ c: 0x3a2512, r: 0.6 }).box(-2.7, 2.7, 1.8, 1.9, 0, 0.09, 'z').box(-2.7, 2.7, 4.1, 4.2, 0, 0.09, 'z');
  f.at(wx, 0, wz, Math.PI, () => {
    f.mat({ c: 0x2a5d92, r: 0.8, e: 0.12 }).box(-1.1, 1.1, 2.2, 3.8, 0.05, 0.06, 'z').mat({ c: 0xdcecff, r: 0.8, e: 0.3 }); // blueprint of the bank
    for (const [a, b, c, e] of [[-0.9, 0.9, 2.4, 2.42], [-0.9, 0.9, 3.58, 3.6], [-0.9, -0.88, 2.4, 3.6], [0.88, 0.9, 2.4, 3.6], [-0.4, 0.4, 3.0, 3.02], [-0.4, -0.38, 3, 3.6], [0.38, 0.4, 3, 3.6]]) f.box(a, b, c, e, 0.06, 0.064, 'z');
    f.mat({ c: 0xff2a1c, r: 0.7, e: 0.5 }).bar([0, 3.3, 0.08], [1.6, 3.5, 0.08], 0.01, 3).bar([0, 3.3, 0.08], [-1.7, 2.6, 0.08], 0.01, 3).bar([1.6, 3.5, 0.08], [1.9, 2.4, 0.08], 0.01, 3).disc(0, 3.3, 0.066, 0.12, 14);
    for (const [x, y] of [[-1.7, 3.5], [-1.75, 2.55], [1.7, 3.5], [1.95, 2.4], [1.45, 2.5]]) f.mat({ c: 0xe6e0d0, r: 0.8 }).box(x - 0.2, x + 0.2, y - 0.25, y + 0.25, 0.05, 0.058, 'z').mat({ c: 0x3a3a3a, r: 0.7 }).box(x - 0.16, x + 0.16, y - 0.12, y + 0.2, 0.058, 0.06, 'z');
  });
  site.lights.add({ x: wx, y: 4.6, z: wz - 1, color: 0xffd9a8, power: 7, radius: 5, room: site.lights.rooms.at(-1)!.r });
  for (const x of [-4.2, 4.4]) site.signs.add('busca', wx - x, 2.7, wz - 0.03, 0, -1, 0.9, 0.55);
}
function shelf(k: Kit, f: Kit, w: number) {
  k.mat(IRON); for (const x of [-w, w]) for (const z of [0.06, 0.5]) k.box(x - 0.03, x + 0.03, F, 2.6, z - 0.03, z + 0.03);
  for (const y of [0.4, 1.1, 1.8, 2.5]) { k.mat(STEEL).box(-w, w, y, y + 0.04, 0.03, 0.53); for (let i = 0; i < 6; i++) { const x = -w + 0.35 + i * 0.6, h = 0.2 + ((i * 7 + y * 10) % 4) * 0.08; f.mat({ c: [0xc22b1f, 0x8a6a3c, 0x2a6fb0, 0xd0c6ac, 0x2f8f4d][(i + Math.round(y * 3)) % 5], r: 0.6 }).box(x - 0.2, x + 0.2, y + 0.04, y + 0.04 + h, 0.1, 0.45, 'y'); } }
}

/** Plain volume with a facade program per side and a parapet. */
function volume(site: Site, b: Building, style: number, ground: number, bays: number, floors: number, lit: number, trim: Mat) {
  const fac = site.facade(b.x, b.z), k = site.kit(b.x, b.z), top = b.h - 0.9;
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const W = nx ? b.d : b.w, D = nx ? b.w : b.d, fx = b.x + nx * D / 2, fz = b.z + nz * D / 2, x = fx - nz * W / 2, z = fz + nx * W / 2, n = Math.round(bays * W / b.w);
    fac.add({ x, y: ground, z, nx, nz, w: W, h: top - ground, style, seed: b.seed % 700, bays: n, floorH: (top - ground) / floors, lit });
    if (nz !== 1) fac.add({ x, y: 0, z, nx, nz, w: W, h: ground, style: FAC.blind, seed: b.seed % 71 });
    k.at(fx, 0, fz, Math.atan2(nx, nz), () => k.mat(trim).box(-W / 2 - 0.15, W / 2 + 0.15, top, b.h, -0.35, 0.15).box(-W / 2 - 0.1, W / 2 + 0.1, ground - 0.2, ground, 0, 0.12, 'z'));
  }
  k.mat({ c: 0x3a3c3f, r: 0.9, p: PAT.concrete }).box(b.x - b.w / 2, b.x + b.w / 2, b.h - 0.5, b.h - 0.45, b.z - b.d / 2, b.z + b.d / 2, 'yxXzZ');
  for (const [u, v] of [[-0.25, -0.2], [0.2, 0.1], [0.3, -0.3]]) k.mat({ c: 0x8d9296, r: 0.45, m: 0.6 }).chamfer(b.x + u * b.w - 1, b.x + u * b.w + 1, b.h - 0.45, b.h + 0.75, b.z + v * b.d - 0.7, b.z + v * b.d + 0.7, 0.06);
}
const bay = (site: Site, x: number, z: number, w: number, h: number, style: number, seed: number) => site.facade(x, z).add({ x: x - w / 2, y: 0, z, nx: 0, nz: 1, w, h, style, seed });

export function buildHeroes(site: Site) {
  for (const b of MAP.buildings) { if (b.kind === 'police') police(site, b); else if (b.kind === 'jewelry') jewelry(site, b); else if (b.kind === 'market') market(site, b); }
}

function police(site: Site, b: Building) {
  const z = b.z + b.d / 2, k = site.kit(b.x, b.z), f = site.fine(b.x, b.z), G = 4.4, BLUE: Mat = { c: 0x2f7bff, r: 0.4, e: 7 };
  volume(site, b, FAC.police, G, 8, 2, 0.75, { c: 0x2a313b, r: 0.5, m: 0.3 });
  for (const [i, x] of [-10.6, -6, 6, 10.6].entries()) bay(site, b.x + x, z, 4.4, G, FAC.lobby, 5 + i); bay(site, b.x, z, 7.6, G, FAC.lobby, 40);
  both(k, f, b.x, z, 0, () => {
    const S: Mat = { c: 0x59626e, r: 0.7, p: PAT.concrete };
    k.mat(S); for (const x of [-12.9, -8.3, -3.8, 3.8, 8.3, 12.9]) k.box(x - 0.24, x + 0.24, 0, G, 0, 0.16, 'zy');
    k.mat({ c: 0x232a34, r: 0.4, m: 0.5 }).box(-5.4, 5.4, 3.75, 4.25, 0, 2.3, 'z').mat({ c: 0xe8f2ff, r: 0.4, e: 5 }).box(-4.6, 4.6, 3.72, 3.75, 0.7, 0.85, 'Y').box(-4.6, 4.6, 3.72, 3.75, 1.6, 1.75, 'Y').mat(BLUE).box(-5.42, 5.42, 3.82, 3.9, 0.1, 2.33, 'zyY').box(-13.02, 13.02, b.h - 0.75, b.h - 0.62, 0.05, 0.18);
    k.mat({ c: 0x0a1424, r: 0.4 }).box(-6.1, 6.1, 4.3, 5.86, 0.15, 1.2); k.mat({ c: 0x0a1424, r: 0.4 }).box(-1.35, 1.35, 9.1, 11.8, 0, 0.18, 'z');
    for (const s of [-1, 1]) { // old-school blue lanterns
      k.mat(IRON).box(s * 3.4 - 0.05, s * 3.4 + 0.05, 2.35, 2.45, 0.1, 0.55).cyl(s * 3.4, 0.55, 2.98, 3.2, 0.24, 0.04, 6).mat({ ...BLUE, e: 11, g: GLOW.police }).cyl(s * 3.4, 0.55, 2.45, 2.98, 0.14, 0.2, 6);
      f.mat(STEEL).bar([s * 7.2, 5, 0], [s * 7.2, 8.6, 1.9], 0.04, 6); f.mat({ c: s < 0 ? 0xb71c1c : 0x1a4fae, r: 0.9 }).quad([s * 7.2, 6.4, 0.8], [s * 7.2 + 0.05, 5.5, 1.75], [s * 7.2, 7.6, 1.8], [s * 7.2, 8.5, 1.85]).quad([s * 7.2, 8.5, 1.85], [s * 7.2, 7.6, 1.8], [s * 7.2 + 0.05, 5.5, 1.75], [s * 7.2, 6.4, 0.8]);
      f.mat({ c: 0x15181b, r: 0.4 }).box(s * 5.8 - 0.09, s * 5.8 + 0.09, 3.35, 3.5, 0, 0.35);
    }
  });
  site.signs.add('comisaria', b.x, 5.08, z + 1.22, 0, 1, 11.6, 2.1); site.signs.add('escudo', b.x, 10.45, z + 0.2, 0, 1, 2.4, 1.5);
  f.at(b.x + 7, b.h, b.z - 2, 0, () => { f.mat(IRON).bar([0, -0.5, 0], [0, 9, 0], 0.09, 6); for (let i = 1; i < 6; i++) f.bar([-0.6, i * 1.4, 0], [0.6, i * 1.4, 0], 0.03, 4); f.mat({ c: 0xff2a1c, r: 0.4, e: 14, g: GLOW.beacon }).sphere(0, 9.1, 0, 0.16, 6); });
  for (const x of [-9, -3, 3, 9]) site.lights.add({ x: b.x + x, y: 3.4, z: z + 1.6, color: 0xc4deff, power: 22, radius: 11 });
  for (const s of [-1, 1]) site.lights.accents.push({ x: b.x + s * 3.4, y: 2.8, z: z + 1.1, color: 0x2f6bff, power: 26, radius: 14, mode: GLOW.police });
}

function jewelry(site: Site, b: Building) {
  const z = b.z + b.d / 2, k = site.kit(b.x, b.z), f = site.fine(b.x, b.z), G = 4.6, BLACK: Mat = { c: 0x0f0e10, r: 0.1, p: PAT.marble };
  volume(site, b, FAC.deco, G, 8, 2, 0.3, { c: 0x1a1817, r: 0.3 });
  for (const [i, x] of [-7.7, -3.5, 3.5, 7.7].entries()) bay(site, b.x + x, z, i % 3 ? 4 : 4.6, G, FAC.jewels, 11 + i); bay(site, b.x, z, 3, G, FAC.portal, 3);
  both(k, f, b.x, z, 0, () => {
    k.mat(BLACK); for (const x of [-10, -5.5, -1.5, 1.5, 5.5, 10]) { k.mat(BLACK).box(x - 0.3, x + 0.3, 0, G, 0, 0.18, 'zy').mat(GOLD).box(x - 0.3, x + 0.3, 0.3, 0.38, 0, 0.2, 'z').box(x - 0.3, x + 0.3, 3.3, 3.38, 0, 0.2, 'z').box(x - 0.035, x + 0.035, 0.38, 3.3, 0.18, 0.2, 'z'); }
    k.mat(BLACK).box(-10.1, 10.1, G - 0.95, G + 0.35, 0, 0.3, 'z').mat(GOLD).box(-10.15, 10.15, G + 0.35, G + 0.45, 0, 0.42, 'z').box(-10.15, 10.15, G - 1.02, G - 0.95, 0, 0.34, 'z');
    k.mat({ c: 0xffc56b, r: 0.4, e: 5 }).box(-10, 10, G + 0.46, G + 0.5, 0.2, 0.28); k.mat({ c: 0xffc56b, r: 0.4, e: 3 }).box(-10.05, 10.05, b.h + 0.02, b.h + 0.07, 0.1, 0.17);
    // cut stone over the door
    for (const [r0, y0, r1, y1] of [[0, 6.1, 0.95, 7.2], [0.95, 7.2, 0.62, 7.6]]) for (let i = 0; i < 8; i++) f.mat({ c: i % 2 ? 0xffd98a : 0xffb94a, r: 0.15, m: 0.6, e: i % 2 ? 2.4 : 1.1 }).at(0, 0, 0.7, 0, () => f.lathe(0, 0, [[r0, y0], [r1, y1]], 1, Math.PI / 4, i * Math.PI / 4));
  });
  site.signs.add('joyeria', b.x, G - 0.3, z + 0.31, 0, 1, 6.6, 2.4);
  for (const x of [-7.5, -3.5, 3.5, 7.5]) site.lights.add({ x: b.x + x, y: 2.4, z: z + 1.3, color: 0xffcf8e, power: 14, radius: 9 }); site.lights.add({ x: b.x, y: 5, z: z + 2.4, color: 0xffc06a, power: 20, radius: 12 });
}

function market(site: Site, b: Building) {
  const z = b.z + b.d / 2, k = site.kit(b.x, b.z), G = 4.4, GREEN: Mat = { c: 0x2bff8a, r: 0.4, e: 4.5 }, ORANGE: Mat = { c: 0xff6a1a, r: 0.4, e: 4 };
  volume(site, b, FAC.office, G, 7, 1, 0.5, { c: 0xc9cec9, r: 0.5 });
  for (const [i, x] of [-7.5, -2.5, 2.5, 7.5].entries()) bay(site, b.x + x, z, 5, G, FAC.market, 21 + i);
  k.at(b.x, 0, z, 0, () => {
    k.mat({ c: 0xd8ded9, r: 0.35 }).box(-10.15, 10.15, G - 0.95, G + 0.75, 0, 0.55, 'z').box(-10.1, -9.75, 0, G - 0.95, 0, 0.12, 'zy').box(9.75, 10.1, 0, G - 0.95, 0, 0.12, 'zy');
    k.mat(GREEN).box(-10.17, 10.17, G + 0.75, G + 0.83, 0, 0.58, 'z').mat(ORANGE).box(-10.17, 10.17, G - 1.03, G - 0.95, 0, 0.58, 'z').mat({ c: 0xeafff6, r: 0.4, e: 5 }).box(-9.6, 9.6, G - 1.04, G - 1.0, 0.2, 0.34, 'Y');
    k.mat(IRON).box(3.4, 3.6, b.h - 0.5, b.h + 3.6, -1.1, -0.9).box(8.4, 8.6, b.h - 0.5, b.h + 3.6, -1.1, -0.9).mat({ c: 0x0a0d0c, r: 0.4 }).box(2.6, 9.4, b.h + 0.7, b.h + 3.1, -1, -0.75);
  });
  site.signs.add('market', b.x, G - 0.1, z + 0.56, 0, 1, 11.6, 1.7); site.neon.add('neon:3', b.x + 6, b.h + 1.9, z - 0.72, 0, 1, 6.6, 3.6, GLOW.neon);
  for (const x of [-7.5, -2.5, 2.5, 7.5]) site.lights.add({ x: b.x + x, y: 2.8, z: z + 1.4, color: 0xd2ffe9, power: 24, radius: 11 });
  site.lights.accents.push({ x: b.x + 6, y: b.h, z: z + 1.5, color: 0x4dffb0, power: 30, radius: 16, mode: GLOW.neon });
}
