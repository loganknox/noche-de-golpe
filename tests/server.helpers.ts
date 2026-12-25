import { ROUND, SIM_HZ } from '../shared/constants.ts';
import { groundHeight } from '../shared/map.ts';
import type { InputCmd, Team } from '../shared/types.ts';
import { Game } from '../server/game.ts';
import { fillHistory, type Player } from '../server/state.ts';

/** A game without bots, already in the live phase. */
export function liveGame(seed = 1) {
  const g = new Game({ seed, bots: false });
  g.round.phase = 'live'; g.round.time = ROUND.live;
  return g;
}
export function join(g: Game, team: Team, x?: number, z?: number, yaw = 0): Player {
  const p = g.addPlayer(team + g.players.size, team)!;
  p.protectUntil = 0; p.yaw = yaw;
  if (x !== undefined) put(p, x, z!);
  return p;
}
export function put(p: Player, x: number, z: number) {
  p.x = x; p.z = z; p.y = groundHeight(x, z); p.vx = p.vy = p.vz = 0;
  fillHistory(p.hist, p.x, p.y, p.z);
}
/** Sends one command per tick for a while. */
export function act(g: Game, p: Player, o: Partial<InputCmd>, seconds: number) {
  for (let i = Math.round(seconds * SIM_HZ); i > 0; i--) {
    g.pushInputs(p.id, [{ seq: p.lastSeq + 1, mx: 0, mz: 0, yaw: p.yaw, pitch: p.pitch, b: 0, ...o }]);
    g.step();
  }
}
export function run(g: Game, seconds: number) { for (let i = Math.round(seconds * SIM_HZ); i > 0; i--) g.step(); }
export function events(g: Game) { g.capture(); return g.lastEvents; }
