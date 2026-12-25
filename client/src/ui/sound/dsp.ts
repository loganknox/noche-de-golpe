// Sample-level building blocks. Everything is plain arithmetic on Float32Array, so sounds can be checked without a sound card.
export type Buf = Float32Array;
export const TAU = Math.PI * 2;

export function noise(seed = 1) { let s = seed | 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; }; }

type Env = (t: number) => number;
export const decay = (tau: number, attack = 0.0008): Env => t => (t < attack ? t / attack : Math.exp(-(t - attack) / tau));
export const sweep = (from: number, to: number, tau: number): Env => t => to + (from - to) * Math.exp(-t / tau);

type Kind = 'lp' | 'hp' | 'bp';
/** State-variable filter, stable under fast sweeps */
export function filter(kind: Kind, sr: number, freq: number | Env, q = 0.707) {
  let a = 0, b = 0;
  return (x: number, t: number) => {
    const f = Math.min(typeof freq === 'number' ? freq : freq(t), sr * 0.45), g = Math.tan(Math.PI * f / sr), k = 1 / q, d = 1 / (1 + g * (g + k));
    const v1 = d * (a + g * (x - b)), v2 = b + g * v1;
    a = 2 * v1 - a; b = 2 * v2 - b;
    return kind === 'lp' ? v2 : kind === 'bp' ? v1 * k : x - k * v1 - v2;
  };
}

export class Mix {
  readonly d: Buf;
  constructor(readonly sr: number, sec: number, /** tails run past the end and come back at the start */ private loop = false) { this.d = new Float32Array(Math.round(sec * sr)); }
  /** adds gen(t) from `at` for `len` seconds */
  add(at: number, len: number, gain: number, gen: (t: number) => number) {
    const o = Math.round(at * this.sr), n = Math.round(len * this.sr), N = this.d.length, fade = Math.min(n, this.sr * 0.004);
    for (let i = 0; i < n; i++) {
      let k = o + i; if (k >= N) { if (!this.loop) break; k %= N; }
      const v = gen(i / this.sr) * gain; this.d[k] += i > n - fade ? v * (n - i) / fade : v;
    }
    return this;
  }
  tone(at: number, len: number, gain: number, freq: number | Env, env: Env, shape: (p: number) => number = Math.sin) {
    let p = 0; return this.add(at, len, gain, t => { p += TAU * (typeof freq === 'number' ? freq : freq(t)) / this.sr; return shape(p) * env(t); });
  }
  noise(at: number, len: number, gain: number, env: Env, kind: Kind, freq: number | Env, q = 0.707, seed = 7) {
    const r = noise(seed * 7919 + Math.round(at * 1e4)), f = filter(kind, this.sr, freq, q); return this.add(at, len, gain, t => f(r(), t) * env(t));
  }
  drive(k: number) { const n = Math.tanh(k); for (let i = 0; i < this.d.length; i++) this.d[i] = Math.tanh(this.d[i] * k) / n; return this; }
  echo(times: [number, number][], lp = 2500) {
    const src = this.d.slice();
    for (const [s, g] of times) { const o = Math.round(s * this.sr), f = filter('lp', this.sr, lp); for (let i = 0; i < src.length; i++) { const k = i + o; if (k >= src.length && !this.loop) break; this.d[k % src.length] += f(src[i], 0) * g; } }
    return this;
  }
  /** removes DC, scales to a peak and closes the ends (one-shots only) */
  done(peak: number): Buf {
    const d = this.d, N = d.length; let m = 0, hi = 0;
    for (const v of d) m += v; m /= N;
    if (this.loop) for (let i = 0; i < N; i++) d[i] -= m;
    else { const f = filter('hp', this.sr, 28); for (let i = 0; i < N; i++) d[i] = f(d[i], 0); }
    for (const v of d) hi = Math.max(hi, Math.abs(v));
    const g = hi ? peak / hi : 0, a = this.sr * 0.0004, z = this.sr * 0.012;
    for (let i = 0; i < N; i++) d[i] *= g * (this.loop ? 1 : Math.min(1, i / a, (N - 1 - i) / z));
    return d;
  }
}
export const saw = (p: number) => { const x = (p / TAU) % 1; return 2 * x - 1; };
export const square = (p: number) => Math.tanh(Math.sin(p) * 4);
