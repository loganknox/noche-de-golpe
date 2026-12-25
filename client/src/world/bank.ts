// Banco Central: neoclassical shell, marble hall, and the steel vault behind a round door.
import * as THREE from 'three';
import { BANK, CURB, type Rect } from '../../../shared/map.ts';
import { FAC } from './facade.ts';
import { GLOW, Kit, PAT, type Mat } from './kit.ts';
import type { Site } from './site.ts';

const STONE: Mat = { c: 0xb5a88c, r: 0.72, p: PAT.ashlar }, CARVED: Mat = { c: 0xc2b698, r: 0.65 }, BRASS: Mat = { c: 0xc8923a, r: 0.28, m: 1 };
const STEEL: Mat = { c: 0x9aa2a8, r: 0.32, m: 1, p: PAT.steel }, DARK: Mat = { c: 0x2c3136, r: 0.4, m: 0.9, p: PAT.steel }, WARM: Mat = { c: 0xffc680, r: 0.5, e: 5 };
const PLASTER: Mat = { c: 0xcbb68f, r: 0.85 }, GREEN: Mat = { c: 0x1d4a3c, r: 0.18, p: PAT.marble }, WOOD: Mat = { c: 0x5a3218, r: 0.42, p: PAT.wood };
const B = BANK, V = B.vault, HX = B.x1 - B.wall, F = CURB;
const HOLE = { y: 1.74, r: 1.85 };
const HALL: Rect = { x0: B.x0 + B.wall, x1: HX, z0: V.z1, z1: B.z1 - B.wall }, ROOM: Rect = { x0: V.x0, x1: V.x1, z0: B.z0 + B.wall, z1: V.z1 - B.wall };

export interface BankParts { door: THREE.Object3D; wheel: THREE.Object3D }

export function buildBank(site: Site, parent: THREE.Object3D): BankParts {
  exterior(site); hall(site); vaultRoom(site);
  const lights = site.lights;
  lights.room(HALL, 0xffe0bc, 0.4); lights.room(ROOM, 0xd6e6f2, 0.75);
  for (const x of [-7.5, 0, 7.5]) lights.add({ x, y: 4.3, z: 3.2, color: 0xffc88c, power: 34, radius: 10, room: HALL });
  for (const x of [-9, -5, 5, 9]) lights.add({ x, y: 2.4, z: -2.6, color: 0xffd6a0, power: 8, radius: 6, room: HALL });
  lights.add({ x: 0, y: 3.6, z: -2.8, color: 0xe8f2ff, power: 14, radius: 6, room: HALL });
  for (const x of [-3, 3]) for (const z of [-11, -7]) lights.add({ x, y: 4.5, z, color: 0xd9ecff, power: 14, radius: 7, room: ROOM });
  lights.add({ x: 0, y: 3, z: 10.6, color: 0xffc27d, power: 42, radius: 13 }); lights.add({ x: 14.8, y: 2.6, z: 1.75, color: 0xffc27d, power: 16, radius: 8 });
  for (const x of [-8.5, 8.5]) lights.add({ x, y: 5, z: 10.4, color: 0xffb565, power: 40, radius: 13 });
  lights.accents.push(
    { x: -5, y: 5.4, z: 10.6, color: 0xff1a10, power: 170, radius: 34, mode: GLOW.alarm, alarm: true }, { x: 5, y: 5.4, z: 10.6, color: 0xff1a10, power: 170, radius: 34, mode: GLOW.alarm, alarm: true },
    { x: 0, y: 5, z: -2.6, color: 0xff1a10, power: 48, radius: 18, mode: GLOW.alarm, alarm: true });
  return vaultDoor(site, parent);
}

