// The trailer's shots. Times are seconds of game time after the pre-roll.
import { BTN } from '../../shared/types.ts';
import { damageVehicle, enter } from '../../server/vehicles.ts';
import type { Puppet, Stage } from './sim.ts';

type V3 = [number, number, number];
interface Ctx { stage: Stage; cars: Map<number, { drawn: any; y: number }>; bodies: Map<number, { drawn: any }> }
export interface Shot { len: number; slow?: number; pre?: number; team?: 'robbers' | 'cops'; stage(s: Stage): void; camera(t: number, c: Ctx): { from: V3; to: V3; fov?: number; shake?: number; roll?: number }; /** plays as the local player, with the interface on screen */ play?(t: number, G: any, s: Stage): void }
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const ease = (k: number) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
/** a point fixed to a moving car: right, up, forward */
const rel = (v: any, r: number, u: number, f: number): V3 => { const s = Math.sin(v.yaw), c = Math.cos(v.yaw); return [v.x + r * c - f * s, u, v.z - r * s - f * c]; };
const PI = Math.PI, E = PI * 1.5, Wst = PI / 2, S = PI, N = 0; // where a car or person points
let A: any, B: any, C: any, D: any;

export const SHOTS: Record<string, Shot> = {
  city: { len: 5, stage(s) { s.clear(16, 32, -30, 110);
      A = s.car('van', 27.6, 74, N, 3, [s.robber(0, 0, 60)], 9); s.cast[0].v = 11; s.cast[0].go([27.6, -60]);
      B = s.car('sport', 27.6, 86, N, 3, [s.robber(1, 0, 62)], 9); s.cast[1].v = 11; s.cast[1].go([27.6, -60]); },
    camera: t => ({ from: mix([24, 34, 118], [24, 15, 74], ease(t / 5.5)), to: mix([12, 12, 0], [4, 7, 0], ease(t / 5)), fov: 40 }) },
  convoy: { len: 4, stage(s) { s.clear(-34, -14, -60, 110);
      A = s.car('van', -20.4, 90, N, 3, [s.robber(0, 0, 60), s.robber(3, 0, 60)], 14); s.cast[0].v = 14; s.cast[0].go([-20.4, -90]);
      B = s.car('sport', -20.4, 99.5, N, 3, [s.robber(1, 0, 62), s.robber(5, 0, 62)], 14); s.cast[2].v = 14; s.cast[2].go([-20.4, -90]); },
    camera: (t, c) => { const v = c.cars.get(A.id)!.drawn; return { from: rel(v, -2.9 + t * 0.35, 0.55 + t * 0.12, 6.4 - t * 0.9), to: rel(v, 0.2, 1.05, 0), fov: 36, shake: 0.35 }; } },
  crew: { len: 5, slow: 0.55, stage(s) { s.clear(-20, 20, 16, 32); s.car('van', 1.5, 30.2, E, 3);
      const w = ['shotgun', 'smg', 'pistol', 'smg'] as const; [0, 3, 5, 1].forEach((v, i) => { const p = s.robber(v, -2.6 + i * 1.75, 27.2 + (i % 2) * 0.8, N, w[i]); p.run = false; p.p.bag = 1; p.go([-1.8 + i * 1.2, 4]); }); },
    camera: (t, c) => { const z = Math.min(...[...c.bodies.values()].filter(b => b.drawn.z < 60).map(b => b.drawn.z)); return { from: [-0.7 + t * 0.4, 0.5, z - 5.6 + t * 0.3], to: [0, 1.3, z], fov: 44, shake: 0.2 }; } },
  drill: { len: 3.5, pre: 1.6, stage(s) { s.g.round.drill = { placed: true, progress: 0.62 }; s.g.round.alarm = true; const r = s.robber(3, 1.25, -2.6, 1.0, 'smg'); r.b = BTN.AIM; r.yaw = 2.7; const q = s.robber(0, -1.5, -1.4, 2.6, 'shotgun'); q.yaw = PI + 0.3; q.b = BTN.AIM; },
    camera: t => ({ from: mix([-1.75, 1.25, -3.0], [-1.25, 1.45, -2.5], t / 3.5), to: [0.05, 1.27, -4.0], fov: 38, shake: 0.5 }) },
  vault: { len: 4, pre: 1.2, stage(s) { s.g.round.drill = { placed: true, progress: 0.9999 - 1.75 / 35 }; s.g.round.alarm = true;
      const a = s.robber(0, -1.7, 2.6, N, 'shotgun'), b = s.robber(3, 1.6, 2.2, N, 'smg'), d = s.robber(5, 0.4, 4.0, N, 'pistol'); s.at(2.7, () => { a.go([-0.6, -2], [-0.8, -9]); b.go([0.6, -2], [1.6, -8]); d.go([0, -1], [0, -9]); }); },
    camera: t => ({ from: mix([0.6, 1.5, 7.4], [0.1, 1.15, 5.0], ease(t / 4)), to: [0, 1.7, -4.5], fov: 44 }) },
  cash: { len: 3.4, pre: 1.6, stage(s) { s.g.round.vaultOpen = true; s.g.col.vaultOpen = true; s.g.round.alarm = true; s.g.round.drill = { placed: true, progress: 1 };
      const at: [number, number, number][] = [[0, -1.8, -8.4], [3, 1.8, -8.4], [5, 0.2, -10.6]]; for (const [v, x, z] of at) { const p = s.robber(v, x, z, N, 'smg'); p.b = BTN.INTERACT; p.yaw = v === 3 ? 0.2 : 0; } },
    camera: t => ({ from: mix([3.6, 1.5, -5.6], [2.2, 1.3, -6.0], t / 3.4), to: mix([-1.2, 0.9, -9.6], [-0.4, 0.95, -9.6], t / 3.4), fov: 48 }) },
  smash: { len: 3, pre: 1.9, slow: 0.7, stage(s) { const p = s.robber(5, 48, -36, N, 'shotgun'); p.b = BTN.INTERACT; const q = s.robber(1, 50.6, -34.6, PI, 'smg'); q.b = BTN.AIM; q.yaw = PI + 0.4; },
    camera: t => ({ from: mix([44.9, 1.25, -33.6], [45.7, 1.35, -34.2], t / 2), to: [48.4, 1.35, -38], fov: 42 }) },
  sirens: { len: 4, team: 'cops', pre: 0.6, stage(s) { s.g.round.alarm = true; s.clear(-90, 40, 15, 33); for (const [i, z] of [27.6, 21.6, 27.6].entries()) { const c = [s.cop(i, 0, 40), s.cop(i + 3, 0, 40)], v = s.car('police', -62 - i * 9, z, E, undefined, c, 21); v.siren = true; c[0].v = 22; c[0].go([-40, z], [60, z]); if (i === 1) A = v; } },
    camera: t => ({ from: [-7.5, 0.42, 24.6], to: [-40, 1.3, 24.6], fov: 34, shake: Math.max(0, 2 - Math.abs(t - 2) * 2) }) },
  shootout: { len: 4, pre: 1.0, stage(s) { gunfight(s); }, camera: t => ({ from: mix([-9.6, 1.15, 16.6], [-7.4, 1.25, 16.2], t / 4), to: [3, 1.3, 15.6], fov: 58, shake: 0.6 }) },
  copside: { len: 3.4, team: 'cops', pre: 1.0, stage(s) { gunfight(s); }, camera: t => ({ from: mix([9.6, 1.75, 26.8], [7.4, 1.7, 26.2], t / 3.4), to: [-0.6, 1.35, 9.5], fov: 40, shake: 0.6 }) },
  shotgun: { len: 2.6, slow: 0.45, pre: 0.95, stage(s) { s.clear(-20, 20, 15, 33); s.g.round.alarm = true; const p = s.robber(0, 0.4, 11.8, PI, 'shotgun'); p.aimAt({ x: 7, z: 22, y: 1.2 }); p.b = BTN.AIM | BTN.FIRE; const v = s.car('police', 7, 22, 1.1); v.siren = true; s.robber(3, -1.6, 11.2, PI, 'smg').aimAt({ x: 7, z: 22, y: 1.1 }).b = BTN.AIM | BTN.FIRE; },
    camera: t => ({ from: mix([3.1, 1.25, 14.2], [2.8, 1.35, 14.0], t), to: [0.2, 1.38, 11.7], fov: 36, shake: 0.8 }) },
  smg: { len: 3, pre: 0.8, stage(s) { s.clear(-34, 34, 15, 33); s.g.round.alarm = true; const c = s.cop(2, 16, 24, Wst, 'smg'); s.car('police', 15, 22.4, 0.5).siren = true; const p = s.robber(3, -8, 20.6, E, 'smg'); p.p.bag = 60000; p.aimAt(c).go([0, 21.4], [8, 21.4]).b = BTN.AIM | BTN.FIRE; c.aimAt(p).b = BTN.AIM | BTN.FIRE; },
    camera: (t, c) => { const b = [...c.bodies.values()].find(o => o.drawn.variant === 3 && o.drawn.team === 'robbers')!.drawn; return { from: [b.x + 2.5, 0.95, b.z + 2.3 - t * 0.3], to: [b.x, 1.3, b.z], fov: 42, shake: 0.9 }; } },
  chase: { len: 5, pre: 2.4, stage(s) { chase(s, 'van', 17); }, camera: (t, c) => { const v = c.cars.get(A.id)!.drawn; return { from: rel(v, 1.9 - t * 0.6, 1.25, 7.2), to: rel(v, 0, 1.1, -7), fov: 46, shake: 0.7 }; } },
  chase2: { len: 5, pre: 2.4, team: 'cops', stage(s) { chase(s, 'sport', 24); }, camera: (t, c) => { const v = c.cars.get(B.id)!.drawn; return { from: rel(v, -2.3, 0.75, -4.6 + t * 0.4), to: rel(v, 0.6, 1.0, 12), fov: 58, shake: 1.1 }; } },
  drift: { len: 4, pre: 1.1, stage(s) { s.g.round.alarm = true; s.clear(-6, 60, 8, 90); const r = s.robber(1, 0, 60); A = s.car('sport', 27.6, 78, N, 0, [r], 24); r.v = 26; r.go([27.6, 38], [16, 21], [-60, 20.4]);
      for (const i of [0, 1]) { const p = s.cop(i, 0, 60), v = s.car('police', 27.6 - i * 6, 94 + i * 8, N, undefined, [p], 24); v.siren = true; p.v = 23; p.go([27.6 - i * 5, 38], [16, 21], [-60, 21 + i * 4]); } },
    camera: (t, c) => { const v = c.cars.get(A.id)!.drawn; return { from: [17.2, 0.6, 27.2], to: [v.x, 0.8, v.z], fov: 44, shake: 0.5 }; } },
  boom: { len: 4, slow: 0.42, pre: 1.0, stage(s) { gunfight(s); s.at(1.35, () => { s.doomed.add(C.id); damageVehicle(s.g, C, 9999, s.cast[0].p.id); }); }, camera: t => ({ from: mix([-3.8, 0.75, 14.4], [-3.0, 0.9, 13.8], t / 1.7), to: [5.4, 1.7, 22], fov: 42, shake: 0.4 }) },
  top: { len: 5, pre: 1.6, stage(s) { chase(s, 'van', 18); }, camera: (t, c) => { const v = c.cars.get(A.id)!.drawn; return { from: [v.x + 6, 25 - t, v.z + 15 - t * 2], to: [v.x - 1, 0, v.z - 2], fov: 46, roll: 0.1 - t * 0.03 }; } },
  arrest: { len: 3.4, team: 'cops', pre: 1.0, stage(s) { s.g.round.alarm = true; s.clear(-20, 20, 15, 33); s.car('police', 4.2, 21.6, 0.9).siren = true; const r = s.robber(5, -0.4, 17.6, 1.2); r.tough = false; r.p.life = 'downed'; r.p.wakeAt = 1e9; r.p.hp = 0; const c = s.cop(4, 0.6, 18.4, 0.8, 'pistol'); c.yaw = 0.8; c.b = BTN.INTERACT; const d = s.cop(0, 2.4, 17.0, Wst, 'shotgun'); d.aimAt(r).b = BTN.AIM; },
    camera: t => ({ from: mix([-3.7, 0.8, 19.6], [-3.1, 0.9, 19.3], t / 3), to: [0.8, 0.95, 18], fov: 42 }) },
  loot: { len: 3.6, pre: 1.4, stage(s) { for (const [i, v] of [0, 3, 5].entries()) { const p = s.robber(v, 92.6 + i * 2.2, 96.4 + (i % 2) * 1.2, Wst, 'smg'); p.p.bag = 100000; s.at(1.7 + i * 0.35, () => { p.b = BTN.INTERACT; }); p.yaw = 1.9 - i * 0.25; } s.car('van', 100, 94, 1.2, 3); },
    camera: t => ({ from: mix([88.6, 1.15, 98.6], [89.6, 1.25, 97.6], t / 3.6), to: [95, 1.2, 96.6], fov: 46 }) },
  hero: { len: 7, slow: 0.6, pre: 2, stage(s) { s.g.round.alarm = true; s.clear(-34, 34, 15, 33);
      const w = ['smg', 'shotgun', 'pistol', 'smg'] as const; [[0, -1.0, 13.6], [3, 1.0, 13.3], [5, 2.9, 14.4], [1, -3.0, 14.5]].forEach(([v, x, z], i) => { const p = s.robber(v, x, z, PI, w[i]); p.p.bag = 80000; p.yaw = PI + [0.12, -0.12, -0.35, 0.35][i]; if (i !== 2) p.b = BTN.AIM; p.pitch = -0.12; });
      s.car('police', 8.6, 25, 0.7).siren = true; s.car('police', -8.6, 25, -0.7).siren = true; },
    camera: t => ({ from: mix([0, 0.62, 19.4], [0, 0.7, 17.9], ease(t / 4.5)), to: [0, 2.2, 11], fov: 54 }) },
  hud1: { len: 4.5, pre: 0.6, stage(s) { gunfight(s, true); }, camera: () => ({ from: [0, 2, 0], to: [0, 0, 0] }),
    play(t, G, s) { const w = s.watcher; if (t < 0) return; const foe = t < 1.7 ? s.cast[3].p : t < 3 ? s.cast[4].p : s.cast[5].p; aim(G, w, foe); key('KeyD', t > 0.4 && t < 1.1); key('KeyA', t > 2.2 && t < 3.2); mouse(2, true); mouse(0, t > 0.5); w.hp = Math.max(w.hp, 40); } },
  hud2: { len: 5, pre: 1.8, stage(s) { chase(s, 'sport', 22, true); }, camera: () => ({ from: [0, 2, 0], to: [0, 0, 0] }),
    play(_t, G, s) { const v = s.g.vehicle(s.watcher.veh); if (!v) return; const e = Math.atan2(Math.sin(Wst - v.yaw), Math.cos(Wst - v.yaw)) + (21.4 - v.z) * 0.05; key('KeyW', Math.hypot(v.vx, v.vz) < 23); key('KeyA', e > 0.03); key('KeyD', e < -0.03); void G; } },
};

