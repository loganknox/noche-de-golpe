// Deterministic city layout. Server collision and client rendering both read MAP, so they can never disagree.
// Units are metres. +x east, +z south, y up. Yaw 0 looks towards -z; forward = (-sin yaw, -cos yaw).
import { PILE_CASH, SHOP_CASH } from './constants.ts';
import type { VehicleType } from './types.ts';

export interface Box { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; tag: string }
export interface Rect { x0: number; x1: number; z0: number; z1: number }
/** face: outward direction of the main facade as a unit vector */
export interface Building {
  id: number; x: number; z: number; w: number; d: number; h: number; style: number; seed: number;
  kind: 'tower' | 'police' | 'jewelry' | 'market'; face: [number, number];
}
export type PropKind = 'lamp' | 'traffic' | 'tree' | 'bench' | 'bin' | 'dumpster' | 'hydrant' | 'planter' | 'bollard'
  | 'busstop' | 'container' | 'crate' | 'barrier' | 'fountain' | 'newsstand';
export interface Prop { kind: PropKind; x: number; z: number; yaw: number; seed: number }
export interface VehicleSpawn { type: VehicleType; x: number; z: number; yaw: number; color: number }
export interface Spot { x: number; z: number; yaw: number }

export const BLOCKS = 5, PITCH = 48, ROAD_W = 14, BLOCK = 34, SIDEWALK = 3.5, CURB = 0.14;
/** half-size of the walkable square; the outer ring road ends here */
export const WORLD_HALF = 127;
/** road centre lines on both axes */
export const ROADS = [-120, -72, -24, 24, 72, 120];
export const blockCenter = (i: number) => (i - 2) * PITCH;

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type BlockKind = 'towers' | 'bank' | 'police' | 'hideout' | 'park' | 'parking' | 'jewelry' | 'market';
const SPECIAL: Record<string, BlockKind> = {
  '2,2': 'bank', '0,0': 'police', '4,4': 'hideout', '3,3': 'park', '1,3': 'parking', '3,1': 'jewelry', '1,2': 'market',
};

/**
 * Bank, in world coordinates (its block is centred on 0,0). Facade faces south (+z).
 * The hall is z -4.5..9 and the vault room is x -6..6, z -13.5..-4.5. Entrances: south door, east side door.
 */
export const BANK = {
  x0: -13.5, x1: 13.5, z0: -13.5, z1: 9, wall: 0.6, ceiling: 6, height: 15,
  door: { x0: -2.5, x1: 2.5, height: 3.6 }, sideDoor: { z0: 0.5, z1: 3, height: 2.8 },
  vault: { x0: -6, x1: 6, z0: -13.5, z1: -4.5, doorX0: -1.6, doorX1: 1.6, doorHeight: 3.2 },
  drill: { x: 0, z: -3.3 },
};
/** Robbers' garage in block 4,4 (centre 96,96). Open to the west; cars drive in. */
export const HIDEOUT = {
  x0: 84, x1: 106, z0: 86, z1: 106, wall: 0.6, ceiling: 6, height: 8.5,
  gate: { z0: 90, z1: 102, height: 4.8 },
  deposit: { x0: 90, x1: 100, z0: 91, z1: 101 } as Rect,
};

