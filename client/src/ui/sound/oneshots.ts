// One-shot sounds. Guns are split in a dry part and a street tail, because the tail carries much further.
import { Mix, TAU, decay, square, sweep, type Buf } from './dsp.ts';

type Make = (sr: number) => Buf;
const click = (m: Mix, at: number, f: number, g: number, seed = 3) => m.noise(at, 0.03, g, decay(0.005), 'bp', f, 1.4, seed).tone(at, 0.05, g * 0.5, f * 0.42, decay(0.009));
const bell = (m: Mix, at: number, f: number, g: number, tau: number, parts = [1, 2.76, 5.4, 8.93]) => parts.forEach((p, i) => m.tone(at, tau * 5, g / (i + 1.3), f * p, decay(tau / (1 + i * 0.8))));
const note = (m: Mix, at: number, f: number, g: number, tau: number) => { for (const d of [-0.004, 0.004]) m.tone(at, tau * 4.5, g / 2, f * (1 + d), t => decay(tau, 0.006)(t), square); m.tone(at, tau * 4.5, g * 0.6, f / 2, decay(tau, 0.006)); };
const N = (semi: number) => 146.83 * 2 ** (semi / 12); // D3

const step = (v: number): Make => sr => new Mix(sr, 0.2)
  .tone(0, 0.07, 0.42, sweep(170 + v * 14, 80, 0.014), decay(0.011))
  .noise(0, 0.05, 1.3, decay(0.009), 'bp', 900 + v * 210, 0.9, 11 + v)
  .noise(0.012 + v * 0.003, 0.17, 0.5, t => decay(0.035, 0.008)(t), 'hp', 3000 + v * 260, 0.7, 23 + v) // wet asphalt
  .done(0.5);

