"""Trailer music, synthesised from scratch. 128 BPM, 92 beats. usage: python music.py OUT.wav"""
import sys, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SR = 48000; B = 60 / 128; N = int((92 * B + 1.2) * SR); rng = np.random.default_rng(4)
T = lambda s: np.arange(int(s * SR)) / SR
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def filt(x, kind, f, order=2): return sosfilt(butter(order, np.clip(f, 20, SR * .45) if np.isscalar(f) else f, kind, fs=SR, output='sos'), x)
def saw(f, t, ph=0.):
    p = (f * t + ph) % 1; d = f / SR; y = 2 * p - 1  # polyBLEP
    a = p < d; q = p[a] / d; y[a] -= q + q - q * q - 1
    a = p > 1 - d; q = (p[a] - 1) / d; y[a] -= q * q + q + q + 1
    return y
def env(n, a, d): t = np.arange(n) / SR; return np.minimum(1, t / a) * np.exp(-np.maximum(0, t - a) / d)
class Bus:
    def __init__(s): s.x = np.zeros((2, N))
    def add(s, y, beat, g=1., pan=0.):
        i = int(beat * B * SR); y = np.atleast_2d(y); n = min(y.shape[1], N - i)
        if n <= 0: return
        l, r = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414
        s.x[0, i:i + n] += y[0, :n] * g * l; s.x[1, i:i + n] += y[-1, :n] * g * r
def kick():
    t = T(.42); f = 47 + 150 * np.exp(-t / .028) + 500 * np.exp(-t / .004); y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .15); return np.tanh(y * 2.6) * np.minimum(1, (0.42 - t) / .03)
def snare():
    t = T(.34); n = filt(rng.standard_normal(len(t)), 'highpass', 1100) * np.exp(-t / .085); b = (np.sin(2 * np.pi * 196 * t) + .6 * np.sin(2 * np.pi * 331 * t)) * np.exp(-t / .055)
    return np.tanh(n * .8 + b * 1.1)
def hat(d): t = T(.3 if d > .05 else .09); return filt(rng.standard_normal(len(t)), 'highpass', 7800, 4) * np.exp(-t / d) * .5
def crash(d=1.5): t = T(3.2); return np.stack([filt(rng.standard_normal(len(t)), 'highpass', 3600) * np.exp(-t / d) for _ in range(2)]) * .42
def tom(m): t = T(.7); f = hz(m) * (1 + .9 * np.exp(-t / .045)); return np.tanh(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .2) * 1.9 + filt(rng.standard_normal(len(t)), 'lowpass', 1600) * np.exp(-t / .03) * .7)
def braam(m, d=2.6):
    t = T(d); out = []
    for ch in range(2): out.append(sum(saw(hz(m + o) * (1 + c * .0035), t, rng.random()) * g for o, g in [(0, 1), (12, .7), (7, .45), (-12, .8)] for c in (-1.2, .3, 1.1)))
    x = np.stack(out); lo, hi = filt(x, 'lowpass', 300), filt(x, 'lowpass', 2300); k = np.exp(-t / .55); y = lo * (1 - k) + hi * k
    return np.tanh(y * .55) * env(len(t), .012, d * .42) * np.minimum(1, (d - t) / .2)
def impact():
    t = T(3); f = 34 + 70 * np.exp(-t / .09); s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .8); n = filt(rng.standard_normal(len(t)), 'lowpass', 900) * np.exp(-t / .16); return np.tanh(s * 1.7 + n * 1.5)
def riser(beats):
    t = T(beats * B); k = t / t[-1]; n = rng.standard_normal(len(t)); y = np.zeros_like(t); step = 2048
    for i in range(0, len(t), step): # the band climbs
        a = max(0, i - 4096); f = 300 * (30 ** k[i]); y[i:i + step] = filt(n[a:i + step], 'bandpass', [f, min(f * 2.2, 21000)])[i - a:]
    tone = np.sin(2 * np.pi * np.cumsum(hz(50) * 2 ** (k * 2)) / SR) * .16 + saw(220., t) * 0
    return (y * .8 + tone) * k ** 2.2
