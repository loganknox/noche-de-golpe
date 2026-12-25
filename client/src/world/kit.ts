// Geometry writer for everything that is not a facade: one vertex format, one material, so whole districts merge into a few draws.
import * as THREE from 'three';
import { U } from './atmosphere.ts';

/** Procedural surface patterns resolved in the kit fragment shader. */
export const PAT = {
  plain: 0, marble: 1, brick: 2, concrete: 3, wood: 4, steel: 5, tile: 6, corrugated: 7, rust: 8, leaf: 9,
  boxes: 10, ashlar: 11, hazard: 12, stripes: 13, checker: 14, hedge: 15,
} as const;
/** How the emission of a vertex changes over time. */
export const GLOW = { steady: 0, neon: 1, beacon: 2, red: 3, amber: 4, green: 5, alarm: 6, police: 7 } as const;

export interface Mat { c: number; r: number; m?: number; p?: number; e?: number; g?: number }

const col = new THREE.Color(), v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();

export class Kit {
  private pos: number[] = []; private nor: number[] = []; private color: number[] = [];
  private surf: number[] = []; private glow: number[] = []; private idx: number[] = [];
  private m = new THREE.Matrix4(); private stack: THREE.Matrix4[] = [];
  private cur: [number, number, number, number, number, number, number, number] = [1, 1, 1, 0.8, 0, 0, 0, 0];
  get triangles() { return this.idx.length / 3; }

