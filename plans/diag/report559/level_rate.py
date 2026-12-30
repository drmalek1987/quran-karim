"""5.59 (gap 1): how many words the model gives per second of an open mic, by voice and noise level: the limit in micWhy for words that were read and never came.
One session = 5 clips in a row; one JSON line each: words read, words right, words the model gave, the levels as NvAsr.Level sends them. usage: level_rate.py <part i/n> <clips per set> > out"""
import sys, json, collections as C, numpy as np
part, per = sys.argv[1], sys.argv[2]; src = open(__file__.replace('level_rate', 'level559'), encoding='utf8').read(); sys.argv = ['x', '', per, part]
ns = {'__file__': __file__}; exec(src.split('COND = [')[0], ns); B, M, Q, sf, noise, rms, SR = (ns[k] for k in ('B', 'M', 'Q', 'sf', 'noise', 'rms', 'SR'))
def level(y):
    q = np.round(np.clip(y, -1, 1 - 1 / 32768) * 32768) / 32768; n = len(q) // 1600; E = np.sqrt((q[:n * 1600].reshape(n, 1600) ** 2).mean(1)); floor, run, sp = .004, 0, []
    for e in E:
        f0 = floor; floor = e if e < floor else floor * .995 + e * .005; s = e > max(.0015, floor * 3); run = run + 1 if s else 0
        if s and e >= f0 and run <= 50: floor = f0 * .9995 + e * .0005
        if s: sp.append(e)
    al = E[10:]; db = lambda v: 10 * np.log10(v + 1e-10); p = lambda v: float(db(np.percentile(np.square(v), 80))) if len(v) else None
    return dict(s=len(sp) / 10, sp=p(sp), n=len(al) / 10, p=p(al), q=float(db(np.convolve(al ** 2, np.ones(3) / 3, 'valid').min())))
S5 = C.defaultdict(lambda: [[], 0, 0, 0])
for k, c in enumerate(ns['clips']):
    if 's' in c: i = Q.idx[(c['s'], c['a'])]; span = (Q.start[i], Q.start[i] + len(Q.ay[i]['k']))
    else: span = Q.locate(c['text'])
    if not span: continue
    exp = Q.fk[span[0]:span[1]]; y0, _ = sf.read(c['wav'], dtype='float32'); y0 = y0.mean(1) if y0.ndim > 1 else y0; r = rms(y0); y0 = np.concatenate([np.zeros(SR, np.float32), y0, np.zeros(SR // 2, np.float32)])
    for name, g, nk, snr in (('good', -31, None, 0), ('softer', -45, None, 0), ('quiet', -52, None, 0), ('low', -56, None, 0), ('low 59', -59, None, 0), ('white 5', -31, 'white', 5), ('white 0', -31, 'white', 0), ('white -4', -31, 'white', -4), ('room 5', -31, 'room', 5), ('room 0', -31, 'room', 0)):
        y = y0 * (10 ** (g / 20) / r)
        if nk: z = noise(nk, len(y), k); y = y + z * (10 ** (g / 20) / rms(z)) * 10 ** (-snr / 20)
        y = np.clip(y, -1, 1).astype(np.float32); t = [M.greedy(M.logprobs(p)) for p in B.vad_pieces(y, 3, .5, .0015, -30, frise_sp=.0005, fcatch=5)]; pos = B.recite([x for x in t if x], exp)
        s = S5[name]; s[0].append(y); s[1] += len(pos); s[2] += sum(v == 1 for v in pos); s[3] += sum(len(x.split()) if isinstance(x, str) else len(x) for x in t)
        if len(s[0]) < 5: continue
        print(json.dumps(dict(c=name, set=c['set'], read=s[1], ok=s[2], heard=s[3], **level(np.concatenate(s[0])))), flush=True); del S5[name]
