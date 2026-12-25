// Baked city light and height mist for every lit material in the scene, including the ones other modules own.
// Hundreds of lamps, shop windows and signs live in two small textures (see citylight.ts) that the stock three.js
// lighting chunks sample by world position, so a character under any street lamp is lit without a real light.
import * as THREE from 'three';

/** Metres covered by the light textures, centred on the origin. */
export const CITY_SIZE = 300;

/** Uniform objects shared by reference between all world materials. */
export const U = {
  uTime: { value: 0 },
  /** 0..1 bank alarm strobe envelope */
  uAlarm: { value: 0 },
  /** 1 while the planar reflection renders, so shaders can take the cheap path */
  uMirror: { value: 0 },
  uNoise: { value: null as THREE.Texture | null },
};

const chunk = THREE.ShaderChunk as Record<string, string>;

const cityPars = /* glsl */`
uniform sampler2D cityLightA;
uniform sampler2D cityLightB;
struct CityLight { vec3 color; vec3 dir; float indoor; float sky; };
/** wp: world position, wn: world normal, used to look at the lit side of thin walls */
CityLight getCityLight( vec3 wp, vec3 wn ) {
  vec2 uv = ( wp.xz + wn.xz * 0.45 ) / ${CITY_SIZE.toFixed(1)} + 0.5;
  vec4 a = textureLod( cityLightA, uv, 0.0 ), b = textureLod( cityLightB, uv, 0.0 );
  float below = step( wp.y, 6.3 );
  float up = max( wp.y - b.z, 0.0 ) / 5.0;
  CityLight c;
  c.indoor = a.a * below;
  c.color = a.rgb / ( 1.0 + up * up ) * ( 1.0 - a.a * ( 1.0 - below ) );
  c.dir = normalize( vec3( b.x, b.z - wp.y + 0.6, b.y ) );
  c.sky = mix( b.w, 1.0, clamp( wp.y / 34.0, 0.0, 1.0 ) ) * ( 1.0 - c.indoor );
  return c;
}
`;

// Lamps are areas, not points: a mirror-smooth pane would otherwise turn each one into a firefly.
// The original roughness returns before the environment lookup.
const cityBegin = /* glsl */`
#ifdef STANDARD
  float smoothRoughness = material.roughness; material.roughness = max( material.roughness, 0.24 );
  #ifdef USE_CLEARCOAT
    float smoothCoat = material.clearcoatRoughness; material.clearcoatRoughness = max( material.clearcoatRoughness, 0.2 );
  #endif
#endif
vec3 cityPos = ( vec4( -vViewPosition - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz;
vec3 cityNormal = ( vec4( normal, 0.0 ) * viewMatrix ).xyz; float moonShade = 1.0;
CityLight city = getCityLight( cityPos, cityNormal );
`;

const cityDirect = /* glsl */`
#if defined( RE_Direct )
  directLight.color = city.color * mix( 0.85, 0.24, city.indoor );
  directLight.direction = normalize( ( viewMatrix * vec4( city.dir, 0.0 ) ).xyz );
  directLight.visible = true;
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
`;

const fogParsFragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogView;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; // carries the time, the haze and mist constants live in the chunk
    uniform float fogFar;  // haze density
  #endif
  float mistNoise( vec2 p ) {
    vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
    vec4 h = fract( sin( vec4( dot( i, vec2( 127.1, 311.7 ) ), dot( i + vec2( 1, 0 ), vec2( 127.1, 311.7 ) ), dot( i + vec2( 0, 1 ), vec2( 127.1, 311.7 ) ), dot( i + 1.0, vec2( 127.1, 311.7 ) ) ) ) * 43758.5453 );
    return mix( mix( h.x, h.y, f.x ), mix( h.z, h.w, f.x ), f.y );
  }
  /** rgb: in-scattered colour, a: opacity. off = world offset from the camera */
  vec4 cityFog( vec3 off, float time, float density ) {
    float d = length( off ); vec3 rd = off / max( d, 1e-3 );
    vec3 at = cameraPosition + off;
    float haze = 1.0 - exp( -pow( d * density, 1.35 ) );
    float n = mistNoise( at.xz * 0.11 + vec2( time * 0.09, time * 0.05 ) ) * 0.65 + mistNoise( at.xz * 0.31 - time * 0.07 ) * 0.35;
    float k = 0.85, t = k * off.y;
    float column = exp( -max( cameraPosition.y, 0.0 ) * k ) * d * ( abs( t ) < 1e-3 ? 1.0 : ( 1.0 - exp( -t ) ) / t );
    float mist = 1.0 - exp( -column * 0.05 * n * smoothstep( 6.0, 26.0, d ) );
    float a = 1.0 - ( 1.0 - haze ) * ( 1.0 - min( mist, 0.4 ) );
    // the haze is warmer and brighter low over the streets, colder up high
    vec3 tint = mix( vec3( 1.25, 1.0, 1.12 ), vec3( 0.55, 0.72, 0.95 ), smoothstep( -0.02, 0.45, rd.y ) );
    return vec4( fogColor * tint, a );
  }
#endif
`;

const fogFragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  #else
    vec4 fogResult = cityFog( ( vec4( vFogView, 0.0 ) * viewMatrix ).xyz, fogNear, fogFar );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogResult.rgb, fogResult.a );
  #endif
#endif
`;

