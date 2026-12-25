// GPU driven effects: one atlas and three pooled draws (particles, surface decals, tracers). Everything moves in the
// vertex shader from its birth state, so a burst costs one buffer write and nothing afterwards.
import * as THREE from 'three';
import { TAU, clamp, noise3, smooth } from './util.ts';

export const T = { smoke: 0, glow: 4, spark: 5, star: 6, fire: 8, ring: 10, flare: 11, hole: 12, scorch: 13, skid: 14, car: 15, blob: 16, beam: 17, crack: 18, spray: 19, cone: 20, drop: 21 } as const;
const COLS = 8, ROWS = 3, N = 128;

let atlasTex: THREE.DataTexture | null = null;
/** Red holds luminance detail, alpha the coverage. Shapes fade before the tile edge so mips never bleed. */
function atlas() {
  if (atlasTex) return atlasTex;
  const W = COLS * N, H = ROWS * N, d = new Uint8Array(W * H * 4), fbm = (x: number, y: number, s: number) => noise3(x, y, s) * 0.55 + noise3(x * 2.1, y * 2.1, s + 9) * 0.28 + noise3(x * 4.3, y * 4.3, s + 21) * 0.17;
  const star = (x: number, y: number, r: number, n: number, seed: number) => { const a = Math.atan2(y, x) + seed, k = Math.pow(Math.abs(Math.cos(a * n * 0.5)), 5) * (0.62 + 0.38 * Math.sin(Math.round((a * n) / TAU) * 2.7 + seed)); return clamp(Math.exp(-r * r * 26) * 1.6 + smooth(0.25 + 0.7 * k, 0.0, r) * (0.25 + k)); };
  const f: ((x: number, y: number, r: number) => [number, number])[] = [];
  for (let i = 0; i < 4; i++) f[i] = (x, y, r) => { const n = fbm(x * 2.2 + i * 7, y * 2.2, i * 3.3), n2 = fbm(x * 2.2 + i * 7 + 0.35, y * 2.2 - 0.45, i * 3.3); return [0.62 + (n - n2) * 0.7 - y * 0.16, Math.pow(smooth(0.98, 0.1, r + n * 0.36), 1.3)]; };
  f[4] = (_x, _y, r) => [1, Math.exp(-r * r * 5) * smooth(1, 0.6, r)]; f[5] = (x, y) => [1, Math.exp(-y * y * 40) * smooth(1, 0.1, Math.abs(x))];
  f[6] = (x, y, r) => [1, star(x, y, r, 5, 0.4) * smooth(1, 0.7, r)]; f[7] = (x, y, r) => [1, star(x, y, r, 7, 2.1) * smooth(1, 0.7, r)];
  for (const i of [8, 9]) f[i] = (x, y, r) => { const n = fbm(x * 2.6 + i * 5, y * 2.6, i), k = clamp(1.12 - r * 1.05 + n * 0.75); return [k, smooth(0.12, 0.42, k) * smooth(1, 0.8, r)]; };
  f[10] = (x, y, r) => [1, (Math.exp(-(((r - 0.82) / 0.05) ** 2)) + smooth(0.15, 0.82, r) * 0.28 * +(r < 0.82)) * (0.85 + 0.15 * noise3(x * 5, y * 5, 1)) * smooth(1, 0.95, r)];
  f[11] = (x, y, r) => [1, clamp(Math.exp(-r * r * 34) * 1.3 + Math.exp(-r * 6.5) * 0.45 + Math.exp(-y * y * 900 - Math.abs(x) * 3.4) * 0.6 + Math.exp(-x * x * 1500 - Math.abs(y) * 7) * 0.25) * smooth(1, 0.5, r)];
  f[12] = (x, y, r) => { const n = fbm(x * 5, y * 5, 4), e = r + n * 0.18; return [e < 0.3 ? 0.02 : 0.95 - smooth(0.3, 0.5, e) * 0.35, Math.max(smooth(0.4, 0.3, e), smooth(0.8, 0.35, e) * 0.55)]; };
  f[13] = (x, y, r) => { const a = Math.atan2(y, x), n = fbm(x * 3, y * 3, 6) + 0.35 * noise3(Math.cos(a) * 5, Math.sin(a) * 5, 2); return [0.3 + n * 0.3, smooth(0.98, 0.18, r + n * 0.34) * 0.95]; };
  f[14] = (x, y) => [0.5 + 0.3 * noise3(x * 9, y * 20, 3), smooth(0.92, 0.6, Math.abs(y)) * (0.72 + 0.28 * Math.sin(y * 24)) * (0.8 + 0.3 * noise3(x * 14, y * 30, 8))];
  f[15] = (x, y) => { const q = Math.pow(Math.pow(Math.abs(x), 4) + Math.pow(Math.abs(y), 4), 0.25); return [1, Math.pow(smooth(1, 0.42, q), 1.15)]; }; f[16] = (_x, _y, r) => [1, Math.pow(smooth(0.98, 0, r), 1.4)];
  f[17] = (x, y) => { // two lobes thrown forward from the left edge
    const u = (x + 1) / 2, lobe = (c: number) => { const w = 0.1 + u * 0.5, q = (y - c * (0.32 + u * 0.12)) / w; return Math.exp(-q * q * 1.7); }; return [1, clamp((lobe(1) + lobe(-1)) * 0.72 * smooth(0.02, 0.2, u) * Math.pow(smooth(1, 0.12, u), 1.5)) * smooth(1, 0.8, Math.abs(y))]; };
  f[18] = (x, y, r) => { const a = Math.atan2(y, x), k = Math.abs(((a * 11) / TAU + noise3(r * 4, 3, 1) * 0.35 + 50) % 1 - 0.5), ring = Math.abs(((r * 4.2 + noise3(a * 3, 1, 2) * 0.3 + 9) % 1) - 0.5); return [0.9, clamp((smooth(0.05 / (r + 0.12), 0, k) * 0.8 + smooth(0.07, 0, ring) * 0.4 + smooth(0.13, 0.04, r)) * smooth(0.95, 0.4, r + 0.2 * noise3(a * 4, 2, 2)))]; };
  f[19] = (x, y) => { let v = 0; for (let i = 0; i < 26; i++) { const a = i * 2.4, q = Math.sqrt(i / 26) * 0.82, s = 0.03 + 0.05 * Math.abs(Math.sin(i * 5.1)); v = Math.max(v, smooth(s, s * 0.4, Math.hypot(x - Math.cos(a) * q, y - Math.sin(a) * q))); } return [0.8, v]; };
  f[20] = (x, y) => { const u = (x + 1) / 2, w = 0.1 + u * 0.82; return [1, Math.exp(-((y / w) ** 2) * 3.2) * smooth(0, 0.05, u) * Math.pow(1 - u, 1.7) * smooth(1, 0.75, Math.abs(y))]; };
  f[21] = (_x, _y, r) => [1, smooth(0.9, 0.55, r)];
  for (let t = 0; t < f.length; t++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N) * 2 - 1, y = ((j + 0.5) / N) * 2 - 1, q = f[t](x, y, Math.hypot(x, y)), o = (((Math.floor(t / COLS) * N + j) * W) + (t % COLS) * N + i) * 4;
    d[o] = d[o + 1] = d[o + 2] = clamp(q[0]) * 255; d[o + 3] = clamp(q[1]) * 255;
  }
  atlasTex = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); atlasTex.magFilter = THREE.LinearFilter; atlasTex.minFilter = THREE.LinearMipmapLinearFilter; atlasTex.generateMipmaps = true; atlasTex.anisotropy = 8; atlasTex.needsUpdate = true;
  return atlasTex;
}
const TILE = /* glsl */`vec2 tile( float t, vec2 c ) { t = floor( t + 0.5 ); return ( vec2( mod( t, ${COLS}.0 ), floor( t / ${COLS}.0 ) ) + clamp( c * 0.5 + 0.5, 0.004, 0.996 ) ) / vec2( ${COLS}.0, ${ROWS}.0 ); }`;

