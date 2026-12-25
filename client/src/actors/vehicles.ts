// Every car on the map: one instanced draw per type, level of detail and part, with springy bodies and rolling wheels.
import * as THREE from 'three';
import type { VehicleType } from '../../../shared/types.ts';
import type { Car, CarPose } from '../contracts.ts';
import { carMaterial, carModel, glassMaterial, type CarModel } from './car.ts';
import { SEAT_HIP, type SeatInfo } from './poses.ts';
import { TAU, clamp, damp, smooth, wrapPi } from './util.ts';

export interface FleetQuality { texScale: number; carDetail: number; clearcoat: boolean; carLod: number }
const CAP = 40, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), ONE = new THREE.Vector3(1, 1, 1);

/** Damped spring that settles on a moving target. */
class Sway { x = 0; v = 0; constructor(private k: number, private c: number) {} step(target: number, dt: number) { const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (this.k * (target - this.x) - this.c * this.v) * h; this.x += this.v * h; } return this.x; } }

export class CarActor implements Car {
  readonly root = new THREE.Group();
  /** root transform including suspension */
  readonly body = new THREE.Matrix4(); readonly wheels = [0, 1, 2, 3].map(() => new THREE.Matrix4());
  readonly paint: THREE.Color; readonly light = new THREE.Vector4(); wear = 0; hp = 1; driven = false; siren = false; steer = 0; speed = 0; alive = true; heave = 0; /** smoke puffs due */ owed = 0;
  private roll = new Sway(95, 9); private pitch = new Sway(85, 8.5); private bounce = new Sway(140, 9); private spin = 0; private pvx = 0; private pvz = 0; private lastYaw = 0; private fresh = true; private brake = 0; private head = 0; private t = Math.random() * 9; private jolt = 0;
  constructor(readonly model: CarModel, color: number, private onDispose: (c: CarActor) => void) { this.paint = new THREE.Color(model.type === 'police' ? 0xffffff : color); }

  update(dt: number, p: CarPose) {
    dt = clamp(dt, 1e-3, 0.1); this.t += dt; const s = Math.sin(p.yaw), c = Math.cos(p.yaw), spec = this.model.spec;
    if (this.fresh) { this.fresh = false; this.pvx = p.vx; this.pvz = p.vz; this.lastYaw = p.yaw; }
    const fwd = -p.vx * s - p.vz * c, acc = [clamp((p.vx - this.pvx) / dt, -40, 40), clamp((p.vz - this.pvz) / dt, -40, 40)], along = -acc[0] * s - acc[1] * c, side = acc[0] * c - acc[1] * s;
    if (Math.hypot(p.vx - this.pvx, p.vz - this.pvz) > 4) { this.bounce.v += 0.5; this.roll.v += clamp(side * 0.02, -0.6, 0.6); }
    this.pvx = p.vx; this.pvz = p.vz; this.speed = fwd; const yawRate = wrapPi(p.yaw - this.lastYaw) / dt; this.lastYaw = p.yaw;
    const soft = this.model.type === 'sport' ? 0.55 : this.model.type === 'van' ? 1.35 : 1;
    const roll = this.roll.step(clamp((side * 0.5 - yawRate * fwd * 0.5) * 0.0052 * soft, -0.085, 0.085), dt), pitch = this.pitch.step(clamp(along * 0.0032 * soft, -0.05, 0.05), dt);
    const rough = Math.min(1, Math.abs(fwd) / 22) * 0.005, idle = p.driven ? Math.sin(this.t * 58) * 0.0006 : 0;
    this.heave = this.bounce.step(Math.sin(this.t * 13.1) * rough + Math.sin(this.t * 21.7) * rough * 0.5, dt) * 0.6 + idle;
    this.root.position.set(p.x, p.y, p.z); this.root.rotation.set(0, p.yaw, 0, 'YXZ'); this.root.updateMatrix(); this.root.matrixWorld.copy(this.root.matrix);
    // the body turns about its roll centre, close to the axles
    P.set(-Math.sin(roll) * spec.wheelR, clamp(this.heave, -0.05, 0.05), 0); M.compose(P, Q.setFromEuler(E.set(pitch, 0, roll, 'YXZ')), ONE); this.body.multiplyMatrices(this.root.matrix, M);
    // steer > 0 is to the right, which is a negative turn about y
    this.steer = damp(this.steer, clamp(p.steer, -1, 1), 11, dt); this.spin = (this.spin - ((p.brake && Math.abs(fwd) > 3 ? fwd * 0.25 : fwd) * dt) / spec.wheelR) % TAU;
    for (let i = 0; i < 4; i++) {
      const right = i % 2 === 0, front = i < 2; P.set((spec.hw - spec.wheelW / 2 - 0.035) * (right ? 1 : -1), spec.wheelR, front ? spec.axleF : spec.axleR);
      M.compose(P, Q.setFromEuler(E.set(right ? this.spin : -this.spin, (front ? -this.steer * 0.52 : 0) + (right ? 0 : Math.PI), 0, 'YXZ')), ONE); this.wheels[i].multiplyMatrices(this.root.matrix, M);
    }
    // --- lamps
    this.driven = p.driven; this.siren = p.siren; this.hp = p.hp01; const on = p.driven && p.hp01 > 0;
    this.head = damp(this.head, on ? 1 : 0, 14, dt); this.brake = damp(this.brake, on && (p.brake || (p.throttle < 0 && fwd > 0.5)) ? 1 : 0, 30, dt);
    const f = (this.t * 1.55) % 1, blink = (o: number) => { const u = (f + o) % 1; return u < 0.5 ? (Math.sin(u * TAU * 3 - 1.2) > -0.1 ? 1 : 0.06) : 0.03; };
    const hot = p.hp01 < 0.3 && p.hp01 > 0 ? (Math.sin(this.t * 31) * Math.sin(this.t * 17.3) > -0.55 ? 1 : 0.25) : 1;
    this.light.set(this.head * 5.5 * hot, (this.head * 1.3 + this.brake * 6) * hot, p.siren ? blink(0) * 9 : 0.02, p.siren ? blink(0.5) * 9 : 0.02);
    this.wear = p.hp01 <= 0 ? 1 : smooth(0.55, 0.05, p.hp01) * 0.72;
  }
  /** Seats follow the body's sway; the point is where a seated character's root goes. */
  seatPosition(seat: number, out: THREE.Vector3) { const q = this.model.spec.seats[seat] ?? this.model.spec.seats[0]; return out.set(q[0], q[1] - SEAT_HIP, q[2]).applyMatrix4(this.body); }
  get brakeLight() { return this.brake; }
  get headLight() { return this.head; }
  dispose() { if (!this.alive) return; this.alive = false; this.root.removeFromParent(); this.onDispose(this); }
}

