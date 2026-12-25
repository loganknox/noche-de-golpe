// ?cam=street|bank|side|hall|vault|hideout|garage|police|park|aerial|market|jewels|edge|parking|alley  &q=high|medium|low &open=1 &alarm=1 &x,y,z,yaw,pitch &hud=0 &dummy=1
import * as THREE from 'three';
import { createWorld } from '../src/world/index.ts';
import { createPipeline } from '../src/world/pipeline.ts';
import type { Quality } from '../src/contracts.ts';
import { MAP, groundHeight } from '../../shared/map.ts';
import { rayBox } from '../../shared/physics.ts';
import type { RoundSnap } from '../../shared/types.ts';

const w = window as unknown as Record<string, unknown>; w.__ready = false;
const P = new URLSearchParams(location.search), q = (P.get('q') ?? 'high') as Quality, D = Math.PI / 180;
// x, y, z, yaw, pitch (game convention, degrees)
const CAMS: Record<string, number[]> = {
  street: [21.5, 1.9, 33, 28, 4], bank: [4, 2.2, 27, 8, 8], side: [26, 2.4, 14, 60, 6], hall: [3.5, 2.1, 7.6, 18, 2], vault: [0.6, 2, 0.8, 4, 0], room: [3, 2, -6, 40, 0], hideout: [85.4, 2.3, 97.4, -84, 0], garage: [68, 2.2, 101, -62, 5],
  police: [-88, 2.2, -74, 25, 8], park: [36, 2.4, 60, -48, 3], aerial: [70, 62, 100, 38, -30], market: [-36, 2.2, 25, 32, 5], jewels: [56, 2.1, -24, 28, 5], edge: [112, 2.2, 14, -110, 5], parking: [-34, 3, 62, 50, -3], alley: [-88, 2, 41.5, 90, 4], avenue: [24, 2.2, 100, 0, 3], roof: [-10, 34, 60, -20, -18],
};
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const ratio = Math.min(devicePixelRatio, 2) * Number(P.get('scale') ?? 1); renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 700);
const c = CAMS[P.get('cam') ?? 'street'] ?? CAMS.street, n = (k: string, i: number) => Number(P.get(k) ?? c[i]);
let yaw = n('yaw', 3) * D, pitch = n('pitch', 4) * D; camera.position.set(n('x', 0), n('y', 1), n('z', 2)); camera.rotation.order = 'YXZ';

