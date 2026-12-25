// Ordinary buildings: massing, street-level bays, roofs and the trim that gives each of the five styles its silhouette.
import { BLOCK, MAP, blockCenter, rng, type Building } from '../../../shared/map.ts';
import { FAC } from './facade.ts';
import { GLOW, PAT, type Kit, type Mat } from './kit.ts';
import { BLADES, NEON_COUNT, SHOPS } from './signs.ts';
import type { Site } from './site.ts';

const STYLE = [
  { floor: 3.3, bay: 2.5, lit: 0.34, trim: 0x8f8676 }, // brick tenement, fire escapes, water tank
  { floor: 3.6, bay: 3.0, lit: 0.42, trim: 0x77787a }, // concrete office with floor slabs
  { floor: 3.7, bay: 2.4, lit: 0.36, trim: 0xa39a84 }, // art deco stone with piers and crown
  { floor: 3.5, bay: 1.7, lit: 0.4, trim: 0x20262c },  // glass curtain wall
  { floor: 3.1, bay: 3.0, lit: 0.36, trim: 0xb8ab92 }, // painted plaster with balconies
];
const IRON: Mat = { c: 0x14171a, r: 0.5, m: 0.6 }, GALV: Mat = { c: 0x8a9196, r: 0.42, m: 0.7 }, ROOF: Mat = { c: 0x34373b, r: 0.9, p: PAT.concrete };
const nearest = (v: number) => blockCenter(Math.max(0, Math.min(4, Math.round(v / 48) + 2)));
const hex = (s: string) => parseInt(s.slice(1), 16);

export interface Shell { x: number; z: number; w: number; d: number; h: number; style: number; seed: number; ground: number; /** nx,nz,street */ faces: [number, number, boolean][]; roof: boolean; lively: number }

export function buildTowers(site: Site) {
  let blades = 0;
  for (const b of MAP.buildings) {
    if (b.kind !== 'tower') continue;
    shell(site, { ...b, ground: 4.2, faces: facesOf(b), roof: true, lively: 0.62 }, () => blades++);
  }
}
export function facesOf(b: Building): [number, number, boolean][] {
  const cx = nearest(b.x), cz = nearest(b.z), e = BLOCK / 2 + 0.01;
  return [[1, 0, cx + e - b.x - b.w / 2 < 5], [-1, 0, b.x - b.w / 2 - cx + e < 5], [0, 1, cz + e - b.z - b.d / 2 < 5], [0, -1, b.z - b.d / 2 - cz + e < 5]];
}

export function shell(site: Site, b: Shell, nextBlade: () => number) {
  const r = rng(b.seed), S = STYLE[b.style], kit = site.kit(b.x, b.z), fine = site.fine(b.x, b.z), fac = site.facade(b.x, b.z);
  const G = b.ground, top = b.h - 1, floors = Math.max(1, Math.round((top - G) / S.floor)), fh = (top - G) / floors;
  const trim: Mat = { c: S.trim, r: 0.75 };
  let escape = b.style === 0;

  for (const [nx, nz, street] of b.faces) {
    const W = nx ? b.d : b.w, D = nx ? b.w : b.d, fx = b.x + nx * D / 2, fz = b.z + nz * D / 2, yaw = Math.atan2(nx, nz);
    const left = (u: number): [number, number] => [fx + nz * u, fz - nx * u]; // u from the middle, to the right seen from outside
    const bays = Math.max(1, Math.round(W / S.bay)), bw = W / bays;
    const [x0, z0] = left(-W / 2);
    fac.add({ x: x0, y: G, z: z0, nx, nz, w: W, h: top - G, style: b.style, seed: b.seed % 997, bays, floorH: fh, lit: S.lit });
    if (!street) fac.add({ x: x0, y: 0, z: z0, nx, nz, w: W, h: G, style: FAC.blind, seed: b.seed % 91 });
    else streetLevel(site, b, r, W, G, nx, nz, left, yaw, nextBlade);
    kit.at(fx, 0, fz, yaw, () => faceTrim(kit, b.style, trim, W, G, top, floors, fh, bays, bw, b.h));
    fine.at(fx, 0, fz, yaw, () => {
      fineTrim(fine, b.style, trim, r, G, floors, fh, bays, bw, W, street);
      if (escape && street) { escape = false; fireEscape(fine, W, G, floors, fh, bw, bays); }
      if (!street) alley(fine, r, W, G, top);
    });
    if (!street && r() < 0.6) site.lights.add({ x: fx + nx, y: 3, z: fz + nz, color: 0xffc27a, power: 9, radius: 7 });
  }
  if (b.roof) roof(site, b, r, kit, fine, trim);
}

