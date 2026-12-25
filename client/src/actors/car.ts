// Finished car models (geometry, atlas, instanced material) shared by every vehicle of a type.
import * as THREE from 'three';
import type { VehicleType } from '../../../shared/types.ts';
import { BodyShape, buildShell } from './carBody.ts';
import { TILES, atlasFor, paintCar, stripTile } from './carPaint.ts';
import { SPEC, type CarSpec } from './carSpec.ts';
import { Kit, type Finish } from './kit.ts';
import { streetEnv } from './materials.ts';
import { TAU } from './util.ts';

export interface CarModel { type: VehicleType; spec: CarSpec; shape: BodyShape; body: THREE.BufferGeometry[]; glass: THREE.BufferGeometry[]; wheel: THREE.BufferGeometry[]; map: THREE.Texture; data: THREE.Texture; lamps: { front: THREE.Vector3; rear: THREE.Vector3 } }
const black: Finish = { c: '#0b0b0d', r: 0.55 }, gloss: Finish = { c: '#08080a', r: 0.12 }, chrome: Finish = { c: '#cfd2d8', r: 0.14, m: 1 }, cloth: Finish = { c: '#191a1e', r: 0.92 }, leather: Finish = { c: '#2a1d17', r: 0.6 };
const SIREN_L = 2, SIREN_R = 3;

function wheel(s: CarSpec, detail: boolean, blank: [number, number]) {
  const k = new Kit(); k.blank = blank; const R = s.wheelR, w = s.wheelW / 2, rr = R * (s.rim === 'steel' ? 0.66 : 0.72), seg = detail ? 36 : 16, turn = { rot: [0, 0, Math.PI / 2] as const };
  const tyre: [number, number][] = [[rr - 0.004, -w * 0.9], [rr + 0.012, -w * 0.98], [R - 0.035, -w], [R - 0.008, -w * 0.86], [R, -w * 0.6], [R, w * 0.6], [R - 0.008, w * 0.86], [R - 0.035, w], [rr + 0.012, w * 0.98], [rr - 0.004, w * 0.9]];
  k.lathe(tyre, seg, { c: '#101012', r: 0.85 }, turn);
  if (detail) for (const g of [-0.35, 0, 0.35]) k.lathe([[R + 0.0006, w * (g - 0.05)], [R + 0.0006, w * (g + 0.05)]], seg, { c: '#030303', r: 1 }, turn);
  const rim: Finish = s.rim === 'blade' ? { c: '#3c3f46', r: 0.22, m: 0.95 } : s.rim === 'steel' ? { c: s.type === 'van' ? '#9a9da3' : '#4a4d53', r: 0.36, m: 0.85 } : { c: '#a9adb5', r: 0.22, m: 1 };
  k.lathe([[rr - 0.02, -w * 0.5], [rr - 0.018, w * 0.7], [rr, w * 0.93], [rr - 0.008, w * 0.97], [rr - 0.022, w * 0.86], [rr - 0.03, w * 0.6], [rr - 0.032, -w * 0.5]], seg, rim, { rot: [0, 0, -Math.PI / 2] }); // barrel, open side outwards (+x)
  k.cyl(rr * 0.98, rr * 0.98, 0.004, seg, { c: '#050506', r: 0.9 }, { at: [-w * 0.35, 0, 0], ...turn }); k.cyl(rr * 0.66, rr * 0.66, 0.018, seg, { c: '#6d7076', r: 0.35, m: 1 }, { at: [0, 0, 0], ...turn });
  if (detail) k.box(0.05, 0.09, 0.15, 0.02, { c: s.type === 'sport' ? '#c21a14' : '#3b3d42', r: 0.4 }, { at: [0.012, rr * 0.52, 0.05], rot: [0.35, 0, 0] });
  const n = s.rim === 'steel' ? 8 : s.rim === 'blade' ? 5 : 10, x = w * 0.72;
  for (let i = 0; i < n; i++) k.group({ rot: [(i / n) * TAU, 0, 0] }, () => {
    if (s.rim === 'blade') for (const d of [-0.13, 0.13]) k.box(0.022, rr * 0.86, 0.024, detail ? 0.007 : 0, rim, { at: [x, rr * 0.52, d * rr * 0.75], rot: [d * 1.5, 0, 0.1] }, 1);
    else if (s.rim === 'steel') k.box(0.018, rr * 0.8, rr * 0.36, detail ? 0.008 : 0, rim, { at: [x * 0.8, rr * 0.5, 0], rot: [0, 0, 0.12] }, 1);
    else k.box(0.024, rr * 0.88, 0.021 + 0.012 * (i % 2), detail ? 0.008 : 0, rim, { at: [x, rr * 0.5, 0], rot: [0, 0.35, 0.12] }, 1);
  });
  k.cyl(rr * 0.17, rr * 0.2, 0.03, detail ? 20 : 8, rim, { at: [x + 0.012, 0, 0], rot: [0, 0, -Math.PI / 2] }); if (detail) { k.cyl(rr * 0.11, rr * 0.11, 0.004, 16, s.rim === 'steel' ? { c: '#12367d', r: 0.4 } : { c: '#101114', r: 0.2 }, { at: [x + 0.029, 0, 0], ...turn }); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; k.cyl(0.008, 0.008, 0.012, 6, chrome, { at: [x + 0.012, Math.cos(a) * rr * 0.27, Math.sin(a) * rr * 0.27], ...turn }); } }
  return k.build();
}