export const ONESHOTS: Record<string, Make> = {
  pistol: sr => new Mix(sr, 0.42)
    .noise(0, 0.07, 2.6, decay(0.009, 0.0003), 'hp', 1900).noise(0, 0.3, 4.6, decay(0.04), 'bp', sweep(1700, 520, 0.035), 0.6, 5)
    .tone(0, 0.2, 1.3, sweep(330, 84, 0.016), decay(0.026)).noise(0.045, 0.09, 0.22, decay(0.012), 'bp', 3300, 3, 9).drive(2.4).done(0.9),
  smg: sr => new Mix(sr, 0.26)
    .noise(0, 0.06, 2.6, decay(0.007, 0.0003), 'hp', 2500).noise(0, 0.18, 4.2, decay(0.026), 'bp', sweep(2100, 760, 0.025), 0.7, 6)
    .tone(0, 0.12, 1.1, sweep(290, 104, 0.012), decay(0.018)).noise(0.03, 0.05, 0.35, decay(0.007), 'bp', 4200, 3, 8).drive(2.2).done(0.8),
  shotgun: sr => { // blast, then the pump
    const m = new Mix(sr, 0.95).noise(0, 0.1, 2.6, decay(0.014, 0.0003), 'hp', 1500).noise(0, 0.5, 4.8, decay(0.075), 'bp', sweep(1300, 260, 0.07), 0.5, 4)
      .tone(0, 0.4, 1.7, sweep(230, 48, 0.028), decay(0.06)).drive(2.8);
    m.noise(0.42, 0.09, 0.22, t => Math.sin(Math.min(1, t / 0.09) * Math.PI), 'bp', 1700, 1.2, 14).noise(0.58, 0.08, 0.2, t => Math.sin(Math.min(1, t / 0.08) * Math.PI), 'bp', 2300, 1.2, 15);
    click(m, 0.5, 1500, 0.4); click(m, 0.65, 1150, 0.55); return m.done(0.98);
  },
  tail: sr => new Mix(sr, 1.3).noise(0.012, 0.7, 1, decay(0.16, 0.012), 'lp', sweep(2600, 420, 0.16), 0.7, 21).echo([[0.083, 0.55], [0.171, 0.42], [0.29, 0.3], [0.43, 0.18]], 1500).done(0.5),
  tailBig: sr => new Mix(sr, 1.9).noise(0.012, 1, 1, decay(0.26, 0.014), 'lp', sweep(1900, 240, 0.2), 0.7, 22).echo([[0.097, 0.6], [0.21, 0.5], [0.36, 0.38], [0.55, 0.24]], 1100).done(0.6),
  hit: sr => { const m = new Mix(sr, 0.09); m.tone(0, 0.08, 1, 1750, decay(0.014), square).noise(0, 0.03, 0.8, decay(0.004), 'hp', 3500); return m.done(0.4); },
  kill: sr => { const m = new Mix(sr, 0.4); m.tone(0, 0.09, 0.8, 1320, decay(0.02), square).tone(0.075, 0.3, 1, 1980, decay(0.06), square).tone(0, 0.12, 0.6, sweep(190, 70, 0.02), decay(0.03)); return m.done(0.5); },
  hurt: sr => new Mix(sr, 0.35).tone(0, 0.25, 1, sweep(230, 85, 0.03), decay(0.045)).noise(0, 0.16, 9, decay(0.032), 'bp', 620, 0.6).drive(1.6).done(0.7),
  empty: sr => { const m = new Mix(sr, 0.12); click(m, 0, 2600, 1); click(m, 0.028, 1700, 0.5); return m.done(0.4); },
  reload: sr => {
    const m = new Mix(sr, 1.15); click(m, 0.02, 1900, 0.7); m.noise(0.05, 0.14, 0.3, t => Math.sin(Math.min(1, t / 0.14) * Math.PI), 'bp', 1400, 1, 31);
    m.noise(0.5, 0.1, 0.35, t => t * 14, 'bp', 1800, 1, 32); click(m, 0.6, 1150, 1); m.tone(0.6, 0.08, 0.3, 190, decay(0.015));
    m.noise(0.86, 0.07, 0.4, t => t * 12, 'bp', 2700, 1.3, 33); click(m, 0.94, 2100, 1); click(m, 0.965, 1300, 0.7); return m.done(0.5);
  },
  cash: sr => { const m = new Mix(sr, 0.55); for (let i = 0; i < 7; i++) m.noise(i * 0.052, 0.045, 0.5 + (i % 2) * 0.25, decay(0.013, 0.004), 'bp', 2700 + (i % 3) * 700, 0.9, 40 + i); m.tone(0.37, 0.1, 0.32, sweep(260, 130, 0.02), decay(0.02)); return m.done(0.45); },
  deposit: sr => { const m = new Mix(sr, 1.2); m.tone(0, 0.18, 1, sweep(170, 60, 0.03), decay(0.05)).noise(0, 0.1, 0.5, decay(0.02), 'lp', 1600); [0, 7, 12].forEach((s, i) => bell(m, 0.09 + i * 0.075, N(s + 24), 0.5, 0.17, [1, 2, 3.01])); return m.done(0.55); },
  glass: sr => { const m = new Mix(sr, 1.3).noise(0, 0.3, 1.3, decay(0.05), 'hp', 2600); for (let i = 0; i < 26; i++) { const at = 0.01 + (i / 26) ** 1.7 * 0.85, f = 2300 + ((i * 1733) % 5200); m.tone(at, 0.16, 0.34 * (1 - at * 0.8), f, decay(0.022)); } return m.done(0.75); },
  boom: sr => new Mix(sr, 2.8).noise(0, 0.1, 1.5, decay(0.015, 0.0004), 'hp', 900).noise(0, 2.6, 5.5, decay(0.4, 0.003), 'lp', sweep(3200, 210, 0.25), 0.8, 51).tone(0, 1.2, 1.7, sweep(130, 32, 0.1), decay(0.22)).drive(2.6).echo([[0.13, 0.3], [0.31, 0.24], [0.52, 0.16]], 700).done(1),
  crash: sr => { const m = new Mix(sr, 0.95).noise(0, 0.5, 4.2, decay(0.07, 0.0005), 'bp', sweep(2600, 600, 0.06), 0.5, 61).tone(0, 0.25, 1.3, sweep(170, 55, 0.03), decay(0.045)); [311, 497, 742, 1180, 1730].forEach((f, i) => m.tone(0.004 * i, 0.5, 0.35, f, decay(0.07 + i * 0.012))); m.drive(1.9); for (let i = 0; i < 6; i++) click(m, 0.13 + i * i * 0.021, 1500 + i * 410, 0.14, 70 + i); return m.done(0.85); },
  step0: step(0), step1: step(1), step2: step(2), step3: step(3),
  door: sr => { const m = new Mix(sr, 0.36); click(m, 0, 1300, 0.5); m.tone(0.05, 0.2, 1, sweep(170, 70, 0.02), decay(0.03)).noise(0.05, 0.16, 3, decay(0.026), 'bp', 620, 0.7); return m.done(0.6); },
  horn: sr => new Mix(sr, 0.62).add(0, 0.62, 1, t => { const e = Math.min(1, t / 0.02, (0.62 - t) / 0.06); return e * (Math.tanh(2.4 * Math.sin(TAU * 392 * t)) + Math.tanh(2.4 * Math.sin(TAU * 494 * t))) / 2; }).done(0.5),
  ui: sr => { const m = new Mix(sr, 0.05); m.tone(0, 0.045, 1, 880, decay(0.007)).noise(0, 0.02, 0.4, decay(0.003), 'hp', 4000); return m.done(0.22); },
  vault: sr => { const m = new Mix(sr, 2.4); click(m, 0, 800, 1.2); click(m, 0.16, 620, 1.2); m.noise(0.25, 1.4, 3.4, t => Math.sin(Math.min(1, t / 1.4) * Math.PI), 'bp', t => 340 + 90 * Math.sin(t * 9), 1.6, 81).tone(0.25, 1.3, 0.4, t => 72 + 9 * Math.sin(t * 6), t => Math.sin(Math.min(1, t / 1.3) * Math.PI), square); m.tone(1.6, 0.6, 1.5, sweep(120, 42, 0.05), decay(0.12)).noise(1.6, 0.3, 6, decay(0.05), 'bp', 700, 0.6, 82); bell(m, 1.6, 205, 0.9, 0.16); return m.done(0.85); },
  arrest: sr => { const m = new Mix(sr, 0.62); for (let i = 0; i < 6; i++) click(m, i * 0.032, 3100, 0.5, 90 + i); click(m, 0.21, 1900, 1); for (let i = 0; i < 6; i++) click(m, 0.32 + i * 0.03, 3300, 0.5, 97 + i); click(m, 0.52, 1800, 1); return m.done(0.5); },
  down: sr => new Mix(sr, 0.6).tone(0, 0.25, 0.9, sweep(150, 62, 0.04), decay(0.05)).noise(0, 0.3, 7, decay(0.045), 'bp', 480, 0.7, 101).noise(0.14, 0.3, 2.2, decay(0.05, 0.01), 'bp', 1100, 0.7, 102).done(0.6),
  // stingers: rising fifths with a major lift, and a falling semitone that never resolves
  win: sr => { const m = new Mix(sr, 3.4); [0, 7, 12, 16].forEach((s, i) => note(m, i * 0.15, N(s), 0.7, 0.24)); [0, 7, 12, 16, 19, 24].forEach(s => note(m, 0.68, N(s), 0.55, 0.62)); m.tone(0.68, 0.6, 1.6, sweep(130, 36.7, 0.05), decay(0.2)); return m.echo([[0.27, 0.3], [0.54, 0.16]], 3000).done(0.75); },
  lose: sr => { const m = new Mix(sr, 3.4); [12, 11, 7, 3].forEach((s, i) => note(m, i * 0.27, N(s - 5), 0.7, 0.26)); [-12, -5, -4, 3].forEach(s => note(m, 1.1, N(s), 0.65, 0.6)); m.tone(1.1, 1, 1.6, sweep(100, 32, 0.07), decay(0.3)); return m.echo([[0.27, 0.3], [0.54, 0.16]], 1800).done(0.75); },
};
