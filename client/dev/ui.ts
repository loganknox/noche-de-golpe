// UI sandbox. ?s=menu|full|lost|prep|live|loot|carry|car|ride|downed|jailed|dead|scores|end|pause|settings|controls|loading  &team=cops  &long=1  &spin=1 (camera turns)
import * as THREE from 'three';
import { MAP } from '../../shared/map.ts';
import { BTN, type PlayerSnap, type RoundSnap, type Team, type YouSnap } from '../../shared/types.ts';
import type { Drawn } from '../src/core/drawn.ts';
import { createUI } from '../src/ui/index.ts';

(window as any).__ready = false;
const q = new URLSearchParams(location.search), s = q.get('s') ?? 'live', team = (q.get('team') ?? 'robbers') as Team, rob = team === 'robbers', long = q.has('long');
const canvas = document.querySelector<HTMLCanvasElement>('#view')!, renderer = new THREE.WebGLRenderer({ canvas, antialias: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(66, 1, 0.1, 500);
backdrop();

const NAMES = long ? ['WWWWWWWWWWWWWW', 'Maximilianorro', 'Señor Bermúdez', 'ElGuardaNoctur', 'WMWMWMWMWMWMWM', 'Comisaria Vera', 'Agente Ñandú', 'Inspector Gómz'] : ['Guest', 'Ganzúa', 'La Rubia', 'Tuercas', 'Vega', 'Ronda', 'Comisaria', 'Mateo'];
const at: [number, number][] = [[-22, 32], [-19, 18], [-26.5, 22], [-21, 15], [-23.5, 8], [-12, 21], [40, 24], [-90, -80]];
const player = (i: number): Drawn => ({
  id: i + 1, name: NAMES[i], team: i < 4 ? 'robbers' : 'cops', bot: i > 4, variant: i, x: at[i][0], y: 0, z: at[i][1], vx: 0, vy: 0, vz: 0, yaw: i, grounded: true, pitch: 0, life: 'alive', hp: 100 - i * 13, weapon: (['smg', 'pistol', 'shotgun'] as const)[i % 3], bag: 0, veh: 0, seat: 0, b: 0, reloading: false,
  score: 420 - i * 40, kills: 6 - i > 0 ? 6 - i : 0, arrests: i > 3 ? i - 3 : 0, stolen: i < 4 ? 100000 - i * 20000 : 0, ping: 20 + i * 7, local: false,
});
const players = NAMES.map((_, i) => player(i));
const me = players[rob ? 0 : 4]; me.local = true; if (!rob) { [me.x, me.z] = at[0]; players[0].x = -23.5; players[0].z = 14; }
const you: YouSnap = { id: me.id, ack: 0, ammo: { pistol: 14, smg: 23, shotgun: 6 }, reserve: { pistol: 84, smg: 160, shotgun: 30 }, respawnIn: 0, prompt: null };
const round: RoundSnap = { n: 1, phase: 'live', time: 318, delivered: 120000, goal: 400000, drill: { placed: false, progress: 0 }, vaultOpen: false, piles: Array(8).fill(50000), shops: [70000, 40000], alarm: false, bags: [], winner: null };
let yaw = 0, speed: number | null = null;
const p2 = players[rob ? 1 : 5];
if (s === 'prep') { round.phase = 'prep'; round.time = 6; round.delivered = 0; }
if (s === 'live') { round.drill = { placed: true, progress: 0.46 }; round.alarm = true; you.prompt = { id: rob ? 'drill' : 'sabotage', progress: 0.62 }; }
if (s === 'loot' || s === 'carry') { round.vaultOpen = true; round.alarm = true; round.piles = [0, 50000, 50000, 0, 0, 0, 0, 0]; round.bags = [{ id: 1, x: -20, y: 0, z: 22, amount: 45000 }, { id: 2, x: 60, y: 0, z: 30, amount: 100000 }]; players[2].bag = 80000; players[3].life = 'downed'; players[4].b = players[2].b = BTN.FIRE; me.bag = rob ? (s === 'carry' ? 100000 : 50000) : 0; round.delivered = s === 'carry' ? 400000 : 250000; round.time = 47; }
if (s === 'carry') { me.hp = 22; me.reloading = true; you.ammo.smg = 0; you.prompt = { id: 'deposit', progress: 0.3 }; }
if (s === 'car' || s === 'ride') { me.veh = 5; me.seat = s === 'car' ? 0 : 1; speed = 94; you.prompt = { id: 'exit', progress: 0 }; me.bag = rob ? 50000 : 0; round.vaultOpen = true; }
if (s === 'downed' || s === 'jailed' || s === 'dead') { me.life = s; me.hp = 0; you.respawnIn = 9.4; }
if (s === 'end') { round.phase = 'end'; round.time = 10; round.winner = (q.get('win') ?? 'robbers') as Team; round.delivered = round.winner === 'robbers' ? 400000 : 250000; }

const log: string[] = ((window as any).__log = []);
const ui = createUI(document.querySelector<HTMLElement>('#ui')!, { onPlay: (n, t) => { log.push(`play ${n} ${t}`); ui.setConnection('connecting'); }, onResume: () => { log.push('resume'); ui.showPause(false); }, onSettings: x => log.push(`settings ${JSON.stringify(x)}`) });
const info = { myId: me.id, myTeam: team, byId: (id: number) => players[id - 1] };
const inMenu = ['menu', 'full', 'lost', 'settings', 'controls'].includes(s);
if (inMenu) { ui.showMenu(); if (s === 'full') ui.setConnection('full'); if (s === 'lost') ui.setConnection('lost'); if (s === 'settings' || s === 'controls') document.querySelectorAll<HTMLElement>('.menu .foot .ghost')[s === 'settings' ? 0 : 1].click(); }
else ui.showGame();
if (q.has('spinhint') || matchMedia('(orientation: portrait)').matches && q.has('upright')) document.querySelector('#ui')!.classList.add('upright');
if (!inMenu && s !== 'loading') setTimeout(() => {
  const ev = (e: Parameters<typeof ui.event>[0]) => ui.event(e, info);
  ev({ e: 'join', name: NAMES[7], team: 'cops' }); ev({ e: 'kill', id: 6, by: 1 }); ev({ e: 'down', id: 4, by: 5 }); ev({ e: 'arrest', id: 3, by: 5 }); ev({ e: 'deposit', by: 2, amount: 100000 });
  if (s === 'live') ev({ e: 'drillOn' }); if (s === 'loot') ev({ e: 'vaultOpen' });
  if (s === 'jailed') ev({ e: 'arrest', id: me.id, by: 5 }); if (s === 'downed') ev({ e: 'down', id: me.id, by: 5 });
  if (s === 'pause') ui.showPause(true);
  if (s === 'live' || s === 'carry') setInterval(() => { ui.hitMarker(Math.random() < 0.4); ui.damageFrom(1.9); }, 500);
}, 900);

const v = new THREE.Vector3(); let last = performance.now();
(window as any).__cost = 0;
(window as any).__ui = { ui, me, you, round, players, touchLog: [] as unknown[] };
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (q.has('spin')) yaw += dt * 0.5;
  const t = ui.touch(); if (t && (t.buttons || t.mx || t.mz || t.lookX)) { const l = (window as any).__ui.touchLog; l.push({ ...t }); if (l.length > 400) l.shift(); }
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
  cam.rotation.set(-0.05, yaw, 0, 'YXZ'); cam.position.set(me.x + Math.sin(yaw) * 3.3 + 0.55, 1.9, me.z + Math.cos(yaw) * 3.3);
  if (inMenu) { cam.position.set(30, 17, 44); cam.lookAt(0, 9, 2); }
  cam.updateMatrixWorld(); renderer.render(scene, cam);
  if (inMenu || s === 'loading') return;
  me.yaw = yaw;
  const t0 = performance.now();
  ui.frame({ dt, me, you, players: players as PlayerSnap[] as Drawn[], round, speed, vehicleHp: speed ? 0.62 : null, spread: q.has('aim') ? 0.017 : 0.045, cameraYaw: yaw, aiming: q.has('aim'), showScores: s === 'scores', ping: 34, fps: 120,
    project(x, y, z) { v.set(x, y, z).project(cam); return v.z > 1 || v.z < -1 ? null : { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }, vehicles: MAP.vehicles.map((c, i) => ({ id: i + 1, x: c.x, z: c.z, yaw: c.yaw, type: c.type })) } as Parameters<typeof ui.frame>[0]);
  (window as any).__cost += (performance.now() - t0 - (window as any).__cost) * 0.02;
}
requestAnimationFrame(frame); (window as any).__ready = true;

/** quick stand-in for the real city: lit windows, wet road, neon strips */
function backdrop() {
  scene.background = new THREE.Color(0x0a1020); scene.fog = new THREE.Fog(0x0d1528, 30, 190);
  const tex = document.createElement('canvas'); tex.width = tex.height = 256; const g = tex.getContext('2d')!; g.fillStyle = '#0c1019'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = Math.random() < 0.35 ? ['#ffd28a', '#ffe9c4', '#9fc6ff'][Math.floor(Math.random() * 3)] : '#161d2b'; g.fillRect(x * 32 + 6, y * 32 + 6, 20, 18); }
  const map = new THREE.CanvasTexture(tex); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace;
  for (const b of MAP.boxes) {
    if (b.tag === 'limit') continue; const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0, big = h > 7.5 && w > 3 || b.tag === 'bank';
    const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv; if (big) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(w / 12) || 1, uv.getY(i) * h / 24);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial(big ? { map, color: b.tag === 'bank' ? 0xffffff : 0xb8c4dd } : { color: b.tag === 'lamp' ? 0xffd9a0 : 0x1c2433 })); m.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2); scene.add(m);
  }
  const road = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshBasicMaterial({ color: 0x111827 })); road.rotation.x = -Math.PI / 2; scene.add(road);
  [0xff2f7e, 0x29e0ff, 0xffb02e, 0xffffff].forEach((c, i) => { for (let k = 0; k < 4; k++) { const n = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 2.4), new THREE.MeshBasicMaterial({ color: c })); n.position.set(i % 2 ? -31.5 : -16.4, 5 + k * 1.3, 22 - k * 34 - i * 9); scene.add(n); const r = n.clone(); r.scale.y = 1.6; r.position.y = 0.01; r.rotation.z = Math.PI / 2; r.position.x += i % 2 ? 3 : -3; scene.add(r); } });
}
