import * as THREE from 'three';
import { BAG_MAX, SIM_DT, SWITCH_SECONDS, VEHICLES, WEAPONS, WEAPON_ORDER } from '../../../shared/constants.ts';
import { MAP, groundHeight } from '../../../shared/map.ts';
import { Colliders, aimRig, carRig, rayBox, rayVehicle } from '../../../shared/physics.ts';
import { BTN, type GameEvent, type InputCmd, type PlayerSnap, type Team, type VehicleSnap } from '../../../shared/types.ts';
import { createActors } from '../actors/index.ts';
import type { Car, CarPose, Character, CharacterPose, HudFrame, Quality } from '../contracts.ts';
import { createAudio } from '../ui/audio.ts';
import { createUI } from '../ui/index.ts';
import { createWorld } from '../world/index.ts';
import { createPipeline } from '../world/pipeline.ts';
import { CameraRig } from './camera.ts';
import { createCast } from './cast.ts';
import type { Drawn } from './drawn.ts';
import { Input } from './input.ts';
import { Net, wrap } from './net.ts';
import { Predictor } from './predict.ts';

const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
(window as any).__ready = false;

function createRenderer() {
  try { return new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); } catch (e) {
    const p = document.createElement('p'); p.setAttribute('role', 'alert');
    p.textContent = 'Tu navegador no puede mostrar el juego porque WebGL 2 no está disponible. Activa la aceleración por hardware en sus ajustes o prueba con otro navegador.';
    p.style.cssText = 'max-width:34rem;margin:0 auto;padding:30vh 1.5rem 0;color:#e9eef7;font:1.125rem/1.5 system-ui,sans-serif;text-align:center';
    document.querySelector('#ui')!.append(p);
    throw e;
  }
}
const renderer = createRenderer();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(66, 1, 0.1, 900);
scene.add(camera);

const net = new Net(), colliders = new Colliders(), predictor = new Predictor(colliders, net.vehicles);
const audio = createAudio();
let wantTeam: Team | 'auto' = 'auto', wantName = '';
let playing = false, ready = false;

const ui = createUI(document.querySelector<HTMLElement>('#ui')!, {
  onPlay(name, team) { wantName = name; wantTeam = team; audio.unlock(); start(); },
  onResume() { audio.unlock(); ui.showPause(false); input.enabled = true; grab(); },
  onSettings(s) { audio.setVolume(s.volume); applyQuality(s.quality); },
});
const input = new Input(canvas, () => ui.settings);
input.free = params.has('auto');
input.onUnlock = () => { if (playing) { input.enabled = false; ui.showPause(true); } };

let quality: Quality = (params.get('q') as Quality) || ui.settings.quality;
const opts = { scene, renderer, camera, quality };
// the menu paints first, then the city is built behind it
if (!params.has('auto')) ui.showMenu();
await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const breathe = () => new Promise(r => setTimeout(r, 0));
const world = createWorld(opts); await breathe();
const pipeline = createPipeline(opts); await breathe();
const actors = createActors(scene, quality);
let cast: ReturnType<typeof createCast>;
const rig = new CameraRig(camera, colliders, (o, d) => {
  let t = Infinity;
  const mine = net.players.get(net.myId)?.veh;
  for (const [id, c] of cars) if (id !== mine) { const h = rayVehicle(o, d, c.drawn); if (h > 0.01 && h < t) t = h; }
  return t;
});
audio.setVolume(ui.settings.volume);