  mat(s: Mat): this {
    col.setHex(s.c);
    this.cur = [col.r, col.g, col.b, s.r, s.m ?? 0, s.p ?? 0, s.e ?? 0, s.g ?? 0];
    return this;
  }
  /** Run fn with the origin moved to x,y,z and turned by yaw (same convention as the game: yaw 0 looks to -z). */
  at(x: number, y: number, z: number, yaw: number, fn: () => void): this {
    this.stack.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z));
    fn();
    this.m = this.stack.pop()!;
    return this;
  }
  transform(t: THREE.Matrix4, fn: () => void): this {
    this.stack.push(this.m.clone()); this.m.multiply(t); fn(); this.m = this.stack.pop()!;
    return this;
  }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    v.set(x, y, z).applyMatrix4(this.m); n.set(nx, ny, nz).applyMatrix3(nm.getNormalMatrix(this.m)).normalize();
    this.pos.push(v.x, v.y, v.z); this.nor.push(n.x * 127, n.y * 127, n.z * 127);
    const c = this.cur;
    this.color.push(c[0] * 65535, c[1] * 65535, c[2] * 65535); this.surf.push(c[3] * 255, c[4] * 255, c[5], 0); this.glow.push(c[6], c[7]);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  /** Corners counter-clockwise seen from the front. */
  quad(a: number[], b: number[], c: number[], d: number[]): this {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const i = this.vert(a[0], a[1], a[2], nx, ny, nz);
    this.vert(b[0], b[1], b[2], nx, ny, nz); this.vert(c[0], c[1], c[2], nx, ny, nz); this.vert(d[0], d[1], d[2], nx, ny, nz);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return this;
  }
  /** Axis-aligned box. skip removes faces: x X y Y z Z = negative and positive sides. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skip = ''): this {
    if (!skip.includes('Z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    if (!skip.includes('z')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    if (!skip.includes('X')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    if (!skip.includes('x')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    if (!skip.includes('Y')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (!skip.includes('y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    return this;
  }
  /** Rectangle facing local +z, with an optional rectangular hole. */
  panel(u0: number, u1: number, v0: number, v1: number, z = 0, hole?: [number, number, number, number]): this {
    const q = (a: number, b: number, c: number, d: number) => { if (b - a > 1e-3 && d - c > 1e-3) this.quad([a, c, z], [b, c, z], [b, d, z], [a, d, z]); };
    if (!hole) { q(u0, u1, v0, v1); return this; }
    q(u0, hole[0], v0, v1); q(hole[1], u1, v0, v1); q(hole[0], hole[1], v0, hole[2]); q(hole[0], hole[1], hole[3], v1);
    return this;
  }
  /** Flat disc facing local +z. */
  disc(x: number, y: number, z: number, r: number, seg = 12): this {
    const c = this.vert(x, y, z, 0, 0, 1);
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.vert(x + Math.cos(a) * r, y + Math.sin(a) * r, z, 0, 0, 1); if (i) this.tri(c, c + i, c + i + 1); }
    return this;
  }
  /** Box centred on x,z standing on y. */
  slab(x: number, y: number, z: number, w: number, h: number, d: number, skip = ''): this {
    return this.box(x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, skip);
  }
  /** Box with chamfered vertical and top edges: catches light along the silhouette. */
  chamfer(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, b = 0.03): this {
    const ring = (y: number, i: number) => [[x0 + b + i, y, z1 - i], [x1 - b - i, y, z1 - i], [x1 - i, y, z1 - b - i], [x1 - i, y, z0 + b + i], [x1 - b - i, y, z0 + i], [x0 + b + i, y, z0 + i], [x0 + i, y, z0 + b + i], [x0 + i, y, z1 - b - i]];
    const lo = ring(y0, 0), mid = ring(y1 - b, 0), hi = ring(y1, b);
    for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; this.quad(lo[i], lo[j], mid[j], mid[i]); this.quad(mid[i], mid[j], hi[j], hi[i]); }
    const s = this.vert(hi[0][0], y1, hi[0][2], 0, 1, 0);
    for (let i = 1; i < 8; i++) this.vert(hi[i][0], y1, hi[i][2], 0, 1, 0);
    for (let i = 1; i < 7; i++) this.tri(s, s + i, s + i + 1);
    return this;
  }
  /** Lathe around the local y axis. profile: [radius, y] from bottom to top. */
  lathe(x: number, z: number, profile: [number, number][], seg = 12, arc = Math.PI * 2, from = 0): this {
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, y0] = profile[k], [r1, y1] = profile[k + 1], dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1;
      const base = this.pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = from + (i / seg) * arc, s = Math.sin(a), c = Math.cos(a);
        this.vert(x + s * r0, y0, z + c * r0, s * dy / l, -dr / l, c * dy / l);
        this.vert(x + s * r1, y1, z + c * r1, s * dy / l, -dr / l, c * dy / l);
      }
      for (let i = 0; i < seg; i++) { const q = base + i * 2; this.idx.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    }
    return this;
  }
  cyl(x: number, z: number, y0: number, y1: number, r: number, r1 = r, seg = 10, caps = true): this {
    const p: [number, number][] = [[r, y0], [r1, y1]];
    if (caps) { p.unshift([0, y0]); p.push([0, y1]); }
    return this.lathe(x, z, p, seg);
  }
  /** Round bar between two points. */
  bar(a: [number, number, number], b: [number, number, number], r: number, seg = 6): this {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    const t = new THREE.Matrix4().compose(new THREE.Vector3(...a), q, new THREE.Vector3(1, 1, 1));
    return this.transform(t, () => this.lathe(0, 0, [[r, 0], [r, len]], seg));
  }
  sphere(x: number, y: number, z: number, r: number, seg = 10, sy = 1): this {
    const p: [number, number][] = [];
    const rows = Math.max(4, seg >> 1);
    for (let i = 0; i <= rows; i++) { const a = -Math.PI / 2 + (i / rows) * Math.PI; p.push([Math.cos(a) * r, y + Math.sin(a) * r * sy]); }
    return this.lathe(x, z, p, seg);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.nor), 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint16Array(this.color), 3, true));
    g.setAttribute('aSurf', new THREE.BufferAttribute(new Uint8Array(this.surf), 4, false));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    this.pos = []; this.nor = []; this.color = []; this.surf = []; this.glow = []; this.idx = [];
    return g;
  }
}

