// Rain, splashes, steam, lamp cones and fountain water. Everything animates on the GPU from uTime and the camera position.
import * as THREE from 'three';
import { BANK, HIDEOUT, MAP, rng } from '../../../shared/map.ts';
import { U } from './atmosphere.ts';
import { LAMP } from './props.ts';
import { manholes } from './ground.ts';

const roofs = /* glsl */`
bool underRoof( vec3 p ) {
  return ( p.x > ${BANK.x0.toFixed(1)} && p.x < ${BANK.x1.toFixed(1)} && p.z > ${BANK.z0.toFixed(1)} && p.z < ${BANK.z1.toFixed(1)} && p.y < 15.0 )
    || ( p.x > ${HIDEOUT.x0.toFixed(1)} && p.x < ${HIDEOUT.x1.toFixed(1)} && p.z > ${HIDEOUT.z0.toFixed(1)} && p.z < ${HIDEOUT.z1.toFixed(1)} && p.y < 8.5 );
}
`;
const light = /* glsl */`
uniform sampler2D uCity;
vec3 cityAt( vec3 p ) { vec4 a = textureLod( uCity, p.xz / 300.0 + 0.5, 0.0 ); float u = max( p.y - 5.5, 0.0 ) / 4.0; return a.rgb / ( 1.0 + u * u ); }
`;

function instanced(count: number, seedCount = 4): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry(); g.instanceCount = count;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const s = new Float32Array(count * seedCount), r = rng(count); for (let i = 0; i < s.length; i++) s[i] = r();
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, seedCount));
  return g;
}
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

export class Weather {
  readonly group = new THREE.Group();
  /** pieces that the mirror pass can skip */
  readonly cheap: THREE.Object3D[] = [];
  private rain: THREE.Mesh; private splash: THREE.Mesh; private cones: THREE.InstancedMesh; private steam: THREE.Mesh;
  private rainGeo: THREE.InstancedBufferGeometry; private splashGeo: THREE.InstancedBufferGeometry;

  constructor(city: THREE.Texture) {
    const uCity = { value: city };
    this.rainGeo = instanced(5200);
    this.rain = new THREE.Mesh(this.rainGeo, new THREE.ShaderMaterial({
      ...additive, uniforms: { uTime: U.uTime, uCity },
      vertexShader: /* glsl */`
        attribute vec4 aSeed; uniform float uTime; varying vec2 vUv; varying vec3 vCol; ${roofs}${light}
        void main() {
          vec3 box = vec3( 34.0, 18.0, 34.0 ), wind = vec3( 1.1, 0.0, 0.5 ); float speed = 15.0 + aSeed.w * 5.0;
          vec3 p = aSeed.xyz * box; p += ( wind - vec3( 0.0, speed, 0.0 ) ) * uTime;
          p = mod( p - cameraPosition, box ) - box * 0.5; float near = length( p ); p += cameraPosition;
          vec3 dir = normalize( wind - vec3( 0.0, speed, 0.0 ) ), side = normalize( cross( dir, p - cameraPosition ) );
          float len = 0.34 + 0.3 * aSeed.w; vUv = vec2( position.x, position.y );
          vec3 q = p - dir * len * position.y + side * position.x * ( 0.0035 + 0.0006 * near );
          vec3 c = cityAt( p ); vCol = ( vec3( 0.045, 0.065, 0.085 ) + c * 0.075 ) * smoothstep( 0.8, 3.0, near ) * smoothstep( 17.0, 8.0, near );
          gl_Position = projectionMatrix * viewMatrix * vec4( q, 1.0 );
          if ( p.y < 0.0 || underRoof( p ) || underRoof( cameraPosition ) && near < 1.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
        }`,
      fragmentShader: /* glsl */`varying vec2 vUv; varying vec3 vCol; void main() { float a = ( 1.0 - abs( vUv.x ) ) * smoothstep( 0.0, 0.3, vUv.y ) * smoothstep( 1.0, 0.5, vUv.y ); gl_FragColor = vec4( vCol * a, 1.0 ); }`,
    }));
    this.splashGeo = instanced(900);
    this.splash = new THREE.Mesh(this.splashGeo, new THREE.ShaderMaterial({
      ...additive, uniforms: { uTime: U.uTime, uCity },
      vertexShader: /* glsl */`
        attribute vec4 aSeed; uniform float uTime; varying vec2 vUv; varying float vLife; varying vec3 vCol; ${roofs}${light}
        float h( float n ) { return fract( sin( n ) * 43758.5453 ); }
        void main() {
          float t = uTime * 2.6 + aSeed.w * 10.0, n = floor( t ); vLife = fract( t );
          vec2 box = vec2( 26.0 ); vec2 o = vec2( h( aSeed.x * 91.7 + n ), h( aSeed.y * 57.3 + n * 1.7 ) ) * box;
          vec2 g = mod( o - cameraPosition.xz, box ) - box * 0.5 + cameraPosition.xz;
          vec2 b = abs( g - floor( g / 48.0 + 0.5 ) * 48.0 ); float y = max( b.x, b.y ) < 17.0 && max( abs( g.x ), abs( g.y ) ) < 113.0 ? 0.14 : 0.0;
          vec3 p = vec3( g.x, y + 0.005, g.y ); vec3 f = normalize( vec3( cameraPosition.x - p.x, 0.0, cameraPosition.z - p.z ) ), r = vec3( f.z, 0.0, -f.x );
          float s = ( 0.05 + 0.05 * aSeed.z ) * ( 0.5 + vLife ); vUv = position.xy;
          vCol = ( vec3( 0.06, 0.08, 0.1 ) + cityAt( p ) * 0.14 ) * smoothstep( 13.0, 6.0, length( p - cameraPosition ) );
          gl_Position = projectionMatrix * viewMatrix * vec4( p + r * position.x * s + vec3( 0.0, position.y * s * 1.3, 0.0 ), 1.0 );
          if ( underRoof( p ) ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
        }`,
      fragmentShader: /* glsl */`varying vec2 vUv; varying float vLife; varying vec3 vCol;
        void main() {
          // a low ring that opens on the surface and two droplets thrown up
          float r = length( vec2( vUv.x, ( vUv.y - 0.12 ) * 4.5 ) ), ring = smoothstep( 0.16, 0.0, abs( r - 0.15 - 0.75 * vLife ) );
          float drops = smoothstep( 0.1, 0.02, length( vec2( vUv.x, ( vUv.y - 0.12 - 2.6 * vLife * ( 1.0 - vLife ) ) * 0.8 ) ) );
          gl_FragColor = vec4( vCol * ( ring * 0.5 + drops ) * ( 1.0 - vLife ), 1.0 ); }`,
    }));
    this.steam = this.buildSteam(uCity);
    this.cones = this.buildCones();
    for (const o of [this.rain, this.splash, this.steam]) o.frustumCulled = false;
    this.rain.renderOrder = 8; this.splash.renderOrder = 7; this.steam.renderOrder = 6; this.cones.renderOrder = 4;
    this.group.add(this.rain, this.splash, this.steam, this.cones, buildWater());
    this.cheap.push(this.rain, this.splash, this.steam, this.cones);
  }

