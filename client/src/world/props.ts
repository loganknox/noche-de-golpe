// Street furniture, trees, grass and the perimeter fence. One instanced mesh per kind, sized to its collider.
import * as THREE from 'three';
import { CURB, MAP, WORLD_HALF, groundHeight, rng, type PropKind } from '../../../shared/map.ts';
import { U } from './atmosphere.ts';
import { manholes } from './ground.ts';
import { GLOW, Kit, PAT, type Mat } from './kit.ts';
import type { Site } from './site.ts';

const IRON: Mat = { c: 0x1b2023, r: 0.42, m: 0.75 }, STEEL: Mat = { c: 0x9aa1a6, r: 0.34, m: 0.9 }, STONE: Mat = { c: 0x8f897c, r: 0.7, p: PAT.concrete }, WOOD: Mat = { c: 0x7a4a26, r: 0.55, p: PAT.wood }, RUBBER: Mat = { c: 0x101112, r: 0.85 };
/** lamp head, in the space of the lamp: the arm reaches over the road (local -z) */
export const LAMP = { y: 6.55, out: 1.75, color: 0xffc68c };

const MODEL: Record<Exclude<PropKind, 'tree'>, (k: Kit) => void> = {
  lamp(k) {
    k.mat(IRON).lathe(0, 0, [[0.17, 0], [0.17, 0.55], [0.13, 0.62], [0.13, 0.95], [0.075, 1.05], [0.06, 6.2]], 10).lathe(0, 0, [[0.1, 3.1], [0.11, 3.14], [0.1, 3.2]], 10);
    let p: [number, number, number] = [0, 6.15, 0];
    for (let i = 1; i <= 6; i++) { const a = (i / 6) * Math.PI / 2, q: [number, number, number] = [0, 6.15 + Math.sin(a) * 0.6, -(1 - Math.cos(a)) * 1.3]; k.bar(p, q, 0.05, 7); p = q; }
    k.box(-0.19, 0.19, LAMP.y + 0.06, LAMP.y + 0.2, -LAMP.out - 0.45, -LAMP.out + 0.5).box(-0.12, 0.12, LAMP.y + 0.2, LAMP.y + 0.27, -LAMP.out - 0.3, -LAMP.out + 0.45);
    k.mat({ c: 0xffc88a, r: 0.4, e: 16 }).box(-0.15, 0.15, LAMP.y + 0.03, LAMP.y + 0.06, -LAMP.out - 0.4, -LAMP.out + 0.3, 'Y');
  },
  traffic(k) {
    k.mat(IRON).lathe(0, 0, [[0.16, 0], [0.16, 0.3], [0.08, 0.4], [0.07, 5.6]], 10).bar([0, 5.45, 0], [0, 5.6, -4.2], 0.055, 8);
    // yaw 0 stands on the north-west corner and hangs its heads over the road to the north
    const head = (x: number, y: number, z: number, nz: number, phase: number) => k.at(x, y, z, nz > 0 ? 0 : Math.PI, () => {
      k.mat({ c: 0x101314, r: 0.5, m: 0.2 }).box(-0.17, 0.17, -0.5, 0.5, -0.1, 0.1).box(-0.26, 0.26, -0.6, 0.6, -0.12, -0.1);
      const lens = (dy: number, c: number, g: number) => { k.mat({ c: 0x101314, r: 0.5 }).box(-0.14, 0.14, dy + 0.13, dy + 0.16, 0.1, 0.32).mat({ c, r: 0.3, e: 9, g }).disc(0, dy, 0.105, 0.115, 14); };
      void phase; lens(0.31, 0xff2414, GLOW.red); lens(0, 0xffa414, GLOW.amber); lens(-0.31, 0x18ff7a, GLOW.green);
    });
    head(0, 5, -4, 1, 0); head(0, 5, -4.26, -1, 0); head(0, 2.6, -0.22, -1, 0); head(0, 2.6, 0.22, 1, 0);
  },
  bench(k) {
    for (const x of [-0.7, 0.7]) k.mat(IRON).box(x - 0.03, x + 0.03, 0, 0.42, -0.26, 0.26).box(x - 0.03, x + 0.03, 0.42, 0.5, -0.28, 0.24).bar([x, 0.45, 0.22], [x, 0.92, 0.32], 0.03, 5);
    k.mat(WOOD); for (let i = 0; i < 4; i++) k.box(-0.9, 0.9, 0.46, 0.5, -0.28 + i * 0.135, -0.18 + i * 0.135); for (let i = 0; i < 3; i++) k.box(-0.9, 0.9, 0.6 + i * 0.12, 0.69 + i * 0.12, 0.24 + i * 0.025, 0.27 + i * 0.025);
  },
  bin(k) {
    k.mat({ c: 0x1d4b38, r: 0.45, m: 0.3 }).lathe(0, 0, [[0, 0.05], [0.24, 0.05], [0.29, 0.8], [0.31, 0.82], [0.31, 0.88], [0.25, 0.9], [0.23, 0.6], [0, 0.6]], 16); k.mat(IRON).lathe(0, 0, [[0.27, 0.98], [0.2, 1.05], [0, 1.08]], 16);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; k.bar([Math.sin(a) * 0.25, 0.86, Math.cos(a) * 0.25], [Math.sin(a) * 0.25, 1, Math.cos(a) * 0.25], 0.015, 4); } k.mat({ c: 0xd7d2c2, r: 0.8 }).sphere(0.05, 0.72, 0.04, 0.17, 7, 0.7);
  },
  dumpster(k) {
    k.mat({ c: 0x1f5a3a, r: 0.55, m: 0.35, p: PAT.rust }).chamfer(-1.04, 1.04, 0.18, 1.16, -0.52, 0.52, 0.05); for (let i = -4; i <= 4; i++) k.box(i * 0.23 - 0.03, i * 0.23 + 0.03, 0.25, 1.05, 0.52, 0.57, 'z').box(i * 0.23 - 0.03, i * 0.23 + 0.03, 0.25, 1.05, -0.57, -0.52, 'Z');
    k.mat({ c: 0x20262a, r: 0.6 }).transform(new THREE.Matrix4().makeRotationX(0.1).setPosition(0, 1.24, 0), () => k.chamfer(-1.1, -0.02, -0.05, 0.05, -0.6, 0.6, 0.02).chamfer(0.02, 1.1, -0.05, 0.05, -0.6, 0.6, 0.02)); k.mat(STEEL).box(-1.1, -1.04, 0.8, 0.9, -0.3, 0.3).box(1.04, 1.1, 0.8, 0.9, -0.3, 0.3);
    for (const x of [-0.85, 0.85]) for (const z of [-0.4, 0.4]) k.mat(RUBBER).transform(new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x, 0.1, z), () => k.cyl(0, 0, -0.05, 0.05, 0.1, 0.1, 10));
  },
  hydrant(k) { k.mat({ c: 0xb3201a, r: 0.35, m: 0.3 }).lathe(0, 0, [[0.19, 0], [0.19, 0.06], [0.13, 0.08], [0.125, 0.5], [0.17, 0.52], [0.17, 0.57], [0.13, 0.6], [0.1, 0.7], [0.03, 0.75], [0.03, 0.8], [0, 0.8]], 14).mat({ c: 0xd9c24a, r: 0.4, m: 0.4 }).bar([-0.2, 0.42, 0], [0.2, 0.42, 0], 0.055, 10).bar([0, 0.36, 0], [0, 0.36, 0.2], 0.07, 10); },
  planter(k) {
    k.mat(STONE).chamfer(-1.2, 1.2, 0, 0.5, -0.5, 0.5, 0.05).box(-1.2, 1.2, 0.5, 0.56, -0.5, -0.42).box(-1.2, 1.2, 0.5, 0.56, 0.42, 0.5).box(-1.2, -1.12, 0.5, 0.56, -0.5, 0.5).box(1.12, 1.2, 0.5, 0.56, -0.5, 0.5);
    const r = rng(7); for (let i = 0; i < 16; i++) { k.mat({ c: [0x2e5a2a, 0x3c6b30, 0x28503a][i % 3], r: 0.85, p: PAT.leaf }).sphere(-1 + (i % 8) * 0.28 + r() * 0.1, 0.55 + r() * 0.18, i < 8 ? -0.2 : 0.2, 0.17 + r() * 0.12, 7); if (i % 3 === 0) k.mat({ c: [0xd43f5e, 0xf2c14e, 0xe8e4f0][i % 9 / 3], r: 0.7 }).sphere(-1 + (i % 8) * 0.28, 0.85 + r() * 0.1, i < 8 ? -0.24 : 0.24, 0.05, 5); }
  },
  bollard(k) { k.mat(IRON).lathe(0, 0, [[0.14, 0], [0.14, 0.08], [0.1, 0.12], [0.09, 0.72], [0.13, 0.76], [0.13, 0.82], [0.08, 0.88], [0, 0.9]], 14).mat({ c: 0xd8dde0, r: 0.35, e: 0.35 }).lathe(0, 0, [[0.102, 0.58], [0.1, 0.66]], 14); },
  busstop(k) {
    // the collider is the back panel; the roof hangs over the pavement above head height
    k.mat(IRON); for (const x of [-1.95, 1.95]) k.box(x - 0.05, x + 0.05, 0, 2.5, -0.06, 0.06); k.box(-2.1, 2.1, 2.5, 2.6, -0.15, 1.35).box(-2, 2, 0.12, 0.18, -0.03, 0.03).box(-2, 2, 2.36, 2.42, -0.03, 0.03).box(-0.63, -0.59, 0.1, 2.5, -0.04, 0.04);
    k.mat({ c: 0x6d8790, r: 0.06, m: 0.75 }).box(-1.9, -0.63, 0.2, 2.36, -0.012, 0.012).box(-0.59, 0.72, 0.2, 2.36, -0.012, 0.012); k.mat(WOOD).box(-1.8, 0.6, 0.42, 0.47, 0.03, 0.15); k.mat(IRON).box(0.74, 1.92, 0.18, 2.42, -0.11, 0.11);
    k.mat({ c: 0xe8f4ff, r: 0.4, e: 5 }).box(-1.8, 1.8, 2.47, 2.5, 0.5, 0.62, 'Y');
  },
  container(k) {
    k.mat({ c: 0x9c4a1f, r: 0.6, m: 0.3, p: PAT.corrugated }).box(-2.95, 2.95, 0.12, 2.5, -1.14, 1.14); k.mat({ c: 0x7a3415, r: 0.6, m: 0.3, p: PAT.rust });
    for (const x of [-2.93, 2.93]) for (const z of [-1.13, 1.13]) k.box(x - 0.07, x + 0.07, 0, 2.6, z - 0.07, z + 0.07); for (const z of [-1.13, 1.13]) k.box(-3, 3, 0, 0.16, z - 0.07, z + 0.07).box(-3, 3, 2.48, 2.6, z - 0.07, z + 0.07); for (const x of [-2.93, 2.93]) k.box(x - 0.07, x + 0.07, 0, 0.16, -1.1, 1.1).box(x - 0.07, x + 0.07, 2.48, 2.6, -1.1, 1.1);
    k.mat(STEEL); for (const z of [-0.7, -0.25, 0.25, 0.7]) k.bar([3.02, 0.2, z], [3.02, 2.45, z], 0.025, 5); for (const z of [-0.6, 0.35]) k.box(3, 3.05, 1.1, 1.16, z, z + 0.3);
  },
  crate(k) {
    k.mat({ c: 0x8a6236, r: 0.8, p: PAT.wood }).box(-0.55, 0.55, 0.03, 1.17, -0.55, 0.55); k.mat({ c: 0xa27743, r: 0.75, p: PAT.wood });
    for (const s of [-0.555, 0.555]) for (const t of [-0.52, 0.52]) k.box(Math.min(s, s * 1.08), Math.max(s, s * 1.08), 0, 1.2, t - 0.07, t + 0.07).box(t - 0.07, t + 0.07, 0, 1.2, Math.min(s, s * 1.08), Math.max(s, s * 1.08)).box(-0.6, 0.6, t > 0 ? 1.06 : 0, t > 0 ? 1.2 : 0.14, Math.min(s, s * 1.08), Math.max(s, s * 1.08)).box(Math.min(s, s * 1.08), Math.max(s, s * 1.08), t > 0 ? 1.06 : 0, t > 0 ? 1.2 : 0.14, -0.6, 0.6);
    for (const s of [-1, 1]) k.bar([-0.5, 0.1, s * 0.58], [0.5, 1.1, s * 0.58], 0.05, 4);
  },
  barrier(k) { jersey(k, 1); k.mat({ c: 0xff9a1f, r: 0.3, e: 7, g: GLOW.beacon }).lathe(0.7, 0, [[0.07, 1], [0.08, 1.1], [0.04, 1.17], [0, 1.18]], 8); },
  fountain(k) {
    const S = 3; k.mat({ c: 0xa39a88, r: 0.55, p: PAT.ashlar }).box(-S, S, 0, 0.66, S - 0.45, S, 'y').box(-S, S, 0, 0.66, -S, -S + 0.45, 'y').box(-S, -S + 0.45, 0, 0.66, -S + 0.45, S - 0.45, 'y').box(S - 0.45, S, 0, 0.66, -S + 0.45, S - 0.45, 'y');
    k.mat({ c: 0xb5ab97, r: 0.45 }); for (const s of [-1, 1]) k.box(-S - 0.06, S + 0.06, 0.66, 0.8, s > 0 ? S - 0.5 : -S - 0.06, s > 0 ? S + 0.06 : -S + 0.5).box(s > 0 ? S - 0.5 : -S - 0.06, s > 0 ? S + 0.06 : -S + 0.5, 0.66, 0.8, -S + 0.5, S - 0.5);
    k.mat({ c: 0x1f6f78, r: 0.3, p: PAT.tile, e: 0.25 }).box(-S + 0.4, S - 0.4, 0.05, 0.1, -S + 0.4, S - 0.4, 'y');
    k.mat({ c: 0xb5ab97, r: 0.45 }).lathe(0, 0, [[0.9, 0.05], [0.9, 0.5], [0.45, 0.62], [0.32, 1.1], [0.34, 1.45], [1.35, 1.8], [1.42, 1.92], [1.32, 1.92], [0.4, 1.72], [0.22, 1.8], [0.2, 2.5], [0.66, 2.75], [0.7, 2.84], [0.62, 2.84], [0.12, 2.72], [0.1, 3.1], [0.18, 3.25], [0, 3.4]], 28);
    k.mat({ c: 0x5ff0ff, r: 0.4, e: 6 }); for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(x * 1.9 - 0.12, x * 1.9 + 0.12, 0.1, 0.16, z * 1.9 - 0.12, z * 1.9 + 0.12);
  },
  newsstand(k) {
    k.mat({ c: 0x174a3a, r: 0.45, m: 0.2 }).box(-1.18, 1.18, 0, 0.95, -0.78, 0.78, 'y').box(-1.18, -1.08, 0.95, 2.3, -0.78, 0.78).box(1.08, 1.18, 0.95, 2.3, -0.78, 0.78).box(-1.08, 1.08, 0.95, 2.3, 0.7, 0.78).chamfer(-1.3, 1.3, 2.3, 2.5, -0.95, 0.9, 0.06);
    k.mat({ c: 0xffdca0, r: 0.5, e: 2.2 }).box(-1.08, 1.08, 2.22, 2.28, -0.5, 0.5, 'Y'); k.mat(WOOD).box(-1.12, 1.12, 0.95, 1, -0.9, 0.7);
    for (let i = 0; i < 14; i++) k.mat({ c: [0xd8402f, 0xe9d9b0, 0x2d6fb5, 0xf0b429, 0x4a9c6d, 0xeeeeee][(i * 5) % 6], r: 0.6, e: 0.25 }).box(-1 + (i % 7) * 0.29, -0.78 + (i % 7) * 0.29, i < 7 ? 1.05 : 1.5, i < 7 ? 1.38 : 1.86, 0.62, 0.66);
    for (let i = 0; i < 5; i++) k.mat({ c: [0xe9e4d6, 0xd8d2c0][i % 2], r: 0.8 }).box(-0.95 + i * 0.42, -0.62 + i * 0.42, 1, 1.05 + (i % 3) * 0.05, -0.75, -0.35);
  },
};
function jersey(k: Kit, half: number) {
  const p: [number, number][] = [[-0.25, 0], [-0.25, 0.1], [-0.13, 0.35], [-0.08, 1], [0.08, 1], [0.13, 0.35], [0.25, 0.1], [0.25, 0]];
  k.mat({ c: 0xb9b5ab, r: 0.8, p: PAT.concrete }); for (let i = 0; i < p.length - 1; i++) k.quad([half, p[i][1], p[i][0]], [-half, p[i][1], p[i][0]], [-half, p[i + 1][1], p[i + 1][0]], [half, p[i + 1][1], p[i + 1][0]]);
  for (const s of [-1, 1]) { const q = p.map(v => [s * half, v[1], v[0]]); const b = q.map(v => k.vert(v[0], v[1], v[2], s, 0, 0)); for (let i = 1; i < b.length - 1; i++) s > 0 ? k.tri(b[0], b[i + 1], b[i]) : k.tri(b[0], b[i], b[i + 1]); }
  k.mat({ c: 0xd8301f, r: 0.5, p: PAT.stripes }).box(-half, half, 0.68, 0.84, -0.112, 0.112, 'yY');
}

