// World markers and teammates' names. One transform per visible item and frame, text only when it changes.
import { BANK, HIDEOUT, MAP } from '../../../shared/map.ts';
import { BTN, type PlayerSnap } from '../../../shared/types.ts';
import { add, clamp, htmler, money, shower, styler, texter } from './dom.ts';
import type { Frame } from './hud.ts';
import { icon, type IconId } from './icons.ts';
import { drill01 } from './objective.ts';

const NEAR = 18, SLIDE = [0, -0.5, 0.5, -1, 1, -1.5, 1.5, -2, 2, -3, 3];
/** Fair play: an enemy is only revealed while shooting or when he is right next to you. */
export const spotted = (me: PlayerSnap, p: PlayerSnap) => p.life !== 'dead' && p.life !== 'jailed' && (!!(p.b & BTN.FIRE) && Math.hypot(p.x - me.x, p.z - me.z) < 70 || Math.hypot(p.x - me.x, p.z - me.z) < NEAR);

interface Mark { icon: IconId; x: number; y: number; z: number; tone: string; label: string; /** stays on the screen edge when out of view */ edge: boolean; /** hide when closer than this, metres */ near: number }
const HOUSE = { x: (HIDEOUT.deposit.x0 + HIDEOUT.deposit.x1) / 2, z: (HIDEOUT.deposit.z0 + HIDEOUT.deposit.z1) / 2 };
const VAULT = { x: 0, z: (BANK.vault.z0 + BANK.vault.z1) / 2 };

function collect(f: Frame, out: Mark[]) {
  const { me, round: r, players } = f, rob = me.team === 'robbers';
  out.length = 0;
  const push = (ic: IconId, x: number, y: number, z: number, tone: string, label = '', edge = true, near = 5) => out.push({ icon: ic, x, y, z, tone, label, edge, near });
  // most urgent first: earlier marks keep their place when two would overlap
  for (const p of players) if (p !== me && p.team === 'robbers' && p.life === 'downed' && (rob || Math.hypot(p.x - me.x, p.z - me.z) < 30)) push(rob ? 'cross' : 'cuffs', p.x, p.y + 1.1, p.z, 'alert', p.name, true, 2.5);
  const cash = r.piles.reduce((a, b) => a + b, 0), d = drill01(r);
  if (!r.vaultOpen) push(rob || r.drill.placed ? 'drill' : 'bank', BANK.drill.x, 2.2, BANK.drill.z, r.drill.placed ? 'hot' : 'goal', r.drill.placed ? `${Math.floor(d * 100)} %` : '');
  else if (cash > 0) push('vault', VAULT.x, 2.4, VAULT.z, 'goal', '', true, 8);
  if (rob) push('house', HOUSE.x, 3, HOUSE.z, me.bag > 0 ? 'hot' : 'goal', '', true, 14);
  else if (r.vaultOpen) push('house', HOUSE.x, 3, HOUSE.z, 'dim', '', false, 8);
  for (const b of r.bags) push('bag', b.x, b.y + 0.9, b.z, 'cash', money(b.amount), true, 2);
  if (!rob) for (const p of players) if (p.team === 'robbers' && p.bag > 0 && p.life === 'alive' && spotted(me, p)) push('bag', p.x, p.y + 2.3, p.z, 'enemy', money(p.bag), false, 0);
  if (rob && r.phase !== 'prep') r.shops.forEach((left, i) => { if (left > 0) push(MAP.shops[i].kind === 'jewelry' ? 'gem' : 'cart', MAP.shops[i].x, 2.6, MAP.shops[i].z, 'dim', '', false); });
}

