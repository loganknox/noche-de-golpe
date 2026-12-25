// Seamless loops: engine, siren, alarm bell, drill, weather and the music stems.
import { Mix, TAU, decay, filter, noise, saw, square, sweep, type Buf } from './dsp.ts';

/** blends the overhang into the start so filtered noise loops without a seam */
function seamless(d: Buf, over: number): Buf {
  const n = d.length - over, out = d.slice(0, n);
  for (let i = 0; i < over; i++) { const k = i / over; out[i] = d[i] * Math.sqrt(k) + d[n + i] * Math.sqrt(1 - k); }
  return out;
}
const scaled = (d: Buf, peak: number) => { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); const g = peak / (m || 1); for (let i = 0; i < d.length; i++) d[i] *= g; return d; };

/** Four uneven cylinders at 40 firings a second; the player changes the playback rate. */
export function engine(sr: number): Buf {
  const m = new Mix(sr, 1, true), r = noise(5);
  for (let i = 0; i < 40; i++) {
    const g = [1, 0.8, 0.93, 0.72][i % 4] * (1 + r() * 0.06), f = 88 + (i % 4) * 5;
    m.tone(i / 40, 0.07, g * 0.8, f, decay(0.012, 0.002)).tone(i / 40, 0.05, g * 0.9, f * 2.7, decay(0.009, 0.001)).tone(i / 40, 0.03, g * 0.45, f * 5.3, decay(0.006, 0.001)).noise(i / 40, 0.03, g * 1.1, decay(0.006, 0.001), 'bp', 1300, 0.8, i % 8);
  }
  for (const [h, g] of [[40, 0.14], [80, 0.16], [120, 0.12], [20, 0.08]]) m.add(0, 1, g, t => Math.sin(TAU * h * t));
  return m.drive(1.7).done(0.8);
}
/** European two-tone: whole cycles in each half keep the phase continuous */
export function siren(sr: number): Buf {
  const m = new Mix(sr, 1.2, true), tone = (f: number, t: number) => { let v = 0; for (let h = 1; h <= 9; h += h < 3 ? 1 : 2) v += Math.sin(TAU * f * h * t) / h ** 0.85 * (f * h > 900 && f * h < 2600 ? 1.5 : 1); return v; };
  return m.add(0, 1.2, 1, t => { const x = t % 0.6, e = Math.min(1, x / 0.012, (0.6 - x) / 0.012); return tone(t < 0.6 ? 580 : 435, t) * (0.25 + 0.75 * e); }).drive(1.4).done(0.8);
}
export function alarm(sr: number): Buf {
  const m = new Mix(sr, 1, true);
  for (let i = 0; i < 12; i++) [[1130, 1, 0.09], [1712, 0.7, 0.06], [2630, 0.5, 0.05], [3890, 0.35, 0.03]].forEach(([f, g, tau]) => m.tone(i / 12, tau * 5, g * (i % 2 ? 0.82 : 1), f, decay(tau)));
  return m.done(0.7);
}
export function drill(sr: number): Buf {
  const over = Math.round(sr * 0.25), d = new Float32Array(sr * 2 + over), r = noise(77), grit = filter('bp', sr, 2300, 0.8), body = filter('lp', sr, 1500), low = filter('bp', sr, 420, 1.4);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, bite = 0.65 + 0.35 * Math.sin(TAU * 1.5 * t) * Math.sin(TAU * 0.5 * t), n = r();
    d[i] = body(saw(TAU * 118 * t) * 0.5 + saw(TAU * 237 * t) * 0.3, t) + (grit(n, t) * 1.6 + low(n, t) * 1.2) * bite * (0.7 + 0.3 * Math.sin(TAU * 38 * t));
  }
  return scaled(seamless(d, over), 0.7);
}
/** rain on asphalt and gutters over a distant city; one call per ear */
export function weather(sr: number, ear: number): Buf {
  const sec = 5, over = Math.round(sr * 0.5), n = sr * sec + over, d = new Float32Array(n), r = noise(301 + ear * 97), q = noise(991 + ear * 53);
  const hiss = filter('hp', sr, 1700), soft = filter('lp', sr, 7200), hum = filter('lp', sr, 170), wash = filter('bp', sr, 540, 0.5);
  for (let i = 0; i < n; i++) { const t = i / sr, x = r(); d[i] = soft(hiss(x, t), t) * 0.32 + hum(q(), t) * 1.5 + wash(x, t) * 0.12; }
  const m = new Mix(sr, sec + over / sr); m.d.set(d.subarray(0, m.d.length));
  for (let i = 0; i < 90; i++) m.tone((q() + 1) / 2 * sec, 0.05, 0.05 + 0.07 * Math.abs(q()), sweep(2300 + 1900 * q(), 1300, 0.01), decay(0.006, 0.001));
  return scaled(seamless(m.d, over), 0.6);
}