function faceTrim(k: Kit, style: number, trim: Mat, W: number, G: number, top: number, floors: number, fh: number, bays: number, bw: number, H: number) {
  const h = W / 2;
  k.mat(trim);
  k.box(-h - 0.16, h + 0.16, G - 0.26, G + 0.02, -0.1, 0.18, 'zxX'); // band between shops and homes
  // parapet and cornice
  k.box(-h, h, top, H, -0.35, 0, 'yxX');
  if (style === 3) k.mat({ c: 0x39d7ff, r: 0.4, e: 2.4 }).box(-h, h, top + 0.05, top + 0.15, 0, 0.05, 'zxX');
  else if (style === 1) k.box(-h - 0.3, h + 0.3, H - 0.4, H, 0, 0.3, 'zxX');
  else { k.box(-h - 0.22, h + 0.22, top - 0.3, top, 0, 0.22, 'z'); k.box(-h - 0.45, h + 0.45, top, top + 0.24, 0, 0.45, 'z'); k.box(-h - 0.55, h + 0.55, top + 0.24, top + 0.38, 0, 0.55, 'z'); }
  if (style === 1) for (let f = 1; f <= floors; f++) k.box(-h - 0.22, h + 0.22, G + f * fh - 0.3, G + f * fh - 0.06, 0, 0.22, 'z');
  if (style === 2) for (let i = 0; i <= bays; i++) { const x = -h + i * bw, w = i % 2 ? 0.16 : 0.26; k.box(x - w, x + w, G, top + (i % 2 ? 0.4 : 1.3), 0, i % 2 ? 0.2 : 0.34, 'zy'); }
  if (style === 3) for (let i = 0; i <= bays; i += 2) { const x = -h + i * bw; k.mat({ c: 0x2b3238, r: 0.35, m: 0.8 }).box(x - 0.05, x + 0.05, G, top, 0, 0.16, 'zyY'); }
}

function fineTrim(k: Kit, style: number, trim: Mat, r: () => number, G: number, floors: number, fh: number, bays: number, bw: number, W: number, street: boolean) {
  const h = W / 2, hw = style === 0 ? Math.min(bw * 0.27, 0.62) : Math.min(bw * 0.25, 0.68);
  for (let f = 0; f < floors; f++) for (let i = 0; i < bays; i++) {
    const x = -h + (i + 0.5) * bw, y = G + f * fh;
    if (style === 0) {
      k.mat(trim).box(x - hw - 0.1, x + hw + 0.1, y + 0.73, y + 0.85, 0, 0.13, 'zy');
      if (r() < 0.09) aircon(k, x, y + 0.86);
    } else if (style === 4) {
      if (street && (i + (f & 1)) % 2 === 0) balcony(k, r, x, y, bw * 0.4);
      else if (r() < 0.12) aircon(k, x + hw + 0.5, y + 0.4);
    } else if (style === 2 && f % 3 === 2) k.mat(trim).box(x - bw / 2 + 0.2, x + bw / 2 - 0.2, y + 0.25, y + 0.47, 0, 0.15, 'z');
    else if (style === 1 && r() < 0.05) aircon(k, x, y + 0.1);
  }
}
function aircon(k: Kit, x: number, y: number) {
  k.mat({ c: 0xa9aca6, r: 0.6, m: 0.2 }).box(x - 0.42, x + 0.42, y, y + 0.56, 0.02, 0.38, 'z');
  k.mat({ c: 0x15181a, r: 0.7 }).disc(x - 0.1, y + 0.28, 0.385, 0.22, 8);
}
function balcony(k: Kit, r: () => number, x: number, y: number, w: number) {
  k.mat({ c: 0x9a917f, r: 0.8 }).box(x - w, x + w, y - 0.14, y, 0, 0.85, 'z');
  k.mat(IRON).box(x - w, x + w, y + 0.98, y + 1.03, 0.79, 0.84).box(x - w, x - w + 0.05, y + 0.98, y + 1.03, 0, 0.8, 'zZ').box(x + w - 0.05, x + w, y + 0.98, y + 1.03, 0, 0.8, 'zZ');
  const n = Math.max(5, Math.round(w * 7));
  for (let i = 0; i <= n; i++) { const p = x - w + 0.02 + (i / n) * (2 * w - 0.04); k.quad([p - 0.014, y, 0.82], [p + 0.014, y, 0.82], [p + 0.014, y + 1, 0.82], [p - 0.014, y + 1, 0.82]); }
  for (const s of [-1, 1]) for (let i = 1; i < 4; i++) { const p = x + s * (w - 0.02), z = i * 0.2; k.quad([p, y, z + 0.014 * s], [p, y, z - 0.014 * s], [p, y + 1, z - 0.014 * s], [p, y + 1, z + 0.014 * s]); }
  if (r() < 0.45) { const px = x + (r() - 0.5) * w; k.mat({ c: 0x8a4a2c, r: 0.8 }).cyl(px, 0.62, y, y + 0.28, 0.12, 0.16, 7); k.mat({ c: 0x2f5a2c, r: 0.8, p: PAT.leaf }).sphere(px, y + 0.5, 0.62, 0.27, 7); }
}