interface Batch { body: THREE.InstancedMesh; glass: THREE.InstancedMesh; wheel: THREE.InstancedMesh; paint: THREE.InstancedBufferAttribute; light: THREE.InstancedBufferAttribute; wear: THREE.InstancedBufferAttribute }
interface Lot { model: CarModel; batches: Batch[]; shadow: THREE.InstancedMesh; mats: THREE.Material[] }
const share = (g: THREE.BufferGeometry) => { const n = new THREE.BufferGeometry(); for (const k in g.attributes) n.setAttribute(k, g.attributes[k]); if (g.index) n.setIndex(g.index); n.boundingSphere = g.boundingSphere; return n; };

export class Fleet {
  readonly cars: CarActor[] = []; readonly root = new THREE.Group();
  private lots = new Map<VehicleType, Lot>(); private glass = glassMaterial();
  constructor(private scene: THREE.Scene, private q: FleetQuality) { this.root.name = 'cars'; scene.add(this.root); }

  private lot(type: VehicleType): Lot {
    const old = this.lots.get(type); if (old) return old;
    const model = carModel(type, this.q.texScale, this.q.carDetail), paint = carMaterial(model, this.q.clearcoat), kit = carMaterial(model, false);
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const x = new THREE.InstancedMesh(g, m, n); x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); x.count = 0; x.frustumCulled = false; x.matrixAutoUpdate = false; this.root.add(x); return x; };
    const batches = [0, 1].map(l => {
      const attr = (k: number, per = 1) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * k), k, false, per); a.setUsage(THREE.DynamicDrawUsage); return a; };
      const b = share(model.body[l]), w = share(model.wheel[l]), a = { paint: attr(3), light: attr(4), wear: attr(1) };
      b.setAttribute('iPaint', a.paint); b.setAttribute('iLight', a.light); b.setAttribute('iWear', a.wear);
      // wheels take the same three attributes, one value for each group of four
      const w4 = (src: THREE.InstancedBufferAttribute) => { const x = new THREE.InstancedBufferAttribute(src.array, src.itemSize, false, 4); x.setUsage(THREE.DynamicDrawUsage); return x; };
      const wp = w4(a.paint), wl = w4(a.light), ww = w4(a.wear); w.setAttribute('iPaint', wp); w.setAttribute('iLight', wl); w.setAttribute('iWear', ww);
      const body = inst(b, paint, CAP), wheel = inst(w, kit, CAP * 4), glass = inst(model.glass[l], this.glass, CAP); body.receiveShadow = wheel.receiveShadow = true; glass.renderOrder = 2;
      return { body, glass, wheel, ...a };
    });
    // shadows come from the light model for every car, drawn only in the shadow pass
    const shadow = inst(model.body[1], new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), CAP); shadow.castShadow = true;
    shadow.onBeforeRender = () => { shadow.count = 0; }; shadow.onBeforeShadow = () => { shadow.count = shadow.userData.n; };
    const lot = { model, batches, shadow, mats: [paint, kit, shadow.material as THREE.Material] }; this.lots.set(type, lot); return lot;
  }
  add(type: VehicleType, color: number) {
    const car = new CarActor(this.lot(type).model, color, c => { this.cars.splice(this.cars.indexOf(c), 1); }); this.scene.add(car.root); this.cars.push(car); return car;
  }
  update(camera: THREE.Camera) {
    P.setFromMatrixPosition(camera.matrixWorld); const cx = P.x, cz = P.z; camera.getWorldDirection(P); const fl = Math.hypot(P.x, P.z) || 1, fx = P.x / fl, fz = P.z / fl;
    for (const lot of this.lots.values()) { for (const b of lot.batches) b.body.count = b.wheel.count = b.glass.count = 0; lot.shadow.userData.n = 0; }
    for (const car of this.cars) {
      if (!car.root.visible) continue; const lot = this.lots.get(car.model.type)!, ox = car.root.position.x - cx, oz = car.root.position.z - cz, d = Math.hypot(ox, oz); if (d < 60) lot.shadow.setMatrixAt(lot.shadow.userData.n++, car.body);
      if (d > 14 && ox * fx + oz * fz < d * 0.25) continue; // behind the camera
      const b = lot.batches[d < this.q.carLod ? 0 : 1], i = b.body.count; if (i >= CAP) continue;
      b.body.setMatrixAt(i, car.body); b.glass.setMatrixAt(i, car.body); for (let k = 0; k < 4; k++) b.wheel.setMatrixAt(i * 4 + k, car.wheels[k]);
      car.paint.toArray(b.paint.array, i * 3); car.light.toArray(b.light.array, i * 4); b.wear.array[i] = car.wear; b.body.count = b.glass.count = i + 1; b.wheel.count = (i + 1) * 4;
    }
    for (const lot of this.lots.values()) {
      for (const b of lot.batches) { const on = b.body.count > 0; b.body.visible = b.glass.visible = b.wheel.visible = on; if (!on) continue; b.body.instanceMatrix.needsUpdate = b.glass.instanceMatrix.needsUpdate = b.wheel.instanceMatrix.needsUpdate = b.paint.needsUpdate = b.light.needsUpdate = b.wear.needsUpdate = true; for (const k of ['iPaint', 'iLight', 'iWear']) b.wheel.geometry.getAttribute(k).needsUpdate = true; }
      lot.shadow.count = lot.shadow.userData.n; lot.shadow.visible = lot.shadow.count > 0; lot.shadow.instanceMatrix.needsUpdate = true;
    }
  }
  /** Seat under a world point: lets a seated character reach the wheel of the car it is in. */
  seatInfo(x: number, y: number, z: number): (SeatInfo & { clip: number; bump: number }) | null {
    let best: CarActor | null = null, bs = 0, bd = 0.5;
    for (const car of this.cars) { if (Math.abs(car.root.position.x - x) > 4 || Math.abs(car.root.position.z - z) > 4) continue; for (let i = 0; i < car.model.spec.seats.length; i++) { const d = car.seatPosition(i, P).distanceTo(W3.set(x, y, z)); if (d < bd) { bd = d; best = car; bs = i; } } }
    if (!best) return null; const s = best.model.spec, q = s.seats[bs];
    info.driver = bs === 0; info.steer = best.steer; info.recline = s.recline; info.wheelY = s.wheel[0] - q[1] + SEAT_HIP; info.wheelZ = s.wheel[1] - q[2]; info.wheelR = 0.18;
    info.clip = best.root.position.y + s.rail + s.roofK * 0.7; info.bump = best.heave; return info;
  }
  setQuality(q: FleetQuality) {
    const redo = q.texScale !== this.q.texScale || q.carDetail !== this.q.carDetail || q.clearcoat !== this.q.clearcoat; this.q = q; if (!redo) return;
    for (const l of this.lots.values()) { for (const m of l.mats) m.dispose(); for (const b of l.batches) for (const x of [b.body, b.glass, b.wheel]) { x.removeFromParent(); x.dispose(); } l.shadow.removeFromParent(); l.shadow.dispose(); }
    const types = [...this.lots.keys()]; this.lots.clear(); for (const t of types) this.lot(t);
  }
}
const W3 = new THREE.Vector3(), info: SeatInfo & { clip: number; bump: number } = { driver: false, steer: 0, recline: 0, wheelY: 0, wheelZ: 0, wheelR: 0.18, clip: 0, bump: 0 };
