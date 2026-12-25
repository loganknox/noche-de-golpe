// The game's own sound engine, replaying what happened in a clip into a sound file.
import { Bank, createEngine } from '../../client/src/ui/audio.ts';
import { SOUND_IDS, synth } from '../../client/src/ui/sound/bank.ts';
const SR = 48000, samples = new Map<string, any>();
(window as any).render = async (log: [number, string, any[]][], len: number, slow: number) => {
  const ctx = new OfflineAudioContext(2, Math.ceil(len * SR), SR), bank = new Bank(ctx);
  for (const id of SOUND_IDS) { if (!samples.has(id)) samples.set(id, synth(id, SR)); bank.put(samples.get(id)); }
  const e: any = createEngine(ctx, bank, () => true); e.volume(1);
  const rain = ctx.createBufferSource(), g = ctx.createGain(); rain.buffer = bank.get('weather')!; rain.loop = true; g.gain.value = 0.12; rain.connect(g).connect(ctx.destination); rain.start();
  const by = new Map<number, [string, any[]][]>(); let lastLoop = -1;
  for (const [t, k, a] of log) { const q = Math.floor(Math.max(0, t) * SR / 128); if (t >= len - 0.01) break;
    if (k === 'cars' || k === 'ambience' || k === 'listener') { const f = Math.floor(t * 30); if (k === 'listener' && f === lastLoop) continue; if (k === 'listener') lastLoop = f; if (k === 'cars' && f === (by as any).c) continue; if (k === 'cars') (by as any).c = f; if (k === 'ambience' && f === (by as any).a) continue; if (k === 'ambience') { (by as any).a = f; a[0].intensity = 0; } }
    (by.get(q) ?? by.set(q, []).get(q)!).push([k, a]); }
  for (const [q, l] of by) { const run = () => { for (const [k, a] of l) e[k](...a); }; if (q === 0) run(); else void ctx.suspend(q * 128 / SR).then(() => { run(); void ctx.resume(); }); }
  void slow; const b = await ctx.startRendering(), o = new Int16Array(b.length * 2), L = b.getChannelData(0), R = b.getChannelData(1);
  for (let i = 0; i < b.length; i++) { o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
  const u = new Uint8Array(o.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
};
