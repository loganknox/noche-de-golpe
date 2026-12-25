import { expect, test } from 'vitest';
import { MAP, BANK, HIDEOUT, groundHeight, inRect } from '../shared/map.ts';
import { Colliders, stepPlayer, stepVehicle, rayVehicle, aimRig, lookDir } from '../shared/physics.ts';
import { VEHICLES } from '../shared/constants.ts';
import type { InputCmd } from '../shared/types.ts';

const cmd = (o: Partial<InputCmd> = {}): InputCmd => ({ seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, b: 0, ...o });
const mods = { load: 0, downed: false, frozen: false };
const at = (x: number, z: number) => ({ x, y: groundHeight(x, z), z, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true });

test('nothing spawns inside a collider', () => {
  const col = new Colliders();
  for (const s of [...MAP.spawns.cops, ...MAP.spawns.robbers, ...MAP.shops, BANK.drill]) {
    const p = at(s.x, s.z); stepPlayer(p, cmd(), col, mods);
    expect(Math.hypot(p.x - s.x, p.z - s.z), JSON.stringify(s)).toBeLessThan(0.01);
  }
  for (const v of MAP.vehicles) {
    const d = { x: v.x, z: v.z, yaw: v.yaw, vx: 0, vz: 0, steer: 0 }; stepVehicle(d, v.type, null, col);
    expect(Math.hypot(d.x - v.x, d.z - v.z), JSON.stringify(v)).toBeLessThan(0.01);
  }
  for (let i = 0; i < MAP.vehicles.length; i++) for (let j = 0; j < i; j++)
    expect(Math.hypot(MAP.vehicles[i].x - MAP.vehicles[j].x, MAP.vehicles[i].z - MAP.vehicles[j].z)).toBeGreaterThan(2.2);
});
test('the bank can be entered and the vault stops you until it opens', () => {
  const col = new Colliders(), p = at(0, 14);
  for (let i = 0; i < 400; i++) stepPlayer(p, cmd({ mz: 1 }), col, mods);
  expect(p.z).toBeCloseTo(BANK.vault.z1 + 0.5 + 0.38, 1);
  col.vaultOpen = true;
  for (let i = 0; i < 200; i++) stepPlayer(p, cmd({ mz: 1 }), col, mods);
  expect(p.z).toBeLessThan(-12);
});
test('a car can drive from the road into the hideout deposit area', () => {
  const col = new Colliders(), v = { x: 74, z: 96, yaw: -Math.PI / 2, vx: 0, vz: 0, steer: 0 };
  let inside = false;
  for (let i = 0; i < 300; i++) { stepVehicle(v, 'van', cmd({ mz: 0.4 }), col); inside ||= inRect(HIDEOUT.deposit, v.x, v.z); }
  expect(inside).toBe(true);
});
test('cars reach a sane top speed, steer right with mx=1 and stop at walls', () => {
  const col = new Colliders([]), v = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0 };
  for (let i = 0; i < 600; i++) stepVehicle(v, 'sport', cmd({ mz: 1 }), col);
  const top = Math.hypot(v.vx, v.vz);
  expect(top).toBeGreaterThan(30); expect(top).toBeLessThanOrEqual(VEHICLES.sport.max);
  const x = v.x; for (let i = 0; i < 60; i++) stepVehicle(v, 'sport', cmd({ mz: 1, mx: 1 }), col);
  expect(v.x).toBeGreaterThan(x);
  const w = { x: 0, z: 14, yaw: 0, vx: 0, vz: -20, steer: 0 }; // into the bank facade, off the door
  w.x = 8; const real = new Colliders(MAP.boxes.filter(b => b.tag === 'bank')); let hit = 0;
  for (let i = 0; i < 120; i++) hit = Math.max(hit, stepVehicle(w, 'sedan', null, real));
  expect(hit).toBeGreaterThan(10); expect(w.z).toBeGreaterThan(BANK.z1);
});
test('strafe right, rays and vehicle hits agree on handedness', () => {
  const col = new Colliders([]), p = at(0, 0);
  for (let i = 0; i < 30; i++) stepPlayer(p, cmd({ mx: 1 }), col, mods);
  expect(p.x).toBeGreaterThan(1);
  expect(aimRig({ x: 0, y: 0, z: 0 }, 0, 0).pivot[0]).toBeGreaterThan(0);
  const t = rayVehicle([0, 1, 10], lookDir(0, 0), { x: 0, z: 0, yaw: Math.PI / 2, type: 'sedan' });
  expect(t).toBeCloseTo(10 - 0.95, 1);
  expect(new Colliders().raycast([8, 1, 30], [0, 0, -1], 100)).toBeCloseTo(30 - 9, 0);
});
