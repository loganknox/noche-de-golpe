// Half-resolution mirror of the street, taken from below the wet ground plane.
import * as THREE from 'three';
import { U } from './atmosphere.ts';

export class PlanarReflection {
  readonly target: THREE.WebGLRenderTarget;
  readonly matrix = { value: new THREE.Matrix4() };
  height = 0.05;
  private cam = new THREE.PerspectiveCamera();
  private plane = new THREE.Plane(); private clip = new THREE.Vector4(); private q = new THREE.Vector4();
  private size = new THREE.Vector2(); private eye = new THREE.Vector3(); private look = new THREE.Vector3(); private up = new THREE.Vector3();
  constructor() {
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  }
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, hidden: THREE.Object3D[]) {
    renderer.getDrawingBufferSize(this.size);
    const w = Math.max(2, this.size.x >> 1), h = Math.max(2, this.size.y >> 1);
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const e = camera.matrixWorld.elements, y = this.height, c = this.cam;
    this.eye.set(e[12], 2 * y - e[13], e[14]);
    this.look.set(-e[8], e[9], -e[10]).add(this.eye);
    c.up.copy(this.up.set(e[4], -e[5], e[6])).negate(); // keeps handedness, the image comes out mirrored in x
    c.position.copy(this.eye); c.lookAt(this.look); c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix); c.far = camera.far;
    this.matrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // oblique near plane, so nothing below the street leaks into the mirror
    this.plane.set(this.up.set(0, 1, 0), -y).applyMatrix4(c.matrixWorldInverse);
    const p = c.projectionMatrix.elements, q = this.q, k = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    q.set((Math.sign(k.x) + p[8]) / p[0], (Math.sign(k.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    k.multiplyScalar(2 / k.dot(q));
    p[2] = k.x; p[6] = k.y; p[10] = k.z + 1; p[14] = k.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    const before = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
    for (const o of hidden) o.visible = false;
    renderer.shadowMap.autoUpdate = false; U.uMirror.value = 1;
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, c);
    U.uMirror.value = 0; renderer.shadowMap.autoUpdate = auto;
    for (const o of hidden) o.visible = true;
    renderer.setRenderTarget(before);
  }
}