const key = (code: string, down: boolean) => { dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code })); };
const held: Record<number, boolean> = {};
const mouse = (button: number, down: boolean) => { if (!!held[button] === down) return; held[button] = down; const c = (window as any).__game.canvas; c.dispatchEvent(new MouseEvent(down ? 'mousedown' : 'mouseup', { button, bubbles: true })); };
function aim(G: any, w: any, foe: any) { const dx = foe.x - w.x, dz = foe.z - w.z, d = Math.hypot(dx, dz), y = Math.atan2(-dx, -dz) + 0.55 / d, e = Math.atan2(Math.sin(y - G.input.yaw), Math.cos(y - G.input.yaw)); G.input.yaw += e * 0.1; G.input.pitch += (Math.atan2(foe.y + 1.2 - w.y - 1.62, d) - G.input.pitch) * 0.1; }

/** robbers at the bank steps against a police line in the street */
function gunfight(s: Stage, me = false) {
  s.g.round.alarm = true; s.g.round.vaultOpen = true; s.g.col.vaultOpen = true; s.g.round.drill = { placed: true, progress: 1 }; s.g.round.delivered = 150000; s.clear(-34, 34, 15, 33);
  const r = [s.robber(0, -2.2, 11.6, PI, 'shotgun'), s.robber(3, 1.2, 12.2, PI, 'smg'), s.robber(5, 3.4, 10.8, PI, 'pistol')]; for (const p of r) p.p.bag = 50000;
  C = s.car('police', 6.4, 22.4, 0.95); C.siren = true; D = s.car('police', -5.4, 23.2, -1.05); D.siren = true;
  const c = [s.cop(0, 7.6, 24.9, 0.3, 'pistol'), s.cop(2, -4.4, 25.8, 0, 'smg'), s.cop(4, 1.2, 25.6, 0, 'shotgun')];
  r[0].aimAt(c[2]); r[1].aimAt(c[0]).go([-0.6, 13.6], [2.2, 13.4]); r[2].aimAt(c[0]); c[0].aimAt(r[1]); c[1].aimAt(r[0]).go([-2.4, 26], [-5, 26]); c[2].aimAt(r[1]);
  for (const p of [...r, ...c]) p.b = BTN.AIM | BTN.FIRE;
  if (me) { r[1].go(); s.at(0.01, () => { const w = s.watcher; w.x = -4.6; w.z = 12.6; w.y = 0.14; w.yaw = PI; w.weapon = 'smg'; w.bag = 70000; w.vx = w.vz = 0; w.variant = 1; }); }
}
/** a getaway along the bank's street, heading west, with two patrol cars behind */
function chase(s: Stage, type: 'van' | 'sport', v: number, me = false) {
  s.g.round.alarm = true; s.g.round.delivered = 200000; s.clear(-127, 127, 15, 33);
  if (!me) { const d = s.robber(0, 0, 60), g = s.robber(3, 0, 60, 0, 'smg'); d.p.bag = g.p.bag = 90000; A = s.car(type, 104, 20.6, Wst, 3, [d, g], v); d.v = v; d.go([40, 21.6], [10, 20], [-20, 22.4], [-110, 20.6]); g.b = BTN.AIM | BTN.FIRE; }
  else { A = s.car(type, 104, 21, Wst, 3, [], v); s.at(0.01, () => { const w = s.watcher; w.x = A.x; w.z = A.z + 2; w.bag = 100000; w.variant = 1; w.veh = 0; enter(s.g, w, A); }); }
  const cops: Puppet[] = [];
  for (const i of [0, 1]) { const p = s.cop(i * 2, 0, 60), q = s.cop(i * 2 + 1, 0, 60, 0, 'smg'), car = s.car('police', 104 + 8.5 + i * 8.5, 19 + i * 6, Wst, undefined, [p, q], v); car.siren = true; if (!i) B = car; p.v = v + (i ? 0.6 : 0.2); p.go([40, 19 + i * 6], [5, 18.6 + i * 7], [-110, 19 + i * 6]); q.b = BTN.AIM | BTN.FIRE; q.aimAt({ get x() { return A.x; }, get z() { return A.z; }, y: 1 } as any); cops.push(p); }
  if (!me) s.cast[1].aimAt({ get x() { return B.x; }, get z() { return B.z; }, y: 0.9 } as any);
}
