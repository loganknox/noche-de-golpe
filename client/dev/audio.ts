// Renders every sound through an OfflineAudioContext, measures it and draws waveform + spectrum. Click to listen.
import { Bank, createEngine } from '../src/ui/audio.ts';
import { SOUND_IDS, synth as make } from '../src/ui/sound/bank.ts';
(window as any).__ready = false;
const SR = 48000, grid = document.querySelector('#g')!, rows: Record<string, any>[] = [];
const db = (v: number) => +(20 * Math.log10(v || 1e-9)).toFixed(1);
export function measure(name: string, ch: Float32Array[], loop = false) {
  let peak = 0, sum = 0, bad = 0, jump = 0, n = 0;
  for (const d of ch) for (let i = 0; i < d.length; i++) { const v = d[i]; if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; if (i) jump = Math.max(jump, Math.abs(v - d[i - 1])); }
  const d = ch[0], end = Math.abs(d[d.length - 1]), seam = Math.abs(d[0] - d[d.length - 1]);
  return { name, sec: +(d.length / SR).toFixed(2), peak: +peak.toFixed(3), rmsDb: db(Math.sqrt(sum / n)), bad, jump: +jump.toFixed(3), [loop ? 'seam' : 'end']: +(loop ? seam : end).toFixed(4) };
}
let live: AudioContext | null = null;
const LOOPS = ['engine', 'siren', 'alarm', 'drill', 'weather', 'pulse', 'ticks', 'drums', 'arp', 'lead'];
const t0 = performance.now(), probe = new Bank(new OfflineAudioContext(2, 1, SR)); let worst = 0;
for (const id of SOUND_IDS) { const t = performance.now(); probe.put(make(id, SR)); worst = Math.max(worst, performance.now() - t); }
const synth = { totalMs: Math.round(performance.now() - t0), worstMs: Math.round(worst) };
for (const id of SOUND_IDS) {
  const src = probe.get(id)!, off = new OfflineAudioContext(src.numberOfChannels, Math.round(src.duration * SR), SR), s = off.createBufferSource(); s.buffer = src; s.connect(off.destination); s.start();
  const out = await off.startRendering(), ch = Array.from({ length: out.numberOfChannels }, (_, i) => out.getChannelData(i)); rows.push(measure(id, ch, LOOPS.includes(id)));
  const b = document.createElement('button'); b.textContent = id; const c = document.createElement('canvas'); c.width = 260; c.height = 60; b.append(c); grid.append(b); draw(c, ch[0]);
  b.onclick = () => { live ??= new AudioContext(); const p = live.createBufferSource(); p.buffer = src; p.connect(live.destination); p.start(); };
}
function draw(c: HTMLCanvasElement, d: Float32Array) {
  const g = c.getContext('2d')!, w = c.width, N = 512; // spectrogram behind, waveform in front
  for (let x = 0; x < w; x += 4) { const o = Math.floor(x / w * Math.max(0, d.length - N)); for (let k = 0; k < 20; k++) { const f = 60 * 2 ** (k * 0.42), a = 2 * Math.PI * f / SR; let r = 0, i = 0; for (let n = 0; n < N; n += 1) { const v = (d[o + n] || 0) * (0.5 - 0.5 * Math.cos(6.2832 * n / N)); r += v * Math.cos(a * n); i += v * Math.sin(a * n); } const m = Math.max(0, 1 + Math.log10(Math.hypot(r, i) / N * 4 + 1e-5) / 3); g.fillStyle = `rgba(255,176,46,${m * 0.8})`; g.fillRect(x, 60 - k * 3 - 3, 4, 3); } }
  g.strokeStyle = '#6aa6ff'; g.beginPath(); for (let x = 0; x < w; x++) { let a = 0, b = 0; for (let i = Math.floor(x / w * d.length); i < (x + 1) / w * d.length; i++) { a = Math.min(a, d[i]); b = Math.max(b, d[i]); } g.moveTo(x, 30 - b * 29); g.lineTo(x, 30 - a * 29 + 0.5); } g.stroke();
}
// a whole firefight through the real graph: 40 shots, blasts, five cars, alarm, drill and full music
const dur = 12, off = new OfflineAudioContext(2, SR * dur, SR), eng = createEngine(off, probe, () => true); let most = 0; const scene: Record<string, any> = {};
eng.volume(1); eng.start(); eng.listener({ x: 0, y: 1.6, z: 14, yaw: 0 });
for (let k = 1; k < dur * 20; k++) void off.suspend(k / 20).then(() => {
  const t = k / 20; eng.ambience({ alarm: t > 3, drill: t > 2 && t < 9, intensity: t < 2 ? 0.1 : t < 9 ? 1 : 0.2 });
  eng.cars(t < 10 ? [1, 2, 3, 4, 5, 6].map(i => ({ id: i, x: i === 1 ? 0 : -40 + t * 9 - i * 6, z: 14 - i * 5, speed: t * 3, throttle: 1, siren: i > 3, own: i === 1 })) : []);
  if (t > 3 && t < 8) { if (k % 2) eng.shot('smg', 0, 1, 14, true); if (k % 5 === 0) eng.shot('shotgun', 9, 1, 2, false); if (k % 4 === 0) eng.shot('pistol', -30, 1, -20, false); eng.play('step', { x: 1, y: 0, z: 12 }); eng.play('crash', { x: 6, y: 0, z: 10 }); }
  if (k === 120) for (let n = 0; n < 4; n++) eng.play('boom', { x: 4 * n, y: 0, z: 8 });
  if (k === 210) eng.play('win'); most = Math.max(most, eng.voices); void off.resume();
});
const mix = await off.startRendering(), all = [mix.getChannelData(0), mix.getChannelData(1)], cut = (a: number, b: number) => all.map(d => d.slice(a * SR, b * SR));
scene.whole = measure('scene', all); scene.calm = measure('calm 0.5-2s', cut(0.5, 2)); scene.fight = measure('fight 4-8s', cut(4, 8)); scene.after = measure('after 10.6-12s', cut(10.6, 12)); scene.maxVoices = most;
(window as any).__audio = { synth, rows, scene };
document.querySelector('#o')!.textContent = JSON.stringify(scene, null, 1); (window as any).__ready = true;
