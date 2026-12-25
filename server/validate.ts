// Turns whatever arrives on the socket into a well-formed message, or null.
import type { ClientMsg, InputCmd, Team } from '../shared/types.ts';

export const MAX_MESSAGE = 8192;
export const MAX_CMDS = 32;
const MAX_NAME = 16, ALL_BUTTONS = 4095;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** No control, zero-width or text-direction characters: they break the HUD or let names impersonate others. */
export function cleanName(v: unknown): string {
  const s = typeof v === 'string' ? v.slice(0, 200).normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/gu, ' ').trim() : '';
  return [...s].slice(0, MAX_NAME).join('').trim() || 'Jugador';
}
function command(v: unknown): InputCmd | null {
  if (typeof v !== 'object' || v === null) return null;
  const c = v as Record<string, unknown>;
  if (!Number.isSafeInteger(c.seq) || (c.seq as number) < 1 || !num(c.mx) || !num(c.mz) || !num(c.yaw) || !num(c.pitch) || !Number.isSafeInteger(c.b)) return null;
  return {
    seq: c.seq as number, mx: clamp(c.mx, -1, 1), mz: clamp(c.mz, -1, 1),
    yaw: Math.abs(c.yaw) < 1000 ? c.yaw : c.yaw % (Math.PI * 2), pitch: clamp(c.pitch, -1.5, 1.5), b: (c.b as number) & ALL_BUTTONS,
  };
}
export function parseMessage(text: string): ClientMsg | null {
  if (text.length > MAX_MESSAGE) return null;
  let m: Record<string, unknown>;
  try { m = JSON.parse(text) as Record<string, unknown>; } catch { return null; }
  if (typeof m !== 'object' || m === null) return null;
  if (m.t === 'ping') return num(m.at) ? { t: 'ping', at: m.at } : null;
  if (m.t === 'join') return { t: 'join', name: cleanName(m.name), team: m.team === 'robbers' || m.team === 'cops' ? (m.team as Team) : 'auto', token: typeof m.token === 'string' && m.token.length <= 64 ? m.token : undefined };
  if (m.t === 'in' && Array.isArray(m.c)) {
    const c = m.c.slice(0, MAX_CMDS).map(command);
    return c.every(Boolean) ? { t: 'in', c: c as InputCmd[] } : null;
  }
  return null;
}