// ---------------------------------------------------------------- sizing and adaptive resolution
let scale = 1;
const maxRatio = () => Math.min(devicePixelRatio, quality === 'high' ? 1.5 : quality === 'medium' ? 1.25 : 1);
function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const ratio = maxRatio() * scale;
  renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false);
  pipeline.setSize(w, h, ratio);
}
function applyQuality(q: Quality) {
  if (q === quality) return;
  quality = q; scale = 1; world.setQuality(q); pipeline.setQuality(q); actors.setQuality(q); resize();
}
addEventListener('resize', resize);
resize();
let slow = 0, good = 0, rest = 4, probe: { fps: number; scale: number; left: number } | null = null;
/** Trades resolution for speed, but keeps the change only if it helped: a phone capped at 30 Hz gains nothing from it. */
function adapt(dt: number, fps: number) {
  if (params.has('q')) return;
  if (probe) {
    if ((probe.left -= dt) > 0) return;
    if (fps < probe.fps * 1.08) { scale = probe.scale; rest = 60; resize(); }
    probe = null; return;
  }
  if ((rest -= dt) > 0) return;
  slow = fps < 42 ? slow + dt : Math.max(0, slow - dt); good = fps > 57 ? good + dt : 0;
  if (slow > 3 && scale > 0.7) { probe = { fps, scale, left: 2.5 }; scale -= 0.15; slow = 0; resize(); }
  else if (good > 10 && scale < 1) { scale = Math.min(1, scale + 0.15); good = 0; rest = 15; resize(); }
}

// ---------------------------------------------------------------- entities
interface Body { drawn: Drawn; actor: Character; pose: CharacterPose; walked: number; carSeat: THREE.Vector3; opacity: number }
interface Wheels { drawn: VehicleSnap; actor: Car; pose: CarPose; y: number }
const bodies = new Map<number, Body>(), cars = new Map<number, Wheels>(), drawnList: Drawn[] = [];
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), focus = new THREE.Vector3();

function syncBodies() {
  for (const [id, b] of bodies) {
    const p = net.players.get(id);
    if (!p || p.team !== b.drawn.team || p.variant !== b.drawn.variant) { b.actor.dispose(); bodies.delete(id); }
  }
  for (const [id, p] of net.players) {
    const local = id === net.myId, b = bodies.get(id);
    if (b) { Object.assign(b.drawn, p); continue; }
    bodies.set(id, {
      drawn: { ...p, local }, actor: actors.character(p.team, p.variant, local), walked: 0, carSeat: new THREE.Vector3(), opacity: 1,
      pose: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, grounded: true, life: 'alive', aiming: false, firing: false, sprinting: false, interacting: false, reloading: false, weapon: 'pistol', hasBag: false, seated: false, visible: true },
    });
  }
  for (const [id, c] of cars) if (!net.vehicles.has(id)) { c.actor.dispose(); cars.delete(id); }
  for (const [id, v] of net.vehicles) {
    const c = cars.get(id);
    if (c) { Object.assign(c.drawn, v); continue; }
    cars.set(id, { drawn: { ...v }, actor: actors.car(v.type, v.color), y: groundHeight(v.x, v.z), pose: { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, throttle: 0, brake: false, siren: false, driven: false, hp01: 1 } });
  }
}
const me = () => bodies.get(net.myId);
const info = { get myId() { return net.myId; }, get myTeam(): Team { return me()?.drawn.team ?? 'robbers'; }, byId: (id: number) => bodies.get(id)?.drawn };

