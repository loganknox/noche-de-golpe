// Rotating minimap. The city is painted once; each refresh only blits it and draws the moving dots.
import { TEAM_COLOR } from '../../../shared/constants.ts';
import { BANK, BLOCK, HIDEOUT, MAP, WORLD_HALF } from '../../../shared/map.ts';
import { add } from './dom.ts';
import type { Frame } from './hud.ts';
import { ICON, type IconId } from './icons.ts';
import { spotted } from './markers.ts';

const PX = 3, PAD = 90, SIZE = (WORLD_HALF + PAD) * 2 * PX;
const AMBER = '#' + TEAM_COLOR.robbers.toString(16), BLUE = '#6aa6ff', PAPER = '#f3ecdc', RED = '#ff5a48', GREEN = '#a9df8f';
const FILL: Record<string, string> = { tower: '#33405a', police: '#2f5fae', jewelry: '#7b6a8c', market: '#6d7a62' };

function city() {
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  g.fillStyle = '#070a11'; g.fillRect(0, 0, SIZE, SIZE);
  g.scale(PX, PX); g.translate(WORLD_HALF + PAD, WORLD_HALF + PAD);
  g.fillStyle = '#56647f'; g.fillRect(-WORLD_HALF, -WORLD_HALF, WORLD_HALF * 2, WORLD_HALF * 2);
  for (const b of MAP.blocks) {
    g.fillStyle = b.kind === 'park' ? '#24483c' : b.kind === 'parking' ? '#2a3346' : '#1b2436';
    g.fillRect(b.x - BLOCK / 2, b.z - BLOCK / 2, BLOCK, BLOCK);
  }
  for (const b of MAP.buildings) { g.fillStyle = FILL[b.kind]; g.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d); }
  g.fillStyle = '#b9ae95'; g.fillRect(BANK.x0, BANK.z0, BANK.x1 - BANK.x0, BANK.z1 - BANK.z0);
  g.fillStyle = '#1b2436'; g.fillRect(BANK.x0 + 2, -3.8, BANK.x1 - BANK.x0 - 4, 10.8); g.fillRect(BANK.door.x0, 6, 5, 4);
  g.fillStyle = '#5b5040'; g.fillRect(BANK.vault.x0, BANK.vault.z0 + 1, 12, 8);
  g.fillStyle = AMBER; g.fillRect(HIDEOUT.x0, HIDEOUT.z0, HIDEOUT.x1 - HIDEOUT.x0, HIDEOUT.z1 - HIDEOUT.z0);
  g.fillStyle = '#4a3410'; g.fillRect(HIDEOUT.x0 - 1, HIDEOUT.gate.z0, 21, 12);
  return c;
}