// ---- music: 110 bpm in D minor. All stems share one 16th, so lengths of 2, 4 and 8 bars stay locked together.
export const STEP = 0.136;
export const STEMS = ['pulse', 'ticks', 'drums', 'arp', 'lead'] as const;
export type Stem = (typeof STEMS)[number];
const D1 = 36.708, hz = (s: number, oct = 0) => D1 * 2 ** (s / 12 + oct);
const ROOTS = [0, 0, 0, 0, -4, -4, -2, 1]; // D D D D Bb Bb C Eb

export const MUSIC: Record<Stem, (sr: number) => Buf> = {
  pulse(sr) {
    const m = new Mix(sr, STEP * 128, true);
    ROOTS.forEach((root, bar) => {
      for (let s = 0; s < 16; s++) {
        const accent = s % 4 === 0 ? 1 : s % 4 === 2 ? 0.75 : 0.5, oct = s === 11 || s === 14 ? 2 : 1, f = filter('lp', sr, sweep(260 + accent * 520, 110, 0.05), 1.6), f0 = hz(root, oct);
        m.add((bar * 16 + s) * STEP, 0.16, accent, t => f(saw(TAU * f0 * t) * 0.6 + saw(TAU * f0 * 1.007 * t) * 0.6, t) * decay(0.05, 0.003)(t));
      }
      const g = filter('lp', sr, t => 210 + 130 * Math.sin(Math.PI * t / (STEP * 16)), 0.9), len = STEP * 16; // drone, one breath per bar
      m.add(bar * len, len, 0.15, t => g(saw(TAU * hz(root, 1) * t) + saw(TAU * hz(root, 1) * 0.994 * t) + saw(TAU * hz(root + 7, 1) * t) * 0.6, t) * Math.min(1, t / 0.12, (len - t) / 0.12));
    });
    return m.drive(1.2).done(0.8);
  },
  ticks(sr) {
    const m = new Mix(sr, STEP * 32, true);
    for (let s = 0; s < 32; s++) { m.noise(s * STEP, 0.05, [0.5, 0.18, 0.34, 0.22][s % 4], decay(0.011), 'hp', 6500, 0.7, s % 5); if ([6, 13, 22, 27, 30].includes(s)) m.tone(s * STEP, 0.06, 0.5, 1240, decay(0.009)).noise(s * STEP, 0.03, 0.4, decay(0.006), 'bp', 2400, 2, s); }
    return m.done(0.5);
  },
  drums(sr) {
    const m = new Mix(sr, STEP * 32, true);
    for (const s of [0, 4, 8, 12, 15, 16, 20, 24, 28, 30]) m.tone(s * STEP, 0.3, s % 4 ? 0.7 : 1.3, sweep(165, 45, 0.028), decay(0.085)).noise(s * STEP, 0.03, 0.8, decay(0.004), 'hp', 1800, 0.7, 1);
    for (const s of [4, 12, 20, 28]) m.noise(s * STEP, 0.25, 2.2, decay(0.05), 'bp', 1700, 0.6, 2).tone(s * STEP, 0.12, 0.6, sweep(260, 180, 0.02), decay(0.03));
    return m.drive(1.5).done(0.85);
  },
  arp(sr) {
    const m = new Mix(sr, STEP * 64, true), notes = [0, 12, 7, 15, 12, 7, 3, 7];
    for (let s = 0; s < 64; s++) { const top = s >= 48 ? 1 : 0, f0 = hz(notes[s % 8] + top, 3), f = filter('lp', sr, sweep(2600, 500, 0.045), 2); m.add(s * STEP, 0.2, s % 3 ? 0.5 : 0.9, t => f(square(TAU * f0 * t) + saw(TAU * f0 * 1.004 * t) * 0.6, t) * decay(0.055, 0.002)(t)); }
    return m.echo([[STEP * 3, 0.42], [STEP * 6, 0.2]], 1700).done(0.6);
  },
  lead(sr) { // two-note alarm over the last bars, only at full tension
    const m = new Mix(sr, STEP * 128, true);
    for (const [s, n, len] of [[0, 12, 12], [14, 13, 2], [16, 12, 14], [32, 15, 12], [44, 14, 4], [48, 12, 16], [64, 8, 14], [80, 12, 14], [96, 10, 14], [112, 13, 14]] as const) {
      const L = len * STEP, f0 = hz(n, 3), f = filter('lp', sr, t => 900 + 1500 * Math.min(1, t * 2), 1.2);
      m.add(s * STEP, L, 0.7, t => f(saw(TAU * f0 * t) + saw(TAU * f0 * 1.006 * t) + saw(TAU * f0 * 0.995 * t), t) * Math.min(1, t / 0.05, (L - t) / 0.12));
    }
    return m.echo([[STEP * 3, 0.35], [STEP * 6, 0.2]], 2200).done(0.5);
  },
};