function replaceOnce(name: string, from: string, to: string) {
  if (!chunk[name].includes(from)) throw new Error(`three chunk ${name} changed: ${from}`);
  chunk[name] = chunk[name].replace(from, to);
}

let patched = false;
/** Must run before the first material compiles. Safe to call again. */
function patchChunks() {
  if (patched) return;
  patched = true;
  chunk.lights_pars_begin = cityPars + chunk.lights_pars_begin;
  replaceOnce('lights_fragment_begin', 'IncidentLight directLight;', 'IncidentLight directLight;\n' + cityBegin + cityDirect);
  // indoors the moon turns into a soft ceiling light, so bodies keep a shadow under a roof
  replaceOnce('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color = mix( directLight.color * ( 0.55 + 0.45 * city.sky ), city.color * 1.2, city.indoor );');
  // lamps cast no shadows of their own, so the moon's also dims them on floors: it keeps people and props grounded
  replaceOnce('lights_fragment_begin', 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap', 'directLight.color *= moonShade = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap');
  chunk.lights_fragment_end += '\nfloat grounded = mix( 1.0, 0.5 + 0.5 * moonShade, smoothstep( 0.6, 0.95, cityNormal.y ) );\nreflectedLight.directDiffuse *= grounded; reflectedLight.indirectDiffuse *= grounded;\n';
  replaceOnce('lights_fragment_maps', '#if defined( RE_IndirectDiffuse )',
    '#ifdef STANDARD\n\tmaterial.roughness = smoothRoughness;\n\t#ifdef USE_CLEARCOAT\n\t\tmaterial.clearcoatRoughness = smoothCoat;\n\t#endif\n#endif\n#if defined( RE_IndirectDiffuse )\n\tirradiance = irradiance * city.sky + city.color * mix( 0.24, 0.5, city.indoor );');
  replaceOnce('lights_fragment_maps', 'irradiance += getIBLIrradiance( geometryNormal );', 'irradiance += getIBLIrradiance( geometryNormal ) * city.sky;');
  replaceOnce('lights_fragment_maps', 'radiance += iblRadiance;', `// indoors the street environment only lends its shape, the colour comes from the room
	radiance += mix( iblRadiance, vec3( dot( iblRadiance, vec3( 0.3, 0.5, 0.2 ) ) ) * city.color * 0.8, city.indoor );
	#ifndef CITY_WORLD
		// thin rim on people and cars, so they separate from dark streets
		float cityRim = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 ) * saturate( 0.6 + 0.6 * geometryNormal.y );
		reflectedLight.indirectSpecular += cityRim * ( vec3( 0.10, 0.17, 0.25 ) * ( 1.0 - city.indoor ) + city.color * 0.12 );
	#endif`);
  chunk.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying vec3 vFogView;\n#endif';
  chunk.fog_vertex = '#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z;\n\tvFogView = mvPosition.xyz;\n#endif';
  chunk.fog_pars_fragment = fogParsFragment;
  chunk.fog_fragment = fogFragment;
}
patchChunks();

/** three clones these uniforms into every material it compiles from now on. */
export function setCityLight(a: THREE.DataTexture, b: THREE.DataTexture) {
  const lib = THREE.ShaderLib as unknown as Record<string, { uniforms: Record<string, THREE.IUniform> }>;
  for (const name of ['standard', 'physical', 'lambert', 'phong', 'toon']) {
    lib[name].uniforms.cityLightA = { value: a };
    lib[name].uniforms.cityLightB = { value: b };
  }
}

/** Tiling RGBA noise. r: soft fbm, g: fine fbm, b: white, a: cracks (distance to cell borders). */
export function makeNoise(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  let s = 12345;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const lattice = (n: number) => Float32Array.from({ length: n * n }, rnd);
  const layers = [4, 8, 16, 32, 64, 128].map(n => ({ n, v: lattice(n) }));
  const sample = (l: { n: number; v: Float32Array }, u: number, v: number) => {
    const x = u * l.n, y = v * l.n, x0 = Math.floor(x), y0 = Math.floor(y);
    let fx = x - x0, fy = y - y0; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const g = (a: number, b: number) => l.v[(b % l.n) * l.n + (a % l.n)];
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
  };
  const C = 7, cells = Array.from({ length: C * C }, () => [rnd(), rnd()]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = (y * size + x) * 4;
    const f = (from: number) => {
      let sum = 0, amp = 0.5, total = 0;
      for (let k = from; k < from + 4 && k < layers.length; k++) { sum += sample(layers[k], u, v) * amp; total += amp; amp *= 0.55; }
      return sum / total;
    };
    const wu = (u + (sample(layers[2], u, v) - 0.5) * 0.05 + 1) % 1, wv = (v + (sample(layers[3], u, v) - 0.5) * 0.05 + 1) % 1;
    let d1 = 9, d2 = 9;
    const cx = Math.floor(wu * C), cy = Math.floor(wv * C);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const p = cells[((cy + b + C) % C) * C + ((cx + a + C) % C)];
      const d = Math.hypot(cx + a + p[0] - wu * C, cy + b + p[1] - wv * C);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    data[i] = Math.min(255, Math.max(0, (f(0) - 0.5) * 1.9 * 255 + 127)); data[i + 1] = Math.min(255, Math.max(0, (f(2) - 0.5) * 1.8 * 255 + 127));
    data[i + 2] = rnd() * 255; data[i + 3] = Math.min(255, (d2 - d1) * 600);
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
