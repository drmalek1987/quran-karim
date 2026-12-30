"""5.59 (أ17) acceptance on real recitation: the phone's VAD and model, the levels as NvAsr.Level sends them, the app's rule (micWhy) on top.
One session = 5 clips in a row (each judged on its own, the levels over all). A word not right counts as lost (the most the app could count). usage: level_accept.py <part i/n> <clips per set>"""
import sys, collections as C, numpy as np
part, per = sys.argv[1], sys.argv[2]; src = open(__file__.replace('level_accept', 'level559'), encoding='utf8').read(); sys.argv = ['x', '', per, part]
ns = {'__file__': __file__}; exec(src.split('COND = [')[0], ns); B, M, Q, sf, noise, rms, SR = (ns[k] for k in ('B', 'M', 'Q', 'sf', 'noise', 'rms', 'SR'))
def level(y):
    q = np.round(np.clip(y, -1, 1 - 1 / 32768) * 32768) / 32768; n = len(q) // 1600; E = np.sqrt((q[:n * 1600].reshape(n, 1600) ** 2).mean(1)); floor, run, sp = .004, 0, []
    for e in E:
        f0 = floor; floor = e if e < floor else floor * .995 + e * .005; s = e > max(.0015, floor * 3); run = run + 1 if s else 0
        if s and e >= f0 and run <= 50: floor = f0 * .9995 + e * .0005
        if s: sp.append(e)
    al = E[10:]; db = lambda v: 10 * np.log10(v + 1e-10); p = lambda v: float(db(np.percentile(np.square(v), 80))) if len(v) else None
    return dict(s=len(sp) / 10, sp=p(sp), n=len(al) / 10, p=p(al), q=float(db(np.convolve(al ** 2, np.ones(3) / 3, 'valid').min())))
def why(x, n, miss):
    if x['s'] >= 2 and x['sp'] < -50 and miss >= 3 and miss >= n * .15: return 'low'
    if x['n'] >= 8 and x['p'] >= -50 and x['p'] - x['q'] < 8 and miss >= 4 and miss >= n * .2: return 'noise'
    return ''
R = C.defaultdict(C.Counter); S5 = C.defaultdict(lambda: [[], 0, 0])
for k, c in enumerate(ns['clips']):
    if 's' in c: i = Q.idx[(c['s'], c['a'])]; span = (Q.start[i], Q.start[i] + len(Q.ay[i]['k']))
    else: span = Q.locate(c['text'])
    if not span: continue
    exp = Q.fk[span[0]:span[1]]; y0, _ = sf.read(c['wav'], dtype='float32'); y0 = y0.mean(1) if y0.ndim > 1 else y0; r = rms(y0); y0 = np.concatenate([np.zeros(SR, np.float32), y0, np.zeros(SR // 2, np.float32)])
    for name, g, nk, snr in (('good', -31, None, 0), ('softer', -45, None, 0), ('quiet', -52, None, 0), ('low', -56, None, 0), ('white 5', -31, 'white', 5), ('white 0', -31, 'white', 0), ('room 5', -31, 'room', 5), ('room 0', -31, 'room', 0)):
        y = y0 * (10 ** (g / 20) / r)
        if nk: z = noise(nk, len(y), k); y = y + z * (10 ** (g / 20) / rms(z)) * 10 ** (-snr / 20)
        y = np.clip(y, -1, 1).astype(np.float32); t = [M.greedy(M.logprobs(p)) for p in B.vad_pieces(y, 3, .5, .0015, -30, frise_sp=.0005, fcatch=5)]; pos = B.recite([x for x in t if x], exp)
        s = S5[name]; s[0].append(y); s[1] += len(pos); s[2] += sum(v != 1 for v in pos)
        if len(s[0]) < 5: continue
        n, miss = s[1:]; w = why(level(np.concatenate(s[0])), n, miss); del S5[name]; weak = miss >= 3 and miss >= n * .15
        R[name].update({'sessions': 1, 'weak': weak, 'said': bool(w), 'said though not weak': bool(w) and not weak, 'low': w == 'low', 'noise': w == 'noise', 'words': n, 'lost': miss})
for k, v in R.items(): print(k, dict(v))
