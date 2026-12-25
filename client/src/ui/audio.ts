// Game audio: synthesised samples, positional voices, vehicle loops and a layered music loop.
import { BANK } from '../../../shared/map.ts';
import type { WeaponId } from '../../../shared/types.ts';
import type { AudioListenerPose, GameAudio } from '../contracts.ts';
import { SOUND_IDS, synth, type Sample } from './sound/bank.ts';
import { STEMS, type Stem } from './sound/loops.ts';

const VOICES = 26, ENGINES = 5, SIRENS = 2;
/** intensity at which each stem starts and is fully in, and its level */
const STEM_MIX: Record<Stem, [number, number, number]> = { pulse: [-0.6, 0.5, 0.42], ticks: [0.2, 0.4, 0.34], drums: [0.42, 0.6, 0.46], arp: [0.55, 0.8, 0.3], lead: [0.78, 1, 0.26] };
/** level and reach in metres (distance at which the level has halved) */
const PLAY: Record<string, [number, number]> = {
  hit: [0.6, 20], kill: [0.7, 20], hurt: [0.8, 20], empty: [0.7, 8], reload: [0.6, 7], cash: [0.8, 9], deposit: [0.9, 14], glass: [0.9, 18], boom: [1.5, 45], crash: [1, 20], step: [0.32, 5], door: [0.7, 9],
  horn: [0.8, 24], win: [0.9, 99], lose: [0.9, 99], ui: [0.8, 99], vault: [1.1, 26], arrest: [0.8, 12], down: [0.8, 14],
};
const GUN: Record<WeaponId, { level: number; tail: 'tail' | 'tailBig'; wet: number }> = { pistol: { level: 0.62, tail: 'tail', wet: 0.5 }, smg: { level: 0.46, tail: 'tail', wet: 0.36 }, shotgun: { level: 0.85, tail: 'tailBig', wet: 0.75 } };
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export class Bank {
  private ready = new Map<string, AudioBuffer>();
  constructor(private ctx: BaseAudioContext) {}
  put(s: Sample) { const b = this.ctx.createBuffer(s.ch.length, s.ch[0].length, s.sr); s.ch.forEach((d, i) => b.copyToChannel(d, i)); this.ready.set(s.id, b); }
  get(id: string) { return this.ready.get(id); }
}

interface Voice { src: AudioBufferSourceNode; gain: GainNode; level: number; until: number }
interface Loop { src: AudioBufferSourceNode; tone: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode }
interface Motor { engine: Loop; siren: Loop | null; dist: number; at: number; doppler: number }

