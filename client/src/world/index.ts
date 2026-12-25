// City, lighting and weather. Everything static is merged at load; per-frame work is a handful of uniforms.
import * as THREE from 'three';
import type { Quality, World, WorldOptions } from '../contracts.ts';
import type { RoundSnap } from '../../../shared/types.ts';
import { U, makeNoise, setCityLight } from './atmosphere.ts';
import { buildBank } from './bank.ts';
import { AccentPool } from './citylight.ts';
import { groundGeometry, groundMaterial } from './ground.ts';
import { buildHeroes, buildHideout } from './heroes.ts';
import { buildProps } from './props.ts';
import { PlanarReflection } from './reflection.ts';
import { Site } from './site.ts';
import { MOON_DIR, buildEnvironment, buildSky } from './sky.ts';
import { buildOutskirts, buildTowers } from './towers.ts';
import { Weather } from './weather.ts';

const SHADOW: Record<Quality, { map: number; half: number }> = { high: { map: 2048, half: 38 }, medium: { map: 1536, half: 32 }, low: { map: 1024, half: 24 } };
const POOL: Record<Quality, number> = { high: 4, medium: 3, low: 2 };

export function createWorld({ scene, renderer, camera, quality }: WorldOptions): World {
  const root = new THREE.Group(); root.name = 'world'; scene.add(root);
  U.uNoise.value ??= makeNoise();

  const site = new Site();
  const bank = buildBank(site, root);
  buildHideout(site); buildHeroes(site); buildTowers(site); buildOutskirts(site);
  const props = buildProps(site, root);
  const parts = site.build(root);

  const baked = site.lights.bake(quality === 'low' ? 512 : 1024);
  setCityLight(baked.a, baked.b);
  scene.environment = buildEnvironment(renderer); scene.environmentIntensity = 0.62;
  scene.fog = new THREE.Fog(0x233a50, 0, 0.0066); // near carries time, far the haze density: see atmosphere.ts
  scene.background = null;

  const mirror = new PlanarReflection();
  const materials = new Map<Quality, THREE.MeshStandardMaterial>();
  const groundFor = (q: Quality) => { let m = materials.get(q); if (!m) materials.set(q, m = groundMaterial({ tex: mirror.target.texture, matrix: mirror.matrix }, q)); return m; };
  const ground = new THREE.Mesh(groundGeometry(), groundFor(quality)); ground.receiveShadow = true; ground.matrixAutoUpdate = false; root.add(ground);
  const sky = buildSky(); root.add(sky);
  const weather = new Weather(baked.a); root.add(weather.group);

  const hemi = new THREE.HemisphereLight(0x6f9cc4, 0x3a3344, 1.0);
  const moon = new THREE.DirectionalLight(0xa4c8ea, 2.3); moon.castShadow = true;
  const pool = new AccentPool(site.lights.accents, POOL[quality]);
  root.add(hemi, moon, moon.target, pool.group);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

  let q = quality, vault = 0, alarm = 0, inside = 0;
  const hidden: THREE.Object3D[] = [...parts.fine, ...props.cheap, ...weather.cheap, ground];
  const setQuality = (next: Quality) => {
    q = next;
    const s = SHADOW[q], c = moon.shadow.camera;
    if (moon.shadow.mapSize.x !== s.map) { moon.shadow.mapSize.setScalar(s.map); moon.shadow.map?.dispose(); moon.shadow.map = null; }
    c.left = c.bottom = -s.half; c.right = c.top = s.half; c.near = 1; c.far = 110; c.updateProjectionMatrix();
    moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.035; moon.shadow.radius = q === 'low' ? 1 : 2.2;
    ground.material = groundFor(q);
    for (const o of parts.fine) o.visible = q !== 'low'; // update() brings back the player's cell
    for (const o of props.cheap) o.visible = q !== 'low';
    weather.setQuality(q);
  };
  setQuality(quality);

  // light-space axes, to move the shadow box in whole texels
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), MOON_DIR).normalize(), upL = new THREE.Vector3().crossVectors(MOON_DIR, right), snapped = new THREE.Vector3();

  return {
    update(dt: number, time: number, focus: THREE.Vector3, round: RoundSnap | null) {
      U.uTime.value = time % 3600; (scene.fog as THREE.Fog).near = time % 3600;
      const s = SHADOW[q], texel = (2 * s.half) / s.map, a = Math.round(focus.dot(right) / texel) * texel, b = Math.round(focus.dot(upL) / texel) * texel, c = focus.dot(MOON_DIR);
      snapped.set(0, 0, 0).addScaledVector(right, a).addScaledVector(upL, b).addScaledVector(MOON_DIR, c);
      moon.target.position.copy(snapped); moon.position.copy(snapped).addScaledVector(MOON_DIR, 60);

      alarm += ((round?.alarm ? 1 : 0) - alarm) * Math.min(1, dt * 4); U.uAlarm.value = alarm;
      pool.update(dt, time, focus, alarm > 0.02);
      vault = round?.vaultOpen ? Math.min(1, vault + dt / 3.2) : Math.max(0, vault - dt / 0.8);
      const spin = Math.min(1, vault / 0.3), swing = Math.max(0, (vault - 0.24) / 0.76), e = swing * swing * (3 - 2 * swing);
      bank.wheel.rotation.z = -spin * spin * 7; bank.door.rotation.y = -e * 2.86;
      if (q === 'low') { const cell = site.key(focus.x, focus.z); for (const o of parts.fine) o.visible = o.userData.cell === cell; }
      inside = focus.y;
    },
    setQuality,
    prepass() {
      if (q !== 'high') return;
      // the wet plane under the player: road level, or the pavement and marble floors
      const y = inside > 0.1 && inside < 1.5 ? 0.14 : 0.02; mirror.height += (y - mirror.height) * 0.2;
      mirror.render(renderer, scene, camera, hidden);
    },
  };
}