function exterior(site: Site) {
  const k = site.kit(0, 0), f = site.fine(0, 0), H = B.height, W = B.x1, D = B.door, S = B.sideDoor;
  k.at(0, 0, B.z1, 0, () => {
    k.mat(STONE).panel(-W, W, 0, H, 0, [D.x0, D.x1, -1, D.height]);
    k.mat({ c: 0x6e675a, r: 0.55, p: PAT.marble }).box(-W - 0.1, D.x0 - 0.35, 0, 1.1, 0, 0.12, 'zy').box(D.x1 + 0.35, W + 0.1, 0, 1.1, 0, 0.12, 'zy');
    // portal
    k.mat(CARVED).box(D.x0 - 0.5, D.x0, 0, D.height + 0.5, 0, 0.26, 'zy').box(D.x1, D.x1 + 0.5, 0, D.height + 0.5, 0, 0.26, 'zy').box(D.x0 - 0.5, D.x1 + 0.5, D.height, D.height + 0.5, 0, 0.26, 'z').box(D.x0 - 0.8, D.x1 + 0.8, D.height + 0.5, D.height + 0.72, 0, 0.55, 'z');
    // giant half columns stay within a hand of the wall, where the collider is
    for (const s of [-1, 1]) for (const x of [4.15, 7.15, 10.15, 13]) {
      const c = s * x;
      k.mat(CARVED).box(c - 0.62, c + 0.62, 0, 1.35, 0, 0.32, 'zy').lathe(c, -0.24, [[0.6, 1.35], [0.6, 1.5], [0.5, 1.62], [0.5, 5], [0.43, 9.7], [0.5, 9.8], [0.64, 10.1], [0.66, 10.25]], 16, Math.PI, -Math.PI / 2).box(c - 0.72, c + 0.72, 10.25, 10.5, 0, 0.5, 'z');
    }
    k.mat(CARVED).box(-W - 0.3, W + 0.3, 10.5, 11, 0, 0.42, 'z').box(-W - 0.45, W + 0.45, 12.6, 12.85, 0, 0.6, 'z').box(-W - 0.7, W + 0.7, 12.85, 13.1, 0, 0.85, 'z');
    for (let x = -W; x <= W + 0.1; x += 0.6) f.at(0, 0, B.z1, 0, () => f.mat(CARVED).box(x - 0.15, x + 0.15, 12.34, 12.6, 0, 0.48, 'zY'));
    // pediment
    const a = W + 0.6, y = 13.1, p = 17.4;
    k.mat(STONE); const i = k.vert(-a + 0.6, y, 0.1, 0, 0, 1); k.vert(a - 0.6, y, 0.1, 0, 0, 1); k.vert(0, p - 0.3, 0.1, 0, 0, 1); k.tri(i, i + 1, i + 2);
    for (const s of [-1, 1]) k.transform(new THREE.Matrix4().makeRotationZ(-s * Math.atan2(p - y, a)).setPosition(s * a / 2, (y + p) / 2, 0), () => k.mat(CARVED).box(-Math.hypot(a, p - y) / 2, Math.hypot(a, p - y) / 2, -0.12, 0.32, -4, 0.85));
    k.mat(BRASS).at(0, 14.75, 0.1, 0, () => { k.transform(new THREE.Matrix4().makeRotationX(Math.PI / 2), () => k.lathe(0, 0, [[0.95, 0], [0.95, 0.12], [0.8, 0.12], [0.76, 0.05], [0, 0.05]], 28)); });
    k.mat({ c: 0xffcf85, r: 0.5, e: 3 }).disc(0, 14.75, 0.2, 0.42, 6);
    // warm uplights washing the columns
    for (const s of [-1, 1]) for (const x of [4.15, 7.15, 10.15, 13]) k.mat(WARM).box(s * x - 0.2, s * x + 0.2, 1.36, 1.4, 0.3, 0.36);
  });
  k.mat(STONE).at(W, 0, -2.25, Math.PI / 2, () => k.panel(-11.25, 11.25, 0, H, 0, [-S.z1 - 2.25, -S.z0 - 2.25, -1, S.height]));
  k.at(-W, 0, -2.25, -Math.PI / 2, () => k.panel(-11.25, 11.25, 0, H)).at(0, 0, B.z0, Math.PI, () => k.panel(-W, W, 0, H));
  for (const [x, z, yaw, w] of [[W, -2.25, Math.PI / 2, 11.25], [-W, -2.25, -Math.PI / 2, 11.25], [0, B.z0, Math.PI, W]]) k.at(x, 0, z, yaw, () => {
    k.mat(CARVED).box(-w - 0.1, w + 0.1, 3.24, 3.42, 0, 0.3, 'z').box(-w - 0.3, w + 0.3, 10.5, 11, 0, 0.42, 'z').box(-w - 0.7, w + 0.7, 12.75, 13.1, 0, 0.8, 'z');
    for (let u = -w + 0.5; u <= w; u += (2 * w - 1) / 6) k.box(u - 0.5, u + 0.5, 3.4, 10.5, 0, 0.2, 'zy');
  });
  k.mat({ c: 0x4a4b4a, r: 0.85, p: PAT.concrete }).box(-W, W, H - 0.4, H, B.z0, B.z1, 'yxXzZ');
  k.mat({ c: 0x7a7263, r: 0.8 }).box(-W, W, 13.1, H + 0.4, B.z0 - 0.02, B.z0 + 0.35).box(-W - 0.02, -W + 0.35, 13.1, H + 0.4, B.z0, 5).box(W - 0.35, W + 0.02, 13.1, H + 0.4, B.z0, 5);
  // skylight dome over the hall
  k.mat(CARVED).cyl(0, 0, H, H + 1, 4.2, 4, 28).mat({ c: 0xffd9a0, r: 0.25, e: 0.75 }).lathe(0, 0, [[3.8, H + 1], [3.5, H + 2.2], [2.6, H + 3.2], [1.2, H + 3.8], [0, H + 4]], 24);
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; f.mat({ c: 0x35423e, r: 0.5, m: 0.7 }); const at = (r: number, y: number): [number, number, number] => [Math.sin(a) * r, H + y, Math.cos(a) * r]; f.bar(at(3.86, 1), at(3.55, 2.2), 0.07, 4).bar(at(3.55, 2.2), at(2.65, 3.25), 0.07, 4).bar(at(2.65, 3.25), at(0, 4.05), 0.07, 4); }
  // jambs and lintels of both entrances
  k.mat(CARVED).box(D.x0 - 0.02, D.x0, 0, D.height, B.z1 - B.wall, B.z1, 'xyYzZ').box(D.x1, D.x1 + 0.02, 0, D.height, B.z1 - B.wall, B.z1, 'XyYzZ').box(D.x0, D.x1, D.height, D.height + 0.02, B.z1 - B.wall, B.z1, 'YxXzZ');
  k.box(HX, W, S.height, S.height + 0.02, S.z0, S.z1, 'YxXzZ').box(HX, W, 0, S.height, S.z0 - 0.02, S.z0, 'zyYxX').box(HX, W, 0, S.height, S.z1, S.z1 + 0.02, 'ZyYxX');
  k.mat(BRASS).box(W - 0.02, W + 0.1, 0, S.height + 0.1, S.z0 - 0.12, S.z0).box(W - 0.02, W + 0.1, 0, S.height + 0.1, S.z1, S.z1 + 0.12).box(W - 0.02, W + 0.1, S.height, S.height + 0.12, S.z0, S.z1);
  // bronze leaves standing open against the jambs
  for (const s of [-1, 1]) { k.mat({ c: 0x6b4a22, r: 0.35, m: 0.9 }).box(s * 2.46 - 0.05, s * 2.46 + 0.05, F, 3.5, B.z1 - 0.62, B.z1 + 0.2); for (let i = 0; i < 4; i++) f.mat(BRASS).box(s * 2.38 - 0.03, s * 2.38 + 0.03, 0.4 + i * 0.78, 1.0 + i * 0.78, B.z1 - 0.52, B.z1 + 0.1); }

  const fac = site.facade(0, 0), win = (x: number, z: number, nx: number, nz: number, w: number, y: number, h: number, seed: number) => fac.add({ x: x - nz * w / 2 + nx * 0.03, y, z: z + nx * w / 2 + nz * 0.03, nx, nz, w, h, style: FAC.hall, seed });
  for (const s of [-1, 1]) for (const x of [5.65, 8.65, 11.6]) win(s * x, B.z1, 0, 1, 1.7, 2.6, 6.6, x * 7 + s);
  win(0, B.z1, 0, 1, 3.6, 4.6, 5.2, 3);
  for (const z of [-10.3, -7, -3.6, 6]) win(W, z, 1, 0, 1.7, 3.8, 5.6, 20 - z); for (const z of [-10.3, -6.6, -2.9, 0.8, 4.5]) win(-W, z, -1, 0, 1.7, 3.8, 5.6, 40 - z);
  for (const x of [-9, -5, -1, 3, 7, 10.5]) win(x, B.z0, 0, -1, 1.7, 3.8, 5.6, 60 + x);
  site.signs.add('banco', 0, 11.8, B.z1 + 0.3, 0, 1, 11.4, 2.6);
  k.at(0, 0, B.z1, 0, () => k.mat({ c: 0x120c06, r: 0.4 }).box(-W, W, 11, 12.6, 0, 0.27, 'z'));
  for (const s of [-1, 1]) {
    // lanterns and alarm beacons
    f.mat(BRASS).box(s * 3.05 - 0.05, s * 3.05 + 0.05, 2.9, 3, B.z1, B.z1 + 0.35).cyl(s * 3.05, B.z1 + 0.35, 2.45, 2.55, 0.16, 0.2, 6).cyl(s * 3.05, B.z1 + 0.35, 3.05, 3.25, 0.22, 0.03, 6).mat({ ...WARM, e: 9 }).cyl(s * 3.05, B.z1 + 0.35, 2.55, 3.05, 0.13, 0.17, 6);
    k.mat({ c: 0x15171a, r: 0.4 }).cyl(s * 5, B.z1 + 0.35, 5.2, 5.3, 0.24, 0.24, 12).box(s * 5 - 0.06, s * 5 + 0.06, 5.12, 5.2, B.z1, B.z1 + 0.4).mat({ c: 0xff150c, r: 0.25, e: 12, g: GLOW.alarm }).sphere(s * 5, 5.36, B.z1 + 0.35, 0.2, 12, 1.2);
    f.mat({ c: 0x8c1220, r: 0.8 }).at(s * 13, 0, B.z1 + 0.42, 0, () => f.panel(-0.45, 0.45, 5.4, 9.4, 0.12)).mat(BRASS).box(s * 13 - 0.55, s * 13 + 0.55, 9.4, 9.48, B.z1 + 0.4, B.z1 + 0.58);
  }
}

