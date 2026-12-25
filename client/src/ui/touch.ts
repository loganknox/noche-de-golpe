// Touch controls: floating stick on the left, look on the right, buttons under the right thumb.
import { WEAPON_ORDER } from '../../../shared/constants.ts';
import { BTN } from '../../../shared/types.ts';
import type { TouchState } from '../contracts.ts';
import { add, clamp, htmler, shower, toggler } from './dom.ts';
import type { Frame } from './hud.ts';
import { icon, type IconId } from './icons.ts';
import { PROMPT } from './objective.ts';

const REACH = 58, RUN = 0.96;
type Mode = 'foot' | 'drive' | 'ride';

export function createTouch(root: HTMLElement) {
  const layer = add(root, 'div', 'touch'), base = add(layer, 'div', 'stick'), knob = add(base, 'i');
  layer.hidden = true;
  const showBase = toggler(base, 'on'), showRun = toggler(base, 'run');
  const out: TouchState = { mx: 0, mz: 0, lookX: 0, lookY: 0, buttons: 0 };
  let held = 0, tapped = 0, aim = false, mx = 0, mz = 0, lx = 0, ly = 0, weapon = 0, gas = 0, mode: Mode = 'foot';
  let stick: { id: number; x: number; y: number } | null = null;
  const looks = new Map<number, { x: number; y: number }>();

  /** drag = the thumb keeps turning the camera while the button is held */
  function button(cls: string, ic: IconId, label: string, down: () => void, up: () => void = () => {}, drag = false) {
    const b = add(layer, 'button', `tb ${cls}`, icon(ic)); b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', label);
    const on = toggler(b, 'down'); let id = -1;
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); if (id >= 0) return;
      id = e.pointerId; try { b.setPointerCapture(id); } catch { /* synthetic pointers in tests */ }
      on(true); down(); if (drag) looks.set(id, { x: e.clientX, y: e.clientY });
    });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; looks.delete(id); id = -1; on(false); up(); };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('lostpointercapture', end);
    b.addEventListener('pointermove', e => { if (drag) turn(e); });
    return { el: b, show: shower(b), icon: htmler(b), release: () => { id = -1; on(false); } };
  }
  const hold = (bit: number) => [() => { held |= bit; tapped |= bit; }, () => { held &= ~bit; }] as const;
  const B = {
    fire: button('fire', 'bullet', 'Disparar', ...hold(BTN.FIRE), true),
    aim: button('aim', 'aim', 'Apuntar', () => { aim = !aim; }, undefined, true),
    jump: button('jump', 'jump', 'Saltar', ...hold(BTN.JUMP)),
    reload: button('reload', 'reload', 'Recargar', ...hold(BTN.RELOAD)),
    use: button('use', 'hand', 'Usar', ...hold(BTN.INTERACT)),
    car: button('car', 'car', 'Subir o bajar del coche', ...hold(BTN.ENTER)),
    gas: button('gas', 'up', 'Acelerar', () => { gas |= 1; }, () => { gas &= ~1; }),
    back: button('back', 'up', 'Frenar y marcha atrás', () => { gas |= 2; }, () => { gas &= ~2; }),
    hand: button('hand', 'brake', 'Freno de mano', ...hold(BTN.JUMP)),
    horn: button('horn', 'horn', 'Claxon', ...hold(BTN.HORN)),
  };
  const aimOn = toggler(B.aim.el, 'latched');

  function turn(e: PointerEvent) {
    const l = looks.get(e.pointerId); if (!l) return;
    lx += e.clientX - l.x; ly += e.clientY - l.y; l.x = e.clientX; l.y = e.clientY;
  }
  layer.addEventListener('pointerdown', e => {
    if (e.target !== layer) return;
    e.preventDefault(); try { layer.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    if (e.clientX < innerWidth * 0.45 && !stick) {
      stick = { id: e.pointerId, x: clamp(e.clientX, REACH + 14, innerWidth), y: clamp(e.clientY, REACH + 14, innerHeight - REACH - 14) };
      base.style.transform = `translate(${stick.x}px,${stick.y}px)`; showBase(true); push(e);
    } else looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  function push(e: PointerEvent) {
    let dx = (e.clientX - stick!.x) / REACH, dy = (e.clientY - stick!.y) / REACH; const d = Math.hypot(dx, dy);
    if (d > 1) { dx /= d; dy /= d; }
    knob.style.transform = `translate(${dx * REACH}px,${dy * REACH}px)`;
    const len = Math.min(1, d), k = len < 0.14 ? 0 : (len - 0.14) / 0.86 / len; // dead zone without a jump
    mx = dx * k; mz = -dy * k; showRun(mode === 'foot' && d > RUN && mz > 0.3);
  }
  layer.addEventListener('pointermove', e => { if (stick?.id === e.pointerId) push(e); else turn(e); });
  const lift = (e: PointerEvent) => {
    looks.delete(e.pointerId); if (stick?.id !== e.pointerId) return;
    stick = null; mx = mz = 0; showBase(false); showRun(false); knob.style.transform = '';
  };
  layer.addEventListener('pointerup', lift); layer.addEventListener('pointercancel', lift);
  layer.addEventListener('contextmenu', e => e.preventDefault());

  function clear() { held = tapped = gas = 0; aim = false; stick = null; looks.clear(); mx = mz = lx = ly = 0; showBase(false); showRun(false); Object.values(B).forEach(b => b.release()); }

  return {
    layer, clear,
    nextWeapon() { tapped |= [BTN.SLOT1, BTN.SLOT2, BTN.SLOT3][(weapon + 1) % 3]; },
    dropBag() { tapped |= BTN.DROP; },
    enable(on: boolean) { if (layer.hidden === !on) return; layer.hidden = !on; clear(); },
    frame(f: Frame) {
      const { me, you } = f, alive = me.life === 'alive' && f.round.phase !== 'end', id = you.prompt?.id;
      const m: Mode = !me.veh ? 'foot' : me.seat === 0 ? 'drive' : 'ride';
      if (m !== mode) { mode = m; clear(); }
      weapon = WEAPON_ORDER.indexOf(me.weapon);
      const gun = alive && mode !== 'drive', walk = alive && mode === 'foot', drive = alive && mode === 'drive';
      if (!gun) aim = false; aimOn(aim);
      B.fire.show(gun); B.aim.show(gun); B.reload.show(gun); B.jump.show(walk);
      B.gas.show(drive); B.back.show(drive); B.hand.show(drive); B.horn.show(drive);
      const use = alive && !!id && id !== 'enter' && id !== 'exit';
      B.use.show(use); if (use) B.use.icon(icon(PROMPT[id!].icon));
      B.car.show(alive && (mode !== 'foot' || id === 'enter')); B.car.icon(icon(mode === 'foot' ? 'car' : 'exit'));
      if (!use) held &= ~BTN.INTERACT;
    },
    read(): TouchState {
      out.mx = mx; out.mz = mode === 'drive' ? (gas & 1 ? 1 : 0) - (gas & 2 ? 1 : 0) : mz;
      out.lookX = lx; out.lookY = ly; lx = ly = 0;
      out.buttons = held | tapped | (aim ? BTN.AIM : 0) | (mode === 'foot' && mz > 0.3 && Math.hypot(mx, mz) > 0.95 ? BTN.SPRINT : 0);
      tapped = 0; return out;
    },
  };
}
