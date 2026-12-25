import { describe, expect, test } from 'vitest';
import { BAG_MAX, DOWNED_SECONDS, DRILL_SECONDS, HOLD, PLAYER, RESPAWN, ROUND, SIM_DT, WEAPONS } from '../shared/constants.ts';
import { BANK, HIDEOUT, MAP } from '../shared/map.ts';
import { stepPlayer, stepVehicle } from '../shared/physics.ts';
import { BTN, type InputCmd } from '../shared/types.ts';
import { INPUT_BURST } from '../server/game.ts';
import { hurt } from '../server/combat.ts';
import { damageVehicle, enter, WRECK_SECONDS } from '../server/vehicles.ts';
import { act, events, join, liveGame, put, run } from './server.helpers.ts';

const cmd = (seq: number, o: Partial<InputCmd> = {}): InputCmd => ({ seq, mx: 0, mz: 0, yaw: 0, pitch: 0, b: 0, ...o });
const has = (list: { e: string }[], e: string) => list.some(x => x.e === e);
const CITY = MAP.piles.length * MAP.pileCash + MAP.shops.reduce((a, s) => a + s.cash, 0);
const JEWEL = MAP.shops.findIndex(s => s.kind === 'jewelry');
/** open road south of the bank, clear of parked cars */
const ROAD = { x: 0, z: 24 };

describe('input', () => {
  test('one command is one stepPlayer call and the ack follows it', () => {
    const g = liveGame(), p = join(g, 'robbers', ROAD.x, ROAD.z);
    const twin = { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true };
    for (let i = 1; i <= 90; i++) {
      const c = cmd(i, { mz: 1, mx: Math.sin(i / 9), yaw: i * 0.02, b: i % 40 < 20 ? BTN.SPRINT : BTN.JUMP });
      g.pushInputs(p.id, [c]); g.step();
      stepPlayer(twin, c, g.col, { load: 0, downed: false, frozen: false });
      expect(p.ack).toBe(i);
      expect([p.x, p.y, p.z, p.vx, p.vz]).toEqual([twin.x, twin.y, twin.z, twin.vx, twin.vz]);
    }
  });
  test('one command is one stepVehicle call for the driver', () => {
    const g = liveGame(), p = join(g, 'robbers', ROAD.x, ROAD.z), v = g.vehicles.find(v => v.type === 'sport')!;
    Object.assign(v, { x: -60, z: 24, yaw: -Math.PI / 2 });
    for (const o of g.vehicles) if (o !== v) { o.x = 500 + o.id * 20; o.z = 500; } // an empty street
    enter(g, p, v);
    const twin = { x: v.x, z: v.z, yaw: v.yaw, vx: 0, vz: 0, steer: 0 };
    for (let i = 1; i <= 150; i++) {
      const c = cmd(i, { mz: 1, mx: i > 60 && i < 80 ? 0.4 : 0 });
      g.pushInputs(p.id, [c]); g.step(); stepVehicle(twin, v.type, c, g.col);
      expect([v.x, v.z, v.yaw]).toEqual([twin.x, twin.z, twin.yaw]);
    }
    expect(p.x).toBe(v.x); expect(v.driver).toBe(p.id);
  });
  test('flooding commands does not make anybody faster', () => {
    const honest = liveGame(), a = join(honest, 'robbers', ROAD.x, ROAD.z), flood = liveGame(), b = join(flood, 'robbers', ROAD.x, ROAD.z);
    let s = 0;
    for (let t = 0; t < 180; t++) {
      honest.pushInputs(a.id, [cmd(t + 1, { mz: 1, yaw: Math.PI / 2 })]); honest.step();
      flood.pushInputs(b.id, Array.from({ length: 8 }, () => cmd(++s, { mz: 1, yaw: Math.PI / 2 }))); flood.step();
    }
    expect(Math.abs(b.x) - Math.abs(a.x)).toBeLessThanOrEqual(INPUT_BURST * SIM_DT * PLAYER.walk + 0.5);
  });
  test('packets of two with network jitter still replay exactly as the client predicted', () => {
    const g = liveGame(), p = join(g, 'robbers', ROAD.x, ROAD.z), wire: { at: number; c: InputCmd }[] = [];
    const twin = { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true }, predicted: number[] = [];
    for (let t = 1; t <= 600; t++) {
      const c = cmd(t, { mz: 1, mx: Math.sin(t / 7), yaw: t * 0.03, b: BTN.SPRINT });
      stepPlayer(twin, c, g.col, { load: 0, downed: false, frozen: false }); predicted[t] = twin.x;
      wire.push({ at: t + (t % 2) + [0, 1, 0, 2, 1][Math.ceil(t / 2) % 5], c });
      while (wire.length && wire[0].at <= t) g.pushInputs(p.id, [wire.shift()!.c]);
      g.step();
      if (p.ack) expect(Math.abs(p.x - predicted[p.ack])).toBeLessThan(1e-9);
      if (t > 60) expect(t - p.ack).toBeLessThanOrEqual(5);
    }
  });
  test('starving on purpose and bursting later gains nothing either', () => {
    const honest = liveGame(), a = join(honest, 'robbers', ROAD.x, ROAD.z), lag = liveGame(), b = join(lag, 'robbers', ROAD.x, ROAD.z);
    const late: InputCmd[] = [];
    for (let t = 1; t <= 300; t++) {
      const c = cmd(t, { mz: 1, yaw: Math.PI / 2 });
      honest.pushInputs(a.id, [c]); honest.step();
      late.push(c); if (t % 14 === 0) lag.pushInputs(b.id, late.splice(0));
      lag.step();
    }
    expect(Math.abs(b.x) - Math.abs(a.x)).toBeLessThan(0.1);
    expect(b.queue.length).toBeLessThanOrEqual(14);
  });
  test('old and repeated commands are ignored; a silent client stops moving', () => {
    const g = liveGame(), p = join(g, 'robbers', ROAD.x, ROAD.z);
    g.pushInputs(p.id, [cmd(5, { mz: 1 }), cmd(5, { mz: 1 }), cmd(3, { mz: 1 })]);
    expect(p.queue.length).toBe(1);
    run(g, 1); const z = p.z; run(g, 1);
    expect(p.z).toBe(z); expect(z).toBeLessThan(ROAD.z); expect(z).toBeGreaterThan(ROAD.z - 2);
  });
});

