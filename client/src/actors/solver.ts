// Turns a pose vector into bone rotations: forward kinematics for the trunk, two-bone IK for arms and legs.
import * as THREE from 'three';
import { B, BONES, HAND, J, createSkeleton, handRest, type BoneName } from './rig.ts';
import { F, type Pose } from './poses.ts';
import { clamp } from './util.ts';

const Q = () => new THREE.Quaternion(), V = () => new THREE.Vector3();
const v = (a: readonly number[], s = 1) => new THREE.Vector3(a[0] * s, a[1], a[2]);
const X = new THREE.Vector3(1, 0, 0), YX = 'YXZ' as const;
const e = new THREE.Euler(), m4 = new THREE.Matrix4(), t1 = V(), t2 = V(), t3 = V(), dir = V(), pole = V(), nrm = V(), mid = V(), q1 = Q(), q2 = Q();

const frame = (d: THREE.Vector3, n: THREE.Vector3, out: THREE.Quaternion) => { t3.crossVectors(d, n); return out.setFromRotationMatrix(m4.makeBasis(d, n, t3)); };

class Limb {
  private lenA: number; private lenB: number; private invA = Q(); private invB = Q();
  readonly qa = Q(); readonly qb = Q(); readonly end = V(); readonly start = V(); readonly joint = V();
  constructor(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, restPole: THREE.Vector3) {
    const da = b.clone().sub(a), db = c.clone().sub(b); this.lenA = da.length(); this.lenB = db.length(); da.normalize(); db.normalize();
    const n = V().crossVectors(da, restPole).normalize(); frame(da, n, this.invA).invert();
    n.addScaledVector(db, -n.dot(db)).normalize(); frame(db, n, this.invB).invert();
  }
  /** Reaches from `from` to `to`, bending towards `towards`. */
  solve(from: THREE.Vector3, to: THREE.Vector3, towards: THREE.Vector3) {
    const { lenA: a, lenB: b } = this;
    this.start.copy(from); dir.copy(to).sub(from); const d = clamp(dir.length(), Math.abs(a - b) + 0.02, (a + b) * 0.9985); dir.normalize();
    pole.copy(towards).addScaledVector(dir, -towards.dot(dir)); if (pole.lengthSq() < 1e-6) pole.set(0, 0, 1); pole.normalize();
    const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sin = Math.sqrt(1 - cos * cos);
    mid.copy(from).addScaledVector(dir, a * cos).addScaledVector(pole, a * sin); this.joint.copy(mid); this.end.copy(from).addScaledVector(dir, d);
    nrm.crossVectors(dir, pole).normalize();
    frame(t1.copy(mid).sub(from).normalize(), nrm, this.qa).multiply(this.invA); frame(t2.copy(this.end).sub(mid).normalize(), nrm, this.qb).multiply(this.invB);
  }
}

export class Solver {
  readonly bones: THREE.Bone[]; readonly skeleton: THREE.Skeleton;
  /** model-space bone turns and origins */
  readonly mq = BONES.map(Q); readonly mp = BONES.map(V);
  private offset: THREE.Vector3[]; private parent: number[];
  private arms: Limb[]; private legs: Limb[]; private handInv: THREE.Quaternion[]; private curlAxis: THREE.Vector3[]; private foreAxis: THREE.Vector3[];
  constructor() {
    const s = createSkeleton(); this.bones = s.bones; this.skeleton = s.skeleton; this.bones[B.head].scale.setScalar(1.09);
    this.offset = s.bones.map(b => b.position.clone()); this.parent = s.bones.map(b => (b.parent ? s.bones.indexOf(b.parent as THREE.Bone) : -1));
    const back = new THREE.Vector3(0, 0, 1), front = new THREE.Vector3(0, 0, -1);
    this.arms = [1, -1].map(k => new Limb(v(J.shoulder, k), v(J.elbow, k), v(J.wrist, k), back)); this.legs = [1, -1].map(k => new Limb(v(J.hip, k), v(J.knee, k), v(J.ankle, k), front));
    this.handInv = [1, -1].map(k => Q().setFromRotationMatrix(handRest(k as 1 | -1)).invert());
    this.curlAxis = [1, -1].map(k => new THREE.Vector3(0, 0, 1).transformDirection(handRest(k as 1 | -1))); this.foreAxis = [1, -1].map(k => v(J.wrist, k).sub(v(J.elbow, k)).normalize());
  }
  private fk(b: number) { const p = this.parent[b]; if (p < 0) return; this.mq[b].multiplyQuaternions(this.mq[p], this.bones[b].quaternion); this.mp[b].copy(this.offset[b]).applyQuaternion(this.mq[p]).add(this.mp[p]); }
  private local(b: number, model: THREE.Quaternion) { const p = this.parent[b]; this.bones[b].quaternion.copy(this.mq[p]).invert().multiply(model); this.fk(b); }
  private bend(name: BoneName, p: Pose, o: number) { const b = B[name]; this.bones[b].quaternion.setFromEuler(e.set(p[o], p[o + 1], p[o + 2], YX)); this.fk(b); }