// ---------------------------------------------------------------- session
function start() {
  playing = true;
  ui.showGame(); input.enabled = true; grab();
  // joining before the city is ready would leave the player frozen in a live match
  if (ready) net.join(wantName, wantTeam);
}
/** touch screens look with the thumb and never lock the pointer */
function grab() { if (!ui.touch()) input.lock(); }
let lastSpawnVeh = 0, faceSpawn = false;
net.onState = s => {
  if (s === 'idle') return;
  ui.setConnection(s);
  if (s === 'ok') {
    if (!input.enabled && !ui.paused) input.enabled = true; // let in after waiting for a seat: the next click locks the pointer
    faceSpawn = true; predictor.reset(); seq = 0; queue.length = 0; for (const b of bodies.values()) b.actor.dispose(); bodies.clear(); for (const c of cars.values()) c.actor.dispose(); cars.clear(); }
};
net.onSnap = s => {
  colliders.vaultOpen = s.r.vaultOpen; colliders.drillOn = s.r.drill.placed;
  syncBodies();
  const p = net.players.get(net.myId); if (!p) return;
  if (p.veh && !lastSpawnVeh) { const v = net.vehicles.get(p.veh); if (v) { input.yaw = v.yaw; input.pitch = -0.16; input.idleLook = 9; } }
  lastSpawnVeh = p.veh;
  if (faceSpawn && p.life === 'alive') {
    faceSpawn = false;
    const near = MAP.spawns[p.team].reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a));
    if (!p.veh && Math.hypot(near.x - p.x, near.z - p.z) < 3) { input.yaw = near.yaw; input.pitch = -0.06; }
  }
  const turn = predictor.car && prevCar ? wrap(predictor.car.yaw - prevCar.yaw) : 0;
  predictor.reconcile(p, p.veh ? net.vehicles.get(p.veh) ?? null : null, s.you.ack);
  // rebuild the previous step on the corrected path, or the in-between position would mix both
  const f = predictor.foot, c = predictor.car;
  prevFoot = f && { ...f, x: f.x - f.vx * SIM_DT, y: f.y - f.vy * SIM_DT, z: f.z - f.vz * SIM_DT };
  prevCar = c && { ...c, x: c.x - c.vx * SIM_DT, z: c.z - c.vz * SIM_DT, yaw: c.yaw - turn };
};

net.onEvent = e => {
  const at = (id: number) => { const b = bodies.get(id); return b ? { x: b.drawn.x, y: b.drawn.y + 1, z: b.drawn.z } : undefined; };
  const carAt = (id: number) => { const c = cars.get(id); return c ? { x: c.drawn.x, y: 0.8, z: c.drawn.z } : undefined; };
  const my = net.myId;
  switch (e.e) {
    case 'shot': {
      const b = bodies.get(e.by), own = e.by === my;
      if (own) { if (e.hits.includes(2)) { ui.hitMarker(false); audio.play('hit'); } else if (e.hits.includes(3)) ui.hitMarker(false); break; }
      if (b) b.actor.recoil();
      const from = b && !b.drawn.veh ? b.actor.muzzle(v1) : v1.set(...e.from);
      actors.fx.shot(e.w, from, e.ends.map(p => new THREE.Vector3(...p)), e.hits);
      audio.shot(e.w, e.from[0], e.from[1], e.from[2], false);
      break;
    }
    case 'hurt': {
      bodies.get(e.id)?.actor.flinch();
      if (e.id === my) {
        pipeline.hit(Math.min(1, 0.25 + e.dmg / 50)); rig.addShake(0.25 + e.dmg / 120); audio.play('hurt');
        const a = bodies.get(e.by)?.drawn, m = me()?.drawn;
        if (a && m && a !== m) { const yaw = Math.atan2(-(a.x - m.x), -(a.z - m.z)); ui.damageFrom(Math.atan2(Math.sin(input.yaw - yaw), Math.cos(input.yaw - yaw))); }
      }
      break;
    }
    case 'down': case 'kill':
      audio.play('down', at(e.id)); if (e.by === my && e.id !== my) { ui.hitMarker(true); audio.play('kill'); } break;
    case 'arrest': audio.play('arrest', at(e.id)); break;
    case 'smash': { const s = MAP.shops[e.shop]; actors.fx.glass(v1.set(s.x, 1.3, s.z - 1)); audio.play('glass', { x: s.x, y: 1, z: s.z }); break; }
    case 'grab': case 'recover': { const p = at(e.by); if (p) { actors.fx.cash(v1.set(p.x, p.y + 0.2, p.z), e.amount); audio.play('cash', p); } break; }
    case 'deposit': { const p = at(e.by); if (p) { actors.fx.cash(v1.set(p.x, p.y + 0.5, p.z), e.amount * 2); audio.play('deposit', info.myTeam === 'robbers' ? undefined : p); } break; }
    case 'spawn': if (e.id === my) faceSpawn = true; break;
    case 'vaultOpen': audio.play('vault', { x: 0, y: 1, z: -4.5 }); actors.fx.dust(v1.set(0, 0.3, -3.6)); if (me() && Math.hypot(me()!.drawn.x, me()!.drawn.z) < 30) rig.addShake(0.5); break;
    case 'boom': {
      actors.fx.explosion(v1.set(e.x, 0.6, e.z)); audio.play('boom', { x: e.x, y: 1, z: e.z });
      const m = me()?.drawn; if (m) rig.addShake(Math.max(0, 1 - Math.hypot(m.x - e.x, m.z - e.z) / 45)); break;
    }
    case 'crash': {
      const p = carAt(e.veh); if (!p) break;
      if (me()?.drawn.veh === e.veh && me()?.drawn.seat === 0 && performance.now() - lastImpact < 400) break; // already felt locally
      actors.fx.crash(v1.set(p.x, p.y, p.z), e.force); audio.play('crash', p, Math.min(1, e.force / 14));
      if (me()?.drawn.veh === e.veh) rig.addShake(Math.min(0.7, e.force / 22)); break;
    }
    case 'horn': audio.play('horn', carAt(e.veh)); break;
    case 'reload': audio.play('reload', e.id === my ? undefined : at(e.id)); break;
    case 'phase': if (e.phase === 'end' && me()) audio.play(e.winner === info.myTeam ? 'win' : 'lose'); break;
    default: break;
  }
  if (me()) ui.event(e as GameEvent, info);
};

