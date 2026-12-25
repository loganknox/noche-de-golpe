// The duffel bag worn on the back and dropped on the ground.
import * as THREE from 'three';
import { Sculpt } from './sdf.ts';
import { J } from './rig.ts';
import { clamp, noise3 } from './util.ts';

let worn: THREE.BufferGeometry | null = null, loose: THREE.BufferGeometry | null = null;
const CANVAS = 1, STRAP = 2, CASH = 3, METAL = 4;
/** Duffel centred on the origin, lying along x, zip upwards. */
function duffel(s: Sculpt) {
  s.part = CANVAS;
  s.limb([-0.17, 0, 0], [0.17, 0, 0], 0.128, 0.128, { k: 0.02, scale: [1, 0.86, 1] }); s.ball([0.06, -0.035, 0.02], [0.17, 0.09, 0.12], { k: 0.05 });
  for (const x of [-0.1, 0.1]) s.part = STRAP, s.torus([x, 0, 0], 0.13, 0.0095, { k: 0.004, rot: [0, 0, Math.PI / 2], scale: [0.88, 1.8, 1] });
  s.part = CANVAS; s.ball([0, 0.15, 0], [0.15, 0.05, 0.02], { sub: true, k: 0.02 });
  s.part = CASH; for (let i = 0; i < 6; i++) s.box([-0.1 + i * 0.041, 0.106 + (i % 3) * 0.008, (i % 2) * 0.012 - 0.006], [0.017, 0.026, 0.034], 0.004, { k: 0.002, rot: [0.3 * Math.sin(i * 5), 0.5 * Math.sin(i * 3), 0.35 * Math.cos(i * 7)] });
  s.part = METAL; s.ball([0.145, 0.105, 0], 0.009, { k: 0.003 }); s.part = STRAP; s.chain([[-0.1, 0.1, -0.06, 0.009], [-0.05, 0.155, -0.085, 0.01], [0.05, 0.155, -0.085, 0.01], [0.1, 0.1, -0.06, 0.009]], { k: 0.004 });
}
const FIN: Record<number, { c: string; r: number; m: number; e: number }> = { [CANVAS]: { c: '#2b2f2a', r: 0.92, m: 0, e: 0 }, [STRAP]: { c: '#b3701c', r: 0.75, m: 0, e: 0 }, [CASH]: { c: '#7fb088', r: 0.7, m: 0, e: 0.12 }, [METAL]: { c: '#d9a441', r: 0.3, m: 1, e: 0 } };
function finish(s: Sculpt, lo: [number, number, number], hi: [number, number, number], h: number) {
  s.warp = (x, y, z, p) => (p === CANVAS ? noise3(x * 16, y * 22, z * 22) * 0.005 : 0);
  const m = s.mesh(lo, hi, h), g = new THREE.BufferGeometry(), c = new Float32Array(m.pos.length), f = new Float32Array(m.pos.length), col = new THREE.Color();
  for (let i = 0; i < m.ao.length; i++) { const q = FIN[m.part[i]], y = m.pos[i * 3 + 1]; col.set(q.c); if (m.part[i] === CASH && clamp(Math.abs(Math.sin(y * 900))) > 0.8) col.set('#dfe9d8'); c.set([col.r * m.ao[i], col.g * m.ao[i], col.b * m.ao[i]], i * 3); f.set([q.r, q.m, q.e], i * 3); }
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aSurf', new THREE.BufferAttribute(f, 3)); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); g.computeBoundingSphere();
  return g;
}
export function looseBag() { if (!loose) { const s = new Sculpt(); duffel(s); loose = finish(s, [-0.34, -0.16, -0.18], [0.34, 0.2, 0.18], 0.0085); } return loose; }
/** In chest-bone space, hanging diagonally with a strap over the right shoulder. */
export function bagGeometry() {
  if (worn) return worn;
  const s = new Sculpt(), tilt = 0.5, cy = Math.cos(tilt), sy = Math.sin(tilt), at = (x: number, y: number, z: number): [number, number, number] => [x * cy - y * sy, 1.2 - J.chest[1] + x * sy + y * cy, 0.218 + z];
  s.part = CANVAS; s.limb(at(-0.19, 0, 0), at(0.19, 0, 0), 0.118, 0.118, { k: 0.02 }); s.ball(at(-0.08, -0.03, 0.02), [0.14, 0.1, 0.11], { k: 0.05 });
  for (const x of [-0.11, 0.11]) { s.part = STRAP; s.torus(at(x, 0, 0), 0.119, 0.009, { k: 0.004, rot: [0, 0, Math.PI / 2 + tilt], scale: [1, 1.8, 1] }); }
  s.part = CASH; for (let i = 0; i < 5; i++) s.box(at(-0.08 + i * 0.04, 0.104 + (i % 2) * 0.009, 0.01), [0.016, 0.026, 0.03], 0.004, { k: 0.002, rot: [0.2, 0.4 * Math.sin(i * 3), tilt + 0.4 * Math.cos(i * 7)] });
  s.part = STRAP; const y = -J.chest[1]; // over the right shoulder, across the chest, back under the left arm
  s.chain([[0.12, 1.33 + y, 0.2, 0.011], [0.13, 1.47 + y, 0.12, 0.011], [0.115, 1.525 + y, 0.02, 0.011], [0.095, 1.46 + y, -0.115, 0.011], [0.02, 1.33 + y, -0.185, 0.011], [-0.08, 1.2 + y, -0.175, 0.011], [-0.17, 1.11 + y, -0.11, 0.011], [-0.215, 1.08 + y, 0.02, 0.011], [-0.19, 1.1 + y, 0.16, 0.011]], { k: 0.004, scale: [1, 1, 1] });
  return (worn = finish(s, [-0.36, -0.45, -0.24], [0.36, 0.34, 0.42], 0.0095));
}