export function createMarkers(root: HTMLElement, isTouch: () => boolean) {
  const layer = add(root, 'div', 'marks'), names = add(root, 'div', 'names');
  const pool: ReturnType<typeof slot>[] = [], tags: ReturnType<typeof tag>[] = [], list: Mark[] = [], placed: { x: number; y: number }[] = [];
  function slot() {
    const e = add(layer, 'div', 'mk'), arrow = add(e, 'i', 'arr'), body = add(e, 'span', 'ic'), text = add(e, 'b');
    let cls = '';
    return { show: shower(e), at: styler(e, 'transform'), alpha: styler(e, 'opacity'), turn: styler(arrow, 'transform'), icon: htmler(body), text: texter(text), cls: (v: string) => { if (v !== cls) e.className = cls = v; } };
  }
  function tag() {
    const e = add(names, 'div', 'nm'), n = add(e, 'b'), g = add(e, 'span', 'gi'), bar = add(e, 'i'), fill = add(bar, 'u');
    return { show: shower(e), at: styler(e, 'transform'), alpha: styler(e, 'opacity'), name: texter(n), icon: htmler(g), hp: styler(fill, 'transform') };
  }

  return {
    frame(f: Frame) {
      const w = innerWidth, h = innerHeight, { me } = f, touch = isTouch();
      const cx = w / 2, cy = h / 2, rx = cx - (touch ? 34 : 60), ry = cy - Math.min(118, h * (touch ? 0.12 : 0.15));
      // thumbs, map and weapon fill the borders of a phone, so there the off-screen marks sit on a ring around the centre
      const ox = touch ? (h > w ? cx - 34 : w * 0.2) : rx, oy = touch ? h * (h > w ? 0.17 : 0.2) : ry;
      const reach = (dx: number, dy: number, a: number, b: number) => Math.cbrt((Math.abs(dx) / a) ** 3 + (Math.abs(dy) / b) ** 3);
      collect(f, list); placed.length = 0;
      let n = 0;
      for (const m of list) {
        const dist = Math.hypot(m.x - me.x, m.z - me.z);
        if (dist < m.near) continue;
        const p = f.project(m.x, m.y, m.z);
        let dx: number, dy: number;
        if (p) { dx = p.x - cx; dy = p.y - cy; }
        else { // behind the camera: use the bearing, right = +
          const a = Math.atan2(m.x - me.x, -(m.z - me.z)) + f.cameraYaw;
          dx = Math.sin(a) * w; dy = Math.max(0.35, -Math.cos(a)) * h;
        }
        // the corners belong to the HUD, so the limit is a rounded frame and not a rectangle
        const off = !p || reach(dx, dy, rx, ry) > 1, k = off ? reach(dx, dy, ox, oy) : 1;
        if (off && !m.edge) continue;
        if (touch && !off && p.x < 135 && p.y < (h > w ? 290 : 200)) continue; // under the map
        let x = cx + (off ? dx / k : dx), y = cy + (off ? dy / k : dy);
        // taken already: slide along the edge to the nearest free spot
        const sideways = off && Math.abs(dx / ox) < Math.abs(dy / oy), taken = (px: number, py: number) => placed.some(q => Math.abs(q.x - px) < 58 && Math.abs(q.y - py) < 46);
        for (const s of SLIDE) { const px = x + (sideways ? s * 60 : 0), py = y + (sideways ? 0 : s * 48); if (!taken(px, py)) { x = px; y = py; break; } }
        x = clamp(x, 30, w - 30);
        placed.push({ x, y });
        const s = pool[n] ?? (pool[n] = slot()); n++;
        s.show(true); s.cls(`mk ${m.tone}${off ? ' off' : ''}`); s.icon(icon(m.icon));
        s.text(m.label || `${dist > 60 ? Math.round(dist / 5) * 5 : Math.round(dist)} m`);
        s.at(`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`);
        if (off) s.turn(`rotate(${Math.atan2(dy, dx).toFixed(2)}rad) translateX(1.75em)`);
        const mid = Math.hypot(x - cx, y - cy);
        s.alpha(!off && mid < 90 ? '0.4' : '1');
      }
      for (; n < pool.length; n++) pool[n].show(false);
      this.names(f);
    },
    names(f: Frame) {
      const { me } = f; let n = 0; placed.length = 0;
      for (const p of f.players) {
        if (p.local || p.team !== me.team || p.life !== 'alive' || (p.veh && p.veh === me.veh)) continue;
        const d = Math.hypot(p.x - me.x, p.z - me.z); if (d > 110) continue;
        const s = f.project(p.x, p.y + (p.veh ? 1.7 : 2.15), p.z);
        if (!s || s.x < 40 || s.x > innerWidth - 40 || s.y < 60 || s.y > innerHeight - 40) continue;
        let y = s.y; for (const q of placed) if (Math.abs(q.x - s.x) < 90 && Math.abs(q.y - y) < 24) y = q.y - 24;
        placed.push({ x: s.x, y });
        const t = tags[n] ?? (tags[n] = tag()); n++;
        t.show(true); t.name(p.name); t.icon(p.bag > 0 ? icon('bag') : p.veh ? icon('car') : ''); t.hp(`scaleX(${clamp(p.hp / 100, 0, 1).toFixed(2)})`);
        t.at(`translate(${s.x.toFixed(1)}px,${y.toFixed(1)}px)`); t.alpha(d > 45 ? '0.7' : '1');
      }
      for (; n < tags.length; n++) tags[n].show(false);
    },
  };
}