export interface PropMeshes { cheap: THREE.Object3D[] }

export function buildProps(site: Site, parent: THREE.Object3D): PropMeshes {
  const cheap: THREE.Object3D[] = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  const place = (list: { x: number; z: number; yaw: number }[], geo: THREE.BufferGeometry, mat: THREE.Material, cast = true) => {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => mesh.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, groundHeight(p.x, p.z), p.z), q.setFromAxisAngle(up, p.yaw), one)));
    mesh.castShadow = cast; mesh.receiveShadow = true; mesh.computeBoundingSphere(); parent.add(mesh);
    return mesh;
  };
  for (const kind of Object.keys(MODEL) as (keyof typeof MODEL)[]) { const k = new Kit(); MODEL[kind](k); place(MAP.props.filter(p => p.kind === kind), k.build(), site.kitMat); }

  const L = site.lights;
  for (const p of MAP.props) {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    if (p.kind === 'lamp') L.add({ x: p.x + fx * LAMP.out, y: LAMP.y, z: p.z + fz * LAMP.out, color: LAMP.color, power: 190, radius: 19 });
    else if (p.kind === 'newsstand') { L.add({ x: p.x + fx * 1.4, y: 2, z: p.z + fz * 1.4, color: 0xffd9a0, power: 6, radius: 6 }); for (const s of [0]) site.signs.add('kiosco', p.x + fx * 0.97, CURB + 2.42 + s, p.z + fz * 0.97, fx, fz, 1.5, 1.3); }
    else if (p.kind === 'busstop') { L.add({ x: p.x - fx * 0.8, y: 2.4, z: p.z - fz * 0.8, color: 0xdcefff, power: 11, radius: 7 }); for (const s of [1, -1]) site.signs.add('busad', p.x + 1.33, CURB + 1.3, p.z + s * 0.115, 0, s, 1.05, 1.7, GLOW.steady, 2.05); }
    else if (p.kind === 'fountain') { L.add({ x: p.x, y: 2, z: p.z, color: 0x57e6ff, power: 34, radius: 12 }); L.accents.push({ x: p.x, y: 1.6, z: p.z, color: 0x57e6ff, power: 18, radius: 12, mode: GLOW.steady }); }
    else if (p.kind === 'container') for (const s of [1, -1]) if (p.x < 0 && p.x > -60) site.signs.add('obras', p.x - 1.2, CURB + 1.5, p.z + s * 1.17, 0, s, 1.7, 0.35);
  }
  // trees in two sizes; trunks match the collider, crowns start above head height
  const trees = MAP.props.filter(p => p.kind === 'tree'), leaf = leafMaterial();
  for (let v = 0; v < 2; v++) {
    const list = trees.filter((_, i) => i % 2 === v).map(p => ({ ...p, yaw: p.seed % 6.28 })); const t = treeGeometry(v);
    place(list, t.wood, site.kitMat); place(list, t.leaves, leaf);
  }
  const lids = new Kit(); lids.mat({ c: 0x4a4e52, r: 0.35, m: 0.9 }).cyl(0, 0, 0, 0.012, 0.42, 0.41, 20).mat({ c: 0x23272a, r: 0.6, m: 0.7 }).cyl(0, 0, 0, 0.014, 0.33, 0.33, 20).mat({ c: 0x585d62, r: 0.32, m: 0.9 }); for (let i = -2; i <= 2; i++) lids.box(-0.26, 0.26, 0.012, 0.02, i * 0.11 - 0.02, i * 0.11 + 0.02, 'y');
  place(manholes().map(m => ({ x: m.x, z: m.z, yaw: m.x })), lids.build(), site.kitMat, false);
  cheap.push(grass(parent));
  fence(site, parent);
  return { cheap };
}

