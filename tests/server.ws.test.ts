// The real thing: http and sockets on a free port.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import type { ClientMsg, ServerMsg } from '../shared/types.ts';
import { readPort, startServer, type GameServer } from '../server/index.ts';
import { cleanName, parseMessage } from '../server/validate.ts';

let s: GameServer, dir: string;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'golpe-')); mkdirSync(join(dir, 'dist/assets'), { recursive: true });
  writeFileSync(join(dir, 'dist/index.html'), '<p>hola</p>'); writeFileSync(join(dir, 'dist/assets/index-AbCd1234.js'), '1'); writeFileSync(join(dir, 'secret.txt'), 'no');
  s = await startServer({ port: 0, dist: join(dir, 'dist'), game: { seed: 4 }, keepSeatMs: 400 });
});
afterAll(async () => { await s.close(); rmSync(dir, { recursive: true, force: true }); });

class Client {
  got: ServerMsg[] = []; closed = 0; ws: WebSocket; private opened: Promise<unknown>;
  constructor() { this.ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`); this.ws.on('message', d => this.got.push(JSON.parse(d.toString()))); this.ws.on('close', c => { this.closed = c; }); this.opened = new Promise(r => this.ws.once('open', r)); }
  open() { return this.opened; }
  send(m: ClientMsg) { this.ws.send(JSON.stringify(m)); }
  async until<T>(f: () => T | undefined | false, ms = 3000): Promise<T> {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 5))) { const v = f(); if (v) return v; }
    throw new Error('timed out');
  }
  get snaps() { return this.got.filter(m => m.t === 's'); }
  get id() { const w = this.got.filter(m => m.t === 'welcome').at(-1); return w?.t === 'welcome' ? w.id : 0; }
}
/** raw request, because fetch would tidy the path */
const raw = (path: string) => new Promise<string>((ok, fail) => {
  let out = ''; const c = connect(s.port, '127.0.0.1', () => c.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
  c.on('data', d => { out += d; }).on('end', () => ok(out)).on('error', fail);
});

test('static files, health and paths outside dist', async () => {
  const get = (p: string) => fetch(`http://127.0.0.1:${s.port}${p}`);
  const home = await get('/'); expect(home.headers.get('content-type')).toContain('text/html'); expect(home.headers.get('cache-control')).toBe('no-cache');
  const js = await get('/assets/index-AbCd1234.js'); expect(js.headers.get('content-type')).toContain('javascript'); expect(js.headers.get('cache-control')).toContain('immutable');
  expect((await get('/nada')).status).toBe(404); expect((await get('/assets')).status).toBe(404);
  const h = await (await get('/health')).json(); expect(h).toMatchObject({ ok: true, running: false, humans: 0, bots: 8 });
  for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/assets/..%2f..%2fsecret.txt', '/C:/Windows/win.ini', '/%00', '/%zz']) {
    const r = await raw(p); expect(r, p).toMatch(/^HTTP\/1.1 40[04]/); expect(r).not.toContain('\r\nno');
  }
});
test('a file the browser already has is not sent again until it changes', async () => {
  const url = `http://127.0.0.1:${s.port}/`, get = (tag?: string) => fetch(url, { headers: tag ? { 'if-none-match': tag } : {} });
  const first = await get(), tag = first.headers.get('etag')!; expect(tag).toMatch(/^W\/".+"$/);
  const again = await get(`"other", ${tag}`); expect(again.status).toBe(304); expect(await again.text()).toBe(''); expect(again.headers.get('cache-control')).toBe('no-cache');
  expect((await get('"other"')).status).toBe(200);
  writeFileSync(join(dir, 'dist/index.html'), '<p>hola otra vez</p>');
  const changed = await get(tag); expect(changed.status).toBe(200); expect(await changed.text()).toContain('otra vez');
});
test('join, snapshots at 20 Hz, movement, ack, ping and leaving', async () => {
  const a = new Client(); await a.open();
  await new Promise(r => setTimeout(r, 100)); expect(s.game.tick).toBe(0); // paused until somebody plays
  a.send({ t: 'join', name: '  Ana\u0000\u202e María de los Ángeles ', team: 'cops' });
  const w = await a.until(() => a.got.find(m => m.t === 'welcome'));
  expect(w.t === 'welcome' && w.vehicles.length).toBe(s.game.vehicles.length);
  const first = await a.until(() => a.snaps[0]);
  const me = () => a.snaps.at(-1)!.p.find(p => p.id === a.id)!;
  expect(me().name).toBe('Ana María de los'); expect(me().team).toBe('cops'); expect(first.p.length).toBe(8);
  const x0 = me().x, z0 = me().z, n0 = a.snaps.length, t0 = Date.now();
  let seq = 0;
  while (Date.now() - t0 < 1000) { a.send({ t: 'in', c: [1, 2].map(() => ({ seq: ++seq, mx: 0, mz: 1, yaw: Math.PI, pitch: 0, b: 0 })) }); await new Promise(r => setTimeout(r, 30)); }
  const n = a.snaps.length - n0, secs = (Date.now() - t0) / 1000;
  expect(n / secs).toBeGreaterThan(17); expect(n / secs).toBeLessThan(23);
  await a.until(() => a.snaps.at(-1)!.you.ack > seq - 4);
  expect(Math.hypot(me().x - x0, me().z - z0)).toBeGreaterThan(2);
  a.send({ t: 'ping', at: 42 }); expect(await a.until(() => a.got.find(m => m.t === 'pong'))).toEqual({ t: 'pong', at: 42 });
  a.ws.close(); await a.until(() => s.game.humans === 0);
  const tick = s.game.tick; await new Promise(r => setTimeout(r, 100)); expect(s.game.tick).toBe(tick);
});
test('a cut or a reload gives the same player back, and is no way out of the ground', async () => {
  const token = (c: Client) => { const w = c.got.find(m => m.t === 'welcome'); return w?.t === 'welcome' ? w.token : ''; };
  const a = new Client(); await a.open(); a.send({ t: 'join', name: 'Ana', team: 'robbers' }); await a.until(() => a.id);
  const p = s.game.players.get(a.id)!; p.score = 70; p.lastSeq = 900; p.life = 'downed'; p.hp = 0; p.wakeAt = s.game.time + 99;
  a.ws.close(); await a.until(() => a.closed);
  const b = new Client(); await b.open(); b.send({ t: 'join', name: 'Ana', team: 'cops', token: token(a) }); await b.until(() => b.snaps.length);
  expect(b.id).toBe(a.id); expect(s.game.players.get(b.id)).toMatchObject({ score: 70, life: 'downed', team: 'robbers' });
  b.send({ t: 'in', c: [{ seq: 1, mx: 0, mz: 0, yaw: 0, pitch: 0, b: 0 }] }); await b.until(() => b.snaps.at(-1)!.you.ack === 1);
  // the old socket may still look alive to the server
  const c = new Client(); await c.open(); c.send({ t: 'join', name: 'Ana', team: 'auto', token: token(a) }); await c.until(() => c.id);
  expect(c.id).toBe(a.id); expect(s.game.humans).toBe(1);
  c.ws.close(); await c.until(() => s.game.humans === 0);
});
test('scripts travel compressed', async () => {
  const r = await fetch(`http://127.0.0.1:${s.port}/assets/index-AbCd1234.js`, { headers: { 'accept-encoding': 'gzip' } });
  expect(r.headers.get('content-encoding')).toBe('gzip'); expect(await r.text()).toBe('1');
  expect(await raw('/assets/index-AbCd1234.js')).not.toContain('content-encoding');
});
test('rubbish is ignored, a full game says so and a flood is cut off', { timeout: 20_000 }, async () => {
  const c = new Client(); await c.open(); c.send({ t: 'join', name: 'uno', team: 'auto' }); await c.until(() => c.id);
  for (const m of ['', '{', 'null', '[]', '{"t":"in"}', '{"t":"in","c":[{"seq":1,"mx":null}]}', '{"t":"in","c":[{"seq":1,"mx":0,"mz":0,"yaw":1e999,"pitch":0,"b":0}]}', '{"t":"join2"}']) c.ws.send(m);
  c.ws.send(Buffer.from([1, 2, 3]));
  await new Promise(r => setTimeout(r, 100)); expect(c.closed).toBe(0); expect(s.game.humans).toBe(1);
  const more = Array.from({ length: 7 }, () => new Client());
  for (const m of more) { await m.open(); m.send({ t: 'join', name: 'x', team: 'robbers' }); await m.until(() => m.id); }
  const ninth = new Client(); await ninth.open(); ninth.send({ t: 'join', name: 'x', team: 'auto' });
  expect(await ninth.until(() => ninth.got.find(m => m.t === 'full'))).toEqual({ t: 'full', max: 8 });
  for (let i = 0; i < 2000; i++) c.send({ t: 'ping', at: 1 });
  expect(await c.until(() => c.closed)).toBe(1008);
  for (const m of more) m.ws.close();
  await ninth.until(() => s.game.humans === 0);
});
test('a connection over the limit cannot take the server down', async () => {
  const own = await startServer({ port: 0, dist: join(dir, 'dist'), game: { seed: 4 } }), url = `ws://127.0.0.1:${own.port}/ws`;
  const all = Array.from({ length: 64 }, () => new WebSocket(url)); await Promise.all(all.map(w => new Promise(r => w.once('open', r))));
  const extra = new WebSocket(url); extra.on('error', () => {}); extra.once('open', () => extra.send(Buffer.alloc(9000)));
  await new Promise(r => extra.once('close', r)); await new Promise(r => setTimeout(r, 50));
  expect((await fetch(`http://127.0.0.1:${own.port}/health`)).status).toBe(200);
  await own.close();
});
test('a port in use is reported, not thrown', async () => {
  await expect(startServer({ port: s.port, dist: join(dir, 'dist') })).rejects.toThrow(/EADDRINUSE/);
});
test('joining twice on one connection is no way out of jail', async () => {
  const a = new Client(); await a.open(); a.send({ t: 'join', name: 'Ana', team: 'robbers' }); const id = await a.until(() => a.id);
  Object.assign(s.game.players.get(id)!, { life: 'jailed', wakeAt: s.game.time + 99 });
  await new Promise(r => setTimeout(r, 1600)); a.send({ t: 'join', name: 'Ana', team: 'cops' });
  await a.until(() => a.got.filter(m => m.t === 'welcome').length === 2);
  expect(a.id).toBe(id); expect(s.game.players.get(id)).toMatchObject({ life: 'jailed', team: 'robbers' });
  a.ws.close(); await a.until(() => s.game.humans === 0);
});
test('PORT is read strictly', () => {
  expect([undefined, '', '0', '3000'].map(readPort)).toEqual([8855, 8855, 0, 3000]);
  for (const bad of ['88o0', '70000', '-1', '1.5']) expect(() => readPort(bad)).toThrow(bad);
});
test('a closed server leaves no seat timers behind', async () => {
  const own = await startServer({ port: 0, dist: join(dir, 'dist'), game: { seed: 4 }, keepSeatMs: 50 }), ws = new WebSocket(`ws://127.0.0.1:${own.port}/ws`);
  await new Promise(r => ws.once('open', r)); ws.send(JSON.stringify({ t: 'join', name: 'Ana', team: 'auto' })); await new Promise(r => ws.once('message', r));
  const gone = vi.spyOn(own.game, 'removePlayer'); await own.close(); await new Promise(r => setTimeout(r, 150));
  expect(gone).not.toHaveBeenCalled();
});
test('message validation', () => {
  const one = (o: object) => parseMessage(JSON.stringify({ t: 'in', c: [{ seq: 1, mx: 0, mz: 0, yaw: 0, pitch: 0, b: 0, ...o }] }));
  expect(one({ mx: 99, pitch: 9, b: -1 })).toEqual({ t: 'in', c: [{ seq: 1, mx: 1, mz: 0, yaw: 0, pitch: 1.5, b: 4095 }] });
  for (const bad of [{ seq: 0 }, { seq: 1.5 }, { mz: '1' }, { yaw: null }, { b: 0.5 }]) expect(one(bad)).toBeNull();
  const many = parseMessage(JSON.stringify({ t: 'in', c: Array.from({ length: 60 }, (_, i) => ({ seq: i + 1, mx: 0, mz: 0, yaw: 0, pitch: 0, b: 0 })) }));
  expect(many?.t === 'in' && many.c.length).toBe(32);
  expect([cleanName('\u200b \n'), cleanName(7), cleanName('ñandú 😀')]).toEqual(['Jugador', 'Jugador', 'ñandú 😀']);
});
