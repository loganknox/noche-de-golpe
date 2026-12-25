// Shared sink for all static city builders. Splits geometry in a 3x3 grid so the camera can cull what it does not see.
import * as THREE from 'three';
import { FacadeWriter, facadeMaterial } from './facade.ts';
import { Kit, kitMaterial } from './kit.ts';
import { SignAtlas, SignWriter, signMaterial } from './signs.ts';
import { CityLights } from './citylight.ts';

export class Site {
  private facades = new Map<number, FacadeWriter>(); private mains = new Map<number, Kit>(); private fines = new Map<number, Kit>();
  /** street-level solids that cast a shadow */
  readonly casters = new Kit();
  readonly atlas = new SignAtlas();
  readonly signs = new SignWriter(this.atlas); readonly neon = new SignWriter(this.atlas);
  readonly lights = new CityLights();
  readonly kitMat = kitMaterial();
  readonly facadeMat = facadeMaterial();
  /** grid cell a street position falls in; every fine mesh carries its own in userData.cell */
  key(x: number, z: number) { const c = (v: number) => Math.max(0, Math.min(2, Math.floor((v + 72) / 48))); const far = Math.max(Math.abs(x), Math.abs(z)); return far > 300 ? 13 : far > 128 ? 9 + (Math.abs(x) > Math.abs(z) ? (x > 0 ? 0 : 1) : z > 0 ? 2 : 3) : c(x) * 3 + c(z); }
  private pick<T>(m: Map<number, T>, x: number, z: number, make: () => T): T { const k = this.key(x, z); let v = m.get(k); if (!v) m.set(k, v = make()); return v; }
  facade(x: number, z: number) { return this.pick(this.facades, x, z, () => new FacadeWriter()); }
  /** large pieces, always drawn */
  kit(x: number, z: number) { return this.pick(this.mains, x, z, () => new Kit()); }
  /** small pieces, only drawn around the player on low quality, never in reflections */
  fine(x: number, z: number) { return this.pick(this.fines, x, z, () => new Kit()); }

  build(parent: THREE.Object3D): { fine: THREE.Mesh[]; neon: THREE.Mesh } {
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.matrixAutoUpdate = false; parent.add(o); return o; };
    for (const f of this.facades.values()) mesh(f.build(), this.facadeMat);
    for (const k of this.mains.values()) mesh(k.build(), this.kitMat);
    const fine = [...this.fines].map(([cell, k]) => { const o = mesh(k.build(), this.kitMat); o.userData.cell = cell; return o; });
    mesh(this.casters.build(), this.kitMat).castShadow = true;
    mesh(this.signs.build(), signMaterial(this.atlas, false));
    const neon = mesh(this.neon.build(), signMaterial(this.atlas, true));
    neon.renderOrder = 5;
    return { fine, neon };
  }
}