/** Interleaved instance ring: writes go forward, only the touched span is uploaded. */
class Ring {
  readonly geo = new THREE.InstancedBufferGeometry(); readonly data: Float32Array; private buf: THREE.InstancedInterleavedBuffer; private next = 0; private lo = 1e9; private hi = -1;
  constructor(readonly cap: number, readonly stride: number, names: string[]) {
    this.data = new Float32Array(cap * stride); this.buf = new THREE.InstancedInterleavedBuffer(this.data, stride); this.buf.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]); this.geo.instanceCount = 0;
    names.forEach((n, i) => this.geo.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
  }
  /** Offset of a fresh slot. */
  take() { const i = this.next; this.next = (i + 1) % this.cap; this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); this.geo.instanceCount = Math.max(this.geo.instanceCount, i + 1); return i * this.stride; }
  rewind() { this.next = 0; this.geo.instanceCount = 0; }
  flush() { if (this.hi < 0) return; this.buf.clearUpdateRanges(); this.buf.addUpdateRange(this.lo * this.stride, (this.hi - this.lo + 1) * this.stride); this.buf.needsUpdate = true; this.lo = 1e9; this.hi = -1; }
}
const premultiplied = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, toneMapped: false } as const;
const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, order: number, scene: THREE.Scene, name: string) => { const x = new THREE.Mesh(geo, m); x.frustumCulled = false; x.renderOrder = order; x.matrixAutoUpdate = false; x.name = name; scene.add(x); return x; };

