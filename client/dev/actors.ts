import * as THREE from 'three';
import { CharacterActor } from '../src/actors/character.ts';
import { kitMaterial } from '../src/actors/materials.ts';
import { Fleet } from '../src/actors/vehicles.ts';
import { QUALITY } from '../src/actors/util.ts';
import type { CarPose, CharacterPose } from '../src/contracts.ts';
import { VEHICLE_COLORS } from '../../shared/constants.ts';
import type { Team, VehicleType } from '../../shared/types.ts';
import { camera, look, num, q, renderer, scene } from './stage.ts';

const T = QUALITY[(q.get('q') as 'high') ?? 'high'], t0 = performance.now(), kit = kitMaterial(), fleet = new Fleet(scene, T);
const env = { voxel: T.voxel, texScale: T.texScale, aniso: 8, kit, seatInfo: (x: number, y: number, z: number) => fleet.seatInfo(x, y, z), dropMag() {} };
const base: CharacterPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, grounded: true, life: 'alive', aiming: false, firing: false, sprinting: false, interacting: false, reloading: false, weapon: 'pistol', hasBag: false, seated: false, visible: true };
const mode = q.get('mode') ?? 'chars', team = (q.get('team') ?? 'robbers') as Team;
type Run = [CharacterActor, CharacterPose, number, ((p: CharacterPose, t: number) => void)?];
const runs: Run[] = [];
const add = (tm: Team, v: number, o: Partial<CharacterPose>, time = 0.8, f?: (p: CharacterPose, t: number) => void) => runs.push([new CharacterActor(scene, env, tm, v, false, () => {}), { ...base, ...o }, time, f]);
if (mode === 'chars') { // each variant front, 3/4 and back
  const vs = (q.get('v') ?? '0,1,2,3').split(',').map(Number), yaws = (q.get('yaws') ?? '3.14,3.9,0').split(',').map(Number);
  let i = 0; const n = vs.length * yaws.length; for (const v of vs) for (const y of yaws) add(team, v, { x: (i++ - (n - 1) / 2) * num('gap', 0.95), yaw: y, hasBag: q.has('bag') }, num('t', 0.6));
  look(0, num('ty', 0.95), 0, num('dist', 18), 0, num('el', 0.05));
}
if (mode === 'anim') {
  const w = (q.get('w') ?? 'smg') as CharacterPose['weapon'], yaw = num('yaw', 1.57), t = num('t', 1), tt = (o: Partial<CharacterPose>, time = t, f?: (p: CharacterPose, t: number) => void) => ({ o, time, f });
  const sets: Record<string, ReturnType<typeof tt>[]> = {
    move: [tt({}), tt({ vz: -4.6 }, t), tt({ vz: -4.6 }, t + 0.17), tt({ vz: -4.6 }, t + 0.34), tt({ vz: -7.4, sprinting: true }, t), tt({ vz: -7.4, sprinting: true }, t + 0.15), tt({ vz: -7.4, sprinting: true }, t + 0.3)],
    dirs: [tt({ vx: 4.6 }), tt({ vx: -4.6 }), tt({ vz: 4.6 }), tt({ vx: 3, vz: -3 }), tt({ vx: 2.8, aiming: true }), tt({ vz: 2.8, aiming: true }), tt({ grounded: false }, t, (p, k) => { p.y = Math.max(0, 6.2 * (k - t + 0.4) - 9.5 * (k - t + 0.4) ** 2); })],
    aim: [tt({ aiming: true }), tt({ aiming: true, pitch: 0.6 }), tt({ aiming: true, pitch: -0.6 }), tt({ aiming: true, vz: -2.8 }), tt({ reloading: true }, t, (p, k) => { p.reloading = k > t - 0.6; }), tt({ reloading: true }, t, (p, k) => { p.reloading = k > t - 1; }), tt({ aiming: true, hasBag: true })],
    life: [tt({ interacting: true }), tt({ life: 'downed' }, t + 0.5), tt({ life: 'downed', vz: -0.8 }, t + 0.8), tt({ life: 'jailed' }, t + 0.6), tt({ seated: true }), ...[0.25, 0.5, 1.4].map(d => tt({}, t, (p, k) => { if (k > t - d) p.life = 'dead'; }))],
    dead: [0.15, 0.3, 0.45, 0.6, 0.8, 1.5].map(d => tt({}, 2, (p, k) => { if (k > 2 - d) p.life = 'dead'; })),
  };
  const set = sets[q.get('set') ?? 'move'], gap = num('gap', 1.7);
  set.forEach((s, i) => add(i % 2 ? 'cops' : 'robbers', q.has('v') ? num('v', 0) : i, { ...s.o, weapon: w, yaw, x: 0, z: 0 }, s.time, s.f));
  // velocities are given in the character's frame
  for (const r of runs) { const p = r[1], c = Math.cos(yaw), s = Math.sin(yaw), vx = p.vx * c + p.vz * s, vz = -p.vx * s + p.vz * c; p.vx = vx; p.vz = vz; }
  runs.forEach((r, i) => { (r as any).home = (i - (set.length - 1) / 2) * gap; }); look(0, 0.9, 0, num('dist', 20), num('az', 0), num('el', 0.08));
}
const parked: CarPose = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, throttle: 0, brake: false, siren: false, driven: false, hp01: 1 };
if (mode === 'cars') { // type list × view list: f = 3/4 front, r = 3/4 rear, s = side, n = nose, t = tail, u = from above
  const types = (q.get('v') ?? 'sedan,sport,van,police').split(',') as VehicleType[], views: Record<string, number> = { f: 2.5, r: 0.65, s: 1.571, n: 3.14, t: 0, l: -2.5 }, vs = (q.get('views') ?? 'f').split('');
  const list = types.flatMap(t => vs.map(v => [t, views[v]] as const)), cols = num('cols', 2), gap = num('gap', 6.4), rows = Math.ceil(list.length / cols);
  list.forEach(([t, yaw], i) => {
    const car = fleet.add(t, VEHICLE_COLORS[num('c', i % 8)]), z = (Math.floor(i / cols) - (rows - 1) / 2) * num('rgap', 7), x = ((i % cols) - (Math.min(cols, list.length) - 1) / 2) * gap;
    const p = { ...parked, x, z, yaw, steer: num('steer', 0), driven: q.has('on'), brake: q.has('brake'), siren: q.has('siren'), hp01: num('hp', 1) }; for (let k = 0; k < num('t', 0.8); k += 1 / 60) car.update(1 / 60, p);
    if (q.has('crew')) for (let s = 0; s < Math.min(num('crew', 4), car.model.spec.seats.length); s++) { const at = car.seatPosition(s, new THREE.Vector3()); add(t === 'police' ? 'cops' : 'robbers', s + i, { x: at.x, y: at.y, z: at.z, yaw, seated: true }); }
  });
  look(num('tx', 0), num('ty', 0.7), 0, num('dist', 34), num('az', 0), num('el', 0.13));
}
for (const r of runs) {
  const [a, p, time, f] = r, h = 1 / 60; for (let t = 0; t < time; t += h) { f?.(p, t); a.update(h, p); p.x += p.vx * h * 0; }
  if ((r as any).home !== undefined) { p.x = (r as any).home; a.root.position.x = p.x; a.root.updateMatrixWorld(true); }
}
fleet.update(camera);
let tris = 0; scene.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) tris += (o as THREE.Mesh).geometry.index!.count / 3; });
document.getElementById('t')!.textContent = `${runs.length} characters, ${Math.round(tris / Math.max(1, runs.length))} tris each, ${Math.round(performance.now() - t0)} ms, cars ${fleet.cars.slice(0, 4).map(c => c.model.type + ' ' + [...c.model.body, ...c.model.glass, ...c.model.wheel].map(g => Math.round(g.getAttribute('position').count / 3)).join('/')).join('  ')}`;
renderer.setAnimationLoop(() => { renderer.render(scene, camera); (window as any).__ready = true; });