function fireEscape(k: Kit, W: number, G: number, floors: number, fh: number, bw: number, bays: number) {
  const x = -W / 2 + bw * Math.max(1, Math.floor(bays / 2)), w = Math.min(bw, 1.9), n = Math.min(floors, 14);
  for (let f = 0; f < n; f++) {
    const y = G + f * fh + 0.7, s = f % 2 ? 1 : -1;
    k.mat(IRON).box(x - w, x + w, y - 0.07, y, 0.06, 1.15, 'z');
    for (const h of [0.5, 0.98]) k.box(x - w, x + w, y + h, y + h + 0.035, 1.1, 1.14).box(x - w, x - w + 0.035, y + h, y + h + 0.035, 0, 1.1, 'zZ').box(x + w - 0.035, x + w, y + h, y + h + 0.035, 0, 1.1, 'zZ');
    for (let i = 0; i <= 8; i++) { const p = x - w + 0.02 + (i / 8) * (2 * w - 0.04); k.box(p - 0.012, p + 0.012, y, y + 1, 1.11, 1.135, 'zyY'); }
    if (f < n - 1) for (const o of [0.55, 0.95]) k.bar([x - s * (w - 0.35), y, o], [x + s * (w - 0.5), y + fh, o], 0.035, 4);
    if (f < n - 1) for (let i = 1; i < 9; i++) { const t = i / 9, px = x - s * (w - 0.35) + s * (2 * w - 0.85) * t; k.box(px - 0.1, px + 0.1, y + fh * t - 0.015, y + fh * t + 0.015, 0.55, 0.95, 'xX'); }
  }
}

function alley(k: Kit, r: () => number, W: number, G: number, top: number) {
  k.mat({ c: 0x59534a, r: 0.6, m: 0.4, p: PAT.rust });
  for (let i = 0; i < 2; i++) { const x = (r() - 0.5) * (W - 1.5); k.bar([x, 0.1, 0.12], [x, top, 0.12], 0.06, 6); for (let y = 2; y < top; y += 4) k.box(x - 0.1, x + 0.1, y, y + 0.08, 0, 0.2, 'z'); }
  const x = (r() - 0.5) * (W - 4);
  k.mat({ c: 0x2f3b3a, r: 0.55, m: 0.4, p: PAT.rust }).box(x - 0.55, x + 0.55, 0.14, 2.25, 0, 0.06, 'zy');
  k.mat({ c: 0xffc27a, r: 0.4, e: 6 }).box(x - 0.16, x + 0.16, 2.5, 2.6, 0.05, 0.24); k.mat(IRON).box(x - 0.2, x + 0.2, 2.6, 2.66, 0, 0.3);
  if (r() < 0.7) aircon(k, x + 2, 2.7);
  if (G > 4 && r() < 0.6) k.mat(GALV).box(x - 1.9, x - 1.4, 2.6, top * 0.6, 0.05, 0.45, 'z');
}