  trunk(p: Pose) {
    const h = B.hips; this.bones[h].position.set(p[F.hip], p[F.hip + 1], p[F.hip + 2]); this.bones[h].quaternion.setFromEuler(e.set(p[F.hipR], p[F.hipR + 1], p[F.hipR + 2], YX));
    this.mp[h].copy(this.bones[h].position); this.mq[h].copy(this.bones[h].quaternion);
    this.bend('spine', p, F.spine); this.bend('chest', p, F.chest); this.bend('neck', p, F.neck); this.bend('head', p, F.head);
    for (const [k, S] of [[0, 'R'], [1, 'L']] as const) { const b = B[`clav${S}`], r = p[k ? F.clavL : F.clavR]; this.bones[b].quaternion.setFromEuler(e.set(0, (k ? -1 : 1) * r * 0.9, (k ? -1 : 1) * r, YX)); this.fk(b); this.fk(B[`arm${S}`]); }
  }
  limbs(p: Pose) {
    for (const [k, S, sd] of [[0, 'R', 1], [1, 'L', -1]] as const) {
      const hp = k ? F.handL : F.handR, qo = k ? F.quatL : F.quatR, po = k ? F.poleL : F.poleR, arm = this.arms[k];
      const A = B[`arm${S}`], Fo = B[`fore${S}`], T = B[`twist${S}`], H = B[`hand${S}`];
      arm.solve(this.mp[A], t1.fromArray(p, hp).clone(), t2.fromArray(p, po).clone());
      this.local(A, arm.qa); this.local(Fo, arm.qb);
      // forearm twist follows the wrist so the sleeve does not wring
      q1.fromArray(p, qo).normalize().multiply(this.handInv[k]); q2.copy(arm.qb).invert().multiply(q1);
      const ax = this.foreAxis[k], tw = 2 * Math.atan2(q2.x * ax.x + q2.y * ax.y + q2.z * ax.z, q2.w), a = tw > Math.PI ? tw - 2 * Math.PI : tw < -Math.PI ? tw + 2 * Math.PI : tw;
      this.bones[T].quaternion.setFromAxisAngle(ax, clamp(a, -2.2, 2.2) * 0.85); this.fk(T); this.local(H, q1);
      const c = p[k ? F.curlL : F.curlR], th = p[k ? F.thumbL : F.thumbR], cz = this.curlAxis[k];
      this.bones[B[`finA${S}`]].quaternion.setFromAxisAngle(cz, -sd * c * 0.95); this.bones[B[`finB${S}`]].quaternion.setFromAxisAngle(cz, -sd * c * 1.25); this.bones[B[`thumb${S}`]].quaternion.setFromAxisAngle(cz, -sd * th * 0.9);

      const fo = k ? F.footL : F.footR, leg = this.legs[k], Th = B[`thigh${S}`], Sh = B[`shin${S}`], Ft = B[`foot${S}`];
      this.fk(Th); leg.solve(this.mp[Th], t1.fromArray(p, fo).clone(), t2.fromArray(p, k ? F.kneeL : F.kneeR).clone());
      this.local(Th, leg.qa); this.local(Sh, leg.qb); this.local(Ft, q1.setFromEuler(e.set(p[fo + 3], p[fo + 4], 0, YX))); this.bones[B[`toe${S}`]].quaternion.setFromAxisAngle(X, p[k ? F.toeL : F.toeR]);
    }
  }
}
/** Wrist position that puts the palm of a hand turned by `q` on `point`. */
export function wristFor(point: THREE.Vector3, q: THREE.Quaternion, side: 1 | -1, out: THREE.Vector3) { t3.set(-HAND.grip[0] * side, -HAND.grip[1], -HAND.grip[2]).applyQuaternion(q); return out.copy(point).add(t3); }