// ---------------------------------------------------------------- local simulation
let prevFoot: Predictor['foot'] = null, prevCar: Predictor['car'] = null;
let seq = 0, acc = 0, lastB = 0, nextShot = 0, lastImpact = 0, localShots = 0, ackedAmmo = '';
const queue: InputCmd[] = [];
function simulate(dt: number) {
  const m = net.players.get(net.myId);
  if (net.state !== 'ok' || !m) return;
  acc = Math.min(acc + dt, 0.25);
  while (acc >= SIM_DT) {
    acc -= SIM_DT;
    const i = input.sample(WEAPON_ORDER.indexOf(m.weapon));
    const c: InputCmd = { seq: ++seq, mx: i.mx, mz: i.mz, yaw: input.yaw, pitch: input.pitch, b: i.b };
    prevFoot = predictor.foot ? { ...predictor.foot } : null; prevCar = predictor.car ? { ...predictor.car } : null;
    predictor.step(c); queue.push(c);
    tryShoot(m, c, lastB); lastB = c.b;
  }
  if (queue.length >= 2) net.sendInputs(queue.splice(0));
}

/** Own shots are drawn at once; the server's answer only confirms hits. */
function tryShoot(m: PlayerSnap, c: InputCmd, before: number) {
  const now = performance.now(), w = WEAPONS[m.weapon], y = net.you, body = me(), pressed = c.b & ~before;
  if (!y) return;
  // the server's own delays, known here before its answer arrives
  const slot = [BTN.SLOT1, BTN.SLOT2, BTN.SLOT3].findIndex(s => pressed & s);
  if (slot >= 0 && WEAPON_ORDER[slot] !== m.weapon) { nextShot = Math.max(nextShot, now + SWITCH_SECONDS * 1000 + net.ping); queued = false; }
  if (pressed & BTN.RELOAD && y.ammo[m.weapon] < w.mag && y.reserve[m.weapon] > 0) nextShot = Math.max(nextShot, now + 150 + net.ping);
  if (pressed & BTN.FIRE && now < nextShot && nextShot - now > 1000 / w.rate) queued = true;
  const holding = c.b & BTN.INTERACT && y.prompt && y.prompt.id !== 'enter' && y.prompt.id !== 'exit';
  if (holding) return;
  if (!(c.b & BTN.FIRE) && !queued || !body || m.life !== 'alive' || (m.veh && m.seat === 0) || m.reloading || now < nextShot || net.round?.phase !== 'live') return;
  if (!w.auto && before & BTN.FIRE && !queued) return;
  queued = false;
  const k = m.weapon + y.ammo[m.weapon]; if (k !== ackedAmmo) { ackedAmmo = k; localShots = 0; }
  if (y.ammo[m.weapon] - localShots <= 0) { if (!(before & BTN.FIRE)) audio.play('empty'); return; }
  localShots++; nextShot = now + 1000 / w.rate;
  const d = body.drawn, car = m.veh ? cars.get(m.veh) : null;
  const { pivot, dir } = car ? carRig({ x: car.drawn.x, y: car.y, z: car.drawn.z }, car.drawn.type, c.yaw, c.pitch) : aimRig(predictor.foot ?? d, c.yaw, c.pitch);
  const ends: THREE.Vector3[] = [], hits: number[] = [], spread = c.b & BTN.AIM ? w.aimSpread : w.spread;
  for (let i = 0; i < w.pellets; i++) {
    const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * spread;
    const dd = v2.set(dir[0] + Math.cos(a) * r * Math.cos(c.yaw), dir[1] + Math.sin(a) * r, dir[2] - Math.cos(a) * r * Math.sin(c.yaw)).normalize().toArray() as [number, number, number];
    let t = colliders.raycast(pivot, dd, w.range), hit = t < w.range ? 1 : 0;
    for (const [id, o] of cars) if (id !== m.veh) { const h = rayVehicle(pivot, dd, o.drawn); if (h < t) { t = h; hit = 3; } }
    for (const o of bodies.values()) if (!o.drawn.local && !o.drawn.veh) {
      const p = o.drawn, h = rayBox(pivot, dd, { x0: p.x - 0.35, x1: p.x + 0.35, y0: p.y, y1: p.y + 1.8, z0: p.z - 0.35, z1: p.z + 0.35 }); if (h < t) { t = h; hit = 2; }
    }
    ends.push(new THREE.Vector3(...pivot).addScaledVector(v2, t)); hits.push(hit);
  }
  actors.fx.shot(m.weapon, body.actor.muzzle(v1), ends, hits);
  body.actor.recoil(); rig.addKick(w.recoil); bloom = Math.min(1, bloom + 0.3);
  if (w.pellets > 1) rig.addShake(0.2);
  audio.shot(m.weapon, d.x, d.y + 1.4, d.z, true);
}
let bloom = 0, queued = false;