export const glowGLSL = /* glsl */`
float glowAnim( float mode, float seed, float t, float alarm ) {
  if ( mode < 0.5 ) return 1.0;
  if ( mode < 1.5 ) { float f = fract( sin( floor( t * 11.0 ) * 12.9 + seed * 78.2 ) * 43758.5 ); return fract( seed * 7.31 ) > 0.72 ? ( f > 0.16 ? 1.0 : 0.25 ) : 0.94 + 0.06 * f; }
  if ( mode < 2.5 ) return smoothstep( 0.55, 0.95, sin( t * 2.2 + seed * 6.28 ) );
  if ( mode < 5.5 ) { float c = fract( t / 18.0 + floor( seed * 2.0 ) * 0.5 ); return mode < 3.5 ? step( 0.5, c ) : mode < 4.5 ? step( 0.42, c ) * step( c, 0.5 ) : step( c, 0.42 ); }
  if ( mode < 6.5 ) return 0.04 + alarm * smoothstep( 0.2, 1.0, sin( t * 11.0 + seed * 3.14 ) );
  return 0.55 + 0.45 * smoothstep( -0.2, 0.6, sin( t * 3.0 + seed * 3.14 ) );
}
`;

/** Bumps the view-space normal from a procedural height, in metres. */
export const bumpGLSL = /* glsl */`
vec3 bumpNormal( vec3 viewPos, vec3 N, float h ) {
  vec3 dpx = dFdx( viewPos ), dpy = dFdy( viewPos );
  float hx = dFdx( h ), hy = dFdy( h );
  vec3 r1 = cross( dpy, N ), r2 = cross( N, dpx );
  float det = dot( dpx, r1 );
  vec3 g = sign( det ) * ( hx * r1 + hy * r2 );
  return normalize( abs( det ) * N - g );
}
`;