def bass(m, d, cut):
    t = T(d); x = saw(hz(m), t) + saw(hz(m) * 1.006, t, .3) + .8 * np.sign(np.sin(2 * np.pi * hz(m - 12) * t)) * .6; k = np.exp(-t / .07)
    y = filt(x, 'lowpass', cut) * (1 - k) + filt(x, 'lowpass', min(cut * 3.4, 9000)) * k; return np.tanh(y * .95) * np.minimum(1, t / .002) * np.minimum(1, (d - t) / .012)
def stab(ms, d, cut, w=.006):
    t = T(d); o = []
    for ch in range(2): o.append(sum(saw(hz(m) * (1 + c * w), t, rng.random()) for m in ms for c in (-1, -.35, .4, 1.1)))
    return filt(np.stack(o) / len(ms) / 2.2, 'lowpass', cut) * env(len(t), .004, d * .5) * np.minimum(1, (d - t) / .02)
def pluck(m, cut): t = T(.24); x = saw(hz(m), t) + .5 * saw(hz(m) * 2.003, t); return filt(x, 'lowpass', cut) * np.exp(-t / .07) * .5

ROOT = [38, 38, 34, 36, 38, 38, 31, 33]  # Dm Dm Bb C | Dm Dm Gm A
CH = {38: [62, 65, 69], 34: [58, 62, 65], 36: [60, 64, 67], 31: [55, 58, 62], 33: [57, 61, 64]}
drums, low, mid, top, fx = (Bus() for _ in range(5)); kicks = []
def k(b, g=1.): drums.add(K, b, g); kicks.append((b, g))
K, S, H, O = kick(), snare(), hat(.022), hat(.12)
# ---- intro: 16 beats
fx.add(impact(), 0, .8); fx.add(braam(26, 3.4), 0, .5); fx.add(impact(), 8, .8); fx.add(braam(26, 2.4), 8, .55); fx.add(braam(27, 1.5), 12, .5)
for i in range(60):
    b = i * .25; cut = 160 + 1400 * (b / 15) ** 2
    if i % 4 != 3 or b > 8: low.add(bass(26 + (1 if b >= 12 else 0) + (12 if i % 8 == 6 else 0), B * .22, cut), b, .26 + .24 * b / 15)
