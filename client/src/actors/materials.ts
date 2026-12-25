// Shared material factory: one patched standard material for hard-surface kits, one for skinned characters.
import * as THREE from 'three';
import { clamp, noise3, smooth, TAU } from './util.ts';

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
const DITHER = /* glsl */`
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

let env: THREE.DataTexture | null = null;
/**
 * A night street seen by glossy paint: rows of warm lamps, shop fronts at the horizon, a cool sky and wet asphalt.
 * It is a small equirect HDR image, so curved bodywork always has something crisp to reflect.
 */
export function streetEnv() {
  if (env) return env;
  const W = 512, H = 256, d = new Float32Array(W * H * 4);
  const lamp = (u: number, v: number, cu: number, cv: number, su: number, sv: number) => { let x = Math.abs(u - cu); x = Math.min(x, 1 - x); return smooth(1.25, 0.75, Math.max(x / su, Math.abs(v - cv) / sv)); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = (H - 0.5 - j) / H, up = v * 2 - 1, o = ((H - 1 - j) * W + i) * 4;
    let r = 0.012, g = 0.018, b = 0.036;
    const glow = Math.exp(-Math.abs(up - 0.04) * 9); r += glow * 0.16; g += glow * 0.1; b += glow * 0.13;
    if (up > 0) { const t = smooth(0.9, 0.2, up) * 0.03; r += t * 0.8; g += t; b += t * 1.9; }
    // lit windows and signs in a skyline band
    const cell = Math.floor(u * 96), row = Math.floor(up * 34), sky = 0.2 + 0.16 * noise3(Math.floor(u * 22) * 3.1, 2, 5);
    if (up > 0.03 && up < sky) { const n = noise3(cell * 7.7, row * 5.3, 1.5), f = (u * 96) % 1 > 0.25 && (up * 34) % 1 > 0.35 ? 1 : 0; if (n > 0.25) { r += f * 1.3; g += f * 0.85; b += f * 0.42; } else if (n < -0.62) { r += f * 0.35; g += f * 0.8; b += f * 1.5; } r += 0.01; g += 0.012; b += 0.02; }
    for (let k = 0; k < 8; k++) { const cu = (k + 0.5) / 8, s = 0.42 + 0.2 * Math.abs(Math.sin(cu * TAU)); const w = lamp(u, up, cu, s, 0.03, 0.022); r += w * 17; g += w * 10.5; b += w * 5; }
    const n1 = lamp(u, up, 0.3, 0.1, 0.05, 0.035), n2 = lamp(u, up, 0.78, 0.13, 0.04, 0.05), top = lamp(u, up, 0.02, 0.78, 0.18, 0.05) + lamp(u, up, 0.52, 0.78, 0.18, 0.05);
    r += n1 * 5 + n2 * 0.6 + top * 0.7; g += n1 * 1 + n2 * 2.6 + top * 0.95; b += n1 * 2.4 + n2 * 5 + top * 1.5;
    if (up < 0) { const wet = Math.exp(up * 5); const c = Math.pow(Math.max(0, Math.cos(u * TAU * 8)), 30) * wet; r = 0.02 + c * 0.55 + wet * 0.05; g = 0.022 + c * 0.32 + wet * 0.04; b = 0.03 + c * 0.16 + wet * 0.05; }
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 1;
  }
  env = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType);
  env.mapping = THREE.EquirectangularReflectionMapping; env.minFilter = env.magFilter = THREE.LinearFilter; env.needsUpdate = true;
  return env;
}

export interface CharUniforms { uFade: { value: number }; uRim: { value: THREE.Color }; uHurt: { value: number } }
export function characterMaterial(tex: { map: THREE.Texture; data: THREE.Texture; glow: THREE.Texture | null }, u: CharUniforms, bump: number, clip: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ map: tex.map, bumpMap: tex.data, bumpScale: bump, roughnessMap: tex.data, metalnessMap: tex.data, metalness: 1, roughness: 1, vertexColors: true, envMap: streetEnv(), envMapIntensity: 0.75 });
  if (tex.glow) { m.emissiveMap = tex.glow; m.emissive.set(0xffffff); m.emissiveIntensity = 3.2; }
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, u); s.uniforms.uClip = clip;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSurf; varying vec3 vSurf; varying float vUp; varying float vWy;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWy = (modelMatrix * vec4(transformed, 1.0)).y;')
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvSurf = aSurf; vUp = normalize(mat3(modelMatrix) * objectNormal).y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSurf; varying float vUp; uniform float uFade; uniform vec3 uRim; uniform float uHurt; uniform float uClip; varying float vWy;${DITHER}`)
      .replace('#include <clipping_planes_fragment>', 'if (vWy > uClip) discard; if (uFade < 0.999 && ign(gl_FragCoord.xy) >= uFade) discard;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * vSurf.x, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = clamp(metalnessFactor + vSurf.y, 0.0, 1.0);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vSurf.z;
        float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        totalEmissiveRadiance += uRim * rim * (0.45 + 0.55 * saturate(vUp + 0.4)) + vec3(1.0, 0.12, 0.05) * uHurt * (0.12 + rim);`);
  };
  m.customProgramCacheKey = () => 'actor-char';
  return m;
}

export interface KitOptions { envIntensity?: number; double?: boolean; emissive?: number }
/** Vertex-coloured hard surface: attribute aSurf = roughness, metalness, glow. */
export function kitMaterial(o: KitOptions = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMap: streetEnv(), envMapIntensity: o.envIntensity ?? 1, side: o.double ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (s: Shader) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSurf; varying vec3 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSurf;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vSurf.z;');
  };
  m.customProgramCacheKey = () => 'actor-kit';
  return m;
}

/** Soft radial or directional masks shared by glows, light pools and contact shadows. */
export function maskTexture(size: number, f: (x: number, y: number) => number) {
  const d = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const v = clamp(f(((i + 0.5) / size) * 2 - 1, ((j + 0.5) / size) * 2 - 1)) * 255; d.fill(v, (j * size + i) * 4, (j * size + i) * 4 + 4); }
  const t = new THREE.DataTexture(d, size, size); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