// ---------------------------------------------------------------- frame
const carList: VehicleSnap[] = [];
const engineList: Parameters<typeof audio.cars>[0] = [];
function drawCars(dt: number) {
  engineList.length = 0; carList.length = 0;
  const k = acc / SIM_DT;
  for (const [id, c] of cars) {
    const d = c.drawn, own = predictor.car && me()?.drawn.veh === id && me()?.drawn.seat === 0;
    if (own) {
      const p = predictor.car!, q = prevCar ?? p, e = predictor.err;
      d.x = q.x + (p.x - q.x) * k + e.x; d.z = q.z + (p.z - q.z) * k + e.z; d.yaw = q.yaw + (p.yaw - q.yaw) * k + e.yaw;
      d.vx = p.vx; d.vz = p.vz; d.steer = p.steer;
    } else net.sampleVehicle(id, d);
    c.y += (groundHeight(d.x, d.z) - c.y) * (1 - Math.exp(-dt * 14));
    const o = c.pose; o.x = d.x; o.y = c.y; o.z = d.z; o.yaw = d.yaw; o.vx = d.vx; o.vz = d.vz; o.steer = d.steer; o.throttle = d.throttle; o.brake = d.brake; o.siren = d.siren; o.driven = d.driver > 0;
    o.hp01 = d.hp / VEHICLES[d.type].hp;
    c.actor.update(dt, o); carList.push(d);
    const speed = Math.hypot(d.vx, d.vz), side = Math.abs(d.vx * Math.cos(d.yaw) - d.vz * Math.sin(d.yaw));
    if (side > 3.2) { const s = Math.min(1, (side - 3.2) / 6), bx = d.x + Math.sin(d.yaw) * 1.4, bz = d.z + Math.cos(d.yaw) * 1.4; actors.fx.skid(v1.set(bx, c.y + 0.02, bz), d.yaw, s); }
    if (d.driver || d.siren) engineList.push({ id, x: d.x, z: d.z, speed, throttle: d.throttle, siren: d.siren, own: me()?.drawn.veh === id });
  }
  if (predictor.impact > 4) {
    lastImpact = performance.now(); rig.addShake(Math.min(0.8, predictor.impact / 20));
    const c = cars.get(me()?.drawn.veh ?? 0);
    if (c) { v1.set(c.drawn.x - Math.sin(c.drawn.yaw) * 2, 0.7, c.drawn.z - Math.cos(c.drawn.yaw) * 2); actors.fx.crash(v1, predictor.impact); audio.play('crash', undefined, Math.min(1, predictor.impact / 14)); }
  }
  predictor.impact = 0;
  audio.cars(engineList);
}