function streetLevel(site: Site, b: Shell, r: () => number, W: number, G: number, nx: number, nz: number, left: (u: number) => [number, number], yaw: number, nextBlade: () => number) {
  const n = Math.max(2, Math.round(W / 4.3)), w = W / n, portal = Math.floor(r() * n), fac = site.facade(b.x, b.z), kit = site.kit(b.x, b.z), fine = site.fine(b.x, b.z);
  const out = (u: number, o: number): [number, number] => { const p = left(u); return [p[0] + nx * o, p[1] + nz * o]; };
  for (let i = 0; i < n; i++) {
    const u = -W / 2 + (i + 0.5) * w, [x0, z0] = left(u - w / 2), dice = r(), seed = Math.floor(r() * 900) + 1;
    const type = i === portal ? FAC.portal : dice < b.lively ? FAC.shop : dice < b.lively + 0.25 ? FAC.shutter : FAC.dark;
    fac.add({ x: x0, y: 0, z: z0, nx, nz, w, h: G, style: type, seed });
    const [ox, oz] = out(u, 1.1), [mx, mz] = out(u, 0);
    // stone piers between bays keep the ground floor from reading as a flat strip
    kit.at(mx, 0, mz, yaw, () => { kit.mat({ c: 0x4b4640, r: 0.6, p: PAT.plain }).box(-w / 2 - 0.13, -w / 2 + 0.13, 0, G - 0.26, 0, 0.09, 'zy'); if (i === n - 1) kit.box(w / 2 - 0.13, w / 2 + 0.13, 0, G - 0.26, 0, 0.09, 'zy'); });
    if (type === FAC.portal) {
      fine.at(mx, 0, mz, yaw, () => { fine.mat({ c: 0x8d8471, r: 0.7 }).box(-1.25, 1.25, 2.85, 3.02, 0, 0.75, 'z'); fine.mat({ c: 0xffd9a0, r: 0.4, e: 5 }).box(-0.35, 0.35, 2.8, 2.85, 0.2, 0.5, 'Y'); });
      site.lights.add({ x: ox, y: 2.7, z: oz, color: 0xffc489, power: 9, radius: 7 });
      if (r() < 0.35) site.neon.add('neon:' + Math.floor(r() * NEON_COUNT), ...at3(out(u, 0.14), 3.55), nx, nz, 2.3, 2.6, GLOW.neon);
      continue;
    }
    const shop = SHOPS[Math.floor(r() * SHOPS.length)], lit = type === FAC.shop, [sx, sz] = out(u, 0.17);
    kit.at(mx, 0, mz, yaw, () => kit.mat({ c: 0x111315, r: 0.5, m: 0.3 }).box(-w / 2 + 0.2, w / 2 - 0.2, G - 1.0, G - 0.3, 0, 0.165, 'z'));
    site.signs.add('shop:' + shop[0], sx, G - 0.65, sz, nx, nz, w - 0.5, lit ? 1.5 : 0.22, GLOW.steady, 0.62);
    if (shop[0] === 'FARMACIA' && lit) { const [cx, cz] = out(u + w / 2 - 0.1, 0.75); for (const s of [1, -1]) site.neon.add('cruz', cx + nz * 0.02 * s, 4.9, cz - nx * 0.02 * s, nz * s, -nx * s, 1.1, 3, GLOW.neon); site.lights.add({ x: cx, y: 4.6, z: cz, color: 0x2bff86, power: 14, radius: 9 }); }
    if (lit) site.lights.add({ x: ox, y: 1.9, z: oz, color: r() < 0.6 ? 0xffc890 : 0xd5ecff, power: 7.5, radius: 8.5 });
    if (r() < 0.42) awning(fine, mx, mz, yaw, w, G, hex(shop[2]), r() < 0.5);
  }
  // blade neon at a corner of the facade
  if (r() < 0.62) {
    const blade = BLADES[nextBlade() % BLADES.length], side = r() < 0.5 ? -1 : 1, H = 5.2, [px, pz] = out(side * (W / 2 - 0.7), 0.95), y = G + 1.2 + H / 2;
    fine.at(...at3(left(side * (W / 2 - 0.7)), 0), yaw, () => { fine.mat({ c: 0x0a0b0e, r: 0.4, m: 0.3 }).box(-0.09, 0.09, y - H / 2, y + H / 2, 0.3, 1.6); fine.mat(IRON).box(-0.04, 0.04, y - H / 2 + 0.6, y - H / 2 + 0.7, 0, 0.3).box(-0.04, 0.04, y + H / 2 - 0.7, y + H / 2 - 0.6, 0, 0.3); });
    for (const s of [1, -1]) site.neon.add('blade:' + blade[0], px + nz * 0.1 * s, y, pz - nx * 0.1 * s, nz * s, -nx * s, H / 4, 2.8, GLOW.neon);
    site.lights.add({ x: px + nx * 0.8, y: 4.4, z: pz + nz * 0.8, color: hex(blade[1]), power: 26, radius: 12 });
  }
}
const at3 = (p: [number, number], y: number): [number, number, number] => [p[0], y, p[1]];