describe('heist', () => {
  test('drill, vault, grab, deposit and the money adds up all the way', () => {
    const g = liveGame(), p = join(g, 'robbers', BANK.drill.x, BANK.drill.z + 1), cash = () => expect(g.totalCash()).toBe(CITY);
    act(g, p, { b: BTN.INTERACT }, HOLD.drill / 2);
    expect(p.prompt?.id).toBe('drill'); expect(p.prompt!.progress).toBeCloseTo(0.5, 1);
    act(g, p, { b: BTN.INTERACT }, HOLD.drill / 2 + 0.05);
    expect(g.round.drill.placed).toBe(true); expect(g.round.alarm).toBe(true);
    run(g, DRILL_SECONDS + 0.1);
    expect(g.round.vaultOpen).toBe(true);
    put(p, -3, -10.7);
    act(g, p, { b: BTN.INTERACT }, HOLD.grab * 2 + 0.1); cash();
    expect(p.bag).toBe(BAG_MAX); expect(p.prompt).toBeNull(); // full
    put(p, 95, 96);
    act(g, p, { b: BTN.INTERACT }, HOLD.deposit + 0.05); cash();
    expect(g.round.delivered).toBe(BAG_MAX); expect(p.bag).toBe(0); expect(p.stolen).toBe(BAG_MAX);
    const ev = events(g);
    for (const e of ['drillOn', 'alarm', 'vaultOpen', 'grab', 'deposit']) expect(has(ev, e), e).toBe(true);
  });
  test('sabotage removes the drill and halves its progress', () => {
    const g = liveGame(), c = join(g, 'cops', BANK.drill.x, BANK.drill.z + 1);
    g.round.drill = { placed: true, progress: 0.5 };
    act(g, c, { b: BTN.INTERACT }, HOLD.sabotage + 0.05);
    expect(g.round.drill.placed).toBe(false);
    expect(g.round.drill.progress).toBeCloseTo((0.5 + HOLD.sabotage / DRILL_SECONDS) / 2, 2);
  });
  test('letting go of the button starts the hold again', () => {
    const g = liveGame(), p = join(g, 'robbers', MAP.shops[0].x, MAP.shops[0].z);
    act(g, p, { b: BTN.INTERACT }, HOLD.smash - 0.1); act(g, p, {}, 0.1); act(g, p, { b: BTN.INTERACT }, HOLD.smash - 0.1);
    expect(p.bag).toBe(0);
    act(g, p, { b: BTN.INTERACT }, 0.2);
    expect(p.bag).toBe(MAP.shops[0].cash); expect(has(events(g), 'smash')).toBe(true);
  });
  test('cash is conserved through drop, partial pickup, recovery, death and leaving', () => {
    const g = liveGame(), a = join(g, 'robbers', 0, 24), b = join(g, 'robbers', 8, 24), c = join(g, 'cops', 40, 24), cash = () => expect(g.totalCash()).toBe(CITY);
    g.round.vaultOpen = g.col.vaultOpen = true;
    a.bag = 100_000; g.round.piles[0] = g.round.piles[1] = 0;
    b.bag = 60_000; g.round.shops[JEWEL] = 10_000; cash();
    act(g, a, { b: BTN.DROP }, 0.05); expect(a.bag).toBe(0); expect(g.round.bags.length).toBe(1); cash();
    put(b, 0.5, 24); act(g, b, { b: BTN.INTERACT }, HOLD.pickup + 0.05);
    expect(b.bag).toBe(BAG_MAX); expect(g.round.bags[0].amount).toBe(60_000); cash();
    put(b, 20, 24); put(c, 0, 25); act(g, c, { b: BTN.INTERACT }, HOLD.pickup + 0.05);
    expect(g.round.bags.length).toBe(0); expect(g.round.piles[0] + g.round.piles[1]).toBe(60_000); cash();
    hurt(g, b, 500, c.id); expect(b.life).toBe('downed'); expect(b.bag).toBe(0); expect(g.round.bags[0].amount).toBe(BAG_MAX); cash();
    a.bag = 40_000; g.round.piles[0] = 10_000; cash();
    g.removePlayer(a.id); cash(); expect(g.round.bags.length).toBe(2);
  });
  test('a bag can be delivered from inside a car', () => {
    const g = liveGame(), p = join(g, 'robbers', 95, 96), v = g.vehicles.find(v => v.type === 'van')!;
    Object.assign(v, { x: 95, z: 96 }); enter(g, p, v); p.bag = 50_000; g.round.piles[0] = 0;
    act(g, p, { b: BTN.INTERACT }, HOLD.deposit + 0.05);
    expect(g.round.delivered).toBe(50_000);
  });
});