function hall(site: Site) {
  const k = site.kit(0, 0), f = site.fine(0, 0), c = site.casters, C = B.ceiling, D = B.door, S = B.sideDoor, Z0 = HALL.z0, Z1 = HALL.z1, cz = (Z0 + Z1) / 2, dz = (Z1 - Z0) / 2;
  const wall = (x: number, z: number, yaw: number, h: number, hole?: [number, number, number, number]) => k.at(x, 0, z, yaw, () => {
    const cut = (v0: number, v1: number): [number, number, number, number] | undefined => hole && [hole[0], hole[1], v0 - 1, Math.min(hole[3], v1 + 1)];
    k.mat(GREEN).panel(-h, h, 0, 1.25, 0.03, cut(0, 1.25)); k.mat(PLASTER).panel(-h, h, 1.25, C, 0, hole); k.mat(BRASS);
    const strip = (v: number, d: number, t: number) => { if (hole && v < hole[3]) k.box(-h, hole[0], v, v + t, 0, d, 'z').box(hole[1], h, v, v + t, 0, d, 'z'); else k.box(-h, h, v, v + t, 0, d, 'z'); };
    strip(1.25, 0.06, 0.05); k.mat(CARVED); strip(4.9, 0.22, 0.22); strip(5.12, 0.38, 0.12); k.mat({ ...WARM, e: 3.2 }); strip(5.25, 0.12, 0.03);
  });
  wall(0, Z1, Math.PI, HX, [D.x0, D.x1, -1, D.height]); wall(-HX, cz, Math.PI / 2, dz); wall(HX, cz, -Math.PI / 2, dz, [S.z0 - cz, S.z1 - cz, -1, S.height]);
  // wall with the round opening
  k.at(0, 0, Z0, 0, () => {
    k.mat(GREEN).panel(-HX, -2.6, 0, 1.25, 0.03).panel(2.6, HX, 0, 1.25, 0.03).mat(PLASTER).panel(-HX, -2.6, 1.25, C).panel(2.6, HX, 1.25, C).mat(CARVED).box(-HX, HX, 4.9, 5.12, 0, 0.22, 'z').box(-HX, HX, 5.12, 5.24, 0, 0.38, 'z').mat(BRASS).box(-HX, -2.6, 1.25, 1.3, 0, 0.06, 'z').box(2.6, HX, 1.25, 1.3, 0, 0.06, 'z');
    k.mat({ ...WARM, e: 3.2 }).box(-HX, HX, 5.25, 5.28, 0, 0.12, 'z');
    roundWall(k.mat(STEEL), 0.05, 2.6, 4.9); k.mat(PLASTER).panel(-2.6, 2.6, 4.9, C); });
  k.at(0, 0, Z0 - B.wall, Math.PI, () => roundWall(k.mat(STEEL), 0, 2.6, C));
  k.transform(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, HOLE.y, Z0 - B.wall), () => { // tunnel and flange
    k.mat(DARK); const s = 40, r = HOLE.r;
    for (let i = 0; i < s; i++) { const a = i / s * Math.PI * 2, b = (i + 1) / s * Math.PI * 2; k.quad([Math.sin(b) * r, 0, Math.cos(b) * r], [Math.sin(a) * r, 0, Math.cos(a) * r], [Math.sin(a) * r, 0.66, Math.cos(a) * r], [Math.sin(b) * r, 0.66, Math.cos(b) * r]); }
    k.mat(BRASS).lathe(0, 0, [[2.28, 0.64], [2.28, 0.74], [2.2, 0.78], [2.08, 0.74], [2.08, 0.64]], 48);
  });
  // coffered ceiling
  k.mat({ c: 0xb59f78, r: 0.85 }).box(-HX, HX, C - 0.02, C, Z0, Z1, 'YxXzZ'); k.mat(CARVED);
  for (let x = -HX; x <= HX + 0.01; x += 2 * HX / 8) k.box(x - 0.16, x + 0.16, C - 0.32, C, Z0, Z1, 'YzZ'); for (let z = Z0; z <= Z1 + 0.01; z += (Z1 - Z0) / 4) k.box(-HX, HX, C - 0.28, C, z - 0.16, z + 0.16, 'YxX');
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) f.mat({ c: 0xffcf8c, r: 0.5, e: 1.6 }).box(-HX + (i + 0.5) * HX / 4 - 0.28, -HX + (i + 0.5) * HX / 4 + 0.28, C - 0.06, C - 0.03, Z0 + (j + 0.5) * (Z1 - Z0) / 4 - 0.28, Z0 + (j + 0.5) * (Z1 - Z0) / 4 + 0.28, 'Y');
  for (const x of [-7.5, 0, 7.5]) chandelier(f, x, 3.2, C);
  // counters: exactly the collider
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -10 : 3.6, x1 = s < 0 ? -3.6 : 10;
    c.mat(WOOD).box(x0 + 0.06, x1 - 0.06, F, 1.05, -0.24, 0.64, 'y'); c.mat({ c: 0x2a2320, r: 0.12, p: PAT.marble }).chamfer(x0, x1, 1.05, 1.15, -0.3, 0.7, 0.03).mat(BRASS).box(x0, x1, F, 0.3, -0.27, 0.68, 'y').box(x0 + 0.02, x1 - 0.02, 0.98, 1.05, -0.28, 0.69, 'yY');
    for (let i = 0; i < 5; i++) { const x = x0 + 0.7 + i * 1.25; c.mat({ c: 0x3d2110, r: 0.4, p: PAT.wood }).box(x - 0.48, x + 0.48, 0.42, 0.9, 0.64, 0.665, 'z'); }
    for (let i = 0; i < 3; i++) { const x = x0 + 1.2 + i * 2; f.mat(BRASS).cyl(x + 0.7, 0.05, 1.15, 1.17, 0.1, 0.1, 10).bar([x + 0.7, 1.16, 0.05], [x + 0.7, 1.45, 0.05], 0.015).mat({ c: 0x0d6b3e, r: 0.2, e: 0.7 }).at(x + 0.7, 1.45, 0.05, 0, () => f.lathe(0, 0, [[0.16, 0], [0.13, 0.08], [0.03, 0.1]], 12)); f.mat({ c: 0x16181b, r: 0.4 }).box(x - 0.3, x + 0.26, 1.2, 1.55, -0.12, -0.08).cyl(x, -0.12, 1.15, 1.22, 0.1, 0.03, 8).mat({ c: 0x6fb8ff, r: 0.3, e: 1.2 }).box(x - 0.27, x + 0.23, 1.23, 1.52, -0.125, -0.12, 'Z'); f.mat(BRASS).box(x - 0.24, x + 0.2, 1.15, 1.2, 0.35, 0.5); }
    f.mat(BRASS).bar([s * 5.2, 3.45, 0.2], [s * 5.2, C - 0.3, 0.2], 0.015).bar([s * 8.4, 3.45, 0.2], [s * 8.4, C - 0.3, 0.2], 0.015);
    for (const n of [1, -1]) site.signs.add('fichas', s * 6.8, 3.05, 0.2 + n * 0.04, 0, n, 1.7, 1.1); f.mat({ c: 0x15120e, r: 0.4, m: 0.4 }).box(s * 6.8 - 0.92, s * 6.8 + 0.92, 2.58, 3.5, 0.165, 0.235); f.mat(BRASS).box(s * 6.8 - 1.7, s * 6.8 + 1.7, 3.48, 3.52, 0.17, 0.23);
    // pillars
    c.mat({ c: 0x3a5a4c, r: 0.14, p: PAT.marble }).chamfer(s * 7 - 0.4, s * 7 + 0.4, F, C - 0.5, 3.6, 4.4, 0.1); c.mat(BRASS).chamfer(s * 7 - 0.45, s * 7 + 0.45, F, 0.55, 3.55, 4.45, 0.05); k.mat(BRASS).box(s * 7 - 0.5, s * 7 + 0.5, C - 0.9, C - 0.6, 3.5, 4.5).mat(CARVED).box(s * 7 - 0.62, s * 7 + 0.62, C - 0.6, C - 0.3, 3.38, 4.62);
    // paintings
    for (const z of [-2, 5.6]) { if (s > 0 && z < 0) continue; f.at(s * HX, 0, z, -s * Math.PI / 2, () => { f.mat(BRASS).box(-1.15, 1.15, 2.1, 3.9, 0, 0.09, 'z').mat({ c: s > 0 ? 0xd98a4a : 0x5f8fa8, r: 0.7, e: 0.12 }).box(-1, 1, 2.25, 3.75, 0.09, 0.1, 'z').mat({ c: 0xffe2a0, r: 0.7, e: 0.3 }).disc(0.35, 3.2, 0.102, 0.2, 20).mat({ c: 0x3b4a5c, r: 0.7 }).quad([-1, 2.6, 0.104], [1, 2.6, 0.104], [1, 3.05, 0.104], [-1, 3.3, 0.104]).mat({ c: 0x24382e, r: 0.7 }).quad([-1, 2.25, 0.106], [1, 2.25, 0.106], [1, 2.85, 0.106], [-1, 2.55, 0.106]).mat(WARM).box(-0.4, 0.4, 4.05, 4.09, 0.1, 0.24); }); }
  }
  // wall clock and alarm lamp over the vault
  k.at(0, 4.35, Z0 + 0.06, 0, () => k.mat({ c: 0x15171a, r: 0.4 }).box(-0.3, 0.3, -0.12, 0.12, 0, 0.1).mat({ c: 0xff150c, r: 0.25, e: 12, g: GLOW.alarm }).sphere(0, 0, 0.14, 0.13, 10));
  f.at(4.4, 3.4, Z0 + 0.02, 0, () => f.mat(BRASS).disc(0, 0, 0.05, 0.62, 28).mat({ c: 0xf2ead6, r: 0.4, e: 0.5 }).disc(0, 0, 0.06, 0.54, 28).mat({ c: 0x111111, r: 0.5 }).box(-0.02, 0.02, 0, 0.4, 0.07, 0.08).box(0, 0.27, -0.02, 0.02, 0.07, 0.08));
  f.at(-4.4, 3.4, Z0 + 0.02, 0, () => f.mat(BRASS).box(-1.1, 1.1, -0.65, 0.65, 0, 0.08).mat({ c: 0x0d1a16, r: 0.3, e: 0.2 }).box(-1, 1, -0.55, 0.55, 0.08, 0.09).mat({ c: 0x5dff9e, r: 0.4, e: 2 }), ); // rates board
  f.at(-4.4, 3.4, Z0 + 0.12, 0, () => { for (let i = 0; i < 6; i++) f.mat({ c: i % 3 ? 0xffb545 : 0x5dff9e, r: 0.4, e: 1.8 }).box(-0.85, -0.85 + 0.35 + (i * 37 % 5) * 0.08, 0.36 - i * 0.16, 0.42 - i * 0.16, 0, 0.002).box(0.35, 0.8, 0.36 - i * 0.16, 0.42 - i * 0.16, 0, 0.002); });
}

