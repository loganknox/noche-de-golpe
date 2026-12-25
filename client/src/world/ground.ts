// Streets, kerbs and block surfaces in one draw: markings, tiles, puddles with rain rings and the wet reflection.
import * as THREE from 'three';
import { BANK, BLOCK, CURB, HIDEOUT, MAP, WORLD_HALF, rng, type BlockKind } from '../../../shared/map.ts';
import { U } from './atmosphere.ts';
import { bumpGLSL } from './kit.ts';
import type { Quality } from '../contracts.ts';

const KIND: Record<BlockKind, number> = { towers: 1, bank: 2, police: 3, hideout: 4, park: 5, parking: 6, jewelry: 7, market: 8 };

export function groundGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], kind: number[] = [], idx: number[] = [];
  const quad = (p: number[][], n: number[], k: number) => { const b = pos.length / 3; for (const v of p) { pos.push(...v); nor.push(...n); kind.push(k); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const top = (x0: number, x1: number, z0: number, z1: number, y: number, k: number) => quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], k);
  // split so the interpolated positions stay precise near the camera
  const L = WORLD_HALF, N = 8, s = (2 * L) / N;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) top(-L + i * s, -L + (i + 1) * s, -L + j * s, -L + (j + 1) * s, 0, 0);
  const slab = (x0: number, x1: number, z0: number, z1: number, k: number) => {
    top(x0, x1, z0, z1, CURB, k);
    quad([[x0, 0, z1], [x1, 0, z1], [x1, CURB, z1], [x0, CURB, z1]], [0, 0, 1], 9); quad([[x1, 0, z0], [x0, 0, z0], [x0, CURB, z0], [x1, CURB, z0]], [0, 0, -1], 9);
    quad([[x1, 0, z1], [x1, 0, z0], [x1, CURB, z0], [x1, CURB, z1]], [1, 0, 0], 9); quad([[x0, 0, z0], [x0, 0, z1], [x0, CURB, z1], [x0, CURB, z0]], [-1, 0, 0], 9);
  };
  const H = BLOCK / 2;
  for (const b of MAP.blocks) slab(b.x - H, b.x + H, b.z - H, b.z + H, KIND[b.kind]);
  // outside the limit: pavement in front of the outer buildings and the blocked avenues
  const far = 230;
  for (let k = 0; k < 5; k++) { const c = (k - 2) * 48; for (const sgn of [-1, 1]) { const a = sgn * L, o = sgn * 146; slab(Math.min(a, o), Math.max(a, o), c - H, c + H, 10); slab(c - H, c + H, Math.min(a, o), Math.max(a, o), 10); } }
  for (const c of [-120, -72, -24, 24, 72, 120]) for (const sgn of [-1, 1]) { const a = sgn * L, o = sgn * far; top(Math.min(a, o), Math.max(a, o), c - 7, c + 7, 0, 0); top(c - 7, c + 7, Math.min(a, o), Math.max(a, o), 0, 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1)); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}

/** Manholes on the inner streets; some of them breathe steam. */
export function manholes(): { x: number; z: number; steam: boolean }[] {
  const r = rng(909), out: { x: number; z: number; steam: boolean }[] = [];
  for (const c of [-72, -24, 24, 72]) for (let k = -2; k <= 2; k++) {
    if (r() < 0.75) out.push({ x: c + (r() < 0.5 ? -2.4 : 2.4), z: k * 48 + (r() - 0.5) * 18, steam: r() < 0.42 });
    if (r() < 0.75) out.push({ x: k * 48 + (r() - 0.5) * 18, z: c + (r() < 0.5 ? -2.4 : 2.4), steam: r() < 0.42 });
  }
  return out;
}