function treeGeometry(v: number) {
  const k = new Kit(), r = rng(31 + v), H = v ? 2.9 : 3.3, tips: THREE.Vector3[] = [];
  k.mat({ c: 0x4a3a2c, r: 0.9, p: PAT.leaf }).lathe(0, 0, [[0.24, 0], [0.17, 0.35], [0.14, H]], 9);
  for (let i = 0; i < 7; i++) { const a = i * 2.4 + r(), l = 1.1 + r() * 0.9, y = H - 0.5 + r() * 0.7, e: [number, number, number] = [Math.sin(a) * l, y + 1 + r() * 0.9, Math.cos(a) * l]; k.bar([0, y - 0.3, 0], e, 0.05, 5); tips.push(new THREE.Vector3(...e)); }
  tips.push(new THREE.Vector3(0, H + 2, 0));
  k.mat(IRON).box(-0.6, 0.6, 0, 0.015, -0.6, -0.52).box(-0.6, 0.6, 0, 0.015, 0.52, 0.6).box(-0.6, -0.52, 0, 0.015, -0.52, 0.52).box(0.52, 0.6, 0, 0.015, -0.52, 0.52).mat({ c: 0x1c1510, r: 1 }).box(-0.52, 0.52, 0, 0.008, -0.52, 0.52);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Vector3(), mid = new THREE.Vector3(0, H + 1.1, 0);
  for (const t of tips) for (let i = 0; i < 26; i++) {
    c.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(0.5 + r() * 0.65); c.y *= 0.75; c.add(t); if (c.y < 2.5) c.y = 2.5 + r() * 0.4;
    a.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); b.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(a).normalize(); const s = 0.42 + r() * 0.3, o = pos.length / 3; n.copy(c).sub(mid).normalize();
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(c.x + (a.x * u + b.x * w) * s, c.y + (a.y * u + b.y * w) * s, c.z + (a.z * u + b.z * w) * s); nor.push(n.x, n.y, n.z); uv.push((u + 1) / 2, (w + 1) / 2); }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return { wood: k.build(), leaves: g };
}