/** Rectangle -w..w, 0..H facing +z, with the circular vault opening. */
function roundWall(k: Kit, z: number, w: number, H: number) {
  const n = 48, r = HOLE.r, y = HOLE.y;
  const edge = (a: number) => { const c = Math.cos(a), s = Math.sin(a); const t = Math.min(w / Math.max(Math.abs(c), 1e-6), (s > 0 ? H - y : y) / Math.max(Math.abs(s), 1e-6)); return [c * t, y + s * t, z]; };
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2; k.quad([Math.cos(a) * r, y + Math.sin(a) * r, z], edge(a), edge(b), [Math.cos(b) * r, y + Math.sin(b) * r, z]); }
  // the fan above cuts the corners of the plate
  for (const [x, v] of [[w, H], [-w, H], [-w, 0], [w, 0]]) { const a = Math.floor(((Math.atan2(v - y, x) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * n), p = edge(a / n * Math.PI * 2), q = edge((a + 1) / n * Math.PI * 2); const i = k.vert(p[0], p[1], z, 0, 0, 1); k.vert(x, v, z, 0, 0, 1); k.vert(q[0], q[1], z, 0, 0, 1); k.tri(i, i + 1, i + 2); }
}

function chandelier(k: Kit, x: number, z: number, C: number) {
  k.mat(BRASS).bar([x, 4.6, z], [x, C, z], 0.03).lathe(x, z, [[0.95, 4.42], [1.02, 4.42], [1.02, 4.5], [0.95, 4.5]], 24).sphere(x, 4.55, z, 0.14, 10);
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, px = x + Math.sin(a) * 0.98, pz = z + Math.cos(a) * 0.98; if (i % 2) k.mat(BRASS).bar([x, 5.2, z], [px, 4.48, pz], 0.012, 4); k.mat({ ...WARM, e: 7 }).cyl(px, pz, 4.5, 4.7, 0.045, 0.03, 6); }
}

