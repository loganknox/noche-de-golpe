import { installFont } from '../../client/src/ui/font.ts';
installFont();
const css = `:root{--ink:#090d15;--paper:#f3ecdc;--rob:#ffb02e;--cop:#5c9dff}*{margin:0;box-sizing:border-box}html,body{background:transparent;width:1920px;height:1080px;overflow:hidden}
body{color:var(--paper);text-transform:uppercase}.t{position:absolute;display:none;white-space:nowrap;line-height:.86}.w{display:inline-block;position:relative;transform-origin:0 60%}
.low,.rob,.cop{left:120px;bottom:168px;font-size:190px}.w{padding:.21em .16em .13em;margin-right:.1em}
.right{left:auto;right:100px}
.low .w,.vs .w:nth-child(2){background:var(--ink)}.low .w:last-child{background:var(--paper);color:var(--ink)}.rob .w,.cop .w{background:var(--ink)}.rob .w:last-child{background:var(--rob);color:var(--ink)}.cop .w:last-child{background:var(--cop);color:var(--ink)}
.w{clip-path:polygon(.14em 0,100% 0,100% calc(100% - .14em),calc(100% - .14em) 100%,0 100%,0 .14em)}
.vs,.big{inset:0;display:none;flex-direction:column;align-items:center;justify-content:center}.vs{font-size:230px}.vs .w{margin:0 0 .06em}.vs .w:nth-child(1){background:var(--rob);color:var(--ink)}.vs .w:nth-child(2){font-size:.42em}.vs .w:nth-child(3){background:var(--cop);color:var(--ink)}
.big{font-size:330px}.big .w{position:absolute;margin:0;background:var(--ink)}.big .w:nth-child(2){background:var(--rob);color:var(--ink)}.big .w:nth-child(3){background:var(--paper);color:var(--ink)}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(9,13,21,.05),rgba(9,13,21,.62) 48%,rgba(9,13,21,.92))}
.logo{inset:0}.lk{position:absolute;left:50%;top:52%;font-size:400px;line-height:.8;width:max-content}.l1{display:block;font-size:.335em;line-height:1;margin:0 0 .22em .02em;letter-spacing:.035em}.l2{display:block;position:relative;letter-spacing:-.012em}
.up,.dn{display:block}.up{clip-path:polygon(-10% -20%,110% -20%,110% 32%,-10% 66%)}.dn{position:absolute;inset:0;clip-path:polygon(-10% 69%,110% 35%,110% 120%,-10% 120%)}
.lk i{position:absolute;left:-.12em;top:66.5%;width:122%;height:.024em;transform-origin:0 50%;background:linear-gradient(90deg,var(--rob) 50%,var(--cop) 50%)}
.sub{position:absolute;left:0;right:0;bottom:92px;text-align:center;font-size:58px;letter-spacing:.05em}.sub b{font-weight:400;color:var(--rob)}`;
const W = window as any, B = 60 / 128, T: [number, number, string, [string, number][]][] = W.TITLES;
document.head.appendChild(document.createElement('style')).textContent = css;
const els = T.map(([, , c, ws]) => { const e = document.body.appendChild(document.createElement('div')); e.className = 't ' + c;
  if (c === 'logo') e.innerHTML = '<div class="shade"></div><div class="lk"><span class="l1">Noche de</span><span class="l2"><span class="up">Golpe</span><span class="dn">Golpe</span><i></i></span></div><div class="sub"><b>Prototipo jugable</b> · Directo en tu navegador</div>';
  else for (const [w] of ws) { const s = e.appendChild(document.createElement('span')); s.className = 'w'; s.textContent = w; }
  return e; });
const out = (k: number) => 1 - (1 - Math.max(0, Math.min(1, k))) ** 4, clamp = (v: number) => Math.max(0, Math.min(1, v));
const back = (k: number) => { k = clamp(k) - 1; return 1 + 2.7 * k * k * k + 1.7 * k * k; };
W.family = document.fonts.size ? [...document.fonts][0].family : ''; document.body.style.fontFamily = W.family;
/** Draws the lettering for one moment of the trailer. */
W.at = (t: number) => { const b = t / B; T.forEach(([a, n, c, ws], i) => { const e = els[i], on = b >= a && b < a + n; e.style.display = on ? (c === 'vs' || c === 'big' ? 'flex' : 'block') : 'none'; if (!on) return;
  const left = (a + n - b) * B, bye = clamp(left / .11);
  if (c === 'logo') { const s = (b - a) * B, q = (x: string) => e.querySelector(x) as HTMLElement; q('.shade').style.opacity = `${out(s / .5)}`;
    const z = 1 + .9 * (1 - out(s / .28)) + s * .006, j = s < .4 ? Math.sin(s * 160) * 16 * (1 - s / .4) : 0; q('.lk').style.transform = `translate(calc(-50% + ${j}px), calc(-56% + ${-j * .6}px)) scale(${z})`; q('.lk').style.opacity = `${clamp(s / .05)}`;
    const cut = out((s - .94) / .22), k = back((s - 1.0) / .4); q('.lk i').style.transform = `rotate(-6.2deg) scaleX(${cut})`; q('.dn').style.transform = `translate(${.055 * k}em, ${.035 * k}em)`;
    const sb = out((s - 1.9) / .5); q('.sub').style.opacity = `${sb}`; q('.sub').style.transform = `translateY(${30 * (1 - sb)}px)`; return; }
  ws.forEach(([, at], j) => { const w = e.children[j] as HTMLElement, s = (b - a - at) * B, next = c === 'big' && j < ws.length - 1 && b - a >= ws[j + 1][1]; w.style.visibility = s >= 0 && !next ? 'visible' : 'hidden';
    const k = back(s / .16), side = c === 'vs' ? (j === 0 ? -1 : j === 2 ? 1 : 0) : 0; w.style.opacity = `${Math.min(clamp(s / .04), bye)}`;
    w.style.transform = side ? `translateX(${side * 900 * (1 - out(s / .26)) + side * s * 14 + side * 500 * (1 - bye)}px)` : `scale(${(c === 'big' ? 1.6 : 1.35) - (c === 'big' ? .6 : .35) * k + s * .012}) translateX(${-60 * (1 - bye)}px)`; }); }); };
