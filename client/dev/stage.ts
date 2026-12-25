// Lighting presets and camera for the actors sandbox.
import * as THREE from 'three';
export const q = new URLSearchParams(location.search);
export const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
export const night = q.get('light') === 'night';
(window as any).__ready = false;
export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = night ? 1.1 : 1;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; document.body.append(renderer.domElement);
export const scene = new THREE.Scene(); scene.background = new THREE.Color(night ? 0x070a12 : 0x3a3d44);
export const camera = new THREE.PerspectiveCamera(num('fov', 20), innerWidth / innerHeight, 0.1, 500);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: night ? 0x14161b : 0x55585f, roughness: night ? 0.35 : 0.9 })); floor.receiveShadow = true; scene.add(floor);
const grid = new THREE.GridHelper(100, 100, 0x888888, 0x44474e); grid.position.y = 0.002; if (!q.has('nogrid') && !night) scene.add(grid);
if (night) {
  scene.add(new THREE.HemisphereLight(0x4a5f9a, 0x1a1410, 0.5));
  const moon = new THREE.DirectionalLight(0x8fa8e0, 0.7); moon.position.set(6, 14, 8); moon.castShadow = true; Object.assign(moon.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 }); moon.shadow.mapSize.set(2048, 2048); scene.add(moon);
  for (const [x, z] of [[-5, -4], [6, 3]]) { const l = new THREE.PointLight(0xffb163, 90, 26); l.position.set(x, 6, z); scene.add(l); }
} else {
  scene.add(new THREE.HemisphereLight(0xcfd8ea, 0x55504a, 1.5));
  const k = new THREE.DirectionalLight(0xfff1de, 3); k.position.set(-6, 9, -9); k.castShadow = true; k.shadow.mapSize.set(4096, 4096); Object.assign(k.shadow.camera, { left: -14, right: 14, top: 10, bottom: -10 }); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.02; scene.add(k);
  const r = new THREE.DirectionalLight(0x9fc0ff, 1.6); r.position.set(8, 5, 10); scene.add(r);
}
export function look(tx: number, ty: number, tz: number, dist: number, az: number, el: number) {
  camera.position.set(tx + Math.sin(az) * Math.cos(el) * dist, ty + Math.sin(el) * dist, tz + Math.cos(az) * Math.cos(el) * dist); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld();
}