function vaultRoom(site: Site) {
  const k = site.kit(0, 0), f = site.fine(0, 0), C = B.ceiling, { x0, x1, z0, z1 } = ROOM, cz = (z0 + z1) / 2, dz = (z1 - z0) / 2;
  const BOXES: Mat = { c: 0x8d969c, r: 0.3, m: 0.95, p: PAT.boxes };
  const side = (x: number, z: number, yaw: number, w: number) => k.at(x, 0, z, yaw, () => { k.mat(DARK).panel(-w, w, 0, C).mat(BOXES).box(-w + 0.35, w - 0.35, 0.4, 3.64, 0, 0.07, 'z').mat({ c: 0xcfe6ff, r: 0.4, e: 3.4 }).box(-w + 0.3, w - 0.3, 3.76, 3.82, 0, 0.1, 'z').mat(STEEL).box(-w, w, 3.9, 4.15, 0, 0.18, 'z'); for (let u = -w; u <= w + 0.01; u += w / 2) k.box(u - 0.1, u + 0.1, 0, C, 0, 0.12, 'z'); });
  side(x0, cz, Math.PI / 2, dz); side(x1, cz, -Math.PI / 2, dz); side(0, z0, 0, x1);
  k.at(0, 0, z1, Math.PI, () => k.mat(DARK).panel(-x1, -2.6, 0, C).panel(2.6, x1, 0, C).mat(BOXES).box(-x1 + 0.3, -2.75, 0.4, 3.64, 0, 0.07, 'z').box(2.75, x1 - 0.3, 0.4, 3.64, 0, 0.07, 'z'));
  k.mat({ c: 0x4c545a, r: 0.45, m: 0.7 }).box(x0, x1, C - 0.02, C, z0, z1, 'YxXzZ').mat(STEEL);
  for (let z = z0 + 0.9; z < z1; z += 1.5) k.box(x0, x1, C - 0.35, C, z - 0.1, z + 0.1, 'YxX');
  for (const x of [-3, 3]) for (const z of [-11, -9, -7]) k.mat({ c: 0xe6f3ff, r: 0.4, e: 5 }).box(x - 0.9, x + 0.9, C - 0.5, C - 0.44, z - 0.09, z + 0.09).mat(DARK).box(x - 0.95, x + 0.95, C - 0.44, C - 0.36, z - 0.13, z + 0.13);
  for (const x of [-5.6, 5.6]) f.mat({ c: 0x17191c, r: 0.4 }).box(x - 0.08, x + 0.08, 4.6, 4.75, z0 + 0.15, z0 + 0.45).mat({ c: 0xff2010, r: 0.3, e: 6, g: GLOW.beacon }).sphere(x, 4.62, z0 + 0.48, 0.03, 6);
}

