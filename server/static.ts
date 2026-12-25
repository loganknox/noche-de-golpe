// Serves the built client from dist/.
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
};
/** vite puts a content hash in these names */
const HASHED = /[/\\]assets[/\\].+-[\w-]{8,}\.\w+$/;

const TEXT = new Set(['.html', '.js', '.css', '.svg', '.json']);
const zipped = new Map<string, { mtime: number; body: Buffer }>();
async function compressed(file: string, mtime: number) {
  const old = zipped.get(file);
  if (old?.mtime === mtime) return old.body;
  const body = await promisify(gzip)(await readFile(file), { level: 9 });
  zipped.set(file, { mtime, body });
  return body;
}

const say = (res: ServerResponse, code: number, text: string) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); res.end(text); };

export async function serveStatic(root: string, req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('allow', 'GET, HEAD'); return say(res, 405, 'Método no permitido'); }
  let path: string;
  try { path = decodeURIComponent((req.url ?? '/').split(/[?#]/, 1)[0]); } catch { return say(res, 400, 'Dirección no válida'); }
  const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
  // resolve() has already folded any ../ ; ':' would reach other drives and NTFS streams
  if (path.includes('\0') || path.includes(':') || !file.startsWith(root + sep)) return say(res, 404, 'No encontrado');
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return path === '/' ? say(res, 503, 'Falta compilar el juego: npm run build') : say(res, 404, 'No encontrado');
  // weak, because the gzipped and the plain body share it
  const etag = `W/"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`;
  const cache = { etag, vary: 'accept-encoding', 'cache-control': HASHED.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache' };
  const known = String(req.headers['if-none-match'] ?? '').split(',').map(t => t.trim());
  if (known.includes(etag) || known.includes('*')) { res.writeHead(304, cache); res.end(); return; }
  const zip = TEXT.has(extname(file).toLowerCase()) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) ? await compressed(file, info.mtimeMs) : null;
  res.writeHead(200, {
    ...cache, ...(zip && { 'content-encoding': 'gzip' }),
    'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': zip?.length ?? info.size, 'x-content-type-options': 'nosniff',
  });
  if (req.method === 'HEAD') { res.end(); return; }
  if (zip) { res.end(zip); return; }
  pipeline(createReadStream(file), res, () => {}); // closes the file too when the browser leaves halfway
}