export class Particles {
  private ring: Ring; time = 0; private u = { uTime: { value: 0 }, uMap: { value: atlas() } };
  /** brush: stays set until changed */
  drag = 0; gravity = 0; stretch = 0; heat = 0; delay = 0; spin = 0;
  constructor(scene: THREE.Scene, cap: number) {
    this.ring = new Ring(cap, 20, ['a0', 'a1', 'a2', 'a3', 'a4']);
    mesh(this.ring.geo, new THREE.ShaderMaterial({ ...premultiplied, uniforms: this.u, vertexShader: /* glsl */`
      attribute vec4 a0, a1, a2, a3, a4; uniform float uTime; varying vec2 vUv; varying vec4 vC; varying vec3 vK; ${TILE}
      void main() {
        float age = uTime - a0.w, u = age / a1.w; vUv = vec2( 0.0 ); vC = vec4( 0.0 ); vK = vec3( 0.0 );
        if ( age < 0.0 || u >= 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        float k = max( a4.x, 0.02 ), e = exp( -k * age ); vec3 p = a0.xyz + a1.xyz * ( 1.0 - e ) / k - vec3( 0.0, a4.y * ( age / k - ( 1.0 - e ) / ( k * k ) ), 0.0 ), v = a1.xyz * e - vec3( 0.0, a4.y * ( 1.0 - e ) / k, 0.0 );
        float s = mix( a2.x, a2.y, 1.0 - ( 1.0 - u ) * ( 1.0 - u ) ); vec4 mv = viewMatrix * vec4( p, 1.0 ); float st = max( a4.w, 0.0 );
        if ( st > 0.0 ) { vec3 d = ( viewMatrix * vec4( v, 0.0 ) ).xyz; float l = length( d.xy ); vec2 ax = l > 1e-4 ? d.xy / l : vec2( 0.0, 1.0 ); mv.xy += ax * position.x * ( s + l * st ) + vec2( -ax.y, ax.x ) * position.y * s; }
        else { float r = a2.z + a2.w * age, c = cos( r ), n = sin( r ); mv.xy += mat2( c, n, -n, c ) * position.xy * s; }
        float add = step( a3.a, 0.0 ), a = abs( a3.a ) * ( add > 0.5 ? pow( 1.0 - u, 1.4 ) : smoothstep( 0.0, 0.12, u ) * pow( 1.0 - u, 1.25 ) ) * smoothstep( 0.15, 1.1, -mv.z );
        vUv = tile( a4.z, position.xy ); vC = vec4( a3.rgb, a ); vK = vec3( u, add, step( a4.w, -0.5 ) ); gl_Position = projectionMatrix * mv;
      }`, fragmentShader: /* glsl */`
      uniform sampler2D uMap; varying vec2 vUv; varying vec4 vC; varying vec3 vK;
      void main() {
        vec4 t = texture2D( uMap, vUv ); float a = t.a * vC.a;
        if ( vK.z > 0.5 ) { // burning gas cools from white through orange to soot
          float h = clamp( t.r * 1.35 - vK.x * 1.2, 0.0, 1.0 ); vec3 f = vec3( 1.0, 0.2, 0.02 ) * h * h * 7.0 + vec3( 1.0, 0.62, 0.2 ) * pow( h, 5.0 ) * 16.0;
          float s = t.a * vC.a; gl_FragColor = vec4( f * s + vC.rgb * t.r * s, s ); return;
        }
        gl_FragColor = vec4( vC.rgb * t.r * a, a * ( 1.0 - vK.y ) );
      }` }), 6, scene, 'fx-particles');
  }
  /** alpha < 0 adds light instead of covering. */
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, tile: number, r: number, g: number, b: number, a: number) {
    const o = this.ring.take(), d = this.ring.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.time + this.delay; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = s0; d[o + 9] = s1; d[o + 10] = Math.random() * TAU; d[o + 11] = (Math.random() - 0.5) * this.spin;
    d[o + 12] = r; d[o + 13] = g; d[o + 14] = b; d[o + 15] = a; d[o + 16] = this.drag; d[o + 17] = this.gravity; d[o + 18] = tile; d[o + 19] = this.heat ? -1 : this.stretch;
  }
  brush(drag: number, gravity: number, stretch = 0, heat = 0, spin = 1, delay = 0) { this.drag = drag; this.gravity = gravity; this.stretch = stretch; this.heat = heat; this.spin = spin; this.delay = delay; }
  update(dt: number) { this.time += dt; this.u.uTime.value = this.time; this.ring.flush(); }
}

