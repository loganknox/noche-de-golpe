// A player body: state in, smooth procedural motion out.
import * as THREE from 'three';
import { PLAYER, WEAPONS } from '../../../shared/constants.ts';
import type { Team, WeaponId } from '../../../shared/types.ts';
import type { Character, CharacterPose } from '../contracts.ts';
import { bodyGeometry } from './body.ts';
import { headGeometry, headTextures } from './heads.ts';
import { characterMaterial, type CharUniforms } from './materials.ts';
import { lookOf, paintBody } from './outfits.ts';
import * as P from './poses.ts';
import { F } from './poses.ts';
import { B } from './rig.ts';
import { Solver, wristFor } from './solver.ts';
import { bagGeometry } from './gear.ts';
import { weaponModels } from './weapons.ts';
import { TAU, clamp, damp, lerp, smooth, wrapPi } from './util.ts';

export interface CharacterEnv { voxel: number; texScale: number; aniso: number; kit: THREE.Material; seatInfo(x: number, y: number, z: number): (P.SeatInfo & { clip: number; bump: number }) | null; dropMag(at: THREE.Vector3, w: WeaponId): void }

const texCache = new Map<string, { body: ReturnType<ReturnType<typeof paintBody>['textures']>; head: ReturnType<typeof headTextures> }>();
export function characterTextures(team: Team, variant: number, texScale: number, aniso: number) {
  const key = `${team}${variant & 7}${texScale}`; let t = texCache.get(key);
  if (!t) {
    const head = headTextures(team, variant, texScale, aniso); for (const x of [head.map, head.data, head.glow]) if (x) x.wrapS = THREE.RepeatWrapping;
    const painter = paintBody(team, variant, texScale);
    texCache.set(key, t = { body: painter.textures(aniso, texScale === 1 ? 0.75 : 0.5), head });
  }
  return t;
}

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const GRIP_R = new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2 - 0.22), GRIP_L = GRIP_R.clone();
const CUP_L = new THREE.Quaternion().setFromAxisAngle(Y, -0.62).multiply(new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2 - 0.35));
/** palm up under the fore-end, fingers wrapping to the right */
const UNDER_L = new THREE.Quaternion().setFromAxisAngle(Y, -0.75).multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))));

/** Critically usable spring for kicks: value returns to zero. */
class Spring { x = 0; v = 0; constructor(private k: number, private c: number) {} step(dt: number) { const n = Math.ceil(dt / 0.008); for (let i = 0; i < n; i++) { const h = dt / n; this.v += (-this.k * this.x - this.c * this.v) * h; this.x += this.v * h; } return this.x; } }

export class CharacterActor implements Character {
  readonly root = new THREE.Group();
  private solver = new Solver(); private body: THREE.SkinnedMesh; private head: THREE.SkinnedMesh; private bag: THREE.Mesh;
  private gun = new THREE.Group(); private gunBody = new THREE.Mesh(); private gunMag = new THREE.Mesh();
  private u: CharUniforms; private clip = { value: 1e4 };
  private pose = P.newPose(); private tmp = P.newPose(); private fallFrom = P.newPose();
  private g: P.Gait = { phase: 0, speed: 0, dx: 0, dz: -1, move: 0, sprint: 0, aim: 0, long: 0, legYaw: 0, step: 0, lean: 0, leanX: 0, time: 0, bag: 0 };
  private w = { aim: 0, air: 0, act: 0, down: 0, jail: 0, seat: 0, dead: 0, gun: 1, bag: 0 };
  private kick = new Spring(420, 26); private kickUp = new Spring(300, 22); private hurtX = new Spring(180, 15); private hurtY = new Spring(180, 15); private land = new Spring(150, 17);
  private lastYaw = 0; private lastY = 0; private vy = 0; private fireHold = 0; private reloadT = -1; private deadT = -1; private fallDir = 1; private fallTwist = 1; private crawl = 0; private ax = 0; private az = 0; private pvx = 0; private pvz = 0; private pump = 1; private magDropped = false; private fresh = true;
  private weapon: WeaponId = 'pistol'; private swap = 1; private muzzleAt = new THREE.Vector3(); private wp = new THREE.Vector3(); private wq = new THREE.Quaternion();
  readonly size: number;

