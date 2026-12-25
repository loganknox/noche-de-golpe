import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const load = async () => { vi.resetModules(); return import('../client/src/ui/settings.ts'); };
let n = 0;
beforeEach(() => { vi.spyOn(Math, 'random').mockImplementation(() => (n = (n + 0.37) % 1)); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test('a guest keeps the name after a reload', async () => {
  const m = new Map<string, string>(); vi.stubGlobal('sessionStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) });
  const name = (await load()).guestName(); expect(name).toMatch(/^Invitado \d\d$/);
  expect((await load()).guestName()).toBe(name);
});
test('without storage the name lasts as long as the page', async () => {
  const no = () => { throw new Error('denied'); }; vi.stubGlobal('sessionStorage', { getItem: no, setItem: no });
  const s = await load(); expect(s.guestName()).toBe(s.guestName());
});
