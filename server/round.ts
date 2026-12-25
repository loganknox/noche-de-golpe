// Round clock: prep, live, end, and resetting the city in between.
import { DRILL_SECONDS, PILE_CASH, ROUND, SIM_DT } from '../shared/constants.ts';
import { MAP } from '../shared/map.ts';
import type { RoundSnap, Team } from '../shared/types.ts';
import { spawn } from './combat.ts';
import type { Game } from './game.ts';
import { resetVehicle } from './vehicles.ts';

export const newRound = (n: number): RoundSnap => ({
  n, phase: 'prep', time: ROUND.prep, delivered: 0, goal: ROUND.goal, drill: { placed: false, progress: 0 }, vaultOpen: false,
  piles: MAP.piles.map(() => PILE_CASH), shops: MAP.shops.map(s => s.cash), alarm: false, bags: [], winner: null,
});

export function startRound(g: Game, n: number) {
  g.round = newRound(n);
  g.col.vaultOpen = false;
  for (const p of g.players.values()) { p.veh = 0; p.seat = 0; p.bag = 0; p.life = 'dead'; p.score = p.kills = p.arrests = p.stolen = 0; }
  for (const v of g.vehicles) resetVehicle(g, v);
  for (const p of g.players.values()) spawn(g, p);
  g.emit({ e: 'phase', phase: 'prep', winner: null });
}

export function endRound(g: Game, winner: Team) {
  const r = g.round;
  if (r.phase !== 'live') return;
  r.phase = 'end'; r.time = ROUND.end; r.winner = winner;
  g.emit({ e: 'phase', phase: 'end', winner });
}

export function stepRound(g: Game) {
  const r = g.round;
  r.time = Math.max(0, r.time - SIM_DT);
  g.col.drillOn = r.drill.placed;
  if (r.phase === 'live' && r.drill.placed && !r.vaultOpen) {
    r.drill.progress = Math.min(1, r.drill.progress + SIM_DT / DRILL_SECONDS);
    if (r.drill.progress >= 1) { r.vaultOpen = true; g.col.vaultOpen = true; g.emit({ e: 'vaultOpen' }); }
  }
  if (r.time > 0) return;
  if (r.phase === 'prep') { r.phase = 'live'; r.time = ROUND.live; g.emit({ e: 'phase', phase: 'live', winner: null }); }
  else if (r.phase === 'live') endRound(g, 'cops');
  else startRound(g, r.n + 1);
}