function seat(k: Kit, x: number, y: number, z: number, rec: number, f: Finish, wide = 1) {
  k.group({ at: [x, y, z] }, () => {
    k.box(0.48 * wide, 0.13, 0.5, 0.05, f, { at: [0, -0.1, -0.14], rot: [0.1, 0, 0] });
    k.group({ rot: [rec, 0, 0], at: [0, -0.07, 0.13] }, () => { k.box(0.46 * wide, 0.56, 0.11, 0.045, f, { at: [0, 0.29, 0.02] }); for (const s of [-1, 1]) k.box(0.07, 0.46, 0.14, 0.03, f, { at: [s * 0.215 * wide, 0.27, -0.015] }); for (const h of wide > 1.5 ? [-0.36, 0.36] : [0]) k.box(0.24, 0.15, 0.085, 0.035, f, { at: [h, 0.655, 0.0] }); });
  });
}
function fittings(shape: BodyShape, k: Kit, at: ReturnType<typeof atlasFor>, detail: boolean) {
  const s = shape.s, L = s.len / 2, W = s.hw, sport = s.type === 'sport', van = s.type === 'van', police = s.type === 'police', dark: Finish = { c: '#060607', r: 0.95 };
  const both = (f: (d: 1 | -1) => void) => { f(1); f(-1); }, seg = detail ? 2 : 1;
  // floor pan with the car's own outline, notched at the wheels, and the inner walls of the wells
  const half = shape.plan.filter((_, i) => i % 6 === 0).map(p => { const n = [s.axleF, s.axleR].some(c => Math.abs(p.z - c) < s.arch); return [Math.min(Math.max(0, p.x - p.nx * 0.07), n ? W - 0.33 : 9), Math.max(-L + 0.09, Math.min(L - 0.09, p.z))] as const; });
  const plate = (o: number, y: number, h: number, f: Finish, from: number, to: number) => { const h2 = half.filter(q => q[1] >= from && q[1] <= to).map(q => [q[0] + o * Math.min(1, q[0] * 8), q[1] + o * Math.sign(q[1])] as const), sh = new THREE.Shape([...h2.map(q => new THREE.Vector2(q[0], q[1])), ...[...h2].reverse().map(q => new THREE.Vector2(-q[0], q[1]))]); k.add(new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }).rotateX(Math.PI / 2), f, { at: [0, y + h, 0] }); };
  plate(0, s.sill + 0.015, 0.05, dark, -L, L); if (sport) plate(0.105, s.sill - 0.012, 0.014, black, -L, -L + 0.62);
  both(d => { for (const c of [s.axleF, s.axleR]) { const top = Math.min(s.arch + s.wheelR, s.edge(c - s.arch) - 0.07); k.box(0.02, top - s.sill, s.arch * 2, 0, dark, { at: [d * (W - 0.34), (top + s.sill) / 2 + 0.02, c] }); } });
  both(d => k.box(0.012, s.edge(0) - s.sill - 0.09, s.c1 - s.a0 - 0.1, 0, cloth, { at: [d * (W - 0.13), (s.edge(0) + s.sill) / 2 - 0.01, (s.a0 + s.c1) / 2] })); // door cards
  // plates
  const tile = stripTile(at, ...TILES.plate), nose = shape.skin(0, sport ? 0.4 : s.sill + 0.27), tail = shape.skin(shape.A, van ? 0.62 : sport ? 0.48 : 0.735);
  k.box(0.52, 0.115, 0.012, 0.003, black, { at: [0, nose[1], nose[2] - 0.004] }); k.add(new THREE.PlaneGeometry(0.505, 0.105), { c: '#fff', r: 0.4, tile }, { at: [0, nose[1], nose[2] - 0.0115], rot: [0, Math.PI, 0] });
  k.box(0.52, 0.115, 0.012, 0.003, black, { at: [0, tail[1], tail[2] + 0.004] }); k.add(new THREE.PlaneGeometry(0.505, 0.105), { c: '#fff', r: 0.4, tile, glow: detail ? 0.12 : 0 }, { at: [0, tail[1], tail[2] + 0.0115] });
  // mirrors
  both(d => { const z = s.a0 + (van ? 0.18 : 0.26), y = shape.baseY(z) + (van ? 0.2 : 0.085), x = shape.xBase(z); k.box(0.12, 0.03, 0.05, 0.01, black, { at: [d * (x + 0.045), y - 0.05, z], rot: [0, 0, d * 0.25] }, 1); if (van) k.box(0.09, 0.3, 0.16, 0.035, black, { at: [d * (x + 0.12), y, z] }, seg); else { k.add(new THREE.SphereGeometry(1, detail ? 18 : 8, detail ? 12 : 6).scale(0.115, 0.07, 0.078), { c: '#fff', r: 0.96, glow: 6 }, { at: [d * (x + 0.13), y, z] }); k.box(0.19, 0.105, 0.012, 0.005, { c: '#30343c', r: 0.05, m: 1 }, { at: [d * (x + 0.13), y, z + 0.068] }, 1); } });
  // exhausts, wipers, aerial
  if (sport) both(d => { for (const o of [0, 0.1]) k.lathe([[0.034, -0.06], [0.044, -0.06], [0.046, 0.03], [0.04, 0.034], [0.036, 0.03], [0.034, -0.06]], detail ? 18 : 8, chrome, { at: [d * (0.36 + o), 0.235, L - 0.09], rot: [Math.PI / 2, 0, 0] }); });
  else both(d => k.box(0.14, 0.045, 0.06, 0.018, { c: '#55585e', r: 0.3, m: 1 }, { at: [d * (W - 0.42), s.sill + 0.05, L - 0.09] }, 1));
  if (detail) for (const x of van ? [0.35, -0.55] : [0.32, -0.42]) { const p = shape.roof(s.a0 + 0.02, 1 - Math.abs(x) / shape.railX(s.a0)), q = shape.roof(s.a0 + (s.a1 - s.a0) * 0.42, 1 - Math.abs(x - 0.36) / shape.railX(s.a0 + 0.3)); k.tube([[Math.sign(x) * p[0], p[1] + 0.012, p[2] - 0.01], [(Math.sign(x) * p[0] + x - 0.36) / 2 + 0.02, (p[1] + q[1]) / 2 + 0.03, (p[2] + q[2]) / 2 - 0.02], [x - 0.36, q[1] + 0.014, q[2] - 0.012]], 0.007, black, 8, 5); }
  if (!van && !police) k.box(0.05, 0.05, 0.13, 0.02, { c: '#fff', r: 0.96, glow: 6 }, { at: [0, s.rail + s.roofK + 0.01, s.c1 - 0.02], rot: [-0.12, 0, 0] }, 1);
  if (sport) { // rear wing
    k.profile([[0.13, 0.0], [0.1, 0.018], [0.0, 0.022], [-0.13, 0.006], [-0.135, 0], [0, 0.004]], 1.62, 0.003, gloss, { at: [0, 1.055, L - 0.2], rot: [0.12, 0, 0] }); both(d => { k.profile([[0.14, -0.05], [0.12, 0.035], [-0.12, 0.05], [-0.15, 0.0], [-0.13, -0.05]], 0.012, 0.003, gloss, { at: [d * 0.81, 1.055, L - 0.2] }); k.box(0.016, 0.2, 0.09, 0.005, gloss, { at: [d * 0.5, 0.98, L - 0.24], rot: [0.35, 0, 0] }, 1); }); both(d => k.box(0.03, 0.05, 1.5, 0.01, gloss, { at: [d * (W - 0.03), 0.14, 0] }, 1));
  }
  if (van) { both(d => { k.box(0.03, 0.05, 2.9, 0.012, black, { at: [d * (W - 0.012), 0.66, 0.02 + 0.02] }, 1); }); both(d => k.box(0.03, 0.03, 3.0, 0.008, black, { at: [d * 0.72, s.rail + 0.1, 0.8] }, 1)); for (const z of [-0.4, 0.9, 2.1]) k.box(1.5, 0.028, 0.05, 0.008, black, { at: [0, s.rail + 0.125, z] }, 1); }
  if (police) {
    // light bar: clear modules over a black base, two blue halves
    const y = s.rail + s.roofK, z = 0.36; k.box(1.16, 0.028, 0.24, 0.01, black, { at: [0, y + 0.004, z] }, 1); both(d => { k.box(0.09, 0.03, 0.12, 0.01, black, { at: [d * 0.46, y - 0.014, z] }, 1); k.box(0.46, 0.056, 0.26, 0.022, { c: '#2a6bff', r: 0.06, glow: d > 0 ? SIREN_R : SIREN_L }, { at: [d * 0.345, y + 0.045, z] }, seg); }); k.box(0.2, 0.05, 0.24, 0.015, { c: '#dfe6f2', r: 0.08 }, { at: [0, y + 0.042, z] }, 1);
    // push bar
    both(d => { k.box(0.05, 0.42, 0.05, 0.015, black, { at: [d * 0.3, 0.52, -L - 0.0 + 0.012] }, 1); }); for (const yy of [0.36, 0.69]) k.box(0.84, 0.045, 0.045, 0.018, black, { at: [0, yy, -L + 0.012] }, 1); both(d => k.box(0.1, 0.03, 0.03, 0.008, { c: '#2a6bff', r: 0.1, glow: d > 0 ? SIREN_L : SIREN_R }, { at: [d * 0.12, 0.69, -L - 0.014] }, 1));
    k.cyl(0.004, 0.003, 0.55, 5, black, { at: [0.45, 1.24, 1.95], rot: [0.25, 0, 0] }); word(shape, k, at);
  }
  // cabin
  const dash = s.wheel[1] - 0.2, dy = s.wheel[0]; k.box(W * 2 - 0.34, 0.2, 0.42, 0.06, cloth, { at: [0, dy - 0.05, dash - 0.02] }, 1);
  if (detail) {
    k.box(0.22, 0.12, 0.02, 0.01, { c: '#7fc4ff', glow: 0.5, r: 0.2 }, { at: [0, dy + 0.02, dash + 0.19], rot: [-0.25, 0, 0] }, 1); k.box(0.24, 0.07, 0.02, 0.01, { c: '#ffd9a0', glow: 0.35, r: 0.2 }, { at: [s.seats[0][0], dy + 0.035, dash + 0.19], rot: [-0.25, 0, 0] }, 1);
    const [sx] = s.seats[0]; k.group({ at: [sx, dy, s.wheel[1]], rot: [Math.PI / 2 - 0.4, 0, 0] }, () => { k.add(new THREE.TorusGeometry(0.18, 0.016, 8, 26).rotateX(Math.PI / 2), black); k.box(0.34, 0.02, 0.05, 0.008, black, {}, 1); k.cyl(0.05, 0.05, 0.03, 12, black); }); k.cyl(0.025, 0.025, 0.26, 8, black, { at: [sx, dy - 0.05, s.wheel[1] - 0.12], rot: [Math.PI / 2 - 0.4, 0, 0] });
    k.box(0.24, 0.2, 0.7, 0.04, cloth, { at: [0, s.seats[0][1] - 0.16, s.seats[0][2] - 0.1] }, 1);
  }
  const f = sport ? leather : cloth; for (const q of s.seats.slice(0, 2)) seat(k, ...q, s.recline * 0.75, f);
  if (s.seats.length > 2 && detail) seat(k, 0, s.seats[2][1], s.seats[2][2], s.recline * 0.75, f, 2.5);
}
/** The word on doors and bonnet, laid on the bodywork itself and never mirrored. */
function word(shape: BodyShape, k: Kit, at: ReturnType<typeof atlasFor>) {
  const n = 18, m = 6, white: [number, number, number] = [1, 1, 1], fin: [number, number, number] = [0.35, 0, 0];
  const strip = (tile: readonly [number, number], f: (u: number, v: number) => number[], nor: (u: number, v: number) => number[]) => { const t = stripTile(at, ...tile); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const u = (i + a) / n, v = (j + b) / m; k.push(f(u, v), nor(u, v), [t[0] + (t[2] - t[0]) * u, t[1] + (t[3] - t[1]) * v], white, fin); } };
  const z0 = -0.58, z1 = 0.96, y0 = 0.52, y1 = 0.81;
  strip(TILES.police, (u, v) => shape.skin(shape.aOf(z1 + (z0 - z1) * u), y0 + (y1 - y0) * v, 0.007), () => [1, 0.05, 0]); // right flank reads towards the nose
  strip(TILES.police, (u, v) => { const p = shape.skin(shape.aOf(z0 + (z1 - z0) * u), y0 + (y1 - y0) * v, 0.007); return [-p[0], p[1], p[2]]; }, () => [-1, 0.05, 0]);
  const zb = -1.28, ze = -1.62; strip(TILES.hood, (u, v) => { const x = 0.52 - 1.04 * u, z = ze + (zb - ze) * v; return [x, shape.deckY(x, z, shape.xEdge(z)) + 0.018, z]; }, () => [0, 0.99, -0.1]);
}