function awning(k: Kit, x: number, z: number, yaw: number, w: number, G: number, color: number, striped: boolean) {
  k.at(x, 0, z, yaw, () => {
    const h = w / 2 - 0.25, y1 = G - 1.02, y0 = y1 - 0.5, d = 1.15;
    k.mat({ c: color, r: 0.85, p: striped ? PAT.stripes : PAT.plain });
    k.quad([-h, y0, d], [h, y0, d], [h, y1, 0.1], [-h, y1, 0.1]).quad([-h, y1 - 0.02, 0.1], [h, y1 - 0.02, 0.1], [h, y0 - 0.02, d], [-h, y0 - 0.02, d]);
    k.quad([-h, y0 - 0.24, d], [h, y0 - 0.24, d], [h, y0, d], [-h, y0, d]).quad([h, y0 - 0.24, d - 0.01], [-h, y0 - 0.24, d - 0.01], [-h, y0, d - 0.01], [h, y0, d - 0.01]);
    k.mat(IRON).bar([-h, y0, d], [-h, y0, 0.05], 0.02, 4).bar([h, y0, d], [h, y0, 0.05], 0.02, 4);
  });
}

function roof(site: Site, b: Shell, r: () => number, k: Kit, fine: Kit, trim: Mat) {
  const hx = b.w / 2, hz = b.d / 2, y = b.h - 0.55;
  k.at(b.x, 0, b.z, 0, () => {
    k.mat(ROOF).box(-hx + 0.3, hx - 0.3, y - 0.2, y, -hz + 0.3, hz - 0.3, 'yxXzZ');
    k.mat(trim).box(-hx, hx, b.h, b.h + 0.02, -hz, hz, 'yxXzZY');
    const sx = (r() - 0.5) * (b.w - 5), sz = (r() - 0.5) * (b.d - 5) * 0.5;
    k.mat({ c: 0x5b5852, r: 0.85, p: b.style === 0 ? PAT.brick : PAT.concrete }).box(sx - 1.5, sx + 1.5, y, y + 2.6, sz - 1.8, sz + 1.8, 'y').mat(trim).box(sx - 1.65, sx + 1.65, y + 2.6, y + 2.8, sz - 1.95, sz + 1.95);
    if (b.style === 2) { k.mat({ c: 0x8d8471, r: 0.8, p: PAT.ashlar }).box(-hx * 0.62, hx * 0.62, y, y + 3.6, -hz * 0.62, hz * 0.62, 'y').box(-hx * 0.36, hx * 0.36, y + 3.6, y + 6, -hz * 0.36, hz * 0.36, 'y'); k.mat({ c: 0xffb35c, r: 0.5, e: 2.2 }).box(-hx * 0.63, hx * 0.63, y + 3.2, y + 3.3, -hz * 0.63, hz * 0.63); k.mat(IRON).cyl(0, 0, y + 6, y + 11, 0.14, 0.04, 6); }
    if (b.style === 0 || (b.style === 4 && r() < 0.4)) {
      const tx = -sx * 0.6 + (sx > 0 ? -2 : 2), tz = hz * 0.35;
      k.mat(IRON); for (const a of [-1, 1]) for (const c of [-1, 1]) k.bar([tx + a, y, tz + c], [tx + a * 0.9, y + 2.4, tz + c * 0.9], 0.07, 5);
      k.box(tx - 1.2, tx + 1.2, y + 2.35, y + 2.5, tz - 1.2, tz + 1.2); k.mat({ c: 0x5a3f2a, r: 0.85, p: PAT.wood }).cyl(tx, tz, y + 2.5, y + 4.9, 1.25, 1.2, 14); k.mat({ c: 0x3a3532, r: 0.8 }).cyl(tx, tz, y + 4.9, y + 5.8, 1.36, 0.05, 14, false);
    }
    for (let i = 0; i < 3; i++) { const x = (r() - 0.5) * (b.w - 3), z = (r() < 0.5 ? -1 : 1) * hz * 0.6; k.mat(GALV).chamfer(x - 0.8, x + 0.8, y + 0.2, y + 1.3, z - 0.6, z + 0.6, 0.05); }
  });
  fine.at(b.x, 0, b.z, 0, () => {
    const ax = hx * 0.55 * (r() < 0.5 ? -1 : 1), az = -hz * 0.4, tall = b.h > 36;
    fine.mat(IRON).bar([ax, y, az], [ax, y + (tall ? 8 : 4), az], 0.05, 5);
    for (let i = 0; i < 4; i++) fine.bar([ax - 0.7 + i * 0.12, y + 2.2 + i * 0.35, az], [ax + 0.7 - i * 0.12, y + 2.2 + i * 0.35, az], 0.02, 3);
    if (tall) fine.mat({ c: 0xff2a1c, r: 0.4, e: 14, g: GLOW.beacon }).sphere(ax, y + 8.1, az, 0.16, 6);
  });
  const open = (nx: number, nz: number) => b.faces.some(f => f[0] === nx && f[1] === nz && f[2]);
  if (r() < 0.3 && b.h < 46 && open(0, 1)) billboard(site, b.x, b.z + hz - 0.9, b.h, Math.min(b.w - 1, 10), 0, 1, Math.floor(r() * 4));
  else if (r() < 0.25 && b.h < 40 && open(1, 0)) billboard(site, b.x + hx - 0.9, b.z, b.h, Math.min(b.d - 1, 10), 1, 0, Math.floor(r() * 4));
}

