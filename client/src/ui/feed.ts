// Kill feed, headline banners, respawn overlay, briefing, scoreboard and end card.
import type { GameEvent, Team } from '../../../shared/types.ts';
import type { PhaseInfo } from '../core/drawn.ts';
import { add, el, money, say, shower, texter } from './dom.ts';
import type { Frame } from './hud.ts';
import { icon, weaponIcon, type IconId } from './icons.ts';

const other = (t: Team): Team => (t === 'robbers' ? 'cops' : 'robbers');
const REASON = {
  downed: ['Has caído', 'Un compañero puede levantarte. Si llega antes la policía, te detiene.'],
  jailed: ['Detenido', 'Sales del calabozo en'],
  dead: ['Fuera de combate', 'Vuelves en'],
} as const;

export function createFeed(root: HTMLElement) {
  const feed = add(root, 'ol', 'feed'), banner = add(root, 'div', 'banner'); banner.setAttribute('role', 'status');
  let bannerAnim: Animation | null = null;

  const line = (mine: boolean, ...parts: (Node | string)[]) => {
    const li = el('li', mine ? 'mine' : ''); li.append(...parts); feed.prepend(li);
    while (feed.children.length > 5) feed.lastElementChild!.remove();
    li.animate([{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
    setTimeout(() => li.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400 }).finished.then(() => li.remove(), () => li.remove()), 5600);
  };
  const who = (info: PhaseInfo, id: number) => { const p = info.byId(id), s = el('b', p?.team ?? ''); s.textContent = p ? p.name : 'Alguien'; return s; };
  const pic = (html: string) => { const s = el('span', 'pic'); s.innerHTML = html; return s; };
  const headline = (text: string, team: Team | null, ic: IconId) => {
    banner.className = `banner ${team ?? ''}`; banner.replaceChildren(pic(icon(ic)), text);
    bannerAnim?.cancel();
    bannerAnim = banner.animate([{ opacity: 0, transform: 'translateX(-50%) scaleY(.2)' }, { opacity: 1, transform: 'translateX(-50%)', offset: 0.05 }, { opacity: 1, transform: 'translateX(-50%)', offset: 0.88 }, { opacity: 0, transform: 'translateX(-50%)' }], { duration: 2800, easing: 'ease-out' });
  };
  let killer = '';

  function event(e: GameEvent, info: PhaseInfo) {
    const mine = (...ids: number[]) => ids.includes(info.myId), robbers = info.myTeam === 'robbers';
    switch (e.e) {
      case 'kill': case 'down': {
        const by = info.byId(e.by); if (e.id === info.myId) killer = by && e.by !== e.id ? by.name : '';
        const how = !by || e.by === e.id ? icon('skull') : by.veh && by.seat === 0 ? icon('car') : weaponIcon(by.weapon);
        if (by && e.by !== e.id) line(mine(e.by, e.id), who(info, e.by), pic(how), who(info, e.id)); else line(mine(e.id), pic(how), who(info, e.id));
        break;
      }
      case 'arrest': if (e.id === info.myId) killer = info.byId(e.by)?.name ?? ''; line(mine(e.by, e.id), who(info, e.by), pic(icon('cuffs')), who(info, e.id)); break;
      case 'spawn': if (e.id === info.myId) killer = ''; break;
      case 'revive': if (e.id === info.myId) killer = ''; line(mine(e.by, e.id), who(info, e.by), pic(icon('cross')), who(info, e.id)); break;
      case 'deposit': line(mine(e.by), who(info, e.by), pic(icon('house')), money(e.amount)); if (mine(e.by)) headline(`${money(e.amount)} entregados`, 'robbers', 'cash'); break;
      case 'recover': line(mine(e.by), who(info, e.by), pic(icon('bag')), money(e.amount)); break;
      case 'smash': line(mine(e.by), who(info, e.by), pic(icon('gem')), 'atraca una tienda'); break;
      case 'alarm': headline(robbers ? 'Ha saltado la alarma' : 'Alarma en el banco', null, 'siren'); break;
      case 'drillOn': headline('El taladro está en marcha', 'robbers', 'drill'); break;
      case 'drillOff': headline('Taladro saboteado', 'cops', 'drill'); break;
      case 'vaultOpen': headline('Cámara abierta', 'robbers', 'vault'); break;
      case 'join': line(false, name(e.name, e.team), ' entra en la partida'); break;
      case 'leave': line(false, name(e.name), ' se ha ido'); break;
      default: break;
    }
  }
  const name = (n: string, t: Team | '' = '') => { const b = el('b', t); b.textContent = n; return b; };
  return { event, headline, get killer() { return killer; }, clear() { feed.replaceChildren(); bannerAnim?.cancel(); } };
}

const STEPS: Record<Team, [IconId, string, string][]> = {
  robbers: [['drill', 'Perfora', 'Coloca el taladro en la cámara y aguanta.'], ['bag', 'Carga', 'Llena la bolsa. Con peso corres menos.'], ['house', 'Huye', 'Entrega el dinero en la guarida.']],
  cops: [['drill', 'Sabotea', 'Apaga el taladro antes de que abra la cámara.'], ['cuffs', 'Detén', 'Derriba a los ladrones y ponles las esposas.'], ['bag', 'Recupera', 'Recoge las bolsas que suelten.']],
};

export function createCards(root: HTMLElement, feed: ReturnType<typeof createFeed>) {
  // ---- waiting to respawn
  const out = add(root, 'section', 'out'), oTitle = add(out, 'h2'), oText = add(out, 'p'), oNum = add(out, 'b'), oBy = add(out, 'p', 'by');
  const showOut = shower(out), setTitle = texter(oTitle), setText = texter(oText), setNum = texter(oNum), setBy = texter(oBy);
  // ---- briefing, scores, result
  const brief = add(root, 'section', 'card briefing'), showBrief = shower(brief), scores = add(root, 'section', 'card scores'), showScores = shower(scores), end = add(root, 'section', 'card end'), showEnd = shower(end);
  let briefKey = '', count: ((v: string) => void) | null = null, scoreKey = '', endKey = '', scoreAt = 0;
  showOut(false); showBrief(false); showScores(false); showEnd(false);

  function table(parent: HTMLElement, f: Frame, team: Team) {
    const list = f.players.filter(p => p.team === team).sort((a, b) => b.score - a.score || a.id - b.id), rob = team === 'robbers';
    const t = add(parent, 'table', team), head = add(add(t, 'thead'), 'tr');
    const th = add(head, 'th', 'n', icon(rob ? 'mask' : 'shield')); th.append(rob ? 'Ladrones' : 'Policía');
    for (const x of ['Puntos', 'Bajas', rob ? 'Robado' : 'Detenidos', 'Ping']) say(head, 'th', '', x);
    const body = add(t, 'tbody');
    for (const p of list) {
      const r = add(body, 'tr', `${p.local ? 'me' : ''} ${p.life === 'alive' ? '' : 'off'}`);
      const n = add(r, 'td', 'n'); if (p.life !== 'alive') n.innerHTML = icon(p.life === 'jailed' ? 'cuffs' : p.life === 'downed' ? 'cross' : 'skull'); say(n, 'span', '', p.name);
      for (const v of [p.score, p.kills, rob ? money(p.stolen) : p.arrests, p.bot ? 'Bot' : `${Math.round(p.local ? f.ping : p.ping)}`]) say(r, 'td', '', `${v}`);
    }
    if (!list.length) say(add(body, 'tr'), 'td', 'n', 'Nadie todavía');
  }

  function buildEnd(f: Frame) {
    end.replaceChildren();
    const r = f.round, won = r.winner === f.me.team, all = f.players, best = (k: 'stolen' | 'kills' | 'arrests' | 'score') => [...all].sort((a, b) => b[k] - a[k])[0];
    end.className = `card end ${r.winner ?? ''}`;
    say(end, 'h2', '', won ? 'Golpe redondo' : 'Se acabó');
    if (won && f.me.team === 'cops') end.querySelector('h2')!.textContent = 'Caso cerrado';
    say(end, 'p', '', r.winner === 'robbers' ? `Los ladrones han sacado ${money(r.delivered)}.` : `La policía ha frenado el golpe. Los ladrones se quedan en ${money(r.delivered)}.`);
    const ul = add(end, 'ul', 'awards');
    const award = (ic: IconId, title: string, p: (typeof all)[number] | undefined, v: string, ok: boolean) => {
      if (!p || !ok) return;
      const li = add(ul, 'li', p.team, icon(ic)); say(li, 'span', '', title); say(li, 'b', '', p.name); say(li, 'em', '', v);
    };
    const a = best('score'), b = best('stolen'), c = best('kills'), d = best('arrests');
    award('star', 'Mejor de la noche', a, `${a?.score} puntos`, a?.score > 0);
    award('cash', 'Manos rápidas', b, money(b?.stolen ?? 0), b?.stolen > 0);
    award('aim', 'Mejor puntería', c, c?.kills === 1 ? '1 baja' : `${c?.kills} bajas`, c?.kills > 0);
    award('cuffs', 'Más detenciones', d, d?.arrests === 1 ? '1 detenido' : `${d?.arrests} detenidos`, d?.arrests > 0);
    const p = add(end, 'p', 'next'); p.append('Siguiente ronda en '); count = texter(add(p, 'b')); p.append(' segundos');
  }

  let briefX = 0, briefZ = 0;
  return {
    /** forced = the touch player tapped the header */
    frame(f: Frame, forced: boolean) {
      const { me, you, round } = f, ending = round.phase === 'end', secs = Math.max(0, Math.ceil(you.respawnIn));
      if (me.life !== 'alive' && !ending) {
        const [t, s] = REASON[me.life]; showOut(true); out.className = `out ${me.life}`; setTitle(t); setText(s);
        setNum(secs ? `${secs}` : ''); setBy(feed.killer ? `${me.life === 'jailed' ? 'Te ha detenido' : 'Te ha derribado'} ${feed.killer}` : '');
      } else showOut(false);

      if (round.phase === 'prep') {
        const k = `${round.n}${me.team}`;
        if (k !== briefKey) {
          briefKey = k; briefX = me.x; briefZ = me.z; brief.replaceChildren(); brief.className = `card briefing ${me.team}`;
          say(brief, 'h2', '', me.team === 'robbers' ? 'Eres ladrón' : 'Eres policía');
          const ol = add(brief, 'ol');
          for (const [ic, a, b] of STEPS[me.team]) { const li = add(ol, 'li', '', icon(ic)); say(li, 'b', '', a); say(li, 'span', '', b); }
        }
      }
      const tab = f.showScores || forced;
      if (Math.hypot(me.x - briefX, me.z - briefZ) > 3) briefX = Infinity; // already on the move: out of the way
      showBrief(round.phase === 'prep' && !tab && briefX !== Infinity);
      showEnd(ending && !tab);
      if (ending) { const k = `${round.n}`; if (k !== endKey) { endKey = k; buildEnd(f); } count?.(`${Math.max(0, Math.ceil(round.time))}`); }
      if (showScores(tab)) scoreKey = '';
      const now = performance.now();
      if (tab && (scoreKey === '' || now - scoreAt > 500)) {
        scoreAt = now;
        const k = f.players.map(p => `${p.id}${p.team}${p.life}${p.score}${p.kills}${p.stolen}${p.arrests}${Math.round(p.ping / 5)}`).join() + Math.round(f.ping / 5);
        if (k !== scoreKey) { scoreKey = k; scores.replaceChildren(); table(scores, f, me.team); table(scores, f, other(me.team)); }
      }
    },
  };
}