function leafMaterial() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!, r = rng(5);
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 92, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d; g.save(); g.translate(x, y); g.rotate(r() * 6.28); const l = 70 + r() * 90; g.fillStyle = `rgb(${l * 0.62},${l},${l * 0.42})`; g.beginPath(); g.moveTo(-17, 0); g.quadraticCurveTo(0, -12, 19, 0); g.quadraticCurveTo(0, 12, -17, 0); g.fill(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.75 });
  m.defines = { ...m.defines, CITY_WORLD: 1 };
  m.onBeforeCompile = s => {
    s.uniforms.uTime = U.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 root = instanceMatrix[ 3 ].xyz; float sway = sin( uTime * 1.3 + root.x + position.y ) + 0.5 * sin( uTime * 2.9 + position.x * 3.0 + root.z );
transformed += vec3( sway * 0.03, sin( uTime * 4.1 + position.z * 7.0 ) * 0.012, sway * 0.02 ) * ( position.y - 2.0 );`);
    // crown shading comes from the radial normal, not from the card, and light bleeds through
    s.fragmentShader = s.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;');
  };
  return m;
}

function grass(parent: THREE.Object3D): THREE.Object3D {
  const park = MAP.blocks.find(b => b.kind === 'park')!, r = rng(88), blades: number[] = [], nor: number[] = [], col: number[] = [], pts: [number, number][] = [];
  while (pts.length < 2600) { const x = (r() - 0.5) * 27, z = (r() - 0.5) * 27, l = Math.hypot(x, z); if (Math.min(Math.abs(x), Math.abs(z)) > 1.95 && l > 6.7 && Math.abs(l - 11.8) > 1.15) pts.push([x, z]); }
  for (const [x, z] of pts) for (let i = 0; i < 5; i++) {
    const a = r() * 6.28, px = x + (r() - 0.5) * 0.35, pz = z + (r() - 0.5) * 0.35, h = 0.1 + r() * 0.16, w = 0.012, dx = Math.cos(a) * w, dz = Math.sin(a) * w, lx = (r() - 0.5) * 0.12, lz = (r() - 0.5) * 0.12, y = CURB, g = 0.5 + r() * 0.5;
    blades.push(px - dx, y, pz - dz, px + dx, y, pz + dz, px + lx, y + h, pz + lz); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0); col.push(0.02 * g, 0.045 * g, 0.012 * g, 0.02 * g, 0.045 * g, 0.012 * g, 0.09 * g, 0.17 * g, 0.045 * g);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide })); m.material.defines = { ...m.material.defines, CITY_WORLD: 1 }; m.position.set(park.x, 0, park.z); m.receiveShadow = true; parent.add(m);
  return m;
}

/** Concrete barriers with a works fence on top, all around the square, plus lit warning signs on every blocked avenue. */
function fence(site: Site, parent: THREE.Object3D) {
  const L = WORLD_HALF + 0.3, k = new Kit(), spots: { x: number; z: number; yaw: number }[] = [];
  for (let a = -L + 1.5; a < L; a += 3) for (const s of [-1, 1]) spots.push({ x: a, z: s * L, yaw: 0 }, { x: s * L, z: a, yaw: Math.PI / 2 });
  jersey(k, 1.48);
  k.mat(STEEL); for (const x of [-1.45, 0]) k.bar([x, 0.9, 0], [x, 2.6, 0], 0.03, 6); k.bar([-1.48, 2.58, 0], [1.52, 2.58, 0], 0.025, 5).bar([-1.48, 1.12, 0], [1.52, 1.12, 0], 0.02, 5);
  const place = (g: THREE.BufferGeometry, m: THREE.Material) => { const mesh = new THREE.InstancedMesh(g, m, spots.length), o = new THREE.Object3D(); spots.forEach((p, i) => { o.position.set(p.x, 0, p.z); o.rotation.y = p.yaw; o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); }); mesh.receiveShadow = true; mesh.computeBoundingSphere(); parent.add(mesh); return mesh; };
  place(k.build(), site.kitMat);
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; g.strokeStyle = '#aab4ba'; g.lineWidth = 3.4; for (let i = -64; i <= 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 4.4); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  place(new THREE.PlaneGeometry(3, 1.46).translate(0, 1.85, 0), new THREE.MeshStandardMaterial({ map: t, transparent: true, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.6, depthWrite: false }));
  for (const c2 of [-120, -72, -24, 24, 72, 120]) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = nx ? -nx * (L - 0.16) : c2, z = nz ? -nz * (L - 0.16) : c2; if (Math.abs(c2) === 120 && nx === 0) continue;
    site.signs.add('obras', x, 1.86, z, nx, nz, 2.7, 0.9); site.lights.add({ x: x + nx * 0.8, y: 1.6, z: z + nz * 0.8, color: 0xff9a2e, power: 14, radius: 9 });
    const f = site.fine(x, z); for (const s of [-2.2, 2.2]) f.mat({ c: 0xff9a1f, r: 0.3, e: 12, g: GLOW.beacon }).sphere(x + nz * s, 2.72, z + nx * s, 0.1, 8);
  }
}