function billboard(site: Site, x: number, z: number, H: number, w: number, nx: number, nz: number, ad: number) {
  const k = site.fine(x, z), h = w / 2;
  k.at(x, H - 0.6, z, Math.atan2(nx, nz), () => {
    k.mat(IRON); for (const s of [-0.7, 0, 0.7]) k.bar([s * h, 0, 0], [s * h, 2.2 + h, 0], 0.08, 5).bar([s * h, 0, -2], [s * h, 2 + h * 0.6, 0], 0.05, 4);
    k.mat({ c: 0x101214, r: 0.6 }).box(-h - 0.15, h + 0.15, 1.45, 1.75 + h, -0.05, 0.12);
    k.mat({ c: 0xfff0d6, r: 0.4, e: 8 }); for (const s of [-0.6, 0, 0.6]) k.box(s * h - 0.25, s * h + 0.25, 1.32, 1.4, 0.75, 0.95);
  });
  site.signs.add('ad:' + ad, x + nx * 0.16, H - 0.6 + 1.6 + h / 2, z + nz * 0.16, nx, nz, w, 1.15);
}

/** Buildings outside the playable square. The first row closes the outer ring road, the rest fade into the haze. */
export function buildOutskirts(site: Site) {
  const r = rng(4242), D = 14, front = 131.6;
  for (const [nx, nz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) for (let b = 0; b < 5; b++) {
    // nx,nz point back to the city
    for (let k = 0; k < 2; k++) {
      const along = blockCenter(b) + (k - 0.5) * 17, x = nx ? -nx * (front + D / 2) : along, z = nz ? -nz * (front + D / 2) : along;
      const side = (k ? 1 : -1) as number;
      shell(site, { x, z, w: nx ? D : 17, d: nx ? 17 : D, h: 15 + r() * 24, style: Math.floor(r() * 5), seed: Math.floor(r() * 1e9), ground: 4.2, faces: [[nx, nz, true], nx ? [0, side, false] : [side, 0, false]], roof: r() < 0.6, lively: 0.4 }, () => Math.floor(r() * 8));
    }
  }
  const sky = site.facade(0, 400), beacons = site.kit(0, 400);
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2, far = 175 + Math.pow(r(), 0.8) * 260, x = Math.sin(a) * far, z = Math.cos(a) * far;
    if (Math.max(Math.abs(x), Math.abs(z)) < 160) continue;
    const w = 16 + r() * 20, h = 18 + Math.pow(r(), 2.2) * 110 * (1 - Math.abs(far - 300) / 420), style = [1, 3, 0, 1, 2][Math.floor(r() * 5)], seed = Math.floor(r() * 900);
    for (const [nx, nz] of [[-Math.sign(x), 0], [0, -Math.sign(z)]]) {
      const cx = x + nx * w / 2, cz = z + nz * w / 2;
      sky.add({ x: cx - nz * w / 2, y: 0, z: cz + nx * w / 2, nx, nz, w, h, style, seed, bays: Math.round(w / 3), floorH: 3.6, lit: 0.16 + r() * 0.22 });
    }
    if (h > 55) beacons.mat({ c: 0xff2a1c, r: 0.4, e: 26, g: GLOW.beacon }).sphere(x, h + 3, z, 0.7, 6);
  }
}