function vaultDoor(site: Site, parent: THREE.Object3D): BankParts {
  const hinge = { x: -2.25, z: B.vault.z1 + 0.14 }, d = new Kit(), w = new Kit(), wheel = new THREE.Group(), door = new THREE.Group();
  const face = new THREE.Matrix4().makeRotationX(Math.PI / 2); // lathe axis along +z
  d.transform(face, () => {
    d.mat(STEEL).lathe(0, 0, [[0, -0.58], [0.5, -0.58], [0.55, -0.66], [1.1, -0.66], [1.16, -0.6], [1.6, -0.62], [1.66, -0.56], [1.66, -0.36], [1.8, -0.34], [1.8, 0]], 56);
    d.mat(BRASS).lathe(0, 0, [[0.3, -0.58], [0.34, -0.7], [0.42, -0.7], [0.46, -0.58]], 40).lathe(0, 0, [[1.2, -0.6], [1.24, -0.65], [1.3, -0.65], [1.34, -0.61]], 48);
    d.mat(STEEL).lathe(0, 0, [[2.06, -0.02], [2.06, 0.14], [2, 0.2], [1.72, 0.2], [1.7, 0.15], [1.42, 0.15], [1.38, 0.24], [0.98, 0.26], [0.95, 0.2], [0.6, 0.2], [0.56, 0.3], [0, 0.32]], 64);
    d.mat(BRASS).lathe(0, 0, [[1.71, 0.14], [1.67, 0.2], [1.45, 0.2], [1.42, 0.14]], 64).lathe(0, 0, [[0.94, 0.2], [0.9, 0.24], [0.86, 0.2]], 48);
    for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12; d.mat(DARK).cyl(Math.sin(a) * 1.87, Math.cos(a) * 1.87, 0.18, 0.25, 0.06, 0.05, 8); }
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + 0.26; d.mat({ c: 0xd6dade, r: 0.15, m: 1 }).transform(new THREE.Matrix4().makeRotationY(a), () => d.bar([0, 0.22, 0.98], [0, 0.22, 1.42], 0.055, 8).bar([0, -0.46, 1.6], [0, -0.46, 1.8], 0.08, 10)); }
  });
  w.transform(face, () => {
    w.mat(BRASS).cyl(0, 0, 0.3, 0.56, 0.15, 0.12, 16).lathe(0, 0, [[0.5, 0.46], [0.55, 0.43], [0.58, 0.47], [0.54, 0.52], [0.5, 0.5]], 32);
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4, s = Math.sin(a), c = Math.cos(a); w.mat({ c: 0xd6dade, r: 0.15, m: 1 }).bar([s * 0.1, 0.5, c * 0.1], [s * 0.72, 0.48, c * 0.72], 0.032, 8).mat(BRASS).sphere(s * 0.74, 0.48, c * 0.74, 0.06, 8); }
  });
  d.mat(DARK).box(-2.35, -1.7, -0.75, -0.35, 0.04, 0.3).box(-2.35, -1.7, 0.35, 0.75, 0.04, 0.3).mat(STEEL).cyl(-2.25, 0.14, -1.05, 1.05, 0.13, 0.13, 14);
  const mesh = (k: Kit) => { const m = new THREE.Mesh(k.build(), site.kitMat); m.castShadow = m.receiveShadow = true; return m; };
  const leaf = new THREE.Group(); leaf.position.set(-hinge.x, 0, -0.14); wheel.add(mesh(w)); leaf.add(mesh(d), wheel);
  door.add(leaf); door.position.set(hinge.x, HOLE.y, hinge.z); parent.add(door);
  return { door, wheel };
}
