// HDR frame: multisampled scene, half-res ambient occlusion, progressive bloom, then a single composite that owns
// tone mapping, grade, lens and gameplay effects.
import * as THREE from 'three';
import type { Pipeline, Quality, WorldOptions } from '../contracts.ts';

const vert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const PRESET: Record<Quality, { samples: number; ao: boolean; mips: number; bloomScale: number; grain: number }> = {
  high: { samples: 4, ao: true, mips: 6, bloomScale: 0.5, grain: 1 },
  medium: { samples: 4, ao: false, mips: 5, bloomScale: 0.5, grain: 1 },
  low: { samples: 2, ao: false, mips: 4, bloomScale: 0.25, grain: 0 },
};

// 13-tap downsample; the first step weighs by luminance so single wet pixels do not flicker
const down = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst; varying vec2 vUv;
vec3 s( vec2 o ) { return min( texture2D( tSrc, vUv + o * uTexel ).rgb, vec3( 40.0 ) ); }
vec4 w( vec3 c, float k ) { k *= uFirst > 0.5 ? 1.0 / ( 1.0 + max( c.r, max( c.g, c.b ) ) ) : 1.0; return vec4( c * k, k ); }
void main() {
  vec3 a = s( vec2( -2, 2 ) ), b = s( vec2( 0, 2 ) ), c = s( vec2( 2, 2 ) ), d = s( vec2( -2, 0 ) ), e = s( vec2( 0 ) ), f = s( vec2( 2, 0 ) ), g = s( vec2( -2, -2 ) ), h = s( vec2( 0, -2 ) ), i = s( vec2( 2, -2 ) );
  vec3 j = s( vec2( -1, 1 ) ), k = s( vec2( 1, 1 ) ), l = s( vec2( -1, -1 ) ), m = s( vec2( 1, -1 ) );
  vec4 o = w( ( j + k + l + m ) * 0.25, 0.5 ) + w( ( a + b + d + e ) * 0.25, 0.125 ) + w( ( b + c + e + f ) * 0.25, 0.125 ) + w( ( d + e + g + h ) * 0.25, 0.125 ) + w( ( e + f + h + i ) * 0.25, 0.125 );
  vec3 r = o.rgb / o.a;
  if ( uFirst > 0.5 ) { float l2 = max( r.r, max( r.g, r.b ) ); r *= smoothstep( 0.35, 1.6, l2 ); }
  gl_FragColor = vec4( r, 1.0 );
}`;
const up = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain; varying vec2 vUv;
vec3 s( vec2 o ) { return texture2D( tSrc, vUv + o * uTexel ).rgb; }
void main() { vec3 c = s( vec2( 0 ) ) * 4.0 + ( s( vec2( 1, 0 ) ) + s( vec2( -1, 0 ) ) + s( vec2( 0, 1 ) ) + s( vec2( 0, -1 ) ) ) * 2.0 + s( vec2( 1, 1 ) ) + s( vec2( -1, 1 ) ) + s( vec2( 1, -1 ) ) + s( vec2( -1, -1 ) ); gl_FragColor = vec4( c / 16.0 * uGain, 1.0 ); }`;

