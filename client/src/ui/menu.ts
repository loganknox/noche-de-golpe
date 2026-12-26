// Title screen, pause and the side sheet with settings and controls.
import type { Settings, UICallbacks } from '../contracts.ts';
import type { Team } from '../../../shared/types.ts';
import { add, el, say } from './dom.ts';
import { icon, type IconId } from './icons.ts';
import { controlsPanel, guestName, loadName, saveName, settingsForm } from './settings.ts';

type Pick = Team | 'auto';
const TEAMS: [Pick, string, IconId, string][] = [
  ['robbers', 'Ladrones', 'mask', 'Abrid la cámara, llenad las bolsas y llevad 400.000\u00a0$ a la guarida.'],
  ['auto', 'Automático', 'swap', 'Entras donde haga falta gente.'],
  ['cops', 'Policía', 'shield', 'Parad el taladro, detened a los ladrones y aguantad siete minutos.'],
];
const LOCKUP = `<span class="l1" aria-hidden="true">Noche de</span><span class="l2" aria-hidden="true"><span class="up">Golpe</span><span class="dn">Golpe</span><i></i></span>`;

export function createMenu(root: HTMLElement, settings: Settings, cb: UICallbacks, isTouch: () => boolean) {
  const menu = add(root, 'main', 'menu'), pause = add(root, 'section', 'menu pause');
  menu.hidden = pause.hidden = true;
  pause.setAttribute('role', 'dialog'); pause.setAttribute('aria-modal', 'true'); pause.setAttribute('aria-label', 'Pausa');

  // ---- title screen
  add(menu, 'h1', 'lockup', LOCKUP).setAttribute('aria-label', 'Noche de Golpe');
  const form = add(menu, 'form', 'join');
  const nameL = add(form, 'label', 'name'); say(nameL, 'span', '', 'Tu nombre');
  const name = add(nameL, 'input');
  Object.assign(name, { type: 'text', maxLength: 14, value: loadName(), placeholder: 'Como te verán los demás', autocomplete: 'nickname', spellcheck: false, enterKeyHint: 'go' });
  const fs = add(form, 'fieldset', 'teams'); say(fs, 'legend', '', 'Bando');
  let pick: Pick = 'auto';
  const brief = el('p', 'brief');
  for (const [id, label, ic] of TEAMS) {
    const l = add(fs, 'label', `team ${id}`), i = add(l, 'input');
    i.type = 'radio'; i.name = 'team'; i.value = id; i.checked = id === pick;
    add(l, 'span', '', icon(ic) + `<b>${label}</b>`);
    i.onchange = () => choose(id);
  }
  form.append(brief);
  const play = add(form, 'button', 'play'); play.type = 'submit';
  const status = add(form, 'p', 'status'); status.setAttribute('role', 'status');
  function choose(id: Pick) { pick = id; form.dataset.team = id; brief.textContent = TEAMS.find(t => t[0] === id)![3]; }
  choose(pick);
  let busy = false;
  const setBusy = (v: boolean) => { busy = v; play.textContent = v ? 'Conectando' : 'Jugar'; play.classList.toggle('busy', v); play.setAttribute('aria-disabled', `${v}`); };
  setBusy(false);
  form.onsubmit = e => {
    e.preventDefault(); if (busy) return;
    const v = name.value.trim().replace(/\s+/g, ' '); saveName(v); (document.activeElement as HTMLElement)?.blur();
    cb.onPlay(v || guestName(), pick);
  };
  const foot = add(menu, 'nav', 'foot');

  // ---- pause
  say(pause, 'h2', 'big', 'Pausa');
  const acts = add(pause, 'div', 'acts');
  const resume = add(acts, 'button', 'play'); resume.textContent = 'Seguir'; resume.onclick = () => { closeSheet(); cb.onResume(); };
  say(pause, 'p', 'brief', 'La partida sigue mientras lees esto.');
  const pfoot = add(pause, 'nav', 'foot');

  // ---- sheet
  const sheet = add(root, 'section', 'sheet'); sheet.hidden = true; sheet.setAttribute('role', 'dialog');
  let opener: HTMLElement | null = null;
  function closeSheet() { if (sheet.hidden) return; sheet.hidden = true; root.classList.remove('sheeted'); opener?.focus({ preventScroll: true }); }
  function openSheet(kind: 'settings' | 'controls', from: HTMLElement) {
    opener = from; sheet.replaceChildren(); sheet.hidden = false; root.classList.add('sheeted');
    const title = kind === 'settings' ? 'Ajustes' : 'Controles', head = add(sheet, 'header');
    sheet.setAttribute('aria-label', title); say(head, 'h2', '', title);
    const x = add(head, 'button', 'ghost'); x.type = 'button'; x.textContent = 'Cerrar'; x.onclick = closeSheet;
    const body = add(sheet, 'div', 'body');
    if (kind === 'settings') settingsForm(body, settings, cb); else controlsPanel(body, isTouch());
    x.focus({ preventScroll: true });
  }
  for (const nav of [foot, pfoot]) for (const [k, t, ic] of [['settings', 'Ajustes', 'gear'], ['controls', 'Controles', 'pad']] as const) {
    const b = add(nav, 'button', 'ghost', icon(ic) + t); b.type = 'button'; b.onclick = () => openSheet(k, b);
  }
  if (import.meta.env.MODE === 'solo') {
    const code = add(foot, 'a', 'ghost', icon('star') + 'Código en GitHub'); code.href = 'https://github.com/loganknox/noche-de-golpe';
  }
  const quit = add(pfoot, 'button', 'ghost', icon('exit') + 'Salir al menú'); quit.type = 'button'; quit.onclick = () => location.reload();
  addEventListener('keydown', e => {
    if (e.code !== 'Escape' || sheet.hidden) return;
    e.preventDefault(); closeSheet();
  });

  return {
    show(text = '') { pause.hidden = true; closeSheet(); setBusy(false); status.textContent = text; if (menu.hidden) menu.hidden = false; if (!isTouch() && !name.value) name.focus({ preventScroll: true }); },
    hide() { menu.hidden = pause.hidden = true; closeSheet(); },
    pause(on: boolean) { pause.hidden = !on; if (on) resume.focus({ preventScroll: true }); else closeSheet(); },
    get open() { return !menu.hidden; },
    get paused() { return !pause.hidden; },
    status(text: string, connecting = false) { status.textContent = text; setBusy(connecting); },
  };
}
