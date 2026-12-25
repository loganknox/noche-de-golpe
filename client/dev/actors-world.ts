// Actors inside the real city and pipeline, advanced to an exact moment and frozen, so shots repeat.
// ?s=street|chase|boom|shoot|crash|skid|cash|glass|dust|drill|vault|shop|market|bags|burn|perf &t=seconds &x,y,z,yaw,pitch (degrees) &q= &live &team=
import * as THREE from 'three';
import { createWorld } from '../src/world/index.ts';
import { createPipeline } from '../src/world/pipeline.ts';
import { createActors } from '../src/actors/index.ts';
import type { Car, CarPose, Character, CharacterPose, Quality } from '../src/contracts.ts';
import { MAP, groundHeight } from '../../shared/map.ts';
import type { RoundSnap, Team } from '../../shared/types.ts';

const w = window as unknown as Record<string, unknown>, P = new URLSearchParams(location.search), num = (k: string, d: number) => Number(P.get(k) ?? d), D = Math.PI / 180, q = (P.get('q') ?? 'high') as Quality, s = P.get('s') ?? 'street', T = num('t', 1.2), team = (P.get('team') ?? 'robbers') as Team;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); renderer.setSize(innerWidth, innerHeight, false); document.body.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(num('fov', 55), innerWidth / innerHeight, 0.1, 700); camera.rotation.order = 'YXZ';
const world = createWorld({ scene, renderer, camera, quality: q }), t0 = performance.now(), actors = createActors(scene, q), t1 = performance.now(), focus = new THREE.Vector3();
const round: RoundSnap = { n: 1, phase: 'live', time: 300, delivered: 0, goal: 400000, drill: { placed: false, progress: 0 }, vaultOpen: false, piles: MAP.piles.map(() => MAP.pileCash), shops: MAP.shops.map(o => o.cash), alarm: false, bags: [], winner: null };
type Tick = (t: number, dt: number) => void; const ticks: Tick[] = []; let time = 0;
const cp = (o: Partial<CharacterPose>): CharacterPose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, grounded: true, life: 'alive', aiming: false, firing: false, sprinting: false, interacting: false, reloading: false, weapon: 'smg', hasBag: false, seated: false, visible: true, ...o });
const kp = (o: Partial<CarPose>): CarPose => ({ x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, throttle: 0, brake: false, siren: false, driven: false, hp01: 1, ...o });
function man(tm: Team, v: number, o: Partial<CharacterPose>, f?: (p: CharacterPose, t: number) => void, local = false): Character { const c = actors.character(tm, v, local), p = cp(o); ticks.push((t, dt) => { p.x += p.vx * dt; p.z += p.vz * dt; if (o.y === undefined && !p.seated) p.y = groundHeight(p.x, p.z); f?.(p, t); c.update(dt, p); }); return c; }
function car(type: 'sedan' | 'sport' | 'van' | 'police', color: number, o: Partial<CarPose>, crew = 0, f?: (p: CarPose, t: number, dt: number) => void): Car {
  const c = actors.car(type, color), p = kp(o), men = Array.from({ length: crew }, (_, i) => actors.character(type === 'police' ? 'cops' : 'robbers', i + color, false)), at = new THREE.Vector3();
  ticks.push((t, dt) => { p.x += p.vx * dt; p.z += p.vz * dt; p.y = groundHeight(p.x, p.z); f?.(p, t, dt); c.update(dt, p); men.forEach((m, i) => { c.seatPosition(i, at); m.update(dt, cp({ x: at.x, y: at.y, z: at.z, yaw: p.yaw, vx: p.vx, vz: p.vz, seated: true })); }); }); return c;
}
const once = (at: number, f: () => void) => { let done = false; ticks.push(t => { if (!done && t >= at) { done = true; f(); } }); };
const park = () => { for (const v of MAP.vehicles) car(v.type, [0xb3121d, 0x12315f, 0xd9d9d4, 0x1a1a1d, 0xe08a12, 0x0f5c4a, 0x6b6f78, 0x5a1f6e][v.color % 8], { x: v.x, z: v.z, yaw: v.yaw }); };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
let cam = [24, 1.9, 40, 0, 0];
if (s === 'street' || s === 'perf') { park(); cam = [24.5, 1.9, 33, 12, -3]; for (let i = 0; i < 8; i++) man(i % 2 ? 'cops' : 'robbers', i, { x: 19 + (i % 4) * 2.2, z: 26 - Math.floor(i / 4) * 4, yaw: Math.PI + (i - 3) * 0.2, vz: i < 4 ? 0 : 1.2, aiming: i === 2, hasBag: i % 3 === 0, weapon: (['smg', 'pistol', 'shotgun'] as const)[i % 3] }, undefined, i === 0); }
if (s === 'chase') { cam = [20.4, 1.5, 36, -14, 0]; const f = { vz: 14, yaw: Math.PI, driven: true, throttle: 1 }; car('sport', 0xb3121d, { ...f, x: 22, z: 26 - 14 * T }, 2, (p, t) => { p.brake = P.has('brake') && t > T - 0.4; }); car('police', 0, { ...f, x: 25.4, z: 17 - 14 * T, siren: true }, 2); car('police', 1, { ...f, x: 21.5, z: 9 - 14 * T, siren: true }, 1); }
if (s === 'boom') { cam = [24, 2.2, 34, 0, 2]; const c = car('sedan', 0x6b6f78, { x: 24, z: 16, yaw: 0.6 }, 0, (p, t) => { p.hp01 = t > 0.5 ? 0 : 0.1; }); void c; once(0.5, () => actors.fx.explosion(V(24, 0.6, 16))); }
if (s === 'shoot') { cam = [21.6, 1.75, 27.5, -12, 0]; const wp = (P.get('w') ?? 'smg') as 'smg', a = man('robbers', num('v', 0), { x: 22.2, z: 24, yaw: 0, aiming: true, weapon: wp }), b = man('cops', 1, { x: 26, z: 11, yaw: Math.PI, aiming: true, weapon: 'smg' }), m = V(0, 0, 0); for (let i = 0; i < 6; i++) once(T - 0.02 - i * 0.09, () => { const wide = wp === ('shotgun' as string); actors.fx.shot(wp, a.muzzle(m), wide ? Array.from({ length: 9 }, () => V(24 + Math.random() * 1.6, 0.6 + Math.random() * 1.6, 9)) : [V(24.6 + i * 0.2, i % 2 ? 0 : 1.1, 8 + i)], wide ? Array(9).fill(1) : [i % 3 ? 1 : 3]); a.recoil(); }); for (let i = 0; i < 3; i++) once(T - 0.01 - i * 0.1, () => { actors.fx.shot('smg', b.muzzle(m), [V(17.05, 1 + i * 0.3, 22 + i)], [1]); b.recoil(); }); }
if (s === 'crash') { cam = [27, 1.7, 26, 20, -4]; car('sedan', 0xe08a12, { x: 24, z: 16, yaw: 0.7, driven: true, hp01: 0.35 }, 1); once(1, () => actors.fx.crash(V(24.8, 0.7, 18), 14)); }
if (s === 'skid') { cam = [28.5, 2.6, 30, 28, -8]; car('sport', 0xe08a12, { driven: true, throttle: 1 }, 1, (p, t, dt) => { const r = 6.5, a = -1.2 + t * 1.15; const x = 24 + Math.cos(a) * r - 2, z = 14 + Math.sin(a) * r; p.vx = (x - p.x) / dt; p.vz = (z - p.z) / dt; p.x = x; p.z = z; p.vx = -Math.sin(a) * r * 1.15; p.vz = Math.cos(a) * r * 1.15; p.yaw = -a + Math.PI + 0.55; p.steer = -0.9; actors.fx.skid(V(x + Math.sin(p.yaw) * 1.4, 0.02, z + Math.cos(p.yaw) * 1.4), p.yaw, 0.9); }); }
if (s === 'cash') { cam = [92, 1.8, 101, 8, -4]; man('robbers', 1, { x: 91.6, z: 96, yaw: 2.6, hasBag: false }); once(0.4, () => actors.fx.cash(V(91.6, 0.5, 96), 160000)); }
if (s === 'glass' || s === 'shop' || s === 'market') { const o = MAP.shops[s === 'market' ? 1 : 0]; cam = [o.x + 2.6, 1.75, o.z + 4.2, 24, -7]; man('robbers', 5, { x: o.x, z: o.z + 0.1, yaw: 0, interacting: s === 'glass' }); if (s === 'glass') once(0.5, () => { actors.fx.glass(V(o.x, 1.3, o.z - 1)); round.shops[0] = 38000; }); }
if (s === 'dust') { cam = [3, 1.8, 3.5, 24, 0]; once(0.4, () => { actors.fx.dust(V(0, 0.3, -3.6)); round.vaultOpen = true; }); }
if (s === 'drill') { cam = [2.4, 1.8, 0.9, 32, -8]; round.drill = { placed: true, progress: 0.45 }; man('robbers', 3, { x: -1.5, z: -1.6, yaw: 0.5, weapon: 'shotgun' }); }
if (s === 'vault') { cam = [0.2, 1.8, -5.4, -6, -9]; round.vaultOpen = true; round.piles = [50000, 50000, 31000, 12000, 50000, 44000, 3000, 50000]; man('robbers', 2, { x: 1.7, z: -8.2, yaw: 0, interacting: true, hasBag: true }); }
if (s === 'bags') { cam = [24, 1.8, 30, 0, -7]; round.bags = [[22.8, 24], [25.6, 22], [24, 17]].map(([x, z], i) => ({ id: i + 1, x, y: 0, z, amount: 60000 })); man('cops', 3, { x: 21.5, z: 21, yaw: 3.6 }); man('robbers', 7, { x: 26.8, z: 19, yaw: 2.6, hasBag: true }); }
if (s === 'burn') { cam = [24.5, 1.9, 27, 6, -4]; car('sedan', 0x12315f, { x: 20.6, z: 17, yaw: 2.6, hp01: 0.3, driven: true }); car('sport', 0xd9d9d4, { x: 24.3, z: 16, yaw: 2.9, hp01: 0.1, driven: true }); car('van', 0xd9d9d4, { x: 28.4, z: 13, yaw: 3.5, hp01: 0 }); }
const c = ['x', 'y', 'z', 'yaw', 'pitch'].map((k, i) => num(k, cam[i])); camera.position.set(c[0], c[1], c[2]); camera.rotation.set(c[4] * D, c[3] * D, 0); camera.updateMatrixWorld();
const pipeline = createPipeline({ scene, renderer, camera, quality: q }); pipeline.setSize(innerWidth, innerHeight, 1);
function step(dt: number) { time += dt; for (const f of ticks) f(time, dt); if (!P.has('noprops')) actors.updateProps(dt, time, round, team); actors.update(dt, camera); focus.set(c[0] - Math.sin(c[3] * D) * 5, 0, c[2] - Math.cos(c[3] * D) * 5); world.update(dt, time, focus, round); }
for (; time < T - 1e-6;) step(1 / 60);
const hud = document.getElementById('t')!; let n = 0, last = performance.now(), cpu = 0; const live = P.has('live') || s === 'perf';
renderer.setAnimationLoop(() => { const a = performance.now(); step(live ? 1 / 60 : 1e-6); world.prepass(); pipeline.render(live ? 1 / 60 : 1e-6); cpu += performance.now() - a; if (++n % 60 === 0) { const now = performance.now(); w.__stats = { fps: Math.round(60000 / (now - last)), cpu: +(cpu / 60).toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, programs: renderer.info.programs?.length, create: Math.round(t1 - t0) }; hud.textContent = P.has('hud') || s === 'perf' ? JSON.stringify(w.__stats) : ''; last = now; cpu = 0; } w.__ready = n > 3; });
/** Milliseconds of CPU and GPU for one whole frame, measured back to back. */
const gl = renderer.getContext(), px = new Uint8Array(4); w.__bench = (k = 60) => { const a = performance.now(); for (let i = 0; i < k; i++) { step(1 / 60); world.prepass(); pipeline.render(1 / 60); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return +((performance.now() - a) / k).toFixed(2); };
/** Switches quality while running; returns the light count, which must not change. */
w.__quality = (n: Quality) => { actors.setQuality(n); world.setQuality(n); pipeline.setQuality(n); step(1 / 60); let k = 0; scene.traverse(o => { if ((o as THREE.Light).isLight) k++; }); return k; };