// ground-truth style horizon search on depth only; normals come from the nearest depth neighbours
const ao = /* glsl */`
uniform sampler2D tDepth; uniform vec2 uTexel; uniform mat4 uProj, uInv; varying vec2 vUv;
float z( vec2 uv ) { float d = texture2D( tDepth, uv ).x * 2.0 - 1.0; return uProj[ 3 ][ 2 ] / ( d + uProj[ 2 ][ 2 ] ); }
vec3 at( vec2 uv ) { float d = z( uv ); return vec3( ( uv * 2.0 - 1.0 ) * vec2( uInv[ 0 ][ 0 ], uInv[ 1 ][ 1 ] ) * d, -d ); }
void main() {
  vec3 p = at( vUv ); if ( -p.z > 90.0 ) { gl_FragColor = vec4( 1.0, 1.0, 0.0, 1.0 ); return; }
  vec3 r = at( vUv + vec2( uTexel.x, 0.0 ) ), l = at( vUv - vec2( uTexel.x, 0.0 ) ), t = at( vUv + vec2( 0.0, uTexel.y ) ), b = at( vUv - vec2( 0.0, uTexel.y ) );
  vec3 dx = abs( r.z - p.z ) < abs( l.z - p.z ) ? r - p : p - l, dy = abs( t.z - p.z ) < abs( b.z - p.z ) ? t - p : p - b;
  vec3 n = normalize( cross( dx, dy ) ), v = normalize( -p );
  float R = 1.1, px = clamp( R * uProj[ 1 ][ 1 ] * 0.5 / -p.z, 0.004, 0.16 ), asp = uTexel.x / uTexel.y;
  float noise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), n2 = fract( noise * 7.13 + 0.37 ), sum = 0.0;
  for ( int i = 0; i < 3; i ++ ) {
    float a = ( float( i ) + noise ) * 1.0471976; vec2 dir = vec2( cos( a ) * asp, sin( a ) );
    vec3 sd = vec3( cos( a ), sin( a ), 0.0 ), od = sd - dot( sd, v ) * v, ax = normalize( cross( sd, v ) ), pn = n - ax * dot( n, ax ); float pl = length( pn );
    float sn = sign( dot( od, pn ) ), cn = clamp( dot( pn, v ) / max( pl, 1e-4 ), 0.0, 1.0 ), g = sn * acos( cn );
    for ( int side = 0; side < 2; side ++ ) {
      float sg = side == 0 ? -1.0 : 1.0, low = cos( g + sg * 1.5707963 ), hc = low;
      for ( int k = 0; k < 4; k ++ ) {
        float f = ( float( k ) + n2 ) * 0.25; vec3 q = at( vUv + sg * dir * px * f * f + sg * dir * uTexel.y * 1.5 ) - p; float len = length( q );
        hc = max( hc, mix( low, dot( q / len, v ), clamp( 1.6 - 1.6 * len / R, 0.0, 1.0 ) ) );
      }
      float h = sg * acos( clamp( hc, -1.0, 1.0 ) ); h = g + clamp( h - g, -1.5707963, 1.5707963 );
      sum += pl * ( cn + 2.0 * h * sin( g ) - cos( 2.0 * h - g ) ) * 0.25;
    }
  }
  gl_FragColor = vec4( clamp( sum / 3.0, 0.0, 1.0 ), 1.0, 0.0, 1.0 ); gl_FragColor.g = min( -p.z / 100.0, 1.0 );
}`;
const aoBlur = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main() { vec2 c = texture2D( tSrc, vUv ).rg; float s = c.r, w = 1.0;
  for ( int i = -2; i <= 1; i ++ ) for ( int j = -2; j <= 1; j ++ ) { vec2 q = texture2D( tSrc, vUv + ( vec2( float( i ), float( j ) ) + 0.5 ) * uTexel ).rg; float k = exp( -abs( q.g - c.g ) * 260.0 / ( 0.15 + c.g * 4.0 ) ); s += q.r * k; w += k; }
  gl_FragColor = vec4( s / w, c.g, 0.0, 1.0 ); }`;

const composite = /* glsl */`
uniform sampler2D tScene, tBloom, tAo; uniform vec2 uRes; uniform float uTime, uHit, uFaint, uSpeed, uAoOn, uGrain, uAspect; varying vec2 vUv;
// ACES fit by Stephen Hill
vec3 rrt( vec3 v ) { vec3 a = v * ( v + 0.0245786 ) - 0.000090537, b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081; return a / b; }
vec3 aces( vec3 c ) {
  const mat3 I = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 ), O = mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 );
  return clamp( O * rrt( I * c ), 0.0, 1.0 );
}
vec3 srgb( vec3 c ) { return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec3 tap( vec2 uv ) { return min( texture2D( tScene, uv ).rgb, vec3( 60.0 ) ); }
void main() {
  vec2 c = vUv - 0.5; float r2 = dot( c * vec2( uAspect, 1.0 ), c * vec2( uAspect, 1.0 ) ) / ( 0.25 * uAspect * uAspect + 0.25 );
  vec3 col;
  float blur = uSpeed * smoothstep( 0.08, 0.9, r2 );
  if ( blur > 0.01 ) { // the centre of the road stays sharp
    col = vec3( 0.0 ); float j = hash( gl_FragCoord.xy + uTime );
    for ( int i = 0; i < 7; i ++ ) { float t = ( float( i ) + j ) / 7.0 * blur * 0.055; col += vec3( tap( vUv - c * t * 1.12 ).r, tap( vUv - c * t ).g, tap( vUv - c * t * 0.88 ).b ); }
    col /= 7.0;
  } else col = tap( vUv );
  float ca = uHit * 0.006; if ( ca > 0.0004 ) { col.r = tap( vUv + c * ca ).r; col.b = tap( vUv - c * ca ).b; }
  if ( uAoOn > 0.5 ) { float a = texture2D( tAo, vUv ).r; float lum = max( col.r, max( col.g, col.b ) ); a = mix( a, 1.0, smoothstep( 0.25, 1.4, lum ) ); col *= mix( vec3( 0.1, 0.12, 0.16 ), vec3( 1.0 ), pow( a, 1.25 ) ); }
  col += texture2D( tBloom, vUv ).rgb * 0.16;
  col *= mix( 1.0, 0.62, smoothstep( 0.25, 1.15, r2 ) );
  col = aces( col * 1.32 );
  // grade: teal shadows, warm highlights, a little extra chroma, blacks lifted so silhouettes survive
  float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
  col = mix( vec3( l ), col, 1.14 );
  col += vec3( -0.004, 0.003, 0.010 ) * ( 1.0 - smoothstep( 0.0, 0.35, l ) ); col *= mix( vec3( 1.0 ), vec3( 1.03, 1.0, 0.96 ), smoothstep( 0.35, 0.95, l ) );
  col = max( col, 0.0 );
  if ( uFaint > 0.001 ) { float g = dot( col, vec3( 0.3, 0.6, 0.1 ) ); col = mix( col, vec3( g ) * vec3( 0.92, 0.98, 1.06 ) * ( 1.0 - 0.55 * smoothstep( 0.1, 1.0, r2 ) ), uFaint * 0.88 ); }
  if ( uHit > 0.001 ) { float e = smoothstep( 0.12, 1.0, r2 ); col = mix( col, vec3( 0.62, 0.02, 0.02 ) * ( 0.35 + l ), e * uHit * 0.85 ); }
  col = srgb( clamp( col, 0.0, 1.0 ) );
  float n = hash( gl_FragCoord.xy + fract( uTime ) * 311.0 ) - 0.5; col += n * mix( 1.0 / 255.0, 0.026 * ( 1.0 - 0.6 * l ), uGrain );
  gl_FragColor = vec4( col, 1.0 );
}`;

export function createPipeline({ scene, renderer, camera, quality }: WorldOptions): Pipeline {
  renderer.toneMapping = THREE.NoToneMapping;
  const quad = new THREE.Mesh(new THREE.BufferGeometry(), undefined as unknown as THREE.Material), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), stage = new THREE.Scene();
  quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); quad.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  quad.frustumCulled = false; stage.add(quad);
  const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) => new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const texel = () => ({ value: new THREE.Vector2() });
  const mDown = mat(down, { tSrc: { value: null }, uTexel: texel(), uFirst: { value: 0 } }), mUp = mat(up, { tSrc: { value: null }, uTexel: texel(), uGain: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  const mAo = mat(ao, { tDepth: { value: null }, uTexel: texel(), uProj: { value: camera.projectionMatrix }, uInv: { value: camera.projectionMatrixInverse } }), mBlur = mat(aoBlur, { tSrc: { value: null }, uTexel: texel() });
  const mOut = mat(composite, { tScene: { value: null }, tBloom: { value: null }, tAo: { value: null }, uRes: texel(), uTime: { value: 0 }, uHit: { value: 0 }, uFaint: { value: 0 }, uSpeed: { value: 0 }, uAoOn: { value: 0 }, uGrain: { value: 1 }, uAspect: { value: 1.7 } });

  let q = quality, w = 2, h = 2, main!: THREE.WebGLRenderTarget, mips: THREE.WebGLRenderTarget[] = [], aoA: THREE.WebGLRenderTarget | null = null, aoB: THREE.WebGLRenderTarget | null = null;
  const small = (x: number, y: number) => new THREE.WebGLRenderTarget(Math.max(2, Math.round(x)), Math.max(2, Math.round(y)), { type: THREE.HalfFloatType, depthBuffer: false });
  const allocate = () => {
    for (const t of [main, aoA, aoB, ...mips]) { t?.depthTexture?.dispose(); t?.dispose(); }
    const p = PRESET[q];
    main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: p.samples });
    if (p.ao) { main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); aoA = small(w / 2, h / 2); aoB = small(w / 2, h / 2); } else aoA = aoB = null;
    mips = []; let x = w * p.bloomScale, y = h * p.bloomScale;
    for (let i = 0; i < p.mips; i++) { mips.push(small(x, y)); x /= 2; y /= 2; }
    mOut.uniforms.uAoOn.value = p.ao ? 1 : 0; mOut.uniforms.uGrain.value = p.grain; mOut.uniforms.uAspect.value = w / h;
  };
  const size = renderer.getDrawingBufferSize(new THREE.Vector2()); w = Math.max(2, size.x); h = Math.max(2, size.y); allocate();
  const pass = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(stage, flat); };

  let hit = 0, faint = 0, faintTo = 0, speed = 0, speedTo = 0, time = 0;
  return {
    async compile() { // against the real target format: the output encoding is part of the program
      renderer.setRenderTarget(main); const all = [renderer.compileAsync(scene, camera)];
      for (const m of [mDown, mUp, mAo, mBlur]) { quad.material = m; all.push(renderer.compileAsync(stage, flat)); }
      renderer.setRenderTarget(null); quad.material = mOut; all.push(renderer.compileAsync(stage, flat));
      await Promise.all(all);
    },
    render(dt) {
      time = (time + dt) % 1000; hit = Math.max(0, hit - dt * 1.7);
      faint += (faintTo - faint) * Math.min(1, dt * 5); speed += (speedTo - speed) * Math.min(1, dt * 4);
      const info = renderer.info.autoReset; renderer.info.autoReset = false; // counters cover the whole frame
      if (info) renderer.info.reset();
      renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, camera);
      const auto = renderer.autoClear, shadows = renderer.shadowMap.autoUpdate; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
      if (aoA && aoB) {
        mAo.uniforms.tDepth.value = main.depthTexture; mAo.uniforms.uTexel.value.set(1 / aoA.width, 1 / aoA.height); pass(mAo, aoA);
        mBlur.uniforms.tSrc.value = aoA.texture; mBlur.uniforms.uTexel.value.set(1 / aoA.width, 1 / aoA.height); pass(mBlur, aoB); mOut.uniforms.tAo.value = aoB.texture;
      }
      let src: THREE.WebGLRenderTarget = main;
      for (const [i, m] of mips.entries()) { mDown.uniforms.tSrc.value = src.texture; mDown.uniforms.uTexel.value.set(1 / src.width, 1 / src.height); mDown.uniforms.uFirst.value = i ? 0 : 1; pass(mDown, m); src = m; }
      for (let i = mips.length - 1; i > 0; i--) { mUp.uniforms.tSrc.value = mips[i].texture; mUp.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height); mUp.uniforms.uGain.value = 0.86; pass(mUp, mips[i - 1]); }
      const u = mOut.uniforms; u.tScene.value = main.texture; u.tBloom.value = mips[0].texture; u.uRes.value.set(w, h);
      u.uTime.value = time; u.uHit.value = hit; u.uFaint.value = faint; u.uSpeed.value = speed;
      pass(mOut, null);
      renderer.autoClear = auto; renderer.shadowMap.autoUpdate = shadows; renderer.info.autoReset = info;
    },
    setSize(cw, ch, ratio) { w = Math.max(2, Math.round(cw * ratio)); h = Math.max(2, Math.round(ch * ratio)); allocate(); },
    setQuality(next) { if (next !== q) { q = next; allocate(); } },
    hit(a) { hit = Math.min(1, Math.max(hit, a)); },
    setFaint(v) { faintTo = v; },
    setSpeed(v) { speedTo = v; },
  };
}
