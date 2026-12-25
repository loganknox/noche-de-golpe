// The crew and the patrol outside the bank behind the menu. They also put every material on screen before a match starts.
import { groundHeight } from '../../../shared/map.ts';
import type { Team, VehicleType } from '../../../shared/types.ts';
import type { Actors, Car, CarPose, Character, CharacterPose } from '../contracts.ts';

const PEOPLE: [Team, number, number, number, number, Partial<CharacterPose>][] = [ // team, variant, x, z, yaw
  ['robbers', 0, -1.4, 11.2, Math.PI + 0.3, { weapon: 'smg', aiming: true, hasBag: true }], ['robbers', 3, 1.2, 10.8, Math.PI - 0.4, { weapon: 'shotgun', hasBag: true }],
  ['robbers', 5, 3.4, 12.6, Math.PI - 0.7, { weapon: 'pistol', aiming: true }],
  ['cops', 0, 9.2, 19.4, 0.75, { aiming: true }], ['cops', 4, 14.6, 19.2, 0.95, { weapon: 'shotgun', aiming: true }], ['cops', 2, -10.5, 19.6, -0.8, { weapon: 'smg', aiming: true }],
];
const CARS: [VehicleType, number, number, number, number, Partial<CarPose>][] = [ // type, colour, x, z, yaw
  ['police', 0, 11.6, 21.4, 1.15, { siren: true, driven: true }], ['police', 0, -10.8, 21.8, -1.05, { siren: true, driven: true }],
  ['van', 3, 1.4, 20.4, Math.PI / 2, { driven: true }], ['sport', 0, 27.4, 7, 0, {}], ['sedan', 5, -20.4, 34, Math.PI, { driven: true }],
];

export function createCast(actors: Actors) {
  let people: { a: Character; p: CharacterPose }[] = PEOPLE.map(([team, variant, x, z, yaw, extra]) => ({
    a: actors.character(team, variant, false),
    p: { x, y: groundHeight(x, z), z, yaw, pitch: 0, vx: 0, vz: 0, grounded: true, life: 'alive', aiming: false, firing: false, sprinting: false, interacting: false, reloading: false, weapon: 'pistol', hasBag: false, seated: false, visible: true, ...extra },
  }));
  let cars: { a: Car; p: CarPose }[] = CARS.map(([type, color, x, z, yaw, extra]) => ({
    a: actors.car(type, color), p: { x, y: groundHeight(x, z), z, yaw, vx: 0, vz: 0, steer: 0, throttle: 0, brake: false, siren: false, driven: false, hp01: 1, ...extra },
  }));
  let left = 1;
  return {
    /** Leaves shortly after the match appears: dropping the last user of a shader earlier would recompile it. */
    update(dt: number, inMatch: boolean) {
      if (left <= 0) return;
      if (inMatch) {
        left -= dt;
        for (const c of cars) c.p.y = -40;
        for (const c of people) c.p.visible = false;
      }
      for (const c of cars) c.a.update(dt, c.p);
      for (const c of people) c.a.update(dt, c.p);
      if (left <= 0) { for (const c of [...cars, ...people]) c.a.dispose(); cars = []; people = []; }
    },
  };
}