for i in range(30): top.add(H, i * .5, .22 + .3 * (i / 30), .5 if i % 2 else -.5)
for b in (4, 5.5, 6, 7.5, 9, 10, 11, 11.5): drums.add(tom(38 if b % 1 else 31), b, .55, (b % 3 - 1) * .4)
for i, b in enumerate(np.concatenate([np.arange(12, 14, .5), np.arange(14, 15.25, .25)])): drums.add(S, b, .16 + .4 * (b - 12) / 3.2)
fx.add(riser(7.4), 8, .62)
# ---- drops
def drop(a, z, hard):
    fx.add(impact(), a, 1.); fx.add(crash(), a, .9)
    for b in np.arange(a, z, 4):
        bar = int((b - a) // 4); r = ROOT[bar % 8]; c = CH[r]
        for o in ((0, .75, 1.5, 2.5, 3) if not hard else (0, 1, 2, 3, 2.75)): k(b + o)
        for o in (1, 3): drums.add(S, b + o, .95)
        if bar % 4 == 3: [drums.add(S, b + 3 + i * .25, .35 + .15 * i) for i in range(1, 4)]
        if bar and bar % 4 == 0: fx.add(crash(), b, .7)
        for i in range(16):
            top.add(O if i % 4 == 2 else H, b + i * .25, .8 if i % 4 == 2 else .42 + .2 * (i % 2 == 0), .35 if i % 2 else -.35)
            if i % 16 not in (4, 12): low.add(bass(r - 12 + (12 if i % 8 in (3, 6) else 0), B * .23, 700 + 500 * (i % 4 == 0) + (400 if hard else 0)), b + i * .25, .62)
        for o, d in ((0, .7), (.75, .4), (1.5, .4), (2.5, .9)) if bar % 2 == 0 else ((0, .4), (.5, .4), (1.5, .7), (3, .6)): mid.add(stab([c[0], c[1], c[2], c[0] + 12], B * d + .1, 5200 if hard else 3600), b + o, .5)
        if hard or bar >= 4:
            arp = [c[0] + 12, c[1] + 12, c[2] + 12, c[0] + 24, c[2] + 12, c[1] + 12, c[2] + 12, c[0] + 24]
            for i in range(16): mid.add(pluck(arp[i % 8] + (12 if hard and i % 8 == 3 else 0), 4200 + i * 160), b + i * .25, .42, .55 if i % 2 else -.55)
drop(16, 48, False)
# ---- break: beats 48-56
fx.add(impact(), 48, .8); fx.add(braam(31, 2.6), 48, .55); fx.add(braam(33, 2.2), 52, .5)
for i in range(28): low.add(bass(19 if i < 16 else 21, B * .22, 260 + 60 * i), 48 + i * .25, .4)
for i, m in enumerate([74, 77, 81, 86, 84, 81, 77, 76]): mid.add(np.stack([pluck(m, 3000)] * 2), 48 + i, .7, .3 if i % 2 else -.3)
fx.add(riser(7.4), 48, .65)
for b in np.concatenate([np.arange(52, 54, .5), np.arange(54, 55.25, .25)]): drums.add(S, b, .2 + .45 * (b - 52) / 3.2)
drop(56, 80, True)
for i in range(8): k(78 + i * .25, .7); drums.add(S, 78 + i * .25, .3 + .07 * i)
# ---- logo
fx.add(impact(), 80, 1.25); fx.add(crash(2.2), 80, 1.); fx.add(braam(26, 5), 80, .75); mid.add(stab([50, 57, 62, 65, 69, 74], 4.6, 3200, .008), 80, .8); fx.add(impact(), 88, .55)
for i in range(16): mid.add(pluck([74, 77, 81, 86][i % 4], 3400 - i * 150), 82 + i * .5, .32 * (1 - i / 18), .5 if i % 2 else -.5)
# ---- mix: everything but the drums ducks under the kick
duck = np.ones(N); s = np.arange(int(.24 * SR)) / SR
for b, g in kicks:
    i = int(b * B * SR); m = min(len(s), N - i); duck[i:i + m] = np.minimum(duck[i:i + m], 1 - .72 * g * np.exp(-s[:m] / .085))
t = T(2.6); ir = np.stack([filt(rng.standard_normal(len(t)), 'bandpass', [260, 7000]) * np.exp(-t / .62) for _ in range(2)]); ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
verb = lambda x, g: np.stack([fftconvolve(x[c], ir[c])[:N] for c in range(2)]) * g
m = drums.x * .82 + low.x * duck * .62 + mid.x * duck * .5 + top.x * (.4 + .6 * duck) * .34 + fx.x * .72 + (verb(mid.x * .5 + fx.x * .35, .5) + verb(drums.x * .16, .4)) * duck
low_end = filt(m.mean(0), 'lowpass', 110); m = filt(m, 'highpass', 28); m = np.tanh(m * 1.05 / np.percentile(np.abs(m), 99.7) * .95)
gate = np.ones(N)
for a, z in ((15.3, 16), (55.3, 56)): gate[int(a * B * SR):int(z * B * SR)] = .06  # a breath before each drop
gate = np.convolve(gate, np.ones(600) / 600, 'same'); end = np.minimum(1, (N - np.arange(N)) / (1.6 * SR)); m *= gate * end; m *= .89 / np.abs(m).max()
wavfile.write(sys.argv[1], SR, (m.T * 32767).astype(np.int16)); print('music', N / SR, 's rms', round(float(np.sqrt((m ** 2).mean())), 3))