const rect = (r: { x0: number; x1: number; z0: number; z1: number }) => `vec4( ${[r.x0, r.x1, r.z0, r.z1].map(v => v.toFixed(2)).join(', ')} )`;
const V = BANK.vault, W = BANK.wall, HALL = { x0: BANK.x0 + W, x1: BANK.x1 - W, z0: V.z1 - W / 2, z1: BANK.z1 - W / 2 }, ROOM = { x0: V.x0, x1: V.x1, z0: BANK.z0, z1: V.z1 - W / 2 };

const pars = /* glsl */`
uniform float uTime; uniform sampler2D uNoise; uniform sampler2D uMirrorTex; uniform mat4 uMirrorMat;
varying vec3 vWp; varying float vKind;
${bumpGLSL}
float inRect( vec2 p, vec4 r, float px ) { vec2 d = max( vec2( r.x - p.x, r.z - p.y ), vec2( p.x - r.y, p.y - r.w ) ); return smoothstep( px, -px, max( d.x, d.y ) ); }
float gh( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float band( float x, float a, float b, float px ) { return smoothstep( a - px, a + px, x ) * smoothstep( b + px, b - px, x ); }
float gj( float x, float w, float px ) { float d = min( fract( x ), 1.0 - fract( x ) ); return smoothstep( w + px, w - px * 0.5, d ); }
/** rings left by drops, as a slope */
vec2 rings( vec2 p, float t ) {
  vec2 s = vec2( 0.0 );
  for ( int k = 0; k < 2; k ++ ) {
    vec2 q = p * ( k == 0 ? 1.7 : 2.9 ) + float( k ) * 7.3, c = floor( q ); float h = gh( c ), life = fract( t * ( 0.8 + 0.5 * h ) + h * 9.0 );
    vec2 o = 0.3 + 0.4 * vec2( gh( c + 3.1 + floor( t * ( 0.8 + 0.5 * h ) + h * 9.0 ) ), gh( c + 5.7 ) ); vec2 d = q - c - o; float r = length( d );
    s += d / max( r, 1e-3 ) * sin( ( r - life * 0.42 ) * 62.0 ) * smoothstep( 0.07, 0.0, abs( r - life * 0.42 ) ) * ( 1.0 - life );
  }
  return s;
}
float markings( vec2 l, float px ) {
  // l is relative to the nearest junction centre
  float m = 0.0; vec2 a = abs( l );
  for ( int k = 0; k < 2; k ++ ) {
    vec2 q = k == 0 ? l : vec2( -l.y, l.x ); vec2 b = abs( q );
    if ( b.x < 7.0 && b.y > 7.0 ) {
      m = max( m, band( b.y, 8.3, 11.3, px ) * band( fract( q.x / 1.0 + 0.25 ), 0.25, 0.75, px ) * step( b.x, 6.3 ) );
      m = max( m, band( b.y, 12.1, 12.5, px ) * step( 0.0, q.x * q.y ) * step( b.x, 4.5 ) );
      float run = step( 13.2, b.y );
      m = max( m, run * band( b.x, -0.075, 0.075, px ) * band( fract( b.y / 4.0 ), 0.1, 0.6, px / 4.0 ) );
      m = max( m, run * band( b.x, 4.52, 4.62, px ) * band( fract( b.y / 5.4 + 0.12 ), 0.0, 0.9, 0.02 ) );
      vec2 r = vec2( b.x - 2.3, b.y - 15.5 ); // straight-ahead arrow on the approach lane
      float ar = max( band( r.x, -0.07, 0.07, px ) * band( r.y, 0.0, 2.2, px ), step( r.y, 0.0 ) * step( -0.95, r.y ) * smoothstep( px, -px, abs( r.x ) - ( r.y + 0.95 ) * 0.38 ) );
      m = max( m, ar * step( 0.0, q.x * q.y ) );
    }
  }
  return m;
}
`;