  constructor(private scene: THREE.Scene, private env: CharacterEnv, readonly team: Team, variant: number, readonly isLocal: boolean, private onDispose: (c: CharacterActor) => void) {
    const look = lookOf(team, variant), tex = characterTextures(team, variant, env.texScale, env.aniso);
    this.size = look.size; this.g.time = variant * 3.7;
    this.u = { uFade: { value: 1 }, uRim: { value: new THREE.Color(team === 'robbers' ? 0xff9a3c : 0x3f8cff).multiplyScalar(team === 'robbers' ? 0.2 : 0.24) }, uHurt: { value: 0 } };
    const mk = (geo: THREE.BufferGeometry, t: typeof tex.body, bump: number) => {
      const m = characterMaterial(t, this.u, bump, this.clip), s = new THREE.SkinnedMesh(geo, m);
      s.bind(this.solver.skeleton, new THREE.Matrix4()); s.castShadow = s.receiveShadow = true; s.boundingSphere = geo.boundingSphere!.clone(); this.root.add(s); return s;
    };
    this.root.add(this.solver.bones[0]);
    this.body = mk(bodyGeometry(look.outfit, env.voxel), tex.body, 2.2); this.head = mk(headGeometry(team, variant, env.voxel), tex.head, 1.6);
    this.bag = new THREE.Mesh(bagGeometry(), env.kit); this.bag.castShadow = true; this.bag.visible = false; this.solver.bones[B.chest].add(this.bag);
    this.gunBody.material = this.gunMag.material = env.kit; this.gunBody.castShadow = true; this.gun.add(this.gunBody, this.gunMag); this.root.add(this.gun); this.setWeapon('pistol');
    this.root.scale.setScalar(look.size); this.root.rotation.order = 'YXZ'; scene.add(this.root);
  }
  private setWeapon(w: WeaponId) { const m = weaponModels()[w]; this.weapon = w; this.gunBody.geometry = m.body; this.gunMag.geometry = m.mag; }
  rebuild(env: CharacterEnv, variant: number) {
    const look = lookOf(this.team, variant), t = characterTextures(this.team, variant, env.texScale, env.aniso);
    this.env = env; this.body.geometry = bodyGeometry(look.outfit, env.voxel); this.head.geometry = headGeometry(this.team, variant, env.voxel);
    for (const [mesh, x] of [[this.body, t.body], [this.head, t.head]] as const) { const m = mesh.material as THREE.MeshStandardMaterial; m.map = x.map; m.bumpMap = m.roughnessMap = m.metalnessMap = x.data; if (x.glow) m.emissiveMap = x.glow; }
  }

