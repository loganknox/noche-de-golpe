// HTTP + WebSocket front of the game. One process, one room, one port.
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { MAX_PLAYERS, PORT, SIM_DT } from '../shared/constants.ts';
import type { ServerMsg } from '../shared/types.ts';
import { Game, SNAP_EVERY, type GameOptions } from './game.ts';
import { serveStatic } from './static.ts';
import { MAX_MESSAGE, parseMessage } from './validate.ts';

const STEP_MS = SIM_DT * 1000, MAX_CATCH_UP = 12, HEARTBEAT_MS = 2000, MAX_SOCKETS = 64;
/** messages per second a client may average; it needs about 32 */
const MAX_RATE = 150;
/** unsent bytes: above the first the client skips snapshots, above the second it is gone */
const LAGGING = 128 * 1024, HOPELESS = 2 * 1024 * 1024;

/** a player whose connection drops keeps the seat, the score and the life state this long */
const KEEP_SEAT_MS = 20_000;
/** heartbeats in a row without an answer before the socket is given up */
const MAX_MISSES = 4;
const JOIN_EVERY_MS = 1500, JOIN_WITHIN_MS = 10_000;

interface Client { ws: WebSocket; id: number; misses: number; since: number; joinedAt: number; token: string; tokens: number; missed: boolean }
export interface GameServer { game: Game; http: Server; port: number; close(): Promise<void> }

