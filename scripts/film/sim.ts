// Runs inside the page: the real game server without a network, on a clock that advances one frame at a time.
// Every trailer shot is staged here with real players, cars and shots, so what is filmed is the game itself.
import { Game } from '../../server/game.ts';
import { enter } from '../../server/vehicles.ts';
import { fillHistory, fullAmmo, type Player, type Vehicle } from '../../server/state.ts';
import { VEHICLES } from '../../shared/constants.ts';
import { groundHeight } from '../../shared/map.ts';
import { BTN, type Team, type VehicleType, type WeaponId } from '../../shared/types.ts';
import { SHOTS } from './shots.ts';

const W = window as any, realNow = performance.now.bind(performance), realRaf = window.requestAnimationFrame.bind(window);
let vt = 1000, virtual = false, rafs: FrameRequestCallback[] = [];
performance.now = () => (virtual ? vt : realNow());
window.requestAnimationFrame = f => (virtual ? rafs.push(f) : realRaf(f));

export type Pt = [number, number];
/** One performer. Buttons and view are held until changed. */
export class Puppet {
  b = 0; mx = 0; mz = 0; yaw = 0; pitch = 0; path: Pt[] = []; v = 99; run = true; target: (() => { x: number; y: number; z: number } | null) | null = null; burst = 0; tough = true; hold = 0; brakeEnd = false; end: Pt[] = [];
  constructor(public g: Game, public p: Player) { this.yaw = p.yaw; }
  get car(): Vehicle | undefined { return this.g.vehicle(this.p.veh); }
  go(...pts: Pt[]) { this.path = pts; return this; }
  aimAt(t: Puppet | { x: number; y?: number; z: number } | null) { this.target = !t ? null : t instanceof Puppet ? () => ({ x: t.p.x, y: t.p.y + 1.15, z: t.p.z }) : () => ({ x: t.x, y: t.y ?? 1, z: t.z }); return this; }
  tick(n: number) {
    const { p } = this, car = this.car; let b = this.b; this.mx = this.mz = 0;
    if (this.tough && p.life === 'alive') p.hp = 100;
    const [t] = this.path;
    if (t) {
      const x = car ? car.x : p.x, z = car ? car.z : p.z, dx = t[0] - x, dz = t[1] - z, d = Math.hypot(dx, dz), want = Math.atan2(-dx, -dz);
      if (d < (car ? 5 : 0.6)) this.path.shift();
      if (car) {
        const e = wrap(want - car.yaw), v = Math.hypot(car.vx, car.vz);
        this.mx = Math.max(-1, Math.min(1, -e * 3)); this.mz = v < (Math.abs(e) > 0.5 ? Math.min(this.v, 13) : this.v) ? 1 : v > this.v + 3 ? -1 : 0;
        if (Math.abs(e) > 0.75 && v > 11) b |= BTN.JUMP; // hand brake into the corner
      } else if (this.target) { // keeps looking at the target and strafes
        const r = wrap(want - this.yaw); this.mz = Math.cos(r); this.mx = -Math.sin(r);
      } else { this.yaw += wrap(want - this.yaw) * 0.25; this.mz = 1; if (this.run) b |= BTN.SPRINT; }
    } else if (car && this.brakeEnd) { b |= BTN.JUMP; const v = -Math.sin(car.yaw) * car.vx - Math.cos(car.yaw) * car.vz; this.mz = v > 1 ? -1 : 0; }
    const a = this.target?.();
    if (a) { const dx = a.x - p.x, dz = a.z - p.z; this.yaw = Math.atan2(-dx, -dz); this.pitch = Math.atan2(a.y - (p.y + 1.55), Math.hypot(dx, dz)); }
    // semi-automatic weapons need the trigger released between shots
    if (b & BTN.FIRE && p.weapon !== 'smg' && n % 14 > 3) b &= ~BTN.FIRE;
    if (p.ammo[p.weapon] < 3) fullAmmo(p);
    this.g.pushInputs(p.id, [{ seq: p.lastSeq + 1, mx: this.mx, mz: this.mz, yaw: this.yaw, pitch: this.pitch, b }]);
  }
}
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What a shot can stage. */
export class Stage {
  g = new Game({ seed: 7, bots: false }); cast: Puppet[] = []; used = new Set<number>(); /** cars allowed to blow up */ doomed = new Set<number>(); t = 0; cues: [number, () => void][] = [];
  watcher!: Player;
  constructor() { this.g.round.phase = 'live'; this.g.round.time = 400; }
  person(team: Team, variant: number, x: number, z: number, yaw: number, weapon: WeaponId = 'pistol') {
    const p: Player = (this.g as any).add('x', team, true); p.variant = variant; p.weapon = weapon; p.protectUntil = 0; p.ping = 0;
    p.x = x; p.z = z; p.y = groundHeight(x, z); p.yaw = yaw; p.vx = p.vz = 0; fillHistory(p.hist, p.x, p.y, p.z);
    const a = new Puppet(this.g, p); this.cast.push(a); return a;
  }
  robber(variant: number, x: number, z: number, yaw = 0, w: WeaponId = 'pistol') { return this.person('robbers', variant, x, z, yaw, w); }
  cop(variant: number, x: number, z: number, yaw = 0, w: WeaponId = 'pistol') { return this.person('cops', variant, x, z, yaw, w); }
  car(type: VehicleType, x: number, z: number, yaw: number, color?: number, crew: Puppet[] = [], speed = 0) {
    const v = this.g.vehicles.find(c => c.type === type && !this.used.has(c.id) && (type === 'police' || color === undefined || c.color === color)) ?? this.g.vehicles.find(c => c.type === type && !this.used.has(c.id))!;
    this.used.add(v.id); if (color !== undefined) v.color = color; v.x = x; v.z = z; v.yaw = yaw; v.awake = true; v.vx = -Math.sin(yaw) * speed; v.vz = -Math.cos(yaw) * speed; fillHistory(v.hist, x, yaw, z);
    for (const c of crew) enter(this.g, c.p, v);
    return v;
  }
  /** takes parked cars out of a rectangle */
  clear(x0: number, x1: number, z0: number, z1: number) { for (const v of this.g.vehicles) if (!this.used.has(v.id) && v.x > x0 && v.x < x1 && v.z > z0 && v.z < z1) { v.x = 118; v.z = -118 + v.id * 3; this.used.add(v.id); } }
  at(t: number, f: () => void) { this.cues.push([t, f]); }
  step(n: number) { this.t += 1 / 60; for (const c of this.cues) if (c[0] <= this.t) { c[1](); c[0] = Infinity; } for (const v of this.g.vehicles) if (this.used.has(v.id) && !this.doomed.has(v.id)) v.hp = VEHICLES[v.type].hp; for (const a of this.cast) a.tick(n); this.g.step(); }
}