export function createMinimap(root: HTMLElement) {
  const box = add(root, 'div', 'map'), canvas = add(box, 'canvas'), g = canvas.getContext('2d')!;
  canvas.setAttribute('aria-hidden', 'true');
  let art: HTMLCanvasElement | null = null, at = 0, view = 58, size = 0;
  const paths = new Map<IconId, Path2D>();
  // the box is sized in em, so its pixel size only moves with the window
  new ResizeObserver(e => {
    const px = Math.round(e[0].contentRect.width * Math.min(2, devicePixelRatio)); if (!px || px === size) return;
    size = canvas.width = canvas.height = px; at = 0;
  }).observe(box);

  return {
    frame(f: Frame) {
      const now = performance.now(); if (!size || now - at < 33) return; at = now;
      art ??= city();
      const { me, round, players } = f;
      view += ((f.speed !== null ? 58 + Math.min(40, f.speed * 0.45) : 58) - view) * 0.08;
      const s = size / 2 / view, cx = size / 2, cy = size * 0.6, sn = Math.sin(f.cameraYaw), cs = Math.cos(f.cameraYaw), u = size / 190;
      const to = (x: number, z: number): [number, number] => { const dx = (x - me.x) * s, dz = (z - me.z) * s; return [cx + dx * cs - dz * sn, cy + dx * sn + dz * cs]; };
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#070a11'; g.fillRect(0, 0, size, size);
      g.translate(cx, cy); g.rotate(f.cameraYaw); g.scale(s / PX, s / PX); g.translate(-(me.x + WORLD_HALF + PAD) * PX, -(me.z + WORLD_HALF + PAD) * PX);
      g.drawImage(art, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);

      const badge = (ic: IconId, x: number, z: number, color: string, pin: boolean, r = 8.5) => {
        let [px, py] = to(x, z); const m = (r + 5) * u;
        if (px < m || py < m || px > size - m || py > size - m) { if (!pin) return; px = Math.max(m, Math.min(size - m, px)); py = Math.max(m, Math.min(size - m, py)); }
        let p = paths.get(ic); if (!p) paths.set(ic, p = new Path2D(ICON[ic]));
        r *= u; g.fillStyle = color; g.strokeStyle = '#070a11'; g.lineWidth = 2 * u;
        g.beginPath(); g.rect(px - r, py - r, r * 2, r * 2); g.stroke(); g.fill();
        g.save(); g.translate(px - r * 0.72, py - r * 0.72); g.scale(r * 0.06, r * 0.06); g.fillStyle = '#070a11'; g.fill(p, 'evenodd'); g.restore();
      };
      const dart = (x: number, z: number, yaw: number, color: string, r: number) => {
        const [px, py] = to(x, z);
        g.save(); g.translate(px, py); g.rotate(f.cameraYaw - yaw); g.beginPath(); g.moveTo(0, -r * 1.3 * u); g.lineTo(r * u, r * u); g.lineTo(0, r * 0.45 * u); g.lineTo(-r * u, r * u); g.closePath();
        g.lineWidth = 2.5 * u; g.strokeStyle = '#070a11'; g.stroke(); g.fillStyle = color; g.fill(); g.restore();
      };

      if (f.vehicles) for (const v of f.vehicles) {
        const [px, py] = to(v.x, v.z); if (px < -9 || py < -9 || px > size + 9 || py > size + 9 || v.id === me.veh) continue;
        g.save(); g.translate(px, py); g.rotate(f.cameraYaw - v.yaw); g.fillStyle = v.type === 'police' ? '#8ab8ff' : '#cfd3da'; g.globalAlpha = 0.75; g.fillRect(-0.95 * s, -2.3 * s, 1.9 * s, 4.6 * s); g.restore();
      }
      const rob = me.team === 'robbers';
      MAP.shops.forEach((o, i) => badge(o.kind === 'jewelry' ? 'gem' : 'cart', o.x, o.z - 4, round.shops[i] > 0 ? PAPER : '#7d8698', false, 7));
      badge('shield', -96, -101, BLUE, false, 7);
      badge(round.drill.placed && !round.vaultOpen ? 'drill' : 'bank', 0, round.vaultOpen ? -4 : -3.3, round.alarm && now % 900 < 450 ? RED : PAPER, true);
      if (rob || round.vaultOpen) badge('house', 95, 96, AMBER, rob);
      for (const b of round.bags) badge('bag', b.x, b.z, GREEN, true, 7);

      const mine = rob ? AMBER : BLUE;
      for (const p of players) {
        if (p === me || p.life === 'dead' || p.life === 'jailed') continue;
        if (p.team === me.team) { if (p.life === 'downed') badge('cross', p.x, p.z, RED, true, 7); else dart(p.x, p.z, p.yaw, mine, 5); }
        else if (spotted(me, p)) { const [px, py] = to(p.x, p.z); g.beginPath(); g.arc(px, py, 4.5 * u, 0, 7); g.lineWidth = 2.5 * u; g.strokeStyle = '#070a11'; g.stroke(); g.fillStyle = RED; g.fill(); }
      }
      dart(me.x, me.z, me.yaw, '#fff', 7);
    },
  };
}
