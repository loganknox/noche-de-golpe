// Night sky dome with a moon and city-lit clouds, and the small scene that feeds the reflections of every glossy material.
import * as THREE from 'three';
import { U } from './atmosphere.ts';

export const MOON_DIR = new THREE.Vector3(-0.42, 0.78, 0.46).normalize();
/** where the moon is drawn: lower than the key light so it is visible between buildings */
const MOON_SEEN = new THREE.Vector3(-0.5, 0.42, -0.76).normalize();

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uTime: U.uTime, uNoise: U.uNoise, uMoon: { value: MOON_SEEN } },
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( position, 1.0 ); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */`
      uniform float uTime; uniform sampler2D uNoise; uniform vec3 uMoon; varying vec3 vD;
      void main() {
        vec3 d = normalize( vD ); float h = max( d.y, 0.0 );
        vec3 c = mix( vec3( 0.03, 0.05, 0.085 ), vec3( 0.016, 0.034, 0.062 ), smoothstep( 0.0, 0.32, h ) ); c = mix( c, vec3( 0.006, 0.013, 0.03 ), smoothstep( 0.25, 0.9, h ) );
        c += vec3( 0.045, 0.03, 0.035 ) * exp( -h * 13.0 ) * ( 0.7 + 0.3 * sin( atan( d.x, d.z ) * 3.0 + 1.0 ) );
        float m = dot( d, uMoon );
        vec2 st = vec2( atan( d.x, d.z ) * 14.0, d.y * 22.0 ); vec2 sc = floor( st * 4.0 ); float sh = fract( sin( dot( sc, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
        float star = step( 0.985, sh ) * smoothstep( 0.32, 0.05, length( fract( st * 4.0 ) - 0.5 ) * 1.8 ) * ( 0.5 + 0.5 * sin( uTime * 2.0 + sh * 900.0 ) );
        vec2 cp = d.xz / ( h + 0.16 ); vec2 w = cp * 0.055 + vec2( uTime * 0.0009, uTime * 0.0004 );
        float n = texture2D( uNoise, w ).r * 0.62 + texture2D( uNoise, w * 3.1 + 0.3 ).r * 0.26 + texture2D( uNoise, w * 9.0 ).g * 0.12;
        float cloud = smoothstep( 0.42, 0.7, n ) * smoothstep( 0.015, 0.16, h );
        float disc = smoothstep( 0.99945, 0.99965, m ); vec2 mp = ( d - uMoon ).xy * 26.0; float mare = 0.72 + 0.4 * texture2D( uNoise, mp * 0.35 + 0.2 ).r;
        c += star * 0.2 * ( 1.0 - cloud );
        vec3 lit = mix( vec3( 0.05, 0.052, 0.075 ), vec3( 0.1, 0.078, 0.095 ), exp( -h * 5.0 ) ) * ( 0.55 + 0.9 * n );
        lit += vec3( 0.5, 0.62, 0.75 ) * pow( max( m, 0.0 ), 40.0 ) * 0.5 * ( 1.0 - 0.6 * cloud );
        c = mix( c, lit, cloud * 0.85 ); c += vec3( 0.85, 0.93, 1.0 ) * disc * mare * 3.2 * ( 1.0 - cloud * 0.75 ); c += vec3( 0.32, 0.45, 0.6 ) * ( pow( max( m, 0.0 ), 700.0 ) * 0.5 + pow( max( m, 0.0 ), 60.0 ) * 0.07 );
        gl_FragColor = vec4( c, 1.0 );
      }`,
  });
}

export function buildSky(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skyMaterial());
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

/** Streets as a shiny car sees them: dark ground, lit walls, rows of lamps and strips of neon. */
export function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1);
  const add = (c: number, k: number, x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), fog: false })); m.position.set(x, y, z); m.scale.set(w, h, d); s.add(m); };
  s.add(buildSky()); add(0x0b0e13, 1, 0, -2, 0, 200, 0.5, 200);
  let seed = 3; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const side of [-1, 1]) for (let i = -3; i <= 3; i++) {
    const h = 14 + r() * 16; add(0x1b2230, 0.45, side * 19, h / 2 - 2, i * 14, 6, h, 12); add(0x1b2230, 0.45, i * 14, h / 2 - 2, side * 46, 12, h, 6);
    for (let k = 0; k < 7; k++) add(r() < 0.65 ? 0xffb066 : 0x9fd6ff, 1.2 + r() * 1.6, side * 15.9, 2 + r() * h * 0.8, i * 14 + (r() - 0.5) * 10, 0.2, 1.3, 1);
    add(0xffbe7a, 14, side * 6, 6, i * 14, 1.4, 0.2, 0.6); add([0xff3b6a, 0x38e1ff, 0xffb02e, 0xc46bff][(i + 3 + (side > 0 ? 2 : 0)) % 4], 5, side * 15, 5 + r() * 4, i * 14 + 5, 0.4, 4, 0.6); add(0xffd6a0, 1.6, side * 15.9, 0.6, i * 14, 0.2, 2.4, 8);
  }
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.02, 0.1, 300, { size: 256, position: new THREE.Vector3(0, 1.6, 0) }).texture;
  p.dispose(); s.traverse(o => { if (o instanceof THREE.Mesh) { (o.material as THREE.Material).dispose(); o.geometry.dispose(); } });
  return t;
}