  private buildSteam(uCity: { value: THREE.Texture }) {
    const vents = manholes().filter(m => m.steam), per = 9, g = instanced(vents.length * per), at = new Float32Array(vents.length * per * 2);
    vents.forEach((v, i) => { for (let k = 0; k < per; k++) { at[(i * per + k) * 2] = v.x; at[(i * per + k) * 2 + 1] = v.z; } });
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 2));
    return new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uCity, uNoise: U.uNoise },
      vertexShader: /* glsl */`
        attribute vec4 aSeed; attribute vec2 aAt; uniform float uTime; varying vec2 vUv; varying float vA; varying vec3 vCol; varying float vS; ${light}
        void main() {
          float life = fract( uTime * ( 0.11 + 0.05 * aSeed.x ) + aSeed.y ); vec3 p = vec3( aAt.x, 0.05 + life * 3.4, aAt.y );
          p.x += ( aSeed.z - 0.5 ) * 0.4 + life * life * 1.5; p.z += ( aSeed.w - 0.5 ) * 0.4 + life * life * 0.7 + sin( uTime + aSeed.x * 6.0 ) * 0.12 * life;
          float s = 0.28 + life * 1.25, a = aSeed.x * 6.28 + uTime * 0.15; vec2 c = vec2( position.x, position.y * 2.0 - 1.0 ); vUv = c;
          vec2 r = mat2( cos( a ), -sin( a ), sin( a ), cos( a ) ) * c * s; vec4 mv = viewMatrix * vec4( p, 1.0 ); mv.xy += r;
          vA = smoothstep( 0.0, 0.12, life ) * ( 1.0 - life ) * ( 1.0 - life ) * 0.42 * smoothstep( 1.0, 4.0, -mv.z ) * smoothstep( 95.0, 60.0, -mv.z ); vS = aSeed.w;
          vCol = vec3( 0.05, 0.075, 0.09 ) + cityAt( p ) * 0.24; gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`uniform sampler2D uNoise; uniform float uTime; varying vec2 vUv; varying float vA; varying vec3 vCol; varying float vS;
        void main() { float n = texture2D( uNoise, vUv * 0.14 + vS * 3.0 + uTime * 0.01 ).r; float a = smoothstep( 1.0, 0.1, length( vUv ) + ( n - 0.5 ) * 0.9 ) * vA; gl_FragColor = vec4( vCol * ( 0.7 + 0.6 * n ), a ); }`,
    }));
  }

  private buildCones() {
    const lamps = MAP.props.filter(p => p.kind === 'lamp'), H = LAMP.y;
    const geo = new THREE.CylinderGeometry(0.16, 3.1, H, 20, 1, true).translate(0, H / 2, 0);
    const mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      ...additive, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uNoise: U.uNoise, uColor: { value: new THREE.Color(LAMP.color) } },
      vertexShader: /* glsl */`varying vec3 vW; varying vec3 vN; varying float vY; void main() { vec4 w = instanceMatrix * vec4( position, 1.0 ); vW = w.xyz; vN = mat3( instanceMatrix ) * normal; vY = position.y / ${H.toFixed(2)}; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */`uniform vec3 uColor; uniform float uTime; uniform sampler2D uNoise; varying vec3 vW; varying vec3 vN; varying float vY;
        void main() {
          vec3 V = cameraPosition - vW; float d = length( V ); float f = abs( dot( normalize( vN.xz ), normalize( V.xz ) ) );
          float n = texture2D( uNoise, vec2( vW.x + vW.z, vW.y ) * 0.05 + vec2( uTime * 0.012, uTime * 0.02 ) ).r;
          float a = f * f * f * pow( clamp( vY, 0.0, 1.0 ), 1.6 ) * ( 0.55 + 0.9 * n ) * smoothstep( 1.5, 7.0, d ) * smoothstep( 110.0, 50.0, d );
          gl_FragColor = vec4( uColor * a * 0.13, 1.0 );
        }`,
    }), lamps.length);
    const o = new THREE.Object3D();
    lamps.forEach((p, i) => { o.position.set(p.x - Math.sin(p.yaw) * LAMP.out, 0.02, p.z - Math.cos(p.yaw) * LAMP.out); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
    mesh.computeBoundingSphere();
    return mesh;
  }

  setQuality(q: 'low' | 'medium' | 'high') {
    this.rainGeo.instanceCount = q === 'high' ? 5200 : q === 'medium' ? 2800 : 1100;
    this.splashGeo.instanceCount = q === 'high' ? 900 : 450; this.splash.visible = q !== 'low'; this.steam.visible = q !== 'low';
  }
}

