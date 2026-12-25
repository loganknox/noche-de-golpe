// Things on the map that follow the round: money, drill, dropped bags, shop goods and the light columns over goals.
import * as THREE from 'three';
import { BANK, HIDEOUT, MAP, groundHeight } from '../../../shared/map.ts';
import { TEAM_COLOR } from '../../../shared/constants.ts';
import type { BagSnap, RoundSnap, Team } from '../../../shared/types.ts';
import { looseBag } from './gear.ts';
import { Kit } from './kit.ts';
import { glassMaterial } from './car.ts';
import { noteTexture } from './debris.ts';
import { kitMaterial, streetEnv } from './materials.ts';
import type { Effects } from './fx.ts';
import type { Decals } from './sprites.ts';
import { T } from './sprites.ts';
import { TAU, clamp, damp } from './util.ts';

const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3();
const COLS = 4, ROWS = 5, LAYERS = 6, FULL = COLS * ROWS * LAYERS;
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const steel = { c: '#7b828c', r: 0.3, m: 0.95 }, dark = { c: '#17191d', r: 0.6, m: 0.3 }, yellow = { c: '#d99a16', r: 0.42, m: 0.1 }, wood = { c: '#6d4a2c', r: 0.85 }, gold = { c: '#e0a83c', r: 0.18, m: 1 };

/** Light column with a soft base ring; brighter low down, gone by head height times three. */
class Beacon {
  readonly mesh: THREE.Mesh; private u = { uC: { value: new THREE.Color() }, uA: { value: 0 }, uT: { value: 0 } }; to = 0;
  constructor(scene: THREE.Scene, radius: number, height: number) {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, uniforms: this.u, vertexShader: 'varying vec2 vUv; varying float vF; varying float vZ; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vec3 n = normalize( normalMatrix * normal ); vF = abs( dot( n, normalize( -mv.xyz ) ) ); vZ = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec2 vUv; varying float vF; varying float vZ; uniform vec3 uC; uniform float uA, uT; void main() { float h = 1.0 - vUv.y, band = 0.75 + 0.25 * sin( vUv.y * 26.0 - uT * 2.2 ); float a = pow( h, 2.6 ) * ( 0.25 + 0.75 * vF * vF ) * band + smoothstep( 0.03, 0.0, vUv.y ) * 0.8; gl_FragColor = vec4( uC * a * uA * ( 0.12 + 0.88 * smoothstep( 4.0, 14.0, vZ ) ), 1.0 ); }' });
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 40, 1, true).translate(0, height / 2, 0), m); this.mesh.renderOrder = 5; this.mesh.visible = false; this.mesh.name = 'beacon'; scene.add(this.mesh);
  }
  update(dt: number, time: number, floor: Decals) { const a = this.u.uA; a.value = damp(a.value, this.to, 5, dt); this.mesh.visible = a.value > 0.01; this.u.uT.value = time; if (!this.mesh.visible) return; const p = this.mesh.position, c = this.u.uC.value, r = 2.3; floor.ground(p.x, p.y + 0.02, p.z, 0, r, r, 1, T.glow, c.r, c.g, c.b, -0.2 * a.value); }
  show(x: number, z: number, color: number, a: number) { this.mesh.position.set(x, groundHeight(x, z), z); this.u.uC.value.set(color); this.to = a; }
}