function drawBodies(dt: number) {
  drawnList.length = 0;
  const k = acc / SIM_DT;
  for (const [id, b] of bodies) {
    const d = b.drawn, local = d.local, car = d.veh ? cars.get(d.veh) : null;
    if (local && predictor.foot && !d.veh) {
      const p = predictor.foot, q = prevFoot ?? p, e = predictor.err;
      d.x = q.x + (p.x - q.x) * k + e.x; d.y = q.y + (p.y - q.y) * k + e.y; d.z = q.z + (p.z - q.z) * k + e.z;
      d.vx = p.vx; d.vz = p.vz; d.grounded = p.grounded; d.b = lastB;
    } else net.samplePlayer(id, d);
    if (local) { d.yaw = d.life === 'alive' || d.life === 'downed' ? input.yaw : d.yaw; d.pitch = input.pitch; }
    if (car) { car.actor.seatPosition(d.seat, b.carSeat); d.x = b.carSeat.x; d.y = b.carSeat.y; d.z = b.carSeat.z; }
    const o = b.pose;
    o.x = d.x; o.y = d.y; o.z = d.z; o.yaw = car ? car.drawn.yaw : d.yaw; o.pitch = d.pitch; o.vx = d.vx; o.vz = d.vz; o.grounded = d.grounded; o.life = d.life;
    const still = d.life !== 'alive';
    o.aiming = !still && !!(d.b & BTN.AIM); o.firing = !still && !!(d.b & BTN.FIRE); o.sprinting = !still && !!(d.b & BTN.SPRINT) && Math.hypot(d.vx, d.vz) > 4.8;
    o.interacting = !still && !!(d.b & BTN.INTERACT) && (!local || !!net.you?.prompt); o.reloading = d.reloading; o.weapon = d.weapon; o.hasBag = d.bag > 0; o.seated = !!car;
    b.actor.update(dt, o);
    if (!car && d.grounded && d.life === 'alive') {
      const sp = Math.hypot(d.vx, d.vz); b.walked += sp * dt;
      if (b.walked > (sp > 5.5 ? 1.7 : 1.15)) { b.walked = 0; if (Math.hypot(d.x - focus.x, d.z - focus.z) < 26) audio.play('step', local ? undefined : d, local ? 0.5 : 1); }
    }
    drawnList.push(d);
  }
}