const cache = new Map<string, CarModel>();
export function carModel(type: VehicleType, texScale: number, detail: number): CarModel {
  const key = `${type}${texScale}${detail}`, old = cache.get(key); if (old) return old;
  const spec = SPEC[type], shape = new BodyShape(spec), at = atlasFor(shape), tex = paintCar(shape, at, texScale), body: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [];
  for (const d of [detail, detail < 0.8 ? 0.2 : 0.42]) { const k = new Kit(); k.blank = at.blank; const g = buildShell(shape, at, k, d); fittings(shape, k, at, d > 0.8); body.push(k.build()); glass.push(g.build()); }
  const f = shape.skin(shape.aOf(-spec.len / 2 + spec.nose * 0.12), spec.sill + 0.38), r = shape.skin(shape.A - 0.6, 0.8);
  const m: CarModel = { type, spec, shape, body, glass, wheel: [wheel(spec, true, at.blank), wheel(spec, false, at.blank)], ...tex, lamps: { front: new THREE.Vector3(...f), rear: new THREE.Vector3(...r) } };
  cache.set(key, m); return m;
}

/** Paint, trim, lamps and livery in one draw. Per car: iPaint, iLight (head, tail, siren left, siren right), iWear (scorch). */
export function carMaterial(m: CarModel, clearcoat: boolean) {
  const o = { map: m.map, bumpMap: m.data, bumpScale: 0.9, vertexColors: true, roughness: 1, metalness: 1, envMap: streetEnv(), envMapIntensity: 1 };
  const mat = clearcoat ? new THREE.MeshPhysicalMaterial({ ...o, clearcoat: 1, clearcoatRoughness: 0.035 }) : new THREE.MeshStandardMaterial(o);
  mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aSurf; attribute vec3 iPaint; attribute vec4 iLight; attribute float iWear; varying vec3 vSurf; varying vec3 vPaint; varying float vGlow; varying float vLamp; varying float vWear; varying vec3 vObj; varying float vBodyColour;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vSurf = aSurf; vPaint = iPaint; vWear = iWear; vObj = position; vBodyColour = step(5.5, aSurf.z); vLamp = position.z < 0.0 ? iLight.x : iLight.y;
      vGlow = aSurf.z < 1.5 ? aSurf.z : aSurf.z < 2.5 ? iLight.z : aSurf.z < 3.5 ? iLight.w : 0.0;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSurf; varying vec3 vPaint; varying float vGlow; varying float vLamp; varying float vWear; varying vec3 vObj; varying float vBodyColour; float emit; float coat;
      float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `vec4 tx = texture2D(map, vMapUv), dt = texture2D(bumpMap, vMapUv); emit = tx.a; float fixedCol = smoothstep(0.55, 0.95, dt.a) * (1.0 - vBodyColour); coat = 1.0 - fixedCol * smoothstep(0.2, 0.5, dt.g * vSurf.x);
        diffuseColor.rgb *= tx.rgb * mix(vPaint, vec3(1.0), fixedCol);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dt.g * vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(dt.b + vSurf.y, 0.0, 1.0);')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += tx.rgb * emit * vLamp + diffuseColor.rgb * vGlow;
        if (vWear > 0.01) { float n = vn(vObj * 3.1) * 0.6 + vn(vObj * 9.0) * 0.3 + vn(vObj * 27.0) * 0.1, k = smoothstep(1.02 - vWear, 1.22 - vWear, n + 0.25 * vWear); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.015, 0.013), k); roughnessFactor = mix(roughnessFactor, 0.95, k); metalnessFactor *= 1.0 - k; coat *= 1.0 - k; }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= coat;
        #endif`);
  };
  mat.customProgramCacheKey = () => 'actor-car' + +clearcoat;
  return mat;
}
/** Dark tinted glass: reflections stay at full strength while the cabin shows through. */
export function glassMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x020304, roughness: 0.04, metalness: 0, envMap: streetEnv(), envMapIntensity: 1.5, transparent: true, opacity: 0.42, depthWrite: false });
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float fr = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0); diffuseColor.a = mix(diffuseColor.a, 0.92, fr);\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'actor-glass'; return m;
}