let stage: Stage, sock: any, n = 0, stepDebt = 0, start = 0; const log: any[] = [];
class FakeSocket { static OPEN = 1; readyState = 1; onopen: any; onmessage: any; onclose: any;
  constructor() { sock = this; setTimeout(() => this.onopen?.(), 0); }
  send(s: string) { const m = JSON.parse(s); if (m.t === 'in' && shot.play) stage.g.pushInputs(stage.watcher.id, m.c); if (m.t !== 'join') return;
    const w: Player = (stage.g as any).add('cam', m.team === 'cops' ? 'cops' : 'robbers', true); stage.watcher = w; w.x = 119; w.z = 119; w.y = groundHeight(w.x, w.z); w.protectUntil = 1e9;
    this.onmessage({ data: JSON.stringify({ t: 'welcome', id: w.id, token: '', tick: stage.g.tick, vehicles: stage.g.allVehicles() }) }); setTimeout(deliver, 0); }
  close() {}
}
W.WebSocket = FakeSocket;
stage = new Stage(); const shot = SHOTS[W.__shot]; shot.stage(stage);

const deliver = () => { stage.g.capture(); sock.onmessage({ data: JSON.stringify(stage.g.snapshotFor(stage.watcher.id)) }); };
/** Advances by ms of game time and draws once. */
const advance = (ms: number) => { vt += ms; stepDebt += ms; while (stepDebt >= 1000 / 60 - 1e-6) { stepDebt -= 1000 / 60; stage.step(++n); if (n % 3 === 0) deliver(); } if (shot.play && virtual) shot.play(start ? (vt - start) / 1000 : -1, W.__game, stage); const q = rafs; rafs = []; for (const f of q) f(vt); };

/** Starts virtual time, runs the pre-roll and installs the camera. */
W.__begin = () => {
  const G = W.__game; vt = realNow(); virtual = true;
  for (const k of ['shot', 'play', 'cars', 'ambience', 'listener']) { const o = G.audio[k]; G.audio[k] = (...a: any[]) => { if (start) log.push([(vt - start) / 1000 / (shot.slow ?? 1), k, JSON.parse(JSON.stringify(a))]); void o; }; }
  const at = { x: 0, y: 0, z: 0 };
  if (!shot.play) G.film = (cam: any, dt: number, time: number) => {
    const t = start ? (vt - start) / 1000 : 0, c = shot.camera(t, { stage, cars: G.cars, bodies: G.bodies }); void at;
    cam.position.set(...c.from); if (Math.abs(cam.fov - (c.fov ?? 45)) > 0.01) { cam.fov = c.fov ?? 45; cam.updateProjectionMatrix(); }
    cam.lookAt(...c.to); const s = (c.shake ?? 0) * 0.012 + (G.rig.shake ?? 0) ** 2 * 0.05; cam.rotateZ((c.roll ?? 0) + Math.sin(time * 33) * s * 0.6); cam.rotateX(Math.sin(time * 47) * s); cam.rotateY(Math.sin(time * 39 + 1) * s); void dt;
  };
  for (let i = 0; i < Math.round((shot.pre ?? 1) * 60); i++) advance(1000 / 60);
  start = vt;
};
const out = document.createElement('canvas'), cx = out.getContext('2d', { willReadFrequently: false })!;
/** One finished picture: three pictures across half a frame, averaged like an open shutter. slow < 1 is slow motion. */
W.__frame = async (slow: number, blur: number) => {
  const G = W.__game, src = G.canvas as HTMLCanvasElement; if (out.width !== 1920) { out.width = 1920; out.height = 1080; }
  const ms = 1000 / 60 * slow, sub = blur ? 4 : 1;
  for (let i = 0; i < sub; i++) { advance(ms / sub); if (blur && i === 3) break; cx.globalAlpha = 1 / (i + 1); cx.drawImage(src, 0, 0, 1920, 1080); }
  cx.globalAlpha = 1;
  const b = await new Promise<Blob>(r => out.toBlob(x => r(x!), 'image/jpeg', 0.96)), u = new Uint8Array(await b.arrayBuffer());
  let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
};
W.__next = (slow: number) => advance(1000 / 60 * slow);
W.__sfx = () => log; W.__shotInfo = { len: shot.len, slow: shot.slow ?? 1, team: shot.team ?? 'robbers', hud: !!shot.play };
