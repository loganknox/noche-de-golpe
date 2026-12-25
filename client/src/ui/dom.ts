// Tiny DOM layer: every setter remembers the last value, so an unchanged HUD costs no style or layout work.
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
export function add<K extends keyof HTMLElementTagNameMap>(parent: Element, tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = el(tag, cls, html); parent.append(e); return e;
}
export const say = (parent: Element, tag: keyof HTMLElementTagNameMap, cls: string, text: string) => { const e = add(parent, tag, cls); e.textContent = text; return e; };

export const texter = (e: Element) => { let last = ''; return (v: string) => { if (v !== last) e.textContent = last = v; }; };
export const htmler = (e: Element) => { let last = ''; return (v: string) => { if (v !== last) e.innerHTML = last = v; }; };
export const toggler = (e: Element, cls: string) => { let last: boolean | null = null; return (v: boolean) => { if (v !== last) e.classList.toggle(cls, last = v); }; };
export const styler = (e: HTMLElement | SVGElement, prop: string) => { let last = ''; return (v: string) => { if (v !== last) e.style.setProperty(prop, last = v); }; };
/** shows or hides with [hidden]; returns true when it just changed */
export const shower = (e: HTMLElement) => { let last: boolean | null = null; return (v: boolean) => { if (v === last) return false; e.hidden = !(last = v); return true; }; };

export const money = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+$)/g, '.') + '\u00a0$';
export const clock = (s: number) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