const hud: Partial<HudFrame> = {
  project(x, y, z) { v2.set(x, y, z).project(camera); return v2.z > 1 || v2.z < -1 ? null : { x: (v2.x + 1) / 2 * innerWidth, y: (1 - v2.y) / 2 * innerHeight }; },
};
let last = performance.now(), time = 0, fps = 60, faint = 0;
/** takes the camera over to shoot trailers, see scripts/film.py */
let film: ((c: THREE.PerspectiveCamera, dt: number, time: number) => void) | null = null;
function frame(now: number) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  const dt = Math.min(0.1, Math.max(0.0001, raw)); time += dt;
  fps += (1 / dt - fps) * 0.05;
  if (document.visibilityState === 'visible') adapt(dt, fps);

  input.frame(dt, ui.touch());
  simulate(dt); predictor.settle(dt);
  drawCars(dt); drawBodies(dt);

  const b = me(), round = net.round;
  if (playing && b && round && net.you) {
    const d = b.drawn, car = d.veh ? cars.get(d.veh) : null, aiming = !!(lastB & BTN.AIM) && d.life === 'alive';
    focus.set(d.x, d.y, d.z);
    if (car) rig.inCar({ x: car.drawn.x, y: car.y, z: car.drawn.z, yaw: car.drawn.yaw, vx: car.drawn.vx, vz: car.drawn.vz }, car.drawn.type, input, d.seat === 0, aiming, dt, time);
    else rig.onFoot(d, input, aiming, b.pose.sprinting, d.life !== 'alive', dt, time);
    if (film) { film(camera, dt, time); focus.copy(camera.position); }
    const near = film ? 9 : camera.position.distanceTo(v1.set(d.x, d.y + 1.4, d.z)), op = car ? 1 : Math.max(0, Math.min(1, (near - 0.55) / 0.55));
    if (Math.abs(op - b.opacity) > 0.01) { b.opacity = op; b.actor.setOpacity(op); }
    camera.updateMatrixWorld();
    const speed = car ? Math.hypot(car.drawn.vx, car.drawn.vz) : 0;
    faint += ((d.life === 'alive' ? 0 : 1) - faint) * (1 - Math.exp(-dt * 4));
    pipeline.setFaint(faint); pipeline.setSpeed(Math.max(0, Math.min(1, (speed - 12) / 24)));
    actors.updateProps(dt, time, round, d.team);
    audio.listener(film ? { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]) } : { x: d.x, y: d.y + 1.6, z: d.z, yaw: input.yaw });
    const hot = drawnList.some(o => !o.local && o.b & BTN.FIRE && Math.hypot(o.x - d.x, o.z - d.z) < 45);
    audio.ambience({ alarm: round.alarm, drill: round.drill.placed && !round.vaultOpen, intensity: round.phase !== 'live' ? 0.15 : Math.min(1, 0.25 + (round.alarm ? 0.3 : 0) + (hot ? 0.35 : 0) + (d.bag / BAG_MAX) * 0.15 + (round.time < 60 ? 0.2 : 0)) });
    bloom *= Math.exp(-dt * 7);
    const w = WEAPONS[d.weapon];
    Object.assign(hud, {
      dt, me: d, you: net.you, players: drawnList, vehicles: carList, round, speed: car ? speed * 3.6 : null, vehicleHp: car ? car.pose.hp01 : null,
      spread: (aiming ? w.aimSpread : w.spread) * (1 + bloom) + Math.min(0.02, Math.hypot(d.vx, d.vz) * 0.0015), cameraYaw: input.yaw, aiming, showScores: input.scores, ping: net.ping, fps,
    });
    ui.frame(hud as HudFrame);
  } else {
    rig.menu(time); camera.updateMatrixWorld(); focus.set(0, 0, 12);
    pipeline.setFaint(0); pipeline.setSpeed(0);
  }
  cast.update(dt, playing && net.round !== null);
  actors.update(dt, camera);
  world.update(dt, time, focus, round);
  world.prepass();
  pipeline.render(dt);
}

canvas.addEventListener('click', () => { if (playing && input.enabled && !input.locked) input.lock(); });
if (params.has('auto')) {
  // unattended start for tests: /?auto=Nombre&team=cops
  wantName = params.get('auto') || 'Prueba'; wantTeam = (params.get('team') as Team) || 'auto'; start();
} 
if (import.meta.env.DEV || params.has('auto')) (window as any).__game = { net, input, predictor, renderer, scene, camera, rig, bodies, cars, get fps() { return fps; }, set film(f: typeof film) { film = f; }, audio, pipeline, world, canvas };

await actors.ready;
cast = createCast(actors);
cast.update(0.016, false); actors.update(0.016, camera);
await pipeline.compile();
last = performance.now();
frame(last);
canvas.style.opacity = '1';
ready = true; (window as any).__ready = true;
if (playing) net.join(wantName, wantTeam);
