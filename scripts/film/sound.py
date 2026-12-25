"""Music + the clips' own sounds + a thump under each word. usage: python sound.py CLIPS MUSIC.wav OUT.wav"""
import sys, os, numpy as np; from scipy.io import wavfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from edl import CUT, TITLES, BEAT
clips, mus, out = sys.argv[1:4]; SR = 48000; total = sum(c[2] for c in CUT) * BEAT; N = int(total * SR)
m = wavfile.read(mus)[1].astype(np.float32).T / 32768; m = np.pad(m, ((0, 0), (0, max(0, N - m.shape[1]))))[:, :N]; fx = np.zeros((2, N), np.float32)
GAIN = {'city': 1.6, 'convoy': 1.1, 'crew': 1.8, 'drill': 1.0, 'vault': 1.5, 'cash': 1.6, 'smash': 1.5, 'loot': 1.6, 'arrest': 1.3, 'boom': 1.5, 'hero': .0}
b = 0
for n, s, l in CUT:
    c = wavfile.read(f'{clips}/{n}.wav')[1].astype(np.float32).T / 32768; i, k = int(b * BEAT * SR), int(l * BEAT * SR) + 2400; p = c[:, int(s * SR):int(s * SR) + k]; k = min(p.shape[1], N - i); p = p[:, :k].copy()
    r = min(480, k // 4); p[:, :r] *= np.linspace(0, 1, r); p[:, -2400:] *= np.linspace(1, 0, min(2400, k)); fx[:, i:i + k] += p * GAIN.get(n, 1.); b += l
t = np.arange(int(.35 * SR)) / SR; th = np.tanh(np.sin(2 * np.pi * np.cumsum(52 + 120 * np.exp(-t / .03)) / SR) * np.exp(-t / .1) * 2) * .5
for a, _, c, ws in TITLES:
    for _, o in ws: i = int((a + o) * BEAT * SR); fx[:, i:i + len(th)] += th[:max(0, N - i)]
# the music steps back a little when the clips are loud
e = np.abs(fx).max(0); w = 2400; e = np.convolve(e, np.ones(w) / w, 'same'); y = m * .78 * (1 - .35 * np.clip(e / .35, 0, 1)) + fx * .85
f = np.ones(N); f[-int(.75 * SR):] = np.linspace(1, 0, int(.75 * SR)); y = np.tanh(y * f * 1.02); wavfile.write(out, SR, (y.T * 32767 * .97).astype(np.int16)); print('sound', total, 'fx rms', float(np.sqrt((fx ** 2).mean())), 'music rms', float(np.sqrt((m ** 2).mean())))
