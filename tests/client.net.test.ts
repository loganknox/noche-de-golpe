// The client link against a fake socket.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ServerMsg } from '../shared/types.ts';

class Socket {
  static OPEN = 1; static all: Socket[] = [];
  readyState = 1; sent: any[] = []; onopen = () => {}; onclose = () => {}; onmessage = (_: { data: string }) => {};
  constructor() { Socket.all.push(this); }
  send(m: string) { this.sent.push(JSON.parse(m)); }
  close() {}
  get(m: ServerMsg) { this.onmessage({ data: JSON.stringify(m) }); }
  get join() { return this.sent.find(m => m.t === 'join'); }
}
let store: Map<string, string>, page: EventTarget;
beforeEach(() => {
  vi.useFakeTimers(); vi.resetModules(); Socket.all = []; store = new Map(); page = new EventTarget();
  vi.stubGlobal('WebSocket', Socket); vi.stubGlobal('window', globalThis); vi.stubGlobal('location', { protocol: 'http:', host: 'x' });
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const connect = async () => { const { Net } = await import('../client/src/core/net.ts'), net = new Net(); net.join('Ana', 'cops'); Socket.all[0].onopen(); return net; };
const welcome = (token: string) => ({ t: 'welcome', id: 1, token, tick: 0, vehicles: [] }) as ServerMsg;

test('coming back asks for the side the server gave', async () => {
  await connect(); const [a] = Socket.all; expect(a.join.team).toBe('cops');
  a.get(welcome('y')); a.get({ t: 's', tick: 1, p: [{ id: 1, team: 'robbers' }], v: [], ev: [], you: {}, r: {} } as unknown as ServerMsg);
  a.onclose(); vi.advanceTimersByTime(1500); Socket.all[1].onopen();
  expect(Socket.all[1].join.team).toBe('robbers');
});
test('the seat survives a reload but is not there for a duplicated tab to copy', async () => {
  store.set('seat', 'x'); await connect(); const [a] = Socket.all;
  expect(a.join.token).toBe('x'); expect(store.has('seat')).toBe(false);
  a.get(welcome('y')); expect(store.has('seat')).toBe(false);
  page.dispatchEvent(new Event('pagehide')); expect(store.get('seat')).toBe('y');
  page.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })); expect(store.has('seat')).toBe(false);
});
