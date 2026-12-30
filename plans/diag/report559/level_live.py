"""5.59 piece 6: the estimator the app uses. The phone sends a histogram of its 100 ms block levels (1 dB bins, -90..0) and the quietest 0.3 s (q).
voice blocks = q + M dB or more; low = their p80 < -50 dBFS with 4 s of them or more; noise = p80 of all blocks - q < 8 dB on 8 s or more, p80 >= -50.
Here on whole sessions (a second of room, two clips with a pause, the room under everything) and on rooms with nobody reading. usage: level_live.py"""
import sys, random, collections as C, numpy as np
src = open(__file__.replace('level_live', 'level559'), encoding='utf8').read(); sys.argv = ['x', '', '40', '0/1']
ns = {'__file__': __file__}; exec(src.split('rows = []')[0].replace("M = B.Model", "M = None #"), ns); sf, noise, rms, SR, clips = (ns[k] for k in ('sf', 'noise', 'rms', 'SR', 'clips'))
def hist(y):
    q = np.round(np.clip(y, -1, 1 - 1 / 32768) * 32768) / 32768; n = len(q) // 1600; p = (q[:n * 1600].reshape(n, 1600) ** 2).mean(1)
    h = np.zeros(91, int); np.add.at(h, np.clip(np.round(10 * np.log10(p + 1e-10)) + 90, 0, 90).astype(int), 1)
    return h, 10 * np.log10(np.convolve(p, np.ones(3) / 3, 'valid').min() + 1e-10)
def p80(h, lo):
    a = max(0, int(np.ceil(lo + 90))); v = h[a:]; t = v.sum()
    return (None, 0) if not t else (a + int(np.searchsorted(np.cumsum(v), .8 * t)) - 90, t / 10)
def verdict(h, q, M):
    v, sec = p80(h, q + M); a, all_ = p80(h, -91)
    return 'low' if v is not None and v < -50 and sec >= 4 else 'noise' if all_ >= 8 and a >= -50 and a - q < 8 else ''
def clip(c):
    y, _ = sf.read(c['wav'], dtype='float32'); return y.mean(1) if y.ndim > 1 else y
R = {M: C.defaultdict(C.Counter) for M in (6, 8, 10)}
for k, c in enumerate(clips):
    a, b = clip(c), clip(clips[(k + 1) % len(clips)]); a, b = a / rms(a), b / rms(b); z = np.zeros(SR, np.float32); y0 = np.concatenate([z, a, z, b, z[:SR // 2]])
    for kind in ('white', 'room'):
        nz = noise(kind, len(y0), k); nz = nz / rms(nz)
        for fl in (-75, -65, -60):
            for g in (-25, -31, -40, -45, -50, -55, -60):
                h, q = hist(y0 * 10 ** (g / 20) + nz * 10 ** (fl / 20))
                for M in R: R[M][('voice', g, 'room ' + kind, fl)][verdict(h, q, M)] += 1
        for snr in (10, 5, 0):
            h, q = hist(y0 * 10 ** (-31 / 20) + nz * 10 ** ((-31 - snr) / 20))
            for M in R: R[M][('voice', -31, 'loud ' + kind, 'snr %d' % snr)][verdict(h, q, M)] += 1
        for fl in (-75, -65, -55):
            h, q = hist(nz * 10 ** (fl / 20))
            for M in R: R[M][('nobody', '', kind, fl)][verdict(h, q, M)] += 1
print(len(clips), 'sessions per row; share flagged low / noise in %, for M =', list(R))
for key in R[6]: print(key, ' | '.join('%3d / %3d' % tuple(100 * R[M][key][v] / len(clips) for v in ('low', 'noise')) for M in R))