const surface = /* glsl */`
int gk = int( vKind + 0.5 );
vec2 gp = vWp.xz; float gpx = length( fwidth( gp ) ) * 0.6;
vec4 n1 = texture2D( uNoise, gp * 0.017 ), n2 = texture2D( uNoise, gp * 0.113 ), n3 = texture2D( uNoise, gp * 0.83 );
vec2 blk = gp - floor( gp / 48.0 + 0.5 ) * 48.0;             // from the block centre
vec2 jun = gp - ( floor( gp / 48.0 ) + 0.5 ) * 48.0;         // from the junction centre
float fine = smoothstep( 0.06, 0.012, gpx );
float polish = 0.0, puddle = 0.0, wetSpec = 0.0, height = 0.0;
vec3 gc; float gr;
bool road = gk == 0;
bool hall = gk == 2 && ( inRect( gp, ${rect(HALL)}, 0.001 ) > 0.5 || ( abs( gp.x ) < ${BANK.door.x1.toFixed(1)} && gp.y > 0.0 && gp.y < ${BANK.z1.toFixed(1)} ) || ( gp.x > 0.0 && gp.x < ${BANK.x1.toFixed(1)} && gp.y > ${BANK.sideDoor.z0.toFixed(1)} && gp.y < ${BANK.sideDoor.z1.toFixed(1)} ) );
bool vaultFloor = gk == 2 && inRect( gp, ${rect(ROOM)}, 0.001 ) > 0.5, garage = gk == 4 && inRect( gp, ${rect(HIDEOUT)}, 0.001 ) > 0.5;
float inner = max( abs( blk.x ), abs( blk.y ) );
if ( hall ) {
  // polished marble in two tones, with the red runner to the vault
  vec2 t = gp / 1.25, c = floor( t ); float odd = fract( ( c.x + c.y ) * 0.5 ) * 2.0, h = gh( c );
  vec4 w = texture2D( uNoise, gp * 0.043 + h + ( n2.rg - 0.5 ) * 0.09 ); float vein = pow( 1.0 - abs( w.r - 0.5 ) * 2.0, 16.0 ) + 0.4 * pow( 1.0 - abs( texture2D( uNoise, gp * 0.13 + h * 3.0 ).r - 0.5 ) * 2.0, 20.0 );
  vec3 a = mix( vec3( 0.52, 0.48, 0.42 ), vec3( 0.055, 0.075, 0.068 ), odd ); gc = mix( a, odd > 0.5 ? vec3( 0.32, 0.34, 0.3 ) : vec3( 0.25, 0.2, 0.16 ), clamp( vein, 0.0, 1.0 ) * 0.6 ) * ( 0.88 + 0.2 * h );
  vec2 f = abs( fract( t ) - 0.5 ); float dia = step( 0.86, f.x + f.y ); gc = mix( gc, vec3( 0.34, 0.2, 0.08 ), dia );
  float j = max( gj( t.x, 0.004, gpx / 1.25 ), gj( t.y, 0.004, gpx / 1.25 ) ) * ( 1.0 - dia ); gc *= 1.0 - 0.6 * j; gr = 0.12; polish = 1.0 - j;
  float rug = inRect( gp, vec4( -1.5, 1.5, -3.7, 8.7 ), gpx ), hem = rug - inRect( gp, vec4( -1.38, 1.38, -3.58, 8.58 ), gpx ) + inRect( gp, vec4( -1.24, 1.24, -3.44, 8.44 ), gpx ) - inRect( gp, vec4( -1.2, 1.2, -3.4, 8.4 ), gpx );
  gc = mix( gc, vec3( 0.2, 0.012, 0.018 ) * ( 0.75 + 0.5 * n3.g ), rug ); gc = mix( gc, vec3( 0.5, 0.3, 0.08 ), hem ); gr = mix( gr, 0.95, rug ); polish *= 1.0 - rug; height = rug * n3.b * 0.002;
} else if ( vaultFloor ) {
  vec2 t = gp / 1.0, c = floor( t ); float h = gh( c ), j = max( gj( t.x, 0.008, gpx ), gj( t.y, 0.008, gpx ) );
  gc = vec3( 0.2, 0.22, 0.24 ) * ( 0.7 + 0.35 * h ) * ( 0.8 + 0.3 * n2.r ) * ( 1.0 - 0.7 * j ); gr = 0.24; polish = 0.75 * ( 1.0 - j );
  vec2 q = fract( gp * 7.0 ) - 0.5; float stud = smoothstep( 0.2, 0.14, length( q * ( gh( floor( gp * 7.0 ) ) > 0.5 ? vec2( 1.0, 0.45 ) : vec2( 0.45, 1.0 ) ) ) ) * smoothstep( 0.05, 0.015, gpx ); height = stud * 0.004; gc *= 1.0 + 0.25 * stud;
  float hz = step( -5.45, gp.y ) * step( abs( gp.x ), 1.9 ); gc = mix( gc, mix( vec3( 0.55, 0.34, 0.02 ), vec3( 0.02 ), step( 0.5, fract( ( gp.x + gp.y ) * 2.2 ) ) ), hz );
} else if ( garage ) {
  float oil = smoothstep( 0.52, 0.7, n1.g * 0.45 + n2.g * 0.55 ); gc = vec3( 0.17, 0.16, 0.145 ) * ( 0.65 + 0.6 * n2.r ) * ( 1.0 + ( n3.g - 0.5 ) * 0.3 ); vec2 t = gp / 4.0; float j = max( gj( t.x, 0.003, gpx / 4.0 ), gj( t.y, 0.003, gpx / 4.0 ) ); gc *= 1.0 - 0.6 * j;
  vec4 D = ${rect(HIDEOUT.deposit)}; float zone = inRect( gp, D, gpx ), core = inRect( gp, D + vec4( 0.4, -0.4, 0.4, -0.4 ), gpx ), worn = smoothstep( 0.25, 0.42, n3.g * 0.5 + n2.g * 0.5 );
  gc = mix( gc, mix( vec3( 0.6, 0.36, 0.02 ), vec3( 0.025 ), step( 0.5, fract( ( gp.x + gp.y ) * 0.9 ) ) ), ( zone - core ) * worn ); gc = mix( gc, vec3( 0.05, 0.13, 0.075 ), core * worn * 0.8 );
  vec2 m = gp - vec2( 0.5 * ( D.x + D.y ), 0.5 * ( D.z + D.w ) ); m = vec2( m.y, m.x ); // reads from the gate
  float S = max( band( abs( length( m - vec2( 0.0, 0.7 * sign( m.y ) ) ) - 0.7 ), -1.0, 0.17, gpx ) * ( m.x * sign( m.y ) < 0.0 || abs( m.y ) > 0.7 ? 1.0 : 0.0 ), band( m.x, -0.12, 0.12, gpx ) * step( abs( m.y ), 1.95 ) );
  float ringD = band( abs( length( m ) - 2.7 ), -1.0, 0.09, gpx ); gc = mix( gc, vec3( 0.75, 0.62, 0.3 ), max( S, ringD ) * worn * 0.85 );
  gc *= 1.0 - 0.7 * oil; gr = mix( 0.42, 0.14, oil ); polish = 0.12 + 0.5 * oil; height = -j * 0.004;
} else if ( road || gk == 6 || ( gk == 3 && blk.y > 2.0 && inner < 16.6 ) ) {
  float patchy = smoothstep( 0.5, 0.52, texture2D( uNoise, floor( gp / 3.0 ) * 0.137 ).g ) * smoothstep( 0.56, 0.6, n1.g );
  gc = vec3( 0.044, 0.047, 0.054 ) * ( 0.62 + 0.55 * n2.r + 0.4 * n1.r ) * ( 1.0 - 0.3 * patchy );
  gc *= 1.0 + ( n3.b - 0.5 ) * 0.9 * fine; height = n3.b * 0.0025 * fine;
  float crack = smoothstep( 0.05, 0.0, n2.a ) * smoothstep( 0.45, 0.62, n1.g ) * smoothstep( 0.05, 0.02, gpx ); gc *= 1.0 - 0.7 * crack; height -= crack * 0.004;
  float lane = min( abs( abs( jun.x ) - 2.3 ), abs( abs( jun.y ) - 2.3 ) ); float track = smoothstep( 0.35, 0.1, abs( lane - 0.8 ) ); gc *= 1.0 - 0.18 * track;
  float paint = 0.0; vec3 pc = vec3( 0.62, 0.62, 0.58 );
  if ( road ) paint = markings( jun, gpx );
  else if ( gk == 6 ) {
    paint = band( abs( blk.y + 8.0 ), 0.0, 3.0, gpx ) * band( abs( fract( ( blk.x + 13.2 ) / 3.25 ) - 0.5 ), 0.47, 0.6, gpx / 3.25 ) * step( abs( blk.x ), 13.3 ); paint = max( paint, band( blk.y, -11.1, -10.98, gpx ) * step( abs( blk.x ), 13.3 ) );
    vec2 pp = blk - vec2( -3.0, -1.5 ); float P = max( band( pp.x, -0.6, -0.3, gpx ) * band( pp.y, -1.2, 1.2, gpx ), band( length( ( pp - vec2( -0.1, -0.55 ) ) ), 0.36, 0.66, gpx ) * step( -0.45, pp.x ) ); paint = max( paint, P );
  } else { paint = band( abs( blk.y - 9.0 ), 0.0, 2.9, gpx ) * band( abs( fract( blk.x / 6.0 ) - 0.5 ), -0.01, 0.012, gpx / 6.0 ) * step( abs( blk.x ), 13.0 ); pc = vec3( 0.25, 0.45, 0.75 ); }
  float worn = smoothstep( 0.28, 0.5, n3.g * 0.55 + n2.g * 0.5 ); gc = mix( gc, pc * ( 0.55 + 0.35 * n2.g ), paint * worn * 0.85 );
  gr = 0.5 - 0.12 * n1.r - 0.1 * track - 0.1 * paint;
  float gutter = road ? smoothstep( 5.7, 6.9, min( abs( jun.x ) < 7.0 ? abs( jun.x ) : 0.0, 99.0 ) ) * step( 7.0, abs( jun.y ) ) + smoothstep( 5.7, 6.9, abs( jun.y ) < 7.0 ? abs( jun.y ) : 0.0 ) * step( 7.0, abs( jun.x ) ) : 0.0;
  float low = n1.r * 0.62 + n2.r * 0.3 + gutter * 0.13 + track * 0.035;
  puddle = smoothstep( 0.545, 0.6, low ); wetSpec = 0.55 + 0.45 * smoothstep( 0.4, 0.55, low );
} else if ( gk == 5 && inner < 13.6 ) {
  vec2 a = abs( blk ); float path = min( min( a.x, a.y ) - 1.7, length( blk ) - 6.4 ) + ( n2.g - 0.5 ) * 0.25; path = min( path, abs( length( blk ) - 11.8 ) - 0.9 );
  float g = smoothstep( -0.02, 0.05, path );
  vec3 gravel = vec3( 0.2, 0.17, 0.13 ) * ( 0.55 + 0.7 * n3.g ) , lawn = mix( vec3( 0.022, 0.05, 0.018 ), vec3( 0.05, 0.085, 0.025 ), n2.r ) * ( 0.5 + 0.9 * n3.g );
  gc = mix( gravel, lawn, g ); gc *= 1.0 - 0.6 * band( path, -0.06, 0.02, gpx ); gr = mix( 0.55, 0.85, g ); height = n3.g * mix( 0.004, 0.02, g ) * fine; puddle = smoothstep( 0.6, 0.66, n1.r * 0.6 + n2.r * 0.35 ) * ( 1.0 - g ); wetSpec = 0.3 * ( 1.0 - g );
} else {
  bool kerb = gk == 9 || max( abs( blk.x ), abs( blk.y ) ) > 16.68;
  if ( gk == 10 ) kerb = false;
  if ( kerb ) { gc = vec3( 0.19, 0.185, 0.175 ) * ( 0.6 + 0.6 * n3.g ) * ( 0.7 + 0.4 * n2.r ); float j = max( gj( gp.x, 0.008, gpx ), gj( gp.y, 0.008, gpx ) ); gc *= 1.0 - 0.5 * j; gr = 0.42; wetSpec = 0.45; }
  else {
    bool plaza = ( gk == 2 || gk == 7 ) && inner < 16.7, alley = gk == 1 && inner < 13.5, apron = gk == 4 && inner < 13.4;
    float size = plaza ? 1.2 : alley || apron ? 3.0 : 0.4; vec2 t = gp / size, f = fract( t ), c = floor( t ); float h = gh( c );
    float j = max( gj( t.x, 0.012 / size, gpx / size ), gj( t.y, 0.012 / size, gpx / size ) );
    vec3 base = plaza ? mix( vec3( 0.17, 0.155, 0.135 ), vec3( 0.075, 0.072, 0.075 ), step( 0.5, fract( ( c.x + c.y ) * 0.5 ) ) ) : alley ? vec3( 0.11, 0.105, 0.1 ) : apron ? vec3( 0.14, 0.135, 0.125 ) : vec3( 0.185, 0.178, 0.165 );
    gc = base * ( 0.78 + 0.35 * h ) * ( 0.6 + 0.6 * n2.r + 0.15 * ( n3.g - 0.5 ) );
    if ( ! plaza && ! alley && ! apron ) { // pressed flower tile
      vec2 q = f - 0.5; float a = atan( q.y, q.x ), r = length( q ); float petal = smoothstep( 0.03, 0.0, abs( r - 0.27 - 0.09 * cos( a * 4.0 ) ) - 0.012 ) + smoothstep( 0.02, 0.0, abs( r - 0.1 ) - 0.012 );
      petal *= smoothstep( 0.02, 0.006, gpx ); gc *= 1.0 - 0.35 * petal; height = -petal * 0.003;
      float gum = step( 0.985, gh( floor( gp * 3.1 ) ) ) * smoothstep( 0.22, 0.16, length( fract( gp * 3.1 ) - 0.5 ) ); gc *= 1.0 - 0.6 * gum;
    }
    if ( apron ) { float oil = smoothstep( 0.55, 0.7, n1.g * 0.5 + n2.g * 0.5 ); gc *= 1.0 - 0.6 * oil; }
    j *= smoothstep( 0.09, 0.02, gpx ); gc *= 1.0 - 0.55 * j; height -= j * 0.004;
    gr = plaza ? 0.24 : 0.46 - 0.14 * n1.r; float low = n1.r * 0.55 + n2.r * 0.35 + ( h - 0.5 ) * 0.05; puddle = smoothstep( 0.565, 0.605, low ) * 0.9; wetSpec = plaza ? 0.8 : 0.42 + 0.3 * smoothstep( 0.42, 0.56, low );
  }
}
if ( vWp.y < 0.13 && gk == 9 ) { puddle = 0.0; wetSpec = 0.2; }
gc *= mix( 1.0, 0.42, puddle ); gr = mix( gr, 0.05, puddle );
diffuseColor.rgb = gc;
`;

