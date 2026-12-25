// Hard-surface builder: bevelled parts with colour, roughness, metalness and glow per part, merged to one geometry.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { V3 } from './sdf.ts';

export interface Finish { c: string | number; r?: number; m?: number; glow?: number; /** texture rectangle u0, v0, u1, v1 */ tile?: readonly [number, number, number, number] }
export interface Place { at?: V3; rot?: V3; scale?: V3 | number }
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color();

export class Kit {
  /** where parts without a texture sample from */
  blank: [number, number] = [0, 0];
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private surf: number[] = []; private uv: number[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  /** Parts added inside `f` are placed by `p`. */
  group(p: Place, f: () => void) { const top = this.stack[this.stack.length - 1]; this.stack.push(top.clone().multiply(this.matrix(p).clone())); f(); this.stack.pop(); return this; }
  private matrix(p: Place) {
    const s = p.scale ?? 1; return M.compose(P.set(...(p.at ?? [0, 0, 0])), Q.setFromEuler(E.set(...(p.rot ?? [0, 0, 0]))), typeof s === 'number' ? S.set(s, s, s) : S.set(...s));
  }
  add(geo: THREE.BufferGeometry, f: Finish, p: Place = {}) {
    const m = this.stack[this.stack.length - 1].clone().multiply(this.matrix(p)), g = geo.index ? geo.toNonIndexed() : geo;
    const n = new THREE.Matrix3().getNormalMatrix(m), a = g.getAttribute('position'), b = g.getAttribute('normal'), t = g.getAttribute('uv'), v = new THREE.Vector3(), flip = m.determinant() < 0;
    C.set(f.c);
    for (let i = 0; i < a.count; i++) {
      const k = flip ? i - (i % 3) + [0, 2, 1][i % 3] : i;
      v.fromBufferAttribute(a, k).applyMatrix4(m); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(b, k).applyMatrix3(n).normalize(); this.nor.push(v.x, v.y, v.z);
      this.col.push(C.r, C.g, C.b); this.surf.push(f.r ?? 0.5, f.m ?? 0, f.glow ?? 0); if (f.tile && t) this.uv.push(f.tile[0] + (f.tile[2] - f.tile[0]) * t.getX(k), f.tile[1] + (f.tile[3] - f.tile[1]) * t.getY(k)); else this.uv.push(...this.blank);
    }
    geo.dispose(); return this;
  }
  box(w: number, h: number, d: number, bevel: number, f: Finish, p?: Place, seg = 2) { return this.add(bevel > 0 ? new RoundedBoxGeometry(w, h, d, seg, Math.min(bevel, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d), f, p); }
  /** Cylinder along y. */
  cyl(r1: number, r2: number, h: number, seg: number, f: Finish, p?: Place) { return this.add(new THREE.CylinderGeometry(r1, r2, h, seg), f, p); }
  /** Revolved profile [radius, y]. */
  lathe(pts: readonly (readonly [number, number])[], seg: number, f: Finish, p?: Place) { return this.add(new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(q[0], q[1])), seg), f, p); }
  /** Side profile in the z/y plane given as [forward, up], extruded across x with a bevel. */
  profile(pts: readonly (readonly [number, number])[], width: number, bevel: number, f: Finish, p?: Place, holes: (readonly (readonly [number, number])[])[] = [], round = 1) {
    const s = new THREE.Shape(pts.map(q => new THREE.Vector2(q[0], q[1])));
    for (const h of holes) s.holes.push(new THREE.Path(h.map(q => new THREE.Vector2(q[0], q[1]))));
    const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: round, curveSegments: 6 });
    g.translate(0, 0, -(width - bevel * 2) / 2).rotateY(Math.PI / 2); // shape x becomes -z, which is forward
    return this.add(g, f, p);
  }
  tube(pts: readonly V3[], r: number, f: Finish, seg = 16, sides = 8, closed = false) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q)), closed), seg, r, sides, closed), f); }
  /** Raw triangles; normals must match positions. */
  raw(pos: number[], nor: number[], f: Finish) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return this.add(g, f); }
  /** Appends vertices that already carry every attribute. */
  push(p: ArrayLike<number>, n: ArrayLike<number>, uv: ArrayLike<number>, c: readonly [number, number, number], s: readonly [number, number, number]) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(uv[0], uv[1]); this.col.push(...c); this.surf.push(...s);
  }
  build() {
    const g = new THREE.BufferGeometry(), a = (n: string, d: number[], k: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(d, k));
    a('position', this.pos, 3); a('normal', this.nor, 3); a('color', this.col, 3); a('aSurf', this.surf, 3); a('uv', this.uv, 2);
    g.computeBoundingSphere(); return g;
  }
}