describe('rounds', () => {
  test('robbers win on the goal, and the next round starts clean with the same teams', () => {
    const g = liveGame(), p = join(g, 'robbers', 95, 96), c = join(g, 'cops');
    g.round.delivered = g.round.goal - 50_000; p.bag = 50_000; p.kills = 3;
    act(g, p, { b: BTN.INTERACT }, HOLD.deposit + 0.05);
    expect([g.round.phase, g.round.winner]).toEqual(['end', 'robbers']);
    run(g, ROUND.end + 0.1);
    expect([g.round.n, g.round.phase, g.round.delivered, g.round.winner]).toEqual([2, 'prep', 0, null]);
    expect(g.totalCash()).toBe(CITY); expect([p.team, c.team, p.kills, p.life]).toEqual(['robbers', 'cops', 0, 'alive']);
    run(g, ROUND.prep + 0.1); expect(g.round.phase).toBe('live');
  });
  test('cops win when time runs out', () => {
    const g = liveGame(); g.round.time = 0.5; run(g, 0.6);
    expect([g.round.phase, g.round.winner]).toEqual(['end', 'cops']);
  });
  test('humans take the place of bots, and bots come back', () => {
    const g = liveGame(); const full = new (g.constructor as typeof import('../server/game.ts').Game)({ seed: 3 });
    const count = (t: string, bot: boolean) => [...full.players.values()].filter(p => p.team === t && p.bot === bot).length;
    expect([count('robbers', true), count('cops', true)]).toEqual([4, 4]);
    const ids = [full.addPlayer('Ana')!, full.addPlayer('Leo')!, full.addPlayer('Eva', 'cops')!].map(p => p.id);
    expect([count('robbers', false), count('cops', false)]).toEqual([1, 2]);
    expect(full.players.size).toBe(8);
    full.removePlayer(ids[0]); expect([count('robbers', true), full.players.size]).toEqual([4, 8]);
    for (let i = 0; i < 6; i++) expect(full.addPlayer('x' + i, 'robbers')).not.toBeNull();
    expect(full.addPlayer('uno más')).toBeNull();
    expect(new Set([...full.players.values()].filter(p => p.team === 'cops').map(p => p.variant)).size).toBe(4);
  });
});

