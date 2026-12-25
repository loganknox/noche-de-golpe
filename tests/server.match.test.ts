// Full matches between bots, as fast as the machine allows.
import { expect, test } from 'vitest';
import { MAP } from '../shared/map.ts';
import { Game, SNAP_EVERY } from '../server/game.ts';

const CITY = MAP.piles.length * MAP.pileCash + MAP.shops.reduce((a, s) => a + s.cash, 0);

function match(seed: number) {
  const g = new Game({ seed }), yaw = new Map<number, number>();
  let steps = 0, stuck = 0, spent = 0, bytes = 0, snaps = 0, turn = 0, drilled = 0;
  while (g.round.phase !== 'end' && steps < 60 * 435) {
    const t = performance.now(); g.step(); spent += performance.now() - t; steps++;
    stuck = Math.max(stuck, g.bots.worstStuck);
    for (const p of g.players.values()) {
      if (!Number.isFinite(p.x + p.y + p.z + p.vx + p.vy + p.vz + p.yaw + p.pitch + p.hp + p.bag)) throw new Error(`NaN in ${p.name} at tick ${g.tick}`);
      if (Math.abs(p.x) > 127 || Math.abs(p.z) > 127 || p.y < 0) throw new Error(`${p.name} left the city: ${p.x} ${p.y} ${p.z}`);
      const y = p.life === 'alive' ? p.yaw : NaN, was = yaw.get(p.id) ?? NaN; yaw.set(p.id, y);
      if (y === was + (y - was) && p.protectUntil < g.time) turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(y - was), Math.cos(y - was))));
    }
    for (const v of g.vehicles) if (!Number.isFinite(v.x + v.z + v.yaw + v.vx + v.vz + v.hp)) throw new Error(`NaN in car ${v.id}`);
    if (g.tick % SNAP_EVERY === 0) {
      expect(g.totalCash()).toBe(CITY);
      g.capture(); bytes += JSON.stringify(g.snapshotFor(g.players.keys().next().value!)).length; snaps++;
      if (g.round.vaultOpen) drilled = 1;
    }
  }
  return { winner: g.round.winner, delivered: g.round.delivered, drilled, stuck, turn, ms: spent / steps, bytes: bytes / snaps };
}

test('bot matches are complete, fair and healthy', { timeout: 120_000 }, () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8].map(match);
  console.table(all.map(m => ({ ...m, stuck: +m.stuck.toFixed(1), turn: +m.turn.toFixed(3), ms: +m.ms.toFixed(3), bytes: Math.round(m.bytes) })));
  expect(all.filter(m => m.drilled).length).toBeGreaterThanOrEqual(6);
  expect(all.filter(m => m.delivered > 0).length).toBeGreaterThanOrEqual(6);
  for (const team of ['robbers', 'cops']) expect(all.filter(m => m.winner === team).length, team).toBeGreaterThanOrEqual(2);
  for (const m of all) {
    expect(m.stuck).toBeLessThan(8);
    expect(m.turn).toBeLessThan(0.2); // radians per tick: heads turn, they do not snap
    expect(m.ms).toBeLessThan(2);
    expect(m.bytes).toBeLessThan(6000);
  }
});
