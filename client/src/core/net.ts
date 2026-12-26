// WebSocket link plus the snapshot buffers that remote entities are interpolated from.
import { INTERP_MS, SIM_DT } from '../../../shared/constants.ts';
import { SoloLink } from './solo.ts';
import type { ClientMsg, GameEvent, InputCmd, PlayerSnap, RoundSnap, ServerMsg, Team, VehicleSnap, YouSnap } from '../../../shared/types.ts';

type Snap = Extract<ServerMsg, { t: 's' }>;
interface Timed<T> { t: number; s: T }
const KEEP_MS = 1000;
type Link = WebSocket | SoloLink;
/** the demo build, see vite.config.ts */
export const SOLO = import.meta.env.MODE === 'solo';

export type LinkState = 'idle' | 'connecting' | 'ok' | 'lost' | 'full';

export class Net {
  state: LinkState = 'idle';
  myId = 0;
  ping = 0;
  you: YouSnap | null = null;
  round: RoundSnap | null = null;
  players = new Map<number, PlayerSnap>();
  vehicles = new Map<number, VehicleSnap>();
  onState: (s: LinkState) => void = () => {};
  onSnap: (s: Snap) => void = () => {};
  onEvent: (e: GameEvent) => void = () => {};

  private ws: Link | null = null;
  private who: { name: string; team: Team | 'auto' } | null = null;
  private pBuf = new Map<number, Timed<PlayerSnap>[]>();
  private vBuf = new Map<number, Timed<VehicleSnap>[]>();
  /** local clock minus server clock, tracking the fastest packets */
  private offset: number | null = null;
  private lastSnapT = 0;
  private pinger = 0;
  private retry = 0;
  private heard = 0;

  join(name: string, team: Team | 'auto') { this.who = { name, team }; this.open(); }
  leave() { this.who = null; clearTimeout(this.retry); clearInterval(this.pinger); const w = this.ws; this.ws = null; w?.close(); this.set('idle'); }