describe('combat', () => {
  test('robbers fall, can be revived or arrested, and bleed out', () => {
    const g = liveGame(), r = join(g, 'robbers', 0, 24), m = join(g, 'robbers', 1, 24), c = join(g, 'cops', 30, 24);
    hurt(g, r, 200, c.id); expect(r.life).toBe('downed'); expect(c.kills).toBe(1);
    act(g, m, { b: BTN.INTERACT }, HOLD.revive + 0.05); expect(r.life).toBe('alive'); expect(r.hp).toBeGreaterThan(20);
    r.protectUntil = 0; hurt(g, r, 200, c.id); put(m, 60, 24); put(c, 1, 24);
    act(g, c, { b: BTN.INTERACT }, HOLD.arrest + 0.05); expect(r.life).toBe('jailed'); expect(c.arrests).toBe(1);
    g.capture(); expect(g.snapshotFor(r.id)!.you.respawnIn).toBeCloseTo(RESPAWN.jailed, 0);
    run(g, RESPAWN.jailed); expect(r.life).toBe('alive'); expect(r.x).toBeGreaterThan(HIDEOUT.x0);
    r.protectUntil = 0; hurt(g, r, 200, c.id); run(g, DOWNED_SECONDS + 0.1); expect(r.life).toBe('dead');
    hurt(g, c, 200, r.id); expect(c.life).toBe('dead'); run(g, RESPAWN.cop + 0.1); expect(c.life).toBe('alive');
  });
  test('nobody bleeds out in the hands of the medic', () => {
    const g = liveGame(), r = join(g, 'robbers', 0, 24), m = join(g, 'robbers', 1, 24), c = join(g, 'cops', 30, 24);
    hurt(g, r, 200, c.id); r.wakeAt = g.time + 1; act(g, m, { b: BTN.INTERACT }, HOLD.revive + 0.05); expect(r.life).toBe('alive');
    r.protectUntil = 0; hurt(g, r, 200, c.id); r.wakeAt = g.time + 1;
    act(g, m, { b: BTN.INTERACT }, 0.5); act(g, m, {}, 1.1); expect(r.life).toBe('dead'); // letting go starts the clock again
  });
  const duel = (d = 15) => { const g = liveGame(), a = join(g, 'cops', 0, 24, Math.PI / 2), b = join(g, 'robbers', -d, 24); g.vehicles.forEach(v => { v.x += 500; }); return { g, a, b }; };
  /** yaw and pitch that put the crosshair on the chest */
  const aim = (d: number) => ({ yaw: Math.PI / 2 + Math.atan2(0.55, d), pitch: -Math.atan2(0.5, d) });
  test('shots hit where the crosshair is and semi-automatics need a fresh press', () => {
    const { g, a, b } = duel();
    act(g, a, { ...aim(15), b: BTN.AIM | BTN.FIRE }, 0.5);
    expect(b.hp).toBe(100 - WEAPONS.pistol.dmg); expect(a.ammo.pistol).toBe(WEAPONS.pistol.mag - 1);
    act(g, a, { ...aim(15), b: BTN.AIM }, 0.05); act(g, a, { ...aim(15), b: BTN.AIM | BTN.FIRE }, 0.05);
    expect(b.hp).toBe(100 - 2 * WEAPONS.pistol.dmg);
  });
  test('the smg keeps its rate and reloads when empty', () => {
    const { g, a } = duel(); act(g, a, { b: BTN.SLOT2 }, 0.4);
    act(g, a, { pitch: 0.5, b: BTN.FIRE }, 1); expect(WEAPONS.smg.mag - a.ammo.smg).toBeGreaterThanOrEqual(12); expect(WEAPONS.smg.mag - a.ammo.smg).toBeLessThanOrEqual(13);
    act(g, a, { pitch: 0.5, b: BTN.FIRE }, 2); expect(a.reloading).toBe(true);
    act(g, a, {}, WEAPONS.smg.reload); expect(a.ammo.smg).toBe(WEAPONS.smg.mag); expect(a.reserve.smg).toBe(WEAPONS.smg.reserve - WEAPONS.smg.mag);
  });
  test('no friendly fire, no shooting round a corner, spawn protection holds', () => {
    const { g, a, b } = duel(), mate = join(g, 'cops', -5, 24);
    act(g, a, { ...aim(15), b: BTN.AIM | BTN.FIRE }, 0.05); expect(mate.hp).toBe(100); expect(b.hp).toBeLessThan(100);
    const hp = b.hp; b.protectUntil = g.time + 9; act(g, a, { b: 0 }, 0.3); act(g, a, { ...aim(15), b: BTN.AIM | BTN.FIRE }, 0.05); expect(b.hp).toBe(hp); b.protectUntil = 0;
    // the camera sees past the bank corner, the chest does not
    put(a, BANK.x1 - 0.2, BANK.z1 + 0.5); a.yaw = 0; put(b, BANK.x1 + 0.25, -8); b.hp = 100;
    act(g, a, { b: 0, yaw: 0 }, 0.3); act(g, a, { yaw: 0, pitch: -0.02, b: BTN.AIM | BTN.FIRE }, 0.05);
    expect(b.hp).toBe(100);
  });
  test('lag compensation rewinds the target to where the shooter saw it', () => {
    const shot = (ping: number, seenMsAgo: number) => {
      const { g, a, b } = duel(20); a.ping = ping;
      for (let i = 0; i < 30; i++) { b.z += 7 / 60; g.step(); } // crossing at sprint speed
      const z = b.z - 7 * seenMsAgo / 1000, dx = -20, yaw = Math.atan2(-dx, -(z - 24)) + Math.atan2(0.55, 20);
      act(g, a, { yaw, pitch: aim(20).pitch, b: BTN.AIM | BTN.FIRE }, SIM_DT); return b.hp < 100;
    };
    expect(shot(0, 100)).toBe(true); expect(shot(0, 0)).toBe(false);
    expect(shot(200, 300)).toBe(true); expect(shot(300, 400)).toBe(true); expect(shot(2000, 450)).toBe(true); expect(shot(2000, 900)).toBe(false);
  });
  test('a click during a weapon change fires when the weapon is up', () => {
    const { g, a } = duel();
    act(g, a, { b: BTN.SLOT2 }, 0.1); act(g, a, { b: BTN.SLOT1 }, 0.05); act(g, a, { b: BTN.FIRE }, 0.05); act(g, a, { b: 0 }, 0.1);
    expect(a.ammo.pistol).toBe(14); act(g, a, { b: 0 }, 0.2); expect(a.ammo.pistol).toBe(13);
  });
  test('two people cannot stand on the same spot', () => {
    const { g, a } = duel(), m = join(g, 'cops', a.x, a.z); act(g, a, {}, 0.5);
    expect(Math.hypot(a.x - m.x, a.z - m.z)).toBeGreaterThan(0.55);
  });
  test('health comes back after a while', () => {
    const { g, a } = duel(); hurt(g, a, 50, 0); run(g, 5); expect(a.hp).toBe(50); run(g, 8); expect(a.hp).toBe(100);
  });
});

