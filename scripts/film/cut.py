"""Cuts one stretch of the trailer. usage: python cut.py CLIPS TITLES OUT.mp4 FIRST_FRAME LAST_FRAME"""
import sys, os, subprocess, numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from edl import CUT, BEAT
clips, titles, out, a, z = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]); W, H = 1920, 1080; cv2.setNumThreads(4)
rows, b = [], 0
for n, s, l in CUT: rows.append((round(b * BEAT * 60), round((b + l) * BEAT * 60), n, round(s * 60), b)); b += l
total = rows[-1][1]; z = min(z, total); F = lambda beat: beat * BEAT * 60
ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', '60', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p', '-g', '60', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', out], stdin=subprocess.PIPE)
cap = cur = None; pos = -1; last = None
def bars(f): # wide picture in the quiet parts, full frame when it kicks off
    k = 1.
    if F(16) <= f < F(48): k = max(0, 1 - (f - F(16)) / 8)
    elif F(48) <= f < F(56): k = min(1, (f - F(48)) / 14)
    elif f >= F(56): k = max(0, 1 - (f - F(56)) / 8)
    return int(round(132 * k))
for f in range(a, z):
    i = next(i for i, r in enumerate(rows) if r[0] <= f < r[1]); s, e, n, st, beat = rows[i]
    if cur != i: cap = cv2.VideoCapture(f'{clips}/{n}.mp4'); cur = i; pos = 0; [cap.grab() for _ in range(st + f - s)]
    ok, im = cap.read()
    if ok: last = im
    else: im = last; print('short clip', n, f - s)
    d = f - s; loud = 16 <= beat < 48 or beat >= 56
    kick = (.075 if loud else .0) * np.exp(-d / 4.5) + (.016 * np.exp(-((f / 60 / BEAT) % 1) * 7) if loud and beat < 80 else 0); zoom = 1 + kick
    if zoom > 1.0008:
        M = np.float32([[zoom, 0, W / 2 * (1 - zoom)], [0, zoom, H / 2 * (1 - zoom)]]); im = cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_LINEAR)
    if loud and d < 6 and beat < 80: # colour fringes on the cut
        q = 7 - d; im = im.copy(); im[:, q:, 2] = im[:, :-q, 2].copy(); im[:, :-q, 0] = im[:, q:, 0].copy()
    x = im; fl = 0
    for at, g in ((16, .9), (56, .9), (80, 1.), (38, .35)):
        if 0 <= f - F(at) < 16: fl = max(fl, g * (1 - (f - F(at)) / 16) ** 2)
    if fl: x = cv2.addWeighted(x, 1 - fl, np.full_like(x, 255), fl, 0)
    h = bars(f)
    if h: x = x.copy(); x[:h] = 0; x[-h:] = 0
    t = f'{titles}/{f:05d}.png'
    if os.path.exists(t):
        o = cv2.imread(t, cv2.IMREAD_UNCHANGED)
        ys = np.flatnonzero(o[:, :, 3].any(1))
        if len(ys): p, q = ys[0], ys[-1] + 1; al = o[p:q, :, 3:].astype(np.float32) / 255; x = x.copy(); x[p:q] = (x[p:q] * (1 - al) + o[p:q, :, :3] * al).astype(np.uint8)
    k = min(1, f / 30) * min(1, (total - f) / 45); ff.stdin.write((cv2.convertScaleAbs(x, alpha=k) if k < 1 else np.ascontiguousarray(x)).tobytes())
ff.stdin.close(); ff.wait(); print(out, z - a)
