// Facades: one quad per wall. The fragment shader builds window grids with real reveals and traces a furnished room behind each pane.
import * as THREE from 'three';
import { U } from './atmosphere.ts';
import { bumpGLSL } from './kit.ts';

/** Wall programs. 0..4 are the tower styles, 10+ are single ground-floor bays. */
export const FAC = {
  brick: 0, office: 1, deco: 2, glass: 3, stucco: 4, police: 5, blind: 6, hall: 7,
  shop: 10, shutter: 11, portal: 12, dark: 13, market: 14, jewels: 15, lobby: 16,
} as const;

export interface FacadeQuad {
  /** bottom-left corner seen from outside */
  x: number; y: number; z: number;
  /** outward normal, horizontal */
  nx: number; nz: number;
  w: number; h: number; style: number; seed: number;
  /** window grid; a ground bay uses 1 and its full height */
  bays?: number; floorH?: number;
  /** fraction of lit windows */
  lit?: number;
}

export class FacadeWriter {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private dim: number[] = []; private sty: number[] = []; private idx: number[] = [];
  add(q: FacadeQuad) {
    const tx = q.nz, tz = -q.nx, b = this.pos.length / 3; // right-hand direction seen from outside
    for (const [u, v] of [[0, 0], [q.w, 0], [q.w, q.h], [0, q.h]]) {
      this.pos.push(q.x + tx * u, q.y + v, q.z + tz * u); this.nor.push(q.nx, 0, q.nz); this.uv.push(u, v);
      this.dim.push(q.w, q.h, q.bays ?? 1, q.floorH ?? q.h); this.sty.push(q.style, q.seed % 1000, q.lit ?? 0.35);
    }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aDim', new THREE.Float32BufferAttribute(this.dim, 4));
    g.setAttribute('aSty', new THREE.Float32BufferAttribute(this.sty, 3));
    g.setIndex(this.idx); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const pars = /* glsl */`
uniform float uTime, uMirror; uniform sampler2D uNoise;
varying vec2 vFuv; varying vec4 vDim; varying vec3 vSty; varying vec3 vWp; varying vec3 vWn;
${bumpGLSL}
float h1( float n ) { return fract( sin( n * 127.1 ) * 43758.5453 ); }
float h2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float line( float d, float w, float px ) { return 1.0 - smoothstep( w - px * 0.5, w + px, abs( d ) ); }
float inBox( vec2 p, vec2 c, vec2 r, float px ) { vec2 d = abs( p - c ) - r; return smoothstep( px, -px * 0.5, max( d.x, d.y ) ); }

vec3 lampColor( float h ) {
  return h < 0.5 ? vec3( 1.0, 0.56, 0.24 ) : h < 0.75 ? vec3( 1.0, 0.74, 0.46 ) : h < 0.88 ? vec3( 0.72, 0.9, 1.0 ) : h < 0.94 ? vec3( 0.28, 0.5, 1.0 ) : h < 0.97 ? vec3( 1.0, 0.24, 0.62 ) : vec3( 0.25, 1.0, 0.8 );
}
/** Shelves or furniture painted on a plane inside the room. rgb colour, a coverage */
vec4 goods( vec2 p, float seed, float px ) {
  // products come in runs of the same brand, on shelves with a lit front edge
  vec2 s = vec2( 0.13, 0.44 ), c = floor( p / s ), f = fract( p / s ), run = vec2( floor( c.x / 4.0 + h1( c.y + seed ) ), c.y );
  float brand = h2( run + seed ), k = h2( run * 1.7 + seed + 3.0 ), far = smoothstep( 0.02, 0.09, px );
  float tall = 0.42 + 0.4 * k, hit = step( abs( f.x - 0.5 ), 0.3 + 0.16 * brand ) * step( f.y, tall ) * step( 0.07, h2( c + seed + 9.0 ) );
  vec3 col = brand < 0.3 ? vec3( 0.52, 0.07, 0.05 ) : brand < 0.5 ? vec3( 0.62, 0.4, 0.1 ) : brand < 0.65 ? vec3( 0.07, 0.24, 0.17 ) : brand < 0.8 ? vec3( 0.08, 0.18, 0.36 ) : vec3( 0.58, 0.52, 0.42 );
  col *= 0.75 + 0.5 * h2( c + 4.0 ); col = mix( col, vec3( 0.72, 0.68, 0.6 ), step( abs( f.y - tall * 0.55 ), 0.09 ) * step( 0.35, k ) * 0.8 );
  float board = step( 0.92, f.y ), under = 0.55 + 0.6 * f.y;
  vec4 near = vec4( mix( col * under, vec3( 0.7 ), board ), max( hit, board ) );
  return mix( near, vec4( 0.26, 0.21, 0.17, 0.85 ), far );
}
/** Radiance of a room box seen through a pane. p is on the pane, room spans x -hw..hw, y 0..H, depth D. kind: 0 home, 1 office, 2 shop, 3 jeweller, 4 hall */
vec3 room( vec2 p, vec3 d, float hw, float H, float D, float seed, int kind, vec3 lamp, float px ) {
  float tx = ( ( d.x > 0.0 ? hw : -hw ) - p.x ) / ( abs( d.x ) < 1e-4 ? 1e-4 : d.x );
  float ty = ( ( d.y > 0.0 ? H : 0.0 ) - p.y ) / ( abs( d.y ) < 1e-4 ? 1e-4 : d.y );
  float tz = D / d.z, t = min( tx, min( ty, tz ) );
  vec3 at = vec3( p, 0.0 ) + d * t;
  float w = h1( seed * 3.1 );
  vec3 wall = kind == 1 ? mix( vec3( 0.5, 0.52, 0.54 ), vec3( 0.34, 0.3, 0.26 ), w ) : kind == 2 ? mix( vec3( 0.36, 0.3, 0.24 ), vec3( 0.2, 0.29, 0.31 ), w ) : mix( vec3( 0.62, 0.5, 0.36 ), vec3( 0.42, 0.5, 0.52 ), w );
  if ( kind == 3 ) wall = vec3( 0.16, 0.12, 0.1 );
  if ( kind == 4 ) wall = vec3( 0.7, 0.58, 0.42 );
  vec3 c;
  float shine = 0.0;
  if ( t == ty ) {
    if ( d.y > 0.0 ) {
      c = wall * 0.9;
      vec2 g = kind == 1 || kind == 2 ? abs( fract( vec2( at.x / 1.5, at.z / 1.6 ) ) - 0.5 ) : vec2( length( at.xz - vec2( 0.0, D * 0.5 ) ) );
      shine = kind == 1 || kind == 2 ? step( g.x, 0.36 ) * step( g.y, 0.13 ) : smoothstep( 0.32, 0.26, g.x );
    } else c = kind == 0 ? vec3( 0.2, 0.12, 0.07 ) : vec3( 0.26, 0.26, 0.27 );
  } else if ( t == tx ) {
    c = wall * 0.75;
    if ( kind == 2 ) { vec4 g = goods( vec2( at.z, at.y ), seed + 5.0, px ); c = mix( c * 0.6, g.rgb, g.a * step( at.y, 2.3 ) ); }
  } else {
    c = wall;
    if ( kind == 2 ) { vec4 g = goods( vec2( at.x, at.y ), seed, px ); c = mix( c * 0.5, g.rgb, g.a * step( at.y, 2.3 ) ); }
    else if ( kind != 4 ) {
      float pic = inBox( at.xy, vec2( ( h1( seed + 1.0 ) - 0.5 ) * hw, 1.65 ), vec2( 0.25 + 0.3 * w, 0.24 ), 0.02 );
      float door = inBox( at.xy, vec2( ( h1( seed + 2.0 ) - 0.5 ) * hw * 1.6, 1.0 ), vec2( 0.42, 1.05 ), 0.02 );
      c = mix( c, c * 0.3, door ); c = mix( c, 0.2 + 0.6 * abs( cos( seed + vec3( 0.0, 1.0, 2.0 ) ) ), pic * ( 1.0 - door ) );
    }
  }
  // one furniture or people silhouette plane at mid depth
  float tf = D * 0.48 / d.z;
  if ( tf < t ) {
    vec2 f = p + d.xy * tf; float x = f.x / hw;
    float id = floor( x * 2.5 + seed ), hh = h1( id * 7.7 + seed );
    float top = kind == 2 ? 1.25 * step( 0.35, hh ) : kind == 1 ? 1.08 + 0.35 * step( 0.6, hh ) * step( abs( fract( x * 2.5 + seed ) - 0.5 ), 0.16 ) : 0.85 * step( 0.3, hh ) + 0.25 * hh;
    float sil = step( f.y, top );
    if ( kind == 0 || kind == 1 ) { // somebody standing in a few rooms
      vec2 m = f - vec2( ( h1( seed + 9.0 ) - 0.5 ) * hw, 0.0 ); float who = step( 0.8, h1( seed + 11.0 ) );
      sil = max( sil, who * max( step( length( ( m - vec2( 0.0, 1.62 ) ) * vec2( 1.0, 0.8 ) ), 0.12 ), step( abs( m.x ), 0.23 - 0.05 * m.y * 0.6 ) * step( m.y, 1.45 ) ) );
    }
    if ( kind == 3 ) { // display case with sparkling pieces
      vec2 k = f / vec2( 0.22, 0.2 ); float j = h2( floor( k ) + seed ); float g = smoothstep( 0.3, 0.05, length( fract( k ) - 0.5 ) ) * step( 0.45, j );
      vec3 gem = j > 0.8 ? vec3( 0.5, 0.9, 1.0 ) : vec3( 1.0, 0.75, 0.35 );
      if ( f.y > 0.75 && f.y < 1.65 ) { c = mix( vec3( 0.32, 0.03, 0.05 ), gem * ( 1.5 + 3.0 * h1( floor( uTime * 3.0 ) + j * 91.0 ) * step( 0.93, h1( floor( uTime * 3.0 ) * 1.3 + j * 17.0 ) ) ), g ); at.z = 0.8; at.y = 2.0; }
      else if ( f.y <= 0.75 ) c = vec3( 0.05, 0.035, 0.03 );
    } else if ( sil > 0.5 ) { c = kind == 2 ? goods( f * vec2( 1.0, 1.35 ), seed + 2.0, px ).rgb * 0.8 : c * 0.12 + vec3( 0.02, 0.015, 0.012 ); at = vec3( f, D * 0.48 ); }
  }
  vec3 L = at - vec3( 0.0, H - 0.25, D * 0.5 );
  float li = kind == 1 || kind == 2 ? 0.25 + 0.75 * exp( -1.1 * max( H - at.y, 0.0 ) * 0.5 ) * ( 0.65 + 0.35 * cos( at.x * 4.2 ) ) : 1.0 / ( 0.55 + 0.32 * dot( L, L ) );
  return lamp * ( c * li * 1.5 + shine * 2.6 );
}

struct Wall { vec3 alb; float rough; float metal; vec3 emi; float h; vec3 nt; float glass; };

vec3 wallColor( int s, float seed ) {
  float a = h1( seed * 1.37 + 0.3 ), b = h1( seed * 2.11 + 0.7 );
  if ( s == 0 ) return mix( vec3( 0.36, 0.13, 0.08 ), vec3( 0.42, 0.24, 0.15 ), a ) * ( 0.75 + 0.4 * b );
  if ( s == 1 ) return mix( vec3( 0.34, 0.35, 0.36 ), vec3( 0.42, 0.38, 0.33 ), a ) * ( 0.75 + 0.35 * b );
  if ( s == 2 ) return mix( vec3( 0.52, 0.46, 0.36 ), vec3( 0.42, 0.42, 0.42 ), a ) * ( 0.8 + 0.3 * b );
  if ( s == 3 ) return mix( vec3( 0.03, 0.06, 0.08 ), vec3( 0.06, 0.05, 0.07 ), a );
  if ( s == 4 ) return a < 0.25 ? vec3( 0.58, 0.36, 0.2 ) : a < 0.5 ? vec3( 0.55, 0.47, 0.34 ) : a < 0.75 ? vec3( 0.46, 0.24, 0.2 ) : vec3( 0.3, 0.42, 0.42 );
  if ( s == 5 ) return vec3( 0.36, 0.4, 0.46 );
  return vec3( 0.3, 0.29, 0.28 );
}

void wallAt( inout Wall o, vec2 p, vec3 d, float px ) {
  o.emi = vec3( 0.0 ); o.metal = 0.0; o.h = 0.0; o.nt = vec3( 0.0, 0.0, -1.0 ); o.glass = 0.0;
  int s = int( vSty.x + 0.5 ); float seed = floor( vSty.y + 0.5 ); // interpolation noise would break the hashes
  float W = vDim.x, H = vDim.y, bw = W / vDim.z, fh = vDim.w;
  vec4 nA = texture2D( uNoise, p * 0.045 + seed * 0.13 ), nB = texture2D( uNoise, p * 0.6 );
  float streak = texture2D( uNoise, vec2( p.x * 0.45 + seed * 0.1, p.y * 0.03 ) ).r;
  float grime = ( 0.6 + 0.55 * nA.r ) * ( 0.8 + 0.3 * streak );
  bool grid = s < 6;
  vec3 base = wallColor( s < 7 ? s : 6, seed );
  o.rough = 0.82; o.alb = base * grime;
  float fine = smoothstep( 0.05, 0.015, px );
  // wall texture
  if ( s == 0 ) {
    vec2 b = p / vec2( 0.27, 0.09 ); b.x += 0.5 * mod( floor( b.y ), 2.0 ); vec2 f = fract( b );
    float j = max( step( f.x, 0.05 ), step( f.y, 0.14 ) ) * fine, h = h2( floor( b ) );
    o.alb *= mix( 1.0, 0.62 + 0.72 * h, fine ); o.alb = mix( o.alb, vec3( 0.2, 0.18, 0.16 ) * grime, j * 0.7 ); o.h = -j * 0.008;
  } else if ( s == 1 || s == 5 ) {
    float j = max( line( fract( p.x / bw + 0.5 ) - 0.5, 0.014 / bw, px / bw ), line( fract( p.y / fh ) - 0.5, 0.0, 0.0 ) ); o.alb *= 1.0 - 0.45 * j; o.alb *= 0.9 + 0.2 * nB.g * fine; o.h = nB.g * 0.002 * fine;
  } else if ( s == 2 ) {
    vec2 b = p / vec2( 1.1, 0.6 ); b.x += 0.5 * mod( floor( b.y ), 2.0 ); vec2 f = fract( b ); float j = max( step( f.x, 0.014 ), step( f.y, 0.03 ) ) * fine;
    o.alb *= 0.88 + 0.2 * h2( floor( b ) ); o.alb *= 1.0 - 0.5 * j; o.h = -j * 0.015;
  } else if ( s == 4 ) {
    float peel = smoothstep( 0.7, 0.76, nA.g * 0.6 + nB.r * 0.45 ); o.alb = mix( o.alb, vec3( 0.32, 0.29, 0.26 ) * grime, peel * 0.7 ); o.h = ( nB.g * 0.002 - peel * 0.006 ) * fine;
  } else if ( s >= 6 ) {
    vec2 b = p / vec2( 1.2, 0.8 ); float j = max( line( fract( b.x ) - 0.5, 0.006, px / 1.2 ), line( fract( b.y ) - 0.5, 0.009, px / 0.8 ) ); o.alb *= 1.0 - 0.5 * j * fine; o.h = -j * 0.008 * fine;
  }
  if ( s == 6 ) { // alley wall with posters and tags
    float tag = smoothstep( 0.56, 0.62, texture2D( uNoise, p * vec2( 0.16, 0.3 ) + seed * 0.37 ).g ) * smoothstep( 2.4, 1.6, p.y ) * smoothstep( 0.3, 0.7, p.y );
    vec3 tc = 0.5 + 0.5 * cos( seed + vec3( 0.0, 2.1, 4.2 ) + p.x * 0.6 ); o.alb = mix( o.alb, tc * 0.3, tag * step( 0.4, h1( seed ) ) );
    o.alb *= mix( 0.6, 1.0, smoothstep( 0.0, 1.2, p.y ) ); return;
  }
  if ( s == 11 ) { // roller shutter
    float fr = max( step( p.x, 0.14 ), max( step( W - 0.14, p.x ), step( H - 0.75, p.y ) ) );
    float sl = p.y / 0.11; o.h = fr > 0.5 ? 0.0 : abs( fract( sl ) - 0.5 ) * 0.03 * fine; vec3 paint = mix( vec3( 0.16, 0.17, 0.18 ), 0.12 + 0.2 * abs( cos( seed * 2.0 + vec3( 0.0, 1.0, 2.0 ) ) ), 0.5 );
    vec3 c = paint * ( 0.7 + 0.5 * nA.r ) * ( 0.75 + 0.25 * smoothstep( 0.0, 0.35, fract( sl ) ) );
    float tg = texture2D( uNoise, ( p + vec2( seed, 0.0 ) ) * vec2( 0.13, 0.21 ) ).g; float tag = smoothstep( 0.52, 0.55, tg ) * smoothstep( 0.66, 0.62, tg );
    c = mix( c, 0.45 * ( 0.5 + 0.5 * cos( seed * 5.0 + vec3( 0.0, 2.1, 4.2 ) ) ), tag * 0.85 * step( p.y, 2.6 ) );
    o.alb = mix( c, vec3( 0.07 ), fr ); o.metal = 0.35; o.rough = 0.52; return;
  }

  // --- window rectangle of this cell: centre cx, half width hw, y0..y1, reveal depth
  vec2 cell = vec2( 0.0 ), q = p; q.x -= W * 0.5; float hw, y0, y1, rev, frame = 0.05; vec3 frameC = vec3( 0.05 ); int kind = 0; float depth = 4.0;
  if ( grid ) { cell = floor( vec2( p.x / bw, p.y / fh ) ); q = p - ( cell + vec2( 0.5, 0.0 ) ) * vec2( bw, fh ); }
  float id = h2( cell + seed * 0.731 );
  if ( s == 0 ) { hw = min( bw * 0.27, 0.62 ); y0 = 0.85; y1 = 2.55; rev = 0.2; frameC = vec3( 0.42, 0.4, 0.36 ); }
  else if ( s == 1 ) { hw = bw * 0.5 - 0.13; y0 = 0.95; y1 = fh - 0.55; rev = 0.42; kind = 1; frameC = vec3( 0.06 ); depth = 6.0; }
  else if ( s == 2 ) { hw = min( bw * 0.3, 0.75 ); y0 = 0.55; y1 = fh - 0.55; rev = 0.45; frameC = vec3( 0.11, 0.09, 0.06 ); kind = h1( seed ) > 0.5 ? 1 : 0; }
  else if ( s == 3 ) { hw = bw * 0.5 - 0.03; y0 = 0.62; y1 = fh - 0.03; rev = 0.06; frame = 0.035; kind = 1; frameC = vec3( 0.16, 0.18, 0.2 ); depth = 7.0; }
  else if ( s == 4 ) { hw = min( bw * 0.25, 0.68 ); y0 = 0.08; y1 = 2.45; rev = 0.26; frameC = vec3( 0.4, 0.36, 0.3 ); }
  else if ( s == 5 ) { hw = bw * 0.5 - 0.2; y0 = 1.0; y1 = fh - 0.5; rev = 0.3; kind = 1; depth = 6.0; }
  else if ( s == 7 ) { hw = W * 0.5; y0 = 0.0; y1 = H; rev = 0.25; frame = 0.09; frameC = vec3( 0.16, 0.11, 0.05 ); kind = 4; depth = 7.0; }
  else if ( s == 12 ) { hw = 0.95; y0 = 0.0; y1 = 2.75; rev = 0.7; frame = 0.09; frameC = vec3( 0.1, 0.06, 0.03 ); depth = 5.0; }
  else { hw = W * 0.5 - 0.16; y0 = s == 15 ? 0.7 : s == 16 ? 0.05 : 0.45; y1 = H - 0.95; rev = 0.16; frame = 0.05; kind = s == 15 ? 3 : s == 16 ? 1 : 2; depth = s == 16 ? 9.0 : 4.5; frameC = s == 15 ? vec3( 0.5, 0.36, 0.14 ) : vec3( 0.05 ); }
  if ( grid && s != 3 ) { // lintel and sill stains
    float sill = line( q.y - y0 + 0.06, 0.07, px ) * step( abs( q.x ), hw + 0.12 ), lint = line( q.y - y1 - 0.11, 0.11, px ) * step( abs( q.x ), hw + 0.14 );
    float trim = max( sill, lint ) * ( s == 1 || s == 5 ? 0.0 : 1.0 ); o.alb = mix( o.alb, vec3( 0.42, 0.39, 0.34 ) * grime, trim * 0.8 );
    o.alb *= 1.0 - 0.45 * smoothstep( hw + 0.1, hw - 0.2, abs( q.x ) ) * smoothstep( y0 - 1.1, y0 - 0.1, q.y ) * step( q.y, y0 ) * streak;
  }
  if ( s >= 10 ) { o.alb = ( s == 15 ? vec3( 0.03, 0.028, 0.03 ) : s == 14 ? vec3( 0.55, 0.56, 0.55 ) : wallColor( 6, seed ) * mix( vec3( 1.0 ), 0.4 + 0.8 * abs( cos( seed * 1.9 + vec3( 0.0, 0.9, 1.8 ) ) ), 0.65 ) ) * grime; if ( s == 16 ) o.alb = vec3( 0.09, 0.105, 0.13 ) * grime; if ( s == 15 ) { o.rough = 0.12; float v = pow( 1.0 - abs( nA.r - 0.5 ) * 2.0, 12.0 ); o.alb += v * 0.12; } }
  if ( s == 3 ) { o.alb = base * 1.4; o.rough = 0.14; o.metal = 0.6; }
  vec2 c = vec2( 0.0, ( y0 + y1 ) * 0.5 ), r = vec2( hw, ( y1 - y0 ) * 0.5 );
  float arch = s == 7 ? 1.0 : 0.0;
  if ( arch > 0.5 && q.y > H - hw && length( q - vec2( 0.0, H - hw ) ) > hw ) return;
  vec2 e = abs( q - c ) - r; if ( max( e.x, e.y ) > 0.0 ) return;

  // --- reveal
  float tr = rev / d.z; vec2 g = q + d.xy * tr; vec2 ge = abs( g - c ) - r;
  float shade = 1.0;
  if ( max( ge.x, ge.y ) > 0.0 ) {
    bool side = ge.x / abs( d.x ) > ge.y / abs( d.y );
    o.nt = side ? vec3( -sign( d.x ), 0.0, 0.0 ) : vec3( 0.0, -sign( d.y ), 0.0 );
    o.alb = ( s == 3 ? frameC : o.alb ) * 0.6; o.h = 0.0; return;
  }
  // --- frames and mullions on the glass plane
  float mull = 0.0; float fpx = px * 1.2;
  if ( s == 0 ) mull = max( line( g.y - ( y0 + y1 ) * 0.5, 0.035, fpx ), line( g.x, 0.018, fpx ) );
  else if ( s == 1 ) mull = max( line( g.x, 0.025, fpx ), line( g.y - y1 + 0.45, 0.02, fpx ) );
  else if ( s == 2 ) mull = max( line( abs( g.x ) - hw * 0.36, 0.02, fpx ), line( fract( ( g.y - y0 ) / 0.8 ) - 0.5, 0.024, fpx / 0.8 ) );
  else if ( s == 4 ) mull = max( line( g.x, 0.04, fpx ), line( g.y - 0.95, 0.03, fpx ) );
  else if ( s == 5 ) mull = line( abs( g.x ) - hw * 0.33, 0.025, fpx );
  else if ( s == 7 ) mull = max( line( abs( g.x ) - hw * 0.36, 0.03, fpx ), line( fract( g.y / 1.1 ) - 0.5, 0.03, fpx / 1.1 ) );
  else if ( s == 12 ) mull = max( line( g.x, 0.05, fpx ), max( line( g.y - 2.2, 0.05, fpx ), step( g.y, 0.5 ) ) );
  else if ( s == 14 || s == 16 ) mull = line( fract( g.x / 1.5 ) - 0.5, 0.018, fpx / 1.5 );
  else mull = line( abs( g.x ) - hw * 0.4, 0.02, fpx );
  float edge = min( -ge.x, -ge.y ); if ( arch > 0.5 && g.y > H - hw ) edge = min( edge, hw - length( g - vec2( 0.0, H - hw ) ) );
  mull = max( mull, smoothstep( frame + fpx, frame - fpx * 0.5, edge ) );
  if ( s == 3 ) mull *= 1.0;

  // --- light in this room
  float on = grid ? step( id, vSty.z ) : 1.0;
  if ( kind == 1 && grid ) { float fl = h2( vec2( cell.y * 3.7, seed ) ); on = step( h2( vec2( floor( cell.x / 3.0 ), cell.y ) + seed ), vSty.z * 1.5 * step( 0.3, fl ) ); }
  if ( s == 13 ) on = 0.07;
  float tone = h2( cell * 1.9 + seed + 4.0 );
  vec3 lamp = kind == 1 ? mix( vec3( 0.75, 0.92, 1.0 ), vec3( 1.0, 0.8, 0.55 ), step( 0.6, h1( seed + 2.0 ) ) ) : lampColor( tone );
  if ( kind == 2 ) lamp = s == 14 ? vec3( 0.82, 1.0, 0.95 ) * 1.5 : mix( vec3( 1.0, 0.7, 0.42 ), vec3( 0.85, 0.95, 1.0 ), step( 0.6, h1( seed ) ) );
  if ( kind == 3 ) lamp = vec3( 1.0, 0.82, 0.6 ) * 1.3; if ( kind == 4 ) lamp = vec3( 1.0, 0.68, 0.36 ) * 1.1; if ( s == 16 ) lamp = vec3( 0.7, 0.85, 1.0 ) * 1.2;
  if ( grid && tone > 0.88 && tone < 0.94 ) lamp *= 0.6 + 0.4 * h1( floor( uTime * 5.0 ) + id * 50.0 );
  lamp *= grid ? 0.55 + 0.75 * h2( cell + 8.3 + seed ) : 1.0;
  float far = uMirror > 0.5 ? 1.0 : smoothstep( 0.1, 0.24, px );
  vec3 inside = vec3( 0.0 );
  if ( on > 0.0 ) {
    if ( far < 1.0 ) inside = room( g - vec2( 0.0, 0.0 ), d, max( bw * 0.5, hw ), max( fh - 0.25, y1 + 0.1 ), depth, id * 97.0 + seed, kind, lamp, px );
    inside = mix( inside, lamp * vec3( 0.42, 0.4, 0.37 ) * ( 0.75 + 0.5 * smoothstep( y0, y1, g.y ) ), far );
  }
  // curtains, blinds and shutters
  float cover = h2( cell * 2.3 + seed + 1.0 );
  if ( grid && kind == 0 ) {
    float open = cover < 0.3 ? 0.0 : cover < 0.75 ? 0.45 : 1.0; float dr = smoothstep( open * hw, open * hw + 0.03, abs( g.x ) );
    float fold = 0.75 + 0.25 * sin( g.x * 42.0 + sin( g.y * 3.0 ) );
    inside = mix( inside, ( lamp * on * 0.2 + 0.006 ) * mix( vec3( 1.0, 0.85, 0.7 ), 0.4 + 0.6 * abs( cos( id * 40.0 + vec3( 0.0, 1.0, 2.0 ) ) ), 0.5 ) * fold, dr );
  } else if ( grid && kind == 1 ) {
    float drop = y1 - ( y1 - y0 ) * step( 0.5, cover ) * h1( cover * 91.0 ); float b = smoothstep( drop - px, drop + px, g.y );
    inside = mix( inside, inside * 0.3 + lamp * on * 0.1, b * ( 0.7 + 0.3 * step( 0.4, fract( g.y / 0.07 ) ) ) );
  }
  if ( s == 4 && cover > 0.35 ) { // persiana, half way down
    float drop = mix( y1, y0 + 0.2, h1( cover * 31.0 ) * h1( cover * 31.0 ) * 1.2 ); if ( g.y > drop ) { o.alb = vec3( 0.36, 0.32, 0.25 ) * ( 0.65 + 0.35 * smoothstep( 0.1, 0.5, fract( g.y / 0.055 ) ) ) * grime; o.rough = 0.6; o.nt = vec3( 0.0, 0.0, -1.0 ); o.emi = lamp * on * 0.03; o.h = 0.0; return; }
  }
  o.h = 0.0; o.glass = 1.0 - mull;
  o.emi = inside * ( 1.0 - mull );
  o.alb = mix( vec3( 0.16, 0.19, 0.21 ), frameC, mull ); o.rough = mix( 0.045 + 0.05 * nB.r, 0.45, mull ); o.metal = mix( s == 3 ? 0.85 : 0.6, 0.1, mull );
  o.emi += lamp * on * 0.03 * mull;
}
`;

export function facadeMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  m.defines = { ...m.defines, CITY_WORLD: 1 };
  m.onBeforeCompile = s => {
    s.uniforms.uTime = U.uTime; s.uniforms.uNoise = U.uNoise; s.uniforms.uMirror = U.uMirror;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aDim; attribute vec3 aSty; attribute vec2 uv;
varying vec2 vFuv; varying vec4 vDim; varying vec3 vSty; varying vec3 vWp; varying vec3 vWn;`)
      .replace('attribute vec2 uv;', '')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFuv = uv; vDim = aDim; vSty = aSty; vWp = position; vWn = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + pars)
      .replace('#include <color_fragment>', `
vec3 fN = normalize( vWn ), fT = vec3( fN.z, 0.0, -fN.x );
vec3 fV = normalize( vWp - cameraPosition );
vec3 fD = vec3( dot( fV, fT ), fV.y, max( -dot( fV, fN ), 0.04 ) );
float fPx = max( length( dFdx( vFuv ) ), length( dFdy( vFuv ) ) ) * 0.7;
Wall wall; wallAt( wall, vFuv, fD, fPx );
diffuseColor.rgb = wall.alb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( wall.rough, 0.04, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = wall.metal;')
      .replace('#include <normal_fragment_maps>', `
{
  // derivatives must be taken outside the branches: quads straddle window edges
  vec3 bumped = bumpNormal( -vViewPosition, normal, wall.h ); vec2 warp = texture2D( uNoise, vFuv * 0.11 ).rg - 0.5;
  if ( wall.nt.z > -0.5 ) normal = normalize( ( viewMatrix * vec4( fT * wall.nt.x + vec3( 0.0, wall.nt.y, 0.0 ), 0.0 ) ).xyz );
  // panes are never perfectly flat, so each one catches a different part of the street
  else if ( wall.glass > 0.5 ) normal = normalize( normal + ( viewMatrix * vec4( fT * warp.x + vec3( 0.0, warp.y, 0.0 ), 0.0 ) ).xyz * 0.05 );
  else if ( uMirror < 0.5 && wall.h != 0.0 ) normal = bumped;
}`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += wall.emi;');
  };
  m.customProgramCacheKey = () => 'facade';
  return m;
}