/** Quads laid on surfaces (or anywhere, given two axes). `frame` pools are refilled every frame, the others age. */
export class Decals {
  /** what is in the pool was already drawn; the next put starts over */
  private stale = false; private ring: Ring; time = 0; private u = { uTime: { value: 0 }, uMap: { value: atlas() } };
  constructor(scene: THREE.Scene, cap: number, private frame: boolean, order: number, name: string) {
    this.ring = new Ring(cap, 16, ['a0', 'a1', 'a2', 'a3']);
    mesh(this.ring.geo, new THREE.ShaderMaterial({ ...premultiplied, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: this.u, vertexShader: /* glsl */`
      attribute vec4 a0, a1, a2, a3; uniform float uTime; varying vec2 vUv; varying vec4 vC; varying float vAdd; ${TILE}
      void main() {
        float u = ( uTime - a0.w ) / a1.w; vUv = vec2( 0.0 ); vC = vec4( 0.0 ); vAdd = 0.0; if ( u >= 1.0 || u < 0.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        float grow = a2.w == ${T.ring}.0 ? 0.12 + 0.88 * ( 1.0 - pow( 1.0 - u, 3.0 ) ) : 1.0;
        vec4 mv = viewMatrix * vec4( a0.xyz + ( a1.xyz * position.x + a2.xyz * position.y ) * grow, 1.0 );
        vUv = tile( a2.w, position.xy ); vAdd = step( a3.a, 0.0 ); vC = vec4( a3.rgb, abs( a3.a ) * ( grow < 1.0 ? pow( 1.0 - u, 1.5 ) : smoothstep( 1.0, 0.8, u ) ) * exp( mv.z * 0.0045 ) ); gl_Position = projectionMatrix * mv;
      }`, fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; varying vec4 vC; varying float vAdd; void main() { vec4 t = texture2D( uMap, vUv ); float a = t.a * vC.a; gl_FragColor = vec4( vC.rgb * t.r * a, a * ( 1.0 - vAdd ) ); }' }), order, scene, name);
  }
  put(x: number, y: number, z: number, tx: number, ty: number, tz: number, bx: number, by: number, bz: number, life: number, tile: number, r: number, g: number, b: number, a: number) {
    if (this.frame) { if (this.stale) { this.ring.rewind(); this.stale = false; } if (this.ring.geo.instanceCount >= this.ring.cap) return; }
    const o = this.ring.take(), d = this.ring.data; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.time; d[o + 4] = tx; d[o + 5] = ty; d[o + 6] = tz; d[o + 7] = life; d[o + 8] = bx; d[o + 9] = by; d[o + 10] = bz; d[o + 11] = tile; d[o + 12] = r; d[o + 13] = g; d[o + 14] = b; d[o + 15] = a;
  }
  /** Flat on the ground, x axis along `yaw`'s forward direction. */
  ground(x: number, y: number, z: number, yaw: number, along: number, across: number, life: number, tile: number, r: number, g: number, b: number, a: number) { const s = Math.sin(yaw), c = Math.cos(yaw); this.put(x, y, z, -s * along, 0, -c * along, c * across, 0, -s * across, life, tile, r, g, b, a); }
  update(dt: number) { this.time += dt; this.u.uTime.value = this.time; if (this.frame) { if (this.stale) this.ring.rewind(); this.stale = true; } this.ring.flush(); }
}

/** Bullet streaks: a bright segment that flies from the muzzle to the hit. */
export class Tracers {
  private ring = new Ring(96, 12, ['a0', 'a1', 'a2']); private u = { uTime: { value: 0 }, uMap: { value: atlas() } }; time = 0;
  constructor(scene: THREE.Scene) {
    mesh(this.ring.geo, new THREE.ShaderMaterial({ ...premultiplied, side: THREE.DoubleSide, uniforms: this.u, vertexShader: /* glsl */`
      attribute vec4 a0, a1, a2; uniform float uTime; varying vec2 vP; varying vec3 vC;
      void main() {
        float age = uTime - a0.w, L = distance( a0.xyz, a1.xyz ), head = age * a2.w, tail = head - a1.w; vP = position.xy; vC = a2.rgb;
        if ( age < 0.0 || tail > L ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        vec3 d = ( a1.xyz - a0.xyz ) / max( L, 1e-3 ), p = a0.xyz + d * clamp( mix( tail, head, position.x * 0.5 + 0.5 ), 0.0, L ); vec4 mv = viewMatrix * vec4( p, 1.0 );
        vec3 dv = ( viewMatrix * vec4( d, 0.0 ) ).xyz, side = normalize( cross( dv, mv.xyz ) + vec3( 1e-5 ) ); float w = max( 0.009, -mv.z * 0.0012 ); mv.xyz += side * position.y * w; vC *= smoothstep( 0.3, 1.5, -mv.z ); gl_Position = projectionMatrix * mv;
      }`, fragmentShader: 'varying vec2 vP; varying vec3 vC; void main() { float a = ( 1.0 - vP.y * vP.y ) * pow( vP.x * 0.5 + 0.5, 1.6 ); gl_FragColor = vec4( vC * a, 0.0 ); }' }), 7, scene, 'fx-tracers');
  }
  fire(from: THREE.Vector3, to: THREE.Vector3, length: number, speed: number, r: number, g: number, b: number) { const o = this.ring.take(); this.ring.data.set([from.x, from.y, from.z, this.time, to.x, to.y, to.z, length, r, g, b, speed], o); }
  update(dt: number) { this.time += dt; this.u.uTime.value = this.time; this.ring.flush(); }
}