export async function startServer(o: { port?: number; host?: string; dist?: string; game?: GameOptions; keepSeatMs?: number } = {}): Promise<GameServer> {
  const game = new Game({ seed: Date.now() >>> 0, ...o.game });
  const dist = resolve(o.dist ?? resolve(import.meta.dirname, '../dist'));
  const clients = new Set<Client>(), started = Date.now();
  let running = false, busy = 0, closing = false;
  /** players without a socket, by session token */
  const away = new Map<string, { id: number; timer: NodeJS.Timeout }>();

  const http = createServer((req, res) => {
    if (req.url?.split('?', 1)[0] === '/health') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({
        ok: true, uptime: Math.round((Date.now() - started) / 1000), running, tick: game.tick, stepMs: Math.round(busy * 1000) / 1000,
        humans: game.humans, bots: game.players.size - game.humans, max: MAX_PLAYERS, round: game.round.n, phase: game.round.phase,
      }));
      return;
    }
    serveStatic(dist, req, res).catch(() => res.destroy());
  });
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MESSAGE, perMessageDeflate: false });
  wss.on('error', () => {}); // it repeats the errors of http, which are handled at listen

  const send = (c: Client, m: ServerMsg) => { if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(m)); };
  const remove = (id: number) => { game.removePlayer(id); if (!game.humans) running = false; };
  const part = (c: Client) => {
    if (!c.id || closing) return;
    const { id, token } = c; c.id = 0;
    away.set(token, { id, timer: setTimeout(() => { away.delete(token); remove(id); }, o.keepSeatMs ?? KEEP_SEAT_MS) });
  };
  /** The player that token left behind, or one whose old socket has not noticed yet. */
  const reclaim = (c: Client, token: string) => {
    const a = away.get(token); let id = 0;
    if (a) { clearTimeout(a.timer); away.delete(token); id = a.id; }
    else for (const o of clients) if (o !== c && o.id && o.token === token) { id = o.id; o.id = 0; o.ws.terminate(); }
    return id ? game.resume(id) : undefined;
  };

  wss.on('connection', (ws, req) => {
    ws.on('error', () => ws.terminate()); // before anything else: an error nobody listens to ends the process
    if (clients.size >= MAX_SOCKETS) { ws.close(1013); return; }
    req.socket.setNoDelay(true);
    const c: Client = { ws, id: 0, misses: 0, since: performance.now(), joinedAt: -1e9, token: '', tokens: MAX_RATE, missed: false };
    clients.add(c);
    ws.on('close', () => { clients.delete(c); part(c); });
    ws.on('pong', data => {
      c.misses = 0;
      const p = game.players.get(c.id), rtt = performance.now() - Number(data.toString());
      if (p && rtt >= 0 && rtt < 10_000) p.ping = p.ping ? p.ping * 0.7 + rtt * 0.3 : rtt;
    });
    ws.on('message', (data, binary) => {
      if (--c.tokens < 0) { ws.close(1008); return; }
      const m = binary ? null : parseMessage(data.toString());
      if (!m) return;
      if (m.t === 'ping') send(c, { t: 'pong', at: m.at });
      else if (m.t === 'in') { if (c.id) game.pushInputs(c.id, m.c); }
      else {
        const now = performance.now();
        if (now - c.joinedAt < JOIN_EVERY_MS) return;
        c.joinedAt = now;
        const own = c.id ? game.resume(c.id) : undefined; c.id = 0; // joining again changes name or team
        let p = own ?? (m.token ? reclaim(c, m.token) ?? null : null);
        // changing sides is a new player, but nobody gets out of jail or off the ground that way
        if (p && p.life === 'alive' && (m.team !== 'auto' && m.team !== p.team || m.name !== p.name)) { game.removePlayer(p.id); p = null; }
        c.token = p ? own ? c.token : m.token! : randomUUID();
        if (!p) {
          if (!game.humans) game.reset(); // nobody was watching: start from the top
          p = game.addPlayer(m.name, m.team);
        }
        if (!p) { send(c, { t: 'full', max: MAX_PLAYERS }); ws.close(1000); return; }
        c.id = p.id; c.missed = false;
        send(c, { t: 'welcome', id: p.id, token: c.token, tick: game.tick, vehicles: game.allVehicles() });
        ws.ping(String(performance.now()));
        if (!running) { running = true; last = performance.now(); debt = 0; }
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const c of clients) {
      if (++c.misses > MAX_MISSES || c.ws.bufferedAmount > HOPELESS || !c.id && performance.now() - Math.max(c.since, c.joinedAt) > JOIN_WITHIN_MS) { c.ws.terminate(); continue; }
      c.tokens = Math.min(MAX_RATE * 2, c.tokens + MAX_RATE * HEARTBEAT_MS / 1000);
      c.ws.ping(String(performance.now()));
    }
  }, HEARTBEAT_MS);

  const broadcast = () => {
    game.capture();
    for (const c of clients) {
      if (!c.id) continue;
      if (c.ws.bufferedAmount > LAGGING) { c.missed = true; continue; }
      send(c, game.snapshotFor(c.id, c.missed)!);
      c.missed = false;
    }
  };
  // Timers on Windows fire up to 16 ms late, so the clock decides how many steps are due, not the timer.
  let last = performance.now(), debt = 0;
  const loop = setInterval(() => {
    if (!running) return;
    const now = performance.now();
    debt = Math.min(debt + now - last, MAX_CATCH_UP * STEP_MS); last = now;
    while (debt >= STEP_MS && running) {
      debt -= STEP_MS;
      const t = performance.now();
      try { game.step(); } catch (e) { console.error('step failed', e); }
      if (game.tick % SNAP_EVERY === 0) broadcast();
      busy += (performance.now() - t - busy) * 0.02;
    }
  }, 4);

  await new Promise<void>((ok, fail) => {
    const failed = (e: Error) => { clearInterval(loop); clearInterval(heartbeat); fail(e); };
    http.once('error', failed); http.listen(o.port ?? PORT, o.host ?? '127.0.0.1', () => { http.off('error', failed); ok(); });
  });
  return {
    game, http, port: (http.address() as AddressInfo).port,
    close: () => new Promise(done => {
      closing = true;
      clearInterval(loop); clearInterval(heartbeat); for (const a of away.values()) clearTimeout(a.timer);
      for (const c of clients) c.ws.terminate();
      wss.close(); http.close(() => done()); http.closeAllConnections();
    }),
  };
}

/** What PORT says. A typo is an error, not the default. */
export function readPort(v: string | undefined) {
  if (!v?.trim()) return PORT;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 65535) throw new Error(`PORT no válido: ${v}`);
  return n;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.HOST || '127.0.0.1';
  Promise.resolve().then(() => startServer({ port: readPort(process.env.PORT), host })).then(
    s => {
      console.log(`Noche de Golpe en http://${host}:${s.port}`);
      const stop = () => { void s.close().then(() => process.exit(0)); };
      process.on('SIGINT', stop); process.on('SIGTERM', stop);
    },
    (e: Error) => { console.error('No se pudo arrancar:', e.message); process.exit(1); },
  );
}
