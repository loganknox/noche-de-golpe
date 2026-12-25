// Edge-anchored HUD: round header, health, bag, weapon, dashboard, prompt, crosshair.
import { BAG_MAX, ROUND, VEHICLES, WEAPONS, WEAPON_ORDER } from '../../../shared/constants.ts';
import type { VehicleType, WeaponId } from '../../../shared/types.ts';
import type { HudFrame } from '../contracts.ts';
import { add, calm, clamp, clock, htmler, money, say, shower, styler, texter, toggler } from './dom.ts';
import { carIcon, icon, weaponIcon } from './icons.ts';
import { PROMPT, objective } from './objective.ts';

/** core may add the cars; the shared contract does not carry them, so everything here works without */
export interface CarDot { id: number; x: number; z: number; yaw: number; type: VehicleType }
export type Frame = HudFrame & { vehicles?: CarDot[] };

const scaleX = (v: number) => `scaleX(${clamp(v, 0, 1).toFixed(3)})`;

export function createHud(root: HTMLElement) {
  // ---- round header
  const top = add(root, 'div', 'top');
  const strip = add(top, 'button', 'strip'); strip.type = 'button'; strip.tabIndex = -1; strip.setAttribute('aria-label', 'Marcador');
  const time = add(strip, 'span', 'clock'), goal = add(strip, 'span', 'goal');
  const amount = add(goal, 'span', 'amount'), got = add(amount, 'b'), of = add(amount, 'span');
  const bar = add(goal, 'span', 'bar'), fill = add(bar, 'i');
  for (let i = 1; i < ROUND.goal / BAG_MAX; i++) add(bar, 'em').style.left = `${(i * BAG_MAX / ROUND.goal) * 100}%`;
  const task = add(top, 'div', 'task'), taskIcon = add(task, 'span', 'ti'), taskText = add(task, 'span', 'tt'), taskPct = add(task, 'b'), taskBar = add(task, 'i');
  task.setAttribute('role', 'status');
  const setTime = texter(time), setGot = texter(got), setOf = texter(of), setFill = styler(fill, 'transform');
  const setHurry = toggler(time, 'hurry'), setTask = texter(taskText), setTaskIcon = htmler(taskIcon), setTaskPct = texter(taskPct), setTaskBar = styler(taskBar, 'transform'), setUrgent = toggler(task, 'urgent');
  const showPct = shower(taskPct), showTask = shower(task);

  // ---- health and bag
  const vital = add(root, 'div', 'vital', icon('heart')), hpNum = add(vital, 'b'), hpBar = add(vital, 'span', 'bar'), hpGhost = add(hpBar, 'u'), hpFill = add(hpBar, 'i');
  const setHp = texter(hpNum), setHpFill = styler(hpFill, 'transform'), setHpGhost = styler(hpGhost, 'transform'), setLow = toggler(vital, 'low');
  const bag = add(root, 'div', 'bag', icon('bag')), bagNum = add(bag, 'b'), bagNote = add(bag, 'span'), bagFill = add(bag, 'i');
  const showBag = shower(bag), setBag = texter(bagNum), setBagNote = texter(bagNote), setBagFill = styler(bagFill, 'transform');

  // ---- weapon
  const arms = add(root, 'div', 'arms'), gun = add(arms, 'div', 'gun'), ammo = add(arms, 'div', 'ammo');
  const mag = add(ammo, 'b'), spare = add(ammo, 'span'), note = add(arms, 'div', 'note'), slots = add(arms, 'div', 'slots');
  const reload = add(gun, 'i', 'reload');
  const slotEls = WEAPON_ORDER.map((w, i) => { const s = add(slots, 'span', 'slot', weaponIcon(w)); say(s, 'kbd', '', `${i + 1}`); return toggler(s, 'on'); });
  const showArms = shower(arms), setMag = texter(mag), setSpare = texter(spare), setNote = texter(note), setEmpty = toggler(arms, 'dry'), setWeapon = htmler(add(gun, 'span'));
  let reloadAnim: Animation | null = null;

  // ---- dashboard
  const dash = add(root, 'div', 'dash'), speed = add(dash, 'b'); say(dash, 'span', 'unit', 'km/h');
  const rev = add(dash, 'span', 'rev'), revFill = add(rev, 'i'), car = add(dash, 'div', 'carhp'), carPic = add(car, 'span'), carBar = add(car, 'span', 'bar'), carFill = add(carBar, 'i');
  const showDash = shower(dash), setSpeed = texter(speed), setRev = styler(revFill, 'clip-path'), setCarHp = styler(carFill, 'transform'), setCarLow = toggler(car, 'low'), setCarPic = htmler(carPic), setSolo = toggler(dash, 'solo');

  // ---- prompt
  const prompt = add(root, 'div', 'prompt'), key = add(prompt, 'span', 'key', '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 3H45V36L36 45H3V12Z"/><path class="run" pathLength="1" d="M12 3H45V36L36 45H3V12Z"/></svg>'), cap = add(key, 'b'), setKeyIcon = htmler(add(key, 'span', 'ki'));
  const pText = add(prompt, 'span', 'pt'), pHow = add(prompt, 'span', 'how');
  const run = key.querySelector<SVGElement>('.run')!;
  const showPrompt = shower(prompt), setCap = texter(cap), setPText = texter(pText), setHow = texter(pHow), setRun = styler(run, 'stroke-dashoffset'), setQuiet = toggler(prompt, 'quiet');

  // ---- crosshair
  const cross = add(root, 'div', 'cross'), arms4 = [0, 1, 2, 3].map(() => add(cross, 'i')), ringEl = add(cross, 'u'), hit = add(cross, 'span', 'hit', '<i></i><i></i><i></i><i></i>');
  add(cross, 'em');
  const showCross = shower(cross), setAim = toggler(cross, 'aiming'), setScatter = toggler(cross, 'scatter'), armSet = arms4.map(a => styler(a, 'transform')), setRing = styler(ringEl, 'transform');
  const hurtBox = add(root, 'div', 'hurts'), hurts = [0, 1, 2, 3].map(() => add(hurtBox, 'i', '', '<svg viewBox="0 0 120 26" aria-hidden="true"><path d="M4 26 14 9Q60-7 106 9L116 26Q60 8 4 26Z"/></svg>'));
  let nextHurt = 0, gap = 8;

  let shownHp = 100, lastWeapon: WeaponId | '' = '', wasReloading = false;

  return {
    strip, arms, bag,
    frame(f: Frame) {
      const { me, you, round } = f, robber = me.team === 'robbers';
      // header
      setTime(round.phase === 'prep' ? `${Math.max(1, Math.ceil(round.time))}` : round.phase === 'end' ? '0:00' : clock(round.time));
      setHurry(round.phase === 'live' && round.time <= 60);
      setGot(money(round.delivered)); setOf(`de ${money(round.goal)}`); setFill(scaleX(round.delivered / round.goal));
      showTask(round.phase !== 'end');
      const o = objective(round, me, f.players);
      setTaskIcon(icon(o.icon)); setTask(o.text); setUrgent(o.urgent);
      showPct(o.progress !== null); setTaskPct(o.progress === null ? '' : `${Math.floor(o.progress * 100)} %`); setTaskBar(scaleX(o.progress ?? 0));

      // health; the pale ghost bar shows what the last hit took
      const hp = me.life === 'alive' ? Math.max(0, Math.round(me.hp)) : 0;
      shownHp = hp > shownHp ? hp : Math.max(hp, shownHp - f.dt * 70);
      setHp(`${hp}`); setHpFill(scaleX(hp / 100)); setHpGhost(scaleX(shownHp / 100)); setLow(hp <= 30);
      showBag(me.bag > 0);
      if (me.bag > 0) { setBag(money(me.bag)); setBagNote(me.bag >= BAG_MAX ? 'Bolsa llena' : ''); setBagFill(scaleX(me.bag / BAG_MAX)); }

      // weapon, hidden for the driver
      const alive = me.life === 'alive', driver = me.veh > 0 && me.seat === 0;
      const def = WEAPONS[me.weapon], left = you.ammo[me.weapon], rest = you.reserve[me.weapon];
      showArms(alive && !driver);
      if (me.weapon !== lastWeapon) { lastWeapon = me.weapon; setWeapon(weaponIcon(me.weapon)); WEAPON_ORDER.forEach((w, i) => slotEls[i](w === me.weapon)); }
      setMag(`${left}`); setSpare(`${rest}`);
      const dry = left <= Math.ceil(def.mag * 0.25);
      setEmpty(dry && !me.reloading);
      setNote(me.reloading ? 'Recargando' : !dry ? '' : rest === 0 ? 'Sin munición de reserva' : left === 0 ? 'Recarga' : '');
      if (me.reloading !== wasReloading) {
        wasReloading = me.reloading; reloadAnim?.cancel(); reloadAnim = null;
        if (me.reloading) reloadAnim = reload.animate([{ transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1 }], { duration: def.reload * 1000, easing: 'linear' });
      }

      // dashboard
      showDash(f.speed !== null); setSolo(driver);
      if (f.speed !== null) {
        const type = f.vehicles?.find(v => v.id === me.veh)?.type ?? (robber ? 'sedan' : 'police');
        setSpeed(`${Math.round(f.speed)}`); setRev(`inset(0 ${(100 - clamp(f.speed / (VEHICLES.sport.max * 3.6), 0, 1) * 100).toFixed(1)}% 0 0)`);
        const v = f.vehicleHp ?? 1; setCarPic(carIcon(type)); setCarHp(scaleX(v)); setCarLow(v < 0.35);
      }

      // prompt
      const p = you.prompt && alive ? PROMPT[you.prompt.id] : null;
      showPrompt(!!p);
      if (p && you.prompt) { setPText(p.text); setCap(p.key); setKeyIcon(icon(p.icon)); setHow(p.hold ? 'Mantén' : 'Pulsa'); setRun(`${(1 - clamp(you.prompt.progress, 0, 1)).toFixed(3)}`); setQuiet(you.prompt.id === 'exit'); }

      // crosshair: the gap is the real cone at the current field of view
      showCross(alive && !driver && round.phase !== 'end');
      const fov = (f.aiming ? 49 : 66) * Math.PI / 360, want = 3 + Math.tan(f.spread) / Math.tan(fov) * innerHeight / 2;
      gap += (want - gap) * Math.min(1, f.dt * 22);
      const g = Math.round(gap * 2) / 2, scatter = def.pellets > 1;
      setAim(f.aiming); setScatter(scatter);
      if (scatter) setRing(`scale(${(g / 50).toFixed(3)})`);
      else { armSet[0](`translate(0,${-g}px)`); armSet[1](`translate(0,${g}px)`); armSet[2](`translate(${-g}px,0)`); armSet[3](`translate(${g}px,0)`); }
    },
    hit(kill: boolean) {
      hit.classList.toggle('kill', kill);
      hit.animate([{ opacity: 1, transform: `scale(${kill ? 1.5 : 1.25})` }, { opacity: 1, transform: 'scale(1)', offset: 0.35 }, { opacity: 0, transform: 'scale(1)' }], { duration: kill ? 520 : 240, easing: 'ease-out' });
    },
    hurt(angle: number) {
      const h = hurts[nextHurt = (nextHurt + 1) % hurts.length], at = `rotate(${angle.toFixed(3)}rad)`;
      h.animate([{ opacity: 1, transform: at }, { opacity: 0.9, transform: at, offset: 0.4 }, { opacity: 0, transform: at }], { duration: 1100 });
      if (!calm()) vital.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 160 });
    },
  };
}
export type Hud = ReturnType<typeof createHud>;
