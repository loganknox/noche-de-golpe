// Hold-to-interact actions and the money they move.
import { BAG_MAX, HOLD, INTERACT_RANGE, PILE_CASH, SIM_DT } from '../shared/constants.ts';
import { BANK, HIDEOUT, MAP, inRect } from '../shared/map.ts';
import { BTN } from '../shared/types.ts';
import { arrest, revive } from './combat.ts';
import type { Game } from './game.ts';
import { dist, type Player } from './state.ts';
import { findVehicle } from './vehicles.ts';

export type HoldId = keyof typeof HOLD;
interface Option { id: HoldId; target: number }

const sees = (g: Game, p: Player, t: { x: number; z: number }) => {
  const d = dist(p, t);
  return d < 0.5 || g.col.raycast([p.x, p.y + 0.9, p.z], [(t.x - p.x) / d, 0, (t.z - p.z) / d], d, b => b.tag === 'drill') >= d - 0.05;
};
/** The one hold action open to p now, in order of urgency. */
export function findOption(g: Game, p: Player): Option | null {
  if (p.life !== 'alive' || g.round.phase !== 'live') return null;
  const r = g.round, room = BAG_MAX - p.bag, robber = p.team === 'robbers';
  if (robber && p.bag > 0 && inRect(HIDEOUT.deposit, p.x, p.z)) return { id: 'deposit', target: 0 };
  if (p.veh) return null;
  let best: Option | null = null, bd = INTERACT_RANGE;
  const offer = (id: HoldId, target: number, at: { x: number; z: number }) => {
    const d = dist(p, at) - (p.hold?.id === id && p.hold.target === target ? 0.6 : 0); // stay on the one already started
    if (d < bd && sees(g, p, at)) { bd = d; best = { id, target }; }
  };
  for (const q of g.players.values()) if (q.life === 'downed') offer(robber ? 'revive' : 'arrest', q.id, q);
  if (best) return best;
  if (!robber || room > 0) for (const b of r.bags) offer('pickup', b.id, b);
  if (best) return best;
  if (robber) {
    if (room > 0 && r.vaultOpen) MAP.piles.forEach((s, i) => { if (r.piles[i] > 0) offer('grab', i, s); });
    if (room > 0) MAP.shops.forEach((s, i) => { if (r.shops[i] > 0) offer('smash', i, s); });
    if (!r.drill.placed && !r.vaultOpen) offer('drill', 0, BANK.drill);
  } else if (r.drill.placed && !r.vaultOpen) offer('sabotage', 0, BANK.drill);
  return best;
}

export function stepInteraction(g: Game, p: Player) {
  const o = findOption(g, p);
  if (!o || !(p.b & BTN.INTERACT)) p.hold = null;
  else {
    if (p.hold?.id !== o.id || p.hold.target !== o.target) p.hold = { ...o, t: 0 };
    p.hold.t += SIM_DT;
    if (p.hold.t >= HOLD[o.id] - 1e-6) { p.hold = null; complete(g, p, o); }
  }
  if (o) p.prompt = { id: o.id, progress: p.hold ? Math.round(p.hold.t / HOLD[o.id] * 100) / 100 : 0 };
  else if (p.life !== 'alive' || g.round.phase !== 'live') p.prompt = null;
  else p.prompt = p.veh ? { id: 'exit', progress: 0 } : findVehicle(g, p) ? { id: 'enter', progress: 0 } : null;
}

function take(g: Game, p: Player, from: number[], i: number) {
  const n = Math.min(from[i], BAG_MAX - p.bag);
  from[i] -= n; p.bag += n;
  g.emit({ e: 'grab', by: p.id, amount: n });
}
function complete(g: Game, p: Player, o: Option) {
  const r = g.round;
  switch (o.id) {
    case 'drill': r.drill.placed = true; p.score += 100; g.emit({ e: 'drillOn' }); g.alarm(); break;
    case 'sabotage':
      r.drill.placed = false; r.drill.progress /= 2; p.score += 150;
      g.emit({ e: 'drillOff', by: p.id }); break;
    case 'grab': take(g, p, r.piles, o.target); break;
    case 'smash': g.emit({ e: 'smash', shop: o.target, by: p.id }); p.score += 50; take(g, p, r.shops, o.target); g.alarm(); break;
    case 'revive': revive(g, g.players.get(o.target)!, p); break;
    case 'arrest': arrest(g, g.players.get(o.target)!, p); break;
    case 'deposit':
      r.delivered += p.bag; p.stolen += p.bag; p.score += Math.round(p.bag / 500);
      g.emit({ e: 'deposit', by: p.id, amount: p.bag }); p.bag = 0;
      if (r.delivered >= r.goal) g.endRound('robbers');
      break;
    case 'pickup': {
      const b = r.bags.find(b => b.id === o.target)!;
      if (p.team === 'cops') {
        r.bags.splice(r.bags.indexOf(b), 1); giveBack(g, b.amount);
        p.score += Math.round(b.amount / 1000); g.emit({ e: 'recover', by: p.id, amount: b.amount });
      } else {
        const n = Math.min(b.amount, BAG_MAX - p.bag);
        b.amount -= n; p.bag += n; g.emit({ e: 'grab', by: p.id, amount: n });
        if (b.amount <= 0) r.bags.splice(r.bags.indexOf(b), 1);
      }
    }
  }
}
/** Recovered money goes back to where robbers can take it again, so a round can always be won. */
function giveBack(g: Game, amount: number) {
  const fill = (list: number[], cap: (i: number) => number) => list.forEach((have, i) => { const n = Math.min(amount, cap(i) - have); list[i] += n; amount -= n; });
  fill(g.round.piles, () => PILE_CASH); fill(g.round.shops, i => MAP.shops[i].cash);
}
