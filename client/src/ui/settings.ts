import type { Quality, Settings, UICallbacks } from '../contracts.ts';
import { add, say } from './dom.ts';

const KEY = 'ndg.settings', NAME = 'ndg.name';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode: keep it for this visit only */ } };

export const loadName = () => read(NAME) ?? '';
export const saveName = (v: string) => write(NAME, v);

let guest = '';
/** One name per tab: another one after a reload would count as a new player. */
export function guestName() {
  try { guest ||= sessionStorage.getItem('ndg.guest') ?? ''; } catch { /* private mode */ }
  guest ||= `Invitado ${10 + Math.floor(Math.random() * 90)}`;
  try { sessionStorage.setItem('ndg.guest', guest); } catch { /* private mode: kept until the next reload */ }
  return guest;
}

export function loadSettings(): Settings {
  const phone = matchMedia('(pointer: coarse)').matches;
  const s: Settings = { quality: phone ? 'low' : 'high', sensitivity: 1, volume: 0.7, invertY: false };
  try {
    const o = JSON.parse(read(KEY) ?? '{}') as Partial<Settings>;
    if (o.quality === 'low' || o.quality === 'medium' || o.quality === 'high') s.quality = o.quality;
    if (Number.isFinite(o.sensitivity)) s.sensitivity = Math.min(3, Math.max(0.2, o.sensitivity!));
    if (Number.isFinite(o.volume)) s.volume = Math.min(1, Math.max(0, o.volume!));
    if (typeof o.invertY === 'boolean') s.invertY = o.invertY;
  } catch { /* damaged data: defaults */ }
  return s;
}

export function settingsForm(parent: Element, s: Settings, cb: UICallbacks) {
  const box = add(parent, 'div', 'form');
  const changed = () => { write(KEY, JSON.stringify(s)); cb.onSettings({ ...s }); };

  const fs = add(box, 'fieldset', 'field');
  say(fs, 'legend', '', 'Calidad gráfica');
  const seg = add(fs, 'div', 'segs');
  for (const [v, t] of [['low', 'Baja'], ['medium', 'Media'], ['high', 'Alta']] as [Quality, string][]) {
    const l = add(seg, 'label', 'seg'), i = add(l, 'input');
    i.type = 'radio'; i.name = 'quality'; i.value = v; i.checked = s.quality === v;
    say(l, 'span', '', t);
    i.onchange = () => { s.quality = v; changed(); };
  }
  const range = (label: string, min: number, max: number, step: number, get: () => number, show: (v: number) => string, set: (v: number) => void) => {
    const l = add(box, 'label', 'field'), head = add(l, 'span', 'row');
    say(head, 'span', '', label);
    const out = say(head, 'output', '', show(get())), i = add(l, 'input');
    i.type = 'range'; i.min = `${min}`; i.max = `${max}`; i.step = `${step}`; i.value = `${get()}`;
    const paint = () => { i.style.setProperty('--p', `${((get() - min) / (max - min)) * 100}%`); out.textContent = show(get()); };
    let before = get(); i.onpointerdown = () => { before = get(); }; // the browser took the drag as a scroll: undo it
    i.onpointercancel = () => { set(before); i.value = `${before}`; paint(); changed(); };
    paint(); i.oninput = () => { set(+i.value); paint(); changed(); };
  };
  range('Sensibilidad al mirar', 0.2, 3, 0.05, () => s.sensitivity, v => v.toFixed(2).replace('.', ','), v => { s.sensitivity = v; });
  range('Volumen', 0, 1, 0.01, () => s.volume, v => `${Math.round(v * 100)} %`, v => { s.volume = v; });
  const inv = add(box, 'label', 'field check'), i = add(inv, 'input');
  i.type = 'checkbox'; i.checked = s.invertY; i.onchange = () => { s.invertY = i.checked; changed(); };
  say(inv, 'span', '', 'Invertir la mirada vertical');
}

const FOOT: [string[], string][] = [
  [['W', 'A', 'S', 'D'], 'Moverte'], [['Mayús'], 'Correr'], [['Espacio'], 'Saltar'], [['Clic'], 'Disparar'], [['Clic dcho.'], 'Apuntar'],
  [['R'], 'Recargar'], [['1', '2', '3'], 'Cambiar de arma'], [['E'], 'Usar, mantén pulsado'], [['G'], 'Soltar la bolsa'], [['F'], 'Subir y bajar del coche'], [['Tab'], 'Marcador'],
];
const CAR: [string[], string][] = [[['W', 'S'], 'Acelerar y frenar'], [['A', 'D'], 'Girar'], [['Espacio'], 'Freno de mano'], [['H'], 'Claxon']];
const TOUCH: [string[], string][] = [
  [['Pulgar izquierdo'], 'Moverte. Empuja hasta el borde para correr'], [['Pulgar derecho'], 'Mirar, también mientras disparas'],
  [['Mano'], 'Usar, mantén pulsado'], [['Coche'], 'Subir y bajar'], [['Arma, arriba'], 'Cambiar de arma'], [['Dinero y tiempo'], 'Ver el marcador'], [['Tu bolsa'], 'Tócala para soltarla'],
];
export function controlsPanel(parent: Element, touch: boolean) {
  const list = (title: string, rows: [string[], string][]) => {
    say(parent, 'h3', '', title);
    const dl = add(parent, 'dl', touch ? 'keys words' : 'keys');
    for (const [k, t] of rows) { const dt = add(dl, 'dt'); k.forEach(x => say(dt, 'kbd', '', x)); say(dl, 'dd', '', t); }
  };
  if (touch) list('En pantalla', TOUCH); else { list('A pie', FOOT); list('Al volante', CAR); }
}
