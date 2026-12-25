// Small solid things that fly, bounce and rest: casings, magazines, glass, rubble and banknotes.
import * as THREE from 'three';
import { groundHeight } from '../../../shared/map.ts';
import { Kit } from './kit.ts';
import { kitMaterial, streetEnv } from './materials.ts';
import { TAU } from './util.ts';
import { weaponModels } from './weapons.ts';

export type Bit = 'casing' | 'shell' | 'magP' | 'magS' | 'glass' | 'chunk' | 'panel' | 'note';
interface Item { x: number; y: number; z: number; vx: number; vy: number; vz: number; q: THREE.Quaternion; ax: number; ay: number; az: number; spin: number; age: number; life: number; size: number; rest: boolean; phase: number; floor: number }
interface Kind { mesh: THREE.InstancedMesh; items: Item[]; next: number; live: number; half: number; bounce: number; notes: boolean }
const M = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), A = new THREE.Vector3(), E = new THREE.Euler();

/** An invented note: guilloche rings, a value and a skyline, green on cream. */
export function noteTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 112; const g = c.getContext('2d')!; g.fillStyle = '#cfe0c0'; g.fillRect(0, 0, 256, 112); g.strokeStyle = '#3f7a57'; g.lineWidth = 1;
  for (let i = 0; i < 26; i++) { g.beginPath(); for (let a = 0; a <= 64; a++) { const t = (a / 64) * TAU, r = 10 + i * 1.4 + 3 * Math.sin(t * 9 + i * 0.4); g.lineTo(196 + Math.cos(t) * r * 1.1, 56 + Math.sin(t) * r); } g.stroke(); }
  g.fillStyle = '#2f6a49'; for (let i = 0; i < 13; i++) g.fillRect(18 + i * 9, 78 - 14 - ((i * 37) % 31), 7, 14 + ((i * 37) % 31)); g.fillRect(12, 78, 126, 3); g.lineWidth = 5; g.strokeRect(5, 5, 246, 102); g.font = '900 30px Arial'; g.fillText('500', 16, 38); g.fillStyle = '#f4f8ea'; g.textAlign = 'center'; g.fillText('500', 196, 67);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Debris {
  private kinds = {} as Record<Bit, Kind>;
  constructor(scene: THREE.Scene) {
    const kit = kitMaterial({ double: true }), W = weaponModels();
    const add = (n: Bit, cap: number, geo: THREE.BufferGeometry, half: number, bounce: number, mat: THREE.Material = kit, shadow = true) => {
      const mesh = new THREE.InstancedMesh(geo, mat, cap); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.name = 'debris-' + n; scene.add(mesh);
      this.kinds[n] = { mesh, half, bounce, next: 0, live: 0, notes: n === 'note', items: Array.from({ length: cap }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, q: new THREE.Quaternion(), ax: 1, ay: 0, az: 0, spin: 0, age: 1, life: 0, size: 1, rest: true, phase: 0, floor: 0 })) };
    };
    const brass = { c: '#d9a13c', r: 0.22, m: 1 };
    add('casing', 64, new Kit().cyl(0.0052, 0.0056, 0.021, 8, brass, { rot: [Math.PI / 2, 0, 0] }).build(), 0.006, 0.42);
    add('shell', 20, new Kit().cyl(0.0105, 0.0105, 0.046, 10, { c: '#b3261c', r: 0.45 }, { rot: [Math.PI / 2, 0, 0], at: [0, 0, -0.008] }).cyl(0.0112, 0.0112, 0.016, 10, brass, { rot: [Math.PI / 2, 0, 0], at: [0, 0, 0.022] }).build(), 0.011, 0.35);
    add('magP', 8, W.pistol.mag, 0.012, 0.2); add('magS', 8, W.smg.mag, 0.014, 0.2);
    const shard = new Kit(); shard.raw([-0.03, 0, -0.02, 0.035, 0, -0.012, 0.004, 0, 0.034], [0, 1, 0, 0, 1, 0, 0, 1, 0], { c: '#9fd3d8', r: 0.03, m: 0.35 });
    add('glass', 180, shard.build(), 0.004, 0.25, kit, false);
    const rock = new THREE.IcosahedronGeometry(0.05, 0), pos = rock.getAttribute('position'); for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = 1 + 0.35 * Math.sin(x * 90 + y * 60 + z * 40); pos.setXYZ(i, x * k, y * k * 0.8, z * k); } rock.computeVertexNormals();
    add('chunk', 80, new Kit().add(rock, { c: '#5a5652', r: 0.95 }).build(), 0.035, 0.3);
    add('panel', 24, new Kit().box(0.5, 0.02, 0.36, 0.008, { c: '#1a1716', r: 0.6, m: 0.5 }, { rot: [0, 0, 0.08] }, 1).box(0.3, 0.03, 0.06, 0, { c: '#2c2a2a', r: 0.5, m: 0.8 }, { at: [0.05, 0.02, 0.1], rot: [0, 0.4, 0] }).build(), 0.03, 0.3);
    const note = new THREE.PlaneGeometry(0.16, 0.07, 6, 1).rotateX(-Math.PI / 2), np = note.getAttribute('position'); for (let i = 0; i < np.count; i++) np.setY(i, Math.sin(np.getX(i) * 24) * 0.009); note.computeVertexNormals();
    add('note', 220, note, 0.004, 0, new THREE.MeshStandardMaterial({ map: noteTexture(), roughness: 0.85, side: THREE.DoubleSide, envMap: streetEnv(), envMapIntensity: 0.6, emissive: 0x9fc99a, emissiveIntensity: 0.05 }), false);
  }
  toss(kind: Bit, x: number, y: number, z: number, vx: number, vy: number, vz: number, spin: number, life: number, size = 1) {
    const k = this.kinds[kind], i = k.items[k.next]; k.next = (k.next + 1) % k.items.length;
    Object.assign(i, { x, y, z, vx, vy, vz, spin, age: 0, life, size, rest: false, phase: Math.random() * TAU, floor: groundHeight(x, z) }); A.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); i.ax = A.x; i.ay = A.y; i.az = A.z; i.q.setFromAxisAngle(A, Math.random() * TAU); k.live = Math.max(k.live, 1);
  }
  update(dt: number) {
    for (const n in this.kinds) {
      const k = this.kinds[n as Bit]; if (!k.live) continue; let c = 0;
      for (const i of k.items) {
        if (i.age >= i.life) continue; i.age += dt;
        if (!i.rest) {
          if (k.notes) { // paper: heavy drag, swings from side to side as it sinks
            const d = Math.exp(-dt * 2.6); i.vx *= d; i.vz *= d; i.vy = i.vy * Math.exp(-dt * 2.2) - 5.2 * dt; const sw = Math.sin(i.age * 4.3 + i.phase); i.x += (i.vx + sw * 0.55) * dt; i.z += (i.vz + Math.cos(i.age * 3.7 + i.phase) * 0.45) * dt; i.y += i.vy * dt;
            i.q.setFromEuler(E.set(sw * 0.8 + i.vz * 0.25, i.phase + i.age * 1.7, Math.cos(i.age * 3.7 + i.phase) * 0.7 + i.vx * 0.25));
          } else { i.vy -= 13 * dt; i.x += i.vx * dt; i.y += i.vy * dt; i.z += i.vz * dt; i.q.premultiply(Q.setFromAxisAngle(A.set(i.ax, i.ay, i.az), i.spin * dt)); }
          const f = groundHeight(i.x, i.z) + k.half * i.size; if (f > i.floor + 0.05 && i.y < f - 0.1) { i.vx *= -0.3; i.vz *= -0.3; } i.floor = Math.max(0, f - k.half * i.size);
          if (i.y < f) { i.y = f; if (i.vy < -0.9 && k.bounce) { i.vy *= -k.bounce; i.vx *= 0.6; i.vz *= 0.6; i.spin *= 0.6; } else { i.rest = true; E.setFromQuaternion(i.q, 'YXZ'); i.q.setFromEuler(E.set(0, E.y, 0, 'YXZ')); } }
        }
        const fade = Math.min(1, (i.life - i.age) * 2.5); M.compose(P.set(i.x, i.y, i.z), i.q, S.setScalar(i.size * Math.max(0.001, fade))); k.mesh.setMatrixAt(c++, M);
      }
      k.live = c; k.mesh.count = c; k.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