/** The whole graph on any context, so tests can render it offline. */
export function createEngine(ctx: BaseAudioContext, bank: Bank, live: () => boolean) {
  const master = ctx.createGain(), comp = ctx.createDynamicsCompressor(), trim = ctx.createGain(), clip = ctx.createWaveShaper(), sfx = ctx.createGain(), music = ctx.createGain();
  comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 10; comp.attack.value = 0.002; comp.release.value = 0.16;
  // the compressor adds make-up gain (trimmed) and lets the first millisecond through, so a soft ceiling follows it
  clip.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1, a = Math.abs(x); return Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35)); });
  sfx.connect(comp); music.connect(comp); comp.connect(trim); trim.connect(clip); clip.connect(master); master.connect(ctx.destination);
  sfx.gain.value = 0.9; music.gain.value = 0.5; trim.gain.value = 0.72; master.gain.value = 0;

  let ear: AudioListenerPose = { x: 0, y: 0, z: 0, yaw: 0 }, stepN = 0;
  const voices: Voice[] = [], motors = new Map<number, Motor>(), stems = new Map<Stem, GainNode>();
  let bell: Loop | null = null, drillLoop: Loop | null = null, mood = -1;
  const place = (x: number, z: number) => {
    const dx = x - ear.x, dz = z - ear.z, d = Math.hypot(dx, dz);
    return { d, pan: d < 0.5 ? 0 : (dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / d * 0.85 * Math.min(1, d / 4) };
  };
  const fall = (d: number, reach: number) => 1 / (1 + (d / reach) ** 1.7);
  const dull = (d: number) => Math.max(420, 19000 * Math.exp(-d / 42));

  function voice(id: string, level: number, pan = 0, cutoff = 20000, rate = 1) {
    const buffer = bank.get(id);
    if (!buffer || !live() || level < 0.004) return;
    const now = ctx.currentTime;
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i].until < now) voices.splice(i, 1);
    if (voices.length >= VOICES) { // steal the quietest, with a short fade so it does not click
      let q = 0; voices.forEach((v, i) => { if (v.level < voices[q].level) q = i; });
      if (voices[q].level > level) return;
      const v = voices.splice(q, 1)[0]; v.gain.gain.setTargetAtTime(0, now, 0.008); v.src.stop(now + 0.05);
    }
    const src = ctx.createBufferSource(), gain = ctx.createGain(); src.buffer = buffer; src.playbackRate.value = rate; gain.gain.value = level;
    let head: AudioNode = src;
    if (cutoff < 16000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = 0.4; head.connect(f); head = f; }
    head.connect(gain); head = gain;
    if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; head.connect(p); head = p; }
    head.connect(sfx); src.start();
    const v = { src, gain, level, until: now + buffer.duration / rate }; voices.push(v);
    src.onended = () => head.disconnect();
  }
  function loop(id: string): Loop {
    const buffer = bank.get(id)!, src = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    src.buffer = buffer; src.loop = true; tone.type = 'lowpass'; tone.Q.value = 0.5; gain.gain.value = 0;
    src.connect(tone); tone.connect(gain); gain.connect(pan); pan.connect(sfx); src.start(0, Math.random() * buffer.duration); return { src, tone, gain, pan };
  }
  const to = (p: AudioParam, v: number, tau = 0.06) => p.setTargetAtTime(v, ctx.currentTime, tau);
  const stop = (l: Loop) => { to(l.gain.gain, 0, 0.05); l.src.stop(ctx.currentTime + 0.4); l.src.onended = () => l.pan.disconnect(); };

  /** a loop fixed to a place in the world, alive only while needed and audible */
  function fixed(l: Loop | null, on: boolean, id: string, x: number, z: number, level: number, reach: number): Loop | null {
    const p = place(x, z), v = level * fall(p.d, reach);
    if (!on || v < 0.004 || !bank.get(id)) { if (l) stop(l); return null; }
    l ??= loop(id); to(l.gain.gain, v, 0.1); to(l.pan.pan, p.pan, 0.1); to(l.tone.frequency, dull(p.d * 0.8), 0.1); return l;
  }

  return {
    volume(v: number) { to(master.gain, clamp01(v) ** 1.6, 0.03); },
    listener(p: AudioListenerPose) { ear = { ...p }; },
    /** rain bed and music; everything starts at the same instant so the stems stay in step */
    start() {
      const bed = ctx.createBufferSource(), g = ctx.createGain(); bed.buffer = bank.get('weather')!; bed.loop = true; g.gain.value = 0; bed.connect(g); g.connect(sfx); bed.start(); to(g.gain, 0.17, 0.8);
      const at = ctx.currentTime + 0.06;
      for (const s of STEMS) { const src = ctx.createBufferSource(), k = ctx.createGain(); src.buffer = bank.get(s)!; src.loop = true; k.gain.value = 0; src.connect(k); k.connect(music); src.start(at); stems.set(s, k); }
      mood = -1;
    },
    shot(w: WeaponId, x: number, _y: number, z: number, own: boolean) {
      const g = GUN[w], p = place(x, z), jitter = 0.96 + Math.random() * 0.08;
      if (own) { voice(w, g.level, 0, 20000, jitter); voice(g.tail, g.level * g.wet * 0.7, 0, 20000, jitter); return; }
      voice(w, g.level * fall(p.d, 24), p.pan, dull(p.d), jitter);
      voice(g.tail, g.level * g.wet * fall(p.d, 60), p.pan * 0.6, dull(p.d * 0.7), jitter * 0.97);
    },
    play(name: string, at?: { x: number; y: number; z: number }, gain = 1) {
      const [level, reach] = PLAY[name] ?? [0.7, 15], id = name === 'step' ? `step${stepN = (stepN + 1 + Math.floor(Math.random() * 2)) % 4}` : name;
      const vary = name === 'win' || name === 'lose' || name === 'ui' ? 1 : 0.95 + Math.random() * 0.1;
      if (!at) return voice(id, level * gain, 0, 20000, vary);
      const p = place(at.x, at.z); voice(id, level * gain * fall(p.d, reach), p.pan, dull(p.d), vary);
    },
    cars(list: Parameters<GameAudio['cars']>[0]) {
      if (!live() || !bank.get('engine') || !bank.get('siren')) return;
      const now = ctx.currentTime, near = list.map(c => ({ c, p: place(c.x, c.z) })).filter(o => o.c.own || o.p.d < 95).sort((a, b) => (a.c.own ? -1 : a.p.d) - (b.c.own ? -1 : b.p.d)).slice(0, ENGINES);
      let sirens = 0;
      for (const { c, p } of near) {
        let m = motors.get(c.id); if (!m) motors.set(c.id, m = { engine: loop('engine'), siren: null, dist: p.d, at: now, doppler: 1 });
        const dt = now - m.at;
        if (dt > 0.03) { const v = Math.max(-40, Math.min(40, (p.d - m.dist) / dt)); m.doppler += ((c.own ? 1 : 1 - v / 340) - m.doppler) * 0.3; m.dist = p.d; m.at = now; }
        // four gears: the note climbs, drops and climbs again
        const gears = [0, 8, 15, 23, 40], g = c.speed < 8 ? 0 : c.speed < 15 ? 1 : c.speed < 23 ? 2 : 3, load = clamp01(Math.abs(c.throttle));
        const rev = clamp01((c.speed - gears[g]) / (gears[g + 1] - gears[g])), rate = 0.62 + (g ? 0.42 : 0.1) + rev * (1.15 - g * 0.12) + load * 0.1;
        const e = m.engine; to(e.src.playbackRate, rate * m.doppler, 0.09); to(e.tone.frequency, Math.min(dull(p.d), 500 + load * 2300 + rev * 1500), 0.08);
        to(e.gain.gain, (0.16 + load * 0.2 + rev * 0.1) * (c.own ? 0.9 : fall(p.d, 14))); to(e.pan.pan, c.own ? 0 : p.pan);
        if (c.siren && sirens++ < SIRENS) {
          const s = m.siren ??= loop('siren'); to(s.src.playbackRate, m.doppler, 0.1); to(s.gain.gain, (c.own ? 0.13 : 0.3) * fall(p.d, 34)); to(s.pan.pan, p.pan); to(s.tone.frequency, c.own ? 2600 : dull(p.d));
        } else if (m.siren) { stop(m.siren); m.siren = null; }
      }
      for (const [id, m] of motors) if (!near.some(o => o.c.id === id)) { stop(m.engine); if (m.siren) stop(m.siren); motors.delete(id); }
    },
    ambience(o: { alarm: boolean; drill: boolean; intensity: number }) {
      if (!live()) return;
      bell = fixed(bell, o.alarm, 'alarm', 0, BANK.z1, 0.3, 26);
      drillLoop = fixed(drillLoop, o.drill, 'drill', BANK.drill.x, BANK.drill.z, 0.4, 11);
      if (Math.abs(o.intensity - mood) < 0.02 || !stems.size) return;
      const up = o.intensity > mood; mood = o.intensity;
      for (const s of STEMS) { const [a, b, level] = STEM_MIX[s]; to(stems.get(s)!.gain, level * clamp01((mood - a) / (b - a)), up ? 0.5 : 1.8); }
    },
    get voices() { return voices.length; },
  };
}