  update(dt: number, p: CharacterPose) {
    this.root.visible = p.visible; if (!p.visible) { this.fresh = true; return; }
    dt = Math.min(dt, 0.1);
    const g = this.g, w = this.w, s = Math.sin(p.yaw), c = Math.cos(p.yaw), model = weaponModels()[this.weapon];
    if (this.fresh) { this.fresh = false; this.lastYaw = p.yaw; this.lastY = p.y; this.pvx = p.vx; this.pvz = p.vz; g.legYaw = 0; }
    this.root.position.set(p.x, p.y, p.z); this.root.rotation.y = p.yaw;
    g.time += dt;

    // --- motion in the character's own frame
    const speed = Math.hypot(p.vx, p.vz), alive = p.life === 'alive', foot = alive && !p.seated;
    const mx = p.vx * c - p.vz * s, mz = p.vx * s + p.vz * c;
    const k = 1 - Math.exp(-dt * 9); this.ax += ((p.vx - this.pvx) / dt - this.ax) * k; this.az += ((p.vz - this.pvz) / dt - this.az) * k; this.pvx = p.vx; this.pvz = p.vz;
    if (speed > 0.25) { const a = Math.atan2(g.dx, g.dz), b = Math.atan2(mx, mz), n = a + wrapPi(b - a) * (1 - Math.exp(-dt * 14)); g.dx = Math.sin(n); g.dz = Math.cos(n); }
    g.move = damp(g.move, foot && speed > 0.3 ? 1 : 0, 11, dt); g.speed = damp(g.speed, Math.max(speed, 1.2), 14, dt);
    // forward travel advances the cycle by exactly the ground covered; walking backwards rewinds nothing because feet follow the velocity
    if (p.grounded) g.phase = (g.phase + (speed * dt) / P.strideLength(g.speed) / this.size) % 1;
    g.sprint = damp(g.sprint, p.sprinting && foot ? 1 : 0, 8, dt); g.long = damp(g.long, model.long ? 1 : 0, 10, dt); g.bag = damp(g.bag, p.hasBag ? 1 : 0, 6, dt);
    g.lean = damp(g.lean, clamp(0.02 + speed * 0.038 + g.sprint * 0.2, 0, 0.56) * g.move, 8, dt); g.leanX = damp(g.leanX, clamp((this.ax * c - this.az * s) * -0.006, -0.16, 0.16), 8, dt);
    // turning on the spot: feet stay planted, then step round
    const turn = wrapPi(p.yaw - this.lastYaw); this.lastYaw = p.yaw;
    g.legYaw = clamp(g.legYaw - turn, -1.15, 1.15); if (Math.abs(g.legYaw) > 0.75) g.step = 1; if (g.move > 0.3 || Math.abs(g.legYaw) < 0.03) g.step = damp(g.step, 0, 12, dt);
    g.legYaw = damp(g.legYaw, 0, g.move > 0.3 ? 12 : g.step > 0.5 ? 8 : 0, dt); if (g.step > 0.5 && Math.abs(g.legYaw) < 0.06) g.step = 0.49;
    const vy = (p.y - this.lastY) / dt; this.lastY = p.y;
    if (p.grounded && w.air > 0.5 && this.vy < -2) this.land.v += clamp(this.vy * 0.22, -2.6, 0); if (Math.abs(vy) < 40) this.vy = damp(this.vy, p.grounded ? 0 : vy, 30, dt);

    // --- state weights
    if (p.firing && alive) this.fireHold = 0.55; else this.fireHold -= dt;
    const busy = p.interacting && foot, wantAim = alive && !busy && (p.aiming || this.fireHold > 0) && this.reloadT < 0;
    w.aim = damp(w.aim, wantAim ? 1 : 0, wantAim ? 20 : 8, dt); w.air = damp(w.air, foot && !p.grounded ? 1 : 0, 13, dt); w.act = damp(w.act, busy ? 1 : 0, 11, dt);
    w.down = damp(w.down, p.life === 'downed' ? 1 : 0, 6, dt); w.jail = damp(w.jail, p.life === 'jailed' ? 1 : 0, 6, dt); w.seat = damp(w.seat, p.seated ? 1 : 0, 30, dt);
    const armed = alive && !busy && (!p.seated || p.aiming || this.fireHold > 0); w.gun = damp(w.gun, armed ? 1 : 0, 14, dt); w.bag = damp(w.bag, p.hasBag ? 1 : 0, 10, dt);
    g.aim = w.aim;
    if (p.weapon !== this.weapon) { this.swap = damp(this.swap, 0, 22, dt); if (this.swap < 0.08) { this.setWeapon(p.weapon); this.reloadT = -1; } } else this.swap = damp(this.swap, 1, 13, dt);
    if (p.reloading && this.reloadT < 0) { this.reloadT = 0; this.magDropped = false; } else if (!p.reloading) this.reloadT = -1; else this.reloadT = Math.min(1, this.reloadT + dt / WEAPONS[this.weapon].reload);
    this.pump = Math.min(1, this.pump + dt / 0.55);

    // --- layers
    const pose = this.pose, tmp = this.tmp, solver = this.solver;
    P.locomotion(pose, g);
    if (w.air > 0.005) { P.airborne(tmp, this.vy, g.time); P.mix(pose, tmp, w.air); }
    pose[F.hip + 1] += clamp(this.land.step(dt), -0.3, 0.05); pose[F.spine] += this.land.x * 0.9;
    const hx = this.hurtX.step(dt), hy = this.hurtY.step(dt); pose[F.chest] += hx * 0.6; pose[F.spine + 2] += hy * 0.5; pose[F.head] += hx; pose[F.head + 2] += hy;
    const pitch = clamp(p.pitch, -1.2, 1.2), look = foot ? pitch : 0;
    pose[F.spine] += look * 0.14 * w.aim; pose[F.chest] += look * 0.3 * w.aim; pose[F.neck] += look * 0.25; pose[F.head] += look * lerp(0.4, 0.25, w.aim);
    pose[F.head + 2] -= 0.1 * w.aim * g.long; pose[F.clavR] += 0.12 * w.aim; pose[F.clavL] += 0.2 * w.aim;
    const overlay = (weight: number, f: () => void) => { if (weight < 0.004) return; tmp.set(pose); f(); P.mix(pose, tmp, weight); };
    overlay(w.act, () => P.interacting(tmp, g.time));
    let clipY = 1e4;
    const seat = p.seated ? this.env.seatInfo(p.x, p.y, p.z) : null;
    overlay(w.seat, () => { P.seated(tmp, seat ?? { driver: false, steer: 0, recline: 0.15, wheelY: 0.7, wheelZ: -0.42, wheelR: 0.18 }, g.time, seat?.bump ?? 0); if (seat) clipY = seat.clip; });
    this.clip.value = clipY;
    if (p.life === 'downed') this.crawl = (this.crawl + (speed * dt) / 0.75) % 1;
    overlay(w.down, () => P.crawling(tmp, this.crawl, smooth(0.05, 0.4, speed), g.time)); overlay(w.jail, () => P.kneeling(tmp, g.time));
    if (p.life === 'dead') {
      if (this.deadT < 0) { this.deadT = 0; this.fallFrom.set(pose); this.fallDir = mz > 1.5 ? -1 : Math.sin(g.time * 57) > -0.25 ? 1 : -1; if (speed > 3) this.fallDir = mz < 0 ? -1 : 1; this.fallTwist = Math.sin(g.time * 91) > 0 ? 1 : -1; }
      this.deadT += dt; P.falling(tmp, this.fallFrom, this.deadT, this.fallDir, this.fallTwist); P.mix(pose, tmp, smooth(0, 0.12, this.deadT));
    } else this.deadT = -1;

    solver.trunk(pose);
    this.holdWeapon(dt, p, model);
    // no hand through the thighs and no foot under the floor
    pose[F.footR + 1] = Math.max(0.06, pose[F.footR + 1]); pose[F.footL + 1] = Math.max(0.06, pose[F.footL + 1]);
    solver.limbs(pose);

    this.bag.visible = w.bag > 0.05; this.bag.scale.setScalar(Math.max(0.01, w.bag)); this.u.uHurt.value = damp(this.u.uHurt.value, 0, 7, dt);
    this.root.updateMatrixWorld(true);
    this.muzzleAt.copy(model.muzzle).applyMatrix4(this.gun.matrixWorld);
  }