function buildWater(): THREE.Object3D {
  const g = new THREE.Group(), f = MAP.props.find(p => p.kind === 'fountain')!; g.position.set(f.x, 0.14, f.z);
  const m = new THREE.MeshStandardMaterial({ color: 0x0c3a44, roughness: 0.08, metalness: 0.1, emissive: 0x0f7f93, emissiveIntensity: 0.5 });
  m.defines = { ...m.defines, CITY_WORLD: 1 };
  m.onBeforeCompile = s => {
    s.uniforms.uTime = U.uTime; s.uniforms.uNoise = U.uNoise;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ; uniform float uTime; uniform sampler2D uNoise;')
      .replace('#include <normal_fragment_maps>', `float wr = length( vQ ); vec2 ws = ( texture2D( uNoise, vQ * 0.31 + uTime * 0.05 ).rg + texture2D( uNoise, vQ * 0.23 - uTime * 0.04 ).gr - 1.0 ) * 0.5 + normalize( vQ + 1e-4 ) * sin( wr * 13.0 - uTime * 9.0 ) * 0.09 * smoothstep( 3.0, 1.2, wr );
normal = normalize( normal + ( viewMatrix * vec4( ws.x, 0.0, ws.y, 0.0 ) ).xyz );`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= 0.25 + 1.6 * pow( texture2D( uNoise, vQ * 0.4 + uTime * 0.03 ).g, 2.0 ) + 0.9 * smoothstep( 1.1, 0.0, length( abs( vQ ) - 1.9 ) );');
  };
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2).rotateX(-Math.PI / 2).translate(0, 0.52, 0), m); pool.receiveShadow = true;
  // falling sheets from both bowls
  const sheet = (r: number, y0: number, y1: number, out: number) => { const p: THREE.Vector2[] = []; for (let i = 0; i <= 8; i++) { const t = i / 8; p.push(new THREE.Vector2(r + out * t, y1 - (y1 - y0) * t * t)); } return new THREE.LatheGeometry(p, 40); };
  const wm = new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uNoise: U.uNoise }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: 'uniform float uTime; uniform sampler2D uNoise; varying vec2 vUv; void main() { float n = texture2D( uNoise, vec2( vUv.x * 5.0, vUv.y * 0.35 - uTime * 0.9 ) ).g; float a = smoothstep( 0.42, 0.75, n ) * smoothstep( 0.0, 0.1, vUv.y ); gl_FragColor = vec4( vec3( 0.35, 0.85, 0.95 ) * a * 0.55, 1.0 ); }' });
  const s1 = new THREE.Mesh(sheet(1.38, 0.5, 1.9, 0.42), wm), s2 = new THREE.Mesh(sheet(0.68, 1.85, 2.82, 0.32), wm); s1.renderOrder = s2.renderOrder = 5;
  g.add(pool, s1, s2);
  return g;
}
