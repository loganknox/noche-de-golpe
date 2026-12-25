// Characters, vehicles, effects and round props. The core loop owns the calls; everything here adds itself to the scene.
import * as THREE from 'three';
import type { Actors, Character, CharacterPose, Quality } from '../contracts.ts';
import type { RoundSnap, Team, VehicleType } from '../../../shared/types.ts';
import { bodyGeometry } from './body.ts';
import { carModel } from './car.ts';
import { CharacterActor, characterTextures, type CharacterEnv } from './character.ts';
import { Debris } from './debris.ts';
import { Effects } from './fx.ts';
import { bagGeometry } from './gear.ts';
import { headGeometry } from './heads.ts';
import { LightPool } from './lights.ts';
import { kitMaterial } from './materials.ts';
import { lookOf } from './outfits.ts';
import { Props } from './props.ts';
import { Decals, Particles, T, Tracers } from './sprites.ts';
import { QUALITY } from './util.ts';
import { Fleet } from './vehicles.ts';

/** A player as the round sees it: the actor plus what the props need to know. */
class Player extends CharacterActor {
  carrying = false; life: CharacterPose['life'] = 'alive'; seated = false;
  update(dt: number, p: CharacterPose) { this.carrying = p.hasBag; this.life = p.life; this.seated = p.seated; super.update(dt, p); }
}

export function createActors(scene: THREE.Scene, quality: Quality): Actors {
  let q = QUALITY[quality]; const kit = kitMaterial(), eye = new THREE.Vector3(), players = new Set<Player>();
  const fleet = new Fleet(scene, q), parts = new Particles(scene, 3600), marks = new Decals(scene, 700, false, 1, 'fx-marks'), floor = new Decals(scene, 320, true, 3, 'fx-floor'), air = new Decals(scene, 320, true, 5, 'fx-air'), tracers = new Tracers(scene), debris = new Debris(scene), lights = new LightPool(scene);
  const fx = new Effects(parts, marks, tracers, debris, lights), props = new Props(scene, fx), variants = new Map<Player, number>();
  const env = (): CharacterEnv => ({ voxel: q.voxel, texScale: q.texScale, aniso: q.anisotropy, kit, seatInfo: (x, y, z) => fleet.seatInfo(x, y, z), dropMag: (at, w) => fx.mag(at, w) });

  // sculpted parts are built one at a time while the page is idle, so nobody joins with a hitch
  const jobs: (() => void)[] = []; let warm = 0, built!: () => void; const ready = new Promise<void>(r => { built = r; });
  const idle = (f: () => void) => { const r = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback; if (r) r(f, { timeout: 400 }); else setTimeout(f, 60); };
  const prewarm = () => {
    const run = ++warm, { voxel, texScale, anisotropy, carDetail } = q; jobs.length = 0; jobs.push(() => bagGeometry());
    for (const type of ['sedan', 'police', 'sport', 'van'] as const) jobs.push(() => carModel(type, texScale, carDetail));
    for (const team of ['robbers', 'cops'] as const) for (let v = 0; v < 8; v++) jobs.push(() => bodyGeometry(lookOf(team, v).outfit, voxel), () => headGeometry(team, v, voxel), () => characterTextures(team, v, texScale, anisotropy));
    const step = () => { if (run !== warm) return; const t = performance.now(); do jobs.shift()?.(); while (jobs.length && performance.now() - t < 12); if (jobs.length) idle(step); else built(); }; idle(step);
  };
  prewarm();

  return {
    ready,
    character(team: Team, variant: number, isLocal: boolean): Character {
      const p = new Player(scene, env(), team, variant, isLocal, c => { players.delete(c as Player); variants.delete(c as Player); }); players.add(p); variants.set(p, variant); return p;
    },
    car: (type: VehicleType, color: number) => fleet.add(type, color),
    fx,
    updateProps(dt: number, time: number, round: RoundSnap, myTeam: Team) {
      let carrying = false; for (const p of players) if (p.isLocal) carrying = p.carrying;
      props.update(dt, time, round, myTeam, carrying, floor, air, eye);
    },
    update(dt: number, camera: THREE.Camera) {
      dt = Math.min(dt, 0.1); eye.setFromMatrixPosition(camera.matrixWorld);
      for (const c of fleet.cars) fx.burn(c, dt);
      fleet.update(camera); lights.update(dt, camera, fleet.cars, air, floor);
      for (const p of players) { if (!p.root.visible || p.seated) continue; const r = p.life === 'downed' || p.life === 'dead' ? 0.85 : 0.5, o = p.root.position; floor.ground(o.x, o.y + 0.02, o.z, p.root.rotation.y, r, 0.5, 1, T.blob, 0, 0, 0, 0.55); }
      debris.update(dt); fx.update(dt); parts.update(dt); marks.update(dt); tracers.update(dt); floor.update(dt); air.update(dt);
    },
    setQuality(n: Quality) { if (QUALITY[n] === q) return; q = QUALITY[n]; fleet.setQuality(q); const e = env(); for (const p of players) p.rebuild(e, variants.get(p)!); prewarm(); },
  };
}