  private set(s: LinkState) { this.state = s; this.onState(s); }
  private open() {
    clearTimeout(this.retry); clearInterval(this.pinger);
    const old = this.ws; this.ws = null; old?.close();
    this.set('connecting');
    const ws: Link = SOLO ? new SoloLink() : new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.send({ t: 'join', ...this.who!, token: recall() });
      let tick = this.heard = performance.now();
      this.pinger = window.setInterval(() => {
        const now = performance.now(), slept = now - tick > 2500; tick = now;
        if (slept) this.heard = now; // the tab was in the background, not the network down
        else if (now - this.heard > 4000) { this.lost(ws); return; }
        this.send({ t: 'ping', at: now });
      }, 1000);
    };
    ws.onmessage = (m: { data: unknown }) => { if (this.ws === ws) this.receive(JSON.parse(m.data as string) as ServerMsg); };
    ws.onclose = () => this.lost(ws);
  }
  private lost(ws: Link) {
    if (this.ws !== ws) return;
    clearInterval(this.pinger);
    this.ws = null; ws.close();
    if (this.state !== 'full') this.set('lost');
    if (this.who) this.retry = window.setTimeout(() => this.open(), this.state === 'full' ? 5000 : 1500);
  }
  private send(m: ClientMsg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  sendInputs(c: InputCmd[]) { this.send({ t: 'in', c }); }

  private receive(m: ServerMsg) {
    this.heard = performance.now();
    if (m.t === 'pong') { const rtt = performance.now() - m.at; this.ping = this.ping ? this.ping * 0.7 + rtt * 0.3 : rtt; return; }
    if (m.t === 'full') { this.set('full'); return; }
    if (m.t === 'welcome') {
      remember(m.token);
      this.myId = m.id; this.offset = null; this.lastSnapT = m.tick * SIM_DT * 1000;
      this.players.clear(); this.pBuf.clear(); this.vehicles.clear(); this.vBuf.clear();
      for (const v of m.vehicles) { this.vehicles.set(v.id, v); this.vBuf.set(v.id, [{ t: this.lastSnapT, s: v }]); }
      this.set('ok');
      return;
    }
    const t = m.tick * SIM_DT * 1000, off = performance.now() - t;
    // jump down to faster packets at once, drift up slowly so one late packet does not shift time
    this.offset = this.offset === null || off < this.offset || off - this.offset > 1000 ? off : this.offset + Math.min(1, (off - this.offset) * 0.02);
    const seen = new Set<number>();
    for (const p of m.p) { seen.add(p.id); this.players.set(p.id, p); push(this.pBuf, p.id, t, p); }
    for (const id of this.players.keys()) if (!seen.has(id)) { this.players.delete(id); this.pBuf.delete(id); }
    for (const v of m.v) {
      const b = this.vBuf.get(v.id), last = b?.[b.length - 1];
      // a car missing from some snapshots stood still until the previous one
      if (last && last.t < this.lastSnapT - 1) b!.push({ t: this.lastSnapT, s: last.s });
      this.vehicles.set(v.id, v); push(this.vBuf, v.id, t, v);
    }
    this.lastSnapT = t;
    this.you = m.you; this.round = m.r;
    // the side may have been full: coming back asks for the one we got, or it would count as changing sides
    const me = this.players.get(this.myId); if (me && this.who) this.who.team = me.team;
    this.onSnap(m);
    for (const e of m.ev) this.onEvent(e);
  }

  private get viewTime() { return performance.now() - (this.offset ?? 0) - INTERP_MS; }
  /** Position and angles of a remote player at the interpolation time, written over `out`. */
  samplePlayer(id: number, out: PlayerSnap) {
    const f = this.find(this.pBuf.get(id)); if (!f) return;
    const { a, b, k } = f, far = Math.hypot(b.x - a.x, b.z - a.z) > 6, q = far ? 1 : k;
    out.x = mix(a.x, b.x, q); out.y = mix(a.y, b.y, q); out.z = mix(a.z, b.z, q);
    out.vx = mix(a.vx, b.vx, q); out.vy = mix(a.vy, b.vy, q); out.vz = mix(a.vz, b.vz, q);
    out.yaw = mixAngle(a.yaw, b.yaw, q); out.pitch = mix(a.pitch, b.pitch, q);
  }
  sampleVehicle(id: number, out: VehicleSnap) {
    const f = this.find(this.vBuf.get(id)); if (!f) return;
    const { a, b, k } = f, far = Math.hypot(b.x - a.x, b.z - a.z) > 10, q = far ? 1 : k;
    out.x = mix(a.x, b.x, q); out.z = mix(a.z, b.z, q); out.yaw = mixAngle(a.yaw, b.yaw, q);
    out.vx = mix(a.vx, b.vx, q); out.vz = mix(a.vz, b.vz, q); out.steer = mix(a.steer, b.steer, q);
  }
  private find<T>(buf: Timed<T>[] | undefined): { a: T; b: T; k: number } | null {
    if (!buf?.length) return null;
    const t = this.viewTime;
    for (let i = buf.length - 1; i >= 0; i--) if (buf[i].t <= t) {
      const n = buf[i + 1];
      return n ? { a: buf[i].s, b: n.s, k: (t - buf[i].t) / (n.t - buf[i].t || 1) } : { a: buf[i].s, b: buf[i].s, k: 1 };
    }
    return { a: buf[0].s, b: buf[0].s, k: 0 };
  }
}

/** Survives a reload of this tab, so a cut or an F5 gives the same player back. */
let seat: string | undefined;
const recall = () => seat, remember = (token: string) => { seat = token; };
// Stored only while the page is away: a duplicated tab copies the storage, and two tabs with one seat throw each other out.
const take = () => { try { seat = sessionStorage.getItem('seat') ?? seat; sessionStorage.removeItem('seat'); } catch { /* private mode: a reload then starts a new player */ } };
take();
addEventListener('pagehide', () => { try { if (seat) sessionStorage.setItem('seat', seat); } catch { /* as above */ } });
addEventListener('pageshow', e => { if (e.persisted) take(); });

function push<T>(m: Map<number, Timed<T>[]>, id: number, t: number, s: T) {
  let b = m.get(id); if (!b) m.set(id, b = []);
  b.push({ t, s });
  while (b.length > 2 && b[1].t < t - KEEP_MS) b.shift();
}
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const mixAngle = (a: number, b: number, k: number) => a + wrap(b - a) * k;