const t0 = performance.now(), world = createWorld({ scene, renderer, camera, quality: q }), t1 = performance.now();
const focus = new THREE.Vector3(); let dummies: THREE.Group | null = null;
if (P.get('dummy') !== '0') { // stand-ins for players and cars, plain materials like the actors module will use
  dummies = new THREE.Group(); const cap = new THREE.CapsuleGeometry(0.28, 1.2, 6, 14).translate(0, 0.9, 0);
  const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  for (const [d, s, col] of [[4.5, -0.7, 0x2a3a5a], [12, 2.5, 0xb06a20], [26, -2, 0x2a3a5a], [48, 1, 0xb06a20]]) { const m = new THREE.Mesh(cap, new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 })); m.position.copy(camera.position).addScaledVector(fwd, d).addScaledVector(right, s); m.position.y = groundHeight(m.position.x, m.position.z); m.castShadow = m.receiveShadow = true; dummies.add(m); }
  for (const v of MAP.vehicles) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.1, 4.5).translate(0, 0.8, 0), new THREE.MeshStandardMaterial({ color: 0x7a1218, roughness: 0.22, metalness: 0.5 })); m.position.set(v.x, 0, v.z); m.rotation.y = v.yaw; m.castShadow = m.receiveShadow = true; dummies.add(m); }
  scene.add(dummies);
}
const pipeline = createPipeline({ scene, renderer, camera, quality: q }), t2 = performance.now();
pipeline.setSize(innerWidth, innerHeight, ratio);
if (P.get('speed')) pipeline.setSpeed(Number(P.get('speed'))); if (P.get('faint')) pipeline.setFaint(Number(P.get('faint')));
const round = { n: 1, phase: 'live', time: 300, delivered: 0, goal: 400000, drill: { placed: false, progress: 0 }, vaultOpen: P.get('open') === '1', piles: [], shops: [], alarm: P.get('alarm') === '1', bags: [], winner: null } as RoundSnap;
const keys = new Set<string>(); addEventListener('keydown', e => keys.add(e.code)); addEventListener('keyup', e => keys.delete(e.code));
canvas.addEventListener('click', () => canvas.requestPointerLock()); addEventListener('mousemove', e => { if (document.pointerLockElement) { yaw -= e.movementX * 0.003; pitch -= e.movementY * 0.003; } });
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); pipeline.setSize(innerWidth, innerHeight, ratio); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
const hud = document.getElementById('i')!; let last = performance.now(), frames = 0, acc = 0, cost = 0;
const gl = renderer.getContext() as WebGL2RenderingContext, px = new Uint8Array(4);
function frame(now: number) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const v = (keys.has('ShiftLeft') ? 40 : 9) * dt, f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  camera.rotation.set(pitch, yaw, 0); camera.translateZ(-f * v); camera.translateX(s * v); camera.updateMatrixWorld();
  focus.set(camera.position.x - Math.sin(yaw) * 5, 0, camera.position.z - Math.cos(yaw) * 5); focus.y = groundHeight(focus.x, focus.z);
  if (P.get('hit')) pipeline.hit(Number(P.get('hit')));
  const a = performance.now(); world.update(dt, now / 1000, focus, round); world.prepass(); pipeline.render(dt); cost += performance.now() - a;
  frames++; acc += dt; if (acc > 0.5) { w.__stats = { fps: Math.round(frames / acc), cpu: +(cost / frames).toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, world: Math.round(t1 - t0), compile: Math.round(t2 - t1) }; if (P.get('hud') !== '0') hud.textContent = JSON.stringify(w.__stats); frames = 0; acc = 0; cost = 0; }
}
requestAnimationFrame(frame);
/** Real GPU time per frame: render n frames back to back and wait for the last one. */
w.__bench = (k = 60) => { const a = performance.now(); for (let i = 0; i < k; i++) { world.update(0.016, 10 + i / 60, focus, round); world.prepass(); pipeline.render(0.016); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return +((performance.now() - a) / k).toFixed(2); };
setTimeout(() => { w.__ready = true; }, Number(P.get('settle') ?? 1500));
/** Fires chest-high rays from random walkable spots and compares what is drawn with what collides. */
w.__scene = scene; w.__quality = (n: Quality) => { world.setQuality(n); pipeline.setQuality(n); };
w.__audit = (n = 400, h = 1) => {
  const ray = new THREE.Raycaster(); ray.far = 25; ray.camera = camera; const bad: Record<string, string[]> = {}; let ok = 0;
  const solid: THREE.Object3D[] = []; scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.material instanceof THREE.MeshStandardMaterial && !m.material.transparent && !m.material.alphaTest) solid.push(o); });
  const inside = (x: number, z: number) => MAP.boxes.some(b => x > b.x0 - 0.4 && x < b.x1 + 0.4 && z > b.z0 - 0.4 && z < b.z1 + 0.4 && b.y0 < h + 0.3 && b.y1 > 0.2);
  for (let i = 0; i < n; i++) {
    const hero = i % 3 === 0, x = hero ? (i % 2 ? (Math.random() - 0.5) * 27 : 96 + (Math.random() - 0.5) * 22) : (Math.random() - 0.5) * 250, z = hero ? (i % 2 ? -2 + (Math.random() - 0.5) * 21 : 96 + (Math.random() - 0.5) * 20) : (Math.random() - 0.5) * 250; if (inside(x, z)) continue;
    const a = Math.random() * 6.283, y = groundHeight(x, z) + h, d: [number, number, number] = [Math.sin(a), 0, Math.cos(a)];
    let c = 25, tag = 'none'; for (const b of MAP.boxes) { const t = rayBox([x, y, z], d, b); if (t < c) { c = t; tag = b.tag; } }
    ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(...d)); const hit = ray.intersectObjects(solid, false)[0], v = hit ? hit.distance : 25;
    if (Math.abs(v - c) < 0.45) ok++; else (bad[(v > c ? 'invisible ' : 'ghost ') + tag] ??= []).push(`${x.toFixed(1)},${z.toFixed(1)} a${a.toFixed(2)} col${c.toFixed(1)} vis${v.toFixed(1)}`);
  }
  return { ok, bad: Object.fromEntries(Object.entries(bad).map(([k, l]) => [k, [l.length, ...l.slice(0, 4)]])) };
};
