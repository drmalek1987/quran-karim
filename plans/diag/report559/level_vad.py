"""5.59 piece 6: «low voice» must stay silent when nobody reads. Rules on the blocks that pass the phone's own speech test (VAD: e > max(.0015, 3 x floor)):
A(t) = their p80 < -50 dBFS with t seconds of them or more. Sessions as in level_live.py. Seconds = how long the reader has recited. usage: level_vad.py"""
import collections as C, numpy as np
src = open(__file__.replace('level_vad', 'level_live'), encoding='utf8').read(); exec(src.split('R = {M')[0].replace("'level_live'", "'level_vad'"))
def vad(y):
    q = np.round(np.clip(y, -1, 1 - 1 / 32768) * 32768) / 32768; n = len(q) // 1600; E = np.sqrt((q[:n * 1600].reshape(n, 1600) ** 2).mean(1)); floor, run, out = .004, 0, []
    for e in E:
        f0 = floor; floor = e if e < floor else floor * .995 + e * .005; s = e > max(.0015, floor * 3); run = run + 1 if s else 0
        if s and e >= f0 and run <= 50: floor = f0 * .9995 + e * .0005
        if s: out.append(20 * np.log10(e + 1e-9))
    return np.array(out)
T = (1, 2, 3, 4); R = C.defaultdict(C.Counter)
def add(key, y):
    v = vad(y); R[key]['n'] += 1; R[key]['sec'] += len(v) / 10
    for t in T: R[key][t] += len(v) >= t * 10 and np.percentile(v, 80) < -50
for k, c in enumerate(clips):
    a, b = clip(c), clip(clips[(k + 1) % len(clips)]); a, b = a / rms(a), b / rms(b); z = np.zeros(SR, np.float32); y0 = np.concatenate([z, a, z, b, z[:SR // 2]]); nz = noise('room', len(y0), k); nz = nz / rms(nz)
    for g in (-31, -40, -45, -50, -52, -55, -60): add(('voice', g, 'room -65'), y0 * 10 ** (g / 20) + nz * 10 ** (-65 / 20))
    long = np.tile(nz, 5)[:SR * 60]
    for fl in (-75, -65, -60, -55, -50, -45): add(('nobody 60 s', fl), long * 10 ** (fl / 20))
for key, r in R.items(): print(key, 'speech s %.1f' % (r['sec'] / r['n']), {t: '%d%%' % (100 * r[t] / r['n']) for t in T})
