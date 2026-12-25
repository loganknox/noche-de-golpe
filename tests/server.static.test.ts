import { createReadStream, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { expect, test, vi } from 'vitest';
import { serveStatic } from '../server/static.ts';

vi.mock('node:fs', async load => { const fs = await load<typeof import('node:fs')>(); return { ...fs, createReadStream: vi.fn(fs.createReadStream) }; });

test('a download cut halfway closes its file', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'golpe-')); writeFileSync(join(dir, 'big.bin'), Buffer.alloc(5e6));
  let first = () => {}; const started = new Promise<void>(r => { first = r; });
  const res = Object.assign(new Writable({ write() { first(); } }), { writeHead() {} }); // takes one chunk and never asks for more
  await serveStatic(dir, { method: 'GET', url: '/big.bin', headers: {} } as IncomingMessage, res as unknown as ServerResponse);
  await started; res.destroy();
  const file = vi.mocked(createReadStream).mock.results[0].value;
  await vi.waitFor(() => expect(file.closed).toBe(true));
  rmSync(dir, { recursive: true, force: true });
});