const reflectHigh = /* glsl */`
{
  vec3 V = normalize( cameraPosition - vWp ); float cosV = clamp( V.y, 0.0, 1.0 );
  vec2 slope = ( texture2D( uNoise, gp * 0.21 + uTime * 0.012 ).rg - 0.5 ) * 0.02 + ( n3.rg - 0.5 ) * 0.05 * ( 1.0 - puddle );
  if ( polish > 0.0 ) slope *= 0.12;
  slope += rings( gp, uTime ) * 0.05 * puddle * smoothstep( 26.0, 6.0, length( cameraPosition - vWp ) );
  vec4 mp = uMirrorMat * vec4( vWp.x + slope.x * 6.0, 0.05, vWp.z + slope.y * 6.0, 1.0 ); vec2 muv = mp.xy / mp.w;
  float grz = pow( 1.0 - cosV, 5.0 );
  vec3 still = textureLod( uMirrorTex, muv, 0.6 ).rgb;
  // rough wet stone drags highlights towards the viewer
  vec3 smear = vec3( 0.0 ); float jit = gh( gl_FragCoord.xy ) - 0.5;
  smear += min( textureLod( uMirrorTex, muv - vec2( 0.0, 0.010 + 0.010 * jit ), 2.6 ).rgb, 6.0 ) * 0.34;
  smear += min( textureLod( uMirrorTex, muv - vec2( 0.0, 0.040 + 0.022 * jit ), 3.4 ).rgb, 6.0 ) * 0.27;
  smear += min( textureLod( uMirrorTex, muv - vec2( 0.0, 0.092 + 0.036 * jit ), 4.2 ).rgb, 6.0 ) * 0.21;
  smear += min( textureLod( uMirrorTex, muv + vec2( 0.0, 0.036 + 0.020 * jit ), 3.6 ).rgb, 6.0 ) * 0.18;
  vec3 mirror = mix( smear * wetSpec * ( 0.085 + 0.95 * grz ), still * ( 0.06 + 0.94 * grz ), puddle );
  if ( polish > 0.0 ) mirror = textureLod( uMirrorTex, muv, 1.0 + 9.0 * gr ).rgb * polish * ( 0.07 + 0.75 * grz );
  totalEmissiveRadiance += min( mirror, vec3( 14.0 ) );
}
`;
const reflectMedium = /* glsl */`
{
  // no mirror pass: look up the baked street light where the reflected ray meets lamp height
  vec3 R = reflect( normalize( vWp - cameraPosition ), vec3( 0.0, 1.0, 0.0 ) ); float grz = pow( 1.0 - clamp( R.y, 0.0, 1.0 ), 5.0 );
  vec2 slope = ( n3.rg - 0.5 ) * 0.5 * ( 1.0 - puddle ) + rings( gp, uTime ) * 0.12 * puddle;
  vec3 hit = vec3( 0.0 );
  for ( int k = 0; k < 3; k ++ ) { float hgt = 2.0 + float( k ) * 2.4; vec2 at = gp + ( R.xz + slope * 0.1 ) * min( hgt / max( R.y, 0.06 ), 40.0 ); hit += textureLod( cityLightA, at / 300.0 + 0.5, 0.0 ).rgb; }
  hit *= 0.1 / ( 1.0 + 0.09 * dot( hit, vec3( 1.0 ) ) ); // the bake is irradiance next to lamps, keep it below glare
  totalEmissiveRadiance += hit * mix( wetSpec * ( 0.03 + 0.5 * grz ), 0.06 + 0.9 * grz, puddle );
}
`;

export function groundMaterial(mirror: { tex: THREE.Texture; matrix: { value: THREE.Matrix4 } }, quality: Quality): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.userData.quality = quality;
  m.defines = { ...m.defines, CITY_WORLD: 1 };
  m.onBeforeCompile = s => {
    const q = m.userData.quality as Quality;
    Object.assign(s.uniforms, { uTime: U.uTime, uNoise: U.uNoise, uMirrorTex: { value: mirror.tex }, uMirrorMat: mirror.matrix });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind; varying float vKind; varying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind; vWp = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + pars).replace('#include <color_fragment>', surface)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gr;')
      .replace('#include <normal_fragment_maps>', q === 'low' ? '' : 'normal = bumpNormal( -vViewPosition, normal, height * ( 1.0 - puddle ) );')
      .replace('#include <emissivemap_fragment>', q === 'high' ? reflectHigh : q === 'medium' ? reflectMedium : '');
  };
  m.customProgramCacheKey = () => 'ground-' + m.userData.quality;
  m.envMapIntensity = quality === 'high' ? 0.25 : 1;
  return m;
}