function build() {
  const buildings: Building[] = [], props: Prop[] = [], boxes: Box[] = [], vehicles: VehicleSpawn[] = [];
  const blocks: { i: number; j: number; x: number; z: number; kind: BlockKind }[] = [];
  const shops: (Spot & { cash: number; kind: 'jewelry' | 'market' })[] = [];
  const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, tag: string) => boxes.push({ x0, x1, z0, z1, y0, y1, tag });
  const PROP_SIZE: Partial<Record<PropKind, [number, number, number]>> = { // x, z, height at yaw 0
    lamp: [0.3, 0.3, 7], traffic: [0.3, 0.3, 6], tree: [0.5, 0.5, 5], bench: [1.8, 0.6, 0.5], bin: [0.6, 0.6, 1],
    dumpster: [2.2, 1.2, 1.4], hydrant: [0.4, 0.4, 0.8], planter: [2.4, 1, 0.7], bollard: [0.3, 0.3, 0.9],
    busstop: [4, 0.3, 2.6], container: [6, 2.4, 2.6], crate: [1.2, 1.2, 1.2], barrier: [2, 0.5, 1], fountain: [6, 6, 0.8], newsstand: [2.4, 1.6, 2.5],
  };
  const prop = (kind: PropKind, x: number, z: number, yaw = 0) => {
    props.push({ kind, x, z, yaw, seed: props.length * 7919 + 13 });
    const s = PROP_SIZE[kind]!;
    const swap = Math.abs(Math.sin(yaw)) > 0.7;
    const hx = (swap ? s[1] : s[0]) / 2, hz = (swap ? s[0] : s[1]) / 2;
    box(x - hx, x + hx, z - hz, z + hz, 0, s[2], kind);
  };
  const tower = (x: number, z: number, w: number, d: number, h: number, kind: Building['kind'], face: [number, number], r: () => number) => {
    buildings.push({ id: buildings.length, x, z, w, d, h, style: Math.floor(r() * 5), seed: Math.floor(r() * 1e9), kind, face });
    box(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, h, 'building');
  };
  const LOT = 27, Q = 12;

  for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) {
    const cx = blockCenter(i), cz = blockCenter(j), r = rng(1000 + i * 31 + j * 97);
    const kind = SPECIAL[`${i},${j}`] ?? 'towers';
    blocks.push({ i, j, x: cx, z: cz, kind });
    // taller towards the centre so the skyline has a peak
    const tall = () => 14 + r() * 16 + Math.max(0, 3 - Math.hypot(i - 2, j - 2)) * (8 + r() * 10);

    if (kind === 'towers') {
      const layout = Math.floor(r() * 3);
      if (layout === 0) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) tower(cx + sx * 7.5, cz + sz * 7.5, Q, Q, tall(), 'tower', [0, sz], r);
        prop('dumpster', cx, cz + 4.5, Math.PI / 2);
        prop('crate', cx + 0.6, cz - 6);
      } else if (layout === 1) {
        for (const s of [-1, 1]) tower(cx + s * 7.5, cz, Q, LOT, tall(), 'tower', [s, 0], r);
        prop('dumpster', cx + 0.7, cz - 7, Math.PI / 2);
        prop('crate', cx - 0.8, cz + 6);
      } else {
        tower(cx, cz - 7.5, LOT, Q, tall(), 'tower', [0, -1], r);
        for (const s of [-1, 1]) tower(cx + s * 7.5, cz + 7.5, Q, Q, tall(), 'tower', [0, 1], r);
        prop('dumpster', cx, cz + 5, Math.PI / 2);
      }
    }
    if (kind === 'jewelry' || kind === 'market') {
      tower(cx, cz + 3, 20, 14, kind === 'jewelry' ? 11 : 8, kind, [0, 1], r);
      tower(cx, cz - 9, LOT, 8, tall(), 'tower', [0, -1], r);
      shops.push({ x: cx, z: cz + 11.2, yaw: 0, cash: SHOP_CASH[kind === 'jewelry' ? 0 : 1], kind });
      prop('planter', cx - 12.5, cz + 6, Math.PI / 2);
      prop('planter', cx + 12.5, cz + 6, Math.PI / 2);
    }
    if (kind === 'police') {
      tower(cx, cz - 5, 26, 14, 13, 'police', [0, 1], r);
      for (const s of [-10, -5, 5, 10]) prop('bollard', cx + s, cz + 3.4);
      for (const [k, s] of [-9, -3, 3, 9].entries()) vehicles.push({ type: 'police', x: cx + s, z: cz + 9, yaw: Math.PI, color: k });
    }
    if (kind === 'park') {
      prop('fountain', cx, cz);
      for (const [tx, tz] of [[-10, -10], [10, -10], [-10, 10], [10, 10], [-11, 0], [11, 0], [0, -11], [0, 11], [-5.5, -11.5], [5.5, 11.5]]) prop('tree', cx + tx, cz + tz);
      for (const s of [-1, 1]) { prop('bench', cx + s * 6, cz, Math.PI / 2); prop('bench', cx, cz + s * 6); }
    }
    if (kind === 'parking') {
      for (const [k, s] of [-10, -3.5, 3, 9.5].entries()) {
        if (k !== 1) vehicles.push({ type: (['sedan', 'van', 'sport', 'sedan'] as const)[k], x: cx + s, z: cz - 8, yaw: 0, color: (k * 3 + 1) % 8 });
      }
      prop('container', cx - 9, cz + 9); prop('container', cx + 8, cz + 10.5); prop('container', cx + 8, cz + 6);
      prop('crate', cx - 3, cz + 9); prop('crate', cx - 1.6, cz + 9.4); prop('barrier', cx, cz + 2); prop('barrier', cx + 3, cz + 2);
    }
  }

  // --- bank
  {
    const b = BANK, w = b.wall, v = b.vault, H = b.height, C = b.ceiling;
    const W = (x0: number, x1: number, z0: number, z1: number, y0 = 0, y1 = H) => box(x0, x1, z0, z1, y0, y1, 'bank');
    W(b.x0, b.door.x0, b.z1 - w, b.z1); W(b.door.x1, b.x1, b.z1 - w, b.z1); W(b.door.x0, b.door.x1, b.z1 - w, b.z1, b.door.height);
    W(b.x0, b.x0 + w, b.z0, b.z1); W(b.x0, b.x1, b.z0, b.z0 + w);
    W(b.x1 - w, b.x1, b.z0, b.sideDoor.z0); W(b.x1 - w, b.x1, b.sideDoor.z1, b.z1); W(b.x1 - w, b.x1, b.sideDoor.z0, b.sideDoor.z1, b.sideDoor.height);
    W(b.x0, b.x1, b.z0, b.z1, C, H); // ceiling slab and everything above
    W(b.x0, v.x0, v.z0, v.z1, 0, C); W(v.x1, b.x1, v.z0, v.z1, 0, C); // solid back offices
    W(v.x0, v.doorX0, v.z1 - w, v.z1, 0, C); W(v.doorX1, v.x1, v.z1 - w, v.z1, 0, C); W(v.doorX0, v.doorX1, v.z1 - w, v.z1, v.doorHeight, C);
    box(v.doorX0, v.doorX1, v.z1 - w, v.z1, 0, v.doorHeight, 'vault');
    box(v.doorX0, v.doorX1, v.z1, v.z1 + 0.5, 0, v.doorHeight, 'vault'); // the wheel sticks out of the wall
    box(b.drill.x - 0.4, b.drill.x + 0.4, v.z1 + 0.5, b.drill.z + 0.3, 0, 1.7, 'drill'); // solid only while it is running
    box(-10, -3.6, -0.3, 0.7, 0, 1.15, 'counter'); box(3.6, 10, -0.3, 0.7, 0, 1.15, 'counter');
    for (const px of [-7, 7]) for (const pz of [4]) box(px - 0.45, px + 0.45, pz - 0.45, pz + 0.45, 0, C, 'pillar');
    for (const px of [-9, -4.5, 4.5, 9]) prop('bollard', px, 13);
    prop('planter', -7, 11); prop('planter', 7, 11);
  }
  // --- hideout
  {
    const h = HIDEOUT, w = h.wall, H = h.height;
    const W = (x0: number, x1: number, z0: number, z1: number, y0 = 0, y1 = H) => box(x0, x1, z0, z1, y0, y1, 'hideout');
    W(h.x0, h.x0 + w, h.z0, h.gate.z0); W(h.x0, h.x0 + w, h.gate.z1, h.z1); W(h.x0, h.x0 + w, h.gate.z0, h.gate.z1, h.gate.height);
    W(h.x1 - w, h.x1, h.z0, h.z1); W(h.x0, h.x1, h.z0, h.z0 + w); W(h.x0, h.x1, h.z1 - w, h.z1);
    W(h.x0, h.x1, h.z0, h.z1, h.ceiling, H);
    prop('crate', 104, 88); prop('crate', 104, 89.6); prop('crate', 102.6, 104.4); prop('dumpster', 107.8, 93, Math.PI / 2);
    // getaway cars wait on the road west of the garage, pointing north
    vehicles.push({ type: 'van', x: 68.6, z: 92, yaw: 0, color: 3 }, { type: 'sport', x: 68.6, z: 100, yaw: 0, color: 0 }, { type: 'sedan', x: 75.4, z: 84, yaw: Math.PI, color: 5 });
  }

  // --- street furniture, two lamps per block side
  const edge = BLOCK / 2 - 0.7;
  for (const b of blocks) {
    const r = rng(5000 + b.i * 13 + b.j * 71);
    for (const s of [-8.5, 8.5]) {
      if (!(b.kind === 'hideout' && s > 0)) prop('lamp', b.x - edge, b.z + s, Math.PI / 2);
      prop('lamp', b.x + edge, b.z + s, -Math.PI / 2);
    }
    prop('lamp', b.x, b.z - edge, 0);
    prop('lamp', b.x + (b.kind === 'bank' ? 12 : 0), b.z + edge, Math.PI);
    if (r() < 0.6) prop('hydrant', b.x + edge, b.z - 13);
    if (r() < 0.7) prop('bin', b.x - edge + 0.2, b.z + 12.5);
    if (r() < 0.3 && b.kind === 'towers') prop('busstop', b.x + 6, b.z + edge - 0.6, 0);
    if (r() < 0.3 && b.kind === 'towers') prop('newsstand', b.x - 7, b.z - edge + 1, 0);
    if (r() < 0.5) prop('tree', b.x - edge + 0.3, b.z - 3.5);
    if (r() < 0.5) prop('tree', b.x + edge - 0.3, b.z + 3);
  }
  // traffic lights on two opposite corners of each inner junction
  for (const rx of ROADS.slice(1, -1)) for (const rz of ROADS.slice(1, -1)) {
    prop('traffic', rx + ROAD_W / 2 + 0.6, rz + ROAD_W / 2 + 0.6, Math.PI);
    prop('traffic', rx - ROAD_W / 2 - 0.6, rz - ROAD_W / 2 - 0.6, 0);
  }

  // --- parked cars along the kerbs, on the right-hand lane edge
  const pr = rng(77);
  const types: VehicleType[] = ['sedan', 'sedan', 'sport', 'van', 'sedan'];
  for (const rx of ROADS.slice(1, -1)) for (let j = 0; j < BLOCKS; j++) if (pr() < 0.62) {
    const side = pr() < 0.5 ? 1 : -1, z = blockCenter(j) + (pr() - 0.5) * 8, x = rx + side * (ROAD_W / 2 - 1.35);
    if (vehicles.some(v => Math.hypot(v.x - x, v.z - z) < 7)) continue;
    vehicles.push({ type: types[Math.floor(pr() * 5)], x, z, yaw: side > 0 ? 0 : Math.PI, color: Math.floor(pr() * 8) });
  }

  // --- outer limit
  const L = WORLD_HALF;
  box(-L - 4, -L, -L - 4, L + 4, 0, 30, 'limit'); box(L, L + 4, -L - 4, L + 4, 0, 30, 'limit');
  box(-L - 4, L + 4, -L - 4, -L, 0, 30, 'limit'); box(-L - 4, L + 4, L, L + 4, 0, 30, 'limit');

  const piles: Spot[] = [];
  for (const x of [-4.2, -1.8, 1.8, 4.2]) for (const z of [-12, -9.4]) piles.push({ x, z, yaw: 0 });

  for (const p of piles) box(p.x - 0.65, p.x + 0.65, p.z - 0.45, p.z + 0.45, 0, 0.9, 'pile');

  const spawns = {
    robbers: [0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ x: 87 + (k % 4) * 1.6, z: 94 + Math.floor(k / 4) * 3, yaw: Math.PI / 2 })),
    cops: [0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ x: -96 + (k % 4 - 1.5) * 2.4, z: -90.8 + 13 + Math.floor(k / 4) * 1.6, yaw: 0 })),
  };
  return { blocks, buildings, props, boxes, vehicles, shops, piles, pileCash: PILE_CASH, spawns };
}

export const MAP = build();

const HB = BLOCK / 2;
/** Kerb height for sidewalks and blocks, 0 on asphalt. */
export function groundHeight(x: number, z: number) {
  const fx = Math.abs(((x + PITCH / 2 + PITCH * 10) % PITCH) - PITCH / 2), fz = Math.abs(((z + PITCH / 2 + PITCH * 10) % PITCH) - PITCH / 2);
  return fx < HB && fz < HB && Math.abs(x) < 113 && Math.abs(z) < 113 ? CURB : 0;
}
export const inRect = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