  /** Places the weapon from the aim, then sends both hands to it. */
  private holdWeapon(dt: number, p: CharacterPose, model: ReturnType<typeof weaponModels>[WeaponId]) {
    const g = this.g, w = this.w, pose = this.pose, sv = this.solver, chest = sv.mp[B.neck], long = model.long;
    const hold = w.gun * this.swap * (1 - w.air * 0.4), gunScale = smooth(0.1, 0.5, w.gun) * smooth(0, 0.4, this.swap);
    this.gun.visible = gunScale > 0.02; this.gun.scale.setScalar(Math.max(0.01, gunScale));
    const rec = this.kick.step(dt), up = this.kickUp.step(dt), pitch = clamp(p.pitch, -1.2, 1.2), sway = Math.sin(g.phase * TAU * 2) * g.move, cross = Math.cos(g.phase * TAU) * g.move, breathe = Math.sin(g.time * 1.9);
    // aim: weapon hangs from a point near the collarbone that turns with the pitch
    const cp = Math.cos(pitch), sp = Math.sin(pitch), ax = long ? 0.112 : 0.035, ay = long ? -0.075 : 0.012, az = this.weapon === 'shotgun' ? -0.33 : long ? -0.3 : -0.5;
    v1.set(chest.x + ax + cross * 0.004, chest.y + ay * cp - az * sp + sway * 0.004, chest.z * 0.6 + az * cp + ay * sp + rec); e1.set(pitch + up, 0, 0, 'YXZ'); q1.setFromEuler(e1);
    // ready: muzzle low and across the body
    const pist = !long, run = g.sprint;
    v2.set(chest.x + (pist ? 0.07 : 0.13) + cross * 0.02, chest.y - (pist ? 0.33 : 0.27) + sway * 0.012 + breathe * 0.004 + run * 0.05, chest.z - (pist ? 0.29 : 0.21) + cross * 0.015);
    e1.set(lerp(pist ? -0.75 : -0.55, 0.25, run * +long) + sway * 0.03 + up * 0.5, lerp(pist ? 0.35 : 0.62, 1.0, run * +long) + cross * 0.06, long ? -0.12 : 0, 'YXZ'); q2.setFromEuler(e1);
    let rl = 0;
    if (this.reloadT >= 0) { const t = this.reloadT; rl = smooth(0, 0.12, t) * smooth(1, 0.88, t); v2.lerp(v1, 0.55); v2.y -= 0.05; e1.set(0.32, 0.35, long ? 0.35 : 0.5, 'YXZ'); q2.setFromEuler(e1); }
    const aim = w.aim * (1 - w.act);
    this.wp.copy(v2).lerp(v1, aim); this.wq.copy(q2).slerp(q1, aim);
    this.gun.position.copy(this.wp); this.gun.quaternion.copy(this.wq);
    if (hold < 0.01) return;

    const put = (right: boolean, point: THREE.Vector3, turn: THREE.Quaternion, weight: number, curl: number, thumb: number, poleY: number) => {
      const ho = right ? F.handR : F.handL, qo = right ? F.quatR : F.quatL, po = right ? F.poleR : F.poleL, sd = right ? 1 : -1; const t = this.tmp;
      q2.copy(this.wq).multiply(turn); v2.copy(point).applyQuaternion(this.wq).add(this.wp); wristFor(v2, q2, sd, v2);
      t.set(pose); v2.toArray(t, ho); q2.toArray(t, qo); P.set3(t, po, sd * 0.62, poleY, 0.45); t[right ? F.curlR : F.curlL] = curl; t[right ? F.thumbR : F.thumbL] = thumb;
      P.mix(pose, t, weight, ho, po + 3); P.mix(pose, t, weight, right ? F.curlR : F.curlL, (right ? F.curlR : F.curlL) + 1); P.mix(pose, t, weight, right ? F.thumbR : F.thumbL, (right ? F.thumbR : F.thumbL) + 1);
    };
    // one-handed pistol while sprinting: the gun rides in the swinging right hand
    const oneHand = pist ? run * (1 - aim) : 0;
    if (oneHand > 0.01) { q2.fromArray(pose, F.quatR).normalize(); q1.copy(q2).multiply(tmpQ.copy(GRIP_R).invert()); this.wq.slerp(q1, oneHand); v1.fromArray(pose, F.handR); v2.set(-0.026, -0.084, 0).applyQuaternion(q2).add(v1); v1.copy(model.grip).applyQuaternion(this.wq); v2.sub(v1); this.wp.lerp(v2, oneHand); this.gun.position.copy(this.wp); this.gun.quaternion.copy(this.wq); }
    put(true, model.grip, GRIP_R, hold, 1.28, 0.75, long ? -0.55 - 0.2 * (1 - aim) : -0.9);
    // support hand, or its trip to the belt and back while reloading
    const sup = v1.copy(model.support), mag = this.gunMag; mag.position.set(0, 0, 0); mag.visible = true;
    let turn = model.hold === 'cup' ? CUP_L : model.hold === 'grip' ? GRIP_L : UNDER_L, curl = model.hold === 'under' ? 0.72 : 1.15;
    if (this.weapon === 'shotgun') { const t = this.pump, pull = smooth(0.25, 0.45, t) * smooth(0.85, 0.6, t) * 0.085; mag.position.z = pull; sup.z += pull; }
    if (rl > 0) {
      const t = this.reloadT; belt.set(-0.14, chest.y - 0.45, chest.z - 0.13).sub(this.wp).applyQuaternion(q2.copy(this.wq).invert());
      if (this.weapon === 'shotgun') { const n = (t * 5) % 1, d = smooth(0, 0.45, n) * smooth(1, 0.55, n); port.set(-0.005, 0.03, -0.03); sup.lerpVectors(belt, port, d); curl = 0.95; }
      else {
        port.copy(this.weapon === 'smg' ? port.set(0, -0.06, -0.1) : port.set(0, -0.075, 0.03));
        if (t < 0.18) sup.lerp(port, smooth(0, 0.16, t)); else if (t < 0.42) sup.lerpVectors(port, belt, smooth(0.18, 0.42, t)); else if (t < 0.74) sup.lerpVectors(belt, port, smooth(0.46, 0.74, t)); else sup.lerpVectors(port, sup.clone(), smooth(0.8, 1, t));
        curl = 1.05; turn = GRIP_L; mag.visible = t < 0.18 || t > 0.46;
        if (t >= 0.18 && t < 0.74) mag.position.copy(sup).sub(port); if (t >= 0.18 && !this.magDropped) { this.magDropped = true; this.env.dropMag(this.muzzleAt, this.weapon); }
      }
    }
    put(false, sup, turn, hold * (1 - oneHand) * (1 - w.seat * 0.9), curl, 0.45, long ? -0.95 : -0.85);
  }

  muzzle(out: THREE.Vector3) { return out.copy(this.muzzleAt); }
  /** shell ejection point and sideways direction */
  recoil() { const r = WEAPONS[this.weapon].recoil; this.fireHold = 0.6; this.w.aim = Math.max(this.w.aim, 0.75); this.kick.v += 0.55 + r * 55; this.kickUp.v += 1.1 + r * 110; this.pump = 0; this.hurtX.v += r * 18; }
  flinch() { this.hurtX.v += 2.2 + Math.sin(this.g.time * 71); this.hurtY.v += Math.sin(this.g.time * 133) * 3; this.u.uHurt.value = 0.8; }
  setOpacity(a: number) { this.u.uFade.value = a; this.body.castShadow = this.head.castShadow = a > 0.05; this.gun.traverse(o => { if (o instanceof THREE.Mesh) o.visible = a > 0.45; }); }
  dispose() { this.scene.remove(this.root); (this.body.material as THREE.Material).dispose(); (this.head.material as THREE.Material).dispose(); this.solver.skeleton.dispose(); this.onDispose(this); }
  get height() { return PLAYER.height * this.size; }
}
const tmpQ = new THREE.Quaternion(), belt = new THREE.Vector3(), port = new THREE.Vector3();