describe('cars', () => {
  const setup = () => { const g = liveGame(), v = g.vehicles.find(v => v.type === 'sedan')!; g.vehicles.forEach(o => { if (o !== v) o.x += 500; }); Object.assign(v, { x: 0, z: 24, yaw: -Math.PI / 2 }); return { g, v }; };
  test('enter, share with your team only, leave to a free side', () => {
    const { g, v } = setup(), a = join(g, 'robbers', 0, 26), b = join(g, 'robbers', 0, 22), c = join(g, 'cops', 3.4, 24);
    act(g, a, {}, 0.05); expect(a.prompt?.id).toBe('enter');
    act(g, a, { b: BTN.ENTER }, 0.05); act(g, b, { b: BTN.ENTER }, 0.05); act(g, c, { b: BTN.ENTER }, 0.05);
    expect([a.veh, a.seat, b.veh, b.seat, c.veh]).toEqual([v.id, 0, v.id, 1, 0]);
    act(g, a, { b: 0 }, 0.05); act(g, a, { b: BTN.ENTER }, 0.05);
    expect(a.veh).toBe(0); expect(v.driver).toBe(0); expect(Math.hypot(a.x - v.x, a.z - v.z)).toBeGreaterThan(1);
  });
  test('the driver cannot shoot, the passenger can', () => {
    const { g, v } = setup(), a = join(g, 'robbers', 0, 26), b = join(g, 'robbers', 0, 22);
    enter(g, a, v); enter(g, b, v);
    act(g, a, { b: BTN.FIRE }, 0.1); expect(a.ammo.pistol).toBe(WEAPONS.pistol.mag);
    act(g, b, { b: BTN.FIRE }, 0.1); expect(b.ammo.pistol).toBe(WEAPONS.pistol.mag - 1);
  });
  test('a destroyed car throws people out, hurts them and comes back later', () => {
    const { g, v } = setup(), a = join(g, 'robbers', 0, 26), c = join(g, 'cops', 60, 24);
    enter(g, a, v); damageVehicle(g, v, 9999, c.id);
    expect(a.veh).toBe(0); expect(a.hp).toBeLessThan(100); expect(has(events(g), 'boom')).toBe(true); expect(v.hp).toBe(0);
    put(a, 60, 60); run(g, WRECK_SECONDS + 0.2);
    expect(v.hp).toBeGreaterThan(0); expect([v.x, v.z]).toEqual([v.spawn.x, v.spawn.z]);
  });
  test('running somebody over hurts, but not a teammate', () => {
    const { g, v } = setup(), d = join(g, 'cops', 0, 26), r = join(g, 'robbers', 20, 24), m = join(g, 'cops', 14, 24);
    enter(g, d, v); v.vx = 18; act(g, d, { mz: 1, yaw: 0 }, 1.2);
    expect(r.hp).toBeLessThan(60); expect(m.hp).toBe(100);
  });
  test('a moving car shoves a parked one and nobody walks through either', () => {
    const { g, v } = setup(), o = g.vehicles.find(x => x !== v)!; Object.assign(o, { x: 14, z: 24.3, yaw: 0 });
    v.vx = 15; v.awake = true; run(g, 1.5);
    expect(o.x).toBeGreaterThan(14.5); expect(Math.hypot(o.x - v.x, o.z - v.z)).toBeGreaterThan(2);
    const p = join(g, 'robbers', v.x, v.z + 4); act(g, p, { mz: 1, yaw: 0 }, 2); expect(p.z).toBeGreaterThan(v.z + 0.9);
  });
  test('an abandoned car goes home when nobody is around', () => {
    const { g, v } = setup(); g.vehicles.forEach(o => { if (o !== v) o.x -= 500; });
    const home = { ...v.spawn }; run(g, 63); expect([v.x, v.z]).toEqual([home.x, home.z]);
  });
});