export class Props {
  private cash: THREE.InstancedMesh; private shown = MAP.piles.map(() => -1); private bags: THREE.InstancedMesh; private drill = new THREE.Group(); private bit: THREE.Mesh; private bar: THREE.Mesh; private lamp: THREE.MeshBasicMaterial; private drillIn = 0; private owed = 0;
  private shopGoods: { mesh: THREE.InstancedMesh; n: number; lid: THREE.Mesh; broken: boolean; shown: number }[] = []; private beacons: Beacon[]; private bagSeen = new Map<number, number>();
  constructor(scene: THREE.Scene, private fx: Effects) {
    const kit = kitMaterial(), one = (geo: THREE.BufferGeometry, m: THREE.Material = kit) => { const x = new THREE.Mesh(geo, m); x.castShadow = x.receiveShadow = true; scene.add(x); return x; };
    // --- vault piles: strapped bundles on low steel trolleys
    const tray = new Kit(); for (const p of MAP.piles) tray.group({ at: [p.x, groundHeight(p.x, p.z), p.z] }, () => {
      tray.box(1.02, 0.05, 1.02, 0.012, steel, { at: [0, 0.2, 0] }).box(0.94, 0.05, 0.94, 0, dark, { at: [0, 0.155, 0] }); for (const a of [-1, 1]) for (const b of [-1, 1]) tray.cyl(0.055, 0.055, 0.035, 14, dark, { at: [a * 0.4, 0.056, b * 0.4], rot: [0, 0, Math.PI / 2] }).box(0.03, 0.09, 0.03, 0, steel, { at: [a * 0.4, 0.11, b * 0.4] });
      tray.tube([[-0.46, 0.2, -0.49], [-0.46, 0.92, -0.53], [0.46, 0.92, -0.53], [0.46, 0.2, -0.49]], 0.016, steel, 30, 8);
    }); one(tray.build());
    const note = noteTexture(), top = new THREE.MeshStandardMaterial({ map: note, roughness: 0.8, envMap: streetEnv(), envMapIntensity: 0.5 }), edge = new THREE.MeshStandardMaterial({ color: 0xa9c49a, roughness: 0.9 }), band = new THREE.MeshStandardMaterial({ map: this.strap(), roughness: 0.8 });
    this.cash = new THREE.InstancedMesh(new THREE.BoxGeometry(0.215, 0.1, 0.17), [edge, edge, top, top, band, band], MAP.piles.length * FULL); this.cash.castShadow = this.cash.receiveShadow = true; this.cash.count = 0; this.cash.frustumCulled = false; scene.add(this.cash);
    // --- dropped bags
    this.bags = new THREE.InstancedMesh(looseBag(), kit, 24); this.bags.castShadow = this.bags.receiveShadow = true; this.bags.count = 0; this.bags.frustumCulled = false; scene.add(this.bags);
    // --- drill: a tripod rig pressed against the vault door
    const d = new Kit(), leg = (x: number, z: number) => d.tube([[x * 0.35, 1.08, -0.02], [x, 0.02, z]], 0.026, steel, 1, 10).cyl(0.06, 0.07, 0.03, 14, dark, { at: [x, 0.015, z] }); leg(0.46, -0.3); leg(-0.46, -0.3); leg(0.4, 0.55); leg(-0.4, 0.55);
    d.box(0.3, 0.26, 0.62, 0.035, yellow, { at: [0, 1.24, 0.14] }).box(0.31, 0.05, 0.56, 0.01, dark, { at: [0, 1.24, 0.14] }).cyl(0.105, 0.125, 0.2, 28, steel, { at: [0, 1.24, -0.26], rot: [Math.PI / 2, 0, 0] }).cyl(0.075, 0.1, 0.1, 28, dark, { at: [0, 1.24, -0.4], rot: [-Math.PI / 2, 0, 0] });
    for (let i = 0; i < 7; i++) d.box(0.32, 0.012, 0.02, 0, dark, { at: [0, 1.375, 0.36 - i * 0.05] }); for (const s of [-1, 1]) { d.cyl(0.03, 0.03, 0.5, 14, steel, { at: [s * 0.2, 1.2, -0.05], rot: [Math.PI / 2, 0, 0] }).cyl(0.045, 0.045, 0.26, 14, dark, { at: [s * 0.2, 1.2, 0.18], rot: [Math.PI / 2, 0, 0] }); d.tube([[s * 0.13, 1.3, 0.44], [s * 0.22, 1.3, 0.62], [s * 0.1, 1.3, 0.7]], 0.017, dark, 12, 8); }
    d.box(0.24, 0.16, 0.05, 0.012, dark, { at: [0, 1.47, 0.36], rot: [-0.45, 0, 0] }).tube([[0.1, 1.15, 0.42], [0.35, 0.7, 0.6], [0.62, 0.06, 0.7], [0.95, 0.03, 0.4]], 0.018, { c: '#b4231a', r: 0.5 }, 24, 8).box(0.42, 0.3, 0.3, 0.03, { c: '#22252b', r: 0.5 }, { at: [1.1, 0.16, 0.35] }).box(0.36, 0.05, 0.02, 0.006, yellow, { at: [1.1, 0.24, 0.506] });
    const b = new Kit(), seg = 40; b.cyl(0.02, 0.034, 0.44, 12, steel, { at: [0, 0, -0.22], rot: [-Math.PI / 2, 0, 0] }); for (let i = 0; i < seg; i++) { const t = i / seg, a = t * TAU * 5; b.box(0.045 * (1 - t * 0.35), 0.013, 0.012, 0, steel, { at: [Math.cos(a) * 0.036 * (1 - t * 0.35), Math.sin(a) * 0.036 * (1 - t * 0.35), -0.02 - t * 0.38], rot: [0.5, 0, a] }); }
    this.drill.add(new THREE.Mesh(d.build(), kit)); this.bit = new THREE.Mesh(b.build(), kit); this.bit.position.set(0, 1.24, -0.44); this.drill.add(this.bit);
    this.lamp = new THREE.MeshBasicMaterial({ color: 0xffa020, toneMapped: false }); const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.12), new THREE.MeshBasicMaterial({ color: 0x06140c, toneMapped: false })); this.bar = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.045).translate(0.085, 0, 0), this.lamp);
    const face = new THREE.Group(); face.position.set(0, 1.47, 0.36); face.rotation.x = -0.45; screen.position.z = 0.0265; this.bar.position.set(-0.085, 0, 0.0285); face.add(screen, this.bar); this.drill.add(face);
    this.drill.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; }); this.drill.position.set(BANK.drill.x, groundHeight(BANK.drill.x, BANK.drill.z), BANK.drill.z - 0.15); this.drill.visible = false; scene.add(this.drill);
    for (const s of MAP.shops) this.shop(scene, kit, s);
    this.beacons = [new Beacon(scene, 1.0, 9), new Beacon(scene, 0.9, 6), new Beacon(scene, 0.9, 6)];
  }
  private strap() { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = '#b9d0a8'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#6f936c'; for (let y = 2; y < 64; y += 4) g.fillRect(0, y, 128, 1.2); g.fillStyle = '#f0e6c8'; g.fillRect(46, 0, 36, 64); g.fillStyle = '#b3271d'; g.fillRect(46, 0, 3, 64); g.fillRect(79, 0, 3, 64); g.font = '900 17px Arial'; g.textAlign = 'center'; g.fillText('10K', 64, 38); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

  /** Two lit cases beside the shop door; the goods leave as the shop is emptied. */
  private shop(scene: THREE.Scene, kit: THREE.Material, s: (typeof MAP.shops)[number]) {
    const jewel = s.kind === 'jewelry', k = new Kit(), g = new Kit(), z = s.z - 0.92, y = groundHeight(s.x, s.z), spots: number[][] = [];
    for (const e of [-1, 1]) k.group({ at: [s.x + e * 1.75, y, z] }, () => {
      const body = jewel ? { c: '#120f12', r: 0.18 } : { c: '#d5dbd6', r: 0.4 }, trim = jewel ? gold : { c: '#ff6a1a', r: 0.4, glow: 0.6 };
      k.box(1.3, 0.8, 0.44, 0.02, body, { at: [0, 0.4, 0] }).box(1.33, 0.035, 0.47, 0.008, trim, { at: [0, 0.81, 0] }).box(1.33, 0.05, 0.47, 0.008, trim, { at: [0, 0.03, 0] }).box(1.24, 0.02, 0.38, 0, { c: jewel ? '#5e0f1c' : '#eef3ee', r: 0.95 }, { at: [0, 0.836, 0] });
      for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.022, 0.4, 0.022, 0, trim, { at: [a * 0.64, 1.02, b * 0.21] }); k.box(1.3, 0.02, 0.022, 0, trim, { at: [0, 1.22, 0.21] }).box(1.3, 0.02, 0.022, 0, trim, { at: [0, 1.22, -0.21] }).box(1.2, 0.012, 0.03, 0, { c: jewel ? '#ffd9a0' : '#dffff0', glow: 5 }, { at: [0, 1.205, -0.18] });
      if (jewel) for (let i = 0; i < 4; i++) { const x = -0.45 + i * 0.3; k.lathe([[0.001, 0.17], [0.03, 0.165], [0.036, 0.13], [0.05, 0.08], [0.075, 0.03], [0.08, 0], [0.001, 0]], 16, { c: '#1b1418', r: 0.9 }, { at: [x, 0.846, -0.05] }); }
      else if (e < 0) { k.box(0.42, 0.13, 0.32, 0.02, dark, { at: [-0.2, 0.92, 0] }).box(0.38, 0.05, 0.28, 0.012, { c: '#2b2f36', r: 0.5 }, { at: [-0.2, 1.0, 0.01], rot: [0.25, 0, 0] }).box(0.2, 0.09, 0.03, 0.008, dark, { at: [-0.2, 1.13, -0.1], rot: [-0.2, 0, 0] }).box(0.17, 0.06, 0.01, 0, { c: '#5dffa8', glow: 2.2 }, { at: [-0.2, 1.132, -0.082], rot: [-0.2, 0, 0] }); for (let i = 0; i < 12; i++) k.box(0.045, 0.014, 0.04, 0.004, { c: i % 4 === 3 ? '#e4572e' : '#d9dee6', r: 0.5 }, { at: [-0.32 + (i % 4) * 0.075, 1.035 + 0.01 * (2 - Math.floor(i / 4)), -0.04 + Math.floor(i / 4) * 0.055], rot: [0.25, 0, 0] }, 1); }
      else k.box(0.5, 0.34, 0.34, 0.02, { c: '#3c424c', r: 0.35, m: 0.7 }, { at: [-0.25, 1.01, -0.02] }).box(0.4, 0.25, 0.02, 0.008, { c: '#555d69', r: 0.3, m: 0.8 }, { at: [-0.25, 1.01, 0.155] }).cyl(0.035, 0.035, 0.03, 18, steel, { at: [-0.17, 1.01, 0.17], rot: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 12; i++) spots.push(jewel ? [s.x + e * 1.75 - 0.54 + (i % 6) * 0.215, y + (i < 6 ? 0.87 : 0.93), z + (i < 6 ? 0.12 : -0.04), hash(i + e * 9)] : [s.x + e * 1.75 + (e < 0 ? 0.16 : 0.14) + (i % 3) * 0.13, y + 0.87 + Math.floor(i / 6) * 0.055, z - 0.08 + (Math.floor(i / 3) % 2) * 0.17, hash(i)]);
    });
    if (jewel) { g.add(new THREE.TorusGeometry(0.036, 0.0055, 8, 22), gold, { rot: [0.25, 0, 0], at: [0, 0.01, 0] }); g.lathe([[0.001, -0.024], [0.021, 0.003], [0.014, 0.012], [0.001, 0.012]], 8, { c: '#bfeaff', r: 0.02, m: 0.2, glow: 0.7 }, { at: [0, 0.058, 0.01] }); } else g.box(0.11, 0.045, 0.075, 0.006, { c: '#8fbf93', r: 0.8 }).box(0.028, 0.047, 0.077, 0, { c: '#f3ead0', r: 0.8 });
    const base = new THREE.Mesh(k.build(), kit), goods = new THREE.InstancedMesh(g.build(), kit, spots.length); base.castShadow = base.receiveShadow = goods.castShadow = true; goods.frustumCulled = false; scene.add(base, goods);
    spots.forEach((q, i) => goods.setMatrixAt(i, M.compose(P.set(q[0], q[1], q[2]), Q.setFromAxisAngle(Y, (q[3] - 0.5) * (jewel ? 1.6 : 0.5)), S.setScalar(jewel ? 0.85 + q[3] * 0.4 : 1))));
    const pane = new THREE.BoxGeometry(1.28, 0.385, 0.42), both = new Kit(); both.add(pane.clone(), { c: '#fff' }, { at: [-1.75, 1.02, 0] }).add(pane, { c: '#fff' }, { at: [1.75, 1.02, 0] }); const gm = glassMaterial(); gm.opacity = 0.1; const lid = new THREE.Mesh(both.build(), gm); lid.position.set(s.x, y, z); lid.renderOrder = 3; scene.add(lid);
    this.shopGoods.push({ mesh: goods, n: spots.length, lid, broken: false, shown: -1 });
  }

  update(dt: number, time: number, r: RoundSnap, team: Team, carrying: boolean, floor: Decals, air: Decals, camera: THREE.Vector3) {
    // money leaves from the top, a few bundles at a time
    let dirty = false; MAP.piles.forEach((_, i) => { const want = Math.ceil((clamp((r.piles[i] ?? MAP.pileCash) / MAP.pileCash)) * FULL), now = this.shown[i]; if (now !== want) { this.shown[i] = now < 0 || now < want ? want : Math.max(want, now - Math.max(1, Math.round(dt * 260))); dirty = true; } });
    if (dirty) this.stack();
    r.shops.forEach((left, i) => { const g = this.shopGoods[i]; if (!g) return; const n = Math.ceil(clamp(left / MAP.shops[i].cash) * g.n); if (n !== g.shown) { g.shown = n; g.mesh.count = n; } const open = left < MAP.shops[i].cash; if (g.broken !== open) { g.broken = open; g.lid.visible = !open; } if (left > 0) { const s = MAP.shops[i]; for (const e of [-1, 1]) floor.ground(s.x + e * 1.75, groundHeight(s.x, s.z) + 0.03, s.z - 0.5, 0, 0.9, 1.3, 1, T.glow, 1, s.kind === 'jewelry' ? 0.72 : 1, s.kind === 'jewelry' ? 0.4 : 0.85, -0.16); } });
    // --- drill
    const on = r.drill.placed && !r.vaultOpen; this.drillIn = damp(this.drillIn, on ? 1 : 0, 9, dt); this.drill.visible = this.drillIn > 0.03 && Math.hypot(camera.x - BANK.drill.x, camera.z - BANK.drill.z + 0.3) > 1.05; // the camera may back into it
    if (this.drill.visible) {
      this.drill.scale.setScalar(this.drillIn); const j = on ? 0.0035 : 0; this.drill.rotation.set(Math.sin(time * 71) * j, Math.sin(time * 53) * j, 0); this.bit.rotation.z -= dt * 26 * +on; this.bit.position.z = -0.4 - r.drill.progress * 0.16; this.bar.scale.x = Math.max(0.02, r.drill.progress); this.lamp.color.setHex(r.drill.progress > 0.9 ? 0x3dff8a : 0xffa020).multiplyScalar(2.2);
      if (on) { P.copy(this.drill.position); P.y += 1.24; P.z -= 0.86; this.owed += dt * 60; const q = this.fx.parts; q.brush(1.3, 9, 0.016); for (; this.owed > 1; this.owed--) { const a = Math.random() * TAU, s = 1 + Math.random() * 3; q.emit(P.x, P.y, P.z, Math.cos(a) * s, Math.sin(a) * s + 0.8, 0.8 + Math.random() * 3.4, 0.25 + Math.random() * 0.5, 0.0075, 0.004, T.spark, 9, 4.6, 1.3, -1); } if (Math.random() < dt * 5) { q.brush(1, -0.5, 0, 0, 0.6); q.emit(P.x, P.y, P.z + 0.1, 0, 0.5, 0.3, 1.8, 0.08, 0.5, T.smoke + 1, 0.3, 0.3, 0.3, 0.25); } this.fx.lights.hold(P.x, P.y + 0.1, P.z + 0.35, 1, 0.62, 0.25, 9 + 7 * Math.sin(time * 47) * Math.sin(time * 91)); }
    }
    this.drop(dt, time, r.bags, floor, air, camera); this.goals(dt, time, r, team, carrying, floor);
  }
  private stack() {
    let n = 0; MAP.piles.forEach((p, i) => { const y = groundHeight(p.x, p.z) + 0.225; for (let k = 0; k < this.shown[i]; k++) { const l = Math.floor(k / (COLS * ROWS)), c = k % COLS, r = Math.floor(k / COLS) % ROWS, h = hash(k * 3.1 + i * 17); M.compose(P.set(p.x + (c - (COLS - 1) / 2) * 0.228 + (h - 0.5) * 0.014, y + 0.05 + l * 0.102, p.z + (r - (ROWS - 1) / 2) * 0.182), Q.setFromAxisAngle(Y, (h - 0.5) * 0.1 + (h > 0.5 ? Math.PI : 0)), S.set(1, 1, 1)); this.cash.setMatrixAt(n++, M); } });
    this.cash.count = n; this.cash.instanceMatrix.needsUpdate = true;
  }
  private drop(dt: number, time: number, bags: BagSnap[], floor: Decals, air: Decals, eye: THREE.Vector3) {
    let n = 0; for (const b of bags) {
      if (n >= 24) break; const age = (this.bagSeen.get(b.id) ?? 0) + dt; this.bagSeen.set(b.id, age); const t = Math.min(1, age / 0.35), g = Math.max(b.y, groundHeight(b.x, b.z)); M.compose(P.set(b.x, g + 0.108 + (1 - t * t) * 0.7, b.z), Q.setFromAxisAngle(Y, hash(b.id) * TAU), S.setScalar(1.15)); this.bags.setMatrixAt(n++, M);
      const k = 0.75 + 0.25 * Math.sin(time * 3.2 + b.id); floor.ground(b.x, g + 0.02, b.z, 0, 1.15, 1.15, 1, T.glow, 1, 0.66, 0.2, -0.5 * k); floor.ground(b.x, g + 0.015, b.z, 0, 0.42, 0.42, 1, T.blob, 0, 0, 0, 0.6);
      N.set(eye.x - b.x, 0, eye.z - b.z).normalize(); air.put(b.x, g + 1.1, b.z, 0, 1.1, 0, N.z * 0.3, 0, -N.x * 0.3, 1, T.glow, 1, 0.66, 0.2, -0.13 * k);
    }
    if (this.bagSeen.size > 40) for (const id of this.bagSeen.keys()) if (!bags.some(b => b.id === id)) this.bagSeen.delete(id);
    this.bags.count = n; this.bags.instanceMatrix.needsUpdate = n > 0;
  }
  /** One or two quiet columns: where this team should be going now. */
  private goals(dt: number, time: number, r: RoundSnap, team: Team, carrying: boolean, floor: Decals) {
    const [a, b, c] = this.beacons, col = TEAM_COLOR[team], live = r.phase !== 'end', D = HIDEOUT.deposit; a.to = b.to = c.to = 0;
    if (live && team === 'robbers') {
      if (carrying) a.show((D.x0 + D.x1) / 2, (D.z0 + D.z1) / 2, col, 0.55); else if (!r.vaultOpen && !r.drill.placed) a.show(BANK.drill.x, BANK.drill.z, col, 0.4); else if (r.vaultOpen && r.piles.some(p => p > 0)) a.show(0, BANK.vault.z1 - 2, col, 0.3);
      r.shops.forEach((left, i) => { if (left > 0 && !carrying) (i ? c : b).show(MAP.shops[i].x, MAP.shops[i].z, col, 0.24); });
    } else if (live && r.drill.placed && !r.vaultOpen) a.show(BANK.drill.x, BANK.drill.z, col, 0.5);
    for (const q of this.beacons) q.update(dt, time, floor);
  }
}