export function createAudio(): GameAudio {
  const Ctx = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  let ctx: AudioContext | null = null, eng: ReturnType<typeof createEngine> | null = null, level = 0.7, dead = !Ctx;
  // while suspended nothing may be queued, or it would all sound at once on return
  const live = () => ctx?.state === 'running';
  const wake = () => { if (ctx && ctx.state !== 'running' && !document.hidden) void ctx.resume().catch(() => {}); };

  function boot() {
    try {
      ctx = new Ctx!({ latencyHint: 'interactive' }); const bank = new Bank(ctx); wake();
      const e = createEngine(ctx, bank, live); e.volume(level); eng = e;
      const w = new Worker(new URL('./sound/worker.ts', import.meta.url), { type: 'module' });
      let got = false;
      w.onmessage = (m: MessageEvent<Sample | null>) => { got = true; if (m.data) bank.put(m.data); else { w.terminate(); e.start(); } };
      // no module workers: make them here, one per task
      w.onerror = () => { if (got) return; const q = [...SOUND_IDS], next = () => { const id = q.shift(); if (!id) return e.start(); bank.put(synth(id, ctx!.sampleRate)); setTimeout(next, 30); }; next(); };
      w.postMessage(ctx.sampleRate);
      addEventListener('pointerdown', wake); addEventListener('keydown', wake);
      document.addEventListener('visibilitychange', () => { if (document.hidden) void ctx?.suspend().catch(() => {}); else wake(); });
      document.addEventListener('click', ev => { if ((ev.target as Element | null)?.closest?.('.ui button, .ui label')) eng?.play('ui'); });
    } catch { dead = true; ctx = null; eng = null; }
  }
  return {
    unlock() { if (dead) return; if (!ctx) boot(); else wake(); },
    setVolume(v) { level = v; eng?.volume(v); },
    listener(p) { eng?.listener(p); },
    shot(w, x, y, z, own) { eng?.shot(w, x, y, z, own); },
    play(name, at, gain) { eng?.play(name, at, gain); },
    cars(list) { eng?.cars(list); },
    ambience(o) { eng?.ambience(o); },
  };
}
