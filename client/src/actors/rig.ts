// Skeleton rest pose, in metres, character facing -z with the right hand on +x. Every bone rests with identity rotation,
// so a bone's quaternion is simply the model-space turn away from this pose.
import * as THREE from 'three';
import type { V3 } from './sdf.ts';

export const BONES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'clavR', 'armR', 'foreR', 'twistR', 'handR', 'finAR', 'finBR', 'thumbR',
  'clavL', 'armL', 'foreL', 'twistL', 'handL', 'finAL', 'finBL', 'thumbL',
  'thighR', 'shinR', 'footR', 'toeR', 'thighL', 'shinL', 'footL', 'toeL',
] as const;
export type BoneName = (typeof BONES)[number];
export const B = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<BoneName, number>;

export const J = {
  hips: [0, 0.98, 0], spine: [0, 1.1, 0], chest: [0, 1.28, 0], neck: [0, 1.5, 0.018], head: [0, 1.585, 0.005],
  clav: [0.03, 1.46, 0.005], shoulder: [0.182, 1.44, 0.01], elbow: [0.362, 1.215, 0.022], wrist: [0.522, 1.013, -0.012],
  hip: [0.095, 0.94, 0], knee: [0.105, 0.51, -0.012], ankle: [0.11, 0.085, 0.018], toe: [0.115, 0.03, -0.1],
} as const satisfies Record<string, V3>;

const v = (a: V3, s = 1) => new THREE.Vector3(a[0] * s, a[1], a[2]);
/** Hand modelling frame: wrist at the origin, fingers along -y, palm facing -x (right hand), thumb towards -z. */
export const HAND = { knuckle: 0.092, finB: 0.132, thumb: [-0.004, -0.028, -0.034] as V3, grip: [-0.026, -0.084, 0.002] as V3 };
export function handRest(side: 1 | -1): THREE.Matrix4 {
  const y = v(J.wrist, side).sub(v(J.elbow, side)).normalize().negate();
  const x = new THREE.Vector3(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(v(J.wrist, side));
}

export function createSkeleton() {
  const bones = BONES.map(n => { const b = new THREE.Bone(); b.name = n; return b; });
  const pos: THREE.Vector3[] = [];
  const put = (name: BoneName, p: THREE.Vector3, parent: BoneName | null) => {
    const i = B[name]; pos[i] = p;
    if (parent) { bones[B[parent]].add(bones[i]); bones[i].position.copy(p).sub(pos[B[parent]]); } else bones[i].position.copy(p);
  };
  put('hips', v(J.hips), null); put('spine', v(J.spine), 'hips'); put('chest', v(J.chest), 'spine'); put('neck', v(J.neck), 'chest'); put('head', v(J.head), 'neck');
  for (const [S, s] of [['R', 1], ['L', -1]] as const) {
    const h = handRest(s), at = (x: number, y: number, z: number) => new THREE.Vector3(x * s, y, z).applyMatrix4(h);
    put(`clav${S}`, v(J.clav, s), 'chest'); put(`arm${S}`, v(J.shoulder, s), `clav${S}`); put(`fore${S}`, v(J.elbow, s), `arm${S}`);
    put(`twist${S}`, v(J.elbow, s).lerp(v(J.wrist, s), 0.5), `fore${S}`); put(`hand${S}`, v(J.wrist, s), `fore${S}`);
    put(`finA${S}`, at(0, -HAND.knuckle, 0), `hand${S}`); put(`finB${S}`, at(-0.004, -HAND.finB, 0), `finA${S}`); put(`thumb${S}`, at(...HAND.thumb), `hand${S}`);
    put(`thigh${S}`, v(J.hip, s), 'hips'); put(`shin${S}`, v(J.knee, s), `thigh${S}`); put(`foot${S}`, v(J.ankle, s), `shin${S}`); put(`toe${S}`, v(J.toe, s), `foot${S}`);
  }
  const inv = pos.map(p => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
  return { bones, skeleton: new THREE.Skeleton(bones, inv) };
}
