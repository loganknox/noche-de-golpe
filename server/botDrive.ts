// Driving for bots: follows a street route, slows for corners and backs out when it gets wedged.
import { SIM_DT, VEHICLES } from '../shared/constants.ts';
import { HIDEOUT, inRect } from '../shared/map.ts';
import { BTN } from '../shared/types.ts';
import type { Game } from './game.ts';
import { roadRoute, type Pt } from './nav.ts';
import { dist, type Player, type Vehicle } from './state.ts';

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Driver {
  private route: Pt[] = [];
  private i = 1;
  private blocked = 0;
  private backUntil = 0;
  private backSteer = 0;
  private hornAt = 0;
  /** times it had to back out */
  fails = 0;
  arrived = false;

  /** tail = extra waypoints off the street, such as the way into the garage */
  constructor(private g: Game, private v: Vehicle, to: Pt, tail: Pt[] = []) {
    // out of the garage by the gate first; elsewhere the nearest street is in plain view
    const out: Pt[] = inRect(HIDEOUT, v.x, v.z) ? [{ x: 86, z: 96 }, { x: 78, z: 96 }] : [], from = out.length ? { x: 72, z: 96 } : v;
    const road = roadRoute(from, out.length ? { x: 0, z: -1 } : { x: -Math.sin(v.yaw), z: -Math.cos(v.yaw) }, tail[0] ?? to);
    this.route = [{ x: v.x, z: v.z }, ...out, ...road.slice(1), ...tail];
  }

  /** Steering, throttle and buttons for this tick. */
  step(p: Player): { mx: number; mz: number; b: number } {
    const { g, v, route } = this, def = VEHICLES[v.type];
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), vf = v.vx * fx + v.vz * fz;
    if (g.time < this.backUntil) return { mx: this.backSteer, mz: -1, b: 0 };

    // move on to the next leg once the car is past the waypoint or cuts the corner
    while (this.i < route.length - 1) {
      const a = route[this.i - 1], b = route[this.i], l = dist(a, b) || 1;
      const past = ((v.x - a.x) * (b.x - a.x) + (v.z - a.z) * (b.z - a.z)) / l;
      if (dist(v, b) < 5 || past > l - 1) this.i++; else break;
    }
    const a = route[this.i - 1], b = route[this.i], l = dist(a, b) || 1, ux = (b.x - a.x) / l, uz = (b.z - a.z) / l;
    const along = clamp((v.x - a.x) * ux + (v.z - a.z) * uz, 0, l), left = l - along;
    let look = 5 + Math.max(0, vf) * 0.42, tx: number, tz: number;
    const next = route[this.i + 1];
    if (look <= left || !next) { look = Math.min(look, left + (next ? 0 : 1)); tx = a.x + ux * (along + look); tz = a.z + uz * (along + look); }
    else { const d = dist(b, next) || 1, k = Math.min(1, (look - left) / d); tx = b.x + (next.x - b.x) * k; tz = b.z + (next.z - b.z) * k; }

    // speed allowed by the corners ahead and by the end of the route
    let want = def.max * 0.82, ahead = dist(v, b);
    for (let k = this.i; k < route.length && ahead < 60; k++) {
      const n = route[k + 1], m = route[k - 1], q = route[k];
      const bend = n ? Math.abs(wrap(Math.atan2(n.x - q.x, n.z - q.z) - Math.atan2(q.x - m.x, q.z - m.z))) : 9;
      const corner = bend > 6 ? 0 : bend > 0.4 ? 8.5 : 30;
      want = Math.min(want, Math.sqrt(corner * corner + 2 * 7 * Math.max(0, ahead - (n ? 4 : 1))));
      if (n) ahead += dist(q, n);
    }
    // keep clear of what is in front
    let shift = 0, horn = false;
    for (const o of g.vehicles) {
      if (o === v) continue;
      const dx = o.x - v.x, dz = o.z - v.z, f = dx * fx + dz * fz, s = dx * -fz + dz * fx;
      if (f < 1 || f > 9 + Math.max(0, vf) * 0.75 || Math.abs(s) > 2.5) continue;
      shift = (s > 0 ? -1 : 1) * (2.9 - Math.abs(s)); want = Math.min(want, 5 + f * 0.6);
    }
    for (const o of g.players.values()) {
      if (o.team !== p.team || o.veh || o.life !== 'alive') continue;
      const dx = o.x - v.x, dz = o.z - v.z, f = dx * fx + dz * fz, s = dx * -fz + dz * fx;
      if (f > 0 && f < 5 + Math.max(0, vf) * 0.8 && Math.abs(s) < 1.7) { want = Math.min(want, 3.5); shift = s > 0 ? -1.8 : 1.8; horn = !o.bot; }
    }
    tx += -fz * shift; tz += fx * shift;

    const angle = wrap(Math.atan2(-(tx - v.x), -(tz - v.z)) - v.yaw);
    if (Math.abs(angle) > 1) want = Math.min(want, 5);
    const last = this.i === route.length - 1;
    this.arrived = last && left < 2.5 && Math.abs(vf) < 2.5;
    if (last && left < 1.5) want = 0;

    this.blocked = want > 2.5 && Math.abs(vf) < 0.9 ? this.blocked + SIM_DT : 0;
    if (this.blocked > 1.1) {
      this.blocked = 0; this.fails++;
      this.backUntil = g.time + 0.8 + g.rand() * 0.6; this.backSteer = Math.sign(angle || 1) * (g.rand() < 0.75 ? 1 : -1);
    }
    let b2 = 0;
    if (horn && g.time - this.hornAt > 2.5) { this.hornAt = g.time; b2 = BTN.HORN; }
    if (Math.abs(angle) > 0.9 && vf > 13) b2 |= BTN.JUMP;
    const dv = want - vf;
    return { mx: clamp(-angle * 2.2, -1, 1), mz: want < 0.5 && Math.abs(vf) < 0.6 ? 0 : dv < -1.5 ? -1 : clamp(dv * 0.5, vf > 0.5 ? -1 : 0, 1), b: b2 };
  }
}
