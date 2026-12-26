// The serverless match behind the demo.
import { expect, test } from 'vitest';
import { Solo } from '../server/solo.ts';
import type { ServerMsg } from '../shared/types.ts';

const start = (team = 'robbers') => {
  const out: ServerMsg[] = [], solo = new Solo(m => out.push(JSON.parse(JSON.stringify(m))), { seed: 3 });
  solo.receive(JSON.stringify({ t: 'join', name: 'Ana', team }), 0);
  const snaps = () => out.filter(m => m.t === 's');
  const run = (from: number, to: number) => { for (let t = from; t <= to; t += 10) solo.advance(t); };
  return { out, solo, snaps, run };
};

test('joining gives a seat among bots and 20 snapshots a second', () => {
  const { out, solo, snaps, run } = start('cops');
  expect(out[0]).toMatchObject({ t: 'welcome' });
  run(0, 2000);
  expect(snaps().length).toBeGreaterThanOrEqual(39); expect(snaps().length).toBeLessThanOrEqual(41);
  const p = snaps().at(-1)!.p; expect(p).toHaveLength(8);
  expect(p.filter(x => !x.bot)).toMatchObject([{ name: 'Ana', team: 'cops' }]);
  solo.receive(JSON.stringify({ t: 'ping', at: 5 }), 2000); expect(out.at(-1)).toEqual({ t: 'pong', at: 5 });
});
test('commands move the player and damaged messages are ignored', () => {
  const { solo, snaps, run } = start(); run(0, 200);
  const at = () => { const s = snaps().at(-1)!; return s.p.find(x => x.id === s.you.id)!; }, a = at();
  solo.receive('{', 200); solo.receive('{"t":"in","c":[{}]}', 200);
  for (let i = 1; i <= 30; i++) { solo.receive(JSON.stringify({ t: 'in', c: [{ seq: i, mx: 0, mz: 1, yaw: a.yaw, pitch: 0, b: 0 }] }), 200 + i * 16); solo.advance(200 + i * 16); }
  expect(Math.hypot(at().x - a.x, at().z - a.z)).toBeGreaterThan(0.5);
});
test('a hidden page stops the match, and it goes on where it was', () => {
  const { solo, run } = start(); run(0, 500);
  const tick = solo.game.tick; solo.pause(true, 500); run(500, 900);
  solo.pause(false, 900); run(900, 1600); expect(solo.game.tick).toBe(tick);
  run(1700, 2700); expect(solo.game.tick - tick).toBeGreaterThan(55); expect(solo.game.tick - tick).toBeLessThan(65);
});