export function kitMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: 1 });
  m.defines = { ...m.defines, CITY_WORLD: 1 };
  m.onBeforeCompile = s => {
    s.uniforms.uTime = U.uTime; s.uniforms.uAlarm = U.uAlarm; s.uniforms.uNoise = U.uNoise; s.uniforms.uMirror = U.uMirror;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aSurf; attribute vec2 aGlow;
varying vec4 vSurf; varying vec3 vP; varying vec3 vN; varying vec3 vGlow;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vSurf = vec4( aSurf.xy / 255.0, aSurf.z, 0.0 ); vP = position; vN = normal;
vec3 kitSeed = position;
#ifdef USE_INSTANCING
  kitSeed += instanceMatrix[ 3 ].xyz;
#endif
vGlow = vec3( aGlow, fract( dot( floor( kitSeed * 0.5 ), vec3( 0.137, 0.271, 0.413 ) ) ) );`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime, uAlarm, uMirror; uniform sampler2D uNoise;
varying vec4 vSurf; varying vec3 vP; varying vec3 vN; varying vec3 vGlow;
${glowGLSL}${bumpGLSL}
float kitH; float kitWet;
float groove( float x, float w, float px ) { float d = min( fract( x ), 1.0 - fract( x ) ); return smoothstep( w + px, w - px * 0.5, d ); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  int pat = int( vSurf.z + 0.5 );
  vec3 an = abs( vN ); vec2 q = an.y > 0.6 ? vP.xz : an.x > an.z ? vec2( vP.z, vP.y ) : vP.xy;
  float px = length( fwidth( q ) ); kitH = 0.0;
  vec4 nA = texture2D( uNoise, q * 0.09 ), nB = texture2D( uNoise, q * 0.71 );
  vec3 c = diffuseColor.rgb; float rough = vSurf.x, grime = 1.0;
  if ( pat == 1 ) {
    vec4 w = texture2D( uNoise, q * 0.05 + ( nA.rg - 0.5 ) * 0.12 );
    float vein = pow( 1.0 - abs( w.r - 0.5 ) * 2.0, 14.0 ) + 0.45 * pow( 1.0 - abs( texture2D( uNoise, q * 0.13 + nA.gr * 0.1 ).r - 0.52 ) * 2.0, 18.0 );
    vec2 t = q / 1.2; float j = max( groove( t.x, 0.004, px / 1.2 ), groove( t.y, 0.004, px / 1.2 ) );
    float chk = fract( ( floor( t.x ) + floor( t.y ) ) * 0.5 ) * 2.0;
    c = mix( c, c * vec3( 0.42, 0.38, 0.36 ), clamp( vein, 0.0, 1.0 ) * 0.7 ) * ( 0.9 + 0.2 * nA.r );
    if ( an.y > 0.6 ) c *= mix( 1.0, 0.5, chk );
    c *= 1.0 - 0.6 * j; rough += j * 0.3 + nB.g * 0.05;
  } else if ( pat == 2 ) {
    vec2 b = q / vec2( 0.26, 0.085 ); b.x += 0.5 * mod( floor( b.y ), 2.0 );
    float j = max( groove( b.x, 0.03, px / 0.26 ), groove( b.y, 0.09, px / 0.085 ) );
    float h = fract( sin( dot( floor( b ), vec2( 12.99, 78.23 ) ) ) * 43758.5 );
    j *= smoothstep( 0.06, 0.02, px );
    c = mix( c * ( 0.68 + 0.6 * h ), vec3( 0.2, 0.19, 0.18 ), j * 0.75 ); kitH = -j * 0.008;
    grime = 0.62 + 0.6 * nA.r;
  } else if ( pat == 3 ) {
    vec2 t = q / vec2( 2.4, 1.5 ); float j = max( groove( t.x, 0.006, px / 2.4 ), groove( t.y, 0.009, px / 1.5 ) );
    c *= 0.72 + 0.5 * nA.r + 0.14 * ( nB.g - 0.5 ); c *= 1.0 - 0.55 * j; kitH = -j * 0.01 + nB.g * 0.002;
  } else if ( pat == 4 ) {
    float along = an.y > 0.6 || an.x > an.z ? q.x : q.y, across = an.y > 0.6 || an.x > an.z ? q.y : q.x;
    float id = floor( across / 0.14 ), j = groove( across / 0.14, 0.04, px / 0.14 );
    float g = texture2D( uNoise, vec2( along * 0.09 + id * 0.37, across * 1.7 ) ).r;
    c *= 0.6 + 0.55 * g + 0.25 * fract( id * 0.618 ); c *= 1.0 - 0.7 * j; kitH = -j * 0.006; rough += 0.12 * g;
  } else if ( pat == 5 ) {
    float g = texture2D( uNoise, vec2( q.x * 0.35, q.y * 9.0 ) ).g; c *= 0.86 + 0.24 * g; rough += ( g - 0.5 ) * 0.22 + nA.r * 0.08;
  } else if ( pat == 6 ) {
    vec2 t = q / 0.3; float j = max( groove( t.x, 0.02, px / 0.3 ), groove( t.y, 0.02, px / 0.3 ) );
    c *= 0.9 + 0.16 * fract( sin( dot( floor( t ), vec2( 12.9, 78.2 ) ) ) * 43758.5 ); c = mix( c, c * 0.35, j ); kitH = -j * 0.003; rough += j * 0.4;
  } else if ( pat == 7 ) {
    float w = q.x * 5.2; kitH = sin( w * 6.2832 ) * 0.022 * smoothstep( 0.12, 0.03, px ); c *= 0.8 + 0.2 * sin( w * 6.2832 ) * smoothstep( 0.2, 0.05, px ); grime = 0.65 + 0.6 * nA.r;
    float rs = smoothstep( 0.62, 0.8, nA.r * 0.7 + nB.g * 0.4 ); c = mix( c, vec3( 0.13, 0.05, 0.02 ), rs * 0.8 ); rough = mix( rough, 0.9, rs );
  } else if ( pat == 8 ) {
    float rs = smoothstep( 0.52, 0.66, nA.r * 0.55 + nB.g * 0.5 ); c = mix( c * ( 0.8 + 0.3 * nA.g ), vec3( 0.15, 0.06, 0.025 ) * ( 0.6 + nB.g ), rs ); rough = mix( rough, 0.92, rs ); kitH = -rs * 0.003;
  } else if ( pat == 9 || pat == 15 ) {
    float g = texture2D( uNoise, q * 1.9 ).g; c *= 0.35 + 1.3 * g * g; kitH = g * 0.05;
  } else if ( pat == 10 ) {
    vec2 t = q / vec2( 0.62, 0.36 ); vec2 f = fract( t ); float j = max( groove( t.x, 0.02, px / 0.62 ), groove( t.y, 0.034, px / 0.36 ) );
    float h = fract( sin( dot( floor( t ), vec2( 12.9, 78.2 ) ) ) * 43758.5 );
    vec2 k = ( f - vec2( 0.5, 0.42 ) ) * vec2( 0.62, 0.36 ); float key = smoothstep( 0.035 + px, 0.03, length( k - vec2( 0.09, 0.0 ) ) ) + smoothstep( 0.035 + px, 0.03, length( k + vec2( 0.09, 0.0 ) ) );
    float plate = step( abs( k.x ), 0.09 ) * step( abs( k.y - 0.1 ), 0.025 );
    c *= 0.72 + 0.4 * h; c = mix( c, c * 0.12, j ); c = mix( c, vec3( 0.75, 0.5, 0.18 ), clamp( key, 0.0, 1.0 ) ); c = mix( c, vec3( 0.7, 0.68, 0.6 ), plate );
    kitH = -j * 0.012 + key * 0.004; rough += ( h - 0.5 ) * 0.2;
  } else if ( pat == 11 ) {
    vec2 b = q / vec2( 1.5, 0.62 ); b.x += 0.5 * mod( floor( b.y ), 2.0 ); float h = fract( sin( dot( floor( b ), vec2( 12.99, 78.23 ) ) ) * 43758.5 );
    float j = max( groove( b.x, 0.012, px / 1.5 ), groove( b.y, 0.03, px / 0.62 ) ); c *= ( 0.84 + 0.22 * h ) * ( 0.78 + 0.4 * nA.r ) ; c *= 1.0 - 0.6 * j; kitH = -j * 0.02 + nB.g * 0.002;
  } else if ( pat == 12 ) {
    float s = step( 0.5, fract( ( q.x + q.y ) * 1.35 ) ); c = mix( c, vec3( 0.02 ), s ); grime = 0.7 + 0.5 * nA.r;
  } else if ( pat == 13 ) {
    c = mix( c, vec3( 0.78, 0.74, 0.66 ), step( 0.5, fract( q.x * 1.6 ) ) );
  } else if ( pat == 14 ) {
    c *= mix( 1.0, 0.25, step( 0.5, fract( ( floor( q.x * 2.0 ) + floor( q.y * 2.0 ) ) * 0.5 ) ) );
  } else grime = 0.86 + 0.28 * nA.r;
  diffuseColor.rgb = c * grime; vSurfRough = rough;
}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp( vSurfRough, 0.04, 1.0 );`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vSurf.y;`)
      .replace('#include <normal_fragment_maps>', `
{ vec3 bumped = bumpNormal( -vViewPosition, normal, kitH ); if ( uMirror < 0.5 && kitH != 0.0 ) normal = bumped; }
{
  // rain film: up-facing surfaces under open sky darken and shine
  vec3 wp = ( vec4( -vViewPosition - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz, wn = ( vec4( normal, 0.0 ) * viewMatrix ).xyz;
  float open = 1.0 - getCityLight( wp, wn ).indoor;
  kitWet = open * smoothstep( 0.3, 0.95, wn.y );
  roughnessFactor = mix( roughnessFactor * mix( 1.0, 0.86, open ), min( roughnessFactor, 0.22 ), kitWet * 0.8 );
  diffuseColor.rgb *= 1.0 - 0.35 * kitWet * ( 1.0 - metalnessFactor );
}`)
      .replace('#include <emissivemap_fragment>', `if ( vGlow.x > 0.0 ) diffuseColor.rgb *= 0.12; // a lens that is off is just dark plastic
if ( vGlow.x > 0.0 ) totalEmissiveRadiance += vColor.rgb * vGlow.x * glowAnim( vGlow.y, vGlow.z, uTime, uAlarm );`)
      .replace('void main() {', 'float vSurfRough;\nvoid main() {');
  };
  m.customProgramCacheKey = () => 'kit';
  return m;
}
