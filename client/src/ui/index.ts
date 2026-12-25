// Menus, HUD and touch controls. Everything on top of the canvas lives here.
import type { HudFrame, UI, UICallbacks } from '../contracts.ts';
import { add, say, shower } from './dom.ts';
import { createCards, createFeed } from './feed.ts';
import { installFont } from './font.ts';
import { createHud, type Frame } from './hud.ts';
import { icon } from './icons.ts';
import { createMarkers } from './markers.ts';
import { createMenu } from './menu.ts';
import { createMinimap } from './minimap.ts';
import { loadSettings } from './settings.ts';
import { createTouch } from './touch.ts';
import './base.css';
import './hud.css';
import './touch.css';

export function createUI(root: HTMLElement, cb: UICallbacks): UI {
  installFont();
  root.classList.add('ui');
  const settings = loadSettings();
  let touching = matchMedia('(pointer: coarse)').matches, inGame = false, joining = false, drawn = false, scoresPinned = false;
  const isTouch = () => touching;

  const hudBox = add(root, 'div', 'hud'); hudBox.hidden = true;
  const marks = createMarkers(hudBox, isTouch), touch = createTouch(hudBox), hud = createHud(hudBox), map = createMinimap(hudBox), feed = createFeed(hudBox), cards = createCards(hudBox, feed);
  const pauseBtn = add(hudBox, 'button', 'pausebtn', icon('pause')); pauseBtn.type = 'button'; pauseBtn.setAttribute('aria-label', 'Pausa');
  const loading = add(root, 'div', 'loading'); say(loading, 'p', '', 'Entrando en la ciudad'); add(loading, 'i');
  const lost = add(root, 'div', 'lost', icon('brake')); lost.setAttribute('role', 'alert'); say(lost, 'span', '', 'Conexión perdida. Reconectando');
  const showLoading = shower(loading), showLost = shower(lost); showLoading(false); showLost(false);
  const menu = createMenu(root, settings, cb, isTouch);

  // ---- portrait hint, once per visit
  const spin = add(root, 'div', 'spin', '<svg viewBox="0 0 64 64" aria-hidden="true"><g><path d="M26 6H45V52L39 58H19V13Z"/><path d="M28 50H36"/></g></svg>');
  say(spin, 'h2', '', 'Gira el móvil'); say(spin, 'p', '', 'En horizontal ves más ciudad y los botones quedan bajo los pulgares.');
  const keep = add(spin, 'button', 'play'); keep.type = 'button'; keep.textContent = 'Seguir en vertical'; keep.onclick = () => root.classList.add('upright');

  const applyMode = () => {
    root.classList.toggle('touching', touching);
    touch.enable(touching && inGame && !menu.paused);
  };
  // a laptop with a touch screen switches to whichever the player uses
  addEventListener('pointerdown', e => {
    const t = e.pointerType === 'touch' ? true : e.pointerType === 'mouse' ? matchMedia('(pointer: coarse)').matches : touching;
    if (t !== touching) { touching = t; applyMode(); }
  }, true);
  const showPause = (on: boolean) => { if (!inGame && on) return; menu.pause(on); hudBox.classList.toggle('dimmed', on); applyMode(); };
  pauseBtn.onclick = () => showPause(true);
  hud.arms.onclick = () => { if (touching) touch.nextWeapon(); };
  hud.bag.onclick = () => { if (touching) touch.dropBag(); };
  hud.strip.onclick = () => { if (touching) scoresPinned = !scoresPinned; };

  const ui: UI = {
    settings,
    showMenu(status) { inGame = false; joining = false; hudBox.hidden = true; showLoading(false); showLost(false); hudBox.classList.remove('dimmed'); menu.show(status); applyMode(); },
    showGame() { inGame = true; joining = true; drawn = false; scoresPinned = false; menu.hide(); feed.clear(); hudBox.classList.remove('dimmed'); hudBox.hidden = true; showLoading(true); applyMode(); },
    showPause,
    get paused() { return menu.paused; },
    setConnection(s) {
      if (s === 'full') {
        const text = 'El servidor está lleno. Entrarás en cuanto quede un hueco.';
        if (menu.open) { menu.status(text); joining = true; return; } // it asks again every few seconds: leave open sheets alone
        ui.showMenu(text); joining = true; if (document.pointerLockElement) document.exitPointerLock();
        return;
      }
      if (s === 'ok') { showLost(false); if (!inGame && joining) ui.showGame(); else if (menu.open) menu.status(''); return; }
      if (inGame) { if (s === 'lost') { showLost(true); showLoading(false); } } else menu.status(s === 'lost' ? 'Sin conexión con el servidor. Reintentando' : 'Conectando con la ciudad', joining && s === 'connecting');
    },
    frame(f: HudFrame) {
      if (!inGame) return;
      if (!drawn) { drawn = true; hudBox.hidden = false; showLoading(false); }
      hudBox.dataset.team = f.me.team;
      hud.frame(f as Frame); marks.frame(f as Frame); map.frame(f as Frame); cards.frame(f as Frame, scoresPinned);
      if (touching) touch.frame(f as Frame);
    },
    event: (e, info) => { if (inGame) feed.event(e, info); },
    hitMarker: hud.hit,
    damageFrom: hud.hurt,
    touch: () => (touching ? touch.read() : null),
  };
  applyMode();
  return ui;
}
